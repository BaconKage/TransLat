# TransLat AI

TransLat AI is a full-stack document translation platform for legal, medical, technical, and general documents.

It supports:
- Secure document upload (`PDF`, `DOCX`, `TXT`)
- OCR fallback for scanned PDFs
- Offline translation with NLLB (`facebook/nllb-200-distilled-600M`)
- Optional AI extras (OpenAI): glossary, case intelligence, and summary
- Local integrity verification receipt (SHA-256 fingerprints)

## Tech Stack
- Frontend: React + TypeScript + Vite + Tailwind
- Backend: FastAPI + Transformers + EasyOCR + OpenAI SDK

## Project Structure
- `frontend/` - Web application
- `backend/` - FastAPI API and translation pipeline

## Features
- Upload a document and choose source/target language
- Confidential mode (avoid storing uploaded files on disk)
- Translation view with key-term highlights
- Case intelligence insights (entities, risks, actions)
- Executive summary with risk score
- Downloadable JSON verification receipt

## Local Setup

### 1) Backend
```bash
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### 2) Frontend
```bash
cd frontend
npm install
npm run dev
```

Frontend runs on `http://localhost:5173` and calls backend on `http://127.0.0.1:8000` by default.

## Environment Variables
Create `backend/.env` if you want AI extras:

```env
OPENAI_API_KEY=your_key_here
OPENAI_MODEL_PRIMARY=gpt-4o-mini
OPENAI_MODEL_FALLBACK=gpt-4o-mini
```

If `OPENAI_API_KEY` is not set, translation still works (extras are disabled).

## API Endpoints
- `GET /health`
- `POST /ingest`
- `POST /translate`

## Notes
- Verification is local integrity hashing + receipt generation.
- Uploaded documents are temporary in memory and can expire (TTL-based).
