# InsectID

**AI-Assisted Insect Identification, Regional Risk Assessment & Field Safety System**

InsectID is a full-stack Final Year Project combining real-time computer vision, vector similarity search, clinical reference data, and a multi-agent safety assistant. Users can upload or capture photos of insects and arachnids, view confidence-gated species matches, explore regional species catalogs and first-aid toolkits, generate PDF summaries, and consult an interactive AI safety assistant.

> **Safety Notice:** InsectID is an educational and field-preparedness system. Automated identifications and first-aid notes may be incomplete or uncertain and must not replace professional medical advice. Never handle a potentially venomous specimen based solely on an app output; in any sting, bite, or allergic emergency, contact local emergency services (e.g., Rescue `1122`) or a qualified physician immediately.

---

## Key Features

- **Safety-Gated Visual Identification (`YOLO11m` + `BioCLIP-2` + `Qdrant`)**:
  - Evaluates image sharpness before inference.
  - Detects and crops insects using `best.pt` (`YOLO11m`), extracts `768`-dimensional `BioCLIP-2 (ViT-L/14)` embeddings, and performs cosine similarity search across `39,576` curated vectors (`83` species in local Qdrant) with per-threat confidence floors and ambiguity tie detection.
- **Species Directory & Regional Filtering**: Browse species profiles, danger levels (6-tier palette), habitats, local advisories, and GPS-matched hospital/emergency contacts.
- **First-Aid Toolkits & Clinical PDF Reports**: Access curated bite/sting care toolkits, DOs & DON'Ts, and downloadable ReportLab PDF scan summaries.
- **AI Safety Copilot (`LangGraph`)**: Streaming SSE multi-turn assistant supporting text queries, photo uploads, geolocation-aware safety advice, and admin diagnostics.
- **Accounts, History & Admin Workspace**: JWT authentication, optional Google OAuth, persistent scan history, user feedback review queue, CRUD management, and background dataset ingestion throttled by `WorkloadBalancer`.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite 8, Tailwind CSS 3, Framer Motion, React Router 7, Lucide Icons |
| **Backend** | Python 3.11+, FastAPI, Uvicorn, Pydantic v2, Motor (async MongoDB), ReportLab |
| **ML & Retrieval** | Ultralytics YOLO11m (`best.pt`), BioCLIP-2 (`ViT-L/14`), OpenCV, PyTorch, local Qdrant |
| **AI Assistant** | LangGraph, LangChain Core/OpenAI, OpenRouter / Groq / Gemini |

---

## Repository Structure

```text
InsectID/
├── backend_app/
│   ├── api/
│   │   ├── admin/                  # Admin dashboard, user & bulk dataset ingestion routes
│   │   ├── feedback/               # Identification correction & feedback queue
│   │   ├── identification_history/ # Saved scan persistence & sync
│   │   ├── insects/                # YOLO11 + BioCLIP-2 + Qdrant inference pipeline & species CRUD
│   │   ├── location/               # GPS region & hospital resolution
│   │   ├── medicines/              # Antivenom & treatment medicines CRUD
│   │   ├── ml_model/               # Place downloaded ML weights & Qdrant DB here (ignored in Git)
│   │   ├── multi_agent/            # LangGraph SSE Copilot & tools
│   │   ├── notifications/          # In-app notifications
│   │   ├── regions/                # Regional advisory & hospital CRUD
│   │   ├── reports/                # PDF report generation
│   │   ├── search/                 # Catalog search & autocomplete
│   │   ├── toolkits/               # First-aid toolkits CRUD
│   │   ├── treatments/             # First-aid DO/DON'T protocols CRUD
│   │   └── users/                  # Auth, profile, avatar, email verification, password reset
│   ├── core/                       # Settings, MongoDB client, uploads, WorkloadBalancer, PDF builder
│   ├── tests/                      # Unit & integration test suites
│   ├── main.py                     # FastAPI entrypoint
│   ├── seed_all_insects_mongo.py   # MongoDB catalog seeder
│   └── requirements.txt
├── frontend_app/
│   ├── public/                     # Static icons, PWA manifest, demo specimen photos
│   ├── src/
│   │   ├── components/             # Layout, Header, Sidebar, Modals, Admin panels, Common UI
│   │   ├── constants/              # Canonical 6-tier risk taxonomy
│   │   ├── contexts/               # AuthContext, LocationContext
│   │   ├── hooks/                  # useCopilotChat, usePersistedHistory, useNotifications, useSettings
│   │   ├── pages/                  # Home, Identify, Copilot, Catalog, Toolkits, History, Guide, Admin
│   │   └── utils/                  # Markdown renderer, formatting helpers
│   ├── package.json
│   └── vite.config.js
├── docs/                           # Architecture notes & evaluation documentation
├── .env.example
├── start_local.bat                 # One-click local Windows startup (backend + Vite dev server)
└── start_tunnel.bat                # Optional public LocalTunnel startup script
```

