// Boba companion guide is ON HOLD until it is ready: new and existing players
// skip the guide completely (no language prompt, cinematic, Boba tips, tutorial
// steps or spotlight/pointer). Set this to true to bring the guide back.
window.AARGON_GUIDE_ENABLED = false;
if (window.AARGON_GUIDE_ENABLED !== true) {
    document.documentElement.classList.add('guide-disabled');
}

// --- SEPARAMOS EL ANCHO Y EL ALTO ---
const FRAME_SIZE = 48; // Regresamos a 48 porque es el tamaño real de cada celda de tu sprite
// --- SEPARAMOS EL ANCHO Y EL ALTO ---
const FRAME_WIDTH = 48;
const FRAME_HEIGHT = 64;
let centralBase = null;

// FIX: Función global para que el motor lea todas las bases del mapa
window.getAllTurfBases = function () {
    return window.turfBases ? Object.values(window.turfBases) : [];
};
let RANKS = [];
let unreadGlobalMessages = 0;

let fpsHistory = [];
let lastResolutionCheck = 0;
let dynamicRenderScale = 1.0;
// --- MEMORIA DE NAVEGACIÓN DE MODALES ---
let lastProfileSource = 'game'; // Puede ser 'game', 'friends', 'squad'
let lastPmSource = 'inbox';     // Puede ser 'inbox', 'profile'

// Le dice al código en qué FILA empieza cada animación
const SKELETON_DATA = {
    states: {
        "idle": 0,           // Filas 0 a 3
        "walk_armed": 4,     // Filas 4 a 7
        "walk_unarmed": 8,   // Filas 8 a 11
        "sit": 12            // Filas 12 a 15
    },
    anchors: {}
};

// Función para obtener la llave de un anclaje específico
function getFrameKey(state, dir, frameX) {
    return `${state}_${dir}_${frameX}`;
}

// Configuración de clips. bodyState/bodyFrame separan el frame del cuerpo
// del frame de animación del arma.
var ANIM_CLIPS = {
    idle: {
        frames: 4, fps: 12, loop: true,
        bodyState: 'idle', bodyFrame: 'follow', bobMode: 'default',
        transitionMs: 120
    },
    idle_armed: {
        frames: 8, fps: 8, loop: true,
        bodyState: 'walk_armed', bodyFrame: 0, bobMode: 'frame',
        transitionMs: 120
    },
    walk_armed: {
        frames: 6, fps: 12, loop: true,
        bodyState: 'walk_armed', bodyFrame: 'follow', bobMode: 'default',
        transitionMs: 100
    },
    reload: {
        frames: 8, fps: 8, loop: false,
        bodyState: 'walk_armed', bodyFrame: 0, bobMode: 'none',
        timing: 'reloadTime', interpMode: 'linear',
        transitionMs: 160
    },
    shoot: {
        frames: 4, fps: 12, loop: false,
        bodyState: 'walk_armed', bodyFrame: 0, bobMode: 'none',
        timing: 'shootTime', interpMode: 'linear',
        transitionMs: 60
    },
    walk_unarmed: {
        frames: 8, fps: 12, loop: true,
        bodyState: 'walk_unarmed', bodyFrame: 'follow', bobMode: 'default',
        transitionMs: 100
    },
    sit: {
        frames: 1, fps: 1, loop: true,
        bodyState: 'sit', bodyFrame: 0, bobMode: 'default',
        transitionMs: 120
    }
};
window.AargonAnimClips = ANIM_CLIPS;

function getAnimClip(state) {
    return ANIM_CLIPS[state] || ANIM_CLIPS.idle;
}
window.getAnimClip = getAnimClip;

function getFrameCount(weaponId, state, dir) {
    var clip = getAnimClip(state);
    var def = Math.max(1, Number(clip.frames) || 1);
    var db = window.weaponsDB;

    if (weaponId && weaponId !== 'none' && db && db[weaponId] && db[weaponId].dirStats) {
        var stats = db[weaponId].dirStats[dir] || db[weaponId].dirStats[0];
        var count = stats && stats.frameCounts && stats.frameCounts[state];
        if (count) return Math.max(1, Math.min(64, Number(count) || def));
    }
    return def;
}
window.getFrameCount = getFrameCount;

// FPS de un estado por arma y dirección.
function getAnimFpsFor(weaponId, state, dir, fallback) {
    var db = window.weaponsDB;
    var clip = getAnimClip(state);
    var def = fallback !== undefined ? fallback : clip.fps;

    if (weaponId && weaponId !== 'none' && db && db[weaponId] && db[weaponId].dirStats) {
        var stats = db[weaponId].dirStats[dir] || db[weaponId].dirStats[0];
        if (stats) {
            var fps = stats.animFps && stats.animFps[state];
            if (!fps && state === 'walk_armed') fps = stats.fps;
            if (fps) return Math.max(1, Math.min(60, Number(fps) || def));
        }
    }
    return def;
}
window.getAnimFpsFor = getAnimFpsFor;

// Modo de bob (cabeza/mano) por arma/estado/dirección.
function getBobMode(weaponId, state, dir) {
    var clip = getAnimClip(state);
    var db = window.weaponsDB;
    if (weaponId && weaponId !== 'none' && db && db[weaponId] && db[weaponId].dirStats) {
        var stats = db[weaponId].dirStats[dir] || db[weaponId].dirStats[0];
        if (stats && stats.bobMode && stats.bobMode[state]) return stats.bobMode[state];
    }
    return clip.bobMode || 'default';
}
window.getBobMode = getBobMode;

function getFrameBobY(weaponId, state, dir, frame) {
    var db = window.weaponsDB;
    var stats = null;

    if (weaponId && weaponId !== 'none' && db && db[weaponId] && db[weaponId].dirStats) {
        stats = db[weaponId].dirStats[dir] || db[weaponId].dirStats[0];
    }
    if (!stats || !stats.animFrames) return 0;

    function rawBobAt(fr) {
        var data = stats.animFrames[state] && stats.animFrames[state][fr];
        return data && data.bobY !== undefined ? (Number(data.bobY) || 0) : 0;
    }

    var clip = getAnimClip(state);
    var frames = getFrameCount(weaponId, state, dir);
    var f = Number(frame) || 0;
    var f0 = Math.floor(f);
    var t = f - f0;
    var f1 = clip.loop === false ? Math.min(f0 + 1, frames - 1) : (f0 + 1) % frames;
    var a = rawBobAt(f0);
    var b = rawBobAt(f1);
    return a + (b - a) * t;
}
window.getFrameBobY = getFrameBobY;

// Interpolación entre frames (solo canales numéricos de transformación).
var LERP_FIELDS = [
    'wX', 'wY', 'wRot',
    'hX', 'hY', 'hRot',
    'aX', 'aY', 'aRot',
    'bobY',
    'hitX', 'hitY', 'hitRot', 'hitLen', 'hitWid'
];
var ANGLE_FIELDS = { wRot: true, hRot: true, aRot: true, hitRot: true };
var FIELD_CHANNEL = {
    wX: 'w', wY: 'w', wRot: 'w',
    hX: 'h', hY: 'h', hRot: 'h',
    aX: 'acc', aY: 'acc', aRot: 'acc',
    bobY: 'bob',
    hitX: 'hit', hitY: 'hit', hitRot: 'hit', hitLen: 'hit', hitWid: 'hit'
};
var DEFAULT_INTERP_CHANNELS = { h: true, w: true, bob: true, hit: true, acc: true };

function getInterpChannels(weaponId, state, dir) {
    var out = {
        h: DEFAULT_INTERP_CHANNELS.h,
        w: DEFAULT_INTERP_CHANNELS.w,
        bob: DEFAULT_INTERP_CHANNELS.bob,
        hit: DEFAULT_INTERP_CHANNELS.hit,
        acc: DEFAULT_INTERP_CHANNELS.acc
    };
    var db = window.weaponsDB;
    if (weaponId && weaponId !== 'none' && db && db[weaponId] && db[weaponId].dirStats) {
        var stats = db[weaponId].dirStats[dir] || db[weaponId].dirStats[0];
        var channels = stats && stats.interpChannels && stats.interpChannels[state];
        if (channels) {
            for (var key in out) {
                if (Object.prototype.hasOwnProperty.call(channels, key)) {
                    out[key] = !!channels[key];
                }
            }
        }
    }
    return out;
}
window.getInterpChannels = getInterpChannels;

function getTransitionMs(weaponId, state, dir) {
    var clip = getAnimClip(state);
    var db = window.weaponsDB;
    if (weaponId && weaponId !== 'none' && db && db[weaponId] && db[weaponId].dirStats) {
        var stats = db[weaponId].dirStats[dir] || db[weaponId].dirStats[0];
        var ms = stats && stats.transitionMs && stats.transitionMs[state];
        if (ms !== undefined && ms !== null) {
            return Math.max(0, Math.min(1000, Number(ms) || 0));
        }
    }
    return Math.max(0, Math.min(1000, Number(clip.transitionMs) || 120));
}
window.getTransitionMs = getTransitionMs;

function blendWeaponStats(from, to, t, channels) {
    var out = {};
    for (var key in to) {
        if (Object.prototype.hasOwnProperty.call(to, key)) out[key] = to[key];
    }
    if (!from) return out;

    t = Math.max(0, Math.min(1, Number(t) || 0));
    LERP_FIELDS.forEach(function (field) {
        if (channels && channels[FIELD_CHANNEL[field]] === false) return;
        var a = Number(from[field]);
        var b = Number(out[field]);
        if (!isFinite(a) || !isFinite(b)) return;
        out[field] = ANGLE_FIELDS[field] ? lerpAngle(a, b, t) : (a + (b - a) * t);
    });
    return out;
}
window.blendWeaponStats = blendWeaponStats;

function getInterpMode(weaponId, state, dir) {
    var clip = getAnimClip(state);
    var db = window.weaponsDB;
    if (weaponId && weaponId !== 'none' && db && db[weaponId] && db[weaponId].dirStats) {
        var stats = db[weaponId].dirStats[dir] || db[weaponId].dirStats[0];
        if (stats && stats.interpMode && stats.interpMode[state]) {
            return stats.interpMode[state];
        }
    }
    return clip.interpMode || 'step';
}
window.getInterpMode = getInterpMode;

function lerpAngle(a, b, t) {
    var delta = ((b - a + 180) % 360 + 360) % 360 - 180;
    return a + delta * t;
}

