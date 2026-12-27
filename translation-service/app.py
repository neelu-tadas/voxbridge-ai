import logging

from flask import Flask, jsonify, request
from werkzeug.exceptions import RequestEntityTooLarge

from config import Config
from languages import get_supported_languages
from ocr import (
    OcrProcessingError,
    OcrValidationError,
    extract_text_from_image,
    get_installed_ocr_languages,
    get_ocr_status,
)
from translator import NllbTranslator, TranslationError, ValidationError

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)


def create_app(load_model_on_startup: bool = True) -> Flask:
    app = Flask(__name__)
    app.config["MAX_CONTENT_LENGTH"] = Config.MAX_IMAGE_BYTES

    translator = NllbTranslator()
    app.config["TRANSLATOR"] = translator

    if load_model_on_startup:
        translator.load()

    @app.errorhandler(RequestEntityTooLarge)
    def handle_file_too_large(_exc):
        max_mb = round(Config.MAX_IMAGE_BYTES / (1024 * 1024), 1)
        return jsonify({"error": f"Uploaded file exceeds maximum size of {max_mb} MB."}), 413

    @app.errorhandler(404)
    def handle_not_found(_exc):
        return jsonify({"error": "Endpoint not found."}), 404

    @app.errorhandler(405)
    def handle_method_not_allowed(_exc):
        return jsonify({"error": "HTTP method not allowed for this endpoint."}), 405

    @app.get("/health")
    def health():
        ocr_status = get_ocr_status()
        status_code = 200 if translator.loaded else 503
        return jsonify({
            "status": "UP" if translator.loaded else "DEGRADED",
            "model": {
                "name": translator.model_name,
                "loaded": translator.loaded,
                "localFilesOnly": translator.local_files_only,
                "device": str(translator.device),
                "numThreads": Config.TORCH_NUM_THREADS,
                "loadTimeSeconds": translator.load_time_seconds,
                "error": translator.load_error,
            },
            "ocr": ocr_status,
        }), status_code

    @app.get("/languages")
    def languages():
        installed_ocr = get_installed_ocr_languages()
        return jsonify({
            "languages": get_supported_languages(installed_ocr),
            "installedOcrLanguages": sorted(lang for lang in installed_ocr if lang != "osd"),
            "ocrNote": (
                "Initially, only English ('eng') OCR is installed. "
                "Other OCR languages require additional Tesseract .traineddata files."
            ),
        })

    @app.post("/translate")
    def translate():
        if not request.is_json:
            return jsonify({"error": "Request body must be valid JSON."}), 415

        payload = request.get_json(silent=True)
        if not isinstance(payload, dict):
            return jsonify({"error": "Invalid JSON payload."}), 400

        text = payload.get("text")
        source_lang = payload.get("sourceLang")
        target_lang = payload.get("targetLang")

        try:
            result = translator.translate(text, source_lang, target_lang)
            return jsonify(result), 200
        except ValidationError as exc:
            return jsonify({"error": str(exc)}), 400
        except TranslationError as exc:
            return jsonify({"error": str(exc)}), 503

    @app.post("/ocr")
    def ocr():
        if "image" not in request.files:
            return jsonify({"error": "Missing multipart file field 'image'."}), 400

        uploaded_file = request.files["image"]
        if not uploaded_file or not uploaded_file.filename:
            return jsonify({"error": "No image file was selected."}), 400

        ocr_lang = request.form.get("lang", Config.DEFAULT_OCR_LANG)
        image_bytes = uploaded_file.read()

        try:
            result = extract_text_from_image(image_bytes, ocr_lang)
            return jsonify(result), 200
        except OcrValidationError as exc:
            return jsonify({"error": str(exc)}), 400
        except OcrProcessingError as exc:
            return jsonify({"error": str(exc)}), 500

    return app


if __name__ == "__main__":
    flask_app = create_app(load_model_on_startup=True)
    logger.info("Starting VoxBridge translation & OCR service on http://%s:%d", Config.HOST, Config.PORT)
    # Keep use_reloader=False so Flask never spawns a second copy of the 2.3 GB model in memory.
    flask_app.run(
        host=Config.HOST,
        port=Config.PORT,
        debug=False,
        use_reloader=False,
        threaded=True,
    )
