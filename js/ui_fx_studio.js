// =========================================================
// AARGON FX STUDIO — visual shell
// Ownership model: shared library vs per-weapon effects.
// Shared runtime (fx_runtime.js) + Mongo persistence (FxPreset / WeaponFxProfile).
// =========================================================
(function () {
    'use strict';

    var root = document.getElementById('fx-studio');
    if (!root) return;

    // PIXI is loaded dynamically by pixi_world.js; keep a local reference
    // so strict mode never reads an undeclared global.
    var PIXI = window.PIXI || null;

    var WEAPON = {
        id: 'ar_pistol',
        name: 'Pistola',
        stanceRow: 'Pistola',
        footstepAction: 'run',
        footstepIntervalMs: 620,
        soundVolume: 0.45,
        palette: {
            primary: '#b06cff',
            accent: '#ffffff'
        }
    };

    // Shared, reusable base effects (the library).
    var library = [
        {
            id: 'muzzle_pistol_fire',
            name: 'Muzzle Pistol Fire',
            type: 'Weapon / Muzzle',
            anchor: 'weaponTip',
            texture: 'fx_spark_01',
            blend: 'add',
            burst: 8,
            life: '0.15 – 0.35',
            speed: '120 – 260',
            gravity: 0,
            color: '#ffffff → #ffb347'
        },
        {
            id: 'hit_spark_small',
            name: 'Hit Spark Small',
            type: 'Impact',
            anchor: 'weaponTip',
            texture: 'fx_spark_01',
            blend: 'add',
            burst: 6,
            life: '0.10 – 0.25',
            speed: '80 – 180',
            gravity: 0,
            color: '#ffffff → #ffd166'
        },
        {
            id: 'footstep_dust',
            name: 'Footstep Dust',
            type: 'Movement',
            anchor: 'feet',
            texture: 'fx_smoke_01',
            blend: 'normal',
            burst: 4,
            life: '0.25 – 0.55',
            speed: '20 – 60',
            gravity: -4,
            color: '#bdc3c7 → #7f8c8d'
        },
        {
            id: 'muzzle_smoke_wisp',
            name: 'Muzzle Smoke Wisp',
            type: 'Weapon / Muzzle',
            anchor: 'weaponTip',
            texture: 'fx_smoke_01',
            blend: 'normal',
            burst: 4,
            life: '0.25 – 0.50',
            speed: '15 – 40',
            gravity: -3,
            color: '#bdc3c7 → #7f8c8d'
        },
        {
            id: 'slash_arc_fire',
            name: 'Slash Arc Fire',
            type: 'Melee',
            anchor: 'weaponTip',
            texture: 'fx_slash_01',
            blend: 'add',
            burst: 1,
            life: '0.12 – 0.22',
            speed: '0 – 0',
            gravity: 0,
            color: '#ffb347 → #e74c3c'
        },
        {
            id: 'reload_smoke_small',
            name: 'Reload Smoke Small',
            type: 'Weapon / Reload',
            anchor: 'hand',
            texture: 'fx_smoke_01',
            blend: 'normal',
            burst: 10,
            life: '0.40 – 0.90',
            speed: '10 – 40',
            gravity: -6,
            color: '#bdc3c7 → #555555'
        }
    ];
    // Previous procedural-canvas look alongside the new Atlas PNG presets.
    library.slice().forEach(function (effect) {
        var proc = JSON.parse(JSON.stringify(effect));
        proc.id = effect.id + '_proc';
        proc.name = effect.name + ' (Proc)';
        proc.texture = String(effect.texture || 'fx_spark_01').replace(/^fx_/, 'proc_');
        library.push(proc);
    });
    library.forEach(function (effect) { effect.shared = true; });

    // Effects owned by this weapon: full config, independent from the library.
    var weaponEffects = [
        {
            id: 'wfx_pistol_muzzle',
            name: 'Muzzle Pistol',
            baseId: 'muzzle_pistol_fire',
            type: 'Weapon / Muzzle',
            anchor: 'weaponTip',
            texture: 'fx_spark_01',
            blend: 'add',
            burst: 10,
            life: '0.12 – 0.30',
            speed: '140 – 300',
            gravity: 0,
            color: '$primary → $accent',
            shared: false
        },
        {
            id: 'wfx_pistol_reload',
            name: 'Reload Pistol',
            baseId: 'reload_smoke_small',
            type: 'Weapon / Reload',
            anchor: 'hand',
            texture: 'fx_smoke_01',
            blend: 'normal',
            burst: 12,
            life: '0.35 – 0.80',
            speed: '12 – 45',
            gravity: -5,
            color: '$accent → #7f8c8d',
            shared: false
        }
    ];

    // Clips = one timeline per state. Events point to a shared preset or an owned effect.
    var clips = [
        { id: 'idle', name: 'Idle', frames: 8, fps: 12, events: [] },
        {
            id: 'walk', name: 'Walk Armed', frames: 8, fps: 12, events: [
                { frame: 0, label: 'Footstep', track: 'sound', soundId: 'step' },
                { frame: 4, label: 'Footstep', track: 'sound', soundId: 'step' }
            ]
        },
        {
            id: 'run', name: 'Run Armed', frames: 8, fps: 16, events: [
                { frame: 0, label: 'Step', track: 'sound', soundId: 'step' },
                { frame: 2, label: 'Dust', track: 'emitter', effectId: 'footstep_dust' },
                { frame: 4, label: 'Step', track: 'sound', soundId: 'step' },
                { frame: 6, label: 'Dust', track: 'emitter', effectId: 'footstep_dust' }
            ]
        },
        { id: 'aim', name: 'Aim', frames: 4, fps: 12, events: [] },
        {
            id: 'shoot', name: 'Shoot', frames: 6, fps: 14, events: [
                { frame: 0, label: 'Shoot', track: 'emitter', effectId: 'wfx_pistol_muzzle' },
                { frame: 2, label: 'Casing', track: 'trail' },
                { frame: 4, label: 'Smoke', track: 'emitter', effectId: 'muzzle_smoke_wisp' }
            ]
        },
        {
            id: 'reload', name: 'Reload', frames: 12, fps: 10, events: [
                { frame: 1, label: 'Smoke', track: 'emitter', effectId: 'wfx_pistol_reload' },
                { frame: 8, label: 'Click', track: 'sound', soundId: 'click' }
            ]
        },
        {
            id: 'melee', name: 'Melee Combo', frames: 12, fps: 16, events: [
                { frame: 0, label: 'Slash 1', track: 'emitter', effectId: 'slash_arc_fire' },
                { frame: 3, label: 'Hit', track: 'emitter', effectId: 'hit_spark_small' },
                { frame: 7, label: 'Slash 2', track: 'emitter', effectId: 'slash_arc_fire' }
            ]
        },
        {
            id: 'hit', name: 'Hit Reaction', frames: 4, fps: 12, events: [
                { frame: 0, label: 'Impact', track: 'emitter', effectId: 'hit_spark_small' }
            ]
        },
        { id: 'death', name: 'Death', frames: 10, fps: 10, events: [] },
        {
            id: 'emote_dance', name: 'Emote: Dance', frames: 24, fps: 12, events: [
                { frame: 0, label: 'Start', track: 'emitter' },
                { frame: 8, label: 'Aura', track: 'trail' },
                { frame: 20, label: 'End', track: 'emitter' }
            ]
        }
    ];

    var currentClip = clips.find(function (clip) { return clip.id === 'shoot'; }) || clips[0];
    var markers = currentClip.events;
    var TOTAL_FRAMES = currentClip.frames;

    // Rows = weapon families. Cells = inherited / override / empty + clip id.
    var stanceMatrix = {
        columns: [
            { key: 'idle', label: 'Idle' },
            { key: 'walk', label: 'Walk' },
            { key: 'run', label: 'Run' },
            { key: 'aim', label: 'Aim' },
            { key: 'shoot', label: 'Shoot' },
            { key: 'reload', label: 'Reload' },
            { key: 'melee', label: 'Melee' },
            { key: 'hit', label: 'Hit' },
            { key: 'death', label: 'Death' },
            { key: 'emote', label: 'Emote' }
        ],
        rows: [
            {
                name: 'Pistola', cells: {
                    idle: ['inherited', 'idle'], walk: ['inherited', 'walk'], run: ['inherited', 'run'],
                    aim: ['override', 'aim'], shoot: ['override', 'shoot'], reload: ['override', 'reload'],
                    melee: ['inherited', 'melee'], hit: ['inherited', 'hit'], death: ['inherited', 'death'],
                    emote: ['empty', null]
                }
            },
            {
                name: 'Rifle', cells: {
                    idle: ['inherited', 'idle'], walk: ['inherited', 'walk'], run: ['inherited', 'run'],
                    aim: ['override', 'aim'], shoot: ['override', 'shoot'], reload: ['override', 'reload'],
                    melee: ['inherited', 'melee'], hit: ['inherited', 'hit'], death: ['inherited', 'death'],
                    emote: ['empty', null]
                }
            },
            {
                name: 'Escopeta', cells: {
                    idle: ['inherited', 'idle'], walk: ['inherited', 'walk'], run: ['inherited', 'run'],
                    aim: ['override', 'aim'], shoot: ['override', 'shoot'], reload: ['override', 'reload'],
                    melee: ['inherited', 'melee'], hit: ['inherited', 'hit'], death: ['inherited', 'death'],
                    emote: ['empty', null]
                }
            },
            {
                name: 'Espada', cells: {
                    idle: ['override', 'idle'], walk: ['inherited', 'walk'], run: ['inherited', 'run'],
                    aim: ['empty', null], shoot: ['empty', null], reload: ['empty', null],
                    melee: ['override', 'melee'], hit: ['inherited', 'hit'], death: ['inherited', 'death'],
                    emote: ['empty', null]
                }
            },
            {
                name: 'Daga', cells: {
                    idle: ['override', 'idle'], walk: ['inherited', 'walk'], run: ['inherited', 'run'],
                    aim: ['empty', null], shoot: ['empty', null], reload: ['empty', null],
                    melee: ['override', 'melee'], hit: ['inherited', 'hit'], death: ['inherited', 'death'],
                    emote: ['empty', null]
                }
            },
            {
                name: 'Bastón', cells: {
                    idle: ['inherited', 'idle'], walk: ['inherited', 'walk'], run: ['inherited', 'run'],
                    aim: ['override', 'aim'], shoot: ['override', 'shoot'], reload: ['empty', null],
                    melee: ['override', 'melee'], hit: ['inherited', 'hit'], death: ['inherited', 'death'],
                    emote: ['empty', null]
                }
            },
            {
                name: 'Emote', cells: {
                    idle: ['empty', null], walk: ['empty', null], run: ['empty', null],
                    aim: ['empty', null], shoot: ['empty', null], reload: ['empty', null],
                    melee: ['empty', null], hit: ['empty', null], death: ['empty', null],
                    emote: ['override', 'emote_dance']
                }
            }
        ]
    };

    var selectedEffect = null;
    var selectedMarker = null;
    var currentFrame = 0;
    var playing = false;
    var loop = true;
    var speed = 1;
    var lastTime = 0;
    var rafId = 0;

    var libraryList = document.getElementById('fx-library-list');
    var libraryCount = document.getElementById('fx-library-count');
    var libraryOpenBtn = document.getElementById('fx-open-library');
    var libraryModal = document.getElementById('fx-library-modal');
    var libraryBackdrop = document.getElementById('fx-library-backdrop');
    var libraryCloseBtn = document.getElementById('fx-library-close');
    var libraryGrid = document.getElementById('fx-library-modal-grid');
    var librarySearchInput = document.getElementById('fx-library-search');
    var libraryCats = document.getElementById('fx-library-cats');
    var libraryModalCount = document.getElementById('fx-library-modal-count');
    var weaponList = document.getElementById('fx-weapon-list');
    var ownedCount = document.getElementById('fx-owned-count');
    var ruler = document.getElementById('fx-ruler');
    var playhead = document.getElementById('fx-playhead');
    var frameLabel = document.getElementById('fx-frame-label');
    var timelineStatus = document.getElementById('fx-timeline-status');
    var playBtn = document.getElementById('fx-play');
    var loopBtn = document.getElementById('fx-loop');
    var slowBtn = document.getElementById('fx-slow');
    var gizmosBtn = document.getElementById('fx-gizmos');
    var saveBtn = document.getElementById('fx-save');
    var testBtn = document.getElementById('fx-test');
    var closeBtn = document.getElementById('fx-close');
    var undoBtn = document.getElementById('fx-undo');
    var redoBtn = document.getElementById('fx-redo');
    var clipSelect = document.getElementById('fx-clip-select');
    var clipMeta = document.getElementById('fx-clip-meta');
    var matrixPanel = document.getElementById('fx-matrix-panel');
    var matrixBackdrop = document.getElementById('fx-matrix-backdrop');
    var matrixTable = document.getElementById('fx-matrix-table');
    var openMatrixBtn = document.getElementById('fx-open-matrix');
    var closeMatrixBtn = document.getElementById('fx-close-matrix');
    var countEvents = document.getElementById('fx-count-events');
    var countEmitters = document.getElementById('fx-count-emitters');
    var countTrails = document.getElementById('fx-count-trails');
    var effectBadge = document.getElementById('fx-effect-badge');
    var effectOwner = document.getElementById('fx-effect-owner');
    var effectBase = document.getElementById('fx-inspector-base');
    var effectNote = document.getElementById('fx-inspector-note');
    var duplicateBtn = document.getElementById('fx-duplicate');
    var assignBtn = document.getElementById('fx-assign');
    var unassignBtn = document.getElementById('fx-unassign');
    var clipClearFxBtn = document.getElementById('fx-clip-clear-fx');
    var testEffectBtn = document.getElementById('fx-test-effect');
    var assignTarget = document.getElementById('fx-assign-target');
    var markerEffectLine = document.getElementById('fx-marker-effect');
    var palettePrimary = document.getElementById('fx-palette-primary');
    var paletteAccent = document.getElementById('fx-palette-accent');
    var usePaletteBtn = document.getElementById('fx-use-palette');
    var weaponSelect = document.getElementById('fx-weapon-select');
    var footstepActionSelect = document.getElementById('fx-footstep-action');
    var footstepIntervalInput = document.getElementById('fx-footstep-interval');
    var soundVolumeInput = document.getElementById('fx-sound-volume');
    var newPresetBtn = document.getElementById('fx-new-preset');
    var deletePresetBtn = document.getElementById('fx-delete-preset');
    var newEffectBtn = document.getElementById('fx-new-effect');
    var deleteEffectBtn = document.getElementById('fx-delete-effect');
    var clipNameEdit = document.getElementById('fx-clip-name-edit');
    var clipFramesEdit = document.getElementById('fx-clip-frames-edit');
    var clipFpsEdit = document.getElementById('fx-clip-fps-edit');
    var clipApplyBtn = document.getElementById('fx-clip-apply');
    var clipAddBtn = document.getElementById('fx-clip-add');
    var clipDeleteBtn = document.getElementById('fx-clip-delete');
    var markerEditInfo = document.getElementById('fx-marker-edit-info');
    var markerFrameInput = document.getElementById('fx-marker-frame');
    var markerLabelInput = document.getElementById('fx-marker-label');
    var markerSoundInput = document.getElementById('fx-marker-sound');
    var markerTrackSelect = document.getElementById('fx-marker-track');
    var markerApplyBtn = document.getElementById('fx-marker-apply');
    var markerAddBtn = document.getElementById('fx-marker-add');
    var markerDeleteBtn = document.getElementById('fx-marker-delete');
    var matrixCellLabel = document.getElementById('fx-matrix-cell-label');
    var matrixStateSelect = document.getElementById('fx-matrix-state');
    var matrixClipSelect = document.getElementById('fx-matrix-clip');
    var matrixApplyBtn = document.getElementById('fx-matrix-apply');
    var matrixOpenClipBtn = document.getElementById('fx-matrix-open-clip');
    var selectedMatrixCell = null;

    var profilesCache = {};
    var dirtyPresets = {};
    var dirtyProfiles = {};
    var pendingSaves = 0;
    var lastSavedStatus = '';
    var undoStack = [];
    var redoStack = [];
    var MAX_FX_HISTORY = 50;
    var lastHistoryKey = null;
    var lastHistoryTick = 0;
    var libraryModalOpen = false;
    var libraryModalCategory = 'Todos';
    var lastObservedEquippedWeapon = '';

    // Preview anchor gizmos: offsets in world px from the player's on-screen
    // origin (scaled by the game zoom), saved per weapon profile.
    var ANCHOR_NAMES = ['head', 'hand', 'weaponTip', 'feet', 'root'];
    var DEFAULT_ANCHORS = {
        head: { x: 0, y: -24 },
        hand: { x: 9, y: -5 },
        weaponTip: { x: 22, y: -6 },
        feet: { x: 0, y: 30 },
        root: { x: 0, y: 0 }
    };
    var weaponAnchors = null;
    var anchorCustom = null;
    var anchorsLocked = false;

    var inspector = {
        name: document.getElementById('fx-inspector-name'),
        anchor: document.getElementById('fx-inspector-anchor'),
        texture: document.getElementById('fx-inspector-texture'),
        blend: document.getElementById('fx-inspector-blend'),
        burst: document.getElementById('fx-inspector-burst'),
        gravity: document.getElementById('fx-inspector-gravity'),
        life: document.getElementById('fx-inspector-life'),
        speed: document.getElementById('fx-inspector-speed'),
        color: document.getElementById('fx-inspector-color'),
        scale: document.getElementById('fx-inspector-scale'),
        opacity: document.getElementById('fx-inspector-opacity'),
        startSize: document.getElementById('fx-inspector-start-size'),
        endSize: document.getElementById('fx-inspector-end-size'),
        spread: document.getElementById('fx-inspector-spread'),
        angleOffset: document.getElementById('fx-inspector-angle-offset'),
        offsetX: document.getElementById('fx-inspector-offset-x'),
        offsetY: document.getElementById('fx-inspector-offset-y'),
        drag: document.getElementById('fx-inspector-drag'),
        spin: document.getElementById('fx-inspector-spin'),
        flash: document.getElementById('fx-inspector-flash'),
        trailLength: document.getElementById('fx-inspector-trail-length'),
        trailSegments: document.getElementById('fx-inspector-trail-segments'),
        trailStepMs: document.getElementById('fx-inspector-trail-step')
    };

    // Per-effect tuning keys persisted on both shared presets (FxPreset) and
    // weapon-owned effects (WeaponFxProfile.effects). Runtime defaults are
    // identical to the original hard-coded look, so old data renders the same.
    var TUNING_KEYS = [
        'scale', 'opacity', 'startSize', 'endSize', 'spread', 'angleOffset',
        'offsetX', 'offsetY', 'drag', 'spin', 'flash',
        'trailLength', 'trailSegments', 'trailStepMs'
    ];

    function round2(value) {
        return Math.round(Number(value) * 100) / 100;
    }

    function clampNumber(value, fallback, min, max) {
        var n = Number(value);
        if (!Number.isFinite(n)) n = fallback;
        if (min !== undefined && n < min) n = min;
        if (max !== undefined && n > max) n = max;
        return n;
    }

    function normalizeAnchors(raw) {
        var src = raw && typeof raw === 'object' ? raw : {};
        var out = {};
        ANCHOR_NAMES.forEach(function (name) {
            var def = DEFAULT_ANCHORS[name];
            var p = src[name] && typeof src[name] === 'object' ? src[name] : {};
            out[name] = {
                x: Math.round(clampNumber(p.x, def.x, -400, 400)),
                y: Math.round(clampNumber(p.y, def.y, -400, 400))
            };
        });
        return out;
    }

    function normalizeAnchorsCustom(raw) {
        var src = raw && typeof raw === 'object' ? raw : {};
        var out = {};
        ANCHOR_NAMES.forEach(function (name) { out[name] = src[name] === true; });
        return out;
    }

    function normalizeAnchorDir(dir) {
        var d = Number(dir);
        if (!Number.isFinite(d)) return 2;
        return ((Math.round(d) % 4) + 4) % 4;
    }

    // Canonical (facing right) <-> current facing direction, for weapon-relative
    // anchors (weaponTip / hand). Body anchors (head/feet/root) stay fixed.
    function anchorTransformDir(x, y, dir, name) {
        var px = Number(x) || 0;
        var py = Number(y) || 0;
        if (name !== 'weaponTip' && name !== 'hand') return { x: px, y: py };
        var d = normalizeAnchorDir(dir);
        if (d === 1) return { x: -px, y: py };
        if (d === 0) return { x: -py, y: px };
        if (d === 3) return { x: py, y: -px };
        return { x: px, y: py };
    }

    function inverseAnchorTransformDir(x, y, dir, name) {
        var px = Number(x) || 0;
        var py = Number(y) || 0;
        if (name !== 'weaponTip' && name !== 'hand') return { x: px, y: py };
        var d = normalizeAnchorDir(dir);
        if (d === 1) return { x: -px, y: py };
        if (d === 0) return { x: py, y: -px };
        if (d === 3) return { x: -py, y: px };
        return { x: px, y: py };
    }

    // Default (non-custom) world offset for an anchor: weaponTip uses the
    // weapon's real muzzle tip for this facing direction; others use defaults.
    function builtinAnchorOffset(name, dir) {
        var d = normalizeAnchorDir(dir);
        if (name === 'weaponTip') {
            try {
                var db = window.weaponsDB || (typeof weaponsDB !== 'undefined' ? weaponsDB : null);
                var w = db && WEAPON.id ? db[WEAPON.id] : null;
                var ds = w && w.dirStats ? (w.dirStats[d] || w.dirStats[String(d)] || w.dirStats[0]) : null;
                if (ds) {
                    var hx = Number(ds.hitX);
                    var hy = Number(ds.hitY);
                    if (Number.isFinite(hx) || Number.isFinite(hy)) {
                        return {
                            x: Number.isFinite(hx) ? hx : (d === 2 ? 16 : d === 1 ? -16 : 0),
                            y: Number.isFinite(hy) ? hy : (d === 0 ? 16 : d === 3 ? -16 : 0)
                        };
                    }
                }
            } catch (e) { }
        }
        var def = DEFAULT_ANCHORS[name] || DEFAULT_ANCHORS.weaponTip;
        return anchorTransformDir(def.x, def.y, d, name);
    }

    function resolvedAnchorOffset(name, dir) {
        var d = normalizeAnchorDir(dir);
        if (anchorCustom && anchorCustom[name] === true) {
            var saved = weaponAnchors && weaponAnchors[name] ? weaponAnchors[name] : (DEFAULT_ANCHORS[name] || DEFAULT_ANCHORS.weaponTip);
            return anchorTransformDir(saved.x, saved.y, d, name);
        }
        return builtinAnchorOffset(name, d);
    }

    weaponAnchors = normalizeAnchors(DEFAULT_ANCHORS);
    anchorCustom = normalizeAnchorsCustom(null);

    function runtimeDefaultSpread(effect) {
        try {
            if (window.AargonFxRuntime && typeof window.AargonFxRuntime.defaultSpread === 'function') {
                return window.AargonFxRuntime.defaultSpread(effect);
            }
        } catch (e) { }
        var type = String(effect && effect.type || '').toLowerCase();
        var tex = String(effect && effect.texture || '').toLowerCase();
        var kind = tex.indexOf('smoke') >= 0 ? 'smoke'
            : (tex.indexOf('ring') >= 0 ? 'ring' : (tex.indexOf('slash') >= 0 ? 'slash' : 'spark'));
        if (kind === 'slash') return 17;
        if (kind === 'ring') return 360;
        if (kind === 'smoke') {
            if (type.indexOf('muzzle') >= 0) return 63;
            if (type.indexOf('movement') >= 0) return 80;
            return 360;
        }
        if (type.indexOf('impact') >= 0) return 360;
        if (type.indexOf('muzzle') >= 0) return 72;
        if (type.indexOf('movement') >= 0) return 360;
        return 162;
    }

    function effectTuning(effect, key) {
        var e = effect || {};
        var raw = e[key];
        switch (key) {
            case 'scale': return round2(clampNumber(raw, 1, 0.1, 4));
            case 'opacity': return round2(clampNumber(raw, 1, 0.05, 1));
            case 'startSize': return Math.round(clampNumber(raw, 100, 10, 500));
            case 'endSize': return Math.round(clampNumber(raw, 100, 10, 500));
            case 'spread': return Math.round(clampNumber(raw, runtimeDefaultSpread(e), 0, 360));
            case 'angleOffset': return Math.round(clampNumber(raw, 0, -180, 180));
            case 'offsetX': return Math.round(clampNumber(raw, 0, -80, 80));
            case 'offsetY': return Math.round(clampNumber(raw, 0, -80, 80));
            case 'drag': return round2(clampNumber(raw, 1, 0, 4));
            case 'spin': return round2(clampNumber(raw, 1, 0, 4));
            case 'flash': return e.flash !== false;
            case 'trailLength': return Math.round(clampNumber(raw, 42, 10, 96));
            case 'trailSegments': return Math.round(clampNumber(raw, 5, 2, 8));
            case 'trailStepMs': return Math.round(clampNumber(raw, 24, 12, 50));
            default: return raw;
        }
    }

    function applyEffectDefaults(effect) {
        if (!effect || typeof effect !== 'object') return effect;
        TUNING_KEYS.forEach(function (key) {
            if (effect[key] === undefined || effect[key] === null || effect[key] === '') {
                effect[key] = effectTuning(effect, key);
            }
        });
        return effect;
    }

    function effectTuningPayload(effect) {
        var out = {};
        TUNING_KEYS.forEach(function (key) {
            out[key] = effectTuning(effect, key);
        });
        return out;
    }

    function allEffects() {
        return library.concat(weaponEffects);
    }

    function findEffect(id) {
        return allEffects().find(function (effect) { return effect.id === id; }) || null;
    }

    function isOwn(effect) {
        return !!effect && effect.shared === false;
    }

    function cloneValue(value) {
        try { return JSON.parse(JSON.stringify(value)); } catch (e) { return value; }
    }

    function cloneEffect(effect) {
        return cloneValue(effect || {});
    }

    function normalizeHex(value, fallback) {
        var v = String(value || '').trim();
        if (/^#[0-9a-fA-F]{6}$/.test(v)) return v;
        if (/^#[0-9a-fA-F]{3}$/.test(v)) {
            return '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
        }
        return fallback;
    }

    function normalizeProfile(raw, fallbackId) {
        if (!raw || typeof raw !== 'object') return null;
        var wid = String(raw.weaponId || fallbackId || '').trim();
        if (!wid) return null;
        var pal = raw.palette && typeof raw.palette === 'object' ? raw.palette : {};
        var effects = Array.isArray(raw.effects) ? cloneValue(raw.effects) : [];
        effects = effects.filter(function (e) { return e && e.id; });
        effects.forEach(function (e) {
            e.shared = false;
            if (!e.color) e.color = '#ffffff → #ffb347';
            if (!e.life) e.life = '0.15 – 0.35';
            if (!e.speed) e.speed = '120 – 260';
            applyEffectDefaults(e);
        });
        var profileClips = Array.isArray(raw.clips) ? cloneValue(raw.clips) : [];
        profileClips = profileClips.filter(function (c) { return c && c.id; });
        if (!profileClips.length) profileClips.push({ id: 'idle', name: 'Idle', frames: 8, fps: 12, events: [] });
        return {
            weaponId: wid,
            name: raw.name ? String(raw.name) : wid,
            stanceRow: raw.stanceRow ? String(raw.stanceRow).slice(0, 60) : 'Pistola',
            footstepAction: raw.footstepAction === 'walk' ? 'walk' : 'run',
            footstepIntervalMs: Number.isFinite(Number(raw.footstepIntervalMs))
                ? Math.max(200, Math.min(2500, Math.round(Number(raw.footstepIntervalMs)))) : 620,
            soundVolume: Number.isFinite(Number(raw.soundVolume))
                ? Math.max(0, Math.min(1, Math.round(Number(raw.soundVolume) * 100) / 100)) : 0.45,
            palette: {
                primary: normalizeHex(pal.primary, '#b06cff'),
                accent: normalizeHex(pal.accent, '#ffffff')
            },
            effects: effects,
            clips: profileClips,
            stanceMatrix: raw.stanceMatrix && typeof raw.stanceMatrix === 'object' ? cloneValue(raw.stanceMatrix) : null,
            anchors: normalizeAnchors(raw.anchors),
            anchorsCustom: normalizeAnchorsCustom(raw.anchorsCustom),
            anchorsLocked: raw.anchorsLocked === true
        };
    }

    function currentProfileSnapshot() {
        return {
            weaponId: WEAPON.id,
            name: WEAPON.name,
            stanceRow: WEAPON.stanceRow || 'Pistola',
            footstepAction: WEAPON.footstepAction === 'walk' ? 'walk' : 'run',
            footstepIntervalMs: Number(WEAPON.footstepIntervalMs) || 620,
            soundVolume: Number.isFinite(Number(WEAPON.soundVolume)) ? Number(WEAPON.soundVolume) : 0.45,
            palette: { primary: WEAPON.palette.primary, accent: WEAPON.palette.accent },
            effects: cloneValue(weaponEffects),
            clips: cloneValue(clips),
            stanceMatrix: stanceMatrix ? cloneValue(stanceMatrix) : null,
            anchors: cloneValue(weaponAnchors || DEFAULT_ANCHORS),
            anchorsCustom: cloneValue(anchorCustom || normalizeAnchorsCustom(null)),
            anchorsLocked: !!anchorsLocked
        };
    }

    function syncRuntimeData() {
        profilesCache[WEAPON.id] = currentProfileSnapshot();
        if (window.AargonFxRuntime && typeof window.AargonFxRuntime.setData === 'function') {
            window.AargonFxRuntime.setData(library, profilesCache);
        }
    }

    function markProfileDirty() {
        dirtyProfiles[WEAPON.id] = true;
        profilesCache[WEAPON.id] = currentProfileSnapshot();
    }

    function markEffectDirty(effect) {
        if (effect && effect.shared) dirtyPresets[effect.id] = true;
        markProfileDirty();
    }

    function renderProfileSettings() {
        if (footstepActionSelect) {
            footstepActionSelect.value = WEAPON.footstepAction === 'walk' ? 'walk' : 'run';
        }
        if (footstepIntervalInput) {
            footstepIntervalInput.value = Number(WEAPON.footstepIntervalMs) || 620;
        }
        if (soundVolumeInput) {
            soundVolumeInput.value = Number.isFinite(Number(WEAPON.soundVolume)) ? Number(WEAPON.soundVolume) : 0.45;
        }
    }

    function syncProfileSettings() {
        pushHistory('Ajustes del perfil', { key: 'tuning:' + WEAPON.id });
        if (footstepActionSelect) {
            WEAPON.footstepAction = footstepActionSelect.value === 'walk' ? 'walk' : 'run';
        }
        if (footstepIntervalInput) {
            var interval = Number(footstepIntervalInput.value);
            if (!Number.isFinite(interval)) interval = WEAPON.footstepIntervalMs || 620;
            interval = Math.max(200, Math.min(2500, Math.round(interval)));
            WEAPON.footstepIntervalMs = interval;
            footstepIntervalInput.value = interval;
        }
        if (soundVolumeInput) {
            var volume = Number(soundVolumeInput.value);
            if (!Number.isFinite(volume)) volume = WEAPON.soundVolume === undefined ? 0.45 : WEAPON.soundVolume;
            volume = Math.max(0, Math.min(1, Math.round(volume * 100) / 100));
            WEAPON.soundVolume = volume;
            soundVolumeInput.value = volume;
        }
        markProfileDirty();
        syncRuntimeData();
        timelineStatus.innerText = 'Ajustes de ' + WEAPON.name + ': ' + (WEAPON.footstepAction || 'run')
            + ' / ' + (Number(WEAPON.footstepIntervalMs) || 620) + 'ms / vol '
            + (Number.isFinite(Number(WEAPON.soundVolume)) ? Number(WEAPON.soundVolume) : 0.45) + ' - sin guardar';
    }

    function captureHistoryState() {
        return {
            weaponId: WEAPON.id,
            name: WEAPON.name,
            stanceRow: WEAPON.stanceRow || 'Pistola',
            footstepAction: WEAPON.footstepAction === 'walk' ? 'walk' : 'run',
            footstepIntervalMs: Number(WEAPON.footstepIntervalMs) || 620,
            soundVolume: Number.isFinite(Number(WEAPON.soundVolume)) ? Number(WEAPON.soundVolume) : 0.45,
            palette: { primary: WEAPON.palette.primary, accent: WEAPON.palette.accent },
            effects: cloneValue(weaponEffects),
            clips: cloneValue(clips),
            stanceMatrix: stanceMatrix ? cloneValue(stanceMatrix) : null,
            anchors: cloneValue(weaponAnchors || DEFAULT_ANCHORS),
            anchorsCustom: cloneValue(anchorCustom || normalizeAnchorsCustom(null)),
            anchorsLocked: !!anchorsLocked,
            library: cloneValue(library),
            selectedEffectId: selectedEffect ? selectedEffect.id : null,
            selectedClipId: currentClip ? currentClip.id : null
        };
    }

    function restoreHistoryState(snap) {
        if (!snap) return;
        var beforeLibrary = {};
        library.forEach(function (p) { if (p) beforeLibrary[p.id] = JSON.stringify(p); });

        WEAPON = {
            id: snap.weaponId || 'ar_pistol',
            name: snap.name || snap.weaponId || 'Pistola',
            stanceRow: snap.stanceRow || 'Pistola',
            footstepAction: snap.footstepAction === 'walk' ? 'walk' : 'run',
            footstepIntervalMs: Number(snap.footstepIntervalMs) || 620,
            soundVolume: Number.isFinite(Number(snap.soundVolume)) ? Number(snap.soundVolume) : 0.45,
            palette: {
                primary: normalizeHex(snap.palette && snap.palette.primary, '#b06cff'),
                accent: normalizeHex(snap.palette && snap.palette.accent, '#ffffff')
            }
        };
        if (palettePrimary) palettePrimary.value = WEAPON.palette.primary;
        if (paletteAccent) paletteAccent.value = WEAPON.palette.accent;
        weaponAnchors = normalizeAnchors(snap.anchors);
        anchorCustom = normalizeAnchorsCustom(snap.anchorsCustom);
        anchorsLocked = snap.anchorsLocked === true;
        renderAnchorLockButton();
        renderProfileSettings();
        var treeSmall = document.querySelector('[data-fx-tree="weapon"] small');
        if (treeSmall) treeSmall.innerText = WEAPON.id;

        weaponEffects.length = 0;
        (snap.effects || []).forEach(function (e) {
            if (!e) return;
            var copy = cloneValue(e);
            copy.shared = false;
            weaponEffects.push(copy);
        });
        clips.length = 0;
        (snap.clips || []).forEach(function (c) {
            if (c) clips.push(cloneValue(c));
        });
        if (!clips.length) clips.push({ id: 'idle', name: 'Idle', frames: 8, fps: 12, events: [] });
        if (snap.stanceMatrix) stanceMatrix = cloneValue(snap.stanceMatrix);

        if (Array.isArray(snap.library)) {
            library.length = 0;
            snap.library.forEach(function (p) {
                if (!p) return;
                var copy = cloneValue(p);
                copy.shared = true;
                library.push(copy);
                if (JSON.stringify(copy) !== beforeLibrary[copy.id]) dirtyPresets[copy.id] = true;
            });
        }

        selectedEffect = null;
        selectedMarker = null;
        var clip = clips.find(function (c) { return c.id === snap.selectedClipId; })
            || clips.find(function (c) { return c.id === 'shoot'; })
            || clips[0];
        currentClip = clip;
        renderClipOptions();
        renderClipMeta();
        selectClip(clip.id, { quiet: true });

        var eff = snap.selectedEffectId ? findEffect(snap.selectedEffectId) : null;
        if (!eff) eff = weaponEffects[0] || library[0] || null;
        if (eff) selectEffect(eff.id, { quiet: true });
        else {
            renderLists();
            updateAssignButton();
        }
        updatePreviewOverlay();
        markProfileDirty();
        syncRuntimeData();
        updateHistoryButtons();
    }

    function updateHistoryButtons() {
        if (undoBtn) undoBtn.disabled = undoStack.length === 0;
        if (redoBtn) redoBtn.disabled = redoStack.length === 0;
    }

    function clearHistory() {
        undoStack = [];
        redoStack = [];
        lastHistoryKey = null;
        lastHistoryTick = 0;
        updateHistoryButtons();
    }

    function pushHistory(label, opts) {
        if (!currentClip) return;
        var key = opts && opts.key ? String(opts.key) : null;
        var now = Date.now();
        if (key && key === lastHistoryKey && (now - lastHistoryTick) < 700) {
            lastHistoryTick = now;
            return;
        }
        lastHistoryKey = key;
        lastHistoryTick = now;
        undoStack.push({ label: label || 'edit', state: captureHistoryState() });
        if (undoStack.length > MAX_FX_HISTORY) undoStack.shift();
        redoStack.length = 0;
        updateHistoryButtons();
    }

    function undoFx() {
        if (!undoStack.length) {
            timelineStatus.innerText = 'Nada para deshacer';
            return;
        }
        var entry = undoStack.pop();
        redoStack.push({ label: entry.label, state: captureHistoryState() });
        restoreHistoryState(entry.state);
        timelineStatus.innerText = 'Deshecho: ' + entry.label + ' - sin guardar';
        updateHistoryButtons();
    }

    function redoFx() {
        if (!redoStack.length) {
            timelineStatus.innerText = 'Nada para rehacer';
            return;
        }
        var entry = redoStack.pop();
        undoStack.push({ label: entry.label, state: captureHistoryState() });
        if (undoStack.length > MAX_FX_HISTORY) undoStack.shift();
        restoreHistoryState(entry.state);
        timelineStatus.innerText = 'Rehecho: ' + entry.label + ' - sin guardar';
        updateHistoryButtons();
    }

    function makeUniqueId(prefix) {
        var base = String(prefix || 'fx').replace(/[^A-Za-z0-9_\-]/g, '_').slice(0, 40);
        var id;
        do {
            id = (base + '_' + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36)).slice(0, 64);
        } while (findEffect(id));
        return id;
    }

    function defaultEffectTemplate() {
        var tpl = {
            id: 'fx_new',
            name: 'Nuevo efecto',
            type: 'Weapon / Muzzle',
            anchor: 'weaponTip',
            texture: 'fx_spark_01',
            blend: 'add',
            burst: 8,
            life: '0.15 – 0.35',
            speed: '120 – 260',
            gravity: 0,
            color: '#ffffff → #ffb347',
            shared: false
        };
        return applyEffectDefaults(tpl);
    }

    function createNewEffect() {
        pushHistory('Nuevo efecto');
        var src = selectedEffect ? cloneEffect(selectedEffect) : defaultEffectTemplate();
        var baseId = src.shared ? src.id : (src.baseId || (library[0] && library[0].id) || 'muzzle_pistol_fire');
        src.id = makeUniqueId('wfx_' + WEAPON.id);
        src.name = 'Nuevo efecto';
        src.baseId = baseId;
        src.shared = false;
        if (!src.type) src.type = 'Weapon / Muzzle';
        weaponEffects.push(src);
        selectedEffect = null;
        selectEffect(src.id, { quiet: true });
        markProfileDirty();
        syncRuntimeData();
        timelineStatus.innerText = 'Nuevo efecto: ' + src.name + ' - sin guardar';
        if (studioOpen) previewEffect(src);
    }

    function deleteSelectedEffect() {
        if (!selectedEffect) return;
        if (selectedEffect.shared) {
            timelineStatus.innerText = 'Este efecto es compartido - usa Eliminar preset';
            return;
        }
        var id = selectedEffect.id;
        var idx = weaponEffects.findIndex(function (e) { return e.id === id; });
        if (idx === -1) return;
        pushHistory('Eliminar efecto');
        weaponEffects.splice(idx, 1);
        clips.forEach(function (c) {
            if (!Array.isArray(c.events)) return;
            c.events.forEach(function (ev) {
                if (ev && ev.effectId === id) delete ev.effectId;
            });
        });
        selectedEffect = null;
        renderMarkers();
        var next = weaponEffects[idx] || weaponEffects[0] || library[0] || null;
        if (next) selectEffect(next.id, { quiet: true });
        else {
            renderLists();
            updateAssignButton();
        }
        markProfileDirty();
        syncRuntimeData();
        timelineStatus.innerText = 'Efecto eliminado: ' + id + ' - sin guardar';
    }

    function createNewPreset() {
        pushHistory('Nuevo preset');
        var src = selectedEffect ? cloneEffect(selectedEffect) : defaultEffectTemplate();
        var id = makeUniqueId('fx_custom');
        src.id = id;
        src.name = 'Nuevo preset';
        src.shared = true;
        delete src.baseId;
        library.push(src);
        dirtyPresets[id] = true;
        selectEffect(id, { quiet: true });
        renderLists();
        syncRuntimeData();
        timelineStatus.innerText = 'Nuevo preset: ' + src.name + ' - sin guardar';
        if (studioOpen) previewEffect(src);
    }

    function deleteSelectedPreset() {
        if (!selectedEffect) return;
        if (!selectedEffect.shared) {
            timelineStatus.innerText = 'Usa Eliminar efecto para los efectos propios';
            return;
        }
        if (library.length <= 1) {
            timelineStatus.innerText = 'La biblioteca necesita al menos un preset';
            return;
        }
        var id = selectedEffect.id;
        if (sendFxMessage({ type: 'delete_fx_preset', presetId: id })) {
            timelineStatus.innerText = 'Eliminando preset...';
        }
    }

    function getPlayerEquippedWeapon() {
        try {
            if (typeof player !== 'undefined' && player) {
                var w = String(player.equippedWeapon || '').trim();
                if (w && w !== 'none') return w;
            }
        } catch (e) { }
        return '';
    }

    function syncStudioWeaponWithPlayer() {
        var equipped = getPlayerEquippedWeapon();
        if (!equipped || equipped === WEAPON.id) return false;
        if (!profilesCache[equipped]) return false;
        profilesCache[WEAPON.id] = currentProfileSnapshot();
        loadProfileIntoStudio(profilesCache[equipped]);
        timelineStatus.innerText = 'Arma equipada: ' + (WEAPON.name || equipped) + ' (' + equipped + ')';
        return true;
    }

    function renderWeaponOptions() {
        if (!weaponSelect) return;
        weaponSelect.innerHTML = '';
        var ids = Object.keys(profilesCache);
        if (ids.indexOf(WEAPON.id) === -1) ids.unshift(WEAPON.id);
        var equipped = getPlayerEquippedWeapon();
        ids.forEach(function (id) {
            var p = profilesCache[id];
            var opt = document.createElement('option');
            opt.value = id;
            opt.innerText = (p && p.name ? p.name + ' (' + id + ')' : id)
                + (equipped && id === equipped ? ' [equipada]' : '');
            weaponSelect.appendChild(opt);
        });
        weaponSelect.value = WEAPON.id;
    }

    function loadProfileIntoStudio(profile) {
        var p = normalizeProfile(profile, profile && profile.weaponId);
        if (!p) return false;
        WEAPON = {
            id: p.weaponId,
            name: p.name || p.weaponId,
            stanceRow: p.stanceRow || 'Pistola',
            footstepAction: p.footstepAction === 'walk' ? 'walk' : 'run',
            footstepIntervalMs: Number(p.footstepIntervalMs) || 620,
            soundVolume: Number.isFinite(Number(p.soundVolume)) ? Number(p.soundVolume) : 0.45,
            palette: { primary: p.palette.primary, accent: p.palette.accent }
        };
        if (palettePrimary) palettePrimary.value = p.palette.primary;
        if (paletteAccent) paletteAccent.value = p.palette.accent;
        weaponAnchors = normalizeAnchors(p.anchors);
        anchorCustom = normalizeAnchorsCustom(p.anchorsCustom);
        anchorsLocked = p.anchorsLocked === true;
        renderAnchorLockButton();
        updatePreviewOverlay();
        renderProfileSettings();

        weaponEffects.length = 0;
        p.effects.forEach(function (e) { e.shared = false; weaponEffects.push(e); });
        clips.length = 0;
        p.clips.forEach(function (c) { clips.push(c); });
        if (p.stanceMatrix) stanceMatrix = cloneValue(p.stanceMatrix);

        var treeSmall = document.querySelector('[data-fx-tree="weapon"] small');
        if (treeSmall) treeSmall.innerText = WEAPON.id;

        var keep = clips.find(function (c) { return c.id === currentClip.id; })
            || clips.find(function (c) { return c.id === 'shoot'; })
            || clips[0];
        selectedEffect = null;
        selectedMarker = null;
        selectClip(keep.id, { quiet: true });
        renderClipOptions();
        renderWeaponOptions();

        var first = weaponEffects[0] || library[0] || null;
        if (first) selectEffect(first.id, { quiet: true });
        else {
            renderLists();
            timelineStatus.innerText = 'Sin efectos para ' + WEAPON.name;
        }
        syncRuntimeData();
        clearHistory();
        return true;
    }

    function applyServerData(lib, profiles, preferredWeaponId) {
        var changed = false;

        if (Array.isArray(lib) && lib.length) {
            var nextLibrary = [];
            lib.forEach(function (raw) {
                if (!raw) return;
                var e = cloneEffect(raw);
                e.id = String(e.id || e.presetId || '');
                if (!e.id) return;
                e.shared = true;
                applyEffectDefaults(e);
                nextLibrary.push(e);
            });
            if (nextLibrary.length) {
                library.length = 0;
                nextLibrary.forEach(function (e) { library.push(e); });
                changed = true;
            }
        }

        if (profiles && typeof profiles === 'object' && !Array.isArray(profiles)) {
            var incoming = {};
            Object.keys(profiles).forEach(function (key) {
                var p = normalizeProfile(profiles[key], key);
                if (p) incoming[p.weaponId] = p;
            });
            if (Object.keys(incoming).length) {
                profilesCache = incoming;
                var targetId = null;
                if (preferredWeaponId && profilesCache[preferredWeaponId]) {
                    targetId = preferredWeaponId;
                } else if (profilesCache[WEAPON.id]) {
                    targetId = WEAPON.id;
                } else {
                    var equippedNow = getPlayerEquippedWeapon();
                    targetId = (equippedNow && profilesCache[equippedNow]) ? equippedNow
                        : (profilesCache['ar_pistol'] ? 'ar_pistol' : Object.keys(profilesCache)[0]);
                }
                if (profilesCache[targetId]) {
                    lastObservedEquippedWeapon = getPlayerEquippedWeapon();
                    loadProfileIntoStudio(profilesCache[targetId]);
                    changed = true;
                }
            }
        }

        if (changed) {
            dirtyPresets = {};
            dirtyProfiles = {};
            renderWeaponOptions();
            if (selectedEffect) renderInspector();
            else renderLists();
        }
        syncRuntimeData();
        return changed;
    }

    function sendFxMessage(payload) {
        var sock = window.ws;
        var MP = window.MessagePack;
        if (!sock || sock.readyState !== 1) {
            timelineStatus.innerText = 'Sin conexion al servidor';
            return false;
        }
        if (!MP || typeof MP.encode !== 'function') {
            timelineStatus.innerText = 'MessagePack no disponible';
            return false;
        }
        try {
            sock.send(MP.encode(payload));
            return true;
        } catch (e) {
            timelineStatus.innerText = 'Error enviando FX: ' + e.message;
            return false;
        }
    }

    function saveStudio() {
        if (pendingSaves > 0) return;
        syncRuntimeData();

        var presetIds = Object.keys(dirtyPresets);
        var sent = 0;
        presetIds.forEach(function (id) {
            var eff = library.find(function (e) { return e.id === id; });
            if (!eff) { delete dirtyPresets[id]; return; }
            var preset = Object.assign({
                presetId: eff.id,
                name: eff.name,
                type: eff.type,
                anchor: eff.anchor,
                texture: eff.texture,
                blend: eff.blend,
                burst: Math.round(clampNumber(eff.burst, 8, 1, 120)),
                life: eff.life,
                speed: eff.speed,
                gravity: Number(eff.gravity) || 0,
                color: eff.color
            }, effectTuningPayload(eff));
            if (sendFxMessage({ type: 'save_fx_preset', preset: preset })) sent++;
        });

        var wireProfile = {
            weaponId: WEAPON.id,
            name: WEAPON.name,
            stanceRow: WEAPON.stanceRow || 'Pistola',
            footstepAction: WEAPON.footstepAction === 'walk' ? 'walk' : 'run',
            footstepIntervalMs: Number(WEAPON.footstepIntervalMs) || 620,
            soundVolume: Number.isFinite(Number(WEAPON.soundVolume)) ? Number(WEAPON.soundVolume) : 0.45,
            palette: { primary: WEAPON.palette.primary, accent: WEAPON.palette.accent },
            effects: cloneValue(weaponEffects),
            clips: cloneValue(clips),
            stanceMatrix: stanceMatrix ? cloneValue(stanceMatrix) : null,
            anchors: cloneValue(weaponAnchors || DEFAULT_ANCHORS),
            anchorsCustom: cloneValue(anchorCustom || normalizeAnchorsCustom(null)),
            anchorsLocked: !!anchorsLocked
        };
        if (sendFxMessage({ type: 'save_fx_profile', weaponId: WEAPON.id, profile: wireProfile })) sent++;

        if (sent > 0) {
            pendingSaves = sent;
            if (saveBtn) saveBtn.disabled = true;
            timelineStatus.innerText = 'Guardando en Mongo...';
        }
    }

    function onServerSaved(data) {
        if (data && data.scope === 'preset_delete') {
            if (data.presetId) delete dirtyPresets[data.presetId];
            lastSavedStatus = 'Preset eliminado - ' + (data.presetId || '');
            timelineStatus.innerText = lastSavedStatus;
            profilesCache[WEAPON.id] = currentProfileSnapshot();
            syncRuntimeData();
            return;
        }
        pendingSaves = Math.max(0, pendingSaves - 1);
        if (data && data.scope === 'preset' && data.presetId) {
            delete dirtyPresets[data.presetId];
        }
        if (data && data.scope === 'profile') {
            delete dirtyProfiles[data.weaponId || WEAPON.id];
        }
        if (pendingSaves === 0) {
            if (saveBtn) saveBtn.disabled = false;
            lastSavedStatus = 'Guardado en Mongo - ' + (data && data.scope === 'preset' ? 'preset ' + (data.presetId || '') : 'perfil ' + (WEAPON.name || WEAPON.id));
            timelineStatus.innerText = lastSavedStatus;
        }
        profilesCache[WEAPON.id] = currentProfileSnapshot();
        syncRuntimeData();
    }

    function onServerError(data) {
        pendingSaves = 0;
        if (saveBtn) saveBtn.disabled = false;
        timelineStatus.innerText = 'FX: ' + (data && data.message ? data.message : 'no se pudo guardar');
    }

    function testInWorld() {
        syncRuntimeData();
        var effect = selectedEffect;
        var clipId = currentClip ? currentClip.id : '';
        var weaponId = WEAPON.id;
        var palette = { primary: WEAPON.palette.primary, accent: WEAPON.palette.accent };
        closeStudio();
        var skel = document.getElementById('skeleton-editor');
        if (skel) skel.style.display = 'none';
        if (editorToolbar) editorToolbar.style.display = 'none';
        if (coordHelper) coordHelper.style.display = 'none';

        var px = 0, py = 0, angle = 0, dir = 2;
        try {
            if (typeof player !== 'undefined' && player) {
                px = Number(player.worldX) || 0;
                py = Number(player.worldY) || 0;
                dir = Number(player.frameY) || 0;
                angle = window.AargonFxRuntime ? window.AargonFxRuntime.frameAngle(dir) : 0;
            }
        } catch (e) { }

        var world = window.AargonPixiWorld;
        if (!world || !effect) return;

        var played = false;
        if (window.AargonFxRuntime && typeof world.playWeaponFx === 'function') {
            // playWeaponFx resolves each effect's anchor (custom -> weapon tip -> default).
            played = world.playWeaponFx(weaponId, clipId, px, py, { angle: angle, dir: dir, palette: palette });
        }
        if (!played && typeof world.spawnFx === 'function') {
            var testOffset = resolvedAnchorOffset(effect.anchor || 'weaponTip', dir);
            world.spawnFx(effect, px + testOffset.x, py + testOffset.y, { angle: angle, palette: palette, weaponId: weaponId });
        }
    }

    function resolveColor(value) {
        return String(value)
            .replace(/\$primary/g, WEAPON.palette.primary)
            .replace(/\$accent/g, WEAPON.palette.accent);
    }

    // =====================================================
    // Pixi preview runtime
    // A small, real particle burst inside the FX preview.
    // It is still not the in-world weapon emitter.
    // =====================================================
    var studioOpen = false;
    var previewApp = null;
    var previewLayer = null;
    var previewInitPromise = null;
    var previewResizeHandler = null;
    var previewResizeObserver = null;
    var previewPixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    // =====================================================
    // Preview anchors (gizmos)
    // The preview is a transparent Pixi grid over the live world, so the real
    // player stays visible behind it. Anchor gizmos are offsets (world px,
    // scaled by the game zoom) from the player's on-screen origin and are
    // stored per weapon profile (WeaponFxProfile.anchors / anchorsLocked).
    // =====================================================
    var showGizmos = true;

    function gameViewInfo() {
        var canvas = document.getElementById('pixi-world-canvas');
        var rect = canvas ? canvas.getBoundingClientRect() : null;
        var cx, cy;
        if (rect && rect.width > 0 && rect.height > 0) {
            cx = rect.left + rect.width / 2;
            cy = rect.top + rect.height / 2;
        } else {
            cx = window.innerWidth / 2;
            cy = window.innerHeight / 2;
        }
        var zoom = 1;
        try {
            if (typeof zoomLevel !== 'undefined' && Number.isFinite(Number(zoomLevel)) && Number(zoomLevel) > 0) {
                zoom = Number(zoomLevel);
            }
        } catch (e) { }
        var dir = 2;
        try {
            if (typeof player !== 'undefined' && player && player.frameY !== undefined && player.frameY !== null) {
                dir = normalizeAnchorDir(player.frameY);
            }
        } catch (e) { }
        return { x: cx, y: cy, zoom: zoom, dir: dir };
    }

    // Host-local (preview padding box) pixel position of an anchor gizmo.
    // Non-custom anchors show the weapon's built-in point (muzzle tip for
    // weaponTip); custom anchors use the per-weapon saved offset.
    function anchorPreviewPoint(name, host) {
        host = host || document.getElementById('fx-preview');
        if (!host) return { x: 0, y: 0 };
        var rect = host.getBoundingClientRect();
        var left = rect.left + host.clientLeft;
        var top = rect.top + host.clientTop;
        var view = gameViewInfo();
        var a = resolvedAnchorOffset(name, view.dir);
        return {
            x: view.x - left + a.x * view.zoom,
            y: view.y - top + a.y * view.zoom
        };
    }

    function effectPreviewAngle(effect) {
        var type = String(effect && effect.type || '');
        if (type.indexOf('Melee') >= 0) return -Math.PI / 3;
        return 0;
    }

    // Effective spawn point inside the preview (anchor gizmo + rotated offset).
    function effectPreviewOrigin(effect) {
        var name = effect && effect.anchor ? effect.anchor : 'weaponTip';
        var pt = anchorPreviewPoint(name);
        var angle = effectPreviewAngle(effect);
        var ox = effectTuning(effect, 'offsetX');
        var oy = effectTuning(effect, 'offsetY');
        var ca = Math.cos(angle);
        var sa = Math.sin(angle);
        return {
            x: pt.x + ox * ca - oy * sa,
            y: pt.y + ox * sa + oy * ca,
            angle: angle
        };
    }

    function updatePreviewOverlay() {
        layoutPreviewAnchors();
    }

    function layoutPreviewAnchors() {
        var host = document.getElementById('fx-preview');
        if (!host) return;
        var effect = selectedEffect;
        root.querySelectorAll('.fx-anchor[data-fx-anchor]').forEach(function (el) {
            var name = el.getAttribute('data-fx-anchor');
            var pt = anchorPreviewPoint(name, host);
            el.style.left = pt.x.toFixed(1) + 'px';
            el.style.top = pt.y.toFixed(1) + 'px';
            el.classList.toggle('active', !!(effect && effect.anchor === name));
            el.classList.toggle('locked', anchorsLocked);
        });
        var originMarker = root.querySelector('.fx-origin');
        if (effect) {
            var origin = effectPreviewOrigin(effect);
            if (originMarker) {
                originMarker.style.left = origin.x.toFixed(1) + 'px';
                originMarker.style.top = origin.y.toFixed(1) + 'px';
                var moved = Math.abs(effectTuning(effect, 'offsetX')) + Math.abs(effectTuning(effect, 'offsetY')) > 0.001;
                originMarker.style.display = (moved && showGizmos) ? '' : 'none';
            }
        } else if (originMarker) {
            originMarker.style.display = 'none';
        }
        var hint = host.querySelector('.fx-preview-hint');
        if (hint) {
            var activeAnchor = effect ? (effect.anchor || 'weaponTip') : '';
            hint.innerText = effect
                ? 'Ancla: ' + activeAnchor + (anchorCustom && anchorCustom[activeAnchor] ? ' (custom)' : ' (base)')
                    + ' · offset (' + effectTuning(effect, 'offsetX') + ', ' + effectTuning(effect, 'offsetY') + ')'
                    + ' · spread ' + effectTuning(effect, 'spread') + '°'
                    + ' · size ×' + effectTuning(effect, 'scale')
                    + ' · ' + (anchorsLocked ? 'anclas fijas' : 'arrastra las anclas')
                : 'Preview Pixi · selecciona un efecto y pulsa Probar';
        }
    }

    function renderAnchorLockButton() {
        var btn = document.getElementById('fx-lock-anchors');
        if (!btn) return;
        btn.classList.toggle('active', anchorsLocked);
        btn.innerText = anchorsLocked ? '🔒 Anclas fijas' : '🔓 Mover anclas';
        btn.title = anchorsLocked
            ? 'Anclas bloqueadas: pulsa para poder moverlas'
            : 'Anclas editables: arrastra los círculos sobre tu personaje y pulsa para bloquearlas';
    }

    // Drop every custom anchor override for this weapon and fall back to the
    // weapon's built-in points (muzzle tip from weapon dirStats, default body offsets).
    function resetAnchors() {
        pushHistory('Restablecer anclas');
        weaponAnchors = normalizeAnchors(DEFAULT_ANCHORS);
        anchorCustom = normalizeAnchorsCustom(null);
        markProfileDirty();
        renderInspector();
        syncRuntimeData();
        layoutPreviewAnchors();
        timelineStatus.innerText = 'Anclas restablecidas a los puntos del arma · ' + WEAPON.name + ' · sin guardar';
    }

    // Drag any gizmo (when unlocked) to place it over the matching part of the
    // real player. Offsets are stored relative to the player origin, per weapon.
    function bindAnchorDrag() {
        root.querySelectorAll('.fx-anchor[data-fx-anchor]').forEach(function (el) {
            var name = el.getAttribute('data-fx-anchor');
            var drag = null;
            el.addEventListener('pointerdown', function (ev) {
                if (anchorsLocked) return;
                if (ev.button !== undefined && ev.button !== 0) return;
                var host = document.getElementById('fx-preview');
                if (!host) return;
                var rect = host.getBoundingClientRect();
                var left = rect.left + host.clientLeft;
                var top = rect.top + host.clientTop;
                var cur = anchorPreviewPoint(name, host);
                var view = gameViewInfo();
                pushHistory('Mover ancla: ' + name);
                drag = {
                    pointerId: ev.pointerId,
                    host: host,
                    grabDx: (ev.clientX - left) - cur.x,
                    grabDy: (ev.clientY - top) - cur.y,
                    playerX: view.x - left,
                    playerY: view.y - top,
                    zoom: view.zoom || 1,
                    dir: view.dir
                };
                try { el.setPointerCapture(ev.pointerId); } catch (e) { }
                el.classList.add('dragging');
                ev.preventDefault();
                ev.stopPropagation();
            });
            el.addEventListener('pointermove', function (ev) {
                if (!drag || ev.pointerId !== drag.pointerId) return;
                var host = drag.host;
                var rect = host.getBoundingClientRect();
                var left = rect.left + host.clientLeft;
                var top = rect.top + host.clientTop;
                var mx = ev.clientX - left;
                var my = ev.clientY - top;
                var rx = clampNumber((mx - drag.grabDx - drag.playerX) / drag.zoom, 0, -400, 400);
                var ry = clampNumber((my - drag.grabDy - drag.playerY) / drag.zoom, 0, -400, 400);
                // Store canonical (facing-right) offset; the preview/world apply
                // the facing transform on top, so drag lands where the pointer is.
                var canonical = inverseAnchorTransformDir(rx, ry, drag.dir, name);
                weaponAnchors[name] = {
                    x: Math.round(clampNumber(canonical.x, 0, -400, 400)),
                    y: Math.round(clampNumber(canonical.y, 0, -400, 400))
                };
                anchorCustom[name] = true;
                layoutPreviewAnchors();
                timelineStatus.innerText = 'Ancla ' + name + ' (' + Math.round(rx) + ', ' + Math.round(ry) + ') · ' + WEAPON.name + ' · sin guardar';
                ev.preventDefault();
            });
            function endDrag(ev) {
                if (!drag || (ev && ev.pointerId !== undefined && ev.pointerId !== drag.pointerId)) return;
                try { el.releasePointerCapture(drag.pointerId); } catch (e) { }
                el.classList.remove('dragging');
                drag = null;
                markProfileDirty();
                syncRuntimeData();
            }
            el.addEventListener('pointerup', endDrag);
            el.addEventListener('pointercancel', endDrag);
            el.addEventListener('lostpointercapture', endDrag);
        });
    }

    function loadPixiForPreview() {
        if (window.PIXI) {
            PIXI = window.PIXI;
            return Promise.resolve(PIXI);
        }
        return new Promise(function (resolve, reject) {
            var script = document.createElement('script');
            script.src = 'js/vendor/pixi.min.js?v=8';
            script.onload = function () {
                PIXI = window.PIXI || null;
                if (PIXI) {
                    resolve(PIXI);
                } else {
                    reject(new Error('PIXI cargó sin global'));
                }
            };
            script.onerror = function () { reject(new Error('No se pudo cargar Pixi')); };
            document.head.appendChild(script);
        });
    }

    function resizePreview() {
        if (!previewApp) return;
        var host = document.getElementById('fx-preview');
        if (!host) return;
        previewApp.renderer.resize(
            Math.max(1, host.clientWidth),
            Math.max(1, host.clientHeight)
        );
        updatePreviewOverlay();
    }

    function ensurePreview() {
        if (previewApp) return Promise.resolve(previewApp);
        if (previewInitPromise) return previewInitPromise;

        previewInitPromise = loadPixiForPreview().then(function () {
            var host = document.getElementById('fx-preview');
            if (!host) throw new Error('Preview no encontrado');

            var canvas = document.createElement('canvas');
            canvas.id = 'fx-preview-canvas';
            canvas.className = 'fx-preview-canvas';
            host.insertBefore(canvas, host.firstChild);

            var app = new PIXI.Application();
            return app.init({
                canvas: canvas,
                width: Math.max(1, host.clientWidth),
                height: Math.max(1, host.clientHeight),
                backgroundAlpha: 0,
                antialias: true,
                autoDensity: true,
                resolution: previewPixelRatio,
                preference: 'webgl',
                autoStart: false,
                sharedTicker: false
            }).then(function () {
                previewApp = app;
                previewLayer = new PIXI.Container();
                app.stage.addChild(previewLayer);
                app.ticker.add(updatePreviewParticles);
                previewResizeHandler = resizePreview;
                window.addEventListener('resize', previewResizeHandler);
                if (typeof ResizeObserver === 'function' && !previewResizeObserver) {
                    previewResizeObserver = new ResizeObserver(function () { resizePreview(); });
                    previewResizeObserver.observe(host);
                }
                resizePreview();

                if (studioOpen) {
                    app.ticker.start();
                } else {
                    app.ticker.stop();
                    if (app.canvas) app.canvas.style.display = 'none';
                }
                return app;
            });
        }).catch(function (error) {
            previewInitPromise = null;
            timelineStatus.innerText = 'Preview Pixi no disponible: ' + error.message;
            throw error;
        });

        return previewInitPromise;
    }

    function pausePreview() {
        if (!previewApp) return;
        previewApp.ticker.stop();
        if (previewApp.canvas) previewApp.canvas.style.display = 'none';
        if (previewLayer && window.AargonFxRuntime) {
            window.AargonFxRuntime.clear(previewLayer);
        }
    }

    function resumePreview() {
        ensurePreview().then(function (app) {
            if (!studioOpen) return;
            if (app.canvas) app.canvas.style.display = '';
            resizePreview();
            updatePreviewOverlay();
            app.ticker.start();
            if (selectedEffect) previewEffect(selectedEffect);
        }).catch(function () { });
    }

    function spawnBurst(effect) {
        if (!effect) return;
        ensurePreview().then(function (app) {
            if (!previewApp || !previewLayer || !window.AargonFxRuntime) return;
            var origin = effectPreviewOrigin(effect);
            window.AargonFxRuntime.spawn(previewLayer, effect, origin.x, origin.y, {
                palette: WEAPON.palette,
                weaponId: WEAPON.id,
                scale: 1.15,
                angle: origin.angle
            });
        }).catch(function () { });
    }

    function spawnPreviewTrail(effect) {
        if (!effect) return;
        ensurePreview().then(function (app) {
            if (!previewApp || !previewLayer || !window.AargonFxRuntime) return;
            var origin = effectPreviewOrigin(effect);
            window.AargonFxRuntime.spawnTrail(previewLayer, effect, origin.x, origin.y, {
                palette: WEAPON.palette,
                weaponId: WEAPON.id,
                scale: 0.85,
                angle: origin.angle,
                flash: false
            });
        }).catch(function () { });
    }

    function updatePreviewParticles(ticker) {
        if (!previewLayer || !window.AargonFxRuntime) return;
        window.AargonFxRuntime.update(previewLayer, Math.min(50, ticker.deltaMS));
    }

    function fireMarker(marker) {
        if (!marker) return;
        if (marker.track === 'sound') {
            if (window.AargonFxRuntime && typeof window.AargonFxRuntime.playSoundEvent === 'function') {
                window.AargonFxRuntime.playSoundEvent(WEAPON.id, marker, { volume: 0.4 });
            }
            return;
        }
        if (!marker.effectId) return;
        var effect = findEffect(marker.effectId);
        if (!effect) return;
        if (marker.track === 'trail') spawnPreviewTrail(effect);
        else spawnBurst(effect);
    }

    var previewDebounceTimer = 0;

    function previewEffect(effect) {
        if (!effect) return;
        if (previewDebounceTimer) {
            window.clearTimeout(previewDebounceTimer);
            previewDebounceTimer = 0;
        }
        // Each manual preview starts clean so repeated tuning does not pile up particles.
        if (previewLayer && window.AargonFxRuntime) {
            window.AargonFxRuntime.clear(previewLayer);
        }
        spawnBurst(effect);
        // A second burst makes the preview readable even for 0.15s effects.
        window.setTimeout(function () {
            if (studioOpen) spawnBurst(effect);
        }, 180);
    }

    // Debounced preview for live tuning changes (size/spread/offsets...).
    function schedulePreview(effect) {
        if (!effect || !studioOpen || libraryModalOpen) return;
        if (previewDebounceTimer) window.clearTimeout(previewDebounceTimer);
        previewDebounceTimer = window.setTimeout(function () {
            previewDebounceTimer = 0;
            if (studioOpen && selectedEffect === effect) previewEffect(effect);
        }, 110);
    }

    function emitRange(from, to) {
        markers.forEach(function (marker) {
            if (!marker) return;
            if (marker.frame < from || marker.frame >= to) return;
            var hasFx = !!marker.effectId || (marker.track === 'sound' && !!markerEffectName(marker));
            if (hasFx) fireMarker(marker);
        });
    }

    function pct(frame) {
        return (Math.max(0, Math.min(TOTAL_FRAMES, frame)) / TOTAL_FRAMES) * 100;
    }

    function renderRuler() {
        ruler.innerHTML = '';
        for (var f = 0; f <= TOTAL_FRAMES; f += 3) {
            var label = document.createElement('span');
            label.style.left = pct(f) + '%';
            label.innerText = f;
            ruler.appendChild(label);
        }
    }

    function renderEffectCard(effect, list) {
        var card = document.createElement('div');
        card.className = 'fx-preset-card' + (isOwn(effect) ? ' owned' : '')
            + (selectedEffect && selectedEffect.id === effect.id ? ' active' : '');
        card.setAttribute('data-fx-effect', effect.id);
        card.innerHTML = '<strong>' + effect.name + '<i class="fx-badge '
            + (isOwn(effect) ? 'own' : 'shared') + '" title="'
            + (isOwn(effect) ? 'Efecto propio de ' + WEAPON.name : 'Preset compartido de la biblioteca')
            + '">' + (isOwn(effect) ? 'Propio' : 'Base') + '</i></strong><span>' + effect.type + '</span>';
        card.onclick = function () {
            selectEffect(effect.id);
        };
        list.appendChild(card);
    }

    function escapeHtml(value) {
        return String(value === undefined || value === null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function effectCategoryName(effect) {
        var kind = (window.AargonFxRuntime && typeof window.AargonFxRuntime.textureKind === 'function')
            ? window.AargonFxRuntime.textureKind(effect && effect.texture)
            : 'spark';
        if (kind === 'smoke') return 'Humo';
        if (kind === 'ring') return 'Anillos';
        if (kind === 'slash') return 'Corte';
        return 'Chispas';
    }

    function effectMatchesSearch(effect, query) {
        var q = String(query || '').trim().toLowerCase();
        if (!q) return true;
        var hay = [
            effect.id, effect.name, effect.type, effect.texture,
            effectCategoryName(effect), effect.color, effect.baseId
        ].filter(Boolean).join(' ').toLowerCase();
        return hay.indexOf(q) !== -1;
    }

    function renderLibraryModal() {
        if (!libraryGrid) return;
        var cats = ['Todos'];
        var counts = { Todos: library.length };
        library.forEach(function (e) {
            var c = effectCategoryName(e);
            if (cats.indexOf(c) === -1) cats.push(c);
            counts[c] = (counts[c] || 0) + 1;
        });
        if (cats.indexOf(libraryModalCategory) === -1) libraryModalCategory = 'Todos';

        if (libraryCats) {
            libraryCats.innerHTML = '';
            cats.forEach(function (c) {
                var btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'fx-library-cat' + (c === libraryModalCategory ? ' active' : '');
                btn.innerText = c + ' (' + (counts[c] || 0) + ')';
                btn.onclick = function () {
                    libraryModalCategory = c;
                    renderLibraryModal();
                };
                libraryCats.appendChild(btn);
            });
        }

        var q = librarySearchInput ? librarySearchInput.value : '';
        var visible = library.filter(function (e) {
            if (libraryModalCategory !== 'Todos' && effectCategoryName(e) !== libraryModalCategory) return false;
            return effectMatchesSearch(e, q);
        });

        if (libraryModalCount) libraryModalCount.innerText = visible.length + ' / ' + library.length;
        libraryGrid.innerHTML = '';
        if (!visible.length) {
            var empty = document.createElement('div');
            empty.className = 'fx-library-empty';
            empty.innerText = 'Sin efectos para esta busqueda';
            libraryGrid.appendChild(empty);
            return;
        }
        visible.forEach(function (effect) {
            var isProc = /^proc_/i.test(String(effect.texture || ''));
            var card = document.createElement('button');
            card.type = 'button';
            card.className = 'fx-library-card' + (selectedEffect && selectedEffect.id === effect.id ? ' active' : '');
            card.innerHTML = '<strong>' + escapeHtml(effect.name || effect.id) + '</strong>'
                + '<div class="fx-library-badges">'
                + '<span class="fx-lib-badge cat">' + escapeHtml(effectCategoryName(effect)) + '</span>'
                + '<span class="fx-lib-badge ' + (isProc ? 'proc' : 'atlas') + '">' + (isProc ? 'Proc' : 'Atlas PNG') + '</span>'
                + '</div>'
                + '<span class="fx-lib-meta">' + escapeHtml(effect.type || 'Efecto') + '</span>'
                + '<span class="fx-lib-meta">' + escapeHtml(effect.texture || '') + ' · burst ' + escapeHtml(effect.burst) + '</span>';
            card.onclick = function () {
                selectEffect(effect.id);
                closeLibraryModal();
            };
            libraryGrid.appendChild(card);
        });
    }

    function openLibraryModal() {
        if (!libraryModal) return;
        closeMatrix();
        libraryModalOpen = true;
        if (libraryBackdrop) libraryBackdrop.style.display = 'block';
        libraryModal.style.display = 'flex';
        if (librarySearchInput) {
            librarySearchInput.value = '';
            try { librarySearchInput.focus(); } catch (e) { }
        }
        renderLibraryModal();
    }

    function closeLibraryModal() {
        libraryModalOpen = false;
        if (libraryBackdrop) libraryBackdrop.style.display = 'none';
        if (libraryModal) libraryModal.style.display = 'none';
    }

    function renderLists() {
        if (libraryCount) libraryCount.innerText = library.length;
        if (libraryModalOpen) renderLibraryModal();
        if (weaponList) {
            var weaponScroll = weaponList.scrollTop;
            weaponList.innerHTML = '';
            weaponEffects.forEach(function (effect) { renderEffectCard(effect, weaponList); });
            weaponList.scrollTop = weaponScroll;
        }
        if (ownedCount) ownedCount.innerText = weaponEffects.length;
    }

    function updateSwatches() {
        if (!selectedEffect) return;
        var resolved = resolveColor(selectedEffect.color);
        var swatches = root.querySelectorAll('.fx-color-row span');
        var parts = resolved.split('→');
        if (swatches[0]) swatches[0].style.background = (parts[0] || '#ffffff').trim();
        if (swatches[1]) swatches[1].style.background = (parts[1] || parts[0] || '#ffb347').trim();
    }

    function updateAssignButton() {
        if (assignTarget) {
            assignTarget.innerText = selectedMarker
                ? 'Evento: ' + currentClip.name + ' · f' + selectedMarker.frame
                : 'Evento: ninguno';
        }
        if (markerEffectLine) {
            var assigned = selectedMarker ? markerEffectName(selectedMarker) : '';
            if (selectedMarker && selectedMarker.track === 'sound') {
                markerEffectLine.innerText = assigned ? 'Sonido: ' + assigned : 'Sonido: —';
            } else {
                markerEffectLine.innerText = assigned ? 'Asignado: ' + assigned : 'Asignado: —';
            }
        }
        if (!assignBtn) return;
        assignBtn.disabled = !(selectedMarker && selectedEffect && selectedMarker.track !== 'sound');
        assignBtn.title = selectedMarker
            ? (selectedMarker.track === 'sound'
                ? 'Los markers de sonido usan Sound id'
                : 'Asignar a ' + currentClip.name + ' · frame ' + selectedMarker.frame)
            : 'Selecciona un evento en la timeline';
    }

    // Avoid stomping the field the user is currently typing in.
    function setInspectorValue(el, value) {
        if (!el) return;
        if (document.activeElement === el && el.type !== 'checkbox') return;
        var next = String(value === undefined || value === null ? '' : value);
        if (el.value !== next) el.value = next;
    }

    function renderInspector() {
        if (!selectedEffect) return;

        var own = isOwn(selectedEffect);
        if (inspector.name) inspector.name.value = selectedEffect.name;
        if (effectBase) effectBase.value = own ? (selectedEffect.baseId || '—') : 'Biblioteca compartida';
        if (effectBadge) {
            effectBadge.className = 'fx-badge ' + (own ? 'own' : 'shared');
            effectBadge.innerText = own ? 'Propio' : 'Compartido';
        }
        if (effectOwner) effectOwner.innerText = own ? WEAPON.name : 'Biblioteca';

        if (inspector.anchor) inspector.anchor.value = selectedEffect.anchor;
        if (inspector.texture) inspector.texture.value = selectedEffect.texture;
        if (inspector.blend) inspector.blend.value = selectedEffect.blend;
        setInspectorValue(inspector.burst, Math.max(1, Math.min(120, Math.round(clampNumber(selectedEffect.burst, 8, 0, 120)))));
        setInspectorValue(inspector.gravity, Math.round(clampNumber(selectedEffect.gravity, 0, -500, 500)));
        setInspectorValue(inspector.life, selectedEffect.life || '');
        setInspectorValue(inspector.speed, selectedEffect.speed || '');
        setInspectorValue(inspector.color, selectedEffect.color || '');
        TUNING_KEYS.forEach(function (key) {
            if (key === 'flash') {
                if (inspector.flash) inspector.flash.checked = effectTuning(selectedEffect, 'flash');
                return;
            }
            setInspectorValue(inspector[key], effectTuning(selectedEffect, key));
        });

        updateSwatches();
        renderLists();
        updatePreviewOverlay();

        if (duplicateBtn) {
            duplicateBtn.disabled = !selectedEffect.shared;
            duplicateBtn.title = selectedEffect.shared
                ? 'Crea una copia independiente para ' + WEAPON.name
                : 'Ya es un efecto propio de ' + WEAPON.name;
        }

        if (effectNote) {
            effectNote.innerText = own
                ? 'Efecto propio de ' + WEAPON.name + '. Los cambios solo afectan a esta arma. Guarda para persistir en Mongo.'
                : 'Preset compartido. Los cambios afectan a todas las armas que lo usan. Guarda para persistir en Mongo.';
        }

        updateAssignButton();
    }

    function selectEffect(id, opts) {
        var effect = findEffect(id);
        if (!effect) return;
        selectedEffect = effect;
        renderInspector();
        if (!opts || !opts.quiet) {
            timelineStatus.innerText = 'Efecto: ' + effect.name + ' · '
                + (isOwn(effect) ? 'propio de ' + WEAPON.name : 'compartido');
            if (studioOpen) previewEffect(effect);
        }
    }

    function renderClipOptions() {
        if (!clipSelect) return;
        clipSelect.innerHTML = '';
        clips.forEach(function (clip) {
            var opt = document.createElement('option');
            opt.value = clip.id;
            opt.innerText = clip.name;
            clipSelect.appendChild(opt);
        });
        clipSelect.value = currentClip.id;
    }

    function renderClipMeta() {
        if (clipMeta) clipMeta.innerText = currentClip.frames + 'f · ' + currentClip.fps + ' fps';
    }

    function renderClipEditor() {
        if (!currentClip) return;
        if (clipNameEdit) clipNameEdit.value = currentClip.name || '';
        if (clipFramesEdit) clipFramesEdit.value = currentClip.frames;
        if (clipFpsEdit) clipFpsEdit.value = currentClip.fps;
        if (clipDeleteBtn) clipDeleteBtn.disabled = clips.length <= 1;
    }

    function renderMarkerEditor() {
        if (markerEditInfo) {
            markerEditInfo.innerText = selectedMarker
                ? 'Marker: ' + (selectedMarker.label || 'Event') + ' - f' + selectedMarker.frame
                : 'Marker: -';
        }
        if (!markerFrameInput || !markerLabelInput || !markerTrackSelect) return;
        var has = !!selectedMarker;
        markerFrameInput.disabled = !has;
        markerLabelInput.disabled = !has;
        markerTrackSelect.disabled = !has;
        if (markerSoundInput) markerSoundInput.disabled = !has || selectedMarker.track !== 'sound';
        if (markerApplyBtn) markerApplyBtn.disabled = !has;
        if (markerDeleteBtn) markerDeleteBtn.disabled = !has;
        if (!has) {
            markerFrameInput.value = '';
            markerLabelInput.value = '';
            if (markerSoundInput) markerSoundInput.value = '';
            markerTrackSelect.value = 'emitter';
            return;
        }
        markerFrameInput.max = String(Math.max(0, TOTAL_FRAMES));
        markerFrameInput.value = String(selectedMarker.frame);
        markerLabelInput.value = selectedMarker.label || '';
        markerTrackSelect.value = ['emitter', 'trail', 'sound'].indexOf(selectedMarker.track) >= 0
            ? selectedMarker.track : 'emitter';
        if (markerSoundInput) {
            markerSoundInput.value = selectedMarker.track === 'sound' ? (markerEffectName(selectedMarker) || '') : '';
        }
    }

    function updateTrackCounts() {
        var events = (currentClip && Array.isArray(currentClip.events)) ? currentClip.events : [];
        if (countEvents) countEvents.innerText = events.length;
        if (countEmitters) countEmitters.innerText = events.filter(function (e) { return e && e.track === 'emitter'; }).length;
        if (countTrails) countTrails.innerText = events.filter(function (e) { return e && e.track === 'trail'; }).length;
    }

    function selectClip(id, opts) {
        var clip = clips.find(function (c) { return c.id === id; });
        if (!clip) return;

        currentClip = clip;
        if (!Array.isArray(clip.events)) clip.events = [];
        markers = clip.events;
        TOTAL_FRAMES = clip.frames;
        selectedMarker = null;
        currentFrame = 0;

        if (clipSelect) clipSelect.value = clip.id;
        updateTrackCounts();

        renderRuler();
        renderMarkers();
        renderClipMeta();
        renderClipEditor();
        updatePlayhead();
        updateAssignButton();

        if (!opts || !opts.quiet) {
            timelineStatus.innerText = 'Clip: ' + clip.name + ' · ' + clip.frames + 'f';
        }
    }

    function applyClipEdit() {
        if (!currentClip) return;
        var name = clipNameEdit ? String(clipNameEdit.value || '').trim().slice(0, 80) : currentClip.name;
        var frames = clipFramesEdit ? Math.round(Number(clipFramesEdit.value)) : currentClip.frames;
        var fps = clipFpsEdit ? Number(clipFpsEdit.value) : currentClip.fps;
        if (!Number.isFinite(frames)) frames = currentClip.frames;
        if (!Number.isFinite(fps)) fps = currentClip.fps;
        frames = Math.max(1, Math.min(240, frames));
        fps = Math.max(1, Math.min(120, fps));
        pushHistory('Editar clip');

        currentClip.name = name || currentClip.id;
        currentClip.frames = frames;
        currentClip.fps = fps;
        TOTAL_FRAMES = frames;
        if (!Array.isArray(currentClip.events)) currentClip.events = [];
        currentClip.events.forEach(function (ev) {
            if (ev) ev.frame = Math.max(0, Math.min(frames, Number(ev.frame) || 0));
        });
        markers = currentClip.events;

        renderClipOptions();
        renderRuler();
        renderMarkers();
        renderClipMeta();
        renderClipEditor();
        updatePlayhead();
        updateTrackCounts();
        markProfileDirty();
        syncRuntimeData();
        timelineStatus.innerText = 'Clip actualizado: ' + currentClip.name + ' - ' + frames + 'f - ' + fps + ' fps - sin guardar';
    }

    function clearCurrentClipFx() {
        if (!currentClip) return;
        if (!Array.isArray(currentClip.events)) currentClip.events = [];
        var hasFx = currentClip.events.some(function (ev) {
            return ev && (ev.effectId || ev.soundId);
        });
        if (!hasFx) {
            timelineStatus.innerText = 'El clip no tiene FX asignados';
            return;
        }
        pushHistory('Quitar FX del clip');
        currentClip.events.forEach(function (ev) {
            if (!ev) return;
            delete ev.effectId;
            delete ev.soundId;
        });
        markers = currentClip.events;
        selectedMarker = null;
        renderMarkers();
        updateTrackCounts();
        updateAssignButton();
        markProfileDirty();
        syncRuntimeData();
        timelineStatus.innerText = 'FX quitados de ' + currentClip.name + ' - sin guardar';
    }

    function addClip() {
        pushHistory('Nuevo clip');
        var id;
        do {
            id = 'clip_' + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36);
        } while (clips.some(function (c) { return c.id === id; }));
        var clip = { id: id.slice(0, 64), name: 'Nuevo clip', frames: 12, fps: 12, events: [] };
        clips.push(clip);
        currentClip = clip;
        renderClipOptions();
        selectClip(clip.id, { quiet: true });
        markProfileDirty();
        syncRuntimeData();
        timelineStatus.innerText = 'Nuevo clip: ' + clip.name + ' - sin guardar';
    }

    function deleteCurrentClip() {
        if (clips.length <= 1) {
            timelineStatus.innerText = 'No puedes borrar el ultimo clip';
            return;
        }
        var id = currentClip.id;
        var idx = clips.findIndex(function (c) { return c.id === id; });
        if (idx === -1) return;
        pushHistory('Borrar clip');
        clips.splice(idx, 1);
        var next = clips[Math.min(idx, clips.length - 1)];
        currentClip = next;
        renderClipOptions();
        selectClip(next.id, { quiet: true });
        markProfileDirty();
        syncRuntimeData();
        timelineStatus.innerText = 'Clip eliminado: ' + id + ' - sin guardar';
    }

    function markerEffectName(marker) {
        if (!marker) return '';
        if (marker.track === 'sound') {
            if (window.AargonFxRuntime && typeof window.AargonFxRuntime.soundIdForMarker === 'function') {
                return window.AargonFxRuntime.soundIdForMarker(marker) || '';
            }
            return marker.soundId || '';
        }
        if (!marker.effectId) return '';
        var effect = findEffect(marker.effectId);
        if (!effect) return marker.effectId;
        return effect.name;
    }

    function renderMarkers() {
        ['emitter', 'trail', 'sound'].forEach(function (track) {
            var lane = document.getElementById('fx-track-' + track);
            if (lane) lane.innerHTML = '';
        });

        markers.forEach(function (marker) {
            var lane = document.getElementById('fx-track-' + marker.track);
            if (!lane) return;
            var el = document.createElement('button');
            var effectName = markerEffectName(marker);
            var hasEffect = !!effectName;
            el.type = 'button';
            el.className = 'fx-marker' + (hasEffect ? ' has-effect' : '')
                + (selectedMarker === marker ? ' active' : '')
                + (marker.frame <= 0 ? ' at-start' : '')
                + (marker.frame >= TOTAL_FRAMES ? ' at-end' : '');
            el.style.left = pct(marker.frame) + '%';
            el.innerHTML = '<span class="fx-marker-label">' + marker.label + '</span>'
                + (hasEffect ? '<span class="fx-marker-fx">' + effectName + '</span>' : '');
            el.title = marker.label + ' · frame ' + marker.frame + (effectName ? ' → ' + effectName : '');
            el.onclick = function () {
                selectedMarker = marker;
                currentFrame = marker.frame;
                updatePlayhead();
                renderMarkers();
                updateAssignButton();
                timelineStatus.innerText = marker.label + ' · f' + marker.frame
                    + (effectName ? ' → ' + effectName : ' · sin efecto');
            };
            lane.appendChild(el);
        });
        renderMarkerEditor();
    }

    function applyMarkerEdit() {
        if (!selectedMarker) {
            timelineStatus.innerText = 'Selecciona un marker en la timeline';
            return;
        }
        var frame = markerFrameInput ? Math.round(Number(markerFrameInput.value)) : selectedMarker.frame;
        if (!Number.isFinite(frame)) frame = selectedMarker.frame;
        frame = Math.max(0, Math.min(TOTAL_FRAMES, frame));
        var label = markerLabelInput ? String(markerLabelInput.value || '').trim().slice(0, 60) : selectedMarker.label;
        var track = markerTrackSelect ? markerTrackSelect.value : selectedMarker.track;
        if (['emitter', 'trail', 'sound'].indexOf(track) === -1) track = 'emitter';
        var soundId = markerSoundInput ? String(markerSoundInput.value || '').trim().slice(0, 120) : '';
        pushHistory('Editar marker');

        selectedMarker.frame = frame;
        selectedMarker.label = label || 'Event';
        selectedMarker.track = track;
        if (track === 'sound') {
            delete selectedMarker.effectId;
            if (soundId) selectedMarker.soundId = soundId;
            else delete selectedMarker.soundId;
        } else if (soundId) {
            selectedMarker.soundId = soundId;
        }
        currentFrame = frame;
        renderMarkers();
        updatePlayhead();
        updateTrackCounts();
        updateAssignButton();
        markProfileDirty();
        syncRuntimeData();
        timelineStatus.innerText = 'Marker: ' + selectedMarker.label + ' - f' + frame
            + (track === 'sound' && soundId ? ' (sound: ' + soundId + ')' : ' (' + track + ')') + ' - sin guardar';
    }

    function addMarker() {
        if (!currentClip) return;
        pushHistory('Anadir marker');
        if (!Array.isArray(currentClip.events)) currentClip.events = [];
        markers = currentClip.events;
        var frame = Math.max(0, Math.min(TOTAL_FRAMES, Math.floor(Number(currentFrame) || 0)));
        var marker = { frame: frame, label: 'Event', track: 'emitter' };
        markers.push(marker);
        selectedMarker = marker;
        currentFrame = frame;
        renderMarkers();
        updatePlayhead();
        updateTrackCounts();
        updateAssignButton();
        markProfileDirty();
        syncRuntimeData();
        timelineStatus.innerText = 'Marker anadido en f' + frame + ' - sin guardar';
    }

    function deleteSelectedMarker() {
        if (!selectedMarker || !currentClip) {
            timelineStatus.innerText = 'Selecciona un marker para borrarlo';
            return;
        }
        if (!Array.isArray(currentClip.events)) return;
        var idx = currentClip.events.indexOf(selectedMarker);
        if (idx === -1) return;
        var label = selectedMarker.label || 'Event';
        pushHistory('Borrar marker');
        currentClip.events.splice(idx, 1);
        markers = currentClip.events;
        selectedMarker = null;
        renderMarkers();
        updateTrackCounts();
        updateAssignButton();
        markProfileDirty();
        syncRuntimeData();
        timelineStatus.innerText = 'Marker eliminado: ' + label + ' - sin guardar';
    }

    function unassignSelectedMarker() {
        if (!selectedMarker) {
            timelineStatus.innerText = 'Selecciona un evento en la timeline';
            return;
        }
        if (!selectedMarker.effectId && !selectedMarker.soundId) {
            timelineStatus.innerText = 'El evento no tiene FX asignado';
            return;
        }
        pushHistory('Quitar fx del evento');
        var label = selectedMarker.label || 'Event';
        var frame = selectedMarker.frame;
        delete selectedMarker.effectId;
        delete selectedMarker.soundId;
        renderMarkers();
        updateAssignButton();
        markProfileDirty();
        syncRuntimeData();
        timelineStatus.innerText = 'Evento limpiado: ' + label + ' - f' + frame + ' - sin guardar';
    }

    function assignSelectedEffect() {
        if (!selectedMarker) {
            timelineStatus.innerText = 'Selecciona un evento en la timeline';
            return;
        }
        if (selectedMarker.track === 'sound') {
            timelineStatus.innerText = 'Los markers de sonido usan Sound id';
            return;
        }
        if (!selectedEffect) return;

        pushHistory('Asignar efecto');
        selectedMarker.effectId = selectedEffect.id;
        renderMarkers();
        updateAssignButton();
        markProfileDirty();
        syncRuntimeData();
        timelineStatus.innerText = 'Asignado ' + selectedEffect.name + ' a '
            + currentClip.name + ' - f' + selectedMarker.frame + ' - sin guardar';
        if (studioOpen) previewEffect(selectedEffect);
    }

    function duplicateSelectedEffect() {
        if (!selectedEffect || !selectedEffect.shared) {
            timelineStatus.innerText = 'Selecciona un preset de la biblioteca para duplicarlo';
            return;
        }

        pushHistory('Duplicar efecto');
        var copy = {};
        Object.keys(selectedEffect).forEach(function (key) { copy[key] = selectedEffect[key]; });
        copy.id = 'wfx_' + Date.now().toString(36) + '_' + Math.floor(Math.random() * 1000);
        copy.name = selectedEffect.name + ' (propio)';
        copy.baseId = selectedEffect.id;
        copy.shared = false;
        weaponEffects.push(copy);

        selectEffect(copy.id, { quiet: true });
        markProfileDirty();
        syncRuntimeData();
        timelineStatus.innerText = 'Creado efecto propio: ' + copy.name + ' - sin guardar';
        if (studioOpen) previewEffect(copy);
    }

    function syncPalette() {
        pushHistory('Editar paleta', { key: 'palette:' + WEAPON.id });
        if (palettePrimary) WEAPON.palette.primary = palettePrimary.value;
        if (paletteAccent) WEAPON.palette.accent = paletteAccent.value;
        if (selectedEffect) updateSwatches();
        markProfileDirty();
        syncRuntimeData();
        timelineStatus.innerText = 'Paleta de ' + WEAPON.name + ' actualizada - sin guardar';
    }

    function useWeaponPalette() {
        if (!selectedEffect) return;
        pushHistory('Usar paleta');
        selectedEffect.color = '$primary → $accent';
        markEffectDirty(selectedEffect);
        renderInspector();
        syncRuntimeData();
        timelineStatus.innerText = 'Color vinculado a la paleta de ' + WEAPON.name + ' - sin guardar';
        if (studioOpen) previewEffect(selectedEffect);
    }

    function defaultClipForColumn(colKey) {
        var map = {
            idle: 'idle', walk: 'walk', run: 'run', aim: 'aim', shoot: 'shoot',
            reload: 'reload', melee: 'melee', hit: 'hit', death: 'death', emote: 'emote_dance'
        };
        var wanted = map[colKey] || colKey;
        return clips.find(function (c) { return c.id === wanted; })
            || clips.find(function (c) { return c.id === colKey; })
            || clips[0] || null;
    }

    function fillMatrixClipOptions() {
        if (!matrixClipSelect) return;
        var current = matrixClipSelect.value;
        matrixClipSelect.innerHTML = '';
        clips.forEach(function (c) {
            var opt = document.createElement('option');
            opt.value = c.id;
            opt.innerText = c.name + ' (' + c.id + ')';
            matrixClipSelect.appendChild(opt);
        });
        if (current && clips.some(function (c) { return c.id === current; })) {
            matrixClipSelect.value = current;
        }
    }

    function renderMatrix() {
        if (!matrixTable) return;
        matrixTable.innerHTML = '';
        if (!stanceMatrix || !Array.isArray(stanceMatrix.columns) || !Array.isArray(stanceMatrix.rows)) {
            matrixTable.innerText = 'Sin matriz para este perfil';
            return;
        }

        var table = document.createElement('table');
        var thead = document.createElement('thead');
        var headRow = document.createElement('tr');
        var corner = document.createElement('th');
        corner.className = 'fx-matrix-corner';
        corner.innerText = 'Stance';
        headRow.appendChild(corner);

        stanceMatrix.columns.forEach(function (col) {
            var th = document.createElement('th');
            th.innerText = col.label;
            headRow.appendChild(th);
        });
        thead.appendChild(headRow);
        table.appendChild(thead);

        var tbody = document.createElement('tbody');
        stanceMatrix.rows.forEach(function (row, rowIndex) {
            var tr = document.createElement('tr');
            if (row.name === (WEAPON.stanceRow || 'Pistola')) tr.className = 'fx-matrix-row-active';
            var label = document.createElement('th');
            label.className = 'fx-matrix-row-label';
            label.innerText = row.name;
            tr.appendChild(label);

            stanceMatrix.columns.forEach(function (col) {
                var td = document.createElement('td');
                var cell = row.cells ? row.cells[col.key] : null;
                var state = cell ? cell[0] : 'empty';
                var clipId = cell ? cell[1] : null;
                var selected = selectedMatrixCell
                    && selectedMatrixCell.rowIndex === rowIndex
                    && selectedMatrixCell.colKey === col.key;
                var btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'fx-matrix-cell ' + state
                    + (clipId === currentClip.id ? ' current' : '')
                    + (selected ? ' selected' : '');
                btn.title = row.name + ' - ' + col.label + ' - ' + (state === 'empty' ? 'vacio' : state)
                    + (clipId ? ' (' + clipId + ')' : '');
                btn.onclick = function () {
                    selectMatrixCell(rowIndex, col.key);
                };
                btn.ondblclick = function () {
                    if (!clipId) return;
                    closeMatrix();
                    selectClip(clipId);
                    timelineStatus.innerText = row.name + ' - ' + col.label;
                };
                td.appendChild(btn);
                tr.appendChild(td);
            });
            tbody.appendChild(tr);
        });
        table.appendChild(tbody);
        matrixTable.appendChild(table);
    }

    function selectMatrixCell(rowIndex, colKey) {
        if (!stanceMatrix || !Array.isArray(stanceMatrix.rows)) return;
        var row = stanceMatrix.rows[rowIndex];
        if (!row) return;
        selectedMatrixCell = { rowIndex: rowIndex, colKey: colKey };
        var colLabel = colKey;
        (stanceMatrix.columns || []).forEach(function (c) { if (c.key === colKey) colLabel = c.label; });
        var cell = row.cells ? row.cells[colKey] : null;
        var state = cell ? cell[0] : 'empty';
        var clipId = cell ? cell[1] : null;
        if (matrixCellLabel) matrixCellLabel.innerText = row.name + ' - ' + colLabel;
        fillMatrixClipOptions();
        if (matrixStateSelect) {
            matrixStateSelect.value = ['inherited', 'override', 'empty'].indexOf(state) >= 0 ? state : 'empty';
        }
        if (matrixClipSelect) {
            if (clipId && clips.some(function (c) { return c.id === clipId; })) matrixClipSelect.value = clipId;
            else {
                var def = defaultClipForColumn(colKey);
                if (def) matrixClipSelect.value = def.id;
            }
            matrixClipSelect.disabled = state === 'empty';
        }
        if (matrixOpenClipBtn) matrixOpenClipBtn.disabled = !clipId;
        renderMatrix();
    }

    function applyMatrixCell() {
        if (!selectedMatrixCell) {
            timelineStatus.innerText = 'Selecciona una celda de la matriz';
            return;
        }
        var row = stanceMatrix && stanceMatrix.rows ? stanceMatrix.rows[selectedMatrixCell.rowIndex] : null;
        if (!row) return;
        if (!row.cells || typeof row.cells !== 'object') row.cells = {};
        var colKey = selectedMatrixCell.colKey;
        var state = matrixStateSelect ? matrixStateSelect.value : 'inherited';
        if (state !== 'inherited' && state !== 'override' && state !== 'empty') state = 'empty';
        var clipId = matrixClipSelect ? matrixClipSelect.value : '';
        var nextCell;
        if (state === 'empty') {
            nextCell = ['empty', null];
        } else {
            if (!clipId) {
                var def = defaultClipForColumn(colKey);
                clipId = def ? def.id : '';
            }
            if (!clipId || !clips.some(function (c) { return c.id === clipId; })) {
                timelineStatus.innerText = 'Crea un clip antes de asignarlo';
                return;
            }
            nextCell = [state, clipId];
        }
        pushHistory('Editar matriz');
        row.cells[colKey] = nextCell;
        markProfileDirty();
        syncRuntimeData();
        renderMatrix();
        timelineStatus.innerText = 'Matriz: ' + row.name + ' - ' + colKey + ' = ' + row.cells[colKey][0]
            + (row.cells[colKey][1] ? ' (' + row.cells[colKey][1] + ')' : '') + ' - sin guardar';
    }

    function openMatrixClip() {
        if (!selectedMatrixCell || !stanceMatrix || !stanceMatrix.rows) return;
        var row = stanceMatrix.rows[selectedMatrixCell.rowIndex];
        var cell = row && row.cells ? row.cells[selectedMatrixCell.colKey] : null;
        var clipId = cell ? cell[1] : null;
        if (!clipId) return;
        closeMatrix();
        selectClip(clipId);
        timelineStatus.innerText = 'Clip: ' + currentClip.name + ' - desde matriz';
    }

    function openMatrix() {
        if (!stanceMatrix || !Array.isArray(stanceMatrix.rows)) {
            timelineStatus.innerText = 'Sin matriz para este perfil';
            return;
        }
        closeLibraryModal();
        selectedMatrixCell = null;
        if (matrixCellLabel) matrixCellLabel.innerText = 'Fila activa: ' + (WEAPON.stanceRow || 'Pistola');
        fillMatrixClipOptions();
        if (matrixClipSelect) matrixClipSelect.disabled = true;
        if (matrixOpenClipBtn) matrixOpenClipBtn.disabled = true;
        renderMatrix();
        if (matrixBackdrop) matrixBackdrop.style.display = 'block';
        if (matrixPanel) matrixPanel.style.display = 'flex';
    }

    function closeMatrix() {
        if (matrixBackdrop) matrixBackdrop.style.display = 'none';
        if (matrixPanel) matrixPanel.style.display = 'none';
    }

    function updatePlayhead() {
        var value = pct(currentFrame);
        playhead.style.left = value + '%';
        frameLabel.innerText = 'F ' + Math.floor(currentFrame) + ' / ' + TOTAL_FRAMES;
    }

    function tick(now) {
        if (!playing) return;
        if (!lastTime) lastTime = now;
        var dt = Math.min(0.1, (now - lastTime) / 1000);
        lastTime = now;

        var previousFrame = currentFrame;
        currentFrame += dt * currentClip.fps * speed;

        if (currentFrame >= TOTAL_FRAMES) {
            emitRange(previousFrame, TOTAL_FRAMES + 0.0001);
            if (loop) {
                currentFrame = 0;
                emitRange(-0.0001, 0.0001);
            } else {
                currentFrame = TOTAL_FRAMES;
                playing = false;
                playBtn.innerText = '▶';
                playBtn.classList.remove('active');
            }
        } else {
            emitRange(previousFrame, currentFrame);
        }
        updatePlayhead();
        rafId = requestAnimationFrame(tick);
    }

    function setPlaying(next) {
        playing = next;
        lastTime = 0;
        playBtn.innerText = playing ? 'II' : '▶';
        playBtn.classList.toggle('active', playing);
        if (rafId) cancelAnimationFrame(rafId);
        rafId = 0;
        if (playing) rafId = requestAnimationFrame(tick);
    }

    var skelEditor = document.getElementById('skeleton-editor');
    var editorToolbar = document.getElementById('editor-toolbar');
    var coordHelper = document.getElementById('coord-helper');
    var prevToolbarDisplay = null;
    var prevCoordDisplay = null;

    function openStudio() {
        if (skelEditor) skelEditor.style.display = 'none';
        if (editorToolbar) {
            prevToolbarDisplay = editorToolbar.style.display;
            editorToolbar.style.display = 'none';
        }
        if (coordHelper) {
            prevCoordDisplay = coordHelper.style.display;
            coordHelper.style.display = 'none';
        }
        studioOpen = true;
        root.style.display = 'block';
        closeMatrix();
        closeLibraryModal();
        lastObservedEquippedWeapon = getPlayerEquippedWeapon();
        syncStudioWeaponWithPlayer();
        renderLists();
        renderClipMeta();
        updatePlayhead();
        updateAssignButton();
        var initialEffect = selectedEffect || weaponEffects[0] || library[0];
        if (initialEffect) selectEffect(initialEffect.id, { quiet: true });
        var previewHost = document.getElementById('fx-preview');
        if (previewHost) previewHost.classList.toggle('gizmos-off', !showGizmos);
        renderAnchorLockButton();
        updatePreviewOverlay();
        resumePreview();
    }

    function closeStudio() {
        studioOpen = false;
        setPlaying(false);
        closeMatrix();
        closeLibraryModal();
        pausePreview();
        root.style.display = 'none';
        if (skelEditor) skelEditor.style.display = 'flex';
        if (editorToolbar) editorToolbar.style.display = prevToolbarDisplay || '';
        if (coordHelper) coordHelper.style.display = prevCoordDisplay || '';
    }

    // Header button in the Gani editor.
    var openBtn = document.getElementById('btn-open-fx-studio');
    if (openBtn) openBtn.addEventListener('click', openStudio);

    playBtn.onclick = function () { setPlaying(!playing); };
    loopBtn.onclick = function () {
        loop = !loop;
        loopBtn.classList.toggle('active', loop);
    };
    slowBtn.onclick = function () {
        speed = speed === 1 ? 0.5 : (speed === 0.5 ? 0.25 : 1);
        slowBtn.innerText = speed + '×';
    };
    gizmosBtn.onclick = function () {
        showGizmos = gizmosBtn.classList.toggle('active');
        showGizmos = !!showGizmos;
        var host = document.getElementById('fx-preview');
        if (host) host.classList.toggle('gizmos-off', !showGizmos);
        updatePreviewOverlay();
    };
    var lockAnchorsBtn = document.getElementById('fx-lock-anchors');
    if (lockAnchorsBtn) lockAnchorsBtn.onclick = function () {
        pushHistory(anchorsLocked ? 'Desbloquear anclas' : 'Bloquear anclas');
        anchorsLocked = !anchorsLocked;
        renderAnchorLockButton();
        layoutPreviewAnchors();
        markProfileDirty();
        syncRuntimeData();
        timelineStatus.innerText = (anchorsLocked ? 'Anclas fijadas' : 'Anclas editables: arrastra los círculos')
            + ' · ' + WEAPON.name + ' · sin guardar';
    };
    var resetAnchorsBtn = document.getElementById('fx-reset-anchors');
    if (resetAnchorsBtn) resetAnchorsBtn.onclick = resetAnchors;
    saveBtn.onclick = saveStudio;
    testBtn.onclick = testInWorld;
    closeBtn.onclick = closeStudio;
    if (undoBtn) undoBtn.onclick = undoFx;
    if (redoBtn) redoBtn.onclick = redoFx;

    if (clipSelect) {
        clipSelect.addEventListener('change', function () {
            selectClip(clipSelect.value);
        });
    }
    if (openMatrixBtn) openMatrixBtn.onclick = openMatrix;
    if (closeMatrixBtn) closeMatrixBtn.onclick = closeMatrix;
    if (matrixBackdrop) matrixBackdrop.onclick = closeMatrix;
    if (libraryOpenBtn) libraryOpenBtn.onclick = openLibraryModal;
    if (libraryCloseBtn) libraryCloseBtn.onclick = closeLibraryModal;
    if (libraryBackdrop) libraryBackdrop.onclick = closeLibraryModal;
    if (librarySearchInput) librarySearchInput.addEventListener('input', function () {
        if (libraryModalOpen) renderLibraryModal();
    });
    if (testEffectBtn) testEffectBtn.onclick = function () {
        if (!selectedEffect) return;
        previewEffect(selectedEffect);
        timelineStatus.innerText = 'Preview: ' + selectedEffect.name;
    };
    if (duplicateBtn) duplicateBtn.onclick = duplicateSelectedEffect;
    if (newEffectBtn) newEffectBtn.onclick = createNewEffect;
    if (deleteEffectBtn) deleteEffectBtn.onclick = deleteSelectedEffect;
    if (newPresetBtn) newPresetBtn.onclick = createNewPreset;
    if (deletePresetBtn) deletePresetBtn.onclick = deleteSelectedPreset;
    if (clipApplyBtn) clipApplyBtn.onclick = applyClipEdit;
    if (clipAddBtn) clipAddBtn.onclick = addClip;
    if (clipDeleteBtn) clipDeleteBtn.onclick = deleteCurrentClip;
    if (clipClearFxBtn) clipClearFxBtn.onclick = clearCurrentClipFx;
    if (unassignBtn) unassignBtn.onclick = unassignSelectedMarker;
    if (markerApplyBtn) markerApplyBtn.onclick = applyMarkerEdit;
    if (markerTrackSelect) markerTrackSelect.addEventListener('change', function () {
        if (markerSoundInput) markerSoundInput.disabled = markerTrackSelect.value !== 'sound';
    });
    if (markerAddBtn) markerAddBtn.onclick = addMarker;
    if (markerDeleteBtn) markerDeleteBtn.onclick = deleteSelectedMarker;
    if (matrixApplyBtn) matrixApplyBtn.onclick = applyMatrixCell;
    if (matrixOpenClipBtn) matrixOpenClipBtn.onclick = openMatrixClip;
    if (matrixStateSelect) matrixStateSelect.addEventListener('change', function () {
        if (matrixClipSelect) matrixClipSelect.disabled = matrixStateSelect.value === 'empty';
        if (matrixStateSelect.value === 'empty' && matrixOpenClipBtn) matrixOpenClipBtn.disabled = true;
    });
    if (matrixClipSelect) matrixClipSelect.addEventListener('change', function () {
        if (matrixOpenClipBtn) matrixOpenClipBtn.disabled = !matrixClipSelect.value;
    });
    if (assignBtn) assignBtn.onclick = assignSelectedEffect;
    if (usePaletteBtn) usePaletteBtn.onclick = useWeaponPalette;
    if (palettePrimary) palettePrimary.addEventListener('input', syncPalette);
    if (paletteAccent) paletteAccent.addEventListener('input', syncPalette);
    if (footstepActionSelect) footstepActionSelect.addEventListener('change', syncProfileSettings);
    if (footstepIntervalInput) {
        footstepIntervalInput.addEventListener('change', syncProfileSettings);
        footstepIntervalInput.addEventListener('input', syncProfileSettings);
    }
    if (soundVolumeInput) {
        soundVolumeInput.addEventListener('change', syncProfileSettings);
        soundVolumeInput.addEventListener('input', syncProfileSettings);
    }

    if (weaponSelect) {
        weaponSelect.addEventListener('change', function () {
            var nextId = weaponSelect.value;
            if (!nextId || nextId === WEAPON.id) return;
            profilesCache[WEAPON.id] = currentProfileSnapshot();
            if (profilesCache[nextId]) {
                loadProfileIntoStudio(profilesCache[nextId]);
                timelineStatus.innerText = 'Perfil: ' + WEAPON.name + ' (' + WEAPON.id + ')';
            } else {
                renderWeaponOptions();
            }
        });
    }

    root.querySelectorAll('.fx-mode').forEach(function (btn) {
        btn.onclick = function () {
            root.querySelectorAll('.fx-mode').forEach(function (b) { b.classList.remove('active'); });
            btn.classList.add('active');
            var mode = btn.getAttribute('data-fx-mode');
            timelineStatus.innerText = 'Modo: ' + mode
                + (selectedEffect ? ' · ' + selectedEffect.name : '');
        };
    });

    root.querySelectorAll('.fx-tree-item').forEach(function (item) {
        item.onclick = function () {
            root.querySelectorAll('.fx-tree-item').forEach(function (i) { i.classList.remove('active'); });
            item.classList.add('active');
        };
    });

    function resetEffectTuning() {
        if (!selectedEffect) return;
        pushHistory('Restablecer tuning');
        TUNING_KEYS.forEach(function (key) {
            delete selectedEffect[key];
        });
        applyEffectDefaults(selectedEffect);
        markEffectDirty(selectedEffect);
        renderInspector();
        syncRuntimeData();
        timelineStatus.innerText = 'Tuning restablecido: ' + selectedEffect.name + ' - sin guardar';
        if (studioOpen) previewEffect(selectedEffect);
    }

    function syncInspector(ev) {
        if (!selectedEffect) return;
        pushHistory('Editar efecto', { key: 'inspector:' + selectedEffect.id });
        if (inspector.anchor) selectedEffect.anchor = inspector.anchor.value;
        if (inspector.texture) selectedEffect.texture = inspector.texture.value;
        if (inspector.blend) selectedEffect.blend = inspector.blend.value;
        selectedEffect.burst = Math.round(clampNumber(inspector.burst && inspector.burst.value, 8, 1, 120));
        selectedEffect.gravity = Math.round(clampNumber(inspector.gravity && inspector.gravity.value, 0, -500, 500));
        if (inspector.life) selectedEffect.life = inspector.life.value;
        if (inspector.speed) selectedEffect.speed = inspector.speed.value;
        if (inspector.color) selectedEffect.color = inspector.color.value;

        selectedEffect.scale = round2(clampNumber(inspector.scale && inspector.scale.value, 1, 0.1, 4));
        selectedEffect.opacity = round2(clampNumber(inspector.opacity && inspector.opacity.value, 1, 0.05, 1));
        selectedEffect.startSize = Math.round(clampNumber(inspector.startSize && inspector.startSize.value, 100, 10, 500));
        selectedEffect.endSize = Math.round(clampNumber(inspector.endSize && inspector.endSize.value, 100, 10, 500));
        selectedEffect.spread = Math.round(clampNumber(inspector.spread && inspector.spread.value, runtimeDefaultSpread(selectedEffect), 0, 360));
        selectedEffect.angleOffset = Math.round(clampNumber(inspector.angleOffset && inspector.angleOffset.value, 0, -180, 180));
        selectedEffect.offsetX = Math.round(clampNumber(inspector.offsetX && inspector.offsetX.value, 0, -80, 80));
        selectedEffect.offsetY = Math.round(clampNumber(inspector.offsetY && inspector.offsetY.value, 0, -80, 80));
        selectedEffect.drag = round2(clampNumber(inspector.drag && inspector.drag.value, 1, 0, 4));
        selectedEffect.spin = round2(clampNumber(inspector.spin && inspector.spin.value, 1, 0, 4));
        selectedEffect.flash = inspector.flash ? !!inspector.flash.checked : true;
        selectedEffect.trailLength = Math.round(clampNumber(inspector.trailLength && inspector.trailLength.value, 42, 10, 96));
        selectedEffect.trailSegments = Math.round(clampNumber(inspector.trailSegments && inspector.trailSegments.value, 5, 2, 8));
        selectedEffect.trailStepMs = Math.round(clampNumber(inspector.trailStepMs && inspector.trailStepMs.value, 24, 12, 50));

        markEffectDirty(selectedEffect);
        renderInspector();
        syncRuntimeData();
        timelineStatus.innerText = selectedEffect.shared
            ? 'Editando preset compartido - afecta a todas las armas - sin guardar'
            : 'Editando efecto propio - solo ' + WEAPON.name + ' - sin guardar';
        if (ev && ev.type === 'change') schedulePreview(selectedEffect);
    }

    ['anchor', 'texture', 'blend', 'burst', 'gravity', 'life', 'speed', 'color'].forEach(function (key) {
        if (inspector[key]) inspector[key].addEventListener('change', syncInspector);
        if (inspector[key]) inspector[key].addEventListener('input', syncInspector);
    });
    TUNING_KEYS.forEach(function (key) {
        if (!inspector[key]) return;
        inspector[key].addEventListener('change', syncInspector);
        if (key !== 'flash') inspector[key].addEventListener('input', syncInspector);
    });
    var resetTuningBtn = document.getElementById('fx-reset-tuning');
    if (resetTuningBtn) {
        resetTuningBtn.addEventListener('click', resetEffectTuning);
    }

    document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape' && libraryModalOpen) {
            closeLibraryModal();
            return;
        }
        if (!studioOpen) return;
        var tag = ev.target && ev.target.tagName ? String(ev.target.tagName).toLowerCase() : '';
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
        var mod = ev.ctrlKey || ev.metaKey;
        if (!mod) return;
        var key = String(ev.key || '').toLowerCase();
        if (key === 'z' && !ev.shiftKey) {
            ev.preventDefault();
            undoFx();
        } else if (key === 'y' || (key === 'z' && ev.shiftKey)) {
            ev.preventDefault();
            redoFx();
        }
    });

    library.forEach(applyEffectDefaults);
    weaponEffects.forEach(applyEffectDefaults);
    if (palettePrimary) palettePrimary.value = WEAPON.palette.primary;
    if (paletteAccent) paletteAccent.value = WEAPON.palette.accent;
    renderProfileSettings();
    renderAnchorLockButton();
    bindAnchorDrag();
    var initialTreeSmall = document.querySelector('[data-fx-tree="weapon"] small');
    if (initialTreeSmall) initialTreeSmall.innerText = WEAPON.id;
    profilesCache[WEAPON.id] = currentProfileSnapshot();
    renderClipOptions();
    selectClip(currentClip.id, { quiet: true });
    var firstInitialEffect = weaponEffects[0] || library[0];
    if (firstInitialEffect) selectEffect(firstInitialEffect.id, { quiet: true });
    renderWeaponOptions();
    syncRuntimeData();
    timelineStatus.innerText = firstInitialEffect
        ? 'Efecto: ' + firstInitialEffect.name + ' - ' + (isOwn(firstInitialEffect) ? 'propio de ' + WEAPON.name : 'compartido')
        : 'Sin efectos';
    updateHistoryButtons();

    window.setInterval(function () {
        if (!studioOpen) return;
        var equipped = getPlayerEquippedWeapon();
        if (!equipped || equipped === lastObservedEquippedWeapon) return;
        lastObservedEquippedWeapon = equipped;
        syncStudioWeaponWithPlayer();
    }, 700);

    // Keep gizmos glued to the player while the studio is open (facing / zoom changes).
    window.setInterval(function () {
        if (!studioOpen) return;
        layoutPreviewAnchors();
    }, 250);

    window.AargonFxStudio = {
        open: openStudio,
        close: closeStudio,
        syncEquippedWeapon: syncStudioWeaponWithPlayer,
        selectClip: selectClip,
        selectEffect: selectEffect,
        save: saveStudio,
        testInWorld: testInWorld,
        openLibrary: openLibraryModal,
        closeLibrary: closeLibraryModal,
        applyServerData: applyServerData,
        onServerSaved: onServerSaved,
        onServerError: onServerError,
        get visible() { return root.style.display !== 'none'; },
        get selectedEffect() { return selectedEffect; },
        get selectedMarker() { return selectedMarker; },
        get clip() { return currentClip; },
        get frame() { return currentFrame; },
        get weapon() { return WEAPON; },
        get library() { return library; },
        get weaponEffects() { return weaponEffects; },
        get clips() { return clips; },
        get profiles() { return profilesCache; },
        get stanceMatrix() { return stanceMatrix; },
        get anchors() { return weaponAnchors; },
        get anchorsCustom() { return anchorCustom; },
        get anchorsLocked() { return anchorsLocked; },
        get dirty() {
            return Object.keys(dirtyProfiles).length > 0 || Object.keys(dirtyPresets).length > 0 || pendingSaves > 0;
        },
        get previewReady() { return !!previewApp; },
        get previewParticles() { return (previewLayer && window.AargonFxRuntime) ? window.AargonFxRuntime.count(previewLayer) : 0; }
    };
})();
