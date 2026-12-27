import os


def _get_bool(name: str, default: bool) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _get_int(name: str, default: int, minimum: int = 1) -> int:
    value = os.getenv(name)
    if value is None:
        return default
    try:
        parsed = int(value)
        return max(minimum, parsed)
    except ValueError:
        return default


class Config:
    # Bind to localhost only: this microservice is internal and called by Spring Boot.
    HOST = os.getenv("TRANSLATION_SERVICE_HOST", "127.0.0.1")
    PORT = _get_int("TRANSLATION_SERVICE_PORT", 5001)

    # Cached Hugging Face model settings (reuse local cache; do not re-download).
    MODEL_NAME = os.getenv("NLLB_MODEL_NAME", "facebook/nllb-200-distilled-600M")
    LOCAL_FILES_ONLY = _get_bool("HF_LOCAL_FILES_ONLY", True)

    # CPU and memory limits tuned for ~8 GB RAM systems without CUDA.
    TORCH_NUM_THREADS = _get_int("TORCH_NUM_THREADS", 4)
    MAX_TEXT_LENGTH = _get_int("MAX_TEXT_LENGTH", 2000)
    CHUNK_CHAR_LIMIT = _get_int("CHUNK_CHAR_LIMIT", 400, minimum=50)
    MAX_NEW_TOKENS = _get_int("MAX_NEW_TOKENS", 256, minimum=32)
    NUM_BEAMS = _get_int("NLLB_NUM_BEAMS", 1)

    # Image upload / OCR limits.
    MAX_IMAGE_BYTES = _get_int("MAX_IMAGE_BYTES", 5 * 1024 * 1024)
    MAX_IMAGE_DIMENSION = _get_int("MAX_IMAGE_DIMENSION", 4096)
    MAX_IMAGE_PIXELS = _get_int("MAX_IMAGE_PIXELS", 16_000_000)
    DEFAULT_OCR_LANG = os.getenv("DEFAULT_OCR_LANG", "eng")
    TESSERACT_CMD = os.getenv("TESSERACT_CMD", "").strip() or None
