/**
 * Shared lightweight 3D orthographic rotating globe for VoxBridge AI public pages.
 * Uses pure Canvas 2D + real lon/lat continent polygons and 3D slerp arcs.
 * Prevents duplicate initialization per canvas, pauses when hidden/off-screen
 * or under prefers-reduced-motion, and exposes destroy() for clean teardown.
 */
(function () {
    const instances = new WeakMap();

    const GLOBE_LANGUAGE_BUBBLES = [
        { className: "bubble-en", text: "English" },
        { className: "bubble-hi", text: "हिन्दी" },
        { className: "bubble-kn", text: "ಕನ್ನಡ" },
        { className: "bubble-es", text: "Español" },
        { className: "bubble-fr", text: "Français" },
        { className: "bubble-ja", text: "日本語" }
    ];

    function attachLanguageBubbles(canvas) {
        const stage = typeof canvas.closest === "function"
            ? canvas.closest(".globe-stage")
            : null;
        if (!stage || stage.querySelector(".speech-bubble")) {
            return [];
        }
        const created = [];
        for (let i = 0; i < GLOBE_LANGUAGE_BUBBLES.length; i++) {
            const spec = GLOBE_LANGUAGE_BUBBLES[i];
            const bubble = document.createElement("div");
            bubble.className = `speech-bubble ${spec.className}`;
            bubble.setAttribute("data-globe-injected", "true");
            bubble.setAttribute("aria-hidden", "true");
            bubble.textContent = spec.text;
            stage.appendChild(bubble);
            created.push(bubble);
        }
        return created;
    }

    function init(canvasOrId, options = {}) {
        const canvas = typeof canvasOrId === "string"
            ? document.getElementById(canvasOrId)
            : canvasOrId;
        if (!canvas || typeof canvas.getContext !== "function") {
            return null;
        }
        if (instances.has(canvas)) {
            return instances.get(canvas);
        }
        const ctx = canvas.getContext("2d");
        if (!ctx) {
            return null;
        }

        const visibilityContainer = options.visibilityContainer || null;
        const injectedBubbles = options.bubbles === false ? [] : attachLanguageBubbles(canvas);

        const DEG = Math.PI / 180;
        const TILT_RAD = 18 * DEG;
        const COS_TILT = Math.cos(TILT_RAD);
        const SIN_TILT = Math.sin(TILT_RAD);
        const ROT_SPEED_DEG_PER_SEC = 6.2; // ~58s per full revolution

        // Simplified real [lon, lat] continent rings. Eurasia is split along a
        // shared Ural seam so no polygon wraps behind the North Pole.
        const RAW_LANDMASSES = [
            {
                ring: [
                    [-168, 66], [-162, 70], [-141, 70], [-126, 71], [-110, 69], [-96, 68],
                    [-84, 66], [-78, 62], [-80, 56], [-75, 52], [-66, 60], [-56, 52],
                    [-64, 46], [-70, 42], [-75, 36], [-80, 32], [-81, 25], [-84, 29],
                    [-90, 29], [-97, 26], [-96, 20], [-89, 21], [-87, 16], [-83, 10],
                    [-78, 8], [-82, 8], [-87, 13], [-93, 15], [-104, 19], [-110, 24],
                    [-114, 31], [-118, 34], [-123, 39], [-124, 48], [-131, 55], [-140, 60],
                    [-152, 59], [-163, 55], [-166, 60]
                ]
            },
            {
                ring: [
                    [-45, 60], [-34, 66], [-20, 72], [-18, 79], [-28, 82], [-50, 82],
                    [-66, 78], [-58, 71], [-52, 65]
                ]
            },
            {
                ring: [
                    [-84.5, 22], [-79, 22.8], [-74.5, 20], [-77.5, 20], [-82.5, 21.5]
                ]
            },
            {
                ring: [
                    [-78, 9], [-72, 11], [-62, 10], [-52, 4], [-48, -1], [-35, -6],
                    [-38, -14], [-41, -22], [-48, -28], [-53, -34], [-62, -40], [-66, -48],
                    [-67, -55], [-73, -53], [-74, -44], [-71, -33], [-70, -18], [-81, -5],
                    [-79, 2]
                ]
            },
            {
                ring: [
                    [-9, 37], [-9, 43], [-2, 44], [-4, 48], [2, 51], [8, 54], [9, 57],
                    [5, 60], [11, 66], [20, 70], [31, 70], [42, 67], [55, 69],
                    [55, 50], [46, 41], [36, 36],
                    [28, 36], [26, 40], [23, 37], [19, 40],
                    [13, 45], [18, 40], [15, 38], [12, 42], [9, 44], [5, 43], [3, 41],
                    [-2, 36], [-6, 36]
                ],
                seams: ["55,69|55,50", "55,50|46,41", "46,41|36,36"]
            },
            {
                ring: [
                    [55, 69], [68, 71], [82, 73], [104, 76], [128, 73], [148, 71], [170, 68], [178, 65],
                    [163, 59], [160, 52], [156, 51], [142, 54], [136, 46], [130, 41],
                    [126, 35], [121, 39], [118, 37], [122, 31], [119, 25], [110, 21],
                    [108, 15], [105, 9], [100, 14], [103, 2], [99, 8], [97, 16], [92, 21],
                    [88, 22], [85, 19], [80, 14], [77, 8], [74, 14], [72, 21], [67, 25],
                    [60, 25], [56, 27], [50, 29], [52, 25], [59, 22], [52, 16], [44, 13],
                    [39, 21], [35, 29], [36, 36],
                    [46, 41], [55, 50]
                ],
                seams: ["36,36|46,41", "46,41|55,50", "55,50|55,69"]
            },
            { ring: [[-5, 50], [-2, 51], [1, 52], [-1, 55], [-3, 58], [-6, 57], [-5, 53]] },
            { ring: [[-10, 52], [-6, 52], [-6, 55], [-9, 55]] },
            { ring: [[-23, 64], [-14, 64], [-14, 66], [-23, 66]] },
            {
                ring: [
                    [-17, 15], [-16, 21], [-10, 30], [-6, 35], [2, 37], [11, 37],
                    [12, 33], [20, 32], [25, 31], [32, 31], [34, 27], [40, 18],
                    [43, 12], [51, 12], [47, 4], [41, -2], [40, -11], [36, -20],
                    [33, -27], [27, -33], [19, -35], [15, -28], [12, -16], [10, -4],
                    [8, 4], [1, 6], [-8, 5], [-14, 9]
                ]
            },
            { ring: [[44, -25], [47, -25], [50, -15], [49, -12], [45, -17]] },
            { ring: [[79.7, 9.6], [81.8, 7.6], [80.7, 6.0], [79.8, 7.5]] },
            { ring: [[130, 31], [134, 33], [139, 35], [141, 39], [145, 44], [141, 44], [139, 39], [136, 36], [131, 34]] },
            { ring: [[95, 5], [100, 1], [106, -6], [104, -6], [98, -1]] },
            { ring: [[109, 1], [115, 5], [119, 1], [116, -4], [110, -3]] },
            { ring: [[120, 18], [123, 16], [126, 7], [123, 7], [120, 14]] },
            { ring: [[132, -2], [141, -3], [150, -10], [145, -9], [134, -5]] },
            {
                ring: [
                    [114, -22], [122, -17], [131, -12], [136, -12], [142, -11], [146, -17],
                    [153, -27], [151, -34], [146, -38], [138, -35], [130, -32], [116, -34],
                    [113, -26]
                ]
            },
            { ring: [[173, -35], [178, -38], [174, -42], [172, -41], [167, -46], [170, -45]] }
        ];

        function lonLatToUnit(lonDeg, latDeg) {
            const lon = lonDeg * DEG;
            const lat = latDeg * DEG;
            const cosLat = Math.cos(lat);
            return [cosLat * Math.sin(lon), Math.sin(lat), cosLat * Math.cos(lon)];
        }

        function edgeKey(a, b) {
            return `${a[0]},${a[1]}|${b[0]},${b[1]}`;
        }

        // Pre-subdivide edges in 3D unit-sphere space for silky horizon wrapping
        const LANDMASSES = RAW_LANDMASSES.map((item) => {
            const seamSet = new Set(item.seams || []);
            const ring = item.ring;
            const pts = [];
            const coastSegs = [];
            const seamSegs = [];
            for (let i = 0; i < ring.length; i++) {
                const a = ring[i];
                const b = ring[(i + 1) % ring.length];
                const dx = b[0] - a[0];
                const dy = b[1] - a[1];
                const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 4.5));
                const isSeam = seamSet.has(edgeKey(a, b)) || seamSet.has(edgeKey(b, a));
                for (let s = 0; s < steps; s++) {
                    const t0 = s / steps;
                    const t1 = (s + 1) / steps;
                    const p0 = lonLatToUnit(a[0] + dx * t0, a[1] + dy * t0);
                    const p1 = lonLatToUnit(a[0] + dx * t1, a[1] + dy * t1);
                    pts.push(p0);
                    if (isSeam) {
                        seamSegs.push([p0, p1]);
                    } else {
                        coastSegs.push([p0, p1]);
                    }
                }
            }
            return { pts, coastSegs, seamSegs };
        });

        // Precompute latitude & longitude graticule curves on the unit sphere
        const GRATICULE = [];
        for (let lat = -60; lat <= 60; lat += 20) {
            const line = [];
            for (let lon = -180; lon <= 180; lon += 6) {
                line.push(lonLatToUnit(lon, lat));
            }
            GRATICULE.push({ pts: line, isEquator: lat === 0 });
        }
        for (let lon = -180; lon < 180; lon += 20) {
            const line = [];
            for (let lat = -80; lat <= 80; lat += 6) {
                line.push(lonLatToUnit(lon, lat));
            }
            GRATICULE.push({ pts: line, isEquator: false });
        }

        // Multilingual hub cities & elevated 3D great-circle arcs
        const HUBS = {
            bengaluru: { v: lonLatToUnit(77.59, 12.97), color: "#22d3ee" },
            london: { v: lonLatToUnit(-0.12, 51.51), color: "#67e8f9" },
            paris: { v: lonLatToUnit(2.35, 48.86), color: "#a78bfa" },
            newYork: { v: lonLatToUnit(-74.0, 40.71), color: "#60a5fa" },
            saoPaulo: { v: lonLatToUnit(-46.63, -23.55), color: "#a78bfa" },
            cairo: { v: lonLatToUnit(31.23, 30.04), color: "#22d3ee" },
            dubai: { v: lonLatToUnit(55.27, 25.2), color: "#67e8f9" },
            singapore: { v: lonLatToUnit(103.82, 1.35), color: "#22d3ee" },
            tokyo: { v: lonLatToUnit(139.69, 35.69), color: "#60a5fa" },
            seoul: { v: lonLatToUnit(126.98, 37.56), color: "#a78bfa" },
            sydney: { v: lonLatToUnit(151.21, -33.87), color: "#3b82f6" }
        };

        function buildArc(aVec, bVec, altitude, samples) {
            const dot = Math.max(-1, Math.min(1, aVec[0] * bVec[0] + aVec[1] * bVec[1] + aVec[2] * bVec[2]));
            const omega = Math.acos(dot);
            const sinOmega = Math.sin(omega);
            const pts = [];
            for (let i = 0; i <= samples; i++) {
                const t = i / samples;
                let x, y, z;
                if (sinOmega < 1e-4) {
                    x = aVec[0];
                    y = aVec[1];
                    z = aVec[2];
                } else {
                    const wa = Math.sin((1 - t) * omega) / sinOmega;
                    const wb = Math.sin(t * omega) / sinOmega;
                    x = wa * aVec[0] + wb * bVec[0];
                    y = wa * aVec[1] + wb * bVec[1];
                    z = wa * aVec[2] + wb * bVec[2];
                }
                const lift = 1 + altitude * Math.sin(Math.PI * t);
                pts.push([x * lift, y * lift, z * lift]);
            }
            return pts;
        }

        const ARCS = [
            { pts: buildArc(HUBS.bengaluru.v, HUBS.london.v, 0.19, 32), color: "34, 211, 238", speed: 0.24, offset: 0.08 },
            { pts: buildArc(HUBS.bengaluru.v, HUBS.tokyo.v, 0.18, 32), color: "34, 211, 238", speed: 0.22, offset: 0.44 },
            { pts: buildArc(HUBS.bengaluru.v, HUBS.sydney.v, 0.16, 30), color: "59, 130, 246", speed: 0.19, offset: 0.72 },
            { pts: buildArc(HUBS.cairo.v, HUBS.dubai.v, 0.1, 20), color: "124, 58, 237", speed: 0.28, offset: 0.25 },
            { pts: buildArc(HUBS.dubai.v, HUBS.singapore.v, 0.15, 28), color: "34, 211, 238", speed: 0.21, offset: 0.6 },
            { pts: buildArc(HUBS.paris.v, HUBS.newYork.v, 0.18, 30), color: "59, 130, 246", speed: 0.23, offset: 0.15 },
            { pts: buildArc(HUBS.newYork.v, HUBS.saoPaulo.v, 0.18, 30), color: "124, 58, 237", speed: 0.2, offset: 0.52 },
            { pts: buildArc(HUBS.singapore.v, HUBS.seoul.v, 0.13, 24), color: "167, 139, 250", speed: 0.26, offset: 0.82 }
        ];

        // Reusable rotation helper: returns [x, y, z] in camera space (+z toward viewer)
        let cosRot = 1;
        let sinRot = 0;
        function project(v) {
            // Rotate around Y by -rotLon
            const rx = v[0] * cosRot - v[2] * sinRot;
            const rz = v[0] * sinRot + v[2] * cosRot;
            // Axial tilt around X
            const ty = v[1] * COS_TILT - rz * SIN_TILT;
            const tz = v[1] * SIN_TILT + rz * COS_TILT;
            return [rx, ty, tz];
        }

        const motionQuery = window.matchMedia
            ? window.matchMedia("(prefers-reduced-motion: reduce)")
            : null;
        let reducedMotion = motionQuery ? motionQuery.matches : false;
        let isInViewport = true;
        let rafId = null;
        let lastTs = 0;
        let rotLonDeg = 68; // Open on India, Asia, Europe & Africa
        let pulseTime = 0;
        let width = 320;
        let height = 320;

        function resizeCanvas() {
            const rect = canvas.getBoundingClientRect();
            const size = Math.max(120, Math.round(rect.width || 320));
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            if (canvas.width !== Math.round(size * dpr) || canvas.height !== Math.round(size * dpr)) {
                canvas.width = Math.round(size * dpr);
                canvas.height = Math.round(size * dpr);
            }
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            width = size;
            height = size;
            renderFrame();
        }

        function tracePolylines(lines, cx, cy, radius, frontOnly) {
            ctx.beginPath();
            for (let i = 0; i < lines.length; i++) {
                const line = lines[i].pts;
                let drawing = false;
                for (let j = 0; j < line.length; j++) {
                    const p = project(line[j]);
                    const visible = frontOnly ? p[2] > 0 : p[2] <= 0;
                    if (visible) {
                        const sx = cx + p[0] * radius;
                        const sy = cy - p[1] * radius;
                        if (!drawing) {
                            ctx.moveTo(sx, sy);
                            drawing = true;
                        } else {
                            ctx.lineTo(sx, sy);
                        }
                    } else {
                        drawing = false;
                    }
                }
            }
            ctx.stroke();
        }

        function drawLandLayer(cx, cy, radius, fillStyle, drawCoasts) {
            for (let m = 0; m < LANDMASSES.length; m++) {
                const mass = LANDMASSES[m];
                const proj = new Array(mass.pts.length);
                let anyFront = false;
                for (let i = 0; i < mass.pts.length; i++) {
                    const p = project(mass.pts[i]);
                    proj[i] = p;
                    if (p[2] > 0) {
                        anyFront = true;
                    }
                }
                if (!anyFront) {
                    continue;
                }

                // Horizon-snapped fill polygon keeps continents wrapping cleanly around the sphere limb
                ctx.beginPath();
                for (let i = 0; i < proj.length; i++) {
                    const p = proj[i];
                    let sx, sy;
                    if (p[2] >= 0) {
                        sx = cx + p[0] * radius;
                        sy = cy - p[1] * radius;
                    } else {
                        const len = Math.hypot(p[0], p[1]) || 1;
                        sx = cx + (p[0] / len) * radius;
                        sy = cy - (p[1] / len) * radius;
                    }
                    if (i === 0) {
                        ctx.moveTo(sx, sy);
                    } else {
                        ctx.lineTo(sx, sy);
                    }
                }
                ctx.closePath();
                ctx.fillStyle = fillStyle;
                ctx.fill();

                if (drawCoasts) {
                    // Hide internal Eurasia split seam seamlessly
                    if (mass.seamSegs.length > 0) {
                        ctx.beginPath();
                        for (let s = 0; s < mass.seamSegs.length; s++) {
                            const a = project(mass.seamSegs[s][0]);
                            const b = project(mass.seamSegs[s][1]);
                            if (a[2] > 0 && b[2] > 0) {
                                ctx.moveTo(cx + a[0] * radius, cy - a[1] * radius);
                                ctx.lineTo(cx + b[0] * radius, cy - b[1] * radius);
                            }
                        }
                        ctx.strokeStyle = fillStyle;
                        ctx.lineWidth = 1.4;
                        ctx.stroke();
                    }

                    // Crisp glowing cyan coastline on front hemisphere only
                    ctx.beginPath();
                    for (let s = 0; s < mass.coastSegs.length; s++) {
                        const a = project(mass.coastSegs[s][0]);
                        const b = project(mass.coastSegs[s][1]);
                        if (a[2] > 0 && b[2] > 0) {
                            ctx.moveTo(cx + a[0] * radius, cy - a[1] * radius);
                            ctx.lineTo(cx + b[0] * radius, cy - b[1] * radius);
                        }
                    }
                    ctx.strokeStyle = "rgba(59, 130, 246, 0.34)";
                    ctx.lineWidth = 2.1;
                    ctx.stroke();
                    ctx.strokeStyle = "rgba(34, 211, 238, 0.72)";
                    ctx.lineWidth = 0.9;
                    ctx.stroke();
                }
            }
        }

        function renderFrame() {
            const cx = width * 0.5;
            const cy = height * 0.5;
            const radius = Math.min(width, height) * 0.495;
            const rotRad = rotLonDeg * DEG;
            cosRot = Math.cos(rotRad);
            sinRot = Math.sin(rotRad);

            ctx.clearRect(0, 0, width, height);

            // Clip everything inside the sphere silhouette
            ctx.save();
            ctx.beginPath();
            ctx.arc(cx, cy, radius, 0, Math.PI * 2);
            ctx.clip();

            // 1. Deep lit ocean sphere gradient (top-left key light)
            const oceanGrad = ctx.createRadialGradient(
                cx - radius * 0.34,
                cy - radius * 0.36,
                radius * 0.08,
                cx,
                cy,
                radius * 1.05
            );
            oceanGrad.addColorStop(0, "rgba(34, 211, 238, 0.30)");
            oceanGrad.addColorStop(0.28, "rgba(30, 64, 148, 0.88)");
            oceanGrad.addColorStop(0.62, "#111a35");
            oceanGrad.addColorStop(1, "#080d20");
            ctx.fillStyle = oceanGrad;
            ctx.fillRect(0, 0, width, height);

            // 2. Subtle back-hemisphere graticule for glass-sphere 3D depth
            ctx.strokeStyle = "rgba(34, 211, 238, 0.055)";
            ctx.lineWidth = 0.8;
            tracePolylines(GRATICULE, cx, cy, radius, false);

            // 3. Faint front-hemisphere graticule
            ctx.strokeStyle = "rgba(34, 211, 238, 0.14)";
            ctx.lineWidth = 0.85;
            tracePolylines(GRATICULE, cx, cy, radius, true);

            // Emphasized equator line
            ctx.strokeStyle = "rgba(34, 211, 238, 0.28)";
            ctx.lineWidth = 1.05;
            tracePolylines([GRATICULE[3]], cx, cy, radius, true);

            // 4. 3D-lit continent landmasses
            const landGrad = ctx.createRadialGradient(
                cx - radius * 0.3,
                cy - radius * 0.32,
                radius * 0.05,
                cx,
                cy,
                radius * 1.1
            );
            landGrad.addColorStop(0, "rgba(34, 211, 238, 0.56)");
            landGrad.addColorStop(0.42, "rgba(37, 99, 235, 0.44)");
            landGrad.addColorStop(0.78, "rgba(29, 53, 118, 0.52)");
            landGrad.addColorStop(1, "rgba(124, 58, 237, 0.30)");
            drawLandLayer(cx, cy, radius, landGrad, true);

            // 5. Spherical night-side terminator shadow on bottom-right limb
            const shadeGrad = ctx.createRadialGradient(
                cx - radius * 0.28,
                cy - radius * 0.3,
                radius * 0.45,
                cx + radius * 0.18,
                cy + radius * 0.18,
                radius * 1.12
            );
            shadeGrad.addColorStop(0, "rgba(8, 13, 32, 0)");
            shadeGrad.addColorStop(0.68, "rgba(8, 13, 32, 0.18)");
            shadeGrad.addColorStop(1, "rgba(4, 8, 22, 0.62)");
            ctx.fillStyle = shadeGrad;
            ctx.fillRect(0, 0, width, height);

            // 6. Atmospheric inner Fresnel cyan/blue + restrained purple rim
            const rimGrad = ctx.createRadialGradient(
                cx,
                cy,
                radius * 0.68,
                cx,
                cy,
                radius
            );
            rimGrad.addColorStop(0, "rgba(34, 211, 238, 0)");
            rimGrad.addColorStop(0.66, "rgba(59, 130, 246, 0.14)");
            rimGrad.addColorStop(0.88, "rgba(34, 211, 238, 0.28)");
            rimGrad.addColorStop(1, "rgba(124, 58, 237, 0.30)");
            ctx.fillStyle = rimGrad;
            ctx.fillRect(0, 0, width, height);

            ctx.restore();

            // 7. Elevated 3D great-circle arcs (drawn slightly outside clip so altitude pops)
            for (let a = 0; a < ARCS.length; a++) {
                const arc = ARCS[a];
                const projArc = new Array(arc.pts.length);
                for (let i = 0; i < arc.pts.length; i++) {
                    projArc[i] = project(arc.pts[i]);
                }

                // Faint dashed arc rail
                ctx.beginPath();
                let open = false;
                for (let i = 0; i < projArc.length; i++) {
                    const p = projArc[i];
                    if (p[2] > 0.04) {
                        const sx = cx + p[0] * radius;
                        const sy = cy - p[1] * radius;
                        if (!open) {
                            ctx.moveTo(sx, sy);
                            open = true;
                        } else {
                            ctx.lineTo(sx, sy);
                        }
                    } else {
                        open = false;
                    }
                }
                ctx.strokeStyle = `rgba(${arc.color}, 0.42)`;
                ctx.lineWidth = 1.25;
                ctx.stroke();

                // Traveling light pulse along arc (static mid-arc position when reduced-motion)
                const headIdx = reducedMotion
                    ? Math.floor(projArc.length * 0.5)
                    : Math.floor(((pulseTime * arc.speed + arc.offset) % 1) * (projArc.length - 1));
                const head = projArc[headIdx];
                if (head && head[2] > 0.08) {
                    const fade = Math.min(1, (head[2] - 0.08) / 0.25);
                    const hx = cx + head[0] * radius;
                    const hy = cy - head[1] * radius;
                    const tailLen = 5;
                    ctx.beginPath();
                    let started = false;
                    for (let k = Math.max(0, headIdx - tailLen); k <= headIdx; k++) {
                        const tp = projArc[k];
                        if (tp[2] > 0.04) {
                            const tx = cx + tp[0] * radius;
                            const ty = cy - tp[1] * radius;
                            if (!started) {
                                ctx.moveTo(tx, ty);
                                started = true;
                            } else {
                                ctx.lineTo(tx, ty);
                            }
                        }
                    }
                    ctx.strokeStyle = `rgba(248, 250, 252, ${0.72 * fade})`;
                    ctx.lineWidth = 1.9;
                    ctx.stroke();

                    ctx.beginPath();
                    ctx.arc(hx, hy, 2.6, 0, Math.PI * 2);
                    ctx.fillStyle = `rgba(248, 250, 252, ${0.9 * fade})`;
                    ctx.fill();
                }
            }

            // 8. Glowing multilingual city hub nodes with smooth limb fade
            const hubKeys = Object.keys(HUBS);
            for (let i = 0; i < hubKeys.length; i++) {
                const hub = HUBS[hubKeys[i]];
                const p = project(hub.v);
                if (p[2] > 0.05) {
                    const alpha = Math.min(1, (p[2] - 0.05) / 0.22);
                    const sx = cx + p[0] * radius;
                    const sy = cy - p[1] * radius;

                    ctx.globalAlpha = 0.32 * alpha;
                    ctx.fillStyle = hub.color;
                    ctx.beginPath();
                    ctx.arc(sx, sy, 6.2, 0, Math.PI * 2);
                    ctx.fill();

                    ctx.globalAlpha = 0.95 * alpha;
                    ctx.fillStyle = "#f8fafc";
                    ctx.beginPath();
                    ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
                    ctx.fill();
                }
            }
            ctx.globalAlpha = 1;
        }

        function shouldAnimate() {
            return !reducedMotion
                && !document.hidden
                && isInViewport
                && (!visibilityContainer || !visibilityContainer.classList.contains("hidden"));
        }

        function tick(ts) {
            if (!shouldAnimate()) {
                rafId = null;
                lastTs = 0;
                return;
            }
            if (!lastTs) {
                lastTs = ts;
            }
            const dt = Math.min(0.05, (ts - lastTs) / 1000);
            lastTs = ts;
            rotLonDeg = (rotLonDeg - ROT_SPEED_DEG_PER_SEC * dt + 360) % 360;
            pulseTime += dt;
            renderFrame();
            rafId = window.requestAnimationFrame(tick);
        }

        function syncLoop() {
            if (shouldAnimate()) {
                if (rafId === null) {
                    lastTs = 0;
                    rafId = window.requestAnimationFrame(tick);
                }
            } else if (rafId !== null) {
                window.cancelAnimationFrame(rafId);
                rafId = null;
                lastTs = 0;
            }
        }

        // Initial sizing and static frame (ensures reduced-motion shows a crisp 3D globe)
        resizeCanvas();

        let resizeObserver = null;
        if (typeof ResizeObserver !== "undefined") {
            resizeObserver = new ResizeObserver(resizeCanvas);
            resizeObserver.observe(canvas);
        } else {
            window.addEventListener("resize", resizeCanvas);
        }

        let intersectionObserver = null;
        if (typeof IntersectionObserver !== "undefined") {
            intersectionObserver = new IntersectionObserver((entries) => {
                isInViewport = entries.some((entry) => entry.isIntersecting);
                syncLoop();
            }, { threshold: 0.05 });
            intersectionObserver.observe(canvas);
        }

        let mutationObserver = null;
        if (visibilityContainer && typeof MutationObserver !== "undefined") {
            mutationObserver = new MutationObserver(() => {
                if (!visibilityContainer.classList.contains("hidden")) {
                    resizeCanvas();
                }
                syncLoop();
            });
            mutationObserver.observe(visibilityContainer, { attributes: true, attributeFilter: ["class"] });
        }

        document.addEventListener("visibilitychange", syncLoop);

        let onMotionChange = null;
        if (motionQuery) {
            onMotionChange = (event) => {
                reducedMotion = event.matches;
                if (reducedMotion) {
                    renderFrame();
                }
                syncLoop();
            };
            if (typeof motionQuery.addEventListener === "function") {
                motionQuery.addEventListener("change", onMotionChange);
            } else if (typeof motionQuery.addListener === "function") {
                motionQuery.addListener(onMotionChange);
            }
        }

        function destroy() {
            if (rafId !== null) {
                window.cancelAnimationFrame(rafId);
                rafId = null;
            }
            if (resizeObserver) {
                resizeObserver.disconnect();
                resizeObserver = null;
            } else {
                window.removeEventListener("resize", resizeCanvas);
            }
            if (intersectionObserver) {
                intersectionObserver.disconnect();
                intersectionObserver = null;
            }
            if (mutationObserver) {
                mutationObserver.disconnect();
                mutationObserver = null;
            }
            document.removeEventListener("visibilitychange", syncLoop);
            if (motionQuery && onMotionChange) {
                if (typeof motionQuery.removeEventListener === "function") {
                    motionQuery.removeEventListener("change", onMotionChange);
                } else if (typeof motionQuery.removeListener === "function") {
                    motionQuery.removeListener(onMotionChange);
                }
            }
            for (let i = 0; i < injectedBubbles.length; i++) {
                injectedBubbles[i].remove();
            }
            injectedBubbles.length = 0;
            instances.delete(canvas);
        }

        syncLoop();

        const controller = {
            render: renderFrame,
            pause: () => {
                if (rafId !== null) {
                    window.cancelAnimationFrame(rafId);
                    rafId = null;
                    lastTs = 0;
                }
            },
            resume: syncLoop,
            destroy
        };
        instances.set(canvas, controller);
        return controller;
    }

    window.VoxBridgeGlobe = { init };
})();
