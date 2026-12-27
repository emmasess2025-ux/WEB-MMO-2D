// =========================================================
// AARGON LOADING INTRO - GTA-style live world tour
// Drives:
//   - a cinematic camera path over real Pixi world regions
//   - the black fade between locations (~5s per area)
//   - the compact bottom-right progress indicator / ready state
//   - the fade-to-black hand-off when the player presses Play
// It never moves the player: the engine only offsets its render camera.
// =========================================================
(function () {
    'use strict';

    var CYCLE = {
        fadeInMs: 520,
        holdMs: 5000,
        fadeOutMs: 560,
        blackMs: 260
    };
    var BOUNDARY = CYCLE.holdMs + CYCLE.fadeOutMs;           // black reached
    var JUMP_AT = BOUNDARY + 80;                             // guaranteed fully black
    var TOTAL = BOUNDARY + CYCLE.blackMs;                    // next scene fade-in
    var SCENE_COUNT = 3;
    var MAIN_CITY = { x: -15744, y: -16512 };
    var FAR_BASE = { x: 960024, y: 959592 };
    var WORLD_WAIT_MAX_MS = 4200;

    var SCENE_ORDERS = {
        baseFirst: ['base-vertical', 'city-horizontal', 'city-diagonal'],
        cityFirst: ['city-horizontal', 'base-vertical', 'city-diagonal']
    };

    var screen = document.getElementById('loading-screen');
    var fadeEl = document.getElementById('loading-intro-fade');
    var blackEl = document.getElementById('loading-exit-black');
    var iconsEl = document.getElementById('loading-icons');
    var pctEl = document.getElementById('loading-progress-pct');

    function nowMs() {
        return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    }

    var reduceMotion = false;
    try {
        reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) { }

    var state = {
        active: !!screen,
        ready: false,
        exiting: false,
        cameraActive: !!screen,
        dismissed: false,
        waitingForWorld: true,
        worldWaitStart: nowMs(),
        sceneOrder: SCENE_ORDERS.baseFirst,
        sceneIndex: 0,
        sceneStart: nowMs(),
        scene: null,
        nextScene: null,
        frozenElapsed: 0,
        lastPct: -1,
        lastFade: 1,
        rafId: 0
    };

    function clamp01(v) {
        return v < 0 ? 0 : (v > 1 ? 1 : v);
    }

    function easeInOutSine(t) {
        return 0.5 - 0.5 * Math.cos(Math.PI * clamp01(t));
    }

    function easeOutCubic(t) {
        t = clamp01(t);
        return 1 - Math.pow(1 - t, 3);
    }

    function currentPlanet() {
        try {
            if (typeof player !== 'undefined' && player && player.currentPlanet) return player.currentPlanet;
        } catch (e) { }
        return 'main';
    }

    function playerAnchor() {
        try {
            if (window.__aargonInitReceived && typeof player !== 'undefined' && player &&
                Number.isFinite(Number(player.worldX)) && Number.isFinite(Number(player.worldY))) {
                return { x: Number(player.worldX), y: Number(player.worldY) };
            }
        } catch (e) { }
        return { x: MAIN_CITY.x, y: MAIN_CITY.y };
    }

    function parseBaseTurfId(turfId) {
        if (typeof turfId !== 'string') return null;
        var m = /^base_(-?\d+)_(-?\d+)$/.exec(turfId);
        if (!m) return null;
        var tx = Number(m[1]);
        var ty = Number(m[2]);
        if (!Number.isFinite(tx) || !Number.isFinite(ty)) return null;
        return { x: tx * 16 + 8, y: ty * 16 + 8 };
    }

    // Pick the turf base farthest from the player's area. The base region is
    // a different, dense part of the world: good for a vertical camera pan.
    function baseAnchor(from) {
        var out = null;
        var bestDist = -1;
        try {
            var bases = window.turfBases;
            if (bases && typeof bases === 'object') {
                for (var key in bases) {
                    if (!Object.prototype.hasOwnProperty.call(bases, key)) continue;
                    var b = bases[key];
                    if (!b) continue;
                    var bx = Number(b.worldX);
                    var by = Number(b.worldY);
                    if ((!Number.isFinite(bx) || !Number.isFinite(by)) || (bx === 0 && by === 0)) {
                        var parsed = parseBaseTurfId(b.turfId || key);
                        if (parsed) { bx = parsed.x; by = parsed.y; }
                    }
                    if (!Number.isFinite(bx) || !Number.isFinite(by)) continue;
                    if (b.planetId && b.planetId !== currentPlanet()) continue;
                    var d = Math.hypot(bx - from.x, by - from.y);
                    if (d > bestDist) { bestDist = d; out = { x: bx, y: by }; }
                }
            }
        } catch (e) { out = null; }
        if (out) return out;
        if (currentPlanet() === 'main') return { x: FAR_BASE.x, y: FAR_BASE.y };
        return null;
    }

    // True when worldMap already holds real, textured tiles around this point.
    // Used to fade the first scene in only once there is a live map to show.
    function hasRenderableTilesNear(ax, ay, radius) {
        try {
            if (typeof worldMap === 'undefined' || !worldMap || typeof worldMap.get !== 'function') return false;
            var TS = (typeof TILE_SIZE !== 'undefined') ? TILE_SIZE : 16;
            var cx = Math.floor(ax / TS);
            var cy = Math.floor(ay / TS);
            var R = radius || 12;
            var gtd = (typeof getTilesetData === 'function') ? getTilesetData : null;
            var found = 0;
            for (var dy = -R; dy <= R; dy += 3) {
                for (var dx = -R; dx <= R; dx += 3) {
                    for (var l = 0; l <= 2; l++) {
                        var td = worldMap.get((cx + dx) + ',' + (cy + dy) + ',' + l);
                        if (!td) continue;
                        if (gtd) {
                            var ts = gtd(td.tileId);
                            if (!ts || !ts.img || !ts.img.complete || !ts.img.naturalWidth) continue;
                        }
                        found++;
                        break;
                    }
                }
            }
            return found >= 4;
        } catch (e) { return false; }
    }

    // All tileset atlases must be decoded before revealing the first scene:
    // otherwise missing textures look like flat placeholder colors.
    function allTilesetsReady() {
        try {
            var cfg = (typeof TILESET_CONFIG !== 'undefined') ? TILESET_CONFIG : window.TILESET_CONFIG;
            if (!cfg || !cfg.length) return false;
            var loaded = window.loadedTilesets || {};
            for (var i = 0; i < cfg.length; i++) {
                var ts = cfg[i];
                if (!ts || !ts.id) continue;
                var img = loaded[ts.id];
                if (!img || !img.complete || !img.naturalWidth) return false;
            }
            return true;
        } catch (e) { return false; }
    }

    // A scene is anchored at a world position; offsets are expressed as
    // fractions of the visible viewport so pans feel the same on any screen.
    function buildSceneNamed(name) {
        var anchor = playerAnchor();
        if (name === 'base-vertical') {
            var base = baseAnchor(anchor);
            if (base) {
                return {
                    slot: 1, name: 'base-vertical',
                    ax: base.x, ay: base.y,
                    sx: 0.05, sy: -0.40, ex: -0.05, ey: 0.40
                };
            }
            return {
                slot: 1, name: 'city-vertical',
                ax: anchor.x, ay: anchor.y,
                sx: 0.05, sy: -0.40, ex: -0.05, ey: 0.40
            };
        }
        if (name === 'city-horizontal') {
            return {
                slot: 0, name: 'city-horizontal',
                ax: anchor.x, ay: anchor.y,
                sx: -0.44, sy: 0.10, ex: 0.44, ey: -0.07
            };
        }
        return {
            slot: 2, name: 'city-diagonal',
            ax: anchor.x + 360, ay: anchor.y - 220,
            sx: -0.34, sy: -0.26, ex: 0.34, ey: 0.26
        };
    }

    function buildScene(index) {
        var order = state.sceneOrder || SCENE_ORDERS.cityFirst;
        var s = ((index % SCENE_COUNT) + SCENE_COUNT) % SCENE_COUNT;
        return buildSceneNamed(order[s]);
    }

    function tryStartWorldTour(ts) {
        var waited = ts - state.worldWaitStart;
        var anchor = playerAnchor();
        var base = baseAnchor(anchor);
        var texturesReady = allTilesetsReady();
        // On the main world wait for a healthy slice of the tile stream so the
        // first fade-in shows real terrain instead of sparse placeholder tiles.
        var tileCount = 0;
        try {
            if (typeof worldMap !== 'undefined' && worldMap && typeof worldMap.size === 'number') tileCount = worldMap.size;
        } catch (e) { tileCount = 0; }
        var tilesEnough = (currentPlanet() !== 'main') || tileCount >= 24000;
        var baseReady = (base && texturesReady && tilesEnough) ? hasRenderableTilesNear(base.x, base.y, 12) : false;
        var cityReady = (texturesReady && tilesEnough) ? hasRenderableTilesNear(anchor.x, anchor.y, 12) : false;
        var timedOut = waited >= WORLD_WAIT_MAX_MS;
        if (!baseReady && !cityReady && !timedOut) return false;

        var order;
        if (cityReady && !baseReady) order = SCENE_ORDERS.cityFirst;
        else if (baseReady && !cityReady) order = SCENE_ORDERS.baseFirst;
        else if (timedOut && !cityReady) order = SCENE_ORDERS.baseFirst;
        else if (baseReady && cityReady) order = SCENE_ORDERS.baseFirst;
        else order = SCENE_ORDERS.cityFirst;

        state.sceneOrder = order;
        state.sceneIndex = 0;
        state.scene = buildSceneNamed(order[0]);
        state.nextScene = null;
        state.sceneStart = ts;
        state.waitingForWorld = false;
        state.lastFade = 1;
        if (fadeEl) fadeEl.style.opacity = '1';
        return true;
    }

    function fadeOpacityFor(elapsed) {
        if (elapsed < CYCLE.fadeInMs) {
            return 1 - easeOutCubic(elapsed / CYCLE.fadeInMs);
        }
        if (elapsed < CYCLE.holdMs) return 0;
        if (elapsed < BOUNDARY) {
            return easeInOutSine((elapsed - CYCLE.holdMs) / CYCLE.fadeOutMs);
        }
        return 1;
    }

    function cameraForScene(scene, elapsed, zoom) {
        if (!scene) return null;
        var z = Math.max(0.1, Number(zoom) || 2);
        var w = Math.max(1, Number(window.innerWidth) || 1280);
        var h = Math.max(1, Number(window.innerHeight) || 720);
        var viewW = w / z;
        var viewH = h / z;
        var p = clamp01(elapsed / BOUNDARY);
        if (reduceMotion) p = 0.5;
        // Constant camera speed: linear interpolation, no acceleration/deceleration.
        var e = p;
        var fx = scene.sx + (scene.ex - scene.sx) * e;
        var fy = scene.sy + (scene.ey - scene.sy) * e;
        return {
            worldX: scene.ax + fx * viewW,
            worldY: scene.ay + fy * viewH,
            zoom: z,
            scene: scene.slot,
            sceneName: scene.name,
            progress: p
        };
    }

    var authShortcutBtn = document.getElementById('loading-shortcut-auth');
    var authShortcutLabel = document.getElementById('loading-shortcut-auth-label');

    function updateAuthShortcutLabel() {
        if (!authShortcutLabel) return;
        var logged = false;
        try {
            logged = !!(window.isLoggedIn || (typeof isLoggedIn !== 'undefined' && isLoggedIn));
        } catch (e) {
            logged = !!window.isLoggedIn;
        }
        var key = logged ? 'auth.signoutTitle' : 'hud.login';
        var text = (typeof t === 'function') ? t(key) : (logged ? 'Sign Out' : 'Log In');
        if (authShortcutLabel.textContent !== text) authShortcutLabel.textContent = text;
        if (authShortcutBtn) {
            if (authShortcutBtn.title !== text) authShortcutBtn.title = text;
            authShortcutBtn.setAttribute('aria-label', text);
            authShortcutBtn.setAttribute('data-auth-state', logged ? 'in' : 'out');
        }
    }

    function tick(ts) {
        if (!state.active || state.exiting) return;
        updateAuthShortcutLabel();
        if (state.waitingForWorld) {
            if (!tryStartWorldTour(ts)) return;
        }
        var elapsed = ts - state.sceneStart;
        if (elapsed < 0) elapsed = 0;
        if (elapsed >= TOTAL) {
            var steps = Math.floor(elapsed / TOTAL);
            for (var i = 0; i < steps; i++) {
                state.sceneIndex = (state.sceneIndex + 1) % SCENE_COUNT;
                state.scene = state.nextScene || buildScene(state.sceneIndex);
                state.nextScene = null;
            }
            state.sceneStart += steps * TOTAL;
            elapsed = ts - state.sceneStart;
        }
        var opacity = fadeOpacityFor(elapsed);
        if (fadeEl && opacity !== state.lastFade) {
            state.lastFade = opacity;
            fadeEl.style.opacity = opacity.toFixed(3);
        }
    }

    function loop(ts) {
        state.rafId = 0;
        if (!state.active || state.exiting) return;
        tick(ts);
        if (state.active && !state.exiting) state.rafId = requestAnimationFrame(loop);
    }

    function setProgress(pct) {
        pct = Math.max(0, Math.min(100, Number(pct) || 0));
        var rounded = Math.round(pct);
        if (rounded !== state.lastPct) {
            state.lastPct = rounded;
            if (pctEl) pctEl.textContent = rounded + '%';
            if (iconsEl) iconsEl.setAttribute('aria-valuenow', String(rounded));
        }
    }

    function setReady(ready) {
        ready = !!ready;
        if (state.ready === ready) return;
        state.ready = ready;
        if (screen) screen.classList.toggle('loading-ready', ready);
        if (ready) setProgress(100);
    }

    function isActive() {
        return !!(state.active && !state.dismissed && screen && screen.style.display !== 'none');
    }

    function isCameraActive() {
        return !!(isActive() && state.cameraActive);
    }

    function getCamera(now, zoom) {
        if (!isCameraActive() || !state.scene) return null;
        now = (typeof now === 'number') ? now : nowMs();
        if (state.exiting) {
            return cameraForScene(state.scene, state.frozenElapsed, zoom);
        }
        if (state.waitingForWorld) {
            // Keep rendering the first area behind the black hold so its floor
            // is already built when the fade-in starts.
            return cameraForScene(state.scene, 0, zoom);
        }
        var elapsed = Math.max(0, now - state.sceneStart);
        if (elapsed >= JUMP_AT) {
            if (!state.nextScene) state.nextScene = buildScene((state.sceneIndex + 1) % SCENE_COUNT);
            var nextCam = cameraForScene(state.nextScene, 0, zoom);
            if (nextCam) nextCam.inBlack = true;
            return nextCam;
        }
        return cameraForScene(state.scene, elapsed, zoom);
    }

    // Play pressed: fade to black, snap the camera back to the player while
    // hidden, then reveal the real game view. onBlack runs at full black.
    function startExit(onBlack, onDone) {
        if (state.exiting || state.dismissed) {
            if (typeof onDone === 'function') { try { onDone(); } catch (e) { } }
            return;
        }
        var now = nowMs();
        state.frozenElapsed = state.waitingForWorld ? 0 : Math.max(0, now - state.sceneStart);
        state.exiting = true;
        if (state.rafId) {
            try { cancelAnimationFrame(state.rafId); } catch (e) { }
            state.rafId = 0;
        }
        if (screen) screen.classList.add('is-exiting');
        if (blackEl) {
            blackEl.style.transition = 'opacity 420ms ease';
            blackEl.style.opacity = '0';
            void blackEl.offsetWidth;
            blackEl.style.opacity = '1';
        }
        setTimeout(function () {
            state.cameraActive = false;
            state.dismissed = true;
            if (document.body) document.body.classList.remove('loading-active');
            if (fadeEl) fadeEl.style.opacity = '0';
            try {
                if (typeof onBlack === 'function') onBlack();
            } catch (e) {
                console.warn('[LoadingIntro] onBlack failed', e);
            }
            if (blackEl) {
                blackEl.style.transition = 'opacity 680ms ease';
                void blackEl.offsetWidth;
                blackEl.style.opacity = '0';
            }
            setTimeout(function () {
                state.active = false;
                if (screen) screen.style.display = 'none';
                if (blackEl) blackEl.style.opacity = '0';
                try {
                    if (typeof onDone === 'function') onDone();
                } catch (e) {
                    console.warn('[LoadingIntro] onDone failed', e);
                }
            }, blackEl ? 720 : 0);
        }, blackEl ? 460 : 0);
    }

    // Emergency close (engine fail-safe): drop the tour without transition.
    function abort() {
        if (state.dismissed) return;
        state.active = false;
        state.cameraActive = false;
        state.exiting = true;
        state.dismissed = true;
        if (state.rafId) {
            try { cancelAnimationFrame(state.rafId); } catch (e) { }
            state.rafId = 0;
        }
        if (document.body) document.body.classList.remove('loading-active');
        if (blackEl) blackEl.style.opacity = '0';
        if (screen) {
            screen.classList.remove('loading-ready');
            screen.classList.remove('is-exiting');
            screen.style.display = 'none';
        }
    }

    function getState() {
        var now = nowMs();
        var elapsed = state.waitingForWorld ? 0 : (state.exiting ? state.frozenElapsed : Math.max(0, now - state.sceneStart));
        var zoom = 2;
        try { if (typeof zoomLevel !== 'undefined') zoom = zoomLevel; } catch (e) { }
        return {
            active: isActive(),
            ready: state.ready,
            exiting: state.exiting,
            dismissed: state.dismissed,
            cameraActive: state.cameraActive,
            waitingForWorld: state.waitingForWorld,
            sceneIndex: state.sceneIndex,
            scene: state.scene,
            nextScene: state.nextScene,
            elapsedMs: Math.round(elapsed),
            fadeOpacity: state.lastFade,
            camera: isCameraActive() ? getCamera(now, zoom) : null
        };
    }

    // Fast-access buttons in the bottom-left mirror the main menu app tray.
    // Opened modals are lifted above the loading layer (z-index 5000) and keep
    // their normal close/back behaviour; the loading tour stays underneath.
    function setShortcutListOpen(open) {
        var wrap = document.getElementById('loading-shortcuts');
        if (!wrap) return;
        wrap.classList.toggle('open', !!open);
        var toggle = document.getElementById('loading-shortcut-toggle');
        if (toggle) toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    function bindLoadingShortcut(buttonId, targetId, modalIds, afterOpen) {
        var btn = document.getElementById(buttonId);
        if (!btn) return;
        btn.addEventListener('click', function (ev) {
            if (ev) { ev.preventDefault(); ev.stopPropagation(); }
            setShortcutListOpen(false);
            if (modalIds && modalIds.length) {
                for (var i = 0; i < modalIds.length; i++) {
                    var modal = document.getElementById(modalIds[i]);
                    // Needs !important because #options-modal pins its z-index.
                    if (modal) modal.style.setProperty('z-index', '6000', 'important');
                }
            }
            var target = document.getElementById(targetId);
            if (target) target.click();
            if (typeof afterOpen === 'function') {
                try { afterOpen(); } catch (e) { }
            }
        });
    }
    bindLoadingShortcut('loading-shortcut-auth', 'app-auth', ['auth-overlay']);
    bindLoadingShortcut('loading-shortcut-news', 'app-updates', ['updates-modal']);
    bindLoadingShortcut('loading-shortcut-feedback', 'app-feedback', ['feedback-modal', 'feedback-success-modal']);
    bindLoadingShortcut('loading-shortcut-settings', 'profile-options-btn', ['options-modal', 'delete-account-modal'], function () {
        // Entering Settings from the loading menu lands directly on its Settings tab.
        var tab = document.querySelector('#options-modal .op-tab-btn[data-target="tab-config"]');
        if (tab) tab.click();
    });
    bindLoadingShortcut('loading-shortcut-discord', 'app-discord', null);

    (function bindShortcutToggle() {
        var toggle = document.getElementById('loading-shortcut-toggle');
        if (toggle) {
            toggle.addEventListener('click', function (ev) {
                if (ev) { ev.preventDefault(); ev.stopPropagation(); }
                var wrap = document.getElementById('loading-shortcuts');
                setShortcutListOpen(!(wrap && wrap.classList.contains('open')));
            });
        }
        if (screen) {
            screen.addEventListener('click', function (ev) {
                var wrap = document.getElementById('loading-shortcuts');
                if (wrap && wrap.classList.contains('open') && !wrap.contains(ev.target)) {
                    setShortcutListOpen(false);
                }
            });
        }
        document.addEventListener('keydown', function (ev) {
            if (ev && (ev.key === 'Escape' || ev.key === 'Esc')) setShortcutListOpen(false);
        });
    })();

    if (document.body) document.body.classList.add('loading-active');
    if (screen) screen.classList.remove('loading-ready', 'is-exiting');
    updateAuthShortcutLabel();
    if (fadeEl) fadeEl.style.opacity = '1';
    if (blackEl) blackEl.style.opacity = '0';
    state.scene = buildSceneNamed('base-vertical');
    if (state.active) {
        state.rafId = requestAnimationFrame(loop);
    }

    window.AargonLoadingIntro = {
        version: 'gta-tour-2',
        cycle: {
            fadeInMs: CYCLE.fadeInMs,
            holdMs: CYCLE.holdMs,
            fadeOutMs: CYCLE.fadeOutMs,
            blackMs: CYCLE.blackMs,
            boundaryMs: BOUNDARY,
            totalMs: TOTAL
        },
        isActive: isActive,
        isCameraActive: isCameraActive,
        getCamera: getCamera,
        setProgress: setProgress,
        setReady: setReady,
        startExit: startExit,
        abort: abort,
        getState: getState
    };
})();
