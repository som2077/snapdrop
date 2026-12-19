<div align="center">

<img src="mobile/assets/images/icon.png" alt="SnapDrop Logo" width="100" height="100" style="border-radius: 20px"/>

# SnapDrop

### Download Anything. From Anywhere.

**Universal Social Media Downloader** — YouTube, Instagram, TikTok, Facebook, Twitter/X, Pinterest, WhatsApp Status & More.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Python](https://img.shields.io/badge/Python-3.11-blue?logo=python)](backend/requirements.txt)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.110+-green?logo=fastapi)](backend/main.py)
[![React Native](https://img.shields.io/badge/React_Native-0.86-61DAFB?logo=react)](mobile/package.json)
[![Expo](https://img.shields.io/badge/Expo-57-000020?logo=expo)](mobile/package.json)
[![Render](https://img.shields.io/badge/Deploy-Render-46E3B7?logo=render)](render.yaml)

<br/>

> ⚡ Paste a link. Pick a quality. Download instantly — even 4K.

</div>

---

## ✨ Features

| Feature               | Details                                                                    |
| --------------------- | -------------------------------------------------------------------------- |
| 🎬 **Multi-Platform** | YouTube, Instagram, TikTok, Facebook, Twitter/X, Pinterest, Reddit & more  |
| 🎥 **Quality Picker** | 2160p (4K), 1440p (2K), 1080p (FHD), 720p (HD), 480p, **Audio Only (MP3)** |
| 📋 **Auto Clipboard** | App auto-detects video links copied to clipboard                           |
| 📤 **Share Sheet**    | Tap "Share" inside any app → Select SnapDrop → Done!                       |
| 🖼️ **Photo Albums**   | Download full Instagram / Pinterest carousels with one tap                 |
| 💾 **Gallery Saver**  | Files go directly to your phone's Gallery / DCIM folder                    |
| 🎵 **In-App Player**  | Play downloaded videos & audio inside the app                              |
| 🔒 **Privacy First**  | No user accounts, no tracking, fully self-hosted                           |
| 🚀 **Self-Hostable**  | One-click deploy to Render.com for free                                    |

---

## 🏗️ Architecture

```
📱 Android App (React Native + Expo)
   ├─ 📋 Auto Clipboard Link Detector
   ├─ 📤 Android Share Sheet Intent Handler
   ├─ ⬇️  Download Manager (with Progress Bar)
   └─ 💾 Gallery Saver (DCIM / MediaStore API)
              │
              │  HTTP REST + Media Streaming
              ▼
🖥️  Backend Engine (Python + FastAPI)
   ├─ 🔍 Metadata Extractor  (yt-dlp + gallery-dl)
   ├─ 🔀 FFmpeg Muxer         (merges 4K video + audio DASH streams live)
   └─ 🔒 Security Layer       (SSRF guard, rate limiter, filename sanitizer)
```

---

## 📁 Project Structure

```
snapdrop/
├── 📂 backend/                  # Python FastAPI backend
│   ├── main.py                  # API routes & app entry
│   ├── extractor.py             # yt-dlp / gallery-dl metadata engine
│   ├── streamer.py              # FFmpeg streaming & mux logic
│   ├── security.py              # SSRF protection, rate limiter
│   ├── tests/                   # Backend regression tests
│   ├── requirements.txt         # Python dependencies
│   ├── Dockerfile               # Production Docker image
│   └── start.sh                 # Dev/prod start script
│
├── 📂 mobile/                   # React Native (Expo) Android app
│   ├── src/app/
│   │   ├── index.tsx            # Main download screen
│   │   ├── settings.tsx         # App settings (backend URL)
│   │   └── _layout.tsx          # Tab navigation layout
│   ├── src/components/          # Reusable UI components
│   ├── src/services/            # API, download, storage services
│   ├── src/utils/               # Shared URL parsing helpers
│   ├── src/theme/               # Color palette & theme
│   └── tests/                   # Mobile unit tests
│
├── render.yaml                  # Render.com auto-deploy config
└── README.md
```

Module responsibilities and local verification commands are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## 🚀 Getting Started

### Prerequisites

- **Python** 3.11+
- **Node.js** 18+
- **FFmpeg** (auto-installed in Docker / Render)
- **Android Studio** or a physical Android device

---

### 🖥️ Run the Backend Locally

```bash
# Clone the repo
git clone https://github.com/YOUR_USERNAME/snapdrop.git
cd snapdrop/backend

# Create a virtual environment
python3 -m venv .venv
source .venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# Start the backend
bash start.sh
# ✅ Backend running at http://0.0.0.0:8000
```

> **Verify it's working:** Open `http://localhost:8000/api/health` — you should see `{"status":"ok","ffmpeg":true}`

---

### 📱 Run the Mobile App

```bash
cd mobile

# Install dependencies
npm install

# Start the Expo development server
npx expo start

# For physical Android device:
npx expo run:android
```

> **Connect App to Backend:**
> On a physical device, open the app → **Settings** tab → set **Backend URL** to `http://YOUR_PC_IP:8000`

---

### 📱 Connect Physical Android Device via USB

```bash
# Mirror ports from PC to phone over USB:
adb reverse tcp:8000 tcp:8000
adb reverse tcp:8081 tcp:8081
```

---

## ☁️ Deploy to Render (Free Tier)

Deploy the backend in minutes with zero configuration:

### Option 1 — Render Blueprint (Automatic)

1. Push this repo to **GitHub**
2. Go to [Render Dashboard](https://dashboard.render.com) → **New +** → **Blueprint**
3. Connect your GitHub repository
4. Render auto-detects [`render.yaml`](render.yaml) and deploys everything ✅

### Option 2 — Manual Docker Deploy

1. [Render Dashboard](https://dashboard.render.com) → **New +** → **Web Service**
2. Connect your GitHub repository, then set:

| Setting               | Value                |
| --------------------- | -------------------- |
| **Runtime**           | `Docker`             |
| **Dockerfile Path**   | `backend/Dockerfile` |
| **Docker Context**    | `backend`            |
| **Instance Type**     | `Free`               |
| **Health Check Path** | `/api/health`        |

3. Click **Deploy Web Service**

> After deploy, copy your Render URL (e.g. `https://snapdrop-api.onrender.com`) and paste it in the app's **Settings → Backend URL**.

---

## 🔒 Security

The backend includes a multi-layer security system:

- **SSRF Protection** — Blocks requests to private IPs, cloud metadata endpoints (`169.254.x.x`), and local network addresses
- **IP Rate Limiting** — Sliding-window rate limiter (60 requests/min per IP) prevents abuse
- **Filename Sanitizer** — Strips path traversal sequences and null bytes from filenames
- **FFmpeg Hardening** — Restricted protocol whitelist (`http,https,tcp,tls,crypto`), input timeouts, and `STDIN` disabled
- **Process Leak Guard** — All FFmpeg subprocesses are forcefully terminated in `finally` blocks to prevent zombie processes

---

## 🛠️ Tech Stack

### Backend

| Technology     | Purpose                                       |
| -------------- | --------------------------------------------- |
| **FastAPI**    | High-performance async REST API               |
| **yt-dlp**     | YouTube & universal media extractor           |
| **gallery-dl** | Instagram, Pinterest, Reddit photo downloader |
| **FFmpeg**     | On-the-fly video/audio muxing & transcoding   |
| **httpx**      | Async HTTP streaming proxy                    |
| **uvicorn**    | Production ASGI server                        |

### Mobile

| Technology             | Purpose                            |
| ---------------------- | ---------------------------------- |
| **React Native**       | Cross-platform mobile UI framework |
| **Expo SDK 57**        | Managed workflow, OTA updates      |
| **Expo Router**        | File-based tab navigation          |
| **expo-media-library** | Save files to device Gallery       |
| **expo-clipboard**     | Auto-detect links from clipboard   |
| **expo-video**         | In-app media player                |

---

## 📸 Screenshots

> _(Add your app screenshots here)_

---

## 🤝 Contributing

Contributions, issues, and feature requests are welcome!

1. Fork the project
2. Create your feature branch: `git checkout -b feature/amazing-feature`
3. Commit your changes: `git commit -m 'Add amazing feature'`
4. Push to the branch: `git push origin feature/amazing-feature`
5. Open a **Pull Request**

---

## 📄 License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.

---

## ⚠️ Disclaimer

SnapDrop is intended for **personal use only**. Please respect copyright laws and the Terms of Service of platforms you download from. The developers are not responsible for any misuse of this tool.

---

<div align="center">

Made with ❤️ using FastAPI, yt-dlp, and React Native

⭐ **Star this repo if you find it useful!** ⭐

</div>
