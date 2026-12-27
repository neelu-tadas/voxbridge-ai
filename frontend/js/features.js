/**
 * Navigation controller for the public VoxBridge AI Features page.
 */
(function () {
    document.addEventListener("DOMContentLoaded", () => {
        if (window.VoxBridgeGlobe) {
            window.VoxBridgeGlobe.init("features-globe-canvas");
        }

        const toggle = document.getElementById("features-menu-toggle");
        const nav = document.getElementById("features-nav");
        if (!toggle || !nav) {
            return;
        }

        function closeMenu() {
            nav.classList.remove("open");
            toggle.setAttribute("aria-expanded", "false");
        }

        toggle.addEventListener("click", () => {
            const isOpen = nav.classList.toggle("open");
            toggle.setAttribute("aria-expanded", String(isOpen));
        });

        nav.querySelectorAll("a").forEach((link) => {
            link.addEventListener("click", closeMenu);
        });
    });
})();
