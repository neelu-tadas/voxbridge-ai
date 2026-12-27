/**
 * Main UI controller for VoxBridge AI.
 * Uses safe DOM methods (textContent) for all dynamic text to prevent XSS.
 */
(function () {
    const PAIR_STORAGE_KEY = "voxbridge_language_pair";

    const state = {
        languages: [],
        languageByCode: {},
        selectedSourceLang: null,
        selectedTargetLang: null,
        activePickerSlot: "source",
        languageSearchQuery: "",
        openedSelectorFromDashboard: false,
        selectedImageFile: null,
        selectedImageUrl: null,
        historyPage: 0,
        historySize: 10,
        historyTotalPages: 0,
        historyCurrentItemCount: 0,
        historyFilter: "",
        activeModalItem: null,
        lastFocusedBeforeModal: null,
        pendingDeleteId: null,
        lastFocusedBeforeConfirm: null,
        toastTimer: null
    };

    const buttonIdleNodes = new WeakMap();
    const copyFeedbackTimers = new WeakMap();

    const SUBTITLES = {
        "text-section": "Translate text using the cached NLLB-200 Distilled 600M model.",
        "voice-section": "Speak into your microphone, translate the text, and listen to the result.",
        "image-section": "Upload an English text image to extract text with Tesseract OCR and translate it.",
        "history-section": "View, filter, and delete your saved translation records."
    };

    const ALLOWED_IMAGE_EXT = [".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff"];

    const el = (id) => document.getElementById(id);

    function hideToast() {
        clearTimeout(state.toastTimer);
        state.toastTimer = null;
        el("toast").classList.add("hidden");
    }

    function showToast(message, type = "info") {
        const toast = el("toast");
        const allowed = { info: "toast-info", success: "toast-success", warning: "toast-warning", error: "toast-error" };
        const variantClass = allowed[type] || allowed.info;
        el("toast-message").textContent = message;
        toast.className = `toast ${variantClass}`;
        toast.setAttribute("role", type === "error" ? "alert" : "status");
        clearTimeout(state.toastTimer);
        state.toastTimer = setTimeout(hideToast, 3000);
    }

    function showAlert(id, message, type = "error") {
        const box = el(id);
        box.textContent = message;
        box.className = "alert";
        if (type === "success") {
            box.classList.add("alert-success");
        } else if (type === "warning") {
            box.classList.add("alert-warning");
        }
    }

    function hideAlert(id) {
        const box = el(id);
        box.textContent = "";
        box.classList.add("hidden");
    }

    function setButtonBusy(button, busy, busyLabel, idleLabel) {
        if (!buttonIdleNodes.has(button)) {
            buttonIdleNodes.set(
                button,
                Array.from(button.childNodes).map((node) => node.cloneNode(true))
            );
        }
        button.disabled = busy;
        button.classList.toggle("btn-loading", busy);
        button.setAttribute("aria-busy", String(busy));
        if (busy) {
            button.textContent = busyLabel;
        } else {
            const saved = buttonIdleNodes.get(button);
            button.replaceChildren();
            if (saved && saved.length > 0) {
                saved.forEach((node) => button.appendChild(node.cloneNode(true)));
            } else {
                button.textContent = idleLabel;
            }
        }
    }

    function clearAuthFieldErrors(prefix) {
        const fields = prefix === "login"
            ? ["email", "password"]
            : ["name", "email", "password"];
        for (const field of fields) {
            const errorEl = el(`${prefix}-${field}-error`);
            const inputEl = el(`${prefix}-${field}`);
            if (errorEl) {
                errorEl.textContent = "";
                errorEl.classList.add("hidden");
            }
            if (inputEl) {
                inputEl.classList.remove("input-invalid");
                inputEl.removeAttribute("aria-invalid");
            }
        }
    }

    function setAuthFieldError(prefix, fieldKey, message) {
        const map = {
            fullName: "name",
            name: "name",
            email: "email",
            password: "password"
        };
        const suffix = map[fieldKey];
        if (!suffix) {
            return;
        }
        const errorEl = el(`${prefix}-${suffix}-error`);
        const inputEl = el(`${prefix}-${suffix}`);
        if (errorEl) {
            errorEl.textContent = message;
            errorEl.classList.remove("hidden");
        }
        if (inputEl) {
            inputEl.classList.add("input-invalid");
            inputEl.setAttribute("aria-invalid", "true");
        }
    }

    function applyAuthFieldErrors(prefix, fieldErrors) {
        if (!fieldErrors || typeof fieldErrors !== "object") {
            return;
        }
        for (const [key, message] of Object.entries(fieldErrors)) {
            if (typeof message === "string" && message.trim()) {
                setAuthFieldError(prefix, key, message);
            }
        }
    }

    function togglePasswordVisibility(button) {
        const targetId = button.dataset.target;
        const input = el(targetId);
        if (!input) {
            return;
        }
        const show = input.type === "password";
        input.type = show ? "text" : "password";
        button.setAttribute("aria-pressed", String(show));
        button.setAttribute("aria-label", show ? "Hide password" : "Show password");
        const eye = button.querySelector(".icon-eye");
        const eyeOff = button.querySelector(".icon-eye-off");
        if (eye) {
            eye.classList.toggle("hidden", show);
        }
        if (eyeOff) {
            eyeOff.classList.toggle("hidden", !show);
        }
    }

    function formatDate(isoString) {
        if (!isoString) {
            return "";
        }
        const date = new Date(isoString);
        if (Number.isNaN(date.getTime())) {
            return isoString;
        }
        return date.toLocaleString();
    }

    function getLanguageName(code) {
        const item = state.languageByCode[code];
        return item ? item.name : code;
    }

    function getSpeechCode(code) {
        const item = state.languageByCode[code];
        return item && item.speechCode ? item.speechCode : "en-US";
    }

    async function copyText(text, triggerButton = null) {
        if (!text || !text.trim()) {
            showToast("Nothing to copy.", "warning");
            return;
        }
        try {
            await navigator.clipboard.writeText(text);
            showToast("Copied to clipboard.", "success");
            if (triggerButton) {
                if (!buttonIdleNodes.has(triggerButton)) {
                    buttonIdleNodes.set(
                        triggerButton,
                        Array.from(triggerButton.childNodes).map((node) => node.cloneNode(true))
                    );
                }
                const existingTimer = copyFeedbackTimers.get(triggerButton);
                if (existingTimer) {
                    clearTimeout(existingTimer);
                }
                triggerButton.classList.add("is-copied");
                triggerButton.textContent = "Copied!";
                const timer = setTimeout(() => {
                    triggerButton.classList.remove("is-copied");
                    const saved = buttonIdleNodes.get(triggerButton);
                    if (saved && saved.length > 0) {
                        triggerButton.replaceChildren();
                        saved.forEach((node) => triggerButton.appendChild(node.cloneNode(true)));
                    }
                    copyFeedbackTimers.delete(triggerButton);
                }, 1600);
                copyFeedbackTimers.set(triggerButton, timer);
            }
        } catch (_err) {
            showToast("Clipboard access denied. Please copy manually.", "error");
        }
    }

    function closeDashboardMobileMenu() {
        const panel = el("dashboard-nav-panel");
        const toggle = el("dashboard-menu-toggle");
        if (panel) {
            panel.classList.remove("open");
        }
        if (toggle) {
            toggle.setAttribute("aria-expanded", "false");
        }
    }

    function setImageProgress(message, stateType = "info") {
        const box = el("image-progress-status");
        if (!message) {
            box.textContent = "";
            box.className = "progress-status hidden";
            return;
        }
        box.textContent = message;
        box.className = "progress-status";
        if (stateType === "done") {
            box.classList.add("progress-done");
        }
    }

    // ---- Health & Languages ----
    function applyStatusPill(pillId, textId, statusClass, text) {
        const pill = el(pillId);
        pill.className = `status-pill ${statusClass}` + (pillId === "service-status" ? " compact" : "");
        el(textId).textContent = text;
    }

    async function checkHealth() {
        try {
            const data = await window.VoxBridgeApi.getHealth();
            const flask = data && data.translationService ? data.translationService : null;
            if (flask && flask.status === "UP") {
                applyStatusPill("auth-service-status", "auth-service-text", "status-up", "Backend & AI service online");
                applyStatusPill("service-status", "service-status-text", "status-up", "Backend & NLLB online");
            } else {
                applyStatusPill("auth-service-status", "auth-service-text", "status-degraded", "Backend online, Flask AI offline");
                applyStatusPill("service-status", "service-status-text", "status-degraded", "Flask AI service offline");
            }
        } catch (_err) {
            applyStatusPill("auth-service-status", "auth-service-text", "status-down", "Backend unreachable (localhost:8080)");
            applyStatusPill("service-status", "service-status-text", "status-down", "Backend unreachable");
        }
    }

    function getLanguageFlagSrc(code) {
        const item = state.languageByCode[code];
        return item && item.flag ? `assets/flags/${encodeURIComponent(item.flag)}` : "";
    }

    function saveLanguagePair(sourceLang, targetLang) {
        try {
            sessionStorage.setItem(PAIR_STORAGE_KEY, JSON.stringify({ sourceLang, targetLang }));
        } catch (_err) {
            // Ignore storage errors in restricted browser contexts.
        }
    }

    function loadSavedLanguagePair() {
        try {
            const raw = sessionStorage.getItem(PAIR_STORAGE_KEY);
            if (!raw) {
                return null;
            }
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed.sourceLang === "string" && typeof parsed.targetLang === "string") {
                return parsed;
            }
        } catch (_err) {
            // Ignore invalid stored value.
        }
        return null;
    }

    function clearSavedLanguagePair() {
        try {
            sessionStorage.removeItem(PAIR_STORAGE_KEY);
        } catch (_err) {
            // Ignore storage errors.
        }
    }

    function updateDashboardPairBadge(sourceCode, targetCode) {
        const srcFlag = el("active-source-flag");
        const tgtFlag = el("active-target-flag");
        const text = el("active-pair-text");
        const srcSrc = getLanguageFlagSrc(sourceCode);
        const tgtSrc = getLanguageFlagSrc(targetCode);

        if (sourceCode && targetCode && state.languageByCode[sourceCode] && state.languageByCode[targetCode]) {
            text.textContent = `${getLanguageName(sourceCode)} → ${getLanguageName(targetCode)}`;
            if (srcSrc) {
                srcFlag.src = srcSrc;
                srcFlag.alt = `${getLanguageName(sourceCode)} flag`;
                srcFlag.classList.remove("hidden");
            } else {
                srcFlag.classList.add("hidden");
            }
            if (tgtSrc) {
                tgtFlag.src = tgtSrc;
                tgtFlag.alt = `${getLanguageName(targetCode)} flag`;
                tgtFlag.classList.remove("hidden");
            } else {
                tgtFlag.classList.add("hidden");
            }
        } else {
            text.textContent = "Select Languages";
            srcFlag.classList.add("hidden");
            tgtFlag.classList.add("hidden");
        }
    }

    function applySelectedPairToDashboard(sourceCode, targetCode) {
        if (!sourceCode || !targetCode || !state.languageByCode[sourceCode] || !state.languageByCode[targetCode]) {
            return;
        }
        const pairs = [
            ["text-source-lang", "text-target-lang"],
            ["voice-source-lang", "voice-target-lang"],
            ["image-source-lang", "image-target-lang"]
        ];
        for (const [srcId, tgtId] of pairs) {
            el(srcId).value = sourceCode;
            el(tgtId).value = targetCode;
        }
        updateDashboardPairBadge(sourceCode, targetCode);
    }

    // ---- Language Selection Page ----
    function setPickerSlot(slot) {
        state.activePickerSlot = slot === "target" ? "target" : "source";
        const isSource = state.activePickerSlot === "source";
        el("ls-slot-source").classList.toggle("active", isSource);
        el("ls-slot-source").setAttribute("aria-pressed", String(isSource));
        el("ls-slot-target").classList.toggle("active", !isSource);
        el("ls-slot-target").setAttribute("aria-pressed", String(!isSource));
        el("ls-active-slot-label").textContent = isSource ? "Source Language" : "Target Language";
        el("ls-picker-hint").classList.toggle("target-mode", !isSource);
    }

    function updateLanguageSelectionSummary() {
        const src = state.selectedSourceLang && state.languageByCode[state.selectedSourceLang]
            ? state.languageByCode[state.selectedSourceLang]
            : null;
        const tgt = state.selectedTargetLang && state.languageByCode[state.selectedTargetLang]
            ? state.languageByCode[state.selectedTargetLang]
            : null;

        const srcFlag = el("ls-source-flag");
        if (src) {
            el("ls-source-name").textContent = src.name;
            srcFlag.src = getLanguageFlagSrc(src.code);
            srcFlag.alt = `${src.name} flag`;
            srcFlag.classList.remove("hidden");
        } else {
            el("ls-source-name").textContent = "Select source";
            srcFlag.classList.add("hidden");
        }

        const tgtFlag = el("ls-target-flag");
        if (tgt) {
            el("ls-target-name").textContent = tgt.name;
            tgtFlag.src = getLanguageFlagSrc(tgt.code);
            tgtFlag.alt = `${tgt.name} flag`;
            tgtFlag.classList.remove("hidden");
        } else {
            el("ls-target-name").textContent = "Select target";
            tgtFlag.classList.add("hidden");
        }

        const canContinue = Boolean(src && tgt && src.code !== tgt.code);
        el("ls-continue-btn").disabled = !canContinue;
        el("ls-continue-bottom-btn").disabled = !canContinue;
    }

    function handleLanguageCardClick(code) {
        hideAlert("ls-alert");
        if (!state.languageByCode[code]) {
            return;
        }
        if (state.activePickerSlot === "source") {
            if (code === state.selectedTargetLang) {
                showAlert("ls-alert", "Source and target languages must be different. Choose another language or use Swap.", "warning");
                return;
            }
            state.selectedSourceLang = code;
            setPickerSlot("target");
        } else {
            if (code === state.selectedSourceLang) {
                showAlert("ls-alert", "Source and target languages must be different. Choose another language or use Swap.", "warning");
                return;
            }
            state.selectedTargetLang = code;
        }
        renderLanguageSelectionGrids();
        updateLanguageSelectionSummary();
    }

    function createLanguageCard(lang) {
        const card = document.createElement("button");
        card.type = "button";
        card.className = "lang-card";
        card.dataset.langCode = lang.code;

        const isSource = lang.code === state.selectedSourceLang;
        const isTarget = lang.code === state.selectedTargetLang;
        if (isSource) {
            card.classList.add("selected-source");
            card.setAttribute("aria-pressed", "true");
        } else if (isTarget) {
            card.classList.add("selected-target");
            card.setAttribute("aria-pressed", "true");
        } else {
            card.setAttribute("aria-pressed", "false");
        }

        if (lang.flag) {
            const img = document.createElement("img");
            img.className = "flag-icon";
            img.src = `assets/flags/${encodeURIComponent(lang.flag)}`;
            img.alt = `${lang.name} flag`;
            card.appendChild(img);
        }

        const textWrap = document.createElement("span");
        textWrap.className = "lang-card-text";

        const nameEl = document.createElement("span");
        nameEl.className = "lang-card-name";
        nameEl.textContent = lang.name;
        textWrap.appendChild(nameEl);

        if (lang.nativeName && lang.nativeName !== lang.name) {
            const nativeEl = document.createElement("span");
            nativeEl.className = "lang-card-native";
            nativeEl.textContent = lang.nativeName;
            textWrap.appendChild(nativeEl);
        }

        card.appendChild(textWrap);

        if (isSource || isTarget) {
            const badge = document.createElement("span");
            badge.className = isSource ? "lang-role-badge" : "lang-role-badge target";
            badge.textContent = isSource ? "SOURCE" : "TARGET";
            card.appendChild(badge);
        }

        card.addEventListener("click", () => handleLanguageCardClick(lang.code));
        return card;
    }

    function syncSelectedLanguagePair(sourceCode, targetCode) {
        if (!sourceCode || !targetCode || !state.languageByCode[sourceCode] || !state.languageByCode[targetCode]) {
            return;
        }
        state.selectedSourceLang = sourceCode;
        state.selectedTargetLang = targetCode;
        saveLanguagePair(sourceCode, targetCode);
        applySelectedPairToDashboard(sourceCode, targetCode);
    }

    function matchesLanguageQuery(lang, query) {
        if (!query) {
            return true;
        }
        const q = query.toLowerCase();
        return (
            (lang.name && lang.name.toLowerCase().includes(q)) ||
            (lang.nativeName && lang.nativeName.toLowerCase().includes(q)) ||
            (lang.code && lang.code.toLowerCase().includes(q))
        );
    }

    function renderLanguageSelectionGrids() {
        const indianGrid = el("ls-indian-grid");
        const foreignGrid = el("ls-foreign-grid");
        indianGrid.innerHTML = "";
        foreignGrid.innerHTML = "";

        const query = (state.languageSearchQuery || "").trim();
        const allIndian = state.languages.filter((l) => l.group === "indian");
        const allForeign = state.languages.filter((l) => l.group !== "indian");
        const indian = allIndian.filter((l) => matchesLanguageQuery(l, query));
        const foreign = allForeign.filter((l) => matchesLanguageQuery(l, query));

        el("ls-indian-count").textContent = query
            ? `${indian.length} of ${allIndian.length} languages`
            : `${allIndian.length} language${allIndian.length === 1 ? "" : "s"}`;
        el("ls-foreign-count").textContent = query
            ? `${foreign.length} of ${allForeign.length} languages`
            : `${allForeign.length} language${allForeign.length === 1 ? "" : "s"}`;

        if (indian.length === 0) {
            const empty = document.createElement("p");
            empty.className = "empty-state";
            empty.textContent = query
                ? `No Indian languages match "${query}".`
                : "No Indian languages available.";
            indianGrid.appendChild(empty);
        } else {
            indian.forEach((lang) => indianGrid.appendChild(createLanguageCard(lang)));
        }

        if (foreign.length === 0) {
            const empty = document.createElement("p");
            empty.className = "empty-state";
            empty.textContent = query
                ? `No Foreign languages match "${query}".`
                : "No Foreign languages available.";
            foreignGrid.appendChild(empty);
        } else {
            foreign.forEach((lang) => foreignGrid.appendChild(createLanguageCard(lang)));
        }
    }

    function handleLanguageSelectionSwap() {
        hideAlert("ls-alert");
        if (!state.selectedSourceLang && !state.selectedTargetLang) {
            return;
        }
        const temp = state.selectedSourceLang;
        state.selectedSourceLang = state.selectedTargetLang;
        state.selectedTargetLang = temp;
        renderLanguageSelectionGrids();
        updateLanguageSelectionSummary();
    }

    async function showLanguageSelectionView(user, fromDashboard = false) {
        window.VoxBridgeVoice.stopListening();
        window.VoxBridgeVoice.stopSpeaking();
        state.openedSelectorFromDashboard = fromDashboard;
        el("home-view").classList.add("hidden");
        el("auth-view").classList.add("hidden");
        el("dashboard-view").classList.add("hidden");
        el("language-selection-view").classList.remove("hidden");
        el("ls-user-greeting").textContent = user ? `Signed in as ${user.fullName || user.email}` : "";
        el("ls-back-btn").classList.toggle("hidden", !fromDashboard);
        hideAlert("ls-alert");
        el("ls-retry-btn").classList.add("hidden");
        setPickerSlot("source");

        if (state.languages.length === 0) {
            await loadLanguages();
        }
        if (state.languages.length === 0) {
            el("ls-retry-btn").classList.remove("hidden");
            el("ls-indian-grid").innerHTML = "";
            el("ls-foreign-grid").innerHTML = "";
            const msg1 = document.createElement("p");
            msg1.className = "empty-state";
            msg1.textContent = "Could not load languages. Make sure the backend and Flask service are running.";
            const msg2 = msg1.cloneNode(true);
            el("ls-indian-grid").appendChild(msg1);
            el("ls-foreign-grid").appendChild(msg2);
            showAlert("ls-alert", "Unable to load verified languages from /api/languages. Start Flask and Spring Boot, then click Retry.");
        } else {
            const saved = loadSavedLanguagePair();
            if (!state.selectedSourceLang && saved && state.languageByCode[saved.sourceLang]) {
                state.selectedSourceLang = saved.sourceLang;
            } else if (!state.selectedSourceLang && state.languageByCode["eng_Latn"]) {
                state.selectedSourceLang = "eng_Latn";
            }
            if (!state.selectedTargetLang && saved && state.languageByCode[saved.targetLang]) {
                state.selectedTargetLang = saved.targetLang;
            } else if (!state.selectedTargetLang && state.languageByCode["hin_Deva"] && state.selectedSourceLang !== "hin_Deva") {
                state.selectedTargetLang = "hin_Deva";
            }
            renderLanguageSelectionGrids();
        }
        updateLanguageSelectionSummary();
    }

    async function handleContinueFromLanguageSelection() {
        hideAlert("ls-alert");
        if (!state.selectedSourceLang || !state.selectedTargetLang) {
            showAlert("ls-alert", "Please select both a source language and a target language.");
            return;
        }
        if (state.selectedSourceLang === state.selectedTargetLang) {
            showAlert("ls-alert", "Source and target languages must be different.");
            return;
        }
        saveLanguagePair(state.selectedSourceLang, state.selectedTargetLang);
        await showDashboard(window.VoxBridgeAuth.currentUser, {
            sourceLang: state.selectedSourceLang,
            targetLang: state.selectedTargetLang
        });
    }

    function populateSelect(selectId, defaultCode) {
        const select = el(selectId);
        const previous = select.value;
        select.innerHTML = "";
        for (const lang of state.languages) {
            const option = document.createElement("option");
            option.value = lang.code;
            option.textContent = lang.nativeName && lang.nativeName !== lang.name
                ? `${lang.name} (${lang.nativeName})`
                : lang.name;
            select.appendChild(option);
        }
        if (previous && state.languageByCode[previous]) {
            select.value = previous;
        } else if (defaultCode && state.languageByCode[defaultCode]) {
            select.value = defaultCode;
        }
        select.disabled = state.languages.length === 0;
    }

    async function loadLanguages() {
        try {
            hideAlert("global-alert");
            const data = await window.VoxBridgeApi.getLanguages();
            const list = data && Array.isArray(data.languages) ? data.languages : [];
            if (list.length === 0) {
                throw new Error("No supported languages were returned by the backend.");
            }
            state.languages = list;
            state.languageByCode = {};
            for (const lang of list) {
                state.languageByCode[lang.code] = lang;
            }

            populateSelect("text-source-lang", state.selectedSourceLang || "eng_Latn");
            populateSelect("text-target-lang", state.selectedTargetLang || "hin_Deva");
            populateSelect("voice-source-lang", state.selectedSourceLang || "eng_Latn");
            populateSelect("voice-target-lang", state.selectedTargetLang || "hin_Deva");
            populateSelect("image-source-lang", state.selectedSourceLang || "eng_Latn");
            populateSelect("image-target-lang", state.selectedTargetLang || "hin_Deva");

            if (state.selectedSourceLang && state.selectedTargetLang) {
                updateDashboardPairBadge(state.selectedSourceLang, state.selectedTargetLang);
            } else {
                updateDashboardPairBadge(el("text-source-lang").value, el("text-target-lang").value);
            }

            el("text-translate-btn").disabled = false;
            el("voice-translate-btn").disabled = false;
            el("image-translate-btn").disabled = !state.selectedImageFile;
            el("ls-retry-btn").classList.add("hidden");
        } catch (err) {
            state.languages = [];
            state.languageByCode = {};
            ["text-source-lang", "text-target-lang", "voice-source-lang", "voice-target-lang", "image-source-lang", "image-target-lang"].forEach((id) => {
                el(id).disabled = true;
            });
            el("text-translate-btn").disabled = true;
            el("voice-translate-btn").disabled = true;
            el("image-translate-btn").disabled = true;
            updateDashboardPairBadge(null, null);
            showAlert(
                "global-alert",
                `Could not load supported languages from /api/languages: ${err.message} Start the backend and Flask services, then click Refresh Languages.`
            );
        }
    }

    // ---- View Switching ----
    function closeHomeMobileMenu() {
        const nav = el("home-nav");
        const toggle = el("home-menu-toggle");
        if (nav) {
            nav.classList.remove("open");
        }
        if (toggle) {
            toggle.setAttribute("aria-expanded", "false");
        }
    }

    function showHomeView(preserveHash = false) {
        window.VoxBridgeVoice.stopListening();
        window.VoxBridgeVoice.stopSpeaking();
        closeHomeMobileMenu();
        el("auth-view").classList.add("hidden");
        el("language-selection-view").classList.add("hidden");
        el("dashboard-view").classList.add("hidden");
        el("home-view").classList.remove("hidden");
        if (preserveHash !== true) {
            window.scrollTo(0, 0);
        }
    }

    function showAuthView(message = "", initialTab = "login") {
        window.VoxBridgeVoice.stopListening();
        window.VoxBridgeVoice.stopSpeaking();
        closeHomeMobileMenu();
        el("home-view").classList.add("hidden");
        el("dashboard-view").classList.add("hidden");
        el("language-selection-view").classList.add("hidden");
        el("auth-view").classList.remove("hidden");
        switchAuthTab(initialTab);
        if (message) {
            showAlert("auth-alert", message, "error");
        } else {
            hideAlert("auth-alert");
        }
        window.scrollTo(0, 0);
    }

    async function showDashboard(user, selectedPair = null) {
        el("home-view").classList.add("hidden");
        el("auth-view").classList.add("hidden");
        el("language-selection-view").classList.add("hidden");
        el("dashboard-view").classList.remove("hidden");
        el("user-name").textContent = user && user.fullName ? user.fullName : "User";
        el("user-email").textContent = user && user.email ? user.email : "";
        el("welcome-heading").textContent = `Welcome, ${user && user.fullName ? user.fullName : "User"}`;
        hideAlert("global-alert");
        await Promise.all([checkHealth(), loadLanguages()]);
        if (selectedPair && selectedPair.sourceLang && selectedPair.targetLang) {
            applySelectedPairToDashboard(selectedPair.sourceLang, selectedPair.targetLang);
        }
        loadHistory(0);
    }

    function switchAuthTab(tab, focusTab = false) {
        hideAlert("auth-alert");
        clearAuthFieldErrors("login");
        clearAuthFieldErrors("register");
        const isLogin = tab === "login";
        const loginTab = el("tab-login");
        const registerTab = el("tab-register");
        loginTab.classList.toggle("active", isLogin);
        loginTab.setAttribute("aria-selected", String(isLogin));
        loginTab.setAttribute("tabindex", isLogin ? "0" : "-1");
        registerTab.classList.toggle("active", !isLogin);
        registerTab.setAttribute("aria-selected", String(!isLogin));
        registerTab.setAttribute("tabindex", !isLogin ? "0" : "-1");
        el("login-form").classList.toggle("hidden", !isLogin);
        el("register-form").classList.toggle("hidden", isLogin);
        if (focusTab) {
            (isLogin ? loginTab : registerTab).focus();
        }
    }

    function handleAuthTabKeydown(event) {
        const key = event.key;
        if (key === "ArrowRight" || key === "ArrowLeft") {
            event.preventDefault();
            const isCurrentlyLogin = event.currentTarget.id === "tab-login";
            switchAuthTab(isCurrentlyLogin ? "register" : "login", true);
        } else if (key === "Home") {
            event.preventDefault();
            switchAuthTab("login", true);
        } else if (key === "End") {
            event.preventDefault();
            switchAuthTab("register", true);
        }
    }

    function switchSection(sectionId) {
        document.querySelectorAll(".nav-item").forEach((btn) => {
            btn.classList.toggle("active", btn.dataset.section === sectionId);
        });
        document.querySelectorAll(".panel-section").forEach((sec) => {
            sec.classList.toggle("active", sec.id === sectionId);
        });
        el("page-subtitle").textContent = SUBTITLES[sectionId] || "";
        closeDashboardMobileMenu();
        hideAlert("global-alert");
        if (sectionId === "history-section") {
            loadHistory(state.historyPage);
        }
    }

    function swapSelects(sourceId, targetId) {
        const src = el(sourceId);
        const tgt = el(targetId);
        const temp = src.value;
        src.value = tgt.value;
        tgt.value = temp;
    }

    // ---- Auth Handlers ----
    async function handleLoginSubmit(event) {
        event.preventDefault();
        hideAlert("auth-alert");
        clearAuthFieldErrors("login");
        const email = el("login-email").value.trim();
        const password = el("login-password").value;
        let hasClientError = false;
        if (!email) {
            setAuthFieldError("login", "email", "Email address is required.");
            hasClientError = true;
        }
        if (!password) {
            setAuthFieldError("login", "password", "Password is required.");
            hasClientError = true;
        }
        if (hasClientError) {
            showAlert("auth-alert", "Please enter both email and password.");
            return;
        }
        const btn = el("login-submit");
        setButtonBusy(btn, true, "Signing in...", "Sign In");
        try {
            const user = await window.VoxBridgeAuth.login(email, password);
            el("login-form").reset();
            clearAuthFieldErrors("login");
            await showLanguageSelectionView(user, false);
        } catch (err) {
            applyAuthFieldErrors("login", err.fieldErrors);
            showAlert("auth-alert", err.message);
        } finally {
            setButtonBusy(btn, false, "Signing in...", "Sign In");
        }
    }

    async function handleRegisterSubmit(event) {
        event.preventDefault();
        hideAlert("auth-alert");
        clearAuthFieldErrors("register");
        const fullName = el("register-name").value.trim();
        const email = el("register-email").value.trim();
        const password = el("register-password").value;
        let hasClientError = false;
        if (fullName.length < 2) {
            setAuthFieldError("register", "fullName", "Full name must be at least 2 characters.");
            hasClientError = true;
        }
        if (!email) {
            setAuthFieldError("register", "email", "Please enter a valid email address.");
            hasClientError = true;
        }
        if (password.length < 8) {
            setAuthFieldError("register", "password", "Password must be at least 8 characters.");
            hasClientError = true;
        }
        if (hasClientError) {
            showAlert("auth-alert", "Please correct the highlighted fields.");
            return;
        }
        const btn = el("register-submit");
        setButtonBusy(btn, true, "Creating account...", "Create Account");
        try {
            const user = await window.VoxBridgeAuth.register(fullName, email, password);
            el("register-form").reset();
            clearAuthFieldErrors("register");
            await showLanguageSelectionView(user, false);
            showToast("Account created successfully.", "success");
        } catch (err) {
            applyAuthFieldErrors("register", err.fieldErrors);
            showAlert("auth-alert", err.message);
        } finally {
            setButtonBusy(btn, false, "Creating account...", "Create Account");
        }
    }

    async function handleLogout() {
        await window.VoxBridgeAuth.logout();
        state.selectedSourceLang = null;
        state.selectedTargetLang = null;
        clearSavedLanguagePair();
        showHomeView();
        showToast("Signed out.");
    }

    // ---- Text Translation ----
    async function handleTextTranslate() {
        hideAlert("global-alert");
        const text = el("text-input").value.trim();
        const sourceLang = el("text-source-lang").value;
        const targetLang = el("text-target-lang").value;

        if (!text) {
            showAlert("global-alert", "Please enter text to translate.");
            return;
        }
        if (sourceLang === targetLang) {
            showAlert("global-alert", "Source and target languages must be different.");
            return;
        }

        const btn = el("text-translate-btn");
        setButtonBusy(btn, true, "Translating...", "Translate");
        el("text-meta").textContent = "Processing on CPU...";

        try {
            const result = await window.VoxBridgeApi.translateText({
                text,
                sourceLang,
                targetLang,
                translationType: "TEXT"
            });
            el("text-output").value = result.translatedText;
            const timeLabel = result.processingTimeMs ? `${result.processingTimeMs} ms` : "";
            el("text-meta").textContent = timeLabel ? `Saved · ${timeLabel}` : "Saved";
        } catch (err) {
            el("text-meta").textContent = "";
            showAlert("global-alert", err.message);
        } finally {
            setButtonBusy(btn, false, "Translating...", "Translate");
        }
    }

    // ---- Voice Translation ----
    function initVoiceSupportBanner() {
        const warning = el("voice-support-warning");
        const notes = [];
        if (!window.VoxBridgeVoice.isRecognitionSupported()) {
            notes.push("SpeechRecognition (microphone input) is not supported in this browser. Use Google Chrome or Microsoft Edge for voice input.");
            el("voice-start-btn").disabled = true;
        }
        if (!window.VoxBridgeVoice.isSynthesisSupported()) {
            notes.push("SpeechSynthesis (audio playback) is not supported in this browser.");
            el("voice-speak-btn").disabled = true;
        }
        if (notes.length > 0) {
            warning.textContent = notes.join(" ");
            warning.classList.remove("hidden");
        }
    }

    function handleVoiceStart() {
        hideAlert("global-alert");
        const sourceLang = el("voice-source-lang").value || "eng_Latn";
        const speechLang = getSpeechCode(sourceLang);
        window.VoxBridgeVoice.startListening({
            lang: speechLang,
            onResult: (transcript) => {
                el("voice-input").value = transcript.slice(0, window.VOXBRIDGE_CONFIG.MAX_TEXT_LENGTH);
                updateCharCount("voice-input", "voice-char-count");
            },
            onError: (message) => {
                showAlert("global-alert", message, "warning");
            },
            onStatus: (label, listening) => {
                el("voice-status").textContent = label;
                el("voice-status").classList.toggle("listening", listening);
                el("voice-pulse-dot").classList.toggle("listening", listening);
                el("voice-stop-btn").disabled = !listening;
                if (window.VoxBridgeVoice.isRecognitionSupported()) {
                    el("voice-start-btn").disabled = listening;
                }
            }
        });
    }

    async function handleVoiceTranslate() {
        hideAlert("global-alert");
        window.VoxBridgeVoice.stopListening();
        const text = el("voice-input").value.trim();
        const sourceLang = el("voice-source-lang").value;
        const targetLang = el("voice-target-lang").value;

        if (!text) {
            showAlert("global-alert", "No recognized speech to translate yet. Click Start Listening or type text first.");
            return;
        }
        if (sourceLang === targetLang) {
            showAlert("global-alert", "Spoken language and target language must be different.");
            return;
        }

        const btn = el("voice-translate-btn");
        setButtonBusy(btn, true, "Translating...", "Translate Speech");
        el("voice-meta").textContent = "Processing...";

        try {
            const result = await window.VoxBridgeApi.translateText({
                text,
                sourceLang,
                targetLang,
                translationType: "VOICE"
            });
            el("voice-output").value = result.translatedText;
            const timeLabel = result.processingTimeMs ? `${result.processingTimeMs} ms` : "";
            el("voice-meta").textContent = timeLabel ? `Saved · ${timeLabel}` : "Saved";
        } catch (err) {
            el("voice-meta").textContent = "";
            showAlert("global-alert", err.message);
        } finally {
            setButtonBusy(btn, false, "Translating...", "Translate Speech");
        }
    }

    // ---- Image OCR Translation ----
    function clearSelectedImage() {
        if (state.selectedImageUrl) {
            URL.revokeObjectURL(state.selectedImageUrl);
            state.selectedImageUrl = null;
        }
        state.selectedImageFile = null;
        el("image-file-input").value = "";
        el("image-preview-wrap").classList.add("hidden");
        el("image-dropzone").classList.remove("hidden");
        el("image-file-info").textContent = "";
        el("image-translate-btn").disabled = true;
        setImageProgress("");
    }

    function setSelectedImage(file) {
        hideAlert("global-alert");
        if (!file) {
            clearSelectedImage();
            return;
        }
        const lowerName = file.name.toLowerCase();
        const validExt = ALLOWED_IMAGE_EXT.some((ext) => lowerName.endsWith(ext));
        const validType = file.type && file.type.startsWith("image/");
        if (!validExt && !validType) {
            showAlert("global-alert", "Unsupported file type. Please choose a PNG, JPEG, WEBP, BMP, or TIFF image.");
            clearSelectedImage();
            return;
        }
        if (file.size === 0) {
            showAlert("global-alert", "Selected file is empty.");
            clearSelectedImage();
            return;
        }
        if (file.size > window.VOXBRIDGE_CONFIG.MAX_IMAGE_BYTES) {
            showAlert("global-alert", "Image exceeds the maximum allowed size of 5 MB.");
            clearSelectedImage();
            return;
        }

        if (state.selectedImageUrl) {
            URL.revokeObjectURL(state.selectedImageUrl);
        }
        state.selectedImageFile = file;
        state.selectedImageUrl = URL.createObjectURL(file);

        el("image-preview").src = state.selectedImageUrl;
        el("image-file-info").textContent = `${file.name} (${Math.round(file.size / 1024)} KB)`;
        el("image-dropzone").classList.add("hidden");
        el("image-preview-wrap").classList.remove("hidden");
        el("image-translate-btn").disabled = state.languages.length === 0;
        setImageProgress("Image ready. Click Extract & Translate to run OCR and translation.");
    }

    async function handleImageTranslate() {
        hideAlert("global-alert");
        if (!state.selectedImageFile) {
            showAlert("global-alert", "Please select an image first.");
            return;
        }
        const sourceLang = el("image-source-lang").value;
        const targetLang = el("image-target-lang").value;
        if (sourceLang === targetLang) {
            showAlert("global-alert", "Source and target languages must be different.");
            return;
        }

        const formData = new FormData();
        formData.append("image", state.selectedImageFile);
        formData.append("sourceLang", sourceLang);
        formData.append("targetLang", targetLang);
        formData.append("ocrLang", window.VOXBRIDGE_CONFIG.DEFAULT_OCR_LANG || "eng");

        const btn = el("image-translate-btn");
        setButtonBusy(btn, true, "Extracting & Translating...", "Extract & Translate");
        el("image-ocr-meta").textContent = "Running OCR...";
        el("image-trans-meta").textContent = "";
        setImageProgress("Extracting text with Tesseract OCR and translating with NLLB-200...");

        try {
            const result = await window.VoxBridgeApi.translateImage(formData);
            el("image-extracted-text").value = result.originalText;
            el("image-translated-text").value = result.translatedText;
            el("image-ocr-meta").textContent = result.ocrProcessingTimeMs
                ? `${result.ocrLanguage || "eng"} · ${result.ocrProcessingTimeMs} ms`
                : (result.ocrLanguage || "eng");
            el("image-trans-meta").textContent = result.processingTimeMs
                ? `Saved · ${result.processingTimeMs} ms`
                : "Saved";
            setImageProgress("Completed: text extracted and translated successfully.", "done");
        } catch (err) {
            el("image-ocr-meta").textContent = "";
            el("image-trans-meta").textContent = "";
            setImageProgress("");
            showAlert("global-alert", err.message);
        } finally {
            setButtonBusy(btn, false, "Extracting & Translating...", "Extract & Translate");
        }
    }

    // ---- History ----
    function renderHistory(data) {
        const container = el("history-list");
        container.innerHTML = "";
        const items = data && Array.isArray(data.items) ? data.items : [];
        state.historyPage = data && typeof data.page === "number" ? data.page : 0;
        state.historyTotalPages = data && typeof data.totalPages === "number" ? data.totalPages : 0;
        state.historyCurrentItemCount = items.length;

        if (items.length === 0) {
            const empty = document.createElement("p");
            empty.className = "empty-state";
            empty.textContent = "No translation history found for this filter.";
            container.appendChild(empty);
        } else {
            for (const item of items) {
                const card = document.createElement("div");
                card.className = "history-item";

                const header = document.createElement("div");
                header.className = "history-item-header";

                const meta = document.createElement("div");
                meta.className = "history-item-meta";

                const badge = document.createElement("span");
                const typeLower = (item.translationType || "TEXT").toLowerCase();
                badge.className = `badge ${typeLower}`;
                badge.textContent = item.translationType || "TEXT";

                const langs = document.createElement("span");
                langs.className = "meta-text";
                langs.textContent = `${getLanguageName(item.sourceLang)} → ${getLanguageName(item.targetLang)}`;

                const date = document.createElement("span");
                date.className = "meta-text";
                date.textContent = formatDate(item.createdAt);

                meta.append(badge, langs, date);

                const actions = document.createElement("div");
                actions.className = "history-actions";

                const viewBtn = document.createElement("button");
                viewBtn.type = "button";
                viewBtn.className = "btn btn-outline btn-sm";
                viewBtn.textContent = "View";
                viewBtn.addEventListener("click", () => openHistoryModal(item.id, viewBtn));

                const delBtn = document.createElement("button");
                delBtn.type = "button";
                delBtn.className = "btn btn-danger btn-sm";
                delBtn.textContent = "Delete";
                delBtn.addEventListener("click", () => requestDeleteHistory(item.id, delBtn));

                actions.append(viewBtn, delBtn);
                header.append(meta, actions);

                const texts = document.createElement("div");
                texts.className = "history-texts";

                const orig = document.createElement("p");
                orig.className = "history-snippet";
                const origLabel = document.createElement("strong");
                origLabel.textContent = "Original";
                orig.append(origLabel, document.createTextNode(item.originalText || ""));

                const trans = document.createElement("p");
                trans.className = "history-snippet";
                const transLabel = document.createElement("strong");
                transLabel.textContent = "Translated";
                trans.append(transLabel, document.createTextNode(item.translatedText || ""));

                texts.append(orig, trans);
                card.append(header, texts);
                container.appendChild(card);
            }
        }

        const totalPagesDisplay = Math.max(1, state.historyTotalPages);
        el("history-page-info").textContent = `Page ${state.historyPage + 1} of ${totalPagesDisplay}`;
        el("history-prev-btn").disabled = state.historyPage <= 0;
        el("history-next-btn").disabled = state.historyPage + 1 >= state.historyTotalPages;
    }

    function renderHistorySkeleton(count = 3) {
        const container = el("history-list");
        container.innerHTML = "";
        container.setAttribute("aria-busy", "true");
        for (let i = 0; i < count; i++) {
            const card = document.createElement("div");
            card.className = "history-skeleton";
            card.setAttribute("aria-hidden", "true");

            const top = document.createElement("div");
            top.className = "skeleton-row";
            const left = document.createElement("div");
            left.className = "skeleton-bar w-35";
            const right = document.createElement("div");
            right.className = "skeleton-bar w-20";
            top.append(left, right);

            const line1 = document.createElement("div");
            line1.className = "skeleton-bar w-85";
            const line2 = document.createElement("div");
            line2.className = "skeleton-bar w-60";

            card.append(top, line1, line2);
            container.appendChild(card);
        }
    }

    async function loadHistory(page = 0) {
        const container = el("history-list");
        renderHistorySkeleton(3);

        try {
            const data = await window.VoxBridgeApi.getHistory({
                type: state.historyFilter,
                page,
                size: state.historySize
            });
            container.removeAttribute("aria-busy");
            renderHistory(data);
        } catch (err) {
            container.removeAttribute("aria-busy");
            container.innerHTML = "";
            const errEl = document.createElement("p");
            errEl.className = "empty-state";
            errEl.textContent = `Could not load history: ${err.message}`;
            container.appendChild(errEl);
        }
    }

    function getFocusableIn(container) {
        return Array.from(
            container.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')
        ).filter((node) => node.offsetParent !== null);
    }

    function trapFocusInModal(event, modal) {
        if (event.key !== "Tab") {
            return;
        }
        const focusable = getFocusableIn(modal);
        if (focusable.length === 0) {
            return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey) {
            if (document.activeElement === first || !modal.contains(document.activeElement)) {
                event.preventDefault();
                last.focus();
            }
        } else if (document.activeElement === last || !modal.contains(document.activeElement)) {
            event.preventDefault();
            first.focus();
        }
    }

    function handleModalKeydown(event) {
        const confirmModal = el("confirm-modal");
        if (!confirmModal.classList.contains("hidden")) {
            if (event.key === "Escape") {
                event.preventDefault();
                closeConfirmModal();
                return;
            }
            trapFocusInModal(event, confirmModal);
            return;
        }

        const modal = el("history-modal");
        if (modal.classList.contains("hidden")) {
            return;
        }
        if (event.key === "Escape") {
            event.preventDefault();
            closeHistoryModal();
            return;
        }
        trapFocusInModal(event, modal);
    }

    function requestDeleteHistory(id, triggerEl = null) {
        state.pendingDeleteId = id;
        state.lastFocusedBeforeConfirm = triggerEl || document.activeElement;
        el("confirm-modal").classList.remove("hidden");
        // Focus Cancel by default to prevent accidental deletion.
        el("confirm-cancel-btn").focus();
    }

    function closeConfirmModal(restoreFocus = true) {
        const returnEl = state.lastFocusedBeforeConfirm;
        state.pendingDeleteId = null;
        state.lastFocusedBeforeConfirm = null;
        el("confirm-modal").classList.add("hidden");
        if (restoreFocus && returnEl && document.body.contains(returnEl) && typeof returnEl.focus === "function") {
            returnEl.focus();
        }
    }

    async function confirmDeleteHistory() {
        const id = state.pendingDeleteId;
        if (id === null || id === undefined) {
            closeConfirmModal();
            return;
        }
        const deleteBtn = el("confirm-delete-btn");
        setButtonBusy(deleteBtn, true, "Deleting...", "Delete");
        try {
            await window.VoxBridgeApi.deleteHistoryItem(id);
            const wasOnlyItemOnLaterPage = state.historyPage > 0 && state.historyCurrentItemCount <= 1;
            const targetPage = wasOnlyItemOnLaterPage ? state.historyPage - 1 : state.historyPage;
            const deletedFromDetailModal = state.activeModalItem && state.activeModalItem.id === id;
            closeConfirmModal(false);
            if (deletedFromDetailModal) {
                closeHistoryModal();
            }
            showToast("Record deleted.", "success");
            await loadHistory(targetPage);
            if (deletedFromDetailModal || !document.body.contains(state.lastFocusedBeforeConfirm)) {
                el("history-filter").focus();
            }
        } catch (err) {
            closeConfirmModal();
            showAlert("global-alert", err.message);
        } finally {
            setButtonBusy(deleteBtn, false, "Deleting...", "Delete");
        }
    }

    async function openHistoryModal(id, triggerEl = null) {
        try {
            const item = await window.VoxBridgeApi.getHistoryItem(id);
            state.activeModalItem = item;
            state.lastFocusedBeforeModal = triggerEl || document.activeElement;
            const badge = el("modal-type-badge");
            badge.textContent = item.translationType || "TEXT";
            badge.className = `badge ${(item.translationType || "TEXT").toLowerCase()}`;
            el("modal-langs").textContent = `${getLanguageName(item.sourceLang)} → ${getLanguageName(item.targetLang)}`;
            el("modal-date").textContent = formatDate(item.createdAt);
            el("modal-original").textContent = item.originalText || "";
            el("modal-translated").textContent = item.translatedText || "";
            el("history-modal").classList.remove("hidden");
            el("modal-close-btn").focus();
        } catch (err) {
            showAlert("global-alert", err.message);
        }
    }

    function closeHistoryModal() {
        const returnFocusEl = state.lastFocusedBeforeModal;
        state.activeModalItem = null;
        state.lastFocusedBeforeModal = null;
        el("history-modal").classList.add("hidden");
        if (returnFocusEl && document.body.contains(returnFocusEl) && typeof returnFocusEl.focus === "function") {
            returnFocusEl.focus();
        }
    }

    // Legacy alias kept for compatibility.
    function handleDeleteHistory(id, triggerEl = null) {
        requestDeleteHistory(id, triggerEl);
    }

    function updateCharCount(inputId, counterId) {
        const len = el(inputId).value.length;
        const counter = el(counterId);
        counter.textContent = `${len} / ${window.VOXBRIDGE_CONFIG.MAX_TEXT_LENGTH}`;
        counter.classList.toggle("char-danger", len >= 1950);
        counter.classList.toggle("char-warning", len >= 1800 && len < 1950);
    }

    // ---- Event Wiring ----
    function bindEvents() {
        el("toast-close-btn").addEventListener("click", hideToast);

        // Unauthorized callback resets back to sign-in view cleanly.
        window.VoxBridgeApi.onUnauthorized = () => {
            window.VoxBridgeApi.clearToken();
            window.VoxBridgeAuth.currentUser = null;
            showAuthView("Your session expired. Please sign in again.");
        };

        // Public Home / Landing Page triggers
        document.querySelectorAll(".home-login-trigger").forEach((btn) => {
            btn.addEventListener("click", () => showAuthView("", "login"));
        });
        document.querySelectorAll(".home-register-trigger").forEach((btn) => {
            btn.addEventListener("click", () => showAuthView("", "register"));
        });
        el("home-menu-toggle").addEventListener("click", () => {
            const isOpen = el("home-nav").classList.toggle("open");
            el("home-menu-toggle").setAttribute("aria-expanded", String(isOpen));
        });
        document.querySelectorAll(".home-nav-link").forEach((link) => {
            link.addEventListener("click", closeHomeMobileMenu);
        });
        el("auth-back-home-btn").addEventListener("click", showHomeView);

        // Auth tabs & forms
        el("tab-login").addEventListener("click", () => switchAuthTab("login"));
        el("tab-register").addEventListener("click", () => switchAuthTab("register"));
        el("tab-login").addEventListener("keydown", handleAuthTabKeydown);
        el("tab-register").addEventListener("keydown", handleAuthTabKeydown);
        document.querySelectorAll("[data-auth-switch]").forEach((btn) => {
            btn.addEventListener("click", () => switchAuthTab(btn.dataset.authSwitch, true));
        });
        document.querySelectorAll(".password-toggle").forEach((btn) => {
            btn.addEventListener("click", () => togglePasswordVisibility(btn));
        });
        el("login-form").addEventListener("submit", handleLoginSubmit);
        el("register-form").addEventListener("submit", handleRegisterSubmit);
        el("logout-btn").addEventListener("click", handleLogout);
        el("ls-logout-btn").addEventListener("click", handleLogout);

        // Language Selection Page
        el("ls-slot-source").addEventListener("click", () => setPickerSlot("source"));
        el("ls-slot-target").addEventListener("click", () => setPickerSlot("target"));
        el("ls-swap-btn").addEventListener("click", handleLanguageSelectionSwap);
        el("ls-continue-btn").addEventListener("click", handleContinueFromLanguageSelection);
        el("ls-continue-bottom-btn").addEventListener("click", handleContinueFromLanguageSelection);
        el("ls-retry-btn").addEventListener("click", async () => {
            await loadLanguages();
            await showLanguageSelectionView(window.VoxBridgeAuth.currentUser, state.openedSelectorFromDashboard);
        });
        el("ls-back-btn").addEventListener("click", () => {
            showDashboard(window.VoxBridgeAuth.currentUser);
        });
        el("change-languages-btn").addEventListener("click", () => {
            state.selectedSourceLang = el("text-source-lang").value || state.selectedSourceLang;
            state.selectedTargetLang = el("text-target-lang").value || state.selectedTargetLang;
            showLanguageSelectionView(window.VoxBridgeAuth.currentUser, true);
        });

        // Language Selection search
        el("ls-search-input").addEventListener("input", () => {
            state.languageSearchQuery = el("ls-search-input").value;
            el("ls-search-clear-btn").classList.toggle("hidden", !state.languageSearchQuery.trim());
            renderLanguageSelectionGrids();
        });
        el("ls-search-clear-btn").addEventListener("click", () => {
            state.languageSearchQuery = "";
            el("ls-search-input").value = "";
            el("ls-search-clear-btn").classList.add("hidden");
            renderLanguageSelectionGrids();
            el("ls-search-input").focus();
        });

        // Navigation & Mobile Drawer
        el("dashboard-menu-toggle").addEventListener("click", () => {
            const isOpen = el("dashboard-nav-panel").classList.toggle("open");
            el("dashboard-menu-toggle").setAttribute("aria-expanded", String(isOpen));
        });
        document.querySelectorAll(".nav-item").forEach((btn) => {
            btn.addEventListener("click", () => switchSection(btn.dataset.section));
        });
        el("refresh-languages-btn").addEventListener("click", () => {
            checkHealth();
            loadLanguages();
        });

        // Text translation
        el("text-input").addEventListener("input", () => updateCharCount("text-input", "text-char-count"));
        el("text-input").addEventListener("keydown", (event) => {
            if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && !el("text-translate-btn").disabled) {
                event.preventDefault();
                handleTextTranslate();
            }
        });
        el("text-source-lang").addEventListener("change", () => {
            syncSelectedLanguagePair(el("text-source-lang").value, el("text-target-lang").value);
        });
        el("text-target-lang").addEventListener("change", () => {
            syncSelectedLanguagePair(el("text-source-lang").value, el("text-target-lang").value);
        });
        el("text-swap-btn").addEventListener("click", () => {
            swapSelects("text-source-lang", "text-target-lang");
            syncSelectedLanguagePair(el("text-source-lang").value, el("text-target-lang").value);
        });
        el("text-translate-btn").addEventListener("click", handleTextTranslate);
        el("text-clear-btn").addEventListener("click", () => {
            el("text-input").value = "";
            el("text-output").value = "";
            el("text-meta").textContent = "";
            updateCharCount("text-input", "text-char-count");
            hideAlert("global-alert");
        });
        el("text-copy-btn").addEventListener("click", () => copyText(el("text-output").value, el("text-copy-btn")));
        el("text-speak-btn").addEventListener("click", () => {
            window.VoxBridgeVoice.speak(
                el("text-output").value,
                getSpeechCode(el("text-target-lang").value),
                (msg) => showToast(msg, "error")
            );
        });

        // Voice translation
        el("voice-input").addEventListener("input", () => updateCharCount("voice-input", "voice-char-count"));
        el("voice-source-lang").addEventListener("change", () => {
            syncSelectedLanguagePair(el("voice-source-lang").value, el("voice-target-lang").value);
        });
        el("voice-target-lang").addEventListener("change", () => {
            syncSelectedLanguagePair(el("voice-source-lang").value, el("voice-target-lang").value);
        });
        el("voice-swap-btn").addEventListener("click", () => {
            swapSelects("voice-source-lang", "voice-target-lang");
            syncSelectedLanguagePair(el("voice-source-lang").value, el("voice-target-lang").value);
        });
        el("voice-start-btn").addEventListener("click", handleVoiceStart);
        el("voice-stop-btn").addEventListener("click", () => window.VoxBridgeVoice.stopListening());
        el("voice-translate-btn").addEventListener("click", handleVoiceTranslate);
        el("voice-clear-btn").addEventListener("click", () => {
            window.VoxBridgeVoice.stopListening();
            window.VoxBridgeVoice.stopSpeaking();
            el("voice-input").value = "";
            el("voice-output").value = "";
            el("voice-meta").textContent = "";
            updateCharCount("voice-input", "voice-char-count");
            hideAlert("global-alert");
        });
        el("voice-speak-btn").addEventListener("click", () => {
            window.VoxBridgeVoice.speak(
                el("voice-output").value,
                getSpeechCode(el("voice-target-lang").value),
                (msg) => showToast(msg, "error")
            );
        });
        el("voice-stop-speak-btn").addEventListener("click", () => window.VoxBridgeVoice.stopSpeaking());
        el("voice-copy-btn").addEventListener("click", () => copyText(el("voice-output").value, el("voice-copy-btn")));

        // Image OCR translation
        el("image-source-lang").addEventListener("change", () => {
            syncSelectedLanguagePair(el("image-source-lang").value, el("image-target-lang").value);
        });
        el("image-target-lang").addEventListener("change", () => {
            syncSelectedLanguagePair(el("image-source-lang").value, el("image-target-lang").value);
        });
        const fileInput = el("image-file-input");
        const dropzone = el("image-dropzone");
        fileInput.addEventListener("change", () => setSelectedImage(fileInput.files[0]));
        dropzone.addEventListener("dragover", (event) => {
            event.preventDefault();
            dropzone.classList.add("dragover");
        });
        dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
        dropzone.addEventListener("drop", (event) => {
            event.preventDefault();
            dropzone.classList.remove("dragover");
            if (event.dataTransfer && event.dataTransfer.files.length > 0) {
                setSelectedImage(event.dataTransfer.files[0]);
            }
        });
        el("image-remove-btn").addEventListener("click", clearSelectedImage);
        el("image-translate-btn").addEventListener("click", handleImageTranslate);
        el("image-clear-btn").addEventListener("click", () => {
            clearSelectedImage();
            el("image-extracted-text").value = "";
            el("image-translated-text").value = "";
            el("image-ocr-meta").textContent = "";
            el("image-trans-meta").textContent = "";
            hideAlert("global-alert");
        });
        el("image-copy-btn").addEventListener("click", () => copyText(el("image-translated-text").value, el("image-copy-btn")));
        el("image-speak-btn").addEventListener("click", () => {
            window.VoxBridgeVoice.speak(
                el("image-translated-text").value,
                getSpeechCode(el("image-target-lang").value),
                (msg) => showToast(msg, "error")
            );
        });

        // History
        el("history-filter").addEventListener("change", () => {
            state.historyFilter = el("history-filter").value;
            loadHistory(0);
        });
        el("history-refresh-btn").addEventListener("click", () => loadHistory(state.historyPage));
        el("history-prev-btn").addEventListener("click", () => {
            if (state.historyPage > 0) {
                loadHistory(state.historyPage - 1);
            }
        });
        el("history-next-btn").addEventListener("click", () => {
            if (state.historyPage + 1 < state.historyTotalPages) {
                loadHistory(state.historyPage + 1);
            }
        });

        // Modal
        document.addEventListener("keydown", handleModalKeydown);
        el("modal-close-btn").addEventListener("click", closeHistoryModal);
        el("modal-backdrop").addEventListener("click", closeHistoryModal);
        el("modal-copy-btn").addEventListener("click", () => {
            if (state.activeModalItem) {
                copyText(state.activeModalItem.translatedText, el("modal-copy-btn"));
            }
        });
        el("modal-speak-btn").addEventListener("click", () => {
            if (state.activeModalItem) {
                window.VoxBridgeVoice.speak(
                    state.activeModalItem.translatedText,
                    getSpeechCode(state.activeModalItem.targetLang),
                    (msg) => showToast(msg, "error")
                );
            }
        });
        el("modal-delete-btn").addEventListener("click", () => {
            if (state.activeModalItem) {
                requestDeleteHistory(state.activeModalItem.id, el("modal-delete-btn"));
            }
        });
        el("confirm-cancel-btn").addEventListener("click", () => closeConfirmModal());
        el("confirm-backdrop").addEventListener("click", () => closeConfirmModal());
        el("confirm-delete-btn").addEventListener("click", confirmDeleteHistory);
    }

    async function init() {
        bindEvents();
        if (window.VoxBridgeGlobe) {
            window.VoxBridgeGlobe.init("hero-globe-canvas", { visibilityContainer: el("home-view") });
            window.VoxBridgeGlobe.init("auth-globe-canvas", { visibilityContainer: el("auth-view") });
        }
        initVoiceSupportBanner();
        await checkHealth();
        const user = await window.VoxBridgeAuth.restoreSession();
        if (user) {
            const saved = loadSavedLanguagePair();
            if (saved && saved.sourceLang && saved.targetLang) {
                state.selectedSourceLang = saved.sourceLang;
                state.selectedTargetLang = saved.targetLang;
                await showDashboard(user, saved);
            } else {
                await showLanguageSelectionView(user, false);
            }
        } else {
            const authParam = new URLSearchParams(window.location.search).get("auth");
            if (authParam === "login" || authParam === "register") {
                if (window.history && typeof window.history.replaceState === "function") {
                    window.history.replaceState({}, document.title, window.location.pathname);
                }
                showAuthView("", authParam);
            } else {
                const hasHash = Boolean(window.location.hash && window.location.hash.length > 1);
                showHomeView(hasHash);
            }
        }
    }

    document.addEventListener("DOMContentLoaded", init);
})();