function getWeaponFrameStatsInterpolated(weaponId, state, dir, frameFloat, baseStats) {
    var mode = getInterpMode(weaponId, state, dir);
    var clip = getAnimClip(state);

    if (mode !== 'linear') {
        return getWeaponFrameStats(weaponId, state, dir, Math.floor(frameFloat), baseStats);
    }

    var frames = getFrameCount(weaponId, state, dir);
    var base = Math.floor(frameFloat);
    var t = frameFloat - base;
    var f0 = ((base % frames) + frames) % frames;
    var f1 = clip.loop === false ? Math.min(f0 + 1, frames - 1) : (f0 + 1) % frames;

    var d0 = getWeaponFrameStats(weaponId, state, dir, f0, baseStats);
    var d1 = getWeaponFrameStats(weaponId, state, dir, f1, baseStats);
    var channels = getInterpChannels(weaponId, state, dir);
    var out = {};
    for (var key in d0) {
        if (Object.prototype.hasOwnProperty.call(d0, key)) out[key] = d0[key];
    }

    LERP_FIELDS.forEach(function (field) {
        if (channels[FIELD_CHANNEL[field]] === false) return;
        var a = Number(d0[field]);
        var b = Number(d1[field]);
        if (!isFinite(a) || !isFinite(b)) return;
        out[field] = ANGLE_FIELDS[field] ? lerpAngle(a, b, t) : (a + (b - a) * t);
    });

    return out;
}
window.getWeaponFrameStatsInterpolated = getWeaponFrameStatsInterpolated;

function getAnimFrameFloat(p, state, dir, displayFrameX, maxFrames) {
    var fps = getAnimFpsFor(p && p.equippedWeapon, state, dir);
    var frameMs = 1000 / Math.max(1, fps);
    var elapsed = p && p.animTime ? (performance.now() - p.animTime) : 0;
    var frac = Math.max(0, Math.min(0.999, elapsed / frameMs));
    return ((Number(displayFrameX) || 0) + frac) % Math.max(1, maxFrames);
}
window.getAnimFrameFloat = getAnimFrameFloat;

// Compatibilidad con la primera fase de FPS de caminar.
function getWalkFpsFor(weaponId, dir) {
    return getAnimFpsFor(weaponId, 'walk_armed', dir, 12);
}
window.getWalkFpsFor = getWalkFpsFor;

// Mezcla los valores base de una dirección con los overrides por frame.
function getWeaponFrameStats(weaponId, state, dir, frame, baseStats) {
    var base = baseStats;
    var db = window.weaponsDB;

    if (!base && weaponId && db && db[weaponId] && db[weaponId].dirStats) {
        base = db[weaponId].dirStats[dir] || db[weaponId].dirStats[0] || {};
    }
    if (!base) base = {};

    var out = {};
    for (var key in base) {
        if (Object.prototype.hasOwnProperty.call(base, key)) out[key] = base[key];
    }

    var stateFrames = base.animFrames && base.animFrames[state];
    var frameData = stateFrames && stateFrames[frame];
    if (frameData) {
        for (var fkey in frameData) {
            if (Object.prototype.hasOwnProperty.call(frameData, fkey)) {
                out[fkey] = frameData[fkey];
            }
        }
    }
    return out;
}
window.getWeaponFrameStats = getWeaponFrameStats;
// 🚀 EL FIX DE RENDIMIENTO: Lluvia reciclable (Object Pool)
const MAX_RAIN = 150;
window.rainParticles = Array.from({ length: MAX_RAIN }, () => ({
    active: false, x: 0, y: 0, targetY: 0, len: 0, vx: 0, vy: 0, isSplashing: false, splashLife: 0
}));
var canvas = window.canvas || document.getElementById('gameCanvas');
var ctx = window.ctx || (canvas ? canvas.getContext('2d') : null);
window.canvas = canvas;
window.ctx = ctx;

// --- NUEVO: LIENZO INVISIBLE PARA EL FLASH DE DAÑO ---
const flashCanvas = document.createElement('canvas');
const flashCtx = flashCanvas.getContext('2d');
const safeZoneUI = document.getElementById('safezone-ui'); // <--- PEGA ESTA LÃ NEA AQUÃ 

// --- VARIABLES DE LA PANTALLA DE CARGA ---
let isCinematicLoading = true;
let cinematicTimer = 0;
let totalAssetsToLoad = 0;
let assetsLoaded = 0;


let visualProgress = 0;
let isVisualDone = false;
let mapWaitSince = 0;

function animateLoadingBar() {
    if (isVisualDone) return;
    const targetPct = (totalAssetsToLoad > 0) ? ((assetsLoaded / totalAssetsToLoad) * 100) : 0;

    visualProgress += (targetPct - visualProgress) * 0.08;
    if (visualProgress < 95 && targetPct > 0) visualProgress += 0.3;
    if (visualProgress > targetPct && targetPct < 100) visualProgress = targetPct;
    if (visualProgress >= 99.5 && targetPct === 100) visualProgress = 100;

    const mapReady = (!window.mapStreamExpected) || window.mapStreamDone;
    const introUi = window.AargonLoadingIntro;
    const pendingMap = (visualProgress >= 100 && targetPct === 100 && !mapReady);
    const shownProgress = pendingMap ? Math.min(visualProgress, 99) : visualProgress;
    if (introUi && typeof introUi.setProgress === 'function') introUi.setProgress(shownProgress);
    else {
        const iconsFallback = document.getElementById('loading-icons');
        const pctFallback = document.getElementById('loading-progress-pct');
        if (pctFallback) pctFallback.textContent = Math.round(shownProgress) + '%';
        if (iconsFallback) iconsFallback.setAttribute('aria-valuenow', String(Math.round(shownProgress)));
    }

    if (visualProgress >= 100 && targetPct === 100) {
        const txt = document.getElementById('loading-text');
        if (!mapReady) {
            if (!mapWaitSince) mapWaitSince = Date.now();
            if (txt) txt.innerText = (typeof t === 'function' ? t('loading.map') : 'Cargando mapa...');
            if (Date.now() - mapWaitSince < 20000) {
                requestAnimationFrame(animateLoadingBar);
                return;
            }
        }
        isVisualDone = true;
        if (introUi && typeof introUi.setProgress === 'function') introUi.setProgress(100);
        if (txt) txt.innerText = (typeof t === 'function' ? t('loading.ready') : '¡Mundo Listo!');

        const isGuideDoneNow = () => {
            try { return localStorage.getItem('aargon_guide_done') === '1'; } catch (e) { return false; }
        };

        const enterGame = () => {
            const screen = document.getElementById('loading-screen');
            const handOffToGame = () => {
                isCinematicLoading = false;
                floorDirty = false;
                if (typeof authOverlay !== 'undefined' && authOverlay) {
                    authOverlay.style.display = 'none';
                    authOverlay.style.opacity = '0';
                    authOverlay.style.pointerEvents = 'none';
                }
            };
            const startGuideIfNeeded = () => {
                // Guide on hold: never auto-start the Boba guide.
                if (window.AARGON_GUIDE_ENABLED !== true) return;
                // 🎬 1s después de entrar, arranca la cinemática de guía (solo si no la completó)
                if (!isGuideDoneNow()) {
                    setTimeout(() => {
                        if (isGuideDoneNow()) return; // login_success may have marked it done
                        if (window.guide && window.guide.phase && window.guide.phase !== 'idle') return;
                        if (typeof window.startGuideCinematic === 'function') window.startGuideCinematic();
                    }, 1000);
                }
            };
            const intro = window.AargonLoadingIntro;
            if (intro && typeof intro.startExit === 'function' && typeof intro.isActive === 'function' && intro.isActive()) {
                // GTA-style hand-off: fade to black, snap camera to player while hidden, reveal the live game.
                intro.startExit(handOffToGame, () => {
                    handOffToGame();
                    startGuideIfNeeded();
                });
                return;
            }
            if (screen) screen.style.opacity = '0';
            setTimeout(() => {
                if (screen) screen.style.display = 'none';
                document.body.classList.remove('loading-active');
                handOffToGame();
                startGuideIfNeeded();
            }, 800);
        };

        const playWrap = document.getElementById('play-now-wrap');
        const playBtn = document.getElementById('play-now-btn');
        const langChoice = document.getElementById('lang-choice');
        const langEn = document.getElementById('lang-en');
        const langEs = document.getElementById('lang-es');

        const startGame = (lang) => {
            if (typeof setLang === 'function') setLang(lang);
            enterGame();
        };

        if (playWrap && playBtn) {
            const loadingScreenEl = document.getElementById('loading-screen');
            if (loadingScreenEl) loadingScreenEl.classList.add('loading-ready');
            if (window.AargonLoadingIntro && typeof window.AargonLoadingIntro.setReady === 'function') {
                try { window.AargonLoadingIntro.setReady(true); } catch (e) { }
            }
            playBtn.onclick = () => {
                // Guide on hold -> always enter directly (no guide language prompt).
                // Otherwise: guide done -> direct; else ask language then start the guide.
                if (window.AARGON_GUIDE_ENABLED !== true || isGuideDoneNow() || !langChoice) { enterGame(); return; }
                playBtn.style.display = 'none';
                langChoice.style.display = 'flex';
            };
            if (langEn) langEn.onclick = () => startGame('en');
            if (langEs) langEs.onclick = () => startGame('es');
        } else if (playBtn) {
            playBtn.style.display = 'block';
            playBtn.onclick = () => enterGame();
        } else {
            setTimeout(enterGame, 800);
        }
    } else {
        requestAnimationFrame(animateLoadingBar);
    }
}
requestAnimationFrame(animateLoadingBar);

function updateLoadingBar(text) {
    const txt = document.getElementById('loading-text');
    if (txt && text) txt.innerText = text;
}

// --- 0. MULTI-TILESET & MAP EDITOR SHARED STATE (Initialized in js/ui_admin.js) ---
const floorChunks = new Map();
const overheadChunks = new Map();
const dirtyChunks = new Set();
const chunkVersions = new Map();

// Phase 2: bridge used by the optional Pixi floor renderer.
// Canvas2D remains the source of truth and the fallback.
window.AargonFloorChunks = floorChunks;
window.AargonOverheadChunks = overheadChunks;
window.AargonChunkVersions = chunkVersions;

let chunksBakedZoom = 0; // Track zoom level

// =========================================================
// 🚀 RUNG 2 — DENSE PER-CHUNK TILE INDEX
// The old bake did up to 15.360 Map.get() calls per chunk, each
// with a freshly allocated template string. Now every chunk is
// flattened ONCE into typed arrays and the bake just reads them.
// The index outlives canvas eviction, so walking back over old
// ground no longer pays the full scan again.
// =========================================================
const LAYERS_TOTAL = 16;
const CHUNK_OVERHEAD_LAYER = 8;   // layers 8..15 are drawn above the player
const CHUNK_INDEX_CAP = 400;      // chunks kept in the dense index (a few MB)

// chunkKey -> { count, px, py, layer, tileId, rot, hasOverhead }
const chunkTileIndex = new Map();
// Cheap per-chunk flag used by the render loop; building the dense index on
// every visible chunk each frame was a huge synchronous cost (hundreds of ms).
const chunkHasOverhead = new Map();
window.AargonChunkHasOverhead = chunkHasOverhead;
// chunkKey -> Set(tileKey). Maintained as tiles arrive, so a bake does not
// have to scan all 32x32x16 possible cells (16,384 Map.get per chunk).
const chunkTileKeys = new Map();
window.AargonChunkTileKeys = chunkTileKeys;