---

## ML Model Weights & Vector Database Setup (Required Before Running)

Large model weights, Qdrant vector storage, and reference images (~2.8 GB total) are stored separately from Git (uploaded to Google Drive). Download them from Google Drive and place them directly under `backend_app/api/ml_model/` with the exact structure below:

```text
backend_app/api/ml_model/
├── best.pt                                       # YOLO11m insect detector weights (~115 MB)
├── bioclip2_vit_l_14/
│   ├── open_clip_config.json                     # Tracked in Git
│   └── open_clip_model.safetensors               # BioCLIP-2 ViT-L/14 weights (~1.63 GB)
├── bioclip_reference_images/                     # YOLO-verified reference photos + classes.json + manifest.json (~574 MB)
└── qdrant_db/                                    # Pre-indexed Qdrant collection `insects_bioclip2` (~339 MB)
    ├── meta.json
    └── collection/
        └── insects_bioclip2/
            └── storage.sqlite
```

> **GPU Acceleration:** PyTorch automatically uses CUDA when a compatible NVIDIA GPU is available (`RTX 3050` or better recommended) and falls back to CPU otherwise.

---

## Getting Started

### Prerequisites

- **Python** `3.11+`
- **Node.js** `18+` and `npm`
- **MongoDB** (local instance at `mongodb://localhost:27017` or MongoDB Atlas URI)
- Downloaded ML assets placed in `backend_app/api/ml_model/` (see above)

### 1. Clone the Repository

```bash
git clone https://github.com/maazkhanmaaz366-arch/InsectID.git
cd InsectID
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` in the repository root and update your credentials:

```powershell
Copy-Item .env.example .env
```

Minimum required settings in `.env`:

```env
DATABASE_URL=mongodb://localhost:27017/insectid
JWT_SECRET_KEY=replace-with-a-strong-random-secret
FRONTEND_URL=http://localhost:5173
```

Optional frontend overrides (`frontend_app/.env`):

```powershell
Copy-Item frontend_app/.env.example frontend_app/.env
```

Set `VITE_API_URL` only if the API is not served via the default Vite proxy (`127.0.0.1:8001`), and `VITE_GOOGLE_CLIENT_ID` if enabling Google Sign-In.

### 3. Install Backend Dependencies & Seed MongoDB

```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r backend_app/requirements.txt
```

Make sure MongoDB is running, then populate the initial insect, region, medicine, toolkit, and treatment collections (if starting from an empty database):

```powershell
cd backend_app
python seed_all_insects_mongo.py
cd ..
```

### 4. Install Frontend Dependencies

```powershell
cd frontend_app
npm install
cd ..
```

---

## Running the Application

### Option A: One-Click Windows Launcher

```powershell
.\start_local.bat
```

This launches the FastAPI server (`http://127.0.0.1:8001`), waits for `/health`, starts the Vite dev server (`http://127.0.0.1:5173`), and opens the app in your browser.

### Option B: Manual Startup (Two Terminals)

**Terminal 1 — FastAPI Backend:**

```powershell
.\venv\Scripts\Activate.ps1
cd backend_app
python -m uvicorn main:app --reload --host 127.0.0.1 --port 8001
```

- Health check: `http://127.0.0.1:8001/health`
- Interactive Swagger docs: `http://127.0.0.1:8001/docs`

**Terminal 2 — React + Vite Frontend:**

```powershell
cd frontend_app
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api/*` and `/images/*` to `http://127.0.0.1:8001`.

---

## Verification & Testing

**Frontend Lint & Production Build:**

```powershell
cd frontend_app
npm run lint
npm run build
```

**Backend Unit Tests:**

```powershell
.\venv\Scripts\Activate.ps1
cd backend_app
pytest
```

---

## Environment Variable Reference

| Variable | Scope | Required | Description |
| :--- | :--- | :--- | :--- |
| `DATABASE_URL` | Backend | Yes | MongoDB connection string |
| `JWT_SECRET_KEY` | Backend | Yes | Secret key used to sign JWT access tokens |
| `FRONTEND_URL` | Backend | Recommended | Browser origin allowed by CORS & email links |
| `CORS_ORIGINS` | Backend | Optional | Comma-separated additional allowed origins |
| `GOOGLE_CLIENT_ID` | Backend | Optional | Google OAuth 2.0 Client ID |
| `OPENROUTER_API_KEY` | Backend | Optional | API key for AI Copilot LLM |
| `GROQ_API_KEY` / `GEMINI_API_KEY` | Backend | Optional | Alternative LLM provider keys |
| `SMTP_SERVER`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL` | Backend | Optional | SMTP settings for verification/reset emails |
| `VITE_API_URL` | Frontend | Optional | External API base URL (empty uses Vite proxy) |
| `VITE_GOOGLE_CLIENT_ID` | Frontend | Optional | Public Google OAuth Client ID for Sign-In |
