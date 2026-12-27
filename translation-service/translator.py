import logging
import re
import threading
import time

import torch
from transformers import AutoModelForSeq2SeqLM, AutoTokenizer

from config import Config
from languages import LANGUAGE_BY_CODE, is_supported_language

logger = logging.getLogger(__name__)


class TranslationError(Exception):
    """Raised when translation fails due to model or runtime errors."""


class ValidationError(Exception):
    """Raised when request parameters are invalid."""


_ABBREVIATIONS = {
    "mr", "mrs", "ms", "dr", "prof", "sr", "jr", "st", "vs", "etc", "e.g", "i.e",
}

# Match sentence-ending punctuation followed by whitespace (Latin/Indic/Arabic/Urdu),
# or full-width CJK terminators with optional whitespace.
_SENTENCE_BOUNDARY_RE = re.compile(r"((?<=[.!?।॥۔؟])\s+|(?<=[。！？])\s*)")


def _ends_with_abbreviation(segment: str) -> bool:
    """Return True if segment ends with a common English abbreviation."""
    if not segment.endswith("."):
        return False
    last_token = segment.rsplit(None, 1)[-1]
    normalized = last_token[:-1].lower()
    return normalized in _ABBREVIATIONS


def _split_oversized_sentence(sentence: str, max_chars: int) -> list[str]:
    """Split a single sentence longer than max_chars on whitespace boundaries."""
    words = sentence.split()
    if not words:
        return [sentence]

    parts: list[str] = []
    part = ""
    for word in words:
        candidate = f"{part} {word}".strip()
        if len(candidate) <= max_chars:
            part = candidate
        else:
            if part:
                parts.append(part)
            part = word
    if part:
        parts.append(part)
    return parts


def split_paragraph_into_sentences(paragraph: str, max_chars: int) -> list[tuple[str, str]]:
    """Split a paragraph into (sentence, separator_after) pairs.

    Preserves multilingual sentence punctuation, protects common abbreviations
    and decimal numbers, and splits oversized sentences at word boundaries.
    """
    raw_parts = _SENTENCE_BOUNDARY_RE.split(paragraph.strip())
    if not raw_parts:
        return []

    # Build raw (text, whitespace_sep) pairs.
    paired: list[tuple[str, str]] = []
    for idx in range(0, len(raw_parts), 2):
        text_part = raw_parts[idx].strip()
        sep_part = raw_parts[idx + 1] if idx + 1 < len(raw_parts) else ""
        if not text_part:
            continue
        # Normalize multi-space gaps between sentences to a single space while keeping "" for CJK.
        clean_sep = " " if sep_part else ""
        paired.append((text_part, clean_sep))

    if not paired:
        return []

    # Merge fragments split right after common abbreviations (e.g., "Dr. Smith").
    sentences: list[tuple[str, str]] = []
    for text_part, sep_part in paired:
        if sentences and _ends_with_abbreviation(sentences[-1][0]):
            prev_text, prev_sep = sentences[-1]
            sentences[-1] = (f"{prev_text}{prev_sep}{text_part}", sep_part)
        else:
            sentences.append((text_part, sep_part))

    # Apply word-boundary fallback only to individual sentences exceeding max_chars.
    segments: list[tuple[str, str]] = []
    for sentence_text, sep_after in sentences:
        if len(sentence_text) <= max_chars:
            segments.append((sentence_text, sep_after))
        else:
            subparts = _split_oversized_sentence(sentence_text, max_chars)
            for sub_idx, subpart in enumerate(subparts):
                sub_sep = " " if sub_idx < len(subparts) - 1 else sep_after
                segments.append((subpart, sub_sep))

    return segments


def split_text_into_segments(text: str, max_chars: int) -> list[tuple[str, str]]:
    """Split text into (segment, separator_after) pairs preserving paragraphs and sentences."""
    normalized = re.sub(r"\r\n?|\r", "\n", text).strip()
    if not normalized:
        return []

    # Trim spaces around newlines so whitespace-only lines cleanly collapse into newline runs.
    normalized = re.sub(r"[ \t]+\n", "\n", normalized)
    normalized = re.sub(r"\n[ \t]+", "\n", normalized)

    parts = re.split(r"(\n+)", normalized)
    all_segments: list[tuple[str, str]] = []

    for idx in range(0, len(parts), 2):
        paragraph = parts[idx].strip()
        para_sep = parts[idx + 1] if idx + 1 < len(parts) else ""
        if not paragraph:
            continue

        para_segments = split_paragraph_into_sentences(paragraph, max_chars)
        for seg_idx, (seg_text, seg_sep) in enumerate(para_segments):
            if seg_idx == len(para_segments) - 1:
                all_segments.append((seg_text, para_sep))
            else:
                all_segments.append((seg_text, seg_sep))

    # Ensure the final segment has no trailing separator.
    if all_segments:
        last_text, _ = all_segments[-1]
        all_segments[-1] = (last_text, "")

    return all_segments


def split_text_into_chunks(text: str, max_chars: int) -> list[str]:
    """Compatibility wrapper returning flat sentence/paragraph chunks."""
    return [segment for segment, _sep in split_text_into_segments(text, max_chars)]