function invalidateChunkIndex(cx, cy) {
    const key = `${cx},${cy}`;
    chunkTileIndex.delete(key);
    chunkHasOverhead.delete(key);
}

// Called when the whole world is replaced (planet change / reload).
function resetChunkWorldCache() {
    chunkTileIndex.clear();
    chunkHasOverhead.clear();
    chunkTileKeys.clear();
    if (typeof chunkSchedulerReset === 'function') chunkSchedulerReset();
}

function getChunkTileIndex(cx, cy) {
    const chunkKey = `${cx},${cy}`;
    const cached = chunkTileIndex.get(chunkKey);
    if (cached) return cached;

    // Cap the index so long sessions on mobile cannot grow it forever.
    while (chunkTileIndex.size >= CHUNK_INDEX_CAP) {
        const oldest = chunkTileIndex.keys().next().value;
        if (oldest === undefined) break;
        chunkTileIndex.delete(oldest);
    }

    const startX = cx * CHUNK_SIZE;
    const startY = cy * CHUNK_SIZE;

    // Flat per-layer buckets: [px,py,tileId,rot, ...]. No per-tile objects,
    // no sort, no worldMap lookups when the tracked entries are available.
    const buckets = [];
    let count = 0;
    let hasOverhead = false;

    const tracked = chunkTileKeys.get(chunkKey);
    if (tracked && tracked.size) {
        for (const e of tracked.values()) {
            const td = e.value;
            if (!td) continue;
            const c = e.x - startX;
            const r = e.y - startY;
            if (c < 0 || c >= CHUNK_SIZE || r < 0 || r >= CHUNK_SIZE) continue;
            if (!buckets[e.l]) buckets[e.l] = [];
            buckets[e.l].push(c * TILE_SIZE, r * TILE_SIZE, td.tileId, td.rotation || 0);
            count++;
            if (e.l >= CHUNK_OVERHEAD_LAYER) hasOverhead = true;
        }
    } else {
        // Fallback for safety: scan the chunk cell by cell.
        for (let r = 0; r < CHUNK_SIZE; r++) {
            const wy = startY + r;
            const pyTile = r * TILE_SIZE;
            for (let c = 0; c < CHUNK_SIZE; c++) {
                const wx = startX + c;
                const pxTile = c * TILE_SIZE;
                for (let l = 0; l < LAYERS_TOTAL; l++) {
                    const td = worldMap.get(`${wx},${wy},${l}`);
                    if (!td) continue;
                    if (!buckets[l]) buckets[l] = [];
                    buckets[l].push(pxTile, pyTile, td.tileId, td.rotation || 0);
                    count++;
                    if (l >= CHUNK_OVERHEAD_LAYER) hasOverhead = true;
                }
            }
        }
    }

    const entry = {
        count: count,
        buckets: buckets,
        hasOverhead: hasOverhead
    };
    chunkTileIndex.set(chunkKey, entry);
    chunkHasOverhead.set(chunkKey, hasOverhead);
    return entry;
}

function markChunkDirty(tileX, tileY) {
    const cx = Math.floor(tileX / CHUNK_SIZE);
    const cy = Math.floor(tileY / CHUNK_SIZE);
    dirtyChunks.add(`${cx},${cy}`);
    // The dense index is rebuilt from worldMap on the next bake.
    invalidateChunkIndex(cx, cy);
}

// =========================================================
// 🚀 RUNG 1 — BUDGETED BAKE SCHEDULER
// Baking used to run inline: every missing visible chunk was
// baked synchronously in the same frame, which is where the
// half-second freezes came from. Now work is queued, spent by
// wall-clock milliseconds per frame, and pre-baked in a ring
// AHEAD of the camera so the player never arrives first.
// =========================================================
const CHUNK_PREFETCH_RING = 3;     // extra chunks baked ahead of the viewport
const MAX_FLOOR_CHUNKS = 80;       // 512×512 canvases ≈ 1 MB each
const MAX_OVERHEAD_CHUNKS = 48;

const chunkScheduler = {
    queue: [],
    cursor: 0,
    lastSig: '',
    lastScan: 0,
    lastEvict: 0
};

function chunkSchedulerReset() {
    chunkScheduler.queue = [];
    chunkScheduler.cursor = 0;
    chunkScheduler.lastSig = '';
    chunkScheduler.lastScan = 0;
}

// Synchronous catch-up is only allowed right after a spawn/teleport/first load.
// During normal walking we rely on the prefetch ring + per-frame budget, so a
// chunk crossing can never bake a dozen chunks in one frame (the micro-jitter).
let bakeCatchupUntil = 0;
function requestBakeCatchup(ms) {
    bakeCatchupUntil = performance.now() + (ms || 2500);
    window.AargonBakeCatchupUntil = bakeCatchupUntil;
}

function scheduleChunkBaking(minCX, maxCX, minCY, maxCY) {
    const now = performance.now();
    const sig = `${minCX},${maxCX},${minCY},${maxCY}`;
    // Rebuild the work list only when the camera crosses a chunk border,
    // or every 250 ms as a safety net. No per-frame allocation.
    if (sig === chunkScheduler.lastSig && (now - chunkScheduler.lastScan) < 250) return;
    chunkScheduler.lastSig = sig;
    chunkScheduler.lastScan = now;

    const cxMid = (minCX + maxCX) / 2;
    const cyMid = (minCY + maxCY) / 2;
    const jobs = [];
    for (let cy = minCY - CHUNK_PREFETCH_RING; cy <= maxCY + CHUNK_PREFETCH_RING; cy++) {
        for (let cx = minCX - CHUNK_PREFETCH_RING; cx <= maxCX + CHUNK_PREFETCH_RING; cx++) {
            const key = `${cx},${cy}`;
            if (floorChunks.has(key)) continue;
            jobs.push({ cx: cx, cy: cy, key: key, d: Math.abs(cx - cxMid) + Math.abs(cy - cyMid) });
        }
    }
    jobs.sort((a, b) => a.d - b.d);   // nearest first: the player's own chunk is always ready
    chunkScheduler.queue = jobs;
    chunkScheduler.cursor = 0;
}

function runBakeBudget() {
    const budgetMs = isTouchDevice ? 3.5 : 5.0;
    const t0 = performance.now();

    // 1) Edits and network tile updates get priority over prefetch.
    while (dirtyChunks.size > 0) {
        const key = dirtyChunks.values().next().value;
        dirtyChunks.delete(key);
        const comma = key.indexOf(',');
        const cx = Number(key.slice(0, comma));
        const cy = Number(key.slice(comma + 1));
        rebakeChunk(cx, cy);
        if (performance.now() - t0 > budgetMs) return;
    }

    // 2) Prefetch / catch-up ring, nearest chunks first.
    const q = chunkScheduler.queue;
    while (chunkScheduler.cursor < q.length) {
        if (performance.now() - t0 > budgetMs) return;
        const job = q[chunkScheduler.cursor++];
        if (floorChunks.has(job.key)) continue;
        rebakeChunk(job.cx, job.cy);
    }
}

// Drop far-away chunk canvases without touching the dense index, so
// returning to an area re-bakes from typed arrays instead of worldMap.
function evictDistantChunks(minCX, maxCX, minCY, maxCY, force) {
    const now = performance.now();
    if (!force && (now - chunkScheduler.lastEvict) < 500) return;
    chunkScheduler.lastEvict = now;

    const floorOverflow = floorChunks.size - MAX_FLOOR_CHUNKS;
    const overheadOverflow = overheadChunks.size - MAX_OVERHEAD_CHUNKS;
    let excess = Math.max(floorOverflow, overheadOverflow, 0);
    if (excess <= 0) return;

    const cxMid = (minCX + maxCX) / 2;
    const cyMid = (minCY + maxCY) / 2;
    const away = [];
    for (const key of floorChunks.keys()) {
        const comma = key.indexOf(',');
        const cx = Number(key.slice(0, comma));
        const cy = Number(key.slice(comma + 1));
        // Never drop a chunk that is on screen this frame.
        if (cx >= minCX && cx <= maxCX && cy >= minCY && cy <= maxCY) continue;
        away.push({ key: key, d: Math.abs(cx - cxMid) + Math.abs(cy - cyMid) });
    }
    away.sort((a, b) => b.d - a.d);   // furthest first

    // Freeing dozens of canvases in one tick is its own micro-freeze.
    // Spread the eviction across a few ticks instead.
    let freed = 0;
    for (let i = 0; i < away.length && excess > 0; i++) {
        const key = away[i].key;
        const canvas = floorChunks.get(key);
        if (canvas) canvas.width = 0;   // release the backing store now
        floorChunks.delete(key);
        const oCanvas = overheadChunks.get(key);
        if (oCanvas) oCanvas.width = 0;
        overheadChunks.delete(key);
        excess--;
        freed++;
        if (freed >= 6) break;
    }
}

