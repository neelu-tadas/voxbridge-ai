import io
import logging
import time

from PIL import Image, ImageOps, UnidentifiedImageError
import pytesseract
from pytesseract import TesseractError, TesseractNotFoundError

from config import Config

logger = logging.getLogger(__name__)

ALLOWED_IMAGE_FORMATS = {"PNG", "JPEG", "WEBP", "BMP", "TIFF"}

# Protect limited RAM against decompression-bomb images.
Image.MAX_IMAGE_PIXELS = Config.MAX_IMAGE_PIXELS

if Config.TESSERACT_CMD:
    pytesseract.pytesseract.tesseract_cmd = Config.TESSERACT_CMD


class OcrValidationError(Exception):
    """Raised when uploaded image or OCR language is invalid."""


class OcrProcessingError(Exception):
    """Raised when Tesseract fails to process a valid image."""


def get_ocr_status() -> dict:
    try:
        version = str(pytesseract.get_tesseract_version())
        languages = sorted(pytesseract.get_languages())
        return {
            "available": True,
            "version": version,
            "languages": languages,
            "defaultLanguage": Config.DEFAULT_OCR_LANG,
            "note": (
                "Only English ('eng') and orientation/script detection ('osd') are currently installed. "
                "Other OCR languages require installing additional Tesseract .traineddata files."
                if languages == ["eng", "osd"]
                else None
            ),
        }
    except Exception as exc:
        logger.warning("Tesseract OCR status check failed: %s", exc)
        return {
            "available": False,
            "version": None,
            "languages": [],
            "defaultLanguage": Config.DEFAULT_OCR_LANG,
            "error": str(exc),
        }


def get_installed_ocr_languages() -> set[str]:
    try:
        return set(pytesseract.get_languages())
    except Exception:
        return set()


def extract_text_from_image(image_bytes: bytes, ocr_lang: str | None = None) -> dict:
    if not image_bytes:
        raise OcrValidationError("Uploaded image file is empty.")

    if len(image_bytes) > Config.MAX_IMAGE_BYTES:
        max_mb = round(Config.MAX_IMAGE_BYTES / (1024 * 1024), 1)
        raise OcrValidationError(f"Image exceeds maximum allowed size of {max_mb} MB.")

    requested_lang = (ocr_lang or Config.DEFAULT_OCR_LANG).strip() or Config.DEFAULT_OCR_LANG

    installed_langs = get_installed_ocr_languages()
    if not installed_langs:
        raise OcrProcessingError("Tesseract OCR is not available or no language data files were found.")

    if requested_lang not in installed_langs:
        available_text = ", ".join(sorted(lang for lang in installed_langs if lang != "osd"))
        raise OcrValidationError(
            f"OCR language '{requested_lang}' is not installed in Tesseract. "
            f"Available OCR language(s): {available_text or 'none'}. "
            "Additional languages require installing their Tesseract .traineddata files."
        )

    try:
        with Image.open(io.BytesIO(image_bytes)) as img:
            image_format = (img.format or "").upper()
            if image_format not in ALLOWED_IMAGE_FORMATS:
                raise OcrValidationError(
                    f"Unsupported image format '{image_format or 'unknown'}'. "
                    "Allowed formats: PNG, JPEG, WEBP, BMP, TIFF."
                )

            width, height = img.size
            if width <= 0 or height <= 0:
                raise OcrValidationError("Image has invalid dimensions.")

            if width > Config.MAX_IMAGE_DIMENSION or height > Config.MAX_IMAGE_DIMENSION:
                raise OcrValidationError(
                    f"Image dimensions ({width}x{height}) exceed the maximum allowed "
                    f"{Config.MAX_IMAGE_DIMENSION}x{Config.MAX_IMAGE_DIMENSION} pixels."
                )

            # Respect phone camera orientation and convert to grayscale in memory.
            processed = ImageOps.exif_transpose(img).convert("L")
            processed.load()
    except OcrValidationError:
        raise
    except Image.DecompressionBombError as exc:
        raise OcrValidationError("Image resolution is too large to process safely.") from exc
    except (UnidentifiedImageError, OSError) as exc:
        raise OcrValidationError("Uploaded file is not a valid or readable image.") from exc

    start = time.perf_counter()
    try:
        raw_text = pytesseract.image_to_string(processed, lang=requested_lang)
    except TesseractNotFoundError as exc:
        raise OcrProcessingError("Tesseract OCR executable was not found on this system.") from exc
    except TesseractError as exc:
        raise OcrProcessingError(f"Tesseract OCR failed: {exc}") from exc
    finally:
        processed.close()

    extracted_text = raw_text.strip()
    if not extracted_text:
        raise OcrValidationError(
            "No readable text was detected in the image. Please try a clearer image with printed text."
        )

    duration_ms = round((time.perf_counter() - start) * 1000)
    return {
        "extractedText": extracted_text,
        "ocrLanguage": requested_lang,
        "imageFormat": image_format,
        "processingTimeMs": duration_ms,
        "availableOcrLanguages": sorted(lang for lang in installed_langs if lang != "osd"),
    }
