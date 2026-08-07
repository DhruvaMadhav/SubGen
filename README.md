# SubGen — Fast. Accurate. Beautiful Subtitles.

SubGen is a complete, production-ready full-stack web application that automatically transcribes audio or video files into highly accurate subtitles, offers real-time customizable preview templates, and lets users download subtitle files (SRT, VTT, ASS, TXT) or burn styled subtitles directly into output video frames using FFmpeg.

Designed with SaaS aesthetics, SubGen operates fully dark-mode by default, utilizes modern glassmorphic components, and loads zero distractive login forms.

---

## Folder Structure

```text
SubGen/
├── backend/
│   ├── app/
│   │   ├── __init__.py      # Package indicator
│   │   ├── main.py          # FastAPI server, endpoints, format generator
│   │   ├── transcribe.py    # FFmpeg audio extractor & Faster-Whisper transcriber
│   │   ├── burn.py          # ASS stylesheet generator & FFmpeg burn-in process
│   │   ├── subtitle_style.py # Shared style schema loader, resolution & layout
│   │   └── nlp.py           # Speech metadata analytics & summaries/chapters
│   ├── tests/
│   │   └── test_style_parity.py  # Preview/export styling parity checks
│   ├── requirements.txt     # Python backend dependencies
│   └── .venv/               # Local virtual environment
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── LandingPage.jsx       # Hero view & Drag-and-Drop file picker
│   │   │   ├── ProcessingScreen.jsx  # Interactive workflow stages & upload bar
│   │   │   ├── Workspace.jsx         # Editor Dashboard Layout Coordinator
│   │   │   ├── VideoPlayer.jsx       # HTML5 player & CSS-rendered live overlays
│   │   │   ├── Editor.jsx            # Synchronized caption timing/text editor
│   │   │   ├── Customizer.jsx        # Subtitle style slider dashboard
│   │   │   ├── AnalyticsPanel.jsx    # Word-stats, speaking WPM, and Chapters
│   │   │   └── Exporter.jsx          # File downloader & FFmpeg polling status
│   │   ├── App.jsx                   # Central state machine & Demo injects
│   │   ├── subtitleStyle.js          # Shared style schema, resolution & layout
│   │   ├── main.jsx                  # React entry renderer
│   │   └── index.css                 # Core CSS design system
│   ├── index.html                    # SEO head & root div
│   ├── package.json                  # Vite configuration & npm requirements
│   └── vite.config.js                # Vite builder configs
├── shared/
│   └── subtitle-style.json           # THE subtitle style schema (both sides read it)
└── README.md                         # Product Documentation (This file)
```

---

## Subtitle Styling Pipeline

There is exactly one subtitle style object, and `shared/subtitle-style.json` defines it.
Both `frontend/src/subtitleStyle.js` and `backend/app/subtitle_style.py` load that file, so
the property names, the defaults and the layout maths cannot drift apart.

```text
shared/subtitle-style.json
        │
        ├── frontend/src/subtitleStyle.js ── live preview ── style panel ── local overrides
        │                                          │
        │                                   Exporter resolves global + per-cue overrides
        │                                          ▼
        └── backend/app/subtitle_style.py ── burn.py ── .ass stylesheet ── burned video
```

- **Reference frame.** Every pixel value is authored against a frame `referenceHeight`
  (720) tall. The preview scales by `picture height ÷ 720`, the ASS writer by
  `PlayResY ÷ 720`. A 24px font therefore covers the same slice of the frame in the
  editor and in the download, whatever the window size or the video resolution.
- **Whole objects, not fields.** The export request serialises the entire resolved style
  per cue. A new property added to the schema reaches the backend with no code changes.
- **Nothing is dropped in silence.** `report_style_support()` prints a line for any
  property the renderer could not reproduce exactly, and the schema's `burnSupport`
  section records why. Two properties are genuinely unrenderable by libass and are
  listed there: `borderRadius` (its boxes are rectangular) and `highlightBackground`
  (which the preview does not draw either).
