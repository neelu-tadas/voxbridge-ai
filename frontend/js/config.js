/**
 * Frontend runtime configuration for VoxBridge AI.
 * Do not put passwords, API secrets, or JWT signing keys here.
 */
window.VOXBRIDGE_CONFIG = Object.assign(
    {
        API_BASE_URL: "http://localhost:8080/api",
        MAX_TEXT_LENGTH: 2000,
        MAX_IMAGE_BYTES: 5 * 1024 * 1024,
        DEFAULT_OCR_LANG: "eng"
    },
    window.VOXBRIDGE_CONFIG || {}
);
