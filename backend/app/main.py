from fastapi import FastAPI, UploadFile, File, Form, Body, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from uuid import uuid4
from pathlib import Path
from typing import Dict, Any, Optional
import io
import os
import time
import re
import json
import random
from dotenv import load_dotenv

load_dotenv()

from docx import Document

# PDF text extraction
from pdfminer.high_level import extract_text as pdfminer_extract_text
import pdfplumber

# OCR
import easyocr
import numpy as np
from PIL import Image

# NLLB (offline)
from transformers import AutoTokenizer, AutoModelForSeq2SeqLM
import torch

# OpenAI (cloud) for Extras
from openai import OpenAI


# -------------------------------------------------------------------
# App
# -------------------------------------------------------------------
app = FastAPI(title="Translat AI Backend (NLLB + OpenAI Extras)")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],  # dev only
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

UPLOAD_DIR = Path("storage")
UPLOAD_DIR.mkdir(exist_ok=True)

# -------------------------------------------------------------------
# In-memory doc store
# -------------------------------------------------------------------
DOC_STORE: Dict[str, Dict[str, Any]] = {}
DOC_TTL_SECONDS = 30 * 60  # 30 minutes


def cleanup_expired_docs():
    now = time.time()
    expired = [k for k, v in DOC_STORE.items() if now - v.get("created_at", now) > DOC_TTL_SECONDS]
    for k in expired:
        DOC_STORE.pop(k, None)


# -------------------------------------------------------------------
# OCR (EasyOCR – on-demand readers)
# -------------------------------------------------------------------
_OCR_READERS: dict[str, easyocr.Reader] = {}


def get_ocr_reader(lang_ui: str) -> easyocr.Reader:
    ui_to_easy = {
        "en": ["en"],
        "hi": ["hi", "en"],
        "kn": ["kn", "en"],
        "ta": ["ta", "en"],
        "te": ["te", "en"],
    }
    langs = ui_to_easy.get(lang_ui, ["en"])
    key = ",".join(langs)
    if key not in _OCR_READERS:
        _OCR_READERS[key] = easyocr.Reader(langs, gpu=False)
    return _OCR_READERS[key]


def ocr_pil_image(image: Image.Image, lang_ui: str = "en") -> str:
    reader = get_ocr_reader(lang_ui)
    arr = np.array(image)
    lines = reader.readtext(arr, detail=0)
    return "\n".join(lines).strip()


# -------------------------------------------------------------------
# Text extraction helpers
# -------------------------------------------------------------------
def extract_text_txt(content: bytes) -> str:
    try:
        return content.decode("utf-8").strip()
    except Exception:
        return content.decode("latin-1", errors="ignore").strip()


def extract_text_docx(content: bytes) -> str:
    doc = Document(io.BytesIO(content))
    return "\n".join(p.text for p in doc.paragraphs if p.text.strip()).strip()


def extract_text_pdfminer(content: bytes) -> str:
    try:
        text = pdfminer_extract_text(io.BytesIO(content))
        return (text or "").strip()
    except Exception:
        return ""


def extract_text_pdf_ocr(content: bytes, lang_ui: str) -> str:
    chunks = []
    with pdfplumber.open(io.BytesIO(content)) as pdf:
        for page in pdf.pages:
            img = page.to_image(resolution=250).original
            page_text = ocr_pil_image(img, lang_ui)
            if page_text:
                chunks.append(page_text)
    return "\n\n".join(chunks).strip()


def extract_text_any(filename: str, content: bytes, lang_ui: str) -> Dict[str, Any]:
    name = (filename or "").lower()

    if name.endswith(".txt"):
        return {"text": extract_text_txt(content), "used_ocr": False, "kind": "txt"}

    if name.endswith(".docx"):
        return {"text": extract_text_docx(content), "used_ocr": False, "kind": "docx"}

    if name.endswith(".pdf"):
        text = extract_text_pdfminer(content)
        # if enough selectable text, skip OCR
        if len(text.strip()) >= 50:
            return {"text": text, "used_ocr": False, "kind": "pdf_text"}
        ocr_text = extract_text_pdf_ocr(content, lang_ui)
        return {"text": ocr_text, "used_ocr": True, "kind": "pdf_ocr"}

    raise HTTPException(status_code=400, detail="Unsupported file type. Use PDF, DOCX, or TXT.")


# -------------------------------------------------------------------
# NLLB (offline translation)
# -------------------------------------------------------------------
NLLB_MODEL_NAME = "facebook/nllb-200-distilled-600M"

NLLB_LANG = {
    "en": "eng_Latn",
    "hi": "hin_Deva",
    "kn": "kan_Knda",
    "ta": "tam_Taml",
    "te": "tel_Telu",
    "fr": "fra_Latn",
    "de": "deu_Latn",
    "es": "spa_Latn",
    "it": "ita_Latn",
    "pt": "por_Latn",
    "ru": "rus_Cyrl",
    "zh": "zho_Hans",
    "ja": "jpn_Jpan",
}

