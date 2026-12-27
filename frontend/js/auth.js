/**
 * Authentication helpers: login, register, logout, and session restore.
 */
(function () {
    const auth = {
        currentUser: null,

        async restoreSession() {
            if (!window.VoxBridgeApi.getToken()) {
                this.currentUser = null;
                return null;
            }
            try {
                const profile = await window.VoxBridgeApi.getMe();
                this.currentUser = profile;
                return profile;
            } catch (_err) {
                window.VoxBridgeApi.clearToken();
                this.currentUser = null;
                return null;
            }
        },

        async login(email, password) {
            const data = await window.VoxBridgeApi.login({ email, password });
            window.VoxBridgeApi.setToken(data.token);
            this.currentUser = data.user;
            return data.user;
        },

        async register(fullName, email, password) {
            const data = await window.VoxBridgeApi.register({ fullName, email, password });
            window.VoxBridgeApi.setToken(data.token);
            this.currentUser = data.user;
            return data.user;
        },

        async logout() {
            if (window.VoxBridgeApi.getToken()) {
                try {
                    await window.VoxBridgeApi.logout();
                } catch (_err) {
                    // Always discard token client-side even if backend is unreachable.
                }
            }
            window.VoxBridgeApi.clearToken();
            this.currentUser = null;
        }
    };

    window.VoxBridgeAuth = auth;
})();
