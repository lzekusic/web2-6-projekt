const navGallery = document.getElementById("nav-gallery");
const navCapture = document.getElementById("nav-capture");
const sectionGallery = document.getElementById("section-gallery");
const sectionCapture = document.getElementById("section-capture");
const offlineIndicator = document.getElementById("offline-indicator");
const btnInstall = document.getElementById("btn-install");
const gallery = document.getElementById("gallery");
const galleryLoading = document.getElementById("gallery-loading");
const emptyGallery = document.getElementById("empty-gallery");
const syncStatus = document.getElementById("sync-status");
let deferredPrompt = null;

document.addEventListener("DOMContentLoaded", () => {
  initNavigation();
  initInstallPrompt();
  initOnlineStatus();
  loadGallery();
});

function initNavigation() {
  navGallery.addEventListener("click", () => {
    sectionGallery.style.display = "block";
    sectionCapture.style.display = "none";
    loadGallery();
  });

  navCapture.addEventListener("click", () => {
    sectionGallery.style.display = "none";
    sectionCapture.style.display = "block";
  });
}

function initInstallPrompt() {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;
    btnInstall.style.display = "inline";
  });

  btnInstall.addEventListener("click", async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const result = await deferredPrompt.userChoice;
      console.log("Install prompt result:", result.outcome);
      deferredPrompt = null;
    }
    btnInstall.style.display = "none";
  });

  window.addEventListener("appinstalled", () => {
    btnInstall.style.display = "none";
    deferredPrompt = null;
  });
}

function initOnlineStatus() {
  function updateOnlineStatus() {
    if (navigator.onLine) {
      offlineIndicator.style.display = "none";
      if ("serviceWorker" in navigator && "SyncManager" in window) {
        navigator.serviceWorker.ready.then((registration) => {
          registration.sync.register("sync-photos").catch((err) => {
            console.log("Background sync registration failed:", err);
          });
        });
      }
    } else {
      offlineIndicator.style.display = "block";
    }
  }

  window.addEventListener("online", updateOnlineStatus);
  window.addEventListener("offline", updateOnlineStatus);
  updateOnlineStatus();
}

async function loadGallery() {
  galleryLoading.style.display = "block";
  emptyGallery.style.display = "none";
  gallery.innerHTML = "";

  try {
    const response = await fetch("/api/photos");
    if (response.ok) {
      const photos = await response.json();

      galleryLoading.style.display = "none";

      if (photos.length === 0) {
        emptyGallery.style.display = "block";
      } else {
        renderGallery(photos);
      }
    } else {
      throw new Error("Failed to load photos");
    }
  } catch (error) {
    console.error("Error loading gallery:", error);
    galleryLoading.style.display = "none";
    if (!navigator.onLine) {
      try {
        const cachedEntries = await window.idbKeyval.entries();
        if (cachedEntries.length > 0) {
          const cachedPhotos = cachedEntries.map(([key, value]) => ({
            id: key,
            title: value.title,
            timestamp: value.ts,
            pending: true,
          }));
          renderGallery(cachedPhotos, true);
        } else {
          emptyGallery.style.display = "block";
        }
      } catch (idbError) {
        console.error("Error loading from IndexedDB:", idbError);
        emptyGallery.style.display = "block";
      }
    } else {
      emptyGallery.style.display = "block";
    }
  }
}

function renderGallery(photos, fromCache = false) {
  gallery.innerHTML = "";

  photos.forEach((photo) => {
    const item = document.createElement("div");

    const img = document.createElement("img");
    if (fromCache) {
      window.idbKeyval.get(photo.id).then((data) => {
        if (data && data.image) {
          img.src = URL.createObjectURL(data.image);
        }
      });
    } else {
      img.src = `/uploads/${photo.filename}`;
    }
    img.alt = photo.title || "Photo";
    img.loading = "lazy";

    const caption = document.createElement("div");
    caption.textContent = photo.title || "Untitled";
    if (photo.pending) {
      caption.textContent += " (pending upload)";
    }

    item.appendChild(img);
    item.appendChild(caption);
    gallery.appendChild(item);
  });
}

function showSyncStatus(message, synced = false) {
  const statusText = syncStatus.querySelector(".text");
  statusText.textContent = message;
  syncStatus.style.display = "block";

  if (synced) {
    setTimeout(() => {
      syncStatus.style.display = "none";
    }, 3000);
  }
}

function hideSyncStatus() {
  syncStatus.style.display = "none";
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.addEventListener("message", (event) => {
    if (event.data.type === "SYNC_COMPLETE") {
      showSyncStatus("Photos synced!", true);
      loadGallery();
    } else if (event.data.type === "SYNC_ERROR") {
      showSyncStatus("Sync failed. Will retry.", false);
    }
  });
}

window.app = {
  loadGallery,
  showSyncStatus,
  hideSyncStatus,
};