- **Parity is tested.** `backend/tests/test_style_parity.py` nudges every property in the
  schema and asserts the generated ASS changes, so a property that stops reaching the
  burned video fails the suite instead of shipping.

```bash
cd backend && .venv/bin/python tests/test_style_parity.py
```

---

## Technology Stack

- **Frontend**: React, Vite, Axios, Lucide Icons, and Vanilla CSS variables (Custom Scrollbars, Glassmorphism, animations).
- **Backend**: FastAPI (Python), Uvicorn, Python-Multipart, PyAV, Jinja2.
- **Transcription**: Faster-Whisper (CTranslate2 implementation of OpenAI Whisper, offering 4x speed increases on standard CPUs with a base footprint).
- **Rendering & Processing**: FFmpeg (used for audio extraction and frame-level `.ass` subtitles burn-in).

---

## API Documentation

### 1. Upload & Transcribe Media
- **Endpoint**: `POST /api/upload`
- **Content-Type**: `multipart/form-data`
- **Request Parameters**:
  - `file`: Media File (Supported: `.mp4`, `.mkv`, `.mov`, `.avi`, `.mp3`, `.wav`, `.m4a`)
  - `max_chars`: Integer (Default: 42)
- **Response**: `200 OK`
```json
{
  "file_id": "a98b7c-1234-abcd",
  "filename": "interview.mp4",
  "size": 18450200,
  "duration": 42.5,
  "language": "English",
  "subtitles": [
    { "id": 1, "start": 0.0, "end": 2.4, "text": "Welcome to our podcast today." }
  ],
  "transcript": "Welcome to our podcast today...",
  "summary": "This clip contains the introduction of a podcast discussion...",
  "chapters": [
    { "time": "00:00:00", "seconds": 0.0, "title": "Introduction" }
  ],
  "word_count": 5,
  "reading_time_min": 0.1,
  "speaking_speed_wpm": 125.0
}
```

### 2. Trigger Subtitle Burn-In
- **Endpoint**: `POST /api/burn`
- **Content-Type**: `application/json`
- **Request Body**:
```json
{
  "file_id": "a98b7c-1234-abcd",
  "subtitles": [
    { "id": 1, "start": 0.0, "end": 2.4, "text": "Welcome to our podcast today." }
  ],
  "style": {
    "fontFamily": "Arial",
    "fontSize": 24,
    "fontWeight": "bold",
    "textColor": "#FFFFFF",
    "outlineColor": "#000000",
    "outlineThickness": 2.0,
    "shadow": 2,
    "backgroundBox": false,
    "backColor": "#000000",
    "backgroundOpacity": 0.5,
    "borderRadius": 4,
    "alignment": "center",
    "bottomOffset": 30,
    "safeMargin": 20,
    "lineSpacing": 1.3
  }
}
```
- **Response**: `200 OK`
```json
{
  "task_id": "task-abc-123",
  "status": "pending"
}
```

### 3. Check Burn Status
- **Endpoint**: `GET /api/burn/status/{task_id}`
- **Response**: `200 OK`
```json
{
  "status": "processing",
  "progress": 42,
  "result_url": null,
  "error": null
}
```
*(Progress reaches 100 and status changes to `"completed"` once finished, returning the `result_url`).*

### 4. Download Burned Video
- **Endpoint**: `GET /api/download/video/{task_id}`
- **Response**: `200 OK` (Streams MP4 file payload as attachment)

### 5. Export Subtitle File
- **Endpoint**: `POST /api/download/format`
- **Content-Type**: `application/x-www-form-urlencoded`
- **Payload**:
  - `format`: String (`"srt"`, `"vtt"`, `"ass"`, `"txt"`)
  - `subtitles_json`: JSON String of subtitles array
  - `style_json`: (Optional) JSON String of style dictionary
- **Response**: `200 OK` (Returns generated text file as browser download attachment)