function rebakeChunk(cx, cy) {
    const chunkKey = `${cx},${cy}`;
    let fCanvas = floorChunks.get(chunkKey);
    let fCtx;
    let oCanvas = overheadChunks.get(chunkKey);
    let oCtx;

    const chunkPixelSize = CHUNK_SIZE * TILE_SIZE;

    // Dense per-chunk index: computed once and reused across bakes.
    const editorPixiBake = !!(window.AargonEditorPixiActive && typeof editMode !== 'undefined' && editMode);
    const hiddenLayerSet = (editorPixiBake && typeof hiddenLayers !== 'undefined') ? hiddenLayers : null;
    const editorActiveLayer = (editorPixiBake && typeof activeLayer !== 'undefined') ? activeLayer : -1;
    const maxBakeLayer = editorPixiBake ? 15 : 14;
    const idx = getChunkTileIndex(cx, cy);
    const hasOverhead = idx.hasOverhead;

    if (!fCanvas) {
        fCanvas = document.createElement('canvas');
        fCanvas.width = chunkPixelSize;
        fCanvas.height = chunkPixelSize;
        fCtx = fCanvas.getContext('2d', { alpha: true });
        fCtx.imageSmoothingEnabled = false;
        floorChunks.set(chunkKey, fCanvas);

        if (hasOverhead) {
            oCanvas = document.createElement('canvas');
            oCanvas.width = chunkPixelSize;
            oCanvas.height = chunkPixelSize;
            oCtx = oCanvas.getContext('2d', { alpha: true });
            oCtx.imageSmoothingEnabled = false;
            overheadChunks.set(chunkKey, oCanvas);
        } else {
            overheadChunks.delete(chunkKey);
        }
    } else {
        fCtx = fCanvas.getContext('2d');
        fCtx.clearRect(0, 0, fCanvas.width, fCanvas.height);
        if (oCanvas) {
            oCtx = oCanvas.getContext('2d');
            oCtx.clearRect(0, 0, oCanvas.width, oCanvas.height);
        } else if (hasOverhead) {
            // El chunk se horneó antes sin overhead y ahora sí tiene: crear el canvas
            oCanvas = document.createElement('canvas');
            oCanvas.width = chunkPixelSize;
            oCanvas.height = chunkPixelSize;
            oCtx = oCanvas.getContext('2d', { alpha: true });
            oCtx.imageSmoothingEnabled = false;
            overheadChunks.set(chunkKey, oCanvas);
        }
    }

    // Dibujar solo los tiles que pertenecen a este chunk en escala 1:1 (PERFECT PIXEL)
    if (idx.count === 0) return;

    let lastTileId = -1;
    let lastTs = null;

    for (let l = 0; l < idx.buckets.length; l++) {
        const arr = idx.buckets[l];
        if (!arr || !arr.length) continue;
        if (l > maxBakeLayer) continue;
        if (editorPixiBake && hiddenLayerSet && hiddenLayerSet.has(l)) continue;
        const targetCtx = (l >= CHUNK_OVERHEAD_LAYER) ? oCtx : fCtx;
        if (!targetCtx) continue;
        if (editorPixiBake) {
            targetCtx.globalAlpha = (l === editorActiveLayer) ? 1 : 0.3;
        } else {
            targetCtx.globalAlpha = 1;
        }

        for (let i = 0; i < arr.length; i += 4) {
            const drawX = arr[i];
            const drawY = arr[i + 1];
            const id = arr[i + 2];
            if (id !== lastTileId) {
                lastTs = getTilesetData(id);
                lastTileId = id;
            }
            const tsData = lastTs;
            if (!tsData || !tsData.img) continue;

            const tilesPerRow = Math.floor(tsData.img.width / TILE_SIZE);
            if (tilesPerRow < 1) continue;   // still decoding

            const sx = (tsData.localId % tilesPerRow) * TILE_SIZE;
            const sy = Math.floor(tsData.localId / tilesPerRow) * TILE_SIZE;
            const tileRot = arr[i + 3];

            if (tileRot !== 0) {
                targetCtx.save();
                targetCtx.translate(drawX + TILE_SIZE / 2, drawY + TILE_SIZE / 2);
                targetCtx.rotate(tileRot * Math.PI / 180);
                targetCtx.drawImage(tsData.img, sx, sy, TILE_SIZE, TILE_SIZE,
                    -TILE_SIZE / 2, -TILE_SIZE / 2, TILE_SIZE, TILE_SIZE);
                targetCtx.restore();
            } else {
                targetCtx.drawImage(tsData.img, sx, sy, TILE_SIZE, TILE_SIZE,
                    drawX, drawY, TILE_SIZE, TILE_SIZE);
            }
        }
    }

    if (fCtx) fCtx.globalAlpha = 1;
    if (oCtx) oCtx.globalAlpha = 1;

    // Bump the version after the chunk canvas has been repainted so
    // the Pixi floor bridge knows when to re-upload its GPU texture.
    if (window.AargonChunkVersions) {
        window.AargonChunkVersions.set(chunkKey, (window.AargonChunkVersions.get(chunkKey) || 0) + 1);
    }
    if (window.AargonPerf) window.AargonPerf.count('chunkBake');
}

// 🚀 EL FIX FÍSICO: Map() y Claves Numéricas
const worldMap = new Map();

// Editor hot-reload safety net: any worldMap mutation while editMode is active
// marks its chunk dirty, even if the caller forgot to do it.
(function wrapEditorWorldMapDirty() {
    const originalSet = worldMap.set.bind(worldMap);
    const originalDelete = worldMap.delete.bind(worldMap);
    const originalClear = worldMap.clear.bind(worldMap);

    function chunkKeyOf(key) {
        const parts = String(key).split(',');
        const x = Number(parts[0]);
        const y = Number(parts[1]);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
        return `${Math.floor(x / CHUNK_SIZE)},${Math.floor(y / CHUNK_SIZE)}`;
    }

    function trackTile(key, value) {
        const parts = String(key).split(',');
        const x = Number(parts[0]);
        const y = Number(parts[1]);
        const l = Number(parts[2]) || 0;
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        const ck = `${Math.floor(x / CHUNK_SIZE)},${Math.floor(y / CHUNK_SIZE)}`;
        let entries = chunkTileKeys.get(ck);
        if (!entries) { entries = new Map(); chunkTileKeys.set(ck, entries); }
        const existing = entries.get(key);
        if (existing) existing.value = value;
        else entries.set(String(key), { x: x, y: y, l: l, value: value });
    }

    function untrackTile(key) {
        const ck = chunkKeyOf(key);
        if (!ck) return;
        const entries = chunkTileKeys.get(ck);
        if (!entries) return;
        entries.delete(String(key));
        if (!entries.size) chunkTileKeys.delete(ck);
    }

    function markKeyDirty(key) {
        window.AargonWorldMapRevision = (window.AargonWorldMapRevision || 0) + 1;
        if (typeof editMode === 'undefined' || !editMode) return;
        if (typeof markChunkDirty !== 'function') return;
        const parts = String(key).split(',');
        const x = Number(parts[0]);
        const y = Number(parts[1]);
        if (Number.isFinite(x) && Number.isFinite(y)) markChunkDirty(x, y);
    }

    worldMap.set = function (key, value) {
        const result = originalSet(key, value);
        trackTile(key, value);
        markKeyDirty(key);
        return result;
    };
    worldMap.delete = function (key) {
        const result = originalDelete(key);
        untrackTile(key);
        markKeyDirty(key);
        return result;
    };
    worldMap.clear = function () {
        if (typeof editMode !== 'undefined' && editMode) {
            for (const key of worldMap.keys()) markKeyDirty(key);
        }
        chunkTileKeys.clear();
        window.AargonTilemapReset = true;
        return originalClear();
    };
})();

function getMapKey(x, y, l) {
    return `${x},${y},${l}`;
}
let safeZones = [];   // <--- NUEVO: MEMORIA DE ZONAS SEGURAS
// 1. PRIMERO declaramos la variable para saber si es celular
const isTouchDevice = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
// 🚀 EL FIX DE RENDIMIENTO MÁXIMO: OFFSCREEN CANVAS (CACHE DEL SUELO)
const floorCanvas = document.createElement('canvas');
const floorCtx = floorCanvas.getContext('2d');
const overheadCanvas = document.createElement('canvas'); // 🌟 NUEVO
const overheadCtx = overheadCanvas.getContext('2d');     // 🌟 NUEVO
let floorDirty = true; // Nos dice si necesitamos tomar una nueva "foto"
let floorBufferBox = { minX: 0, maxX: 0, minY: 0, maxY: 0 };
// 🚀 FIX JITTER MÓVIL: currentBufferMargin dinámico calculado según la VRAM
let currentBufferMargin = isTouchDevice ? 6 : 12;

// 📱 PRE-BAKED ZOOM: the floor canvas is drawn at zoomLevel resolution so the main
// ctx.drawImage is always 1:1 (no scaling) — this is the Safari/iOS killer fix.
let floorBakedZoom = 0; // Track what zoom the buffer was baked at

function updateFloorBuffer() {
    const screenWidthWorld = cachedScreenWidth / zoomLevel;
    const screenHeightWorld = cachedScreenHeight / zoomLevel;
    const centerCol = Math.floor(player.worldX / TILE_SIZE);
    const centerRow = Math.floor(player.worldY / TILE_SIZE);
    const halfCols = Math.ceil(screenWidthWorld / TILE_SIZE / 2);
    const halfRows = Math.ceil(screenHeightWorld / TILE_SIZE / 2);

    floorBufferBox.minX = centerCol - halfCols - currentBufferMargin;
    floorBufferBox.maxX = centerCol + halfCols + currentBufferMargin;
    floorBufferBox.minY = centerRow - halfRows - currentBufferMargin;
    floorBufferBox.maxY = centerRow + halfRows + currentBufferMargin;

    // 📱 PRE-BAKE AT ZOOM: canvas is sized in screen pixels, not world pixels.
    // This makes the final drawImage a 1:1 blit (zero scaling cost on Safari).
    const bakeZoom = zoomLevel;
    const tilesW = (floorBufferBox.maxX - floorBufferBox.minX);
    const tilesH = (floorBufferBox.maxY - floorBufferBox.minY);
    const newW = Math.ceil(tilesW * TILE_SIZE * bakeZoom);
    const newH = Math.ceil(tilesH * TILE_SIZE * bakeZoom);

    if (floorCanvas.width !== newW || floorCanvas.height !== newH) {
        floorCanvas.width = newW; floorCanvas.height = newH;
        overheadCanvas.width = newW; overheadCanvas.height = newH;
    }

    floorBakedZoom = bakeZoom;

    floorCtx.clearRect(0, 0, newW, newH);
    overheadCtx.clearRect(0, 0, newW, newH);
    floorCtx.imageSmoothingEnabled = false;
    overheadCtx.imageSmoothingEnabled = false;

    const tileDrawSize = TILE_SIZE * bakeZoom;

    for (let l = 0; l <= 14; l++) {
        const targetCtx = (l <= 7) ? floorCtx : overheadCtx;

        for (let r = floorBufferBox.minY; r <= floorBufferBox.maxY; r++) {
            for (let c = floorBufferBox.minX; c <= floorBufferBox.maxX; c++) {
                const tileData = worldMap.get(getMapKey(c, r, l));
                if (!tileData) continue;

                const tsData = getTilesetData(tileData.tileId);
                if (!tsData || !tsData.img) continue;

                const tilesPerRow = Math.floor(tsData.img.width / TILE_SIZE);
                const sx = (tsData.localId % tilesPerRow) * TILE_SIZE;
                const sy = Math.floor(tsData.localId / tilesPerRow) * TILE_SIZE;
                // 🧱 THE WOBBLE FIX: Calculate pixels anchored to the Absolute World, not the Buffer.
                // This guarantees tile widths NEVER oscillate when the buffer moves.
                const exactX = c * tileDrawSize;
                const exactY = r * tileDrawSize;
                const bufferStartX = Math.floor(floorBufferBox.minX * tileDrawSize);
                const bufferStartY = Math.floor(floorBufferBox.minY * tileDrawSize);

                const drawX = Math.floor(exactX) - bufferStartX;
                const drawY = Math.floor(exactY) - bufferStartY;

                // Width is exactly the difference to the next world-anchored tile
                const drawW = Math.floor((c + 1) * tileDrawSize) - Math.floor(exactX);
                const drawH = Math.floor((r + 1) * tileDrawSize) - Math.floor(exactY);

                const tileRot = tileData.rotation || 0;

                if (tileRot !== 0) {
                    targetCtx.save();
                    targetCtx.translate(drawX + drawW / 2, drawY + drawH / 2);
                    targetCtx.rotate(tileRot * Math.PI / 180);
                    targetCtx.drawImage(tsData.img, sx, sy, TILE_SIZE, TILE_SIZE,
                        -drawW / 2, -drawH / 2, drawW, drawH);
                    targetCtx.restore();
                } else {
                    targetCtx.drawImage(tsData.img, sx, sy, TILE_SIZE, TILE_SIZE,
                        drawX, drawY, drawW, drawH);
                }
            }
        }
    }
    floorDirty = false;
}

