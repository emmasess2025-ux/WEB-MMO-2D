// =========================================================
// AARGON FX RUNTIME
// Shared particle runtime for FX Studio preview and the Pixi world.
// Data (library + weapon profiles) comes from the server; the studio
// also registers its local defaults here before login/init arrives.
// =========================================================
(function () {
    'use strict';

    var data = {
        library: [],
        profiles: {}
    };

    var textureCache = new Map();
    var proceduralCache = new Map();
    var lists = new Map(); // container -> particle array
    var MAX_PER_CONTAINER = 360;
    var VALID_BLEND = { add: true, normal: true, screen: true, multiply: true };
    var DEFAULT_PALETTE = { primary: '#b06cff', accent: '#ffffff' };

    var ATLAS_URL = 'items/fx/fx_atlas.png';
    var ATLAS_CELLS = {
        fx_spark_01: { x: 0, y: 0, w: 128, h: 128 },
        fx_smoke_01: { x: 128, y: 0, w: 128, h: 128 },
        fx_ring_01: { x: 256, y: 0, w: 128, h: 128 },
        fx_slash_01: { x: 384, y: 0, w: 128, h: 128 }
    };
    var atlasImage = null;
    var atlasSourceTexture = null;
    var atlasLoaded = false;
    var atlasFailed = false;

    function pixi() {
        return window.PIXI || null;
    }

    function ensureAtlasImage() {
        if (atlasLoaded || atlasFailed || atlasImage || typeof window.Image !== 'function') return;
        try {
            var img = new window.Image();
            img.onload = function () {
                if (img.naturalWidth >= 512 && img.naturalHeight >= 128) {
                    atlasImage = img;
                    atlasLoaded = true;
                } else {
                    atlasFailed = true;
                }
            };
            img.onerror = function () { atlasFailed = true; };
            img.src = ATLAS_URL;
        } catch (e) {
            atlasFailed = true;
        }
    }

    function atlasTexture(name) {
        var P = pixi();
        var cell = ATLAS_CELLS[name];
        if (!P || !atlasLoaded || !atlasImage || !cell) return null;
        try {
            if (!atlasSourceTexture) {
                atlasSourceTexture = P.Texture.from(atlasImage);
                if (atlasSourceTexture.source) atlasSourceTexture.source.scaleMode = 'linear';
            }
            return new P.Texture({
                source: atlasSourceTexture.source,
                frame: new P.Rectangle(cell.x, cell.y, cell.w, cell.h)
            });
        } catch (e) {
            atlasFailed = true;
            atlasLoaded = false;
            return null;
        }
    }

    // ---------------------------------------------------------
    // FX textures: PNG atlas first (items/fx/fx_atlas.png),
    // procedural canvas fallback if the atlas is unavailable.
    // ---------------------------------------------------------
    function drawSpark(ctx, size) {
        var c = size / 2;
        var grad = ctx.createRadialGradient(c, c, 0, c, c, c);
        grad.addColorStop(0, 'rgba(255,255,255,1)');
        grad.addColorStop(0.22, 'rgba(255,255,255,0.95)');
        grad.addColorStop(0.55, 'rgba(255,255,255,0.35)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(c, c, c, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.translate(c, c);
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        for (var i = 0; i < 4; i++) {
            ctx.rotate(Math.PI / 2);
            ctx.beginPath();
            ctx.moveTo(0, -4.5);
            ctx.lineTo(c - 4, 0);
            ctx.lineTo(0, 4.5);
            ctx.closePath();
            ctx.fill();
        }
        ctx.restore();
    }

    function drawSmoke(ctx, size) {
        var puffs = [
            [32, 33, 18, 0.5],
            [24, 30, 13, 0.42],
            [41, 29, 14, 0.42],
            [31, 22, 12, 0.34],
            [33, 42, 15, 0.36],
            [20, 40, 10, 0.28],
            [44, 41, 11, 0.3]
        ];
        for (var i = 0; i < puffs.length; i++) {
            var p = puffs[i];
            var grad = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], p[2]);
            grad.addColorStop(0, 'rgba(255,255,255,' + p[3] + ')');
            grad.addColorStop(0.55, 'rgba(255,255,255,' + (p[3] * 0.55).toFixed(2) + ')');
            grad.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(p[0], p[1], p[2], 0, Math.PI * 2);
            ctx.fill();
        }
    }

    function drawRing(ctx, size) {
        var c = size / 2;
        ctx.save();
        ctx.translate(c, c);
        ctx.shadowColor = 'rgba(255,255,255,0.9)';
        ctx.shadowBlur = 8;
        ctx.strokeStyle = 'rgba(255,255,255,0.95)';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(0, 0, c - 8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
    }

    function drawSlash(ctx, size) {
        ctx.save();
        ctx.translate(size / 2, size / 2);
        var grad = ctx.createLinearGradient(-20, -22, 20, 22);
        grad.addColorStop(0, 'rgba(255,255,255,0.15)');
        grad.addColorStop(0.55, 'rgba(255,255,255,0.95)');
        grad.addColorStop(1, 'rgba(255,255,255,0.25)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, 24, -1.05, 1.05, false);
        ctx.arc(-9, 0, 20, 0.95, -0.95, true);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }

    function textureKind(name) {
        var n = String(name || '');
        if (n.indexOf('smoke') >= 0) return 'smoke';
        if (n.indexOf('ring') >= 0) return 'ring';
        if (n.indexOf('slash') >= 0) return 'slash';
        return 'spark';
    }

    function isProceduralTexture(name) {
        return /^proc_/i.test(String(name || ''));
    }

    function VALID_TEXTURE(name) {
        var n = String(name || '');
        return /^(fx|proc)_(spark|smoke|ring|slash)_01$/.test(n);
    }

    function makeProceduralTexture(kind) {
        var P = pixi();
        if (!P) return null;
        var k = textureKind(kind);
        var cacheKey = 'proc:' + k;
        if (proceduralCache.has(cacheKey)) return proceduralCache.get(cacheKey);

        var size = 64;
        var canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        var ctx = canvas.getContext('2d');
        if (k === 'smoke') drawSmoke(ctx, size);
        else if (k === 'ring') drawRing(ctx, size);
        else if (k === 'slash') drawSlash(ctx, size);
        else drawSpark(ctx, size);

        var tex = P.Texture.from(canvas);
        if (tex && tex.source) {
            try { tex.source.scaleMode = 'linear'; } catch (e) { }
        }
        proceduralCache.set(cacheKey, tex);
        return tex;
    }

    function makeTexture(kind) {
        var P = pixi();
        if (!P) return null;
        var name = VALID_TEXTURE(kind) ? String(kind) : 'fx_spark_01';
        if (textureCache.has(name)) return textureCache.get(name);
        ensureAtlasImage();

        var proc = isProceduralTexture(name);
        if (!proc) {
            var atlasTex = atlasTexture(name);
            if (atlasTex) {
                textureCache.set(name, atlasTex);
                return atlasTex;
            }
        }
        var tex = makeProceduralTexture(textureKind(name));
        if (tex) {
            if (proc || atlasFailed) textureCache.set(name, tex);
        }
        return tex;
    }

    // ---------------------------------------------------------
    // Config parsing
    // ---------------------------------------------------------
    function parseRange(value, fallback) {
        var numbers = String(value === undefined || value === null ? '' : value).match(/-?\d+(?:\.\d+)?/g);
        if (!numbers || !numbers.length) return [fallback, fallback];
        var a = Number(numbers[0]);
        var b = numbers.length > 1 ? Number(numbers[1]) : a;
        if (!Number.isFinite(a)) a = fallback;
        if (!Number.isFinite(b)) b = fallback;
        return [Math.min(a, b), Math.max(a, b)];
    }

    function resolveColorText(value, palette) {
        var pal = palette || DEFAULT_PALETTE;
        return String(value === undefined || value === null ? '' : value)
            .replace(/\$primary/g, pal.primary || DEFAULT_PALETTE.primary)
            .replace(/\$accent/g, pal.accent || DEFAULT_PALETTE.accent);
    }

    function parseColors(effect, palette) {
        var resolved = resolveColorText(effect && effect.color ? effect.color : '#ffffff', palette);
        var parts = resolved.split(/\s*(?:\u2192|->|=>)\s*/).map(function (part) {
            return part.trim();
        }).filter(Boolean);
        var colors = [];
        parts.forEach(function (token) {
            var m = token.match(/^#([0-9a-fA-F]{3,8})$/);
            if (!m && token) m = token.match(/#([0-9a-fA-F]{3,8})/);
            if (!m) return;
            var hex = m[1];
            if (hex.length === 3 || hex.length === 4) {
                hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
            } else if (hex.length > 6) {
                hex = hex.slice(0, 6);
            }
            var num = parseInt(hex, 16);
            if (Number.isFinite(num)) colors.push(num);
        });
        return colors.length ? colors : [0xffffff];
    }

    function profileFor(weaponId) {
        if (!weaponId) return null;
        return data.profiles && data.profiles[weaponId] ? data.profiles[weaponId] : null;
    }

    function paletteFor(weaponId, opts) {
        if (opts && opts.palette) return opts.palette;
        var p = profileFor(weaponId);
        return (p && p.palette) || DEFAULT_PALETTE;
    }

    function footstepConfig(weaponId) {
        var p = profileFor(weaponId) || profileFor('ar_pistol');
        var action = p && p.footstepAction === 'walk' ? 'walk' : 'run';
        var interval = Number(p && p.footstepIntervalMs);
        if (!(interval > 0)) interval = 620;
        interval = Math.max(200, Math.min(2500, interval));
        var volume = Number(p && p.soundVolume);
        if (!Number.isFinite(volume) || volume < 0) volume = 0.45;
        volume = Math.max(0, Math.min(1, volume));
        return {
            action: action,
            intervalMs: Math.round(interval),
            volume: Math.round(volume * 100) / 100
        };
    }

    // ---------------------------------------------------------
    // Per-weapon FX anchors (gizmos in FX Studio)
    // Anchor offsets live in world px relative to the player origin and are
    // stored in facing-right canonical space. `weaponTip` falls back to the
    // weapon's built-in muzzle point (weaponsDB.dirStats[dir].hitX/hitY);
    // every other anchor falls back to the default body offsets. Once the
    // player moves/saves a gizmo for a weapon (profile.anchorsCustom[name]),
    // that stored offset overrides the built-in point for that weapon.
    // ---------------------------------------------------------
    var ANCHOR_NAMES = ['head', 'hand', 'weaponTip', 'feet', 'root'];
    var DEFAULT_ANCHORS = {
        head: { x: 0, y: -24 },
        hand: { x: 9, y: -5 },
        weaponTip: { x: 22, y: -6 },
        feet: { x: 0, y: 30 },
        root: { x: 0, y: 0 }
    };

    function normalizeAnchorDir(dir) {
        var d = Number(dir);
        if (!Number.isFinite(d)) return 2;
        return ((Math.round(d) % 4) + 4) % 4;
    }

    function anchorDirFromAngle(angle) {
        var a = Number(angle);
        if (!Number.isFinite(a)) return 2;
        while (a <= -Math.PI) a += Math.PI * 2;
        while (a > Math.PI) a -= Math.PI * 2;
        var deg = a * 180 / Math.PI;
        if (deg > 45 && deg <= 135) return 0;
        if (deg > 135 || deg <= -135) return 1;
        if (deg > -45 && deg <= 45) return 2;
        return 3;
    }

    // Canonical (facing right) -> current facing direction.
    // Weapon-relative anchors rotate/mirror with facing; body anchors stay fixed.
    function transformAnchorForDir(x, y, dir, name) {
        var px = Number(x) || 0;
        var py = Number(y) || 0;
        if (name !== 'weaponTip' && name !== 'hand') return { x: px, y: py };
        var d = normalizeAnchorDir(dir);
        if (d === 1) return { x: -px, y: py };       // left: mirror
        if (d === 0) return { x: -py, y: px };       // down: rotate +90 (screen)
        if (d === 3) return { x: py, y: -px };       // up: rotate -90
        return { x: px, y: py };                     // right
    }

    // Current facing direction -> canonical (facing right).
    function inverseTransformAnchor(x, y, dir, name) {
        var px = Number(x) || 0;
        var py = Number(y) || 0;
        if (name !== 'weaponTip' && name !== 'hand') return { x: px, y: py };
        var d = normalizeAnchorDir(dir);
        if (d === 1) return { x: -px, y: py };
        if (d === 0) return { x: py, y: -px };
        if (d === 3) return { x: -py, y: px };
        return { x: px, y: py };
    }

    function weaponsDbRef() {
        try {
            if (typeof weaponsDB !== 'undefined' && weaponsDB) return weaponsDB;
        } catch (e) { }
        return window.weaponsDB || window.WEAPONS || null;
    }

    function builtinWeaponTip(weaponId, dir) {
        var db = weaponsDbRef();
        if (!db || !weaponId) return null;
        var w = db[weaponId];
        if (!w || !w.dirStats) return null;
        var d = normalizeAnchorDir(dir);
        var ds = w.dirStats[d] || w.dirStats[String(d)] || w.dirStats[0];
        if (!ds) return null;
        var hx = Number(ds.hitX);
        var hy = Number(ds.hitY);
        if (!Number.isFinite(hx) && !Number.isFinite(hy)) return null;
        return {
            x: Number.isFinite(hx) ? hx : (d === 2 ? 16 : d === 1 ? -16 : 0),
            y: Number.isFinite(hy) ? hy : (d === 0 ? 16 : d === 3 ? -16 : 0)
        };
    }

    // Resolve an anchor offset (world px, relative to the player origin) for a
    // weapon in a given facing direction. opts: { dir, angle, fallbackWeaponId, ignoreCustom }.
    function resolveAnchor(weaponId, name, opts) {
        var o = opts || {};
        var anchorName = ANCHOR_NAMES.indexOf(name) >= 0 ? name : 'weaponTip';
        var dir = (o.dir !== undefined && o.dir !== null && Number.isFinite(Number(o.dir)))
            ? normalizeAnchorDir(o.dir)
            : (o.angle !== undefined && o.angle !== null ? anchorDirFromAngle(o.angle) : 2);
        var fallbackId = o.fallbackWeaponId || '';
        var profileId = profileFor(weaponId) ? weaponId : (fallbackId && profileFor(fallbackId) ? fallbackId : null);
        var prof = profileId ? profileFor(profileId) : null;
        var customMap = prof && prof.anchorsCustom && typeof prof.anchorsCustom === 'object' ? prof.anchorsCustom : null;
        if (!o.ignoreCustom && customMap && customMap[anchorName] === true) {
            var saved = prof.anchors && prof.anchors[anchorName] ? prof.anchors[anchorName] : DEFAULT_ANCHORS[anchorName];
            var t = transformAnchorForDir(saved && saved.x, saved && saved.y, dir, anchorName);
            return { x: t.x, y: t.y, custom: true, dir: dir, profileId: profileId };
        }
        if (anchorName === 'weaponTip') {
            var builtWeaponId = '';
            if (weaponId && weaponId !== 'none') {
                var db0 = weaponsDbRef();
                if (db0 && db0[weaponId] && db0[weaponId].dirStats) builtWeaponId = weaponId;
            }
            if (!builtWeaponId && fallbackId) {
                var db1 = weaponsDbRef();
                if (db1 && db1[fallbackId] && db1[fallbackId].dirStats) builtWeaponId = fallbackId;
            }
            var builtin = builtWeaponId ? builtinWeaponTip(builtWeaponId, dir) : null;
            if (builtin) return { x: builtin.x, y: builtin.y, custom: false, dir: dir, profileId: profileId };
        }
        var def = DEFAULT_ANCHORS[anchorName] || DEFAULT_ANCHORS.weaponTip;
        var t2 = transformAnchorForDir(def.x, def.y, dir, anchorName);
        return { x: t2.x, y: t2.y, custom: false, dir: dir, profileId: profileId };
    }

    function findLibraryEffect(effectId) {
        if (!effectId) return null;
        var id = String(effectId);
        for (var j = 0; j < data.library.length; j++) {
            var item = data.library[j];
            if (item && String(item.id || item.presetId || '') === id) return item;
        }
        return null;
    }

    function resolveEffect(weaponId, effectId) {
        if (!effectId) return null;
        var p = profileFor(weaponId);
        if (p && Array.isArray(p.effects)) {
            for (var i = 0; i < p.effects.length; i++) {
                if (p.effects[i] && p.effects[i].id === effectId) return p.effects[i];
            }
        }
        return findLibraryEffect(effectId);
    }

    function findClip(profile, action) {
        if (!profile || !Array.isArray(profile.clips)) return null;
        var id = String(action || '').toLowerCase();
        for (var i = 0; i < profile.clips.length; i++) {
            var c = profile.clips[i];
            if (!c) continue;
            if (String(c.id || '').toLowerCase() === id) return c;
            if (String(c.name || '').toLowerCase() === id) return c;
        }
        return null;
    }

    var ACTION_COLUMNS = {
        idle: 'idle', walk: 'walk', run: 'run', aim: 'aim', shoot: 'shoot', reload: 'reload',
        melee: 'melee', hit: 'hit', death: 'death', emote: 'emote', emote_dance: 'emote'
    };
    var COLUMN_DEFAULT_CLIPS = {
        idle: 'idle', walk: 'walk', run: 'run', aim: 'aim', shoot: 'shoot', reload: 'reload',
        melee: 'melee', hit: 'hit', death: 'death', emote: 'emote_dance'
    };

    // Matrix -> clip routing. The profile's stanceRow selects the row; the
    // action selects the column. 'empty' suppresses the action; non-empty
    // cells use their clip id (inherited falls back to the default clip).
    function resolveClipForAction(profile, action) {
        var actionKey = String(action || '').toLowerCase();
        var colKey = ACTION_COLUMNS[actionKey] || null;
        var matrix = profile && profile.stanceMatrix;
        if (colKey && matrix && typeof matrix === 'object' && Array.isArray(matrix.rows)) {
            var row = null;
            var stance = String(profile.stanceRow || 'Pistola');
            for (var i = 0; i < matrix.rows.length; i++) {
                var candidate = matrix.rows[i];
                if (candidate && String(candidate.name || '') === stance) { row = candidate; break; }
            }
            if (!row && matrix.rows.length) row = matrix.rows[0];
            var cell = row && row.cells ? row.cells[colKey] : null;
            if (cell) {
                var state = cell[0] || 'empty';
                if (state === 'empty') return null;
                var clipId = cell[1];
                if (!clipId && state === 'inherited') clipId = COLUMN_DEFAULT_CLIPS[colKey] || colKey;
                if (clipId) {
                    var byId = findClip(profile, clipId);
                    if (byId) return byId;
                }
                if (state === 'inherited') return findClip(profile, COLUMN_DEFAULT_CLIPS[colKey] || colKey);
                return null;
            }
        }
        return findClip(profile, action);
    }

    function soundIdForMarker(marker) {
        if (!marker || marker.track !== 'sound') return '';
        return marker.soundId ? String(marker.soundId) : '';
    }

    function resolveTimeline(weaponId, action, opts) {
        var profile = profileFor(weaponId);
        if (!profile && opts && opts.fallbackWeaponId) profile = profileFor(opts.fallbackWeaponId);
        if (!profile) return [];
        var clip = resolveClipForAction(profile, action);
        if (!clip) return [];
        var fps = Math.max(1, Number(clip.fps) || 12);
        var events = Array.isArray(clip.events) ? clip.events : [];
        var out = [];
        events.forEach(function (ev) {
            if (!ev) return;
            var track = ev.track || 'emitter';
            var frame = Number(ev.frame) || 0;
            var delayMs = Math.max(0, (frame / fps) * 1000);
            if (track === 'sound') {
                var sid = ev.soundId || soundIdForMarker(ev);
                if (!sid) return;
                out.push({
                    kind: 'sound', track: 'sound', label: ev.label || '',
                    soundId: sid, frame: frame, delayMs: delayMs,
                    action: String(action || ''), weaponId: profile.weaponId || weaponId,
                    marker: ev
                });
                return;
            }
            if (!ev.effectId) return;
            if (track !== 'emitter' && track !== 'trail') return;
            var effect = resolveEffect(profile.weaponId || weaponId, ev.effectId);
            if (!effect) return;
            out.push({
                kind: 'effect', effect: effect, track: track, label: ev.label || '',
                frame: frame, delayMs: delayMs, action: String(action || ''),
                marker: ev
            });
        });
        out.sort(function (a, b) { return a.delayMs - b.delayMs; });
        return out;
    }

    // Effects only (stable API for existing callers).
    function resolveAction(weaponId, action, opts) {
        return resolveTimeline(weaponId, action, opts).filter(function (ev) { return ev.kind === 'effect'; });
    }

    var SOUND_ALIASES = {
        footstep: 'step', steps: 'step', hit: 'impact', slash: 'whoosh', swing: 'whoosh',
        shoot: 'use', use: 'use', reload: 'reload', equip: 'equip'
    };
    var SYNTH_SOUNDS = { step: true, click: true, whoosh: true, impact: true };

    function playSynthSound(key, volume) {
        var ctx = window.audioCtx;
        if (!ctx) return false;
        var osc = null, gain = null;
        try {
            if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
                var res = ctx.resume();
                if (res && res.catch) res.catch(function () { });
            }
            var t = ctx.currentTime;
            osc = ctx.createOscillator();
            gain = ctx.createGain();
            osc.connect(gain);
            gain.connect(ctx.destination);
            var vol = Math.max(0.02, Math.min(1, Number(volume) || 0.45));
            var dur = 0.08;
            if (key === 'step') {
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(150, t);
                osc.frequency.exponentialRampToValueAtTime(70, t + 0.08);
                gain.gain.setValueAtTime(vol * 0.45, t);
                gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
                dur = 0.1;
            } else if (key === 'click') {
                osc.type = 'square';
                osc.frequency.setValueAtTime(1100, t);
                osc.frequency.exponentialRampToValueAtTime(520, t + 0.035);
                gain.gain.setValueAtTime(vol * 0.3, t);
                gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
                dur = 0.055;
            } else if (key === 'whoosh') {
                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(260, t);
                osc.frequency.exponentialRampToValueAtTime(90, t + 0.16);
                gain.gain.setValueAtTime(vol * 0.22, t);
                gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
                dur = 0.19;
            } else if (key === 'impact') {
                osc.type = 'square';
                osc.frequency.setValueAtTime(220, t);
                osc.frequency.exponentialRampToValueAtTime(80, t + 0.09);
                gain.gain.setValueAtTime(vol * 0.32, t);
                gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
                dur = 0.12;
            } else {
                return false;
            }
            osc.start(t);
            osc.stop(t + dur + 0.02);
            return true;
        } catch (e) {
            try { if (osc) osc.disconnect(); } catch (e2) { }
            try { if (gain) gain.disconnect(); } catch (e2) { }
            return false;
        }
    }

    function playSoundEvent(weaponId, markerOrEvent, opts) {
        var marker = markerOrEvent && markerOrEvent.marker ? markerOrEvent.marker : markerOrEvent;
        if (!marker) return false;
        var soundId = markerOrEvent && markerOrEvent.soundId
            ? String(markerOrEvent.soundId)
            : soundIdForMarker(marker);
        if (!soundId) return false;
        soundId = SOUND_ALIASES[soundId] || soundId;

        var volume = Number(marker.volume);
        if (!(volume > 0)) volume = Number(opts && opts.volume) > 0 ? Number(opts.volume) : 0.45;

        var isUrl = /^(\/|https?:\/\/|audio\/|sfx\/|sounds?\/)/i.test(soundId)
            || /\.(mp3|wav|ogg|m4a)(\?.*)?$/i.test(soundId);
        if (isUrl) {
            if (typeof window.playSound === 'function') {
                try { window.playSound(soundId, volume); return true; } catch (e) { }
            }
            return false;
        }
        if (SYNTH_SOUNDS[soundId]) return playSynthSound(soundId, volume);

        if (typeof window.playItemSound === 'function') {
            var catalogItem = (window.MASTER_CATALOG && window.MASTER_CATALOG[weaponId])
                || (window.WEAPONS && window.WEAPONS[weaponId]);
            if (catalogItem && catalogItem.audio && catalogItem.audio[soundId]) {
                try { window.playItemSound(weaponId, soundId, volume); return true; } catch (e) { }
            }
        }
        return false;
    }

    // ---------------------------------------------------------
    // Spawn / update / clear
    // ---------------------------------------------------------
    function getList(container) {
        var list = lists.get(container);
        if (!list) {
            list = [];
            lists.set(container, list);
        }
        return list;
    }

    function destroySprite(container, sprite) {
        try {
            if (sprite && sprite.parent === container) container.removeChild(sprite);
        } catch (e) { }
        try { if (sprite) sprite.destroy(); } catch (e) { }
    }

    function randomBetween(a, b) {
        return a + Math.random() * (b - a);
    }

    function clampNum(value, fallback, min, max) {
        var n = Number(value);
        if (Number.isFinite(n)) {
            if (min !== undefined && n < min) n = min;
            if (max !== undefined && n > max) n = max;
            return n;
        }
        return fallback;
    }

    function hasEffectValue(effect, key) {
        if (!effect) return false;
        var raw = effect[key];
        return raw !== undefined && raw !== null && raw !== '' && Number.isFinite(Number(raw));
    }

    function effectNum(effect, key, fallback, min, max) {
        if (!effect) return fallback;
        return clampNum(effect[key], fallback, min, max);
    }

    // Default spread cone (degrees) per effect family. Presets saved before
    // tuning existed keep their legacy look when `spread` is absent.
    function defaultSpreadDeg(effect) {
        var e = effect || {};
        var kind = textureKind(e.texture || 'fx_spark_01');
        var type = String(e.type || '').toLowerCase();
        var isMuzzle = type.indexOf('muzzle') >= 0;
        var isImpact = type.indexOf('impact') >= 0;
        var isMovement = type.indexOf('movement') >= 0;
        if (kind === 'slash') return 17;
        if (kind === 'ring') return 360;
        if (kind === 'smoke') {
            if (isMuzzle) return 63;
            if (isMovement) return 80;
            return 360;
        }
        if (isImpact) return 360;
        if (isMuzzle) return 72;
        if (isMovement) return 360;
        return 162;
    }

    function spawn(container, effect, x, y, opts) {
        if (!container || !effect) return 0;
        var P = pixi();
        if (!P) return 0;

        opts = opts || {};
        var list = getList(container);
        var palette = paletteFor(opts.weaponId, opts);
        var colors = parseColors(effect, palette);
        var count = Math.max(1, Math.min(120, Math.round(effectNum(effect, 'burst', 8, 0, 120))));
        var lifeRange = parseRange(effect.life, 0.3);
        var speedRange = parseRange(effect.speed, 160);
        var gravity = effectNum(effect, 'gravity', 0, -500, 500);
        var blend = VALID_BLEND[effect.blend] ? effect.blend : 'add';
        var textureName = VALID_TEXTURE(effect.texture) ? String(effect.texture) : 'fx_spark_01';
        var baseTex = makeTexture(textureName);
        if (!baseTex) return 0;

        var hasAngle = opts.angle !== undefined && opts.angle !== null && Number.isFinite(Number(opts.angle));
        var baseAngle = hasAngle ? Number(opts.angle) : 0;
        var angleOffsetRad = effectNum(effect, 'angleOffset', 0, -180, 180) * Math.PI / 180;
        var dirAngle = baseAngle + angleOffsetRad;
        var hasCustomSpread = hasEffectValue(effect, 'spread');
        var spreadDeg = hasCustomSpread
            ? effectNum(effect, 'spread', defaultSpreadDeg(effect), 0, 360)
            : defaultSpreadDeg(effect);
        var spreadRad = spreadDeg * Math.PI / 180;

        // Effect-level tuning. Every field is optional and defaults to the
        // original hard-coded look, so legacy presets render unchanged.
        var scaleOpt = (Number(opts.scale) > 0 ? Number(opts.scale) : 1)
            * effectNum(effect, 'scale', 1, 0.1, 4);
        var speedScale = Number(opts.speedScale) > 0 ? Number(opts.speedScale) : 1;
        var startSizeMul = effectNum(effect, 'startSize', 100, 10, 500) / 100;
        var endSizeMul = effectNum(effect, 'endSize', 100, 10, 500) / 100;
        var dragMul = effectNum(effect, 'drag', 1, 0, 4);
        var spinMul = effectNum(effect, 'spin', 1, 0, 4);
        var alphaMul = effectNum(effect, 'opacity', 1, 0.05, 1);
        var flashEnabled = effect.flash !== false;

        // Offset is authored in the preview dummy's local space (x = forward
        // along the aim direction, y = down) and rotated by the spawn angle.
        var offX = effectNum(effect, 'offsetX', 0, -80, 80);
        var offY = effectNum(effect, 'offsetY', 0, -80, 80);
        if (offX !== 0 || offY !== 0) {
            var ca = Math.cos(baseAngle);
            var sa = Math.sin(baseAngle);
            x += offX * ca - offY * sa;
            y += offX * sa + offY * ca;
        }

        var type = String(effect.type || '').toLowerCase();
        var isMuzzle = type.indexOf('muzzle') >= 0;
        var isImpact = type.indexOf('impact') >= 0;
        var isMelee = type.indexOf('melee') >= 0;
        var isMovement = type.indexOf('movement') >= 0;
        var texKind = textureKind(textureName);
        var mode = texKind === 'slash' ? 'slash'
            : (texKind === 'ring' ? 'ring'
                : (texKind === 'smoke' ? 'smoke' : 'spark'));

        // Legacy movement sparks: cone only when an angle is supplied,
        // otherwise a full radial burst.
        if (!hasCustomSpread && mode === 'spark' && isMovement) {
            spreadDeg = hasAngle ? 162 : 360;
            spreadRad = spreadDeg * Math.PI / 180;
        }

        function coneAngle(center, spreadOverride) {
            var rad = spreadOverride !== undefined ? spreadOverride : spreadRad;
            return center + (Math.random() - 0.5) * rad;
        }

        function addParticle(sprite, cfg) {
            while (list.length >= MAX_PER_CONTAINER) {
                var old = list.shift();
                if (old && old.sprite) destroySprite(container, old.sprite);
            }
            container.addChild(sprite);
            cfg.sprite = sprite;
            cfg.container = container;
            list.push(cfg);
        }

        // Anchor flash for Muzzle / Impact / Melee effects.
        var wantFlash = opts.flash !== false && flashEnabled && mode !== 'smoke' && (isMuzzle || isImpact || isMelee);
        if (wantFlash) {
            var flash = new P.Sprite(baseTex);
            flash.anchor.set(0.5);
            flash.blendMode = 'add';
            flash.tint = 0xffffff;
            flash.position.set(x, y);
            flash.rotation = hasAngle ? dirAngle : 0;
            flash.scale.set(1.05 * scaleOpt);
            flash.alpha = 0.9 * alphaMul;
            addParticle(flash, {
                vx: 0, vy: 0,
                life: 0.14, maxLife: 0.14,
                gravity: 0, spin: 0, drag: 0,
                baseScale: 1.05 * scaleOpt, startScale: 1, endScale: 2.4,
                baseAlpha: 0.9 * alphaMul, flash: true
            });
        }

        for (var i = 0; i < count; i++) {
            var sprite = new P.Sprite(baseTex);
            sprite.anchor.set(0.5);
            sprite.blendMode = blend;
            sprite.tint = colors[Math.floor(Math.random() * colors.length)];
            sprite.position.set(x, y);
            sprite.rotation = Math.random() * Math.PI * 2;

            var lifetime = randomBetween(lifeRange[0], lifeRange[1]);
            if (lifetime <= 0) lifetime = 0.05;
            var angle = 0;
            var velocity = 0;
            var startScale = 1.15;
            var endScale = 0.35;
            var spin = (Math.random() - 0.5) * 7 * spinMul;
            var drag = 1.4 * dragMul;
            var baseScale = scaleOpt;

            if (mode === 'slash') {
                var offset = count > 1 ? ((i / (count - 1)) - 0.5) : 0;
                angle = dirAngle + offset * spreadRad;
                velocity = randomBetween(10, 30) * speedScale;
                sprite.rotation = angle;
                spin = 0;
                startScale = 0.7 * scaleOpt * startSizeMul;
                endScale = 1.45 * scaleOpt * endSizeMul;
                drag = 2.5 * dragMul;
            } else if (mode === 'ring') {
                var ringBase = (hasAngle || hasCustomSpread) ? dirAngle : 0;
                angle = coneAngle(ringBase);
                velocity = randomBetween(speedRange[0], speedRange[1]) * speedScale;
                sprite.rotation = 0;
                spin = 0;
                startScale = 0.28 * scaleOpt * startSizeMul;
                endScale = 1.75 * scaleOpt * endSizeMul;
                drag = 2.2 * dragMul;
            } else if (mode === 'smoke') {
                var smokeDirectional = (isMuzzle && hasAngle) || isMovement || hasCustomSpread;
                if (!smokeDirectional) {
                    angle = Math.random() * Math.PI * 2;
                } else if (isMuzzle && hasAngle) {
                    angle = coneAngle(dirAngle);
                } else if (isMovement) {
                    angle = coneAngle(-Math.PI / 2 + angleOffsetRad);
                } else {
                    angle = coneAngle(dirAngle);
                }
                velocity = randomBetween(speedRange[0], speedRange[1]) * speedScale;
                startScale = randomBetween(0.35, 0.55) * scaleOpt * startSizeMul;
                endScale = randomBetween(1.1, 1.55) * scaleOpt * endSizeMul;
                spin = (Math.random() - 0.5) * 1.5 * spinMul;
                drag = 1.1 * dragMul;
            } else {
                // spark / streak
                var sparkDirectional = false;
                var sparkBase = 0;
                if (isImpact && !hasCustomSpread) {
                    sparkDirectional = false;
                } else if (isMuzzle && hasAngle) {
                    sparkDirectional = true; sparkBase = dirAngle;
                } else if (hasAngle) {
                    sparkDirectional = true; sparkBase = dirAngle;
                } else if (isMovement) {
                    sparkDirectional = true; sparkBase = -Math.PI / 2 + angleOffsetRad;
                } else if (hasCustomSpread) {
                    sparkDirectional = true; sparkBase = dirAngle;
                } else {
                    sparkDirectional = false;
                }
                angle = sparkDirectional ? coneAngle(sparkBase) : Math.random() * Math.PI * 2;
                velocity = randomBetween(speedRange[0], speedRange[1]) * speedScale;
                startScale = randomBetween(0.55, 1.05) * scaleOpt * startSizeMul;
                endScale = randomBetween(0.15, 0.35) * scaleOpt * endSizeMul;
                spin = (Math.random() - 0.5) * 9 * spinMul;
                drag = 1.4 * dragMul;
            }

            sprite.scale.set(startScale);
            sprite.alpha = 0.95 * alphaMul;
            addParticle(sprite, {
                vx: Math.cos(angle) * velocity,
                vy: Math.sin(angle) * velocity,
                life: lifetime, maxLife: lifetime,
                gravity: gravity,
                spin: spin,
                drag: drag,
                baseScale: baseScale,
                startScale: startScale,
                endScale: endScale,
                baseAlpha: 0.95 * alphaMul,
                mode: mode,
                flash: false
            });
        }
        return list.length;
    }

    // Trail marker: emits smaller copies of the effect along the aim
    // direction over a short window, creating a moving smear/trail.
    // Length / segments / stepMs come from the effect tuning unless the
    // caller overrides them in opts.
    function spawnTrail(container, effect, x, y, opts) {
        if (!container || !effect || !pixi()) return 0;
        var o = opts || {};
        var segments = Math.max(2, Math.min(8, Math.round(
            Number(o.segments) > 0 ? Number(o.segments) : effectNum(effect, 'trailSegments', 5, 2, 8)
        )));
        var angle = Number.isFinite(Number(o.angle)) ? Number(o.angle) : 0;
        var length = Math.max(10, Math.min(96,
            Number(o.length) > 0 ? Number(o.length) : effectNum(effect, 'trailLength', 42, 10, 96)
        ));
        var stepMs = Math.max(12, Math.min(50,
            Number(o.stepMs) > 0 ? Number(o.stepMs) : effectNum(effect, 'trailStepMs', 24, 12, 50)
        ));
        var baseScale = Number(o.scale) > 0 ? Number(o.scale) : 1;
        var spawned = 0;
        for (var i = 0; i < segments; i++) {
            (function (idx) {
                var t = idx / (segments - 1);
                var segScale = baseScale * (0.45 + (1 - t) * 0.55);
                var run = function () {
                    if (!container) return;
                    var segOpts = Object.assign({}, o, {
                        scale: segScale,
                        flash: false,
                        speedScale: (1 - t * 0.5)
                    });
                    spawn(container, effect,
                        x + Math.cos(angle) * length * t,
                        y + Math.sin(angle) * length * t,
                        segOpts);
                };
                if (idx === 0) run();
                else if (typeof window.setTimeout === 'function') window.setTimeout(run, idx * stepMs);
                spawned++;
            })(i);
        }
        return spawned;
    }

    function update(container, dtMs) {
        var list = lists.get(container);
        if (!list || !list.length) return 0;
        var dt = Math.max(0, Math.min(100, Number(dtMs) || 16.7)) / 1000;

        for (var i = list.length - 1; i >= 0; i--) {
            var p = list[i];
            var sprite = p.sprite;
            if (!sprite) { list.splice(i, 1); continue; }
            p.life -= dt;
            if (p.life <= 0) {
                destroySprite(container, sprite);
                list.splice(i, 1);
                continue;
            }
            var t = Math.max(0, Math.min(1, p.life / p.maxLife));
            if (p.flash) {
                sprite.alpha = t * p.baseAlpha;
                sprite.scale.set(p.baseScale * (1 + (1 - t) * 1.4));
                continue;
            }
            p.vy += p.gravity * 18 * dt;
            var damp = Math.max(0, 1 - p.drag * dt);
            p.vx *= damp;
            p.vy *= damp;
            sprite.x += p.vx * dt;
            sprite.y += p.vy * dt;
            sprite.rotation += p.spin * dt;
            sprite.alpha = Math.max(0, t * p.baseAlpha);
            var scale = p.endScale + (p.startScale - p.endScale) * t;
            sprite.scale.set(scale);
        }
        if (!list.length) {
            lists.delete(container);
            return 0;
        }
        return list.length;
    }

    function clear(container) {
        var list = lists.get(container);
        if (!list) return;
        for (var i = 0; i < list.length; i++) {
            if (list[i] && list[i].sprite) destroySprite(container, list[i].sprite);
        }
        list.length = 0;
        lists.delete(container);
    }

    function count(container) {
        var list = lists.get(container);
        return list ? list.length : 0;
    }

    function totalActive() {
        var total = 0;
        lists.forEach(function (list) { total += list.length; });
        return total;
    }

    // ---------------------------------------------------------
    // Public API
    // ---------------------------------------------------------
    function setData(library, profiles) {
        if (Array.isArray(library)) data.library = library;
        if (profiles && typeof profiles === 'object') data.profiles = profiles;
        return { library: data.library.length, profiles: Object.keys(data.profiles).length };
    }

    function getData() {
        return data;
    }

    function frameAngle(frameY) {
        var dir = Number(frameY) || 0;
        if (dir === 0) return Math.PI / 2;
        if (dir === 1) return Math.PI;
        if (dir === 2) return 0;
        return -Math.PI / 2;
    }

    function playInWorld(weaponId, action, x, y, opts) {
        var world = window.AargonPixiWorld;
        if (!world || typeof world.playWeaponFx !== 'function') return false;
        try {
            return world.playWeaponFx(weaponId, action, x, y, opts || {});
        } catch (e) {
            return false;
        }
    }

    // Spawn a shared FX Library preset (not tied to a weapon profile) in the
    // live Pixi world. Used by world impacts / UGC effects / default dust.
    function spawnShared(effectId, x, y, opts, overrides) {
        var base = findLibraryEffect(effectId);
        if (!base) return 0;
        var effect = base;
        if (overrides && typeof overrides === 'object') {
            effect = Object.assign({}, base, overrides);
        }
        var world = window.AargonPixiWorld;
        if (!world || typeof world.spawnFx !== 'function') return 0;
        try {
            return world.spawnFx(effect, x, y, opts || {});
        } catch (e) {
            return 0;
        }
    }

    ensureAtlasImage();

    window.AargonFxRuntime = {
        version: '1.8',
        setData: setData,
        getData: getData,
        textureKind: textureKind,
        footstepConfig: footstepConfig,
        isProceduralTexture: isProceduralTexture,
        atlasStatus: function () {
            ensureAtlasImage();
            return { loaded: atlasLoaded, failed: atlasFailed, url: ATLAS_URL, width: atlasImage ? atlasImage.naturalWidth : 0, height: atlasImage ? atlasImage.naturalHeight : 0, cells: ATLAS_CELLS };
        },
        getTexture: makeTexture,
        resolveEffect: resolveEffect,
        resolveAction: resolveAction,
        resolveTimeline: resolveTimeline,
        resolveActionTimeline: resolveTimeline,
        soundIdForMarker: soundIdForMarker,
        playSoundEvent: playSoundEvent,
        spawn: spawn,
        spawnTrail: spawnTrail,
        update: update,
        clear: clear,
        count: count,
        totalActive: totalActive,
        parseRange: parseRange,
        defaultSpread: defaultSpreadDeg,
        parseColors: parseColors,
        frameAngle: frameAngle,
        playInWorld: playInWorld,
        spawnShared: spawnShared,
        findLibraryEffect: findLibraryEffect,
        resolveAnchor: resolveAnchor,
        transformAnchorForDir: transformAnchorForDir,
        inverseTransformAnchor: inverseTransformAnchor,
        anchorDirFromAngle: anchorDirFromAngle,
        defaultAnchors: function () { return JSON.parse(JSON.stringify(DEFAULT_ANCHORS)); }
    };
})();