---

## Installation & Setup

### Prerequisites
Make sure you have `FFmpeg` installed on your machine.
- **macOS**: `brew install ffmpeg`
- **Windows**: Download binaries and add to system PATH.
- **Linux**: `sudo apt install ffmpeg`

### 1. Setup Backend
1. Navigate into the backend folder:
   ```bash
   cd backend
   ```
2. Create virtual environment and activate it:
   ```bash
   python3 -m venv .venv
   source .venv/bin/activate  # Windows: .venv\Scripts\activate
   ```
3. Install dependencies:
   ```bash
   pip install --upgrade pip
   pip install -r requirements.txt
   ```
4. Start the backend:
   ```bash
   python3 -m uvicorn app.main:app --host 127.0.0.1 --port 8000
   ```

### 2. Setup Frontend
1. In a separate terminal shell, navigate to the frontend folder:
   ```bash
   cd frontend
   ```
2. Install npm packages:
   ```bash
   npm install
   ```
3. Run local Vite development server:
   ```bash
   npm run dev
   ```
4. Open [http://localhost:5173](http://localhost:5173) in your browser.

---

## Configuration

Set up environment variables in `backend/.env` (optional):
- `WHISPER_MODEL`: Default is `base`. Can be set to `tiny`, `small`, `medium`, or `large-v3`.
- `GEMINI_API_KEY`: If provided, subtitle analysis summaries and content chapters will use Google's Gemini API for semantic understanding instead of local text parser fallbacks.
- `SUBGEN_TEMP_DIR`: Directory where files are processed. Defaults to `/tmp/subgen` (or Windows temp equivalents).

---

## Production Deployment Guide

### Backend Production Configuration
For standard production servers, Uvicorn should be run behind a process manager like Gunicorn, using systemd to ensure reliability.

1. **Gunicorn Setup**:
   Create a `gunicorn_conf.py` or execute:
   ```bash
   gunicorn app.main:app -w 4 -k uvicorn.workers.UvicornWorker --bind 0.0.0.0:8000 --timeout 600
   ```
   *(Ensure worker counts and timeout limits are large enough, since speech transcribing is CPU bound).*

2. **Systemd Service**:
   Create `/etc/systemd/system/subgen-backend.service`:
   ```ini
   [Unit]
   Description=SubGen FastAPI Daemon
   After=network.target

   [Service]
   User=deploy
   WorkingDirectory=/var/www/SubGen/backend
   ExecStart=/var/www/SubGen/backend/.venv/bin/gunicorn app.main:app -w 2 -k uvicorn.workers.UvicornWorker --bind 127.0.0.1:8000 --timeout 600
   Restart=always

   [Install]
   WantedBy=multi-user.target
   ```

### Frontend Production Configuration
Vite builds optimized static files that can be served via Nginx or Vercel.

1. **Build the bundle**:
   ```bash
   cd frontend
   npm run build
   ```
2. **Nginx Reverse Proxy Config**:
   Configure Nginx `/etc/nginx/sites-available/subgen` to serve the static frontend bundle and reverse proxy API requests to FastAPI:
   ```nginx
   server {
       listen 80;
       server_name subgen.app;

       # Frontend bundle
       location / {
           root /var/www/SubGen/frontend/dist;
           index index.html;
           try_files $uri $uri/ /index.html;
       }

       # Backend API requests proxy
       location /api/ {
           proxy_pass http://127.0.0.1:8000;
           proxy_http_version 1.1;
           proxy_set_header Upgrade $http_upgrade;
           proxy_set_header Connection 'upgrade';
           proxy_set_header Host $host;
           proxy_cache_bypass $http_upgrade;
           
           # Increase upload limit to support large video files
           client_max_body_size 500M;
           
           # Adjust read timeouts for long transcriptions
           proxy_read_timeout 600s;
           proxy_connect_timeout 600s;
       }
   }
   ```