// Disable the right-click / long-press context menu everywhere
window.addEventListener('contextmenu', function (e) {
    e.preventDefault();
}, false);

// --- ZOOM LOGIC ---
// Integer zoom only. Fractional zoom (e.g. 2.67) makes each 16px tile take
// 42.85 screen pixels, so tiles alternate 42/43px and the whole map visibly
// micro-jitters while walking. 1x/2x/3x keeps every texel pixel-perfect.
let zoomLevel = 2;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.1;
let initialPinchDistance = null;
let initialPinchZoom = null;

canvas.addEventListener('touchstart', (e) => {
    // Kills the iOS double-tap magnifier bubble instantly
    e.preventDefault();

    // Detect two fingers for pinching
    if (e.touches.length === 2) {
        initialPinchDistance = Math.hypot(
            e.touches[0].clientX - e.touches[1].clientX,
            e.touches[0].clientY - e.touches[1].clientY
        );
        initialPinchZoom = zoomLevel;
    }
}, { passive: false });

canvas.addEventListener('touchmove', (e) => {
    if (e.touches.length === 2 && initialPinchDistance) {
        e.preventDefault(); // Stop the whole browser page from zooming

        const currentDistance = Math.hypot(
            e.touches[0].clientX - e.touches[1].clientX,
            e.touches[0].clientY - e.touches[1].clientY
        );

        // Continuous pinch zoom (no steps).
        const ratio = initialPinchDistance > 0 ? (currentDistance / initialPinchDistance) : 1;
        if (initialPinchZoom != null && Number.isFinite(ratio)) {
            zoomLevel = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, initialPinchZoom * ratio));
        }
    }
}, { passive: false });

canvas.addEventListener('touchend', (e) => {
    if (e.touches.length < 2) {
        initialPinchDistance = null;
        initialPinchZoom = null;
    }
});

// PC: mouse wheel zoom while the skeleton editor is open.
// Listen on window so it also works over the visible Pixi canvas.
window.addEventListener('wheel', (e) => {
    const skel = document.getElementById('skeleton-editor');
    if (!skel || skel.style.display === 'none') return;
    const target = e.target;
    const isGameCanvas = target && (target.id === 'pixi-world-canvas' || target.id === 'gameCanvas');
    if (!isGameCanvas) return;
    e.preventDefault();
    const step = ZOOM_STEP;
    if (e.deltaY < 0) {
        zoomLevel = Math.min(MAX_ZOOM, zoomLevel + step);
    } else {
        zoomLevel = Math.max(MIN_ZOOM, zoomLevel - step);
    }
}, { passive: false });

window.getAargonZoom = function () { return zoomLevel; };

// (PC Inputs handled in js/input_pc.js)
// 🖼️ Normaliza rutas de assets. GitHub Pages es case-sensitive: fuerza la
// carpeta 'companions' a minúsculas y añade cache-buster para evitar 404 cacheados.
window.fixAssetUrl = function (url) {
    if (!url) return url;
    // Solo fuerza la carpeta 'companions' a minúsculas (GitHub Pages es case-sensitive)
    return String(url).replace(/companions\//gi, 'companions/');
};
// 🚶 Velocidad base GLOBAL de todos los jugadores (ajusta solo este número)
const PLAYER_BASE_SPEED = 3;
const player = {
    worldX: -981,
    worldY: -1030,
    speed: PLAYER_BASE_SPEED,
    vx: 0,
    vy: 0,
    message: "",
    messageTimer: 0,
    isTyping: false,

    frameX: 0,
    frameY: 0,
    tickCount: 0,
    ticksPerFrame: 5,
    isMoving: false,
    isTeleporting: false,
    currentImage: null,

    hotbar: ["none", "none", "none"],
    activeSlot: 0,
    equippedWeapon: "none",

    quickSwaps: [],

    // --- THE FIX: Give guests an inventory so the bag doesn't crash! ---
    inventory: ["ar_pistol", "stealth_knife"],

    // --- NUEVOS STATS DE COMBATE ---
    hp: 100,
    maxHp: 100,
    coins: 0, // <--- NUEVO
    ammo: 0,
    weaponAmmo: {}, // 💾 ¡NUEVO! Memoria de los cargadores
    isReloading: false,
    lastShotX: 0,
    lastShotY: 0,
    lastHitTime: 0, // <--- ¡NUEVO!
    isDead: false // <--- ¡NUEVO ESTADO!

};

// --- NEW: PROJECTILE DATA & WEAPONS DB ---
let WEAPONS = {}; // ¡El servidor llenará esto mágicamente al conectar!
// 🚀 EL FIX DE RENDIMIENTO: Pool de 100 Balas pre-fabricadas
const MAX_PROJECTILES = 100;
const projectiles = Array.from({ length: MAX_PROJECTILES }, () => ({
    active: false, // ¡La bandera mágica!
    x: 0, y: 0, vx: 0, vy: 0, life: 0, owner: null, weapon: null, color: "#f1c40f"
}));
// 🚀 EL FIX DE RENDIMIENTO (OBJECT POOLS): Textos y Chispas reciclables
const MAX_FX = 30;
const damageTexts = Array.from({ length: MAX_FX }, () => ({
    active: false, x: 0, y: 0, text: "", color: "", life: 0, maxLife: 0
}));
const hitSparks = Array.from({ length: MAX_FX }, () => ({
    active: false, x: 0, y: 0, life: 0, maxLife: 0, color: ""
}));

// 💥 NUEVA FUNCIÓN PARA RECICLAR CHISPAS
function spawnSpark(x, y, life, color) {
    for (let i = 0; i < MAX_FX; i++) {
        if (!hitSparks[i].active) {
            hitSparks[i].active = true;
            hitSparks[i].x = x; hitSparks[i].y = y;
            hitSparks[i].life = life; hitSparks[i].maxLife = life;
            hitSparks[i].color = color;
            return;
        }
    }
}
let isShooting = false;
let shootAngle = 0;
let lastShotTime = 0;
// (Borramos el FIRE_RATE fijo, ahora viene de la tabla WEAPONS)
const metalsSpritesheet = new Image();
metalsSpritesheet.src = "items/jobs/metals/metals.png"; // Tu PNG de 128x32

let digHoles = []; // Memoria temporal para los hoyos en el piso
let CLIENT_METALS_CATALOG = [];

let groundItems = {};
const baseSpriteCache = {}; // <--- 🌟 CACHÉ DE LA BASE MÁGICA 🌟
const trashSpritesheet = new Image();
trashSpritesheet.src = "items/jobs/junkyard/trash.png"; // Tu PNG custom de 128x32
// Este arreglo asume que la animación tiene 8 frames.

const bodyImg = new Image();
bodyImg.src = 'items/players/body/B_D.png'; // Tu archivo de cuerpo

const headImg = new Image();
headImg.src = 'items/players/head/H_D.png'; // Tu archivo de cabezas

// --- DICCIONARIO DINÁMICO DE ARMAS ---
const loadedWeaponSprites = {};

// Add equipped weapon to local player state
player.equippedWeapon = "none";

// --- MULTIPLAYER LOGIC ---
let otherPlayers = {};
let myId = null;
// --- BASE DE DATOS DE ARMAS EN EL CLIENTE ---
let weaponsDB = {};

// 🌟 SISTEMA DE LOGROS Y TAREAS 🌟

// (Auth UI Elements handled in js/net_client.js)
// ==========================================
// 🚀 CACHÉ DE ELEMENTOS PARA RENDIMIENTO 🚀
// ==========================================
const uiLoadingScreen = document.getElementById('loading-screen');
const uiFadeOverlay = document.getElementById('fade-overlay');
const uiShopPreviewCanvas = document.getElementById('shop-player-preview');
const uiSkelEditor = document.getElementById('skeleton-editor');

// (Opcional, si usas mucho el editor de animaciones)
const editSkelState = document.getElementById('edit-skel-state');
const editSkelDir = document.getElementById('edit-skel-dir');
const editSkelFrame = document.getElementById('edit-skel-frame');
// UI Elements
const menuToggle = document.getElementById('menu-toggle');
const appTray = document.getElementById('app-tray');
const appAuth = document.getElementById('app-auth'); // The Login App Icon
const closeAuthBtn = document.getElementById('close-auth-btn'); // The X on the card
let isLoggedIn = false; // Tracks if we should log in or log out
window.isLoggedIn = false;
const authLoginView = document.getElementById('auth-login-view');
const authSignoutView = document.getElementById('auth-signout-view');
const confirmSignoutBtn = document.getElementById('confirm-signout-btn');
const cancelSignoutBtn = document.getElementById('cancel-signout-btn');

if (appAuth) {
    appAuth.addEventListener('click', () => {
        if (typeof hideTrayForModal === 'function') hideTrayForModal();
        const overlay = document.getElementById('auth-overlay');
        if (overlay) {
            overlay.style.display = 'flex';
            overlay.style.opacity = '1';
            overlay.style.pointerEvents = 'auto';
        }

        if (!isLoggedIn) {
            if (authLoginView) authLoginView.style.display = 'block';
            if (authSignoutView) authSignoutView.style.display = 'none';
        } else {
            if (authLoginView) authLoginView.style.display = 'none';
            if (authSignoutView) authSignoutView.style.display = 'block';
        }
    });
}


// (Feedback & Tutorial handled in js/ui_island.js)
// === NUEVO: ARGEMS PREMIUM STORE LOGIC ===
// 🧩 Detección de app nativa (Capacitor): las compras con Stripe solo se permiten en la WEB.
// En Android/iOS, vender bienes digitales con Stripe viola la política de Google Play/Apple.
window.IS_NATIVE_APP = !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
if (!window.IS_NATIVE_APP && window.Capacitor && typeof window.Capacitor.getPlatform === 'function') {
    const _plat = window.Capacitor.getPlatform();
    window.IS_NATIVE_APP = (_plat === 'android' || _plat === 'ios');
}
// Fallback: User-Agent de WebView nativo ("; wv)" en Android, "Capacitor" en ambos)
if (!window.IS_NATIVE_APP && (/Capacitor/i.test(navigator.userAgent) || /; wv\)/.test(navigator.userAgent))) {
    window.IS_NATIVE_APP = true;
}

