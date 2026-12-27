# VoxBridge AI — Real-Time Multilanguage Speech-to-Speech Communication System

**VoxBridge AI** is an MCA academic web application built to help users communicate across language barriers through **text**, **voice** (sequential speech-to-text → translation → text-to-speech), and **image OCR** translation. All translation inference runs locally on CPU using the cached **Facebook NLLB-200 Distilled 600M** model, with zero dependency on paid third-party translation APIs.

> **Status note:** This project is designed for local execution and academic evaluation. It is **not** deployed publicly.

---

## Table of Contents

1. [Project Overview & Objectives](#1-project-overview--objectives)
2. [Technology Stack & System Architecture](#2-technology-stack--system-architecture)
3. [Key Features](#3-key-features)
4. [Latest UI/UX & Accessibility Improvements](#4-latest-uiux--accessibility-improvements)
5. [Supported Languages (30 Verified NLLB-200 Codes)](#5-supported-languages-30-verified-nllb-200-codes)
6. [Sentence-Level Translation Splitting](#6-sentence-level-translation-splitting)
7. [System Requirements & Hardware Considerations](#7-system-requirements--hardware-considerations)
8. [Windows Installation & Local Setup](#8-windows-installation--local-setup)
9. [API Endpoints Overview](#9-api-endpoints-overview)
10. [Automated Test & Verification Results](#10-automated-test--verification-results)
11. [Known Limitations](#11-known-limitations)
12. [Security Notes](#12-security-notes)
13. [Future Enhancements](#13-future-enhancements)
14. [Project Folder Structure](#14-project-folder-structure)
15. [Pushing to GitHub](#15-pushing-to-github)

---

## 1. Project Overview & Objectives

VoxBridge AI provides a unified, authenticated web interface for multilingual communication across **15 Indian** and **15 Foreign** languages. The project demonstrates full-stack software engineering, RESTful microservice integration, secure authentication, relational data modeling, and local AI/OCR inference.

**Core objectives:**
- Enable secure user registration, login, and stateless JWT-based session handling.
- Allow users to choose source and target languages visually from a dedicated Language Selection screen with SVG flags.
- Translate typed text, spoken browser input, and text extracted from uploaded images using the real **NLLB-200 Distilled 600M** model.
- Preserve per-user translation history (`TEXT`, `VOICE`, and `IMAGE`) in **MySQL 8** using `utf8mb4` encoding.
- Deliver a responsive, accessible dark futuristic interface using pure HTML5, CSS3, and Vanilla JavaScript without frontend frameworks.

---

## 2. Technology Stack & System Architecture

### Technology Stack

| Layer | Technologies & Pinned Versions |
|---|---|
| **Frontend** | HTML5, CSS3, Vanilla JavaScript, Browser Web Speech API (`SpeechRecognition`, `SpeechSynthesis`) |
| **Backend** | Java 21, Spring Boot `3.4.5`, Spring Web, Spring Data JPA, Spring Security, Jakarta Bean Validation, JJWT `0.12.6`, Maven |
| **AI Translation Service** | Python `3.12.3`, Flask `2.2.5`, Werkzeug `2.3.8`, Hugging Face Transformers `5.18.0`, PyTorch `2.14.1` (CPU), Hugging Face Hub `1.33.0`, SentencePiece `0.2.2`, tokenizers `0.23.2`, safetensors `0.8.0`, NumPy `1.26.4`, Waitress `2.1.2` |
| **Image OCR** | Tesseract OCR `5.5`, pytesseract `0.3.13`, Pillow `10.3.0` |
| **Database** | MySQL 8 (`utf8mb4` / `utf8mb4_unicode_ci`, InnoDB) |

### System Architecture

```mermaid
flowchart LR
    B["Browser Frontend (HTML5 / CSS3 / Vanilla JS + Web Speech API)"]
    S["Spring Boot 3.4.5 Backend (Java 21 + Security + JWT + JPA)"]
    M[("MySQL 8 Database (voxbridge_db, utf8mb4)")]
    F["Python Flask Microservice (127.0.0.1:5001)"]
    N["NLLB-200 Distilled 600M (Local HF Cache, CPU)"]
    T["Tesseract OCR + pytesseract + Pillow"]

    B -->|"REST API + JWT (localhost:8080/api)"| S
    S --> M
    S -->|"HTTP (internal only)"| F
    F --> N
    F --> T
```

- **Text translation flow:** Browser → Spring Boot `POST /api/translations/text` → Flask `POST /translate` (NLLB-200) → MySQL `translation_history` → JSON response.
- **Voice translation flow:** Browser `SpeechRecognition` → editable recognized text → Spring Boot `POST /api/translations/text` (`translationType: "VOICE"`) → Flask `POST /translate` → MySQL history → Browser `SpeechSynthesis` playback.
- **Image OCR flow:** Image upload → Spring Boot `POST /api/translations/image` → Flask `POST /ocr` (Tesseract) → Flask `POST /translate` (NLLB-200) → MySQL history → JSON response.

The browser communicates **only** with the Spring Boot backend (`http://localhost:8080/api`). The Flask microservice binds to `127.0.0.1:5001` for internal backend calls only.

---

## 3. Key Features

- **User Authentication:** Account registration, login, BCrypt password hashing, stateless HS256 JWT authentication, protected endpoints, user profile retrieval (`/api/auth/me`), and logout.
- **Dedicated Language Selection Page:** Grouped **Indian Languages (15)** and **Foreign Languages (15)** with standalone SVG flag icons (including the Karnataka yellow-and-red flag for Kannada), source/target slot highlighting, swap control, live search filtering, `sessionStorage` pair persistence, and Continue action leading directly into the Dashboard.
- **Text Translation:** Translate up to 2,000 characters across all 30 verified languages with synchronized source/target selectors, language swap, paragraph preservation, copy, clear, live character counter, and speech playback.
- **Voice Translation:** Sequential browser `SpeechRecognition` → NLLB-200 translation → `SpeechSynthesis` workflow with Start/Stop controls, editable recognized text, Stop Audio, Copy, and unsupported-browser/permission handling. *(Sequential workflow — not simultaneous live interpretation.)*
- **Image OCR Translation:** Upload PNG, JPEG, WEBP, BMP, or TIFF images (up to 5 MB), preview safely, extract text in memory via Tesseract OCR (`pytesseract` + `Pillow`), and translate the extracted text into the chosen target language. *(English `eng` OCR data installed locally — see [Known Limitations](#11-known-limitations).)*
- **Translation History:** Stored in MySQL 8 (`utf8mb4`), strictly scoped to each authenticated user's ID, with type filter (`TEXT`, `VOICE`, `IMAGE`), pagination, detail view modal, Copy/Listen actions, and permanent delete.

---

## 4. Latest UI/UX & Accessibility Improvements

The frontend (`frontend/index.html`, `frontend/features.html`, `frontend/about.html`, `frontend/css/styles.css`, and `frontend/js/*.js`) uses a unified dark futuristic SaaS design system (`#080D20` background, `#111A35` surface cards, `#22D3EE` cyan, `#3B82F6` blue, `#7C3AED` purple accents, `#F8FAFC` main text, `#A5B4CC` muted text) with zero external CSS/JS libraries:

- **Public Multi-Page Showcase & Shared 3D Rotating Globe:**
  - **Home (`frontend/index.html`):** Sticky glassmorphic header, subtle radial-masked precision grid backdrop, two-column hero (**Text LEFT, 3D Globe RIGHT**), Core Capabilities overview (3 cards), 3-step How It Works, verified 15 Indian + 15 Foreign language coverage pills, Technology Overview strip, Final CTA, and footer.
  - **Features (`frontend/features.html`):** Dedicated public page detailing all 6 implemented modules, verified 30-language breakdown, transparency notes, and CTA.
  - **About (`frontend/about.html`):** Dedicated public page covering project introduction, problem statement, objectives, 5-step workflow + 3 input paths, system architecture, technology stack, 30 languages with NLLB-200 codes, scope & limitations, and conclusion.
  - **Shared 3D Globe (`frontend/js/globe.js`):** Single reusable Canvas 2D orthographic 3D globe module used across Home, Features, About, Login, and Registration (`325.6 × 325.6 px` desktop), with continent polygons, graticule lines, atmospheric glow, 8 elevated great-circle arcs, animated nodes, and the 6 floating language labels (`English`, `हिन्दी`, `ಕನ್ನಡ`, `Español`, `Français`, `日本語`) rendered safely via `textContent` with duplicate prevention and `destroy()` teardown.
- **Consistent Branding & Icons:** Unified glowing globe SVG brand logo across Home, Features, About, Auth, Language Selection, Dashboard sidebar, and footer, plus 18px inline SVG sidebar navigation icons, user profile avatar badge, and aligned SVG action icons.
- **Responsive Design & Mobile Navigation:** Fluid layouts tuned across `1440px`, `1280px`, `768px` (including compact two-column tablet Login/Registration), `390px`, and `360px` viewports, with mobile hamburger menus on public pages, a collapsible Dashboard drawer (`#dashboard-menu-toggle` / `#dashboard-nav-panel`), and a sticky bottom Continue bar on the Language Selection screen.
- **Language Search & Pair Synchronization:** Real-time search input across both Indian and Foreign groups (filtering by name, native script, or NLLB code) with Clear button and empty-match state. Changing source/target languages in Text, Voice, or Image views keeps the Dashboard topbar language-pair badge synchronized.
- **Authentication Usability & Inline Validation:** Two-column Login/Registration layout (**Form LEFT, 3D Globe RIGHT**), ARIA-compliant `tablist` / `tabpanel` switching with roving `tabindex` and arrow/Home/End keys, bottom switch links, show/hide password toggle buttons, persistent password hint (`Use 8 to 72 characters.`), and inline backend `fieldErrors`.
- **Translation Feedback & Shortcuts:** Reusable CSS button loading spinner (`.btn-loading::before`), styled `<kbd>Ctrl</kbd> + <kbd>Enter</kbd>` shortcut for text translation, live character counter with amber (`≥ 1800`) and red (`≥ 1950`) warnings, temporary inline `"Copied!"` confirmation feedback, voice status indicator with pulsing red dot while listening, and OCR step-by-step progress status (`#image-progress-status`).
- **Image OCR Polish & Accessibility:** Keyboard-accessible `.sr-only` file input with `.dropzone:focus-within` ring, checkerboard background behind transparent image previews, and `rows="6"` readable OCR/translation textareas. British flag (`gb.svg`) aspect ratio corrected to avoid cropping.
- **History Modals & Skeleton Loading:** Shimmer skeleton loading cards replace plain loading text. The Translation Details modal supports `Escape` close, `Tab`/`Shift+Tab` focus trap, and focus restoration to the triggering button. Destructive deletes use a dark-themed in-app confirmation dialog (`#confirm-modal`, `role="alertdialog"`, Cancel focused by default) instead of `window.confirm()`, and deleting the sole remaining record on a page after page 1 automatically steps back to the previous page.
- **Toast Notifications & Reduced Motion:** Distinct `toast-info`, `toast-success`, `toast-warning`, and `toast-error` styles with an accessible dismiss button (`#toast-close-btn`), `role="status"`/`role="alert"` announcements (`aria-live="polite"` on voice status), and `prefers-reduced-motion` support across CSS animations.

---

## 5. Supported Languages (30 Verified NLLB-200 Codes)

All 30 language codes in [`translation-service/languages.py`](translation-service/languages.py) were verified against the locally cached `facebook/nllb-200-distilled-600M` tokenizer (`local_files_only=True`; none map to `unk_token_id = 3`). Manipuri in Meitei Mayek script (`mni_Mtei`) returned `unk_token_id = 3` and is intentionally excluded; Manipuri uses `mni_Beng` (Bengali script).

### Indian Languages (15)

| # | Language | Native Name | NLLB Code | Flag Asset | Speech Tag | OCR Code |
|---|---|---|---|---|---|---|
| 1 | Kannada | ಕನ್ನಡ | `kan_Knda` | `karnataka.svg` | `kn-IN` | `kan` |
| 2 | Hindi | हिन्दी | `hin_Deva` | `in.svg` | `hi-IN` | `hin` |
| 3 | Telugu | తెలుగు | `tel_Telu` | `in.svg` | `te-IN` | `tel` |
| 4 | Tamil | தமிழ் | `tam_Taml` | `in.svg` | `ta-IN` | `tam` |
| 5 | Malayalam | മലയാളം | `mal_Mlym` | `in.svg` | `ml-IN` | `mal` |
| 6 | Marathi | मराठी | `mar_Deva` | `in.svg` | `mr-IN` | `mar` |
| 7 | Bengali | বাংলা | `ben_Beng` | `in.svg` | `bn-IN` | `ben` |
| 8 | Gujarati | ગુજરાતી | `guj_Gujr` | `in.svg` | `gu-IN` | `guj` |
| 9 | Punjabi | ਪੰਜਾਬੀ | `pan_Guru` | `in.svg` | `pa-IN` | `pan` |
| 10 | Urdu | اردو | `urd_Arab` | `in.svg` | `ur-PK` | `urd` |
| 11 | Assamese | অসমীয়া | `asm_Beng` | `in.svg` | `as-IN` | `asm` |
| 12 | Odia | ଓଡ଼ିଆ | `ory_Orya` | `in.svg` | `or-IN` | `ori` |
| 13 | Kashmiri (Arabic script) | کٲشُر | `kas_Arab` | `in.svg` | `ks-IN` | `kas` |
| 14 | Manipuri / Meitei (Bengali script) | মৈতৈলোন্ | `mni_Beng` | `in.svg` | `mni-IN` | `mni` |
| 15 | Maithili | मैथिली | `mai_Deva` | `in.svg` | `mai-IN` | `mai` |

### Foreign Languages (15)

| # | Language | Native Name | NLLB Code | Flag Asset | Speech Tag | OCR Code |
|---|---|---|---|---|---|---|
| 1 | English | English | `eng_Latn` | `gb.svg` | `en-US` | `eng` |
| 2 | Spanish | Español | `spa_Latn` | `es.svg` | `es-ES` | `spa` |
| 3 | French | Français | `fra_Latn` | `fr.svg` | `fr-FR` | `fra` |
| 4 | German | Deutsch | `deu_Latn` | `de.svg` | `de-DE` | `deu` |
| 5 | Arabic | العربية | `arb_Arab` | `sa.svg` | `ar-SA` | `ara` |
| 6 | Chinese (Simplified) | 简体中文 | `zho_Hans` | `cn.svg` | `zh-CN` | `chi_sim` |
| 7 | Japanese | 日本語 | `jpn_Jpan` | `jp.svg` | `ja-JP` | `jpn` |
| 8 | Korean | 한국어 | `kor_Hang` | `kr.svg` | `ko-KR` | `kor` |
| 9 | Portuguese | Português | `por_Latn` | `pt.svg` | `pt-PT` | `por` |
| 10 | Russian | Русский | `rus_Cyrl` | `ru.svg` | `ru-RU` | `rus` |
| 11 | Italian | Italiano | `ita_Latn` | `it.svg` | `it-IT` | `ita` |
| 12 | Dutch | Nederlands | `nld_Latn` | `nl.svg` | `nl-NL` | `nld` |
| 13 | Turkish | Türkçe | `tur_Latn` | `tr.svg` | `tr-TR` | `tur` |
| 14 | Indonesian | Bahasa Indonesia | `ind_Latn` | `id.svg` | `id-ID` | `ind` |
| 15 | Thai | ไทย | `tha_Thai` | `th.svg` | `th-TH` | `tha` |

*(Adding languages enables NLLB-200 text translation only; OCR language packs and browser speech voices depend on local installations — see [Known Limitations](#11-known-limitations).)*

---

## 6. Sentence-Level Translation Splitting

Under greedy decoding (`NLLB_NUM_BEAMS=1`), NLLB-200 can emit an early end-of-sequence token (`</s>`) after the first sentence when translating multi-sentence text as a single chunk. [`translation-service/translator.py`](translation-service/translator.py) splits every input into paragraph- and sentence-level segments before calling `model.generate(...)` sequentially under the single-model thread lock:

- **Multilingual punctuation:** Splits on `.`, `!`, `?`, `।`, `॥`, `۔`, `؟` followed by whitespace, and full-width CJK `。`, `！`, `？` with optional whitespace.
- **Abbreviation protection:** Avoids splitting on common abbreviations (`mr`, `mrs`, `ms`, `dr`, `prof`, `sr`, `jr`, `st`, `vs`, `etc`, `e.g`, `i.e`).
- **Decimal preservation:** Keeps numbers such as `3.14` and `99.9%` intact because no whitespace follows the decimal point.
- **Paragraph & newline preservation:** Normalizes CRLF, preserves single newlines (`\n`), blank-line paragraph breaks (`\n\n`), whitespace-only blank lines, and no-space CJK sentence joins.
- **Long-sentence fallback:** Individual sentences exceeding `CHUNK_CHAR_LIMIT` (400 characters) split at word boundaries.
- **API compatibility:** Response schemas remain unchanged; `chunksProcessed` reports the number of segments translated, and `split_text_into_chunks()` remains as a compatibility wrapper.
- **Transformers `5.x` compatibility:** Uses `tokenizer.convert_tokens_to_ids(target_lang)` instead of the removed `lang_code_to_id` mapping.

---

## 7. System Requirements & Hardware Considerations

- **OS:** Windows 10/11 (PowerShell instructions below).
- **RAM:** ~8 GB minimum (tested on ~8 GB RAM, Intel CPU without CUDA).
  - NLLB-200 Distilled 600M (`float32`, ~2.29 GiB on disk) consumes approximately **2.5–3.5 GB RAM** when loaded.
  - Inference is serialized via a thread lock (`TORCH_NUM_THREADS=4`, `NLLB_NUM_BEAMS=1`, `use_reloader=False`).
  - Run Spring Boot with `MAVEN_OPTS="-Xmx512m"` to leave memory headroom for Python and MySQL.
- **Storage:** ~2.3 GB free for the local Hugging Face model cache (model weights are **not** stored in Git).
- **Cloud-sync folder note:** If your clone is stored inside a cloud-synced folder (such as OneDrive), pause syncing briefly if Maven or Python encounters temporary file locks during builds.
- **Browser:** Modern Chromium browser (Google Chrome or Microsoft Edge recommended for Web Speech API `SpeechRecognition`).

---

## 8. Windows Installation & Local Setup

### Prerequisites

Verify these tools are installed:
- **Java JDK 21** & **Maven 3.8+** (`java -version`, `mvn -version`)
- **Python 3.12** with packages listed in [`translation-service/requirements.txt`](translation-service/requirements.txt)
- **MySQL Server 8** running locally (`MySQL80` service)
- **Tesseract OCR 5.x** on `PATH` (or configure `TESSERACT_CMD` in your environment)
- **Git** (optional, for cloning/pushing source code)

### Quick Start & Stop (Recommended — PowerShell Scripts)

After completing **Step 1 (MySQL 8 Database Setup)** below once, you can launch and stop the entire local project from the repository root using [`start.ps1`](start.ps1) and [`stop.ps1`](stop.ps1):

```powershell
cd "<path-to-repo>"

# Start MySQL80 (if stopped), Flask (5001), Spring Boot (8080), and Frontend (5500)
.\start.ps1

# Safely stop only the services started by start.ps1 (leaves MySQL80 running)
.\stop.ps1
```

**What `start.ps1` does:**
- Starts the `MySQL80` Windows service if it is not already running.
- Opens separate titled PowerShell log windows for **Flask (`127.0.0.1:5001`)**, **Spring Boot (`localhost:8080`)**, and **Frontend (`127.0.0.1:5500`)**, skipping services that are already healthy.
- Preserves any already-set environment variables, prompts securely for `DB_PASSWORD` via `Read-Host -AsSecureString`, and generates a temporary CSPRNG `JWT_SECRET` in memory when unset (never written to disk or command lines).
- Waits for readiness checks on each service and opens **`http://127.0.0.1:5500`** automatically.
- Records only launcher PIDs and start timestamps in `tmp/voxbridge-pids.json` (ignored by `.gitignore`).

**What `stop.ps1` does:**
- Reads `tmp/voxbridge-pids.json`, verifies each process's `StartTimeUtc` to avoid PID-reuse issues, stops only those launcher windows and their child process trees, and leaves `MySQL80` and unrelated processes untouched.

*(If PowerShell blocks script execution the first time, run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once, or use `powershell -ExecutionPolicy Bypass -File .\start.ps1`.)*

### Step 1 — MySQL 8 Database Setup

Create the `voxbridge_db` database and both tables (`users`, `translation_history`) using [`database/schema.sql`](database/schema.sql). Full details are in [`database/setup.md`](database/setup.md).

- **Option A — MySQL Workbench:**
  1. Connect to your local `MySQL80` instance (`localhost:3306`).
  2. Select **File → Open SQL Script...** → choose `database/schema.sql`.
  3. Click **Execute** and confirm `voxbridge_db` contains `users` and `translation_history` (`utf8mb4` / `utf8mb4_unicode_ci`).
- **Option B — PowerShell CLI:**
  If `mysql.exe` is not on your `PATH`, use its full path (replace `<path-to-repo>` with your local repository folder):
  ```powershell
  & "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p -e "source <path-to-repo>/database/schema.sql"
  ```
- **Optional least-privilege app user:** See [`database/setup.md`](database/setup.md) for creating a dedicated `voxbridge_user` instead of connecting as `root`.

### Step 2 — Manual Flask Translation Service Setup (Alternative to `.\start.ps1`)

By default, `HF_LOCAL_FILES_ONLY=true` reuses the already-cached `facebook/nllb-200-distilled-600M` model in `~/.cache/huggingface/hub/` without re-downloading.

- On a **new machine** without the model cached, run once with `$env:HF_LOCAL_FILES_ONLY="false"` to download it, then set it back to `true`.
- Do **not** reinstall or upgrade `torch` or `transformers` unnecessarily if the pinned environment is already installed.

Start the microservice in **Terminal 1**:
```powershell
python "translation-service\app.py"
```
Listens on `http://127.0.0.1:5001` (loads NLLB-200 once on CPU with `debug=False` and `use_reloader=False`).

Optional environment variables (defaults shown in [`.env.example`](.env.example)):
- `TRANSLATION_SERVICE_HOST` (`127.0.0.1`), `TRANSLATION_SERVICE_PORT` (`5001`)
- `TORCH_NUM_THREADS` (`4`), `MAX_TEXT_LENGTH` (`2000`), `CHUNK_CHAR_LIMIT` (`400`), `MAX_NEW_TOKENS` (`256`), `NLLB_NUM_BEAMS` (`1`)
- `DEFAULT_OCR_LANG` (`eng`), `MAX_IMAGE_BYTES` (`5242880`), `TESSERACT_CMD` (optional path to `tesseract.exe`)

### Step 3 — Manual Spring Boot Backend Setup (Alternative to `.\start.ps1`)

Refer to [`.env.example`](.env.example) for all placeholders — **never hardcode or commit real passwords or secrets**.

Start the backend in **Terminal 2**:
```powershell
$env:DB_URL="jdbc:mysql://localhost:3306/voxbridge_db?useUnicode=true&characterEncoding=UTF-8&serverTimezone=UTC"
$env:DB_USERNAME="<your-mysql-username>"
$env:DB_PASSWORD="<your-mysql-password>"
$env:JWT_SECRET="<at-least-32-character-random-secret>"
$env:MAVEN_OPTS="-Xmx512m"

mvn -f "backend\pom.xml" spring-boot:run
```
Runs on `http://localhost:8080`. Note that `JPA_DDL_AUTO` defaults to `validate` in [`backend/src/main/resources/application.yml`](backend/src/main/resources/application.yml), so `database/schema.sql` must be executed first.

To generate a strong random `JWT_SECRET` in PowerShell:
```powershell
[Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Maximum 256 }))
```

### Step 4 — Manual Frontend Startup (Alternative to `.\start.ps1`)

Serve `frontend/` over HTTP rather than opening `index.html` via `file://` (CORS and microphone permissions require `http://localhost`).

Start the frontend server in **Terminal 3**:
```powershell
python -m http.server 5500 --directory "frontend"
```
Open **http://localhost:5500** in Chrome or Edge. The default API endpoint is `http://localhost:8080/api`, configurable via `window.VOXBRIDGE_CONFIG.API_BASE_URL` in [`frontend/js/config.js`](frontend/js/config.js).

---

## 9. API Endpoints Overview

See [`docs/API.md`](docs/API.md) for complete request/response schemas and error payloads.

### Public Backend Endpoints (`http://localhost:8080/api`)

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/health` | Backend status and live Flask microservice health |
| `GET` | `/api/languages` | Returns all 30 verified languages (`group`, `flag`, `speechCode`, `ocrCode`, `ocrAvailable`) |
| `POST` | `/api/auth/register` | Registers a user (BCrypt hash) and returns a JWT (`201 Created`) |
| `POST` | `/api/auth/login` | Authenticates user credentials and returns a JWT (`200 OK`) |

### Protected Backend Endpoints (`Authorization: Bearer <jwt>`)

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/auth/me` | Returns authenticated user profile |
| `POST` | `/api/auth/logout` | Stateless logout confirmation (client discards JWT) |
| `POST` | `/api/translations/text` | Translates `TEXT` or `VOICE` input via NLLB-200 and saves to MySQL |
| `POST` | `/api/translations/image` | Multipart image upload (max 5 MB) → OCR → NLLB-200 → saves `IMAGE` history |
| `GET` | `/api/history` | Paginated history for the current user (`type`, `page`, `size`) |
| `GET` | `/api/history/{id}` | Single owned history record (`404` if missing or owned by another user) |
| `DELETE` | `/api/history/{id}` | Deletes one owned history record (`404` if missing or owned by another user) |

### Internal Flask Microservice Endpoints (`http://127.0.0.1:5001`)

Called exclusively by Spring Boot (not exposed directly to the browser):

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Model load state, CPU thread config, Tesseract OCR status & languages |
| `GET` | `/languages` | 30 verified NLLB language entries (`15` Indian, `15` Foreign) |
| `POST` | `/translate` | Sentence-level CPU inference with cached NLLB-200 (`num_beams=1`, thread-locked) |
| `POST` | `/ocr` | In-memory Pillow + pytesseract OCR extraction (`eng` installed locally) |

---

## 10. Automated Test & Verification Results

All results below reflect tests actually executed in this workspace:

### Verified Automated & Live Service Checks

| Area | Check / Command | Result |
|---|---|---|
| **Spring Boot backend** | `mvn -o test` (`ApiSecurityAndValidationTest` 3, `JwtServiceTest` 3, `AuthServiceTest` 3, `HistoryAndTranslationServiceTest` 4) | **`13/13` passed** (`0` failures, `0` errors, `0` skipped) |
| **Sentence splitter (offline)** | Python unit suite on `translator.py` (English, Indic `।`/`॥`, Urdu/Arabic `۔`/`؟`, CJK `。`/`！`/`？`, `\n`/`\n\n`, CRLF, abbreviations, decimals, 599-char fallback, empty input) | **`16/16` passed** |
| **Python syntax** | `py_compile` on all 5 Python files (`app.py`, `config.py`, `languages.py`, `translator.py`, `ocr.py`) | **`5/5` passed** |
| **Tokenizer language codes** | Verified against local NLLB-200 cache (`local_files_only=True`, no `unk_token_id`) | **`30/30` verified** (`0` duplicates; `mni_Mtei` excluded) |
| **Live Flask — 11 new languages** | Sequential `eng_Latn ↔ target` (`"Hello, welcome to VoxBridge AI. How are you today?"`) | **`22/22` passed** (`HTTP 200`; completeness improved from `3/11` to `11/11`, wall time `54,494 ms` → `45,954 ms`) |
| **Live Flask — 18 original non-English languages** | Sequential regression suite (`eng_Latn ↔ target`) | **`36/36` passed** (`HTTP 200`, both sentences preserved, `71,481 ms`, `0` regressions) |
| **Same-language validation** | Live Flask `eng_Latn → eng_Latn` | **`1/1` passed** (`HTTP 400`) |
| **Extra live splitting checks** | Multi-paragraph `eng_Latn → fra_Latn` & abbreviation/decimal `eng_Latn → deu_Latn` | **Passed** (`\n\n` preserved with `chunks=4`; `Dr.`, `Mr.`, and `3.14 p.m.` intact with `chunks=2`) |
| **Flask OCR (`test_client()`)** | English PNG, corrupt file, uninstalled `hin`, blank image | **Passed** (valid English OCR `243 ms`; invalid inputs returned `HTTP 400`) |
| **Frontend syntax & static audit** | `node --check` on 5 JS files, HTML ID check, `el(...)` lookup check, CSS braces, SVG XML | **`5/5` JS passed**; `154` HTML IDs (`0` duplicates); `118` JS lookups (`0` missing); `423/423` balanced CSS braces; `17/17` valid SVG files; `0` dynamic `innerHTML` writes |

To re-run backend tests manually:
```powershell
mvn -f "backend\pom.xml" test
```

### API Execution vs. Translation Accuracy

Passing `22/22` and `36/36` live Flask checks confirms real NLLB-200 CPU inference executes cleanly and returns complete, non-empty outputs without HTTP or runtime errors. It does **not** guarantee perfect translation accuracy for every language pair (see [Known Limitations](#11-known-limitations)).

### Not Yet Verified Automatically

- Full live browser end-to-end click-through connecting **Frontend → Spring Boot → MySQL `voxbridge_db` + Flask** simultaneously (the user created and verified `voxbridge_db`, `users`, and `translation_history` manually).
- Live microphone capture (`SpeechRecognition`), `SpeechSynthesis` audio output, and visual screenshot inspection at `1440px`, `768px`, and `390px` viewports.

---

## 11. Known Limitations

- **English-only OCR installation:** Only English (`eng`) and orientation/script detection (`osd`) Tesseract `.traineddata` files are installed locally. Extracting non-English image text returns `HTTP 400` until the corresponding Tesseract language packs are installed in Tesseract's `tessdata` folder.
- **Browser-dependent speech recognition & TTS:** Voice translation runs sequentially (`SpeechRecognition` → translation → `SpeechSynthesis`), not as simultaneous live interpretation. Support and voice availability depend on the browser, OS, and installed voices (Chrome/Edge recommended; lower-resource languages such as Assamese, Odia, Kashmiri, Manipuri, and Maithili may have limited or no browser voice support).
- **CPU-based translation latency & RAM:** On ~8 GB RAM CPU-only machines, NLLB-200 600M (`float32`) takes ~2.5–3.5 GB RAM and processes requests sequentially under a lock to avoid out-of-memory crashes.
- **Translation quality limitations (`num_beams=1`):** Observed quirks include subtitle-style padding on very short isolated questions (e.g., Dutch/Turkish back-translations adding `"- Good."` or `"- "`), occasional drift on short isolated greetings without context (e.g., standalone `"Good morning."` → `"Je vous en prie."` in French), minor literal phrasing (Chinese/Gujarati), gender assumptions (Marathi), paraphrasing in low-resource languages (Manipuri), and phonetic transliteration of brand names (`VoxBridge AI`).
- **Thai sentence splitting:** Thai normally uses spaces instead of periods, so Thai source inputs remain in a single chunk during `tha_Thai → eng_Latn` translation.
- **JWT storage in browser:** Because this is a pure browser frontend, JWTs are stored in `sessionStorage` (cleared on logout and tab close) rather than `httpOnly` cookies.
- **Minor UX/tech notes:** Reopening the Language Selection view from the Dashboard preserves the previous search query string until manually cleared; `JWT_SECRET` strength is validated lazily at signing time; Flask uses its built-in server locally (`waitress` is installed for production-style WSGI serving).

---

## 12. Security Notes

- Passwords are hashed with **BCrypt** and never stored or logged in plaintext.
- Database credentials and `JWT_SECRET` are loaded strictly from environment variables (`.env.example` holds placeholders only).
- Spring Security enforces stateless JWT authentication on all protected endpoints, and CORS is restricted via `ALLOWED_ORIGINS`.
- Uploaded images are validated (extension, MIME type, 5 MB limit, pixel/dimension cap) and processed in memory without saving raw uploads to disk.
- Translation history queries filter strictly by the authenticated user's ID to prevent cross-user data access.
- Frontend avoids dynamic `innerHTML` writes (clearing only with `""`) and renders text safely via `textContent`.
- `.gitignore` excludes `.env*` (except `.env.example`), `backend/target/`, `__pycache__/`, IDE configs, and large ML weights (`*.bin`, `*.safetensors`, `sentencepiece.bpe.model`).

---

## 13. Future Enhancements

*(Optional improvements beyond the mandatory MCA synopsis scope:)*

- Install additional Tesseract `.traineddata` packs (e.g., `hin`, `kan`, `tam`, `fra`) to enable multilingual image OCR.
- Experiment with `NLLB_NUM_BEAMS=2` or context-preserving chunking on higher-RAM/GPU machines to improve translation fluency.
- Serve Flask behind `waitress` and add HTTPS, `httpOnly` cookies, and login rate limiting before any public deployment.
- Add automated frontend/end-to-end browser tests (e.g., Playwright) covering auth, language selection, translation flows, and responsive layouts.
- Clear the language search input automatically when reopening Language Selection from the Dashboard, and validate `JWT_SECRET` eagerly at backend startup.
- Optionally remove the duplicate unused Hugging Face snapshot outside the repo cache to reclaim ~2.3 GB of disk space.

---

## 14. Project Folder Structure

```text
voxbridge ai/
├── frontend/                              # HTML5, CSS3, Vanilla JS web interface
│   ├── index.html                         # Home, Login/Register, Language Selection & Dashboard views
│   ├── features.html                      # Dedicated public Features page
│   ├── about.html                         # Dedicated public About page
│   ├── assets/flags/                      # 17 standalone SVG flags (incl. karnataka.svg, gb.svg)
│   │   ├── cn.svg  de.svg  es.svg  fr.svg  gb.svg  id.svg  in.svg  it.svg  jp.svg
│   │   └── karnataka.svg   kr.svg  nl.svg  pt.svg  ru.svg  sa.svg  th.svg  tr.svg
│   ├── css/styles.css                     # Shared dark futuristic SaaS design system & responsive rules
│   └── js/
│       ├── config.js                      # Configurable API base URL & upload/text limits
│       ├── api.js                         # Fetch wrapper, auth header, error handling
│       ├── auth.js                        # sessionStorage JWT & auth helpers
│       ├── voice.js                       # Browser SpeechRecognition & SpeechSynthesis wrapper
│       ├── globe.js                       # Shared 3D rotating Canvas globe & 6 floating language labels
│       ├── features.js                    # Features page mobile menu & globe initializer
│       ├── about.js                       # About page mobile menu & globe initializer
│       └── app.js                         # View routing, UI state, modals, toasts & API integration
├── backend/                               # Java 21 Spring Boot 3.4.5 Maven project
│   ├── pom.xml
│   └── src/
│       ├── main/java/com/voxbridge/
│       │   ├── VoxBridgeApplication.java
│       │   ├── client/TranslationServiceClient.java
│       │   ├── config/                    # AppProperties.java, SecurityConfig.java
│       │   ├── controller/                # AuthController, HealthController, HistoryController, TranslationController
│       │   ├── dto/                       # Request/response DTO records & classes
│       │   ├── exception/                 # GlobalExceptionHandler & custom API exceptions
│       │   ├── model/                     # User, TranslationHistory, TranslationType
│       │   ├── repository/                # UserRepository, TranslationHistoryRepository
│       │   ├── security/                  # CustomUserDetailsService, JwtAuthenticationFilter, JwtService
│       │   └── service/                   # AuthService, HistoryService, TranslationAppService
│       ├── main/resources/application.yml
│       └── test/
│           ├── java/com/voxbridge/        # ApiSecurityAndValidationTest, JwtServiceTest, AuthServiceTest, HistoryAndTranslationServiceTest
│           └── resources/application-test.yml
├── translation-service/                   # Internal Python Flask NLLB-200 + OCR microservice
│   ├── app.py                             # Flask routes (/health, /languages, /translate, /ocr)
│   ├── config.py                          # Environment-driven limits & cache settings
│   ├── languages.py                       # 30 verified NLLB-200 language definitions
│   ├── translator.py                      # Cached model loader & sentence-level splitter
│   ├── ocr.py                             # In-memory Pillow + pytesseract OCR handler
│   └── requirements.txt                   # Pinned Python 3.12 dependencies
├── database/
│   ├── schema.sql                         # MySQL 8 schema (voxbridge_db, users, translation_history)
│   └── setup.md                           # Workbench & PowerShell CLI setup guide
├── docs/
│   └── API.md                             # Detailed REST API documentation
├── .env.example                           # Placeholder-only environment variable template
├── .gitignore                             # Excludes secrets, build outputs, caches & model weights
├── start.ps1                              # PowerShell launcher for MySQL80, Flask, Backend & Frontend
├── stop.ps1                               # Safe PID-verified shutdown script (leaves MySQL80 running)
└── README.md
```

---

## 15. Pushing to GitHub

The repository is already initialized locally on the `main` branch. Before committing, inspect `git status` to verify that no passwords, `.env` files, `backend/target/`, `__pycache__/`, or model weights are staged:

```powershell
git status
git add .
git commit -m "Initial commit: VoxBridge AI"
git remote add origin https://github.com/<your-username>/<your-repo-name>.git
git push -u origin main
```
