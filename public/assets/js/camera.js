const videoPlayer = document.getElementById("video-player");
const canvasPreview = document.getElementById("canvas-preview");
const fileUploadFallback = document.getElementById("file-upload-fallback");
const fileInput = document.getElementById("file-input");
const titleGroup = document.getElementById("title-group");
const photoTitle = document.getElementById("photo-title");
const btnCapture = document.getElementById("btn-capture");
const btnRetake = document.getElementById("btn-retake");
const btnUpload = document.getElementById("btn-upload");
let mediaStream = null;
let capturedBlob = null;

document.addEventListener("DOMContentLoaded", () => {
  checkCameraSupport();
});

function checkCameraSupport() {
  btnUpload.addEventListener("click", uploadPhoto);

  if (
    !("mediaDevices" in navigator) ||
    !("getUserMedia" in navigator.mediaDevices)
  ) {
    showFallback();
  } else {
    setupCameraHandlers();
  }
}

function showFallback() {
  fileUploadFallback.style.display = "block";
  videoPlayer.style.display = "none";
  btnCapture.style.display = "none";
  fileInput.addEventListener("change", handleFileSelect);
}

function setupCameraHandlers() {
  btnCapture.addEventListener("click", capturePhoto);
  btnRetake.addEventListener("click", retakePhoto);
  document.getElementById("nav-capture").addEventListener("click", startCamera);
}

async function startCamera() {
  if (mediaStream) {
    return;
  }

  try {
    mediaStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: "environment",
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });

    videoPlayer.srcObject = mediaStream;
    videoPlayer.style.display = "block";
    canvasPreview.style.display = "none";
    fileUploadFallback.style.display = "none";
    btnCapture.style.display = "inline";
    btnRetake.style.display = "none";
    btnUpload.style.display = "none";
    titleGroup.style.display = "none";
  } catch (error) {
    console.error("Error accessing camera:", error);
    showFallback();
    fileInput.addEventListener("change", handleFileSelect);
  }
}

function stopCamera() {
  if (mediaStream) {
    mediaStream.getTracks().forEach((track) => track.stop());
    mediaStream = null;
  }
}

function capturePhoto() {
  if (!mediaStream) {
    return;
  }
  canvasPreview.width = videoPlayer.videoWidth;
  canvasPreview.height = videoPlayer.videoHeight;
  const ctx = canvasPreview.getContext("2d");
  ctx.drawImage(videoPlayer, 0, 0, canvasPreview.width, canvasPreview.height);
  canvasPreview.toBlob(
    (blob) => {
      capturedBlob = blob;
      videoPlayer.style.display = "none";
      canvasPreview.style.display = "block";
      btnCapture.style.display = "none";
      btnRetake.style.display = "inline";
      btnUpload.style.display = "inline";
      titleGroup.style.display = "block";
      photoTitle.value = "";
      photoTitle.focus();
      stopCamera();
    },
    "image/jpeg",
    0.9
  );
}

function retakePhoto() {
  capturedBlob = null;
  canvasPreview.style.display = "none";
  titleGroup.style.display = "none";
  btnRetake.style.display = "none";
  btnUpload.style.display = "none";

  startCamera();
}

function handleFileSelect(event) {
  const file = event.target.files[0];
  if (!file) return;

  capturedBlob = file;

  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      canvasPreview.width = img.width;
      canvasPreview.height = img.height;
      const ctx = canvasPreview.getContext("2d");
      ctx.drawImage(img, 0, 0);

      canvasPreview.style.display = "block";
      titleGroup.style.display = "block";
      btnUpload.style.display = "inline";
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

async function uploadPhoto() {
  if (!capturedBlob) {
    console.error("No photo to upload");
    return;
  }

  const title = photoTitle.value.trim() || "Untitled";
  const timestamp = new Date().toISOString();
  const id = timestamp + "_" + title.replace(/\s+/g, "_");

  btnUpload.disabled = true;
  btnUpload.textContent = "Uploading...";

  if ("serviceWorker" in navigator && "SyncManager" in window) {
    try {
      await window.idbKeyval.set(id, {
        id: id,
        ts: timestamp,
        title: title,
        image: capturedBlob,
      });
      const registration = await navigator.serviceWorker.ready;
      await registration.sync.register("sync-photos");

      window.app.showSyncStatus("Photo queued for upload...", false);
      resetCaptureUI();
      document.getElementById("nav-gallery").click();
    } catch (error) {
      console.error("Error queuing photo for sync:", error);
      await directUpload(title);
    }
  } else {
    await directUpload(title);
  }
}

async function directUpload(title) {
  try {
    const formData = new FormData();
    formData.append("title", title);
    formData.append("image", capturedBlob, "photo.jpg");

    const response = await fetch("/api/upload", {
      method: "POST",
      body: formData,
    });

    if (response.ok) {
      console.log("Photo uploaded successfully");
      resetCaptureUI();
      document.getElementById("nav-gallery").click();
    } else {
      throw new Error("Upload failed");
    }
  } catch (error) {
    console.error("Error uploading photo:", error);
    alert("Failed to upload photo. Please try again.");
    btnUpload.disabled = false;
    btnUpload.textContent = "Upload";
  }
}

function resetCaptureUI() {
  capturedBlob = null;
  canvasPreview.style.display = "none";
  titleGroup.style.display = "none";
  btnRetake.style.display = "none";
  btnUpload.style.display = "none";
  btnUpload.disabled = false;
  btnUpload.textContent = "Upload";
  photoTitle.value = "";
  if (fileInput) {
    fileInput.value = "";
  }
  if (mediaStream || (!fileUploadFallback.style.display || fileUploadFallback.style.display === "none")) {
    btnCapture.style.display = "inline";
  }
}

window.addEventListener("beforeunload", stopCamera);
