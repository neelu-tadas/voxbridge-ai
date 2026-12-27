/**
 * Browser Web Speech API wrapper for SpeechRecognition and SpeechSynthesis.
 */
(function () {
    const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition || null;

    const voice = {
        recognition: null,
        isListening: false,

        isRecognitionSupported() {
            return Boolean(SpeechRecognitionCtor);
        },

        isSynthesisSupported() {
            return "speechSynthesis" in window && typeof window.SpeechSynthesisUtterance === "function";
        },

        startListening({ lang = "en-US", onResult, onError, onStatus }) {
            if (!this.isRecognitionSupported()) {
                if (typeof onError === "function") {
                    onError("Speech recognition is not supported in this browser. Please use Google Chrome or Microsoft Edge.");
                }
                return;
            }

            this.stopListening();

            const recognition = new SpeechRecognitionCtor();
            recognition.lang = lang;
            recognition.continuous = true;
            recognition.interimResults = true;

            let finalTranscript = "";

            recognition.onstart = () => {
                this.isListening = true;
                if (typeof onStatus === "function") {
                    onStatus("Listening...", true);
                }
            };

            recognition.onresult = (event) => {
                let interim = "";
                for (let i = event.resultIndex; i < event.results.length; i++) {
                    const transcript = event.results[i][0].transcript;
                    if (event.results[i].isFinal) {
                        finalTranscript += transcript + " ";
                    } else {
                        interim += transcript;
                    }
                }
                if (typeof onResult === "function") {
                    onResult((finalTranscript + interim).trim());
                }
            };

            recognition.onerror = (event) => {
                const map = {
                    "not-allowed": "Microphone permission was denied. Allow microphone access in browser settings and try again.",
                    "service-not-allowed": "Microphone service is blocked by the browser.",
                    "audio-capture": "No microphone was detected on this device.",
                    "no-speech": "No speech was detected. Please speak clearly and try again.",
                    "network": "Browser speech recognition requires an active internet connection."
                };
                const msg = map[event.error] || `Speech recognition error: ${event.error}`;
                if (typeof onError === "function") {
                    onError(msg);
                }
            };

            recognition.onend = () => {
                this.isListening = false;
                this.recognition = null;
                if (typeof onStatus === "function") {
                    onStatus("Idle", false);
                }
            };

            this.recognition = recognition;
            try {
                recognition.start();
            } catch (err) {
                this.isListening = false;
                this.recognition = null;
                if (typeof onError === "function") {
                    onError("Could not start microphone listening: " + err.message);
                }
            }
        },

        stopListening() {
            if (this.recognition) {
                try {
                    this.recognition.stop();
                } catch (_err) {
                    // Ignore stop errors if already ended.
                }
                this.recognition = null;
            }
            this.isListening = false;
        },

        speak(text, langCode = "en-US", onError) {
            if (!text || !text.trim()) {
                return;
            }
            if (!this.isSynthesisSupported()) {
                if (typeof onError === "function") {
                    onError("Text-to-speech is not supported in this browser.");
                }
                return;
            }

            window.speechSynthesis.cancel();
            const utterance = new SpeechSynthesisUtterance(text.trim());
            utterance.lang = langCode;

            const voices = window.speechSynthesis.getVoices();
            if (voices && voices.length > 0) {
                const prefix = langCode.split("-")[0].toLowerCase();
                const match = voices.find((v) => v.lang.toLowerCase() === langCode.toLowerCase())
                    || voices.find((v) => v.lang.toLowerCase().startsWith(prefix));
                if (match) {
                    utterance.voice = match;
                }
            }

            utterance.onerror = () => {
                if (typeof onError === "function") {
                    onError("Unable to play translated speech in this browser.");
                }
            };

            window.speechSynthesis.speak(utterance);
        },

        stopSpeaking() {
            if (this.isSynthesisSupported()) {
                window.speechSynthesis.cancel();
            }
        }
    };

    window.VoxBridgeVoice = voice;
})();
