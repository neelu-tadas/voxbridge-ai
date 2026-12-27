/**
 * Lightweight fetch wrapper communicating only with the Spring Boot backend.
 * JWT is stored in sessionStorage so it clears automatically when the tab closes.
 */
(function () {
    const TOKEN_KEY = "voxbridge_jwt";

    const api = {
        onUnauthorized: null,

        getToken() {
            try {
                return sessionStorage.getItem(TOKEN_KEY);
            } catch (_err) {
                return null;
            }
        },

        setToken(token) {
            try {
                if (token) {
                    sessionStorage.setItem(TOKEN_KEY, token);
                } else {
                    sessionStorage.removeItem(TOKEN_KEY);
                }
            } catch (_err) {
                // Ignore storage errors in restricted browser contexts.
            }
        },

        clearToken() {
            this.setToken(null);
        },

        async request(path, options = {}) {
            const baseUrl = window.VOXBRIDGE_CONFIG.API_BASE_URL.replace(/\/$/, "");
            const url = `${baseUrl}${path}`;
            const headers = Object.assign({}, options.headers || {});
            const token = this.getToken();

            if (token && !options.skipAuth) {
                headers["Authorization"] = `Bearer ${token}`;
            }

            let body = options.body;
            if (body && !(body instanceof FormData) && typeof body === "object") {
                headers["Content-Type"] = "application/json";
                body = JSON.stringify(body);
            }

            let response;
            try {
                response = await fetch(url, {
                    method: options.method || "GET",
                    headers,
                    body
                });
            } catch (_networkErr) {
                const err = new Error(
                    "Unable to reach the VoxBridge backend server. Verify Spring Boot is running on " + baseUrl + "."
                );
                err.status = 0;
                throw err;
            }

            let data = null;
            const contentType = response.headers.get("content-type") || "";
            if (contentType.includes("application/json")) {
                try {
                    data = await response.json();
                } catch (_parseErr) {
                    data = null;
                }
            }

            if (!response.ok) {
                if (response.status === 401 && !options.ignoreUnauthorized && typeof this.onUnauthorized === "function") {
                    this.onUnauthorized();
                }
                const message = (data && data.message)
                    ? data.message
                    : (data && data.error)
                        ? data.error
                        : `Request failed with status ${response.status}.`;
                const err = new Error(message);
                err.status = response.status;
                err.fieldErrors = data && data.fieldErrors ? data.fieldErrors : null;
                throw err;
            }

            return data;
        },

        getHealth() {
            return this.request("/health", { skipAuth: true, ignoreUnauthorized: true });
        },

        getLanguages() {
            return this.request("/languages", { skipAuth: true, ignoreUnauthorized: true });
        },

        register(payload) {
            return this.request("/auth/register", {
                method: "POST",
                body: payload,
                skipAuth: true,
                ignoreUnauthorized: true
            });
        },

        login(payload) {
            return this.request("/auth/login", {
                method: "POST",
                body: payload,
                skipAuth: true,
                ignoreUnauthorized: true
            });
        },

        getMe() {
            return this.request("/auth/me");
        },

        logout() {
            return this.request("/auth/logout", { method: "POST", ignoreUnauthorized: true });
        },

        translateText(payload) {
            return this.request("/translations/text", {
                method: "POST",
                body: payload
            });
        },

        translateImage(formData) {
            return this.request("/translations/image", {
                method: "POST",
                body: formData
            });
        },

        getHistory({ type = "", page = 0, size = 10 } = {}) {
            const params = new URLSearchParams();
            params.set("page", String(page));
            params.set("size", String(size));
            if (type) {
                params.set("type", type);
            }
            return this.request(`/history?${params.toString()}`);
        },

        getHistoryItem(id) {
            return this.request(`/history/${encodeURIComponent(id)}`);
        },

        deleteHistoryItem(id) {
            return this.request(`/history/${encodeURIComponent(id)}`, { method: "DELETE" });
        }
    };

    window.VoxBridgeApi = api;
})();
