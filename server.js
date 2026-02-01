require("dotenv").config();
const express = require("express");
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const webpush = require("web-push");

const app = express();
const PORT = process.env.PORT || 3000;

const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY;
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY;
const VAPID_EMAIL = process.env.VAPID_EMAIL;

webpush.setVapidDetails(VAPID_EMAIL, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

const SUBSCRIPTIONS_FILE = path.join(__dirname, "subscriptions.json");
let subscriptions = [];

try {
  if (fs.existsSync(SUBSCRIPTIONS_FILE)) {
    subscriptions = JSON.parse(fs.readFileSync(SUBSCRIPTIONS_FILE, "utf8"));
  }
} catch (error) {}

function saveSubscriptions() {
  try {
    fs.writeFileSync(
      SUBSCRIPTIONS_FILE,
      JSON.stringify(subscriptions, null, 2),
    );
  } catch (error) {}
}

const PHOTOS_FILE = path.join(__dirname, "photos.json");
let photos = [];

try {
  if (fs.existsSync(PHOTOS_FILE)) {
    photos = JSON.parse(fs.readFileSync(PHOTOS_FILE, "utf8"));
  }
} catch (error) {}

function savePhotos() {
  try {
    fs.writeFileSync(PHOTOS_FILE, JSON.stringify(photos, null, 2));
  } catch (error) {}
}

const uploadsDir = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname) || ".jpg";
    cb(null, uniqueSuffix + ext);
  },
});

const upload = multer({
  storage: storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith("image/")) {
      cb(null, true);
    } else {
      cb(new Error("Only image files are allowed"));
    }
  },
});

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));
app.use("/uploads", express.static(uploadsDir));

app.get("/api/photos", (req, res) => {
  res.json(
    photos.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)),
  );
});

app.post("/api/upload", upload.single("image"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No image file provided" });
    }

    const photo = {
      id: req.body.id || Date.now().toString(),
      title: req.body.title || "Untitled",
      filename: req.file.filename,
      timestamp: req.body.timestamp || new Date().toISOString(),
    };

    photos.push(photo);
    savePhotos();

    await sendPushNotifications(photo.title);

    res.json({ success: true, id: photo.id, filename: photo.filename });
  } catch (error) {
    res.status(500).json({ error: "Failed to upload photo" });
  }
});

app.post("/api/subscribe", (req, res) => {
  try {
    const { subscription } = req.body;

    if (!subscription || !subscription.endpoint) {
      return res.status(400).json({ error: "Invalid subscription" });
    }

    const exists = subscriptions.find(
      (s) => s.endpoint === subscription.endpoint,
    );
    if (!exists) {
      subscriptions.push(subscription);
      saveSubscriptions();
    }

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: "Failed to save subscription" });
  }
});

app.post("/api/unsubscribe", (req, res) => {
  try {
    const { endpoint } = req.body;

    if (!endpoint) {
      return res.status(400).json({ error: "Invalid endpoint" });
    }

    subscriptions = subscriptions.filter((s) => s.endpoint !== endpoint);
    saveSubscriptions();

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: "Failed to remove subscription" });
  }
});

async function sendPushNotifications(photoTitle) {
  const payload = JSON.stringify({
    title: "New Photo!",
    body: `Photo "${photoTitle}" uploaded.`,
    url: "/",
  });

  const failedSubscriptions = [];

  for (const subscription of subscriptions) {
    try {
      await webpush.sendNotification(subscription, payload);
    } catch (error) {
      console.error(
        "Push notification error:",
        error.statusCode || error.message,
      );
      failedSubscriptions.push(subscription.endpoint);
    }
  }

  if (failedSubscriptions.length > 0) {
    subscriptions = subscriptions.filter(
      (s) => !failedSubscriptions.includes(s.endpoint),
    );
    saveSubscriptions();
  }
}

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.use((error, req, res, next) => {
  res.status(500).json({ error: error.message });
});

app.listen(PORT, () => {
  console.log(`Web2 PWA server running`);
});