class NllbTranslator:
    """Thread-safe wrapper around the cached Facebook NLLB-200 600M model."""

    def __init__(self, model_name: str = Config.MODEL_NAME, local_files_only: bool = Config.LOCAL_FILES_ONLY):
        self.model_name = model_name
        self.local_files_only = local_files_only
        self.device = torch.device("cpu")
        self.tokenizer = None
        self.model = None
        self.lang_token_ids: dict[str, int] = {}
        self.loaded = False
        self.load_time_seconds: float | None = None
        self.load_error: str | None = None
        self._lock = threading.Lock()

    def load(self) -> None:
        """Load tokenizer and model once from the local Hugging Face cache."""
        with self._lock:
            if self.loaded:
                return

            start = time.perf_counter()
            try:
                torch.set_num_threads(Config.TORCH_NUM_THREADS)
                logger.info(
                    "Loading tokenizer and model '%s' (local_files_only=%s, threads=%d)...",
                    self.model_name,
                    self.local_files_only,
                    Config.TORCH_NUM_THREADS,
                )

                self.tokenizer = AutoTokenizer.from_pretrained(
                    self.model_name,
                    local_files_only=self.local_files_only,
                )

                # Transformers 5.x removed tokenizer.lang_code_to_id; use convert_tokens_to_ids.
                unk_id = self.tokenizer.unk_token_id
                verified_ids: dict[str, int] = {}
                for code in LANGUAGE_BY_CODE:
                    token_id = self.tokenizer.convert_tokens_to_ids(code)
                    if token_id is None or token_id == unk_id:
                        raise TranslationError(
                            f"Language code '{code}' is not recognized by the cached NLLB tokenizer."
                        )
                    verified_ids[code] = int(token_id)

                # Do not pass low_cpu_mem_usage=True because accelerate is not installed.
                self.model = AutoModelForSeq2SeqLM.from_pretrained(
                    self.model_name,
                    local_files_only=self.local_files_only,
                )
                self.model.to(self.device)
                self.model.eval()

                self.lang_token_ids = verified_ids
                self.loaded = True
                self.load_error = None
                self.load_time_seconds = round(time.perf_counter() - start, 2)
                logger.info("NLLB model loaded on CPU in %.2fs.", self.load_time_seconds)

            except Exception as exc:
                self.loaded = False
                self.load_error = str(exc)
                logger.exception("Failed to load NLLB model: %s", exc)
                raise TranslationError(
                    f"Could not load cached NLLB model '{self.model_name}': {exc}"
                ) from exc

    def translate(self, text: str, source_lang: str, target_lang: str) -> dict:
        if not isinstance(text, str):
            raise ValidationError("Field 'text' must be a string.")

        cleaned = text.strip()
        if not cleaned:
            raise ValidationError("Input text cannot be empty.")

        if len(cleaned) > Config.MAX_TEXT_LENGTH:
            raise ValidationError(
                f"Input text exceeds maximum allowed length of {Config.MAX_TEXT_LENGTH} characters."
            )

        if not is_supported_language(source_lang):
            raise ValidationError(f"Unsupported source language code: '{source_lang}'.")

        if not is_supported_language(target_lang):
            raise ValidationError(f"Unsupported target language code: '{target_lang}'.")

        if source_lang == target_lang:
            raise ValidationError("Source and target languages must be different.")

        if not self.loaded or self.model is None or self.tokenizer is None:
            raise TranslationError(
                self.load_error or "Translation model is not loaded."
            )

        segments = split_text_into_segments(cleaned, Config.CHUNK_CHAR_LIMIT)
        forced_bos_token_id = self.lang_token_ids[target_lang]
        translated_parts: list[str] = []

        start = time.perf_counter()
        # Serialize inference so tokenizer.src_lang stays safe and CPU/RAM stay bounded.
        with self._lock:
            self.tokenizer.src_lang = source_lang
            with torch.inference_mode():
                for chunk, sep_after in segments:
                    inputs = self.tokenizer(
                        chunk,
                        return_tensors="pt",
                        truncation=True,
                        max_length=512,
                    ).to(self.device)

                    generated_tokens = self.model.generate(
                        **inputs,
                        forced_bos_token_id=forced_bos_token_id,
                        max_new_tokens=Config.MAX_NEW_TOKENS,
                        max_length=None,
                        num_beams=Config.NUM_BEAMS,
                    )

                    decoded = self.tokenizer.batch_decode(
                        generated_tokens,
                        skip_special_tokens=True,
                    )
                    piece = decoded[0].strip() if decoded else ""
                    if piece:
                        translated_parts.append(piece + sep_after)

        translated_text = "".join(translated_parts).strip()
        if not translated_text:
            raise TranslationError("Translation produced empty output.")

        duration_ms = round((time.perf_counter() - start) * 1000)
        return {
            "translatedText": translated_text,
            "sourceLang": source_lang,
            "targetLang": target_lang,
            "chunksProcessed": len(segments),
            "processingTimeMs": duration_ms,
        }