_TOKENIZER: Optional[AutoTokenizer] = None
_MODEL: Optional[AutoModelForSeq2SeqLM] = None


def load_nllb():
    global _TOKENIZER, _MODEL
    if _TOKENIZER is None or _MODEL is None:
        _TOKENIZER = AutoTokenizer.from_pretrained(NLLB_MODEL_NAME)
        _MODEL = AutoModelForSeq2SeqLM.from_pretrained(NLLB_MODEL_NAME)
        _MODEL.to("cpu")
        _MODEL.eval()
    return _TOKENIZER, _MODEL


def ui_to_nllb(code: str) -> str:
    if code not in NLLB_LANG:
        raise HTTPException(status_code=400, detail=f"Unsupported language in NLLB map: {code}")
    return NLLB_LANG[code]


def chunk_text(text: str, max_chars: int = 1000) -> list[str]:
    parts = [p.strip() for p in text.split("\n") if p.strip()]
    out, buf = [], ""
    for p in parts:
        if len(buf) + len(p) + 1 <= max_chars:
            buf = (buf + "\n" + p).strip()
        else:
            if buf:
                out.append(buf)
            buf = p
    if buf:
        out.append(buf)
    return out


def translate_nllb(text: str, src_ui: str, tgt_ui: str) -> str:
    tokenizer, model = load_nllb()

    src = ui_to_nllb(src_ui)
    tgt = ui_to_nllb(tgt_ui)

    tokenizer.src_lang = src
    forced_bos_token_id = tokenizer.convert_tokens_to_ids(tgt)

    outputs = []
    for chunk in chunk_text(text):
        inputs = tokenizer(chunk, return_tensors="pt", truncation=True, max_length=512)
        with torch.no_grad():
            generated = model.generate(
                **inputs,
                forced_bos_token_id=forced_bos_token_id,
                max_length=512,
                num_beams=2,
            )
        outputs.append(tokenizer.decode(generated[0], skip_special_tokens=True))

    return "\n".join(outputs).strip()


# -------------------------------------------------------------------
# OpenAI helpers (Extras only)
# -------------------------------------------------------------------
def openai_enabled() -> bool:
    return bool(os.getenv("OPENAI_API_KEY", "").strip())


def get_openai_client() -> OpenAI:
    key = os.getenv("OPENAI_API_KEY", "").strip()
    if not key:
        raise HTTPException(status_code=500, detail="OPENAI_API_KEY not set on backend.")
    return OpenAI(api_key=key)


def get_openai_models() -> tuple[str, str]:
    # Override via .env if you want
    primary = os.getenv("OPENAI_MODEL_PRIMARY", "gpt-4o-mini").strip()
    fallback = os.getenv("OPENAI_MODEL_FALLBACK", "gpt-4o-mini").strip()
    return primary, fallback


def _extract_json(text: str) -> Any:
    """
    Model sometimes wraps JSON in ```json blocks.
    Pull out the first JSON object/array found.
    """
    cleaned = re.sub(r"```(?:json)?|```", "", (text or "")).strip()
    try:
        return json.loads(cleaned)
    except Exception:
        pass

    m = re.search(r"(\{.*\}|\[.*\])", cleaned, re.DOTALL)
    if not m:
        raise ValueError("No JSON found in model output")
    return json.loads(m.group(1))


def openai_generate_text(prompt: str) -> str:
    """
    Robust OpenAI call:
    - retries on overload / rate limits
    - falls back to another model if primary fails
    """
    client = get_openai_client()
    primary, fallback = get_openai_models()

    def call(model_name: str) -> str:
        resp = client.responses.create(
            model=model_name,
            input=prompt,
        )
        # resp.output_text is provided by the SDK for convenience
        return (resp.output_text or "").strip()

    # retry primary on transient errors
    for attempt in range(4):
        try:
            return call(primary)
        except Exception as e:
            msg = str(e).lower()
            # common transient patterns (429/503/timeouts)
            if ("429" in msg) or ("rate" in msg) or ("503" in msg) or ("overload" in msg) or ("timeout" in msg):
                sleep_s = (2 ** attempt) * 0.6 + random.random() * 0.25
                time.sleep(sleep_s)
                continue
            # non-transient -> break to fallback
            break

    return call(fallback)


