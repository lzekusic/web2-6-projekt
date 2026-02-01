const VAPID_PUBLIC_KEY =
  "BDOBdtQAeTbSYO8mZ7_MzVUaqfh5407DzxIk71irIwOgc5Dm7BAI0U4cC-CfGM-4a5ASiZ_0zv1CoKYMyD7Kw4Q";
const btnNotification = document.getElementById("btn-notification");

document.addEventListener("DOMContentLoaded", () => {
  if (
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window
  ) {
    initPushNotifications();
  } else {
    btnNotification.style.display = "none";
  }
});

async function initPushNotifications() {
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();

  if (subscription) {
    btnNotification.textContent = "Notifications: ON";
  } else {
    btnNotification.textContent = "Notifications: OFF";
  }

  btnNotification.addEventListener("click", togglePushSubscription);
}

async function togglePushSubscription() {
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();

  if (subscription) {
    await unsubscribeFromPush(subscription);
  } else {
    await subscribeToPush();
  }
}

async function subscribeToPush() {
  const permission = await Notification.requestPermission();

  if (permission !== "granted") {
    alert("Please allow notifications to receive updates about new photos.");
    return;
  }

  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    });
    const response = await fetch("/api/subscribe", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ subscription: subscription }),
    });

    if (response.ok) {
      btnNotification.textContent = "Notifications: ON";
    } else {
      throw new Error("Failed to save subscription on server");
    }
  } catch (error) {
    console.error("Error subscribing to push:", error);
    alert("Failed to enable notifications. Please try again.");
  }
}

async function unsubscribeFromPush(subscription) {
  try {
    await subscription.unsubscribe();
    const response = await fetch("/api/unsubscribe", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    });

    btnNotification.textContent = "Notifications: OFF";
  } catch (error) {
    console.error("Error unsubscribing from push:", error);
  }
}

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");

  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);

  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}
