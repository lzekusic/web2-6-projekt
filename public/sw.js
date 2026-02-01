const STATIC_CACHE = `web2-static`;
const DYNAMIC_CACHE = `web2-dynamic`;

const APP_SHELL = [
  "/",
  "/index.html",
  "/offline.html",
  "/manifest.json",
  "/assets/js/idb-keyval.js",
  "/assets/js/app.js",
  "/assets/js/camera.js",
  "/assets/js/push.js",
];

const DB_NAME = "web2-db";
const STORE_NAME = "photos-store";

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE_NAME);
    };
  });
}

async function getAllFromDB() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readonly");
    const store = transaction.objectStore(STORE_NAME);
    const keysRequest = store.getAllKeys();
    const valuesRequest = store.getAll();

    let allKeys, allValues;

    keysRequest.onsuccess = () => {
      allKeys = keysRequest.result;
      if (allValues !== undefined) {
        resolve(allKeys.map((key, i) => [key, allValues[i]]));
      }
    };

    valuesRequest.onsuccess = () => {
      allValues = valuesRequest.result;
      if (allKeys !== undefined) {
        resolve(allKeys.map((key, i) => [key, allValues[i]]));
      }
    };

    keysRequest.onerror = () => reject(keysRequest.error);
    valuesRequest.onerror = () => reject(valuesRequest.error);
  });
}

async function deleteFromDB(key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    const store = transaction.objectStore(STORE_NAME);
    const request = store.delete(key);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve();
  });
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => {
        return cache.addAll(APP_SHELL);
      })
      .then(() => {
        return self.skipWaiting();
      }),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) => {
        return Promise.all(
          cacheNames
            .filter((name) => name !== STATIC_CACHE && name !== DYNAMIC_CACHE)
            .map((name) => {
              return caches.delete(name);
            }),
        );
      })
      .then(() => {
        return self.clients.claim();
      }),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  if (event.request.method !== "GET") {
    return;
  }

  if (!url.protocol.startsWith("http")) {
    return;
  }

  if (url.pathname.startsWith("/api/")) {
    event.respondWith(networkFirst(event.request));
    return;
  }

  if (
    url.pathname.startsWith("/assets/") ||
    url.pathname.startsWith("/uploads/") ||
    url.pathname === "/manifest.json"
  ) {
    event.respondWith(cacheFirst(event.request));
    return;
  }

  event.respondWith(staleWhileRevalidate(event.request));
});

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) {
    return cached;
  }

  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(DYNAMIC_CACHE);
      cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    return caches.match("/offline.html");
  }
}

async function networkFirst(request) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(DYNAMIC_CACHE);
      cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await caches.match(request);
    if (cached) {
      return cached;
    }
    return new Response(JSON.stringify([]), {
      headers: { "Content-Type": "application/json" },
    });
  }
}

async function staleWhileRevalidate(request) {
  const cached = await caches.match(request);

  const fetchPromise = fetch(request)
    .then(async (response) => {
      if (response.ok) {
        const responseClone = response.clone();
        const cache = await caches.open(DYNAMIC_CACHE);
        cache.put(request, responseClone);
      }
      return response;
    })
    .catch((error) => {
      return null;
    });

  if (cached) {
    fetchPromise;
    return cached;
  }

  const networkResponse = await fetchPromise;
  if (networkResponse) {
    return networkResponse;
  }

  return caches.match("/offline.html");
}

self.addEventListener("sync", (event) => {
  if (event.tag === "sync-photos") {
    event.waitUntil(syncPhotos());
  }
});

async function syncPhotos() {
  try {
    const entries = await getAllFromDB();

    for (const [key, photo] of entries) {
      try {
        const formData = new FormData();
        formData.append("id", photo.id);
        formData.append("title", photo.title);
        formData.append("timestamp", photo.ts);
        formData.append("image", photo.image, photo.id + ".jpg");

        const response = await fetch("/api/upload", {
          method: "POST",
          body: formData,
        });

        if (response.ok) {
          const result = await response.json();
          await deleteFromDB(key);
          notifyClients({ type: "SYNC_COMPLETE", id: result.id });
        } else {
          throw new Error("Upload failed: " + response.status);
        }
      } catch (error) {
        notifyClients({ type: "SYNC_ERROR", id: key });
      }
    }
  } catch (error) {}
}

self.addEventListener("push", (event) => {
  let data = {
    title: "Web2 PWA",
    body: "New notification",
    icon: "/assets/icons/icon.svg",
    badge: "/assets/icons/icon.svg",
    url: "/",
  };

  if (event.data) {
    try {
      const payload = event.data.text();
      data = { ...data, ...JSON.parse(payload) };
    } catch (e) {
      console.error("Error parsing push data:", e);
    }
  }

  const options = {
    body: data.body,
    icon: data.icon || "/assets/icons/icon.svg",
    badge: data.badge || "/assets/icons/icon.svg",
    vibrate: [100, 50, 100],
    data: {
      url: data.url || "/",
    },
    actions: [
      { action: "open", title: "View" },
      { action: "close", title: "Dismiss" },
    ],
  };

  event.waitUntil(
    self.registration
      .showNotification(data.title, options)
      .then(() => console.log("Notification shown successfully"))
      .catch((err) => console.error("Error showing notification:", err)),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  if (event.action === "close") {
    return;
  }

  const url = event.notification.data.url || "/";

  event.waitUntil(
    clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url.includes(self.location.origin) && "focus" in client) {
            client.navigate(url);
            return client.focus();
          }
        }
        if (clients.openWindow) {
          return clients.openWindow(url);
        }
      }),
  );
});

self.addEventListener("notificationclose", (event) => {});

function notifyClients(message) {
  self.clients
    .matchAll({ type: "window", includeUncontrolled: true })
    .then((clients) => {
      clients.forEach((client) => {
        client.postMessage(message);
      });
    });
}