# -------------------------------------------------------------------
# ✅ NEW: Candidate term extraction (offline, deterministic)
# -------------------------------------------------------------------
def extract_candidate_terms(text: str, max_terms: int = 18) -> list[str]:
    """
    Fast rule-based extractor to pick likely key terms.
    This keeps OpenAI input small and makes highlighting reliable.
    """
    if not text:
        return []

    # Normalize whitespace
    t = re.sub(r"\s+", " ", text)

    # A) Acronyms and uppercase tokens (ICU, ARDS, ATLS, etc.)
    acronyms = re.findall(r"\b[A-Z]{2,10}(?:-[0-9]{1,4})?\b", t)

    # B) Capitalized multi-word phrases (Force Majeure, Advanced Trauma Life Support)
    caps_phrases = re.findall(r"\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,3})\b", t)

    # C) Medical/Legal-ish tokens (basic list, harmless)
    keywords = re.findall(
        r"\b(sepsis|shock|antibiotic|resistant|protocol|therapy|ventilation|diagnosis|treatment|liability|termination|warranty|confidential|payment|penalty|interest)\b",
        t,
        flags=re.IGNORECASE,
    )

    # D) Numbers with units / money / percentages
    numeric = re.findall(r"\b\d+(?:\.\d+)?\s?(?:%|days?|months?|years?|₹|USD|INR|mg|ml|kg)\b", t)

    candidates = [*acronyms, *caps_phrases, *keywords, *numeric]

    # Rank by frequency then length
    freq: dict[str, int] = {}
    for s in candidates:
        s = (s or "").strip()
        if len(s) < 3:
            continue
        freq[s] = freq.get(s, 0) + 1

    ranked = sorted(freq.keys(), key=lambda k: (freq[k], len(k)), reverse=True)

    # Deduplicate by case-insensitive match while preserving order
    seen = set()
    out: list[str] = []
    for term in ranked:
        key = term.lower()
        if key in seen:
            continue
        seen.add(key)
        out.append(term)
        if len(out) >= max_terms:
            break

    return out


# -------------------------------------------------------------------
# ✅ UPDATED: OpenAI Glossary now returns terms from ORIGINAL text
#            and explains only selected candidates (small input)
# -------------------------------------------------------------------
def openai_glossary_from_terms(
    original_text: str,
    translated_text: str,
    candidates: list[str],
    document_type: str,
    tgt: str,
) -> list:
    prompt = f"""
You are generating a glossary for a translated {document_type} document.

Return JSON ONLY as an array of objects with fields:
term, translation, explanation, context, examples (array of strings).

CRITICAL LANGUAGE RULES:
- term: MUST be exactly from ORIGINAL TEXT (source language).
- translation: MUST be the equivalent term in {tgt}.
- explanation: MUST be written entirely in {tgt}.
- examples: MUST be written entirely in {tgt}.
- context: MUST quote the exact sentence from ORIGINAL TEXT (source language).

OTHER RULES:
- term must be one of the Candidate Terms (match casing).
- Ignore irrelevant candidates.
- Max 10 items.
- No markdown. No commentary.

Candidate Terms:
{json.dumps(candidates, ensure_ascii=False)}

ORIGINAL TEXT (for term + context):
{original_text}

TRANSLATED TEXT (for meaning reference only):
{translated_text}
"""
    data = _extract_json(openai_generate_text(prompt))
    if not isinstance(data, list):
        raise ValueError("Glossary JSON must be a list")
    return data



def openai_case_intel(translated_text: str, document_type: str) -> dict:
    prompt = f"""
You are a domain analysis assistant.
Analyze this translated {document_type} document and return JSON ONLY with fields:
entities (array of strings),
risks (array of strings),
insights (array of strings),
recommended_actions (array of strings).

Rules:
- entities: list key parties/orgs/locations/dates/money items if present
- risks: concrete risks implied by clauses/terms
- insights: key takeaways
- recommended_actions: actionable next steps

No markdown. No commentary.

TEXT:
{translated_text}
"""
    data = _extract_json(openai_generate_text(prompt))
    if not isinstance(data, dict):
        raise ValueError("Case intelligence JSON must be an object")
    return data


def openai_summary(translated_text: str, document_type: str) -> dict:
    prompt = f"""
Summarize this translated {document_type} document for a busy executive.

Return JSON ONLY with:
summary (string),
confidence (0-100 integer),
risk_score (0-100 integer),
recommendations (array of strings).

No markdown. No commentary.

TEXT:
{translated_text}
"""
    data = _extract_json(openai_generate_text(prompt))
    if not isinstance(data, dict):
        raise ValueError("Summary JSON must be an object")
    return data


# -------------------------------------------------------------------
# API
# -------------------------------------------------------------------
@app.get("/health")
def health():
    primary, fallback = get_openai_models()
    return {
        "status": "ok",
        "openai_enabled": openai_enabled(),
        "openai_primary": primary,
        "openai_fallback": fallback,
    }