const appArgemsBtn = document.getElementById('app-argems');
const argemsModal = document.getElementById('argems-modal');
const closeArgemsModalBtn = document.getElementById('close-argems-modal');
const argemsBalanceDisplay = document.getElementById('argems-balance-display');
const argemsStoreGrid = document.getElementById('argems-store-grid');

if (appArgemsBtn) {
    if (window.IS_NATIVE_APP) {
        // App nativa: ocultamos la tienda de Argems (Stripe). Usar Play Billing en el futuro.
        appArgemsBtn.style.display = 'none';
        console.log('[POLICY] Tienda de Argems oculta en app nativa. Compras disponibles solo en la web.');
    } else {
        appArgemsBtn.addEventListener('click', () => {
            hideTrayForModal();
            const _argemsMsg = document.getElementById('argems-msg');
            if (!player || !player.accountId) {
                argemsModal.style.display = 'flex';
                if (_argemsMsg) {
                    _argemsMsg.textContent = (typeof t === 'function')
                        ? t('argems.loginRequired')
                        : 'You must be logged in to buy Argems.';
                }
                return;
            }
            if (_argemsMsg) _argemsMsg.textContent = '';
            argemsModal.style.display = 'flex';

            // Update header balance
            argemsBalanceDisplay.innerHTML = `${player.gems || 0} <img src="items/icons/argem.png" alt="Argem" style="height: 1.2em; vertical-align: text-bottom; filter: drop-shadow(0 0 5px rgba(241,196,15,0.5)); image-rendering: pixelated; image-rendering: crisp-edges;">`;
            argemsStoreGrid.innerHTML = '<div class="argem-loading">' + ((typeof t === 'function') ? t('argems.loading') : 'Loading packages...') + '</div>';

            // Fetch packages from server
            if (typeof ws !== 'undefined' && ws && ws.readyState === WebSocket.OPEN) {
                ws.send(MessagePack.encode({ type: 'get_argem_packages' }));
            }
        });
    }
}
if (closeArgemsModalBtn) {
    closeArgemsModalBtn.addEventListener('click', () => {
        argemsModal.style.display = 'none';
        restoreTrayAfterModal();
    });
}
// ==========================================

// --- Sign Out Confirmation Buttons ---
confirmSignoutBtn.addEventListener('click', () => {
    // FIX: Destroy the correct token name!
    localStorage.removeItem('gameToken');

    // Refresh the page to drop back in as a Guest
    window.location.reload();
});

cancelSignoutBtn.addEventListener('click', () => {
    // They changed their mind. Just close the glass card!
    authOverlay.style.display = 'none';
    authOverlay.style.opacity = '0';
    authOverlay.style.pointerEvents = 'none';
    restoreTrayAfterModal();
});

// 3. Close Auth screen if they click the 'X'
closeAuthBtn.addEventListener('click', () => {
    authOverlay.style.display = 'none';
    authOverlay.style.opacity = '0';
    authOverlay.style.pointerEvents = 'none';
    // 👇 NUEVO: Aterrizar el dron si entras como invitado 👇
    isCinematicLoading = false;
    restoreTrayAfterModal();
});

// (Optional but nice) Close the app tray if they click the canvas
canvas.addEventListener('touchstart', (e) => {
    if (appTray.classList.contains('open') && e.touches.length === 1) {
        appTray.classList.remove('open');
    }
}, { passive: false });


// Connect to the live cloud server
//const ws = new WebSocket('wss://my-chat-server-ihxw.onrender.com');

// Connect locally for testing the database
//const ws = new WebSocket('ws://localhost:8080');

// (Network Client & Packet Router handled in js/net_client.js)

let lastNetworkString = "";

function spawnDamageText(x, y, amount, isHeal = false, customColor = null) {
    let textToShow;

    // Si es un número puro (ej. daño o curación), hacemos la matemática normal
    if (typeof amount === 'number') {
        textToShow = isHeal ? "+" + Math.abs(amount) : Math.abs(amount).toString();
    } else {
        // Si ya es un texto con letras (ej. "+1 Kill"), lo dejamos exactamente como viene
        textToShow = amount;
    }

    // Elegimos el color: custom > Verde si es "isHeal" > Amarillo para daño
    let textColor = customColor || (isHeal ? '#2ecc71' : '#f1c40f');

    // 🛑 EL FIX: En lugar de .push(), reciclamos un texto inactivo
    for (let i = 0; i < MAX_FX; i++) {
        if (!damageTexts[i].active) {
            damageTexts[i].active = true;
            damageTexts[i].x = x + (Math.random() * 20 - 10);
            damageTexts[i].y = y - 20;
            damageTexts[i].text = textToShow;
            damageTexts[i].color = textColor;
            damageTexts[i].life = 50;
            damageTexts[i].maxLife = 50;
            return; // Listo, salimos
        }
    }
}

// 🛡️ ESCUDO ANTI-XSS: Convierte código malicioso en texto inofensivo
function escapeHTML(str) {
    if (!str) return "";
    return str.toString().replace(/[&<>'"]/g,
        tag => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            "'": '&#39;',
            '"': '&quot;'
        }[tag])
    );
}

// --- BULLET SPAWNER DINÁMICO (OBJECT POOLING) ---
// lagMs: milisegundos de red transcurridos → avanzamos la bala ese tiempo
// para compensar el delay y que visualmente aparezca donde debería estar.
function spawnProjectile(startX, startY, angle, ownerId, weaponId, lagMs = 0) {
    const stats = WEAPONS[weaponId];
    if (!stats) return;

    // Busca la primera bala que esté "apagada" en el cargador
    for (let i = 0; i < MAX_PROJECTILES; i++) {
        if (!projectiles[i].active) {
            const vx = Math.cos(angle) * stats.speed;
            const vy = Math.sin(angle) * stats.speed;

            // Pasos de extrapolación: avanzamos la bala N ms de tiempo de red
            // usando el mismo dtScale=1 base para consistencia
            const lagSteps = Math.max(0, Math.min(lagMs / 16.67, 18)); // nunca negativo (relojes desfasados)

            projectiles[i].active = true;
            projectiles[i].x = startX + vx * lagSteps;
            projectiles[i].y = startY + vy * lagSteps;
            projectiles[i].vx = vx;
            projectiles[i].vy = vy;
            projectiles[i].life = stats.range - lagSteps; // también consume vida
            projectiles[i].owner = ownerId;
            projectiles[i].weapon = weaponId;
            projectiles[i].color = stats.color || "#f1c40f";
            return; // Terminó de disparar
        }
    }
    // Si pasas de 100 balas al mismo tiempo, el arma simplemente se encasquilla.
}

// Mobile Joystick logic moved to ui_joystick.js
// --- NEW: Helper to pick a consistent color based on a player's name ---
function getColorForString(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        hash = str.charCodeAt(i) + ((hash << 5) - hash);
    }
    const hue = Math.abs(hash) % 360;
    return `hsl(${hue}, 80%, 65%)`; // Returns a nice, bright, readable color!
}

// 🚀 EL FIX DE RENDIMIENTO: Caché de Nombres
const nametagCache = {};

function getCachedNametagText(name, squadText, textColor, nameOpacity) {
    const key = `${name}_${squadText}_${textColor}_${nameOpacity}_${zoomLevel}`;

    if (nametagCache[key]) return nametagCache[key];

    const tCanvas = document.createElement('canvas');
    const tCtx = tCanvas.getContext('2d');
    const fontSize = 7 * zoomLevel;
    tCtx.font = `bold ${fontSize}px Arial`;

    // Medir
    const nameW = tCtx.measureText(name).width;
    const squadW = squadText ? tCtx.measureText(squadText).width : 0;
    const totalW = nameW + squadW + (10 * zoomLevel); // 10px padding extra
    const totalH = fontSize + (10 * zoomLevel);

    tCanvas.width = totalW;
    tCanvas.height = totalH;

    // Volver a aplicar la fuente porque cambiar el width resetea el ctx
    tCtx.font = `bold ${fontSize}px Arial`;
    tCtx.textBaseline = "middle";
    tCtx.lineJoin = "round";
    tCtx.lineWidth = 2.5 * zoomLevel;

    let currentX = 5 * zoomLevel; // Padding izquierdo
    const textY = totalH / 2;

    // Dibujar Nombre
    tCtx.globalAlpha = Math.max(0.1, nameOpacity - 0.4);
    tCtx.strokeStyle = "black";
    tCtx.strokeText(name, currentX, textY);

    tCtx.globalAlpha = nameOpacity;
    tCtx.fillStyle = textColor;
    tCtx.fillText(name, currentX, textY);
    currentX += nameW;

    // Dibujar Squad
    if (squadText) {
        tCtx.globalAlpha = Math.max(0.1, nameOpacity - 0.4);
        tCtx.strokeStyle = "black";
        tCtx.strokeText(squadText, currentX, textY);

        tCtx.globalAlpha = Math.max(0.1, nameOpacity - 0.15);
        tCtx.fillStyle = "white";
        tCtx.fillText(squadText, currentX, textY);
        currentX += squadW;
    }

    // Guardar info útil en el objeto canvas
    tCanvas.actualWidth = currentX;
    nametagCache[key] = tCanvas;
    return tCanvas;
}

// --- SQUAD LOGOS CACHE ---
const squadLogosCache = {}; // Guarda imágenes para no laguear

function drawNametag(playerObj, x, y, scaledWidth, scaledHeight, textColor) {
    if (!playerObj.username || !gameSettings.showNametags) return;

    const name = playerObj.username;
    const hasSquad = !!playerObj.squadName;
    const squadText = hasSquad ? ` [${playerObj.squadName}]` : "";

    // 1. Obtener la imagen ya fabricada
    const nameCanvas = getCachedNametagText(name, squadText, textColor, gameSettings.nameOpacity);

    // 2. Calcular logo
    const logoSize = 10 * zoomLevel;
    const logoGap = 4 * zoomLevel;
    const hasLogo = hasSquad && !!playerObj.squadLogo;
    const logoTotalWidth = hasLogo ? (logoGap + logoSize) : 0;

    const totalCombinedWidth = nameCanvas.actualWidth + logoTotalWidth;
    const centerX = x + (scaledWidth / 2);
    let currentX = centerX - (totalCombinedWidth / 2);

    // La Y original menos la mitad de la altura de nuestro canvas cacheado para alinearlo perfecto
    const tagY = y + scaledHeight + (-12 * zoomLevel) - (nameCanvas.height / 2);

    // 3. Pintar el nombre de 1 solo golpe
    ctx.drawImage(nameCanvas, currentX, tagY);
    currentX += nameCanvas.actualWidth;

    // 4. Dibujar Logo del Squad
    if (hasLogo) {
        currentX += logoGap;
        if (!squadLogosCache[playerObj.squadLogo]) {
            const img = new Image();
            img.src = playerObj.squadLogo;
            squadLogosCache[playerObj.squadLogo] = img;
        }
        const img = squadLogosCache[playerObj.squadLogo];
        if (img.complete && img.naturalWidth > 0) {
            ctx.globalAlpha = Math.max(0.1, gameSettings.nameOpacity - 0.1);
            // Alineamos el logo con el texto matemáticamente
            ctx.drawImage(img, currentX, tagY + (nameCanvas.height / 2) - (logoSize * 0.85), logoSize, logoSize);
            ctx.globalAlpha = 1.0;
        }
    }
}
// Admin Tools logic moved to ui_admin.js
// --- UPGRADED: MAP UI & PHYSICS ---
const mapToggle = document.getElementById('map-toggle');
const mapModal = document.getElementById('map-modal');
const closeMap = document.getElementById('close-map');
const minimapCanvas = document.getElementById('minimap-canvas');
const mapPlayerCount = document.getElementById('map-player-count');
// In Pixi mode the minimap canvas is owned by AargonPixiMinimap, so we must
// not create a 2D context (that would block WebGL on the same canvas).
let mCtx = (window.AargonRenderer && window.AargonRenderer.isPixi)
    ? null
    : (minimapCanvas ? minimapCanvas.getContext('2d') : null);

