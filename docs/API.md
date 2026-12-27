# VoxBridge AI — API Documentation

All browser requests go through the **Spring Boot backend** (`http://localhost:8080/api`).
The **Python Flask microservice** (`http://127.0.0.1:5001`) is internal-only and called exclusively by Spring Boot.

---

## 1. Public Backend Endpoints

### `GET /api/health`
Returns backend status and the live status of the Flask translation microservice.

### `GET /api/languages`
Returns the **30 verified NLLB-200 languages** (**15 Indian** & **15 Foreign**), including `group`, SVG `flag` filename (`karnataka.svg` for Kannada, `in.svg` for the other 14 Indian languages, country SVGs for all 15 foreign languages), BCP-47 `speechCode`, `ocrCode`, and `ocrAvailable`.

- Currently installed Tesseract OCR language data reported by Flask: `["eng"]` (plus `osd`).
- Manipuri in Meitei Mayek script (`mni_Mtei`) is unsupported by the cached tokenizer and excluded; Manipuri uses `mni_Beng` (Bengali script).
- Full language table: see [`README.md`](../README.md#supported-languages-30-verified-nllb-200-codes).

### `POST /api/auth/register`
Registers a new user account with BCrypt password hashing and returns a JWT.

Request body:
```json
{
  "fullName": "Alice Kumar",
  "email": "alice@example.com",
  "password": "StrongPassword123!"
}
```
Response: `201 Created` (`token`, `tokenType: "Bearer"`, `expiresInMs`, `user`).

### `POST /api/auth/login`
Authenticates an existing user and returns a JWT.

Request body:
```json
{
  "email": "alice@example.com",
  "password": "StrongPassword123!"
}
```
Response: `200 OK` (`token`, `tokenType: "Bearer"`, `expiresInMs`, `user`).

---

## 2. Protected Backend Endpoints

Send header: `Authorization: Bearer <jwt_token>`

### `GET /api/auth/me`
Returns the authenticated user's profile (`id`, `fullName`, `email`, `createdAt`).

### `POST /api/auth/logout`
Stateless logout confirmation. The client discards the JWT from `sessionStorage`.

### `POST /api/translations/text`
Translates text or recognized speech using the cached NLLB-200 model and saves the record to MySQL.

Request body:
```json
{
  "text": "Hello, welcome to VoxBridge AI.",
  "sourceLang": "eng_Latn",
  "targetLang": "hin_Deva",
  "translationType": "TEXT"
}
```
`translationType` accepts `TEXT` (default) or `VOICE`.
Response: `200 OK` (`historyId`, `sourceLang`, `targetLang`, `originalText`, `translatedText`, `translationType`, `chunksProcessed`, `processingTimeMs`, `createdAt`).

- **Sentence-level splitting:** Multi-sentence inputs are split into paragraph- and sentence-level segments before calling NLLB-200 (handling `.`, `!`, `?`, `।`, `॥`, `۔`, `؟`, and CJK `。`, `！`, `？`), protecting common abbreviations (`mr`, `mrs`, `ms`, `dr`, `prof`, `sr`, `jr`, `st`, `vs`, `etc`, `e.g`, `i.e`) and decimals (`3.14`), preserving `\n` / `\n\n` breaks, and falling back to word-boundary splitting for individual sentences > 400 characters. `chunksProcessed` reflects the number of segments translated.
- **Validation:** Empty text, unsupported language codes, and identical `sourceLang`/`targetLang` (e.g., `eng_Latn → eng_Latn`) return `HTTP 400`.

### `POST /api/translations/image`
`Content-Type: multipart/form-data`

Form fields:
- `image`: PNG, JPEG, WEBP, BMP, or TIFF file (max 5 MB)
- `sourceLang`: NLLB source language code (e.g., `eng_Latn`)
- `targetLang`: NLLB target language code (e.g., `hin_Deva`)
- `ocrLang`: optional Tesseract language code (defaults to `eng`)

Pipeline: Validate image → Flask `/ocr` (Tesseract) → Flask `/translate` (NLLB-200) → Save `IMAGE` history in MySQL.

### `GET /api/history`
Returns paginated records belonging only to the authenticated user.
Query parameters (all optional):
- `type`: `TEXT` | `VOICE` | `IMAGE`
- `page`: zero-based page index (default `0`)
- `size`: page size (default `10`, max `50`)

Response: `200 OK` (`items`, `page`, `size`, `totalElements`, `totalPages`).

### `GET /api/history/{id}`
Returns one history record owned by the authenticated user (`404` if missing or owned by another user).

### `DELETE /api/history/{id}`
Deletes one history record owned by the authenticated user (`404` if missing or owned by another user).

---

## 3. Internal Flask Microservice Endpoints (`127.0.0.1:5001`)

Not exposed directly to the browser.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | Model load status, device/thread config, Tesseract OCR status & languages |
| `GET` | `/languages` | 30 verified NLLB language definitions (`15` Indian, `15` Foreign, `group`, `flag`, `ocrAvailable`) |
| `POST` | `/translate` | Sentence-level CPU inference via cached `facebook/nllb-200-distilled-600M` (`num_beams=1`, thread-locked, preserves `\n`/`\n\n`) |
| `POST` | `/ocr` | In-memory `Pillow` + `pytesseract` text extraction (English `eng` installed only) |

---

## 4. Error Response Format

Spring Boot returns consistent JSON errors:
```json
{
  "status": 400,
  "error": "Bad Request",
  "message": "Input text cannot be empty.",
  "fieldErrors": { "text": "Input text cannot be empty." },
  "timestamp": "2026-12-26T22:50:00"
}
```

---

## 5. Verification Summary & Known Limitations

- **Verified API & splitter behavior:**
  - `16/16` offline sentence-splitter unit tests passed.
  - `22/22` live Flask translation tests passed for the 11 newly added languages (`eng_Latn ↔ target`, both sentences preserved).
  - `36/36` live Flask regression tests passed for the original 18 non-English languages (`eng_Latn ↔ target`, no regressions).
  - `1/1` same-language validation check (`eng_Latn → eng_Latn`) returned `HTTP 400`.
- **Important distinction:** `HTTP 200` API execution confirms real NLLB-200 CPU inference and response completeness; it does **not** guarantee perfect translation accuracy for every language pair. Minor quirks observed with `num_beams=1` include subtitle-style padding on very short isolated questions, isolated greeting drift, literal phrasing in some pairs, low-resource paraphrasing, and phonetic transliteration of brand names.
- **OCR:** Only English (`eng`) Tesseract `.traineddata` is installed locally; other OCR languages return `HTTP 400` until their language packs are installed.
- **Browser speech:** `SpeechRecognition` and `SpeechSynthesis` depend on browser support and installed OS voices.