@app.post("/ingest")
async def ingest(
    file: UploadFile = File(...),
    source_language: str = Form("auto"),
    target_language: str = Form("en"),
    document_type: str = Form("general"),
    confidential_mode: bool = Form(False),
):
    cleanup_expired_docs()

    doc_id = str(uuid4())
    content = await file.read()

    ocr_lang = source_language if source_language != "auto" else "en"
    extracted = extract_text_any(file.filename, content, ocr_lang)
    extracted_text = (extracted["text"] or "").strip()

    if not extracted_text:
        raise HTTPException(status_code=422, detail="No text could be extracted from this file.")

    saved_path = None
    stored = False
    if not confidential_mode:
        saved_path = str(UPLOAD_DIR / f"{doc_id}__{file.filename}")
        Path(saved_path).write_bytes(content)
        stored = True

    DOC_STORE[doc_id] = {
        "created_at": time.time(),
        "filename": file.filename,
        "size": len(content),
        "source_language": source_language,
        "target_language": target_language,
        "document_type": document_type,
        "confidential_mode": bool(confidential_mode),
        "stored": stored,
        "path": saved_path,
        "used_ocr": extracted["used_ocr"],
        "extract_kind": extracted["kind"],
        "extracted_text": extracted_text,
    }

    return {
        "docId": doc_id,
        "filename": file.filename,
        "used_ocr": extracted["used_ocr"],
        "extract_kind": extracted["kind"],
        "stored": stored,
        "ttl_seconds": DOC_TTL_SECONDS,
    }


@app.post("/translate")
async def translate(payload: dict = Body(...)):
    """
    Payload compatibility:
      - mode: offline|gemini|hybrid (accepted but translation is ALWAYS NLLB)
      - extras: { glossary: bool, case_intel: bool, summary: bool }
    Behavior:
      - Always translate with NLLB (offline)
      - If extras requested, run OpenAI on the TRANSLATED TEXT only
      - If OpenAI fails/overloads, still return translation and leave extras empty (with meta error)
    """
    cleanup_expired_docs()

    doc_id = payload.get("docId")
    if not doc_id or doc_id not in DOC_STORE:
        raise HTTPException(status_code=404, detail="docId invalid or expired. Re-upload.")

    mode = (payload.get("mode") or "offline").lower()  # kept for UI/meta compatibility
    extras = payload.get("extras") or {}
    want_glossary = bool(extras.get("glossary", False))
    want_case = bool(extras.get("case_intel", False))
    want_summary = bool(extras.get("summary", False))

    doc = DOC_STORE[doc_id]
    src = payload.get("source_language", doc["source_language"])
    tgt = payload.get("target_language", doc["target_language"])
    document_type = payload.get("document_type", doc["document_type"])

    detected = "en" if src == "auto" else src
    original_text = doc["extracted_text"]

    # 1) ALWAYS translate offline
    translated_text = translate_nllb(original_text, detected, tgt)

    # 2) OpenAI extras (optional)
    key_terms = []
    case_intel = None
    summary = None
    extras_error = None

    if want_glossary or want_case or want_summary:
        if not openai_enabled():
            extras_error = "Extras requested but OPENAI_API_KEY is not set."
        else:
            # Keep payload smaller for speed/cost and fewer overloads
            # (limit both original + translated)
            original_slice = original_text[:8000]
            translated_slice = translated_text[:8000]
            intel_text = translated_slice  # keep existing behavior for case/summary

            try:
                if want_glossary:
                    # ✅ NEW: pick candidates from ORIGINAL text for reliable highlighting
                    candidates = extract_candidate_terms(original_slice, max_terms=18)
                    if candidates:
                        key_terms = openai_glossary_from_terms(
                            original_slice,
                            translated_slice,
                            candidates,
                            document_type,
                            tgt,
                        )
                    else:
                        key_terms = []

                if want_case:
                    case_intel = openai_case_intel(intel_text[:12000], document_type)
                if want_summary:
                    summary = openai_summary(intel_text[:12000], document_type)

            except Exception as e:
                # Do NOT fail the whole request — return translation anyway
                extras_error = f"{type(e).__name__}: {str(e)}"

    return {
        "docId": doc_id,
        "detectedLanguage": detected,
        "originalText": original_text,
        "translatedText": translated_text,
        "confidence": 80,  # placeholder
        "keyTerms": key_terms,
        "documentType": document_type,
        "caseIntelligence": case_intel,
        "summary": summary,
        "meta": {
            "mode_requested": mode,
            "translation_engine": "nllb",
            "extras_engine": "openai" if openai_enabled() else "disabled",
            "extras_error": extras_error,
            "used_ocr": doc.get("used_ocr"),
            "extract_kind": doc.get("extract_kind"),
            "confidential_mode": doc.get("confidential_mode"),
            "stored": doc.get("stored"),
            "openai_enabled": openai_enabled(),
        },
    }