let isMapOpen = false;

// Map Camera Variables
let minimapZoom = 4; // Acts as our MINI_TILE size
let mapOffsetX = 0;
let mapOffsetY = 0;
let isDraggingMap = false;
let lastMapTouchX = 0;
let lastMapTouchY = 0;

mapToggle.addEventListener('click', () => {
    isMapOpen = true;
    mapModal.style.display = 'flex';
    // Responsive: grande en PC, compacto en movil
    try {
        const isTouch = (typeof window !== 'undefined' && window && (window.isTouchDevice || (('ontouchstart' in window) || (navigator.maxTouchPoints > 0))));
        const w = isTouch ? Math.min(Math.floor(window.innerWidth * 0.92), 380) : Math.min(Math.floor(window.innerWidth * 0.9), 1000);
        const h = isTouch ? Math.min(Math.floor(window.innerHeight * 0.5), 320) : Math.min(Math.floor(window.innerHeight * 0.7), 640);
        if (minimapCanvas && w > 200 && h > 200) {
            if (window.AargonPixiMinimap && window.AargonPixiMinimap.ready) {
                window.AargonPixiMinimap.resize(w, h);
            } else {
                minimapCanvas.width = w;
                minimapCanvas.height = h;
            }
        }
    } catch (e) { }
    // Auto-center the map when opening
    mapOffsetX = 0; mapOffsetY = 0;
});

closeMap.addEventListener('click', () => {
    isMapOpen = false;
    mapModal.style.display = 'none';
});

// Zoom Controls
document.getElementById('map-zoom-in').onclick = () => { if (minimapZoom < 12) minimapZoom += 2; };
document.getElementById('map-zoom-out').onclick = () => { if (minimapZoom > 2) minimapZoom -= 1; };
document.getElementById('map-recenter').onclick = () => { mapOffsetX = 0; mapOffsetY = 0; };

// Swiping/Panning the Map
minimapCanvas.addEventListener('touchstart', (e) => {
    if (e.touches.length === 1) {
        isDraggingMap = true;
        lastMapTouchX = e.touches[0].clientX;
        lastMapTouchY = e.touches[0].clientY;
    }
}, { passive: false });

minimapCanvas.addEventListener('touchmove', (e) => {
    if (isDraggingMap && e.touches.length === 1) {
        e.preventDefault(); // Stop screen scrolling
        const dx = e.touches[0].clientX - lastMapTouchX;
        const dy = e.touches[0].clientY - lastMapTouchY;

        // Move the camera offset (scaled to feel 1:1 with your finger)
        mapOffsetX -= dx * (TILE_SIZE / minimapZoom);
        mapOffsetY -= dy * (TILE_SIZE / minimapZoom);

        lastMapTouchX = e.touches[0].clientX;
        lastMapTouchY = e.touches[0].clientY;
    }
}, { passive: false });

minimapCanvas.addEventListener('touchend', () => isDraggingMap = false);

// (Notifications handled in js/ui_island.js)
// (Map & Level Editor UI handled in js/ui_map_editor.js)

// --- UPGRADED MINIMAP DRAW ENGINE (OFFSCREEN CANVAS + DIRTY FLAG) ---

// 1. Variables de Memoria RAM para el Minimapa
const minimapBgCanvas = document.createElement('canvas');
const minimapBgCtx = minimapBgCanvas.getContext('2d');
let minimapDirty = true;
let mmLastCameraX = -999999;
let mmLastCameraY = -999999;
let mmLastZoom = -1;

function drawMinimap() {
    if (window.AargonPixiMinimap && window.AargonPixiMinimap.ready && window.AargonPixiMinimap.render) {
        window.AargonPixiMinimap.render();
        return;
    }

    if (!mCtx && minimapCanvas) mCtx = minimapCanvas.getContext('2d');
    if (!mCtx) return;

    // El número de jugadores ahora se actualiza automáticamente vía red (type: 'player_count')

    const cameraX = player.worldX + mapOffsetX;
    const cameraY = player.worldY + mapOffsetY;
    const scale = minimapZoom / TILE_SIZE;

    // 2. ¿NECESITAMOS TOMAR UNA NUEVA FOTO? (Dirty Flag)
    // Si construyeron algo, cambiaste el zoom, o te moviste más de 16 píxeles (1 bloque)
    if (minimapDirty || mmLastZoom !== minimapZoom || Math.abs(cameraX - mmLastCameraX) > TILE_SIZE || Math.abs(cameraY - mmLastCameraY) > TILE_SIZE) {

        // Limpiamos el lienzo invisible
        minimapBgCanvas.width = minimapCanvas.width;
        minimapBgCanvas.height = minimapCanvas.height;
        minimapBgCtx.clearRect(0, 0, minimapBgCanvas.width, minimapBgCanvas.height);
        minimapBgCtx.imageSmoothingEnabled = false;

        const mapRadiusX = (minimapBgCanvas.width / 2) / scale;
        const mapRadiusY = (minimapBgCanvas.height / 2) / scale;

        const startX = Math.floor((cameraX - mapRadiusX) / TILE_SIZE);
        const endX = Math.ceil((cameraX + mapRadiusX) / TILE_SIZE);
        const startY = Math.floor((cameraY - mapRadiusY) / TILE_SIZE);
        const endY = Math.ceil((cameraY + mapRadiusY) / TILE_SIZE);

        // DIBUJAMOS CAPAS VISIBLES (0-14); la 15 es lógica e invisible
        for (let currentLayer = 0; currentLayer <= 14; currentLayer++) {
            for (let tx = startX; tx <= endX; tx++) {
                for (let ty = startY; ty <= endY; ty++) {
                    const key = getMapKey(tx, ty, currentLayer);
                    const tileData = worldMap.get(key);
                    if (!tileData) continue;

                    const drawX = (tx * TILE_SIZE - cameraX) * scale + (minimapBgCanvas.width / 2);
                    const drawY = (ty * TILE_SIZE - cameraY) * scale + (minimapBgCanvas.height / 2);

                    const tsData = getTilesetData(tileData.tileId);
                    if (!tsData || !tsData.img) continue;

                    const tilesPerRow = Math.floor(tsData.img.width / TILE_SIZE);
                    const sx = (tsData.localId % tilesPerRow) * TILE_SIZE;
                    const sy = Math.floor(tsData.localId / tilesPerRow) * TILE_SIZE;
                    const tileRotation = tileData.rotation || 0;

                    if (tileRotation !== 0) {
                        minimapBgCtx.save();
                        const exactSize = minimapZoom;
                        minimapBgCtx.translate(drawX + (exactSize / 2), drawY + (exactSize / 2));
                        minimapBgCtx.rotate(tileRotation * Math.PI / 180);
                        minimapBgCtx.drawImage(tsData.img, sx, sy, TILE_SIZE, TILE_SIZE, -exactSize / 2, -exactSize / 2, exactSize, exactSize);
                        minimapBgCtx.restore();
                    } else {
                        minimapBgCtx.drawImage(tsData.img, sx, sy, TILE_SIZE, TILE_SIZE, drawX, drawY, minimapZoom, minimapZoom);
                    }
                }
            }
        }

        // Guardamos las coordenadas de donde se tomó la foto
        mmLastCameraX = cameraX;
        mmLastCameraY = cameraY;
        mmLastZoom = minimapZoom;
        minimapDirty = false;
    }

    // 3. PLASMAR LA FOTO EN LA PANTALLA REAL (Costo de CPU = 0%)
    mCtx.clearRect(0, 0, minimapCanvas.width, minimapCanvas.height);
    mCtx.imageSmoothingEnabled = false;

    // 🔥 El truco maestro: Si caminaste medio bloque, no tomamos una foto nueva.
    // Simplemente desplazamos la foto vieja los píxeles exactos.
    const subPixelX = (mmLastCameraX - cameraX) * scale;
    const subPixelY = (mmLastCameraY - cameraY) * scale;
    mCtx.drawImage(minimapBgCanvas, subPixelX, subPixelY);

    // 4. DIBUJAR LOS JUGADORES ENCIMA DE LA FOTO (Gente moviéndose en vivo)
    function drawMinimapPlayer(pX, pY, pFrameY, headId, color, targetAccountId) {
        const mX = (pX - cameraX) * scale + (minimapCanvas.width / 2);
        const mY = (pY - cameraY) * scale + (minimapCanvas.height / 2);

        const safeSprites = window.loadedItemSprites || {};
        const dHead = safeSprites[headId] || headImg;
        const drawSizeW = 32;
        const isFriend = (player.friends && player.friends.includes(targetAccountId));
        const showDot = isFriend || color === "#f1c40f";
        let drawSizeH = drawSizeW;
        if (dHead && dHead.complete && dHead.naturalWidth > 0) {
            const headFrameH = dHead.height / 4;
            drawSizeH = drawSizeW * (headFrameH / FRAME_WIDTH);
            mCtx.drawImage(dHead, 0, pFrameY * headFrameH, FRAME_WIDTH, headFrameH, mX - (drawSizeW / 2), mY - (drawSizeH / 2) + 2, drawSizeW, drawSizeH);
        }
        if (showDot) {
            const dSize = 4;
            const dY = mY - (drawSizeH / 2) + 3;
            mCtx.fillStyle = color;
            mCtx.beginPath();
            mCtx.moveTo(mX, dY - dSize);
            mCtx.lineTo(mX + dSize, dY);
            mCtx.lineTo(mX, dY + dSize);
            mCtx.lineTo(mX - dSize, dY);
            mCtx.closePath(); mCtx.fill();
        }
    }

    for (let id in otherPlayers) {
        const p = otherPlayers[id];
        if (!p || p.worldX === undefined || !p.username || p.invisibleEnabled) continue;
        const hId = p.equipped ? p.equipped.head : 'head_default';
        drawMinimapPlayer(p.worldX, p.worldY, p.frameY, hId, getColorForString(p.username), p.accountId);
    }

    const myHId = player.equipped ? player.equipped.head : 'head_default';
    drawMinimapPlayer(player.worldX, player.worldY, player.frameY, myHId, "#f1c40f", player.accountId);
}

// 🚀 EL FIX DEL SANTO GRIAL: RESOLUCIÓN DINÁMICA




function resize() {
    // 📱 FIX BLUR iPHONE 15 PRO:
    // Antes limitábamos el DPR a 2 en móvil para ahorrar GPU, pero en pantallas
    // de 3x (iPhone 15 Pro, Pixel 8 Pro...) el browser upscaleaba 2x→3x
    // y eso desenfocaba los píxeles del juego. Usamos el DPR real completo.
    // El dynamicRenderScale (0.5–1.0) ya se encarga de bajar resolución si
    // el celular se calienta o no llega a 60fps.
    const dpr = window.devicePixelRatio || 1;

    cachedScreenWidth = window.innerWidth;
    cachedScreenHeight = window.innerHeight;

    // 1. El canvas CSS ocupa siempre el 100% de la pantalla física real
    canvas.style.width = cachedScreenWidth + 'px';
    canvas.style.height = cachedScreenHeight + 'px';

    // 2. El canvas interno en píxeles físicos reales del dispositivo
    const finalScale = dpr * dynamicRenderScale;
    canvas.width = Math.floor(cachedScreenWidth * finalScale);
    canvas.height = Math.floor(cachedScreenHeight * finalScale);

    // 3. Reiniciar y aplicar la nueva escala de renderizado
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(finalScale, finalScale);

    // Avisamos a las cámaras que tomen foto nueva
    if (typeof floorDirty !== 'undefined') floorDirty = true;
    if (typeof minimapDirty !== 'undefined') minimapDirty = true;
}

window.addEventListener('resize', resize);
resize();


// --- 🛡️ PROFILE CLICK BLOCKER (toggle, persisted locally) ---
const PROFILE_BLOCK_STORAGE_KEY = 'aargon_profile_block_enabled';

function readProfileBlockPreference() {
    try {
        const saved = localStorage.getItem(PROFILE_BLOCK_STORAGE_KEY);
        if (saved === null) return true;
        return saved !== '0';
    } catch (e) {
        return true;
    }
}

window.profileBlockEnabled = isTouchDevice ? false : readProfileBlockPreference();

(function initProfileBlocker() {
    const btn = document.getElementById('btn-toggle-profile-block');
    if (!btn) return;
    const dot = document.getElementById('profile-block-dot');

    function syncProfileBlockerUI() {
        const on = window.profileBlockEnabled;
        const icon = document.getElementById('profile-block-img');
        if (isTouchDevice) btn.style.display = 'none';
        btn.classList.toggle('active', on);
        btn.classList.toggle('inactive', !on);
        if (icon) {
            icon.src = on
                ? 'items/icons/no_click_profile.png'
                : 'items/icons/click_profile.png';
        }
        if (dot) { dot.style.background = on ? '#ff4757' : '#7f8c8d'; dot.style.boxShadow = on ? '0 0 6px #ff4757' : 'none'; }
        btn.title = on
            ? 'Profile Blocker: ON (los clics no abren perfiles mientras llevas un item)'
            : 'Profile Blocker: OFF (los clics abren perfiles)';
    }

    function persistProfileBlocker() {
        try {
            localStorage.setItem(PROFILE_BLOCK_STORAGE_KEY, window.profileBlockEnabled ? '1' : '0');
        } catch (e) { }
    }

    window.syncProfileBlockerUI = syncProfileBlockerUI;
    window.setProfileBlockEnabled = function (enabled, persist = true) {
        // Joysticks/touch play never needs the profile blocker.
        window.profileBlockEnabled = isTouchDevice ? false : !!enabled;
        if (persist && !isTouchDevice) persistProfileBlocker();
        syncProfileBlockerUI();
    };

    syncProfileBlockerUI();

    btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (isTouchDevice) return;
        window.profileBlockEnabled = !window.profileBlockEnabled;
        persistProfileBlocker();
        syncProfileBlockerUI();
        if (typeof playUISound === 'function') playUISound('click');
    });

    // Keep tabs/windows in sync when the value changes elsewhere.
    window.addEventListener('storage', (e) => {
        if (e.key !== PROFILE_BLOCK_STORAGE_KEY) return;
        if (isTouchDevice) return;
        window.profileBlockEnabled = e.newValue !== '0';
        syncProfileBlockerUI();
    });
})();

// Center chat/menu/map icons using the visible alpha bounds of each PNG.
// Some replacement icons have transparent padding, so flexbox alone leaves
// the artwork visually off-centre.
(function centerHudToggleIcons() {
    function centerIcon(img) {
        const apply = () => {
            try {
                const nw = img.naturalWidth || img.width;
                const nh = img.naturalHeight || img.height;
                if (!nw || !nh) return;

                const probe = document.createElement('canvas');
                probe.width = nw;
                probe.height = nh;
                const ctx = probe.getContext('2d');
                ctx.clearRect(0, 0, nw, nh);
                ctx.drawImage(img, 0, 0);

                const data = ctx.getImageData(0, 0, nw, nh).data;
                let minX = nw, minY = nh, maxX = -1, maxY = -1;
                for (let y = 0; y < nh; y++) {
                    for (let x = 0; x < nw; x++) {
                        if (data[(y * nw + x) * 4 + 3] > 8) {
                            if (x < minX) minX = x;
                            if (x > maxX) maxX = x;
                            if (y < minY) minY = y;
                            if (y > maxY) maxY = y;
                        }
                    }
                }
                if (maxX < minX || maxY < minY) return;

                const rect = img.getBoundingClientRect();
                if (!rect.width || !rect.height) return;

                const scale = Math.min(rect.width / nw, rect.height / nh);
                const drawnW = nw * scale;
                const drawnH = nh * scale;
                const offsetX = (rect.width - drawnW) / 2;
                const offsetY = (rect.height - drawnH) / 2;

                const contentCx = ((minX + maxX + 1) / 2) * scale + offsetX;
                const contentCy = ((minY + maxY + 1) / 2) * scale + offsetY;

                const dx = rect.width / 2 - contentCx;
                const dy = rect.height / 2 - contentCy;
                img.style.transform = `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px)`;
            } catch (e) { }
        };

        if (img.complete && (img.naturalWidth || img.width)) apply();
        else img.addEventListener('load', apply, { once: true });
    }

    document.querySelectorAll('#chat-toggle img, #menu-toggle img, #map-toggle img').forEach(centerIcon);
})();
canvas.addEventListener('touchstart', (e) => {
    if (e.touches.length > 1) return;

    if (editMode && coordHelper && e.touches.length > 0) {
        const gridPos = getWorldGridXY(e.touches[0].clientX, e.touches[0].clientY);
        updateCoordHelper(gridPos);
    }

    // Si estamos en modo edición, pintar o seleccionar
    if (editMode) {
        handleEditStart(e.touches[0].clientX, e.touches[0].clientY);
        return;
    }

    // Si NO estamos en edición, calcular toque normal
    const touch = e.touches[0];
    const clickX = (touch.clientX - (window.innerWidth / 2)) / zoomLevel + player.worldX;
    const clickY = (touch.clientY - (window.innerHeight / 2)) / zoomLevel + player.worldY;

    const gridClickX = Math.floor(clickX / TILE_SIZE);
    const gridClickY = Math.floor(clickY / TILE_SIZE);
    const clickedLogicTile = worldMap.get(getMapKey(gridClickX, gridClickY, 15));

    if (clickedLogicTile && clickedLogicTile.requiresClick) {
        const distToTile = Math.hypot(player.worldX - clickX, player.worldY - clickY);
        if (distToTile < TILE_SIZE * 3) {
            executeTileLogic(clickedLogicTile, `${gridClickX},${gridClickY}`);
            // 🧱 UGC: hook de tile script al hacer clic/tap
            if (clickedLogicTile.scriptId && typeof sendTileInteract === 'function') {
                try { sendTileInteract(gridClickX, gridClickY, 15, 'click'); } catch (e) { }
            }
            return; // Detenemos la ejecución
        }
    }

    // Detectar si tocamos un jugador (en touch, el Profile Blocker no aplica)
    const holdingItem = player && player.equippedWeapon && player.equippedWeapon !== 'none';
    if (!(window.profileBlockEnabled && holdingItem && !isTouchDevice)) {
        const HIT_RADIUS = 20;
        if (Math.abs(clickX - player.worldX) < HIT_RADIUS && Math.abs(clickY - player.worldY) < HIT_RADIUS) {
            openProfile('self', player.username); return;
        }
        for (let id in otherPlayers) {
            if (Math.abs(clickX - otherPlayers[id].worldX) < HIT_RADIUS && Math.abs(clickY - otherPlayers[id].worldY) < HIT_RADIUS) {
                openProfile(id, otherPlayers[id].username, otherPlayers[id]); return;
            }
        }
    }
}, { passive: false });

// --- 🖱️ CLICK DE PERFIL EN PC (ratón), respetando el Profile Blocker ---
canvas.addEventListener('click', (e) => {
    if (typeof editMode !== 'undefined' && editMode) return;
    const holdingItem = player && player.equippedWeapon && player.equippedWeapon !== 'none';
    if (!isTouchDevice && window.profileBlockEnabled && holdingItem) return;

    const clickX = (e.clientX - (window.innerWidth / 2)) / zoomLevel + player.worldX;
    const clickY = (e.clientY - (window.innerHeight / 2)) / zoomLevel + player.worldY;
    const HIT_RADIUS = 20;

    if (Math.abs(clickX - player.worldX) < HIT_RADIUS && Math.abs(clickY - player.worldY) < HIT_RADIUS) {
        openProfile('self', player.username); return;
    }
    for (let id in otherPlayers) {
        const p = otherPlayers[id];
        if (p && p.worldX !== undefined && Math.abs(clickX - p.worldX) < HIT_RADIUS && Math.abs(clickY - p.worldY) < HIT_RADIUS) {
            openProfile(id, p.username, p); return;
        }
    }
});

// Profile, Inbox & Settings logic has been modularized into js/ui_phone.js

// Inventory logic moved to ui_inventory.js

// Render it once when the game loads
setTimeout(() => { if (typeof renderHudHotbar === "function") renderHudHotbar(); }, 500); // Slight delay ensures images load first


// Shop logic moved to ui_shop.js
// Skeleton Editor logic moved to ui_editor.js
// Game engine and update loop moved to engine_loop.js
// Tasks & Achievements system moved to js/ui_tasks.js
// Battle Pass logic has been modularized into js/ui_battlepass.js

window.player = player;
window.otherPlayers = otherPlayers;
window.damageTexts = damageTexts;
window.WEAPONS = WEAPONS;
