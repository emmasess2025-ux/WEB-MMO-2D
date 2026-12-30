// =========================================================
// AARGON GFX PREVIEW — standalone Gani / player viewer
// Reads player part PNG sheets (auto-detected by size), composes
// them with the same frame layout, skeleton anchors, weapon dirStats,
// wobble, interpolation and clip rules used by the in-game engine.
// =========================================================
(function () {
    'use strict';

    // ---------------------------------------------------------
    // Constants
    // ---------------------------------------------------------
    const PART_LABELS = {
        head: 'Head', hat: 'Hat', accessory: 'Accessory', body: 'Body',
        shield: 'Shield', weapon: 'Weapon', mount: 'Mount', companion: 'Companion'
    };
    const SOURCE_ROWS = ['head', 'hat', 'body', 'weapon', 'mount', 'companion'];
    const UPLOAD_TYPES = ['head', 'hat', 'body', 'weapon', 'mount', 'companion'];
    const DEFAULT_SOURCES = {
        head: { kind: 'builtin', id: 'head_default' },
        hat: { kind: 'none' },
        body: { kind: 'builtin', id: 'body_default' },
        weapon: { kind: 'builtin', id: 'ar_pistol' },
        mount: { kind: 'none' },
        companion: { kind: 'none' }
    };
    const DEFAULT_VISIBLE = {
        head: true, hat: true, accessory: true, body: true,
        shield: false, weapon: true, mount: true, companion: true
    };
    const DIR_LABELS = ['Down', 'Left', 'Right', 'Up'];
    const ANIM_LABELS = {
        idle: 'Idle', idle_armed: 'Armed Idle', walk_armed: 'Armed Walk',
        walk_unarmed: 'Unarmed Walk', reload: 'Reload', shoot: 'Shoot',
        sit: 'Sit', swing: 'Melee Swing'
    };

    // Same clip table as game_core.js (ANIM_CLIPS).
    const ANIM_CLIPS = {
        idle: { frames: 4, fps: 12, loop: true, bodyState: 'idle', bodyFrame: 'follow', bobMode: 'default', transitionMs: 120 },
        idle_armed: { frames: 8, fps: 8, loop: true, bodyState: 'walk_armed', bodyFrame: 0, bobMode: 'frame', transitionMs: 120 },
        walk_armed: { frames: 6, fps: 12, loop: true, bodyState: 'walk_armed', bodyFrame: 'follow', bobMode: 'default', transitionMs: 100 },
        reload: { frames: 8, fps: 8, loop: false, bodyState: 'walk_armed', bodyFrame: 0, bobMode: 'none', timing: 'reloadTime', interpMode: 'linear', transitionMs: 160 },
        shoot: { frames: 4, fps: 12, loop: false, bodyState: 'walk_armed', bodyFrame: 0, bobMode: 'none', timing: 'shootTime', interpMode: 'linear', transitionMs: 60 },
        walk_unarmed: { frames: 8, fps: 12, loop: true, bodyState: 'walk_unarmed', bodyFrame: 'follow', bobMode: 'default', transitionMs: 100 },
        sit: { frames: 1, fps: 1, loop: true, bodyState: 'sit', bodyFrame: 0, bobMode: 'default', transitionMs: 120 }
    };

    const WOBBLE_PATTERN = [0, 1, 0, -1, 0, 1, 0, -1];

    // Upload auto-detection templates (width x height).
    const TEMPLATES = [
        { key: 'head_or_hat', w: 48, h: 256, label: 'Head / Hat sheet' },
        { key: 'body', w: 384, h: 1152, label: 'Body sheet' },
        { key: 'weapon', w: 96, h: 256, label: 'Weapon sheet' },
        { key: 'mount', w: 384, h: 384, label: 'Mount sheet' },
        { key: 'companion', w: 128, h: 128, label: 'Companion sheet' }
    ];

    // ---------------------------------------------------------
    // DOM refs
    // ---------------------------------------------------------
    const $ = function (id) { return document.getElementById(id); };
    const canvas = $('preview-canvas');
    const ctx = canvas.getContext('2d');
    const stageEl = $('stage');
    const frameLabelEl = $('frame-label');
    const zoomLabelEl = $('zoom-label');
    const stageBadgeEl = $('stage-badge');
    const sourceBadgeEl = $('data-source');
    const fileInput = $('file-input');
    const uploadBtn = $('upload-btn');
    const resetBtn = $('reset-btn');
    const reloadDataBtn = $('reload-data-btn');
    const clearUploadsBtn = $('clear-uploads-btn');
    const dropzone = $('dropzone');
    const fileListEl = $('file-list');
    const partsListEl = $('parts-list');
    const poseSelectEl = $('pose-select');
    const statusLogEl = $('status-log');
    const animSelect = $('anim-select');
    const dirSelect = $('dir-select');
    const zoomSelect = $('zoom-select');
    const speedSelect = $('speed-select');
    const playBtn = $('play-btn');
    const prevBtn = $('prev-frame');
    const nextBtn = $('next-frame');
    const frameSlider = $('frame-slider');
    const guidesToggle = $('guides-toggle');
    const mountNoteEl = $('mount-note');
    const bgButtons = Array.from(document.querySelectorAll('.bg-swatch'));

    // ---------------------------------------------------------
    // State
    // ---------------------------------------------------------
    let DATA = null;
    let weaponsDB = {};
    let skeleton = { states: {}, anchors: {} };
    let dataInfo = { source: 'none', generatedAt: 0, detail: '' };
    let sources = clone(DEFAULT_SOURCES);
    let visible = Object.assign({}, DEFAULT_VISIBLE);
    let uploads = [];
    let uploadSeq = 0;
    let weaponPoseId = 'ar_pistol';
    let resolvedDefaults = clone(DEFAULT_SOURCES);
    let lastUploadedType = '';

    const state = {
        anim: 'idle_armed',
        dir: 0,
        zoom: 3,
        playing: true,
        speed: 1,
        bg: 'green',
        guides: true,
        pausedFrame: 0,
        playTime: 0
    };

    const view = { w: 0, h: 0, dpr: 1 };
    const imageCache = new Map(); // url -> { img, state: 'loading' | 'ok' | 'err' }
    const statusLines = [];

    // ---------------------------------------------------------
    // Small utils
    // ---------------------------------------------------------
    function clone(v) { return JSON.parse(JSON.stringify(v)); }

    function fixAssetUrl(src) {
        return String(src || '').replace(/companions\//gi, 'companions/');
    }

    function setText(el, text) {
        if (el && el.textContent !== text) el.textContent = text;
    }

    function pushStatus(text, kind) {
        statusLines.push({ text: String(text || ''), kind: kind || '' });
        while (statusLines.length > 9) statusLines.shift();
        if (!statusLogEl) return;
        statusLogEl.innerHTML = '';
        statusLines.forEach(function (line) {
            const p = document.createElement('p');
            p.className = 'status-line' + (line.kind ? ' ' + line.kind : '');
            p.textContent = line.text;
            statusLogEl.appendChild(p);
        });
    }

    // ---------------------------------------------------------
    // Data loading (live server endpoint -> embedded snapshot fallback)
    // ---------------------------------------------------------
    function normalizeData(raw) {
        const snap = window.AARGON_GFX_PREVIEW_DATA || {};
        const src = raw && typeof raw === 'object' ? raw : {};
        const snapItems = (snap && snap.items) || {};
        const itemsRaw = (src.items && typeof src.items === 'object') ? src.items : {};
        const states = Object.assign(
            { idle: 0, walk_armed: 4, walk_unarmed: 8, sit: 12 },
            (src.skeleton && src.skeleton.states) || (snap.skeleton && snap.skeleton.states) || {}
        );
        const anchors = (src.skeleton && src.skeleton.anchors && Object.keys(src.skeleton.anchors).length)
            ? src.skeleton.anchors
            : ((snap.skeleton && snap.skeleton.anchors) || {});
        const weapons = (src.weapons && Object.keys(src.weapons).length) ? src.weapons : (snap.weapons || {});
        const pick = function (key) {
            const arr = Array.isArray(itemsRaw[key]) && itemsRaw[key].length ? itemsRaw[key] : snapItems[key];
            return Array.isArray(arr) ? arr : [];
        };
        return {
            skeleton: { states: states, anchors: anchors },
            weapons: weapons,
            items: {
                head: pick('head'), hat: pick('hat'), body: pick('body'),
                mount: pick('mount'), companion: pick('companion')
            }
        };
    }

    function fetchJsonWithTimeout(url, ms) {
        return new Promise(function (resolve) {
            let done = false;
            const ctrl = (typeof AbortController === 'function') ? new AbortController() : null;
            const timer = setTimeout(function () {
                if (done) return;
                done = true;
                if (ctrl) { try { ctrl.abort(); } catch (e) { } }
                resolve(null);
            }, ms);
            fetch(url, { signal: ctrl ? ctrl.signal : undefined, cache: 'no-store', mode: 'cors' })
                .then(function (r) { return r.ok ? r.json() : null; })
                .then(function (j) { if (!done) { done = true; clearTimeout(timer); resolve(j); } })
                .catch(function () { if (!done) { done = true; clearTimeout(timer); resolve(null); } });
        });
    }

    async function fetchLiveData() {
        const params = new URLSearchParams(location.search);
        const explicit = (params.get('api') || '').trim().replace(/\/+$/, '');
        const bases = [];
        if (explicit) {
            // ?api=... is an explicit override: use only that server.
            bases.push(explicit);
        } else if (location.protocol === 'http:' || location.protocol === 'https:') {
            const hn = location.hostname;
            const local = hn === 'localhost' || hn === '127.0.0.1' ||
                /^10\./.test(hn) || /^192\.168\./.test(hn) || /^172\.(1[6-9]|2\d|3[01])\./.test(hn) ||
                (hn.indexOf('.') === -1 && hn !== '');
            if (local) {
                bases.push('http://' + (hn || 'localhost') + ':8080');
            } else {
                bases.push('https://my-chat-server-ihxw.onrender.com');
            }
        }
        for (let i = 0; i < bases.length; i++) {
            const base = bases[i];
            const isRemote = base.indexOf('onrender.com') >= 0;
            const j = await fetchJsonWithTimeout(base + '/api/gfx-preview-data', isRemote ? 4500 : 1500);
            if (j && j.ok !== false && j.weapons && j.skeleton) return j;
        }
        return null;
    }

    function findBuiltin(type, id) {
        if (!id) return null;
        if (type === 'weapon') return weaponsDB[id] || null;
        const list = (DATA && DATA.items && DATA.items[type]) || [];
        for (let i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return list[i];
        return null;
    }

    function builtinList(type) {
        if (type === 'weapon') {
            return Object.keys(weaponsDB).map(function (id) {
                const w = weaponsDB[id] || {};
                return { id: w.id || id, name: w.name || id, src: w.src || '' };
            });
        }
        return (DATA && DATA.items && DATA.items[type]) || [];
    }

    function resolveDefaultSources() {
        const defs = clone(DEFAULT_SOURCES);
        ['head', 'body'].forEach(function (slot) {
            if (defs[slot].kind === 'builtin' && !findBuiltin(slot, defs[slot].id)) {
                const list = builtinList(slot);
                defs[slot] = list.length ? { kind: 'builtin', id: list[0].id } : { kind: 'none' };
            }
        });
        if (defs.weapon.kind === 'builtin' && !weaponsDB[defs.weapon.id]) {
            const ids = Object.keys(weaponsDB);
            defs.weapon = ids.length ? { kind: 'builtin', id: ids[0] } : { kind: 'none' };
        }
        resolvedDefaults = defs;
        return defs;
    }

    function setDataBadge() {
        if (!sourceBadgeEl) return;
        const when = dataInfo.generatedAt ? new Date(dataInfo.generatedAt).toLocaleString() : '';
        if (dataInfo.source === 'live') {
            sourceBadgeEl.className = 'gfx-source live';
            sourceBadgeEl.textContent = '● Live data · ' + (dataInfo.detail || 'server');
            sourceBadgeEl.title = 'Skeleton anchors + weapon dirStats loaded from /api/gfx-preview-data' + (when ? ' · ' + when : '');
        } else if (dataInfo.source === 'snapshot') {
            sourceBadgeEl.className = 'gfx-source snapshot';
            sourceBadgeEl.textContent = '● Snapshot data (server offline fallback)';
            sourceBadgeEl.title = 'Using embedded js/gfx_preview_data.js snapshot' + (when ? ' · ' + when : '');
        } else {
            sourceBadgeEl.className = 'gfx-source';
            sourceBadgeEl.textContent = 'No data available';
        }
    }

    let loadingData = false;
    async function loadData(opts) {
        if (loadingData) return;
        loadingData = true;
        setText(sourceBadgeEl, 'Loading data…');
        let live = null;
        try { live = await fetchLiveData(); } catch (e) { live = null; }
        if (live) {
            DATA = normalizeData(live);
            dataInfo = { source: 'live', generatedAt: live.generatedAt || Date.now(), detail: 'server' };
            pushStatus('Loaded live skeleton anchors and weapon dirStats from the game server.', 'ok');
        } else if (window.AARGON_GFX_PREVIEW_DATA) {
            DATA = normalizeData(window.AARGON_GFX_PREVIEW_DATA);
            dataInfo = { source: 'snapshot', generatedAt: window.AARGON_GFX_PREVIEW_DATA.generatedAt || 0, detail: 'embedded' };
            pushStatus('Server endpoint unavailable — using embedded snapshot data (skeleton anchors + weapons).', '');
        } else {
            DATA = normalizeData({});
            dataInfo = { source: 'none', generatedAt: 0, detail: '' };
            pushStatus('No preview data available (neither server nor embedded snapshot).', 'err');
        }
        weaponsDB = DATA.weapons || {};
        skeleton = DATA.skeleton || { states: {}, anchors: {} };
        setDataBadge();
        loadingData = false;

        resolveDefaultSources();
        if (!opts || opts.keepSources !== true) {
            sources = clone(resolvedDefaults);
            visible = Object.assign({}, DEFAULT_VISIBLE);
            weaponPoseId = (sources.weapon && sources.weapon.kind === 'builtin') ? sources.weapon.id : (Object.keys(weaponsDB)[0] || '');
        } else {
            // Validate existing selections against the refreshed data.
            SOURCE_ROWS.forEach(function (slot) {
                const s = sources[slot];
                if (!s || s.kind === 'none') return;
                if (s.kind === 'builtin' && !findBuiltin(slot, s.id)) sources[slot] = clone(resolvedDefaults[slot]);
                if (s.kind === 'upload' && !uploads.some(function (u) { return u.uid === s.uid; })) sources[slot] = clone(resolvedDefaults[slot]);
            });
            if (!weaponsDB[weaponPoseId]) weaponPoseId = Object.keys(weaponsDB)[0] || '';
        }
        renderParts();
        updateControlAvailability();
        if (opts && opts.keepControls !== true) resetControls();
        pushStatus('Ready: ' + Object.keys(weaponsDB).length + ' weapons · ' +
            Object.keys(skeleton.anchors || {}).length + ' anchor frames · ' +
            uploads.length + ' uploaded file(s).', '');
    }

    // ---------------------------------------------------------
    // Image loading
    // ---------------------------------------------------------
    function getBuiltinImage(type, id) {
        const item = findBuiltin(type, id);
        if (!item || !item.src) return null;
        const url = fixAssetUrl(item.src);
        let rec = imageCache.get(url);
        if (!rec) {
            rec = { img: new Image(), state: 'loading' };
            imageCache.set(url, rec);
            rec.img.onload = function () { rec.state = 'ok'; };
            rec.img.onerror = function () {
                rec.state = 'err';
                console.warn('[gfxpreview] could not load built-in image:', url);
            };
            rec.img.src = url;
        }
        return rec.state === 'ok' ? rec.img : null;
    }

    function sourceImage(type) {
        const src = sources[type];
        if (!src || src.kind === 'none') return null;
        if (src.kind === 'upload') {
            for (let i = 0; i < uploads.length; i++) if (uploads[i].uid === src.uid) return uploads[i].img || null;
            return null;
        }
        if (src.kind === 'builtin') return getBuiltinImage(type, src.id);
        return null;
    }

    // ---------------------------------------------------------
    // Upload detection / files
    // ---------------------------------------------------------
    function detectTemplate(w, h) {
        for (let i = 0; i < TEMPLATES.length; i++) {
            if (TEMPLATES[i].w === w && TEMPLATES[i].h === h) return TEMPLATES[i];
        }
        return { key: 'unknown', w: 0, h: 0, label: 'Unknown size' };
    }

    function resolveUploadType(tpl, name, excludeUid) {
        if (!tpl || tpl.key === 'unknown') return 'unknown';
        if (tpl.key !== 'head_or_hat') return tpl.key;
        const n = String(name || '').toLowerCase();
        if (/hat|cap|sombrero|gorro|casco|helmet|ciah|(^|[_\-.])hs_/.test(n)) return 'hat';
        if (/head|cabez|face|cia|(^|[_\-.])ck|h_d|h_p|(^|[_\-.])n_1|(^|[_\-.])l([_\-.]|$)/.test(n)) return 'head';
        // Ambiguous 48x256 name: fill head first, then hat.
        const hasHead = uploads.some(function (u) { return u.uid !== excludeUid && u.type === 'head'; });
        return hasHead ? 'hat' : 'head';
    }

    function resetSlotToDefault(slot) {
        sources[slot] = clone(resolvedDefaults[slot] || { kind: 'none' });
        if (slot === 'weapon' && sources[slot].kind === 'builtin') weaponPoseId = sources[slot].id;
    }

    function assignUploadToSlot(upload, type, autoSelect) {
        SOURCE_ROWS.forEach(function (slot) {
            if (slot !== type && sources[slot] && sources[slot].kind === 'upload' && sources[slot].uid === upload.uid) {
                resetSlotToDefault(slot);
            }
        });
        upload.type = type;
        if (autoSelect !== false) {
            sources[type] = { kind: 'upload', uid: upload.uid };
            visible[type] = true;
            if (type === 'weapon' && !weaponsDB[weaponPoseId]) {
                const ids = Object.keys(weaponsDB);
                weaponPoseId = ids.length ? ids[0] : '';
            }
        }
    }

    async function handleFiles(fileLikeList) {
        const files = Array.from(fileLikeList || []);
        let added = 0;
        for (let i = 0; i < files.length; i++) {
            const file = files[i];
            const isPng = file.type === 'image/png' || /\.png$/i.test(file.name || '');
            if (!isPng) {
                pushStatus('"' + (file.name || 'file') + '" skipped: only PNG files are supported.', 'warn');
                continue;
            }
            if (file.size > 30 * 1024 * 1024) {
                pushStatus('"' + (file.name || 'file') + '" skipped: max size is 30MB.', 'warn');
                continue;
            }
            const url = URL.createObjectURL(file);
            const img = new Image();
            try {
                await new Promise(function (resolve, reject) {
                    img.onload = resolve;
                    img.onerror = function () { reject(new Error('decode error')); };
                    img.src = url;
                });
            } catch (e) {
                try { URL.revokeObjectURL(url); } catch (e2) { }
                pushStatus('"' + (file.name || 'file') + '" could not be decoded as PNG.', 'err');
                continue;
            }
            const w = img.naturalWidth, h = img.naturalHeight;
            const tpl = detectTemplate(w, h);
            const uid = 'u' + (++uploadSeq);
            const type = resolveUploadType(tpl, file.name, uid);
            const upload = {
                uid: uid,
                name: file.name || ('upload_' + uid + '.png'),
                url: url, img: img, w: w, h: h, size: file.size,
                tpl: tpl, type: type
            };
            uploads.push(upload);
            added++;
            if (type !== 'unknown') {
                assignUploadToSlot(upload, type, true);
                lastUploadedType = type;
                pushStatus('"' + upload.name + '" → ' + PART_LABELS[type] + ' (' + w + '×' + h + ' · ' + tpl.label + ')', 'ok');
            } else {
                pushStatus('"' + upload.name + '" is ' + w + '×' + h + 'px — not a known template. Assign a slot manually.', 'warn');
            }
        }
        if (added) {
            renderFileList();
            renderParts();
            updateControlAvailability();
        }
    }

    function removeUpload(upload) {
        const idx = uploads.indexOf(upload);
        if (idx >= 0) uploads.splice(idx, 1);
        SOURCE_ROWS.forEach(function (slot) {
            if (sources[slot] && sources[slot].kind === 'upload' && sources[slot].uid === upload.uid) resetSlotToDefault(slot);
        });
        try { URL.revokeObjectURL(upload.url); } catch (e) { }
        pushStatus('Removed "' + upload.name + '".', '');
        renderFileList();
        renderParts();
        updateControlAvailability();
    }

    function changeUploadType(upload, newType) {
        if (!newType || newType === upload.type) return;
        if (UPLOAD_TYPES.indexOf(newType) === -1) return;
        SOURCE_ROWS.forEach(function (slot) {
            if (slot !== newType && sources[slot] && sources[slot].kind === 'upload' && sources[slot].uid === upload.uid) {
                resetSlotToDefault(slot);
            }
        });
        assignUploadToSlot(upload, newType, true);
        pushStatus('"' + upload.name + '" assigned to ' + PART_LABELS[newType] + '.', 'ok');
        renderFileList();
        renderParts();
        updateControlAvailability();
    }

    function clearUploads() {
        if (!uploads.length) {
            pushStatus('There are no uploaded files to clear.', '');
            return;
        }
        uploads.forEach(function (upload) {
            SOURCE_ROWS.forEach(function (slot) {
                if (sources[slot] && sources[slot].kind === 'upload' && sources[slot].uid === upload.uid) resetSlotToDefault(slot);
            });
            try { URL.revokeObjectURL(upload.url); } catch (e) { }
        });
        uploads = [];
        pushStatus('All uploaded files cleared.', '');
        renderFileList();
        renderParts();
        updateControlAvailability();
    }

    // ---------------------------------------------------------
    // UI rendering
    // ---------------------------------------------------------
    function renderFileList() {
        if (!fileListEl) return;
        fileListEl.innerHTML = '';
        if (!uploads.length) {
            const empty = document.createElement('div');
            empty.className = 'file-empty';
            empty.textContent = 'No files uploaded yet. Upload a head, hat, body, weapon, mount or companion sheet to preview it over the default character.';
            fileListEl.appendChild(empty);
            return;
        }
        uploads.slice().reverse().forEach(function (upload) {
            const item = document.createElement('div');
            item.className = 'file-item';

            const top = document.createElement('div');
            top.className = 'file-item-top';
            const name = document.createElement('span');
            name.className = 'file-item-name';
            name.textContent = upload.name;
            name.title = upload.name + ' · ' + upload.w + '×' + upload.h + 'px';
            const rm = document.createElement('button');
            rm.type = 'button';
            rm.className = 'gfx-btn ghost';
            rm.textContent = '✕';
            rm.title = 'Remove file';
            rm.addEventListener('click', function () { removeUpload(upload); });
            top.appendChild(name);
            top.appendChild(rm);
            item.appendChild(top);

            const bottom = document.createElement('div');
            bottom.className = 'file-item-bottom';
            const lbl = document.createElement('label');
            lbl.textContent = 'Use as';
            const sel = document.createElement('select');
            sel.className = 'gfx-select';
            if (upload.type === 'unknown') {
                const ph = document.createElement('option');
                ph.value = '';
                ph.textContent = '— Select part type —';
                sel.appendChild(ph);
            }
            UPLOAD_TYPES.forEach(function (type) {
                const o = document.createElement('option');
                o.value = type;
                o.textContent = PART_LABELS[type];
                sel.appendChild(o);
            });
            sel.value = upload.type === 'unknown' ? '' : upload.type;
            sel.addEventListener('change', function () {
                if (sel.value) changeUploadType(upload, sel.value);
            });
            bottom.appendChild(lbl);
            bottom.appendChild(sel);
            item.appendChild(bottom);

            const note = document.createElement('p');
            if (upload.type === 'unknown') {
                note.className = 'file-item-warn';
                note.textContent = upload.w + '×' + upload.h + 'px — not a known template size.';
            } else {
                note.className = 'file-item-ok';
                note.textContent = upload.w + '×' + upload.h + 'px · ' + upload.tpl.label;
            }
            item.appendChild(note);
            fileListEl.appendChild(item);
        });
    }

    function makeOption(value, text) {
        const o = document.createElement('option');
        o.value = value;
        o.textContent = text;
        return o;
    }

    function renderParts() {
        if (!partsListEl) return;
        partsListEl.innerHTML = '';
        const rows = [
            { key: 'head', kind: 'source' },
            { key: 'hat', kind: 'source' },
            { key: 'accessory', kind: 'flag' },
            { key: 'body', kind: 'source' },
            { key: 'shield', kind: 'flag' },
            { key: 'weapon', kind: 'source' },
            { key: 'mount', kind: 'source' },
            { key: 'companion', kind: 'source' }
        ];
        rows.forEach(function (row) {
            const div = document.createElement('div');
            div.className = 'part-row';
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.id = 'part-chk-' + row.key;
            cb.checked = !!visible[row.key];
            cb.addEventListener('change', function () {
                visible[row.key] = cb.checked;
            });
            const lbl = document.createElement('label');
            lbl.htmlFor = cb.id;
            lbl.textContent = PART_LABELS[row.key];
            div.appendChild(cb);
            div.appendChild(lbl);

            if (row.kind === 'source') {
                const sel = document.createElement('select');
                sel.className = 'gfx-select';
                sel.id = 'part-src-' + row.key;
                sel.appendChild(makeOption('none', '— None —'));
                const builtins = builtinList(row.key);
                if (builtins.length) {
                    const og = document.createElement('optgroup');
                    og.label = row.key === 'weapon' ? 'Game weapons' : 'Game items';
                    builtins.forEach(function (it) {
                        const label = (it.name || it.id) + (it.name && it.name !== it.id ? ' (' + it.id + ')' : '');
                        og.appendChild(makeOption('b:' + it.id, label));
                    });
                    sel.appendChild(og);
                }
                const ups = uploads.filter(function (u) { return u.type === row.key; });
                if (ups.length) {
                    const og = document.createElement('optgroup');
                    og.label = 'Uploaded';
                    ups.forEach(function (u) {
                        og.appendChild(makeOption('u:' + u.uid, u.name + ' (' + u.w + '×' + u.h + ')'));
                    });
                    sel.appendChild(og);
                }
                const cur = sources[row.key] || { kind: 'none' };
                let val = 'none';
                if (cur.kind === 'builtin') val = 'b:' + cur.id;
                else if (cur.kind === 'upload') val = 'u:' + cur.uid;
                const hasVal = Array.from(sel.options).some(function (o) { return o.value === val; });
                if (!hasVal) {
                    val = 'none';
                    sources[row.key] = { kind: 'none' };
                }
                sel.value = val;
                sel.addEventListener('change', function () { onSourceChange(row.key, sel.value); });
                div.appendChild(sel);
            } else {
                const hint = document.createElement('span');
                hint.className = 'part-hint';
                hint.textContent = row.key === 'accessory' ? 'weapon sheet overlay' : 'cyan bubble ring';
                div.appendChild(hint);
            }
            partsListEl.appendChild(div);
        });

        // Weapon pose / stats select
        if (poseSelectEl) {
            poseSelectEl.innerHTML = '';
            const ids = Object.keys(weaponsDB);
            if (!ids.length) {
                poseSelectEl.appendChild(makeOption('', '—'));
            } else {
                ids.forEach(function (id) {
                    const w = weaponsDB[id] || {};
                    poseSelectEl.appendChild(makeOption(id, (w.name || id) + ' (' + (w.type || 'melee') + ')'));
                });
                if (!weaponPoseId || !weaponsDB[weaponPoseId]) weaponPoseId = ids[0];
                poseSelectEl.value = weaponPoseId;
            }
        }
    }

    function onSourceChange(slot, value) {
        if (value === 'none') {
            sources[slot] = { kind: 'none' };
        } else if (value.indexOf('b:') === 0) {
            const id = value.slice(2);
            if (!findBuiltin(slot, id)) return;
            sources[slot] = { kind: 'builtin', id: id };
            visible[slot] = true;
            if (slot === 'weapon') weaponPoseId = id;
        } else if (value.indexOf('u:') === 0) {
            const uid = value.slice(2);
            if (!uploads.some(function (u) { return u.uid === uid; })) return;
            sources[slot] = { kind: 'upload', uid: uid };
            visible[slot] = true;
        }
        renderParts();
        updateControlAvailability();
    }

    function updateControlAvailability() {
        if (poseSelectEl) {
            const src = sources.weapon || { kind: 'none' };
            const uploadedWeapon = src.kind === 'upload';
            poseSelectEl.disabled = !uploadedWeapon;
            if (src.kind === 'builtin' && weaponsDB[src.id]) {
                weaponPoseId = src.id;
            } else if (!weaponsDB[weaponPoseId]) {
                const ids = Object.keys(weaponsDB);
                weaponPoseId = ids.length ? ids[0] : '';
            }
            if (weaponPoseId) poseSelectEl.value = weaponPoseId;
            poseSelectEl.title = uploadedWeapon
                ? 'Pose and animation stats used to hold the uploaded weapon sheet'
                : 'Built-in weapons use their own dirStats automatically';
        }
    }

    function resetControls() {
        state.anim = 'idle_armed';
        state.dir = 0;
        state.zoom = 3;
        state.playing = true;
        state.speed = 1;
        state.bg = 'green';
        state.guides = true;
        state.pausedFrame = 0;
        state.playTime = 0;
        if (animSelect) animSelect.value = state.anim;
        if (dirSelect) dirSelect.value = String(state.dir);
        if (zoomSelect) zoomSelect.value = String(state.zoom);
        if (speedSelect) speedSelect.value = String(state.speed);
        if (guidesToggle) guidesToggle.checked = state.guides;
        bgButtons.forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-bg') === state.bg); });
    }

    function resetAll() {
        sources = clone(resolvedDefaults);
        visible = Object.assign({}, DEFAULT_VISIBLE);
        const wsrc = sources.weapon;
        weaponPoseId = (wsrc && wsrc.kind === 'builtin') ? wsrc.id : (Object.keys(weaponsDB)[0] || '');
        resetControls();
        renderParts();
        updateControlAvailability();
        pushStatus('Reset to defaults (uploaded files kept in the list).', '');
    }

    // ---------------------------------------------------------
    // Engine math (ported 1:1 from game_core.js with local data)
    // ---------------------------------------------------------
    function getAnimClip(stateName) { return ANIM_CLIPS[stateName] || ANIM_CLIPS.idle; }

    function getDirStats(weaponId, dir) {
        if (!weaponId || weaponId === 'none' || !weaponsDB[weaponId] || !weaponsDB[weaponId].dirStats) return null;
        const ds = weaponsDB[weaponId].dirStats;
        return ds[dir] || ds[String(dir)] || ds[0] || null;
    }

    function getFrameCount(weaponId, stateName, dir) {
        const clip = getAnimClip(stateName);
        const def = Math.max(1, Number(clip.frames) || 1);
        const stats = getDirStats(weaponId, dir);
        const count = stats && stats.frameCounts && stats.frameCounts[stateName];
        if (count) return Math.max(1, Math.min(64, Number(count) || def));
        return def;
    }

    function getAnimFpsFor(weaponId, stateName, dir, fallback) {
        const clip = getAnimClip(stateName);
        const def = fallback !== undefined ? fallback : clip.fps;
        const stats = getDirStats(weaponId, dir);
        if (stats) {
            let fps = stats.animFps && stats.animFps[stateName];
            if (!fps && stateName === 'walk_armed') fps = stats.fps;
            if (fps) return Math.max(1, Math.min(60, Number(fps) || def));
        }
        return def;
    }

    function getBobMode(weaponId, stateName, dir) {
        const clip = getAnimClip(stateName);
        const stats = getDirStats(weaponId, dir);
        if (stats && stats.bobMode && stats.bobMode[stateName]) return stats.bobMode[stateName];
        return clip.bobMode || 'default';
    }

    function getFrameBobY(weaponId, stateName, dir, frame) {
        const stats = getDirStats(weaponId, dir);
        if (!stats || !stats.animFrames) return 0;
        function rawBobAt(fr) {
            const data = stats.animFrames[stateName] && stats.animFrames[stateName][fr];
            return data && data.bobY !== undefined ? (Number(data.bobY) || 0) : 0;
        }
        const clip = getAnimClip(stateName);
        const frames = getFrameCount(weaponId, stateName, dir);
        const f = Number(frame) || 0;
        const f0 = Math.floor(f);
        const t = f - f0;
        const f1 = clip.loop === false ? Math.min(f0 + 1, frames - 1) : (f0 + 1) % frames;
        const a = rawBobAt(f0);
        const b = rawBobAt(f1);
        return a + (b - a) * t;
    }

    const LERP_FIELDS = ['wX', 'wY', 'wRot', 'hX', 'hY', 'hRot', 'aX', 'aY', 'aRot', 'bobY', 'hitX', 'hitY', 'hitRot', 'hitLen', 'hitWid'];
    const ANGLE_FIELDS = { wRot: true, hRot: true, aRot: true, hitRot: true };
    const FIELD_CHANNEL = {
        wX: 'w', wY: 'w', wRot: 'w', hX: 'h', hY: 'h', hRot: 'h',
        aX: 'acc', aY: 'acc', aRot: 'acc', bobY: 'bob',
        hitX: 'hit', hitY: 'hit', hitRot: 'hit', hitLen: 'hit', hitWid: 'hit'
    };
    const DEFAULT_INTERP_CHANNELS = { h: true, w: true, bob: true, hit: true, acc: true };

    function getInterpChannels(weaponId, stateName, dir) {
        const out = Object.assign({}, DEFAULT_INTERP_CHANNELS);
        const stats = getDirStats(weaponId, dir);
        const channels = stats && stats.interpChannels && stats.interpChannels[stateName];
        if (channels) {
            for (const key in out) {
                if (Object.prototype.hasOwnProperty.call(channels, key)) out[key] = !!channels[key];
            }
        }
        return out;
    }

    function getInterpMode(weaponId, stateName, dir) {
        const clip = getAnimClip(stateName);
        const stats = getDirStats(weaponId, dir);
        if (stats && stats.interpMode && stats.interpMode[stateName]) return stats.interpMode[stateName];
        return clip.interpMode || 'step';
    }

    function lerpAngle(a, b, t) {
        const delta = ((b - a + 180) % 360 + 360) % 360 - 180;
        return a + delta * t;
    }

    function getWeaponFrameStats(weaponId, stateName, dir, frame, baseStats) {
        let base = baseStats;
        if (!base) base = getDirStats(weaponId, dir) || {};
        const out = {};
        for (const key in base) {
            if (Object.prototype.hasOwnProperty.call(base, key)) out[key] = base[key];
        }
        const stateFrames = base.animFrames && base.animFrames[stateName];
        const frameData = stateFrames && stateFrames[frame];
        if (frameData) {
            for (const fkey in frameData) {
                if (Object.prototype.hasOwnProperty.call(frameData, fkey)) out[fkey] = frameData[fkey];
            }
        }
        return out;
    }

    function getWeaponFrameStatsInterpolated(weaponId, stateName, dir, frameFloat, baseStats) {
        const mode = getInterpMode(weaponId, stateName, dir);
        const clip = getAnimClip(stateName);
        if (mode !== 'linear') {
            return getWeaponFrameStats(weaponId, stateName, dir, Math.floor(frameFloat), baseStats);
        }
        const frames = getFrameCount(weaponId, stateName, dir);
        const base = Math.floor(frameFloat);
        const t = frameFloat - base;
        const f0 = ((base % frames) + frames) % frames;
        const f1 = clip.loop === false ? Math.min(f0 + 1, frames - 1) : (f0 + 1) % frames;
        const d0 = getWeaponFrameStats(weaponId, stateName, dir, f0, baseStats);
        const d1 = getWeaponFrameStats(weaponId, stateName, dir, f1, baseStats);
        const channels = getInterpChannels(weaponId, stateName, dir);
        const out = {};
        for (const key in d0) {
            if (Object.prototype.hasOwnProperty.call(d0, key)) out[key] = d0[key];
        }
        LERP_FIELDS.forEach(function (field) {
            if (channels[FIELD_CHANNEL[field]] === false) return;
            const a = Number(d0[field]);
            const b = Number(d1[field]);
            if (!isFinite(a) || !isFinite(b)) return;
            out[field] = ANGLE_FIELDS[field] ? lerpAngle(a, b, t) : (a + (b - a) * t);
        });
        return out;
    }

    // ---------------------------------------------------------
    // Frame / state computation
    // ---------------------------------------------------------
    function isMountActive() {
        return !!(visible.mount && sources.mount && sources.mount.kind !== 'none' && sourceImage('mount'));
    }

    function computeFrameInfo() {
        const mountActive = isMountActive();
        const rawAnim = state.anim;
        const animState = mountActive ? 'sit' : (rawAnim === 'swing' ? 'idle_armed' : rawAnim);
        const isSwing = !mountActive && rawAnim === 'swing';
        const clip = getAnimClip(animState);
        const dir = state.dir;
        const poseId = weaponPoseId;
        const frames = getFrameCount(poseId, animState, dir);
        const fps = Math.max(1, getAnimFpsFor(poseId, animState, dir));
        let frameFloat = 0, safeFrameX = 0, progress = 0;
        if (mountActive || animState === 'sit') {
            frameFloat = 0; safeFrameX = 0; progress = 0;
        } else if (state.playing) {
            const total = frames * 1000 / fps;
            const tt = ((state.playTime % total) + total) % total;
            progress = tt / total;
            if (animState === 'shoot' || animState === 'reload') {
                frameFloat = Math.min(frames - 0.0001, progress * frames);
                safeFrameX = Math.floor(frameFloat);
            } else {
                frameFloat = progress * frames;
                safeFrameX = Math.floor(frameFloat) % frames;
            }
        } else {
            const pf = ((Math.round(state.pausedFrame) % frames) + frames) % frames;
            safeFrameX = pf;
            frameFloat = pf;
            progress = frames > 1 ? (pf + 0.5) / frames : 0.5;
        }
        return {
            mountActive: mountActive, rawAnim: rawAnim, animState: animState, isSwing: isSwing,
            clip: clip, dir: dir, poseId: poseId, frames: frames, fps: fps,
            frameFloat: frameFloat, safeFrameX: safeFrameX, progress: progress
        };
    }

    // ---------------------------------------------------------
    // Rendering
    // ---------------------------------------------------------
    function resizeCanvas() {
        const rect = stageEl.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.max(1, Math.round(rect.width));
        const h = Math.max(1, Math.round(rect.height));
        view.w = w; view.h = h; view.dpr = dpr;
        const tw = Math.round(w * dpr), th = Math.round(h * dpr);
        if (canvas.width !== tw || canvas.height !== th) {
            canvas.width = tw;
            canvas.height = th;
        }
    }

    function drawBackground(cw, ch) {
        if (state.bg === 'green') {
            ctx.fillStyle = '#008000';
            ctx.fillRect(0, 0, cw, ch);
        } else if (state.bg === 'gray') {
            ctx.fillStyle = '#7a7f87';
            ctx.fillRect(0, 0, cw, ch);
        } else if (state.bg === 'dark') {
            ctx.fillStyle = '#0d1117';
            ctx.fillRect(0, 0, cw, ch);
        } else {
            const size = 16;
            for (let y = 0; y < ch; y += size) {
                for (let x = 0; x < cw; x += size) {
                    ctx.fillStyle = ((Math.floor(x / size) + Math.floor(y / size)) % 2 === 0) ? '#2a2f39' : '#191d24';
                    ctx.fillRect(x, y, size, size);
                }
            }
        }
    }

    function drawGuides(cx, cy, zoom) {
        ctx.save();
        // Crosshair through the player origin.
        ctx.strokeStyle = 'rgba(255,255,255,0.30)';
        ctx.lineWidth = 1;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(cx + 0.5, 0);
        ctx.lineTo(cx + 0.5, view.h);
        ctx.moveTo(0, cy + 0.5);
        ctx.lineTo(view.w, cy + 0.5);
        ctx.stroke();
        // 48x64 body frame box (centered on the player origin, like the engine frame).
        ctx.strokeStyle = 'rgba(255,255,255,0.42)';
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(cx - 24 * zoom + 0.5, cy - 32 * zoom + 0.5, 48 * zoom, 64 * zoom);
        ctx.setLineDash([]);
        // Frame label
        if (zoom >= 2) {
            ctx.fillStyle = 'rgba(255,255,255,0.55)';
            ctx.font = '10px monospace';
            ctx.fillText('48×64', cx - 24 * zoom + 4, cy - 32 * zoom - 4);
        }
        ctx.restore();
    }

    function drawCompanion(img, dir, t) {
        const cols = Math.max(1, Math.floor(img.naturalWidth / 32));
        const rows = Math.max(1, Math.floor(img.naturalHeight / 32));
        const row = Math.min(dir, rows - 1);
        const frame = Math.floor(t / 120) % cols;
        const offs = [[0, -24], [24, 0], [-24, 0], [0, 24]];
        const off = offs[dir] || offs[0];
        ctx.drawImage(img, frame * 32, row * 32, 32, 32, off[0] - 16, off[1] - 16, 32, 32);
    }

    function render() {
        if (!view.w || !view.h) return;
        const cw = view.w, ch = view.h;
        ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
        ctx.imageSmoothingEnabled = false;
        drawBackground(cw, ch);

        if (!DATA) {
            if (frameLabelEl) setText(frameLabelEl, 'Loading…');
            return;
        }

        const info = computeFrameInfo();
        const dir = info.dir;
        const zoom = state.zoom;
        const cx = Math.round(cw / 2), cy = Math.round(ch / 2);
        const t = state.playTime;
        const fw = 48, fh = 64;

        // ---- World data (matches pixi_world.updateEntityRecord) ----
        const mountImg = info.mountActive ? sourceImage('mount') : null;
        let drawX = 0, drawY = 0;
        let pXOffset = 0, pYOffset = -12, mYOffset = 16;
        if (info.mountActive) {
            let cfg = null;
            if (sources.mount && sources.mount.kind === 'builtin') {
                const mountItem = findBuiltin('mount', sources.mount.id);
                const ds = mountItem && mountItem.dirStats
                    ? (mountItem.dirStats[dir] || mountItem.dirStats[String(dir)] || mountItem.dirStats[0])
                    : null;
                cfg = ds;
            }
            if (cfg) {
                if (cfg.pY !== undefined) pYOffset = Number(cfg.pY);
                if (cfg.mY !== undefined) mYOffset = Number(cfg.mY);
                if (cfg.pX !== undefined) pXOffset = Number(cfg.pX);
            }
            drawX += pXOffset;
            drawY += pYOffset;
        }
        const offsetX = drawX - fw / 2;
        const offsetY = drawY - fh / 2;

        // Wobble (head / hand bob)
        let wobbleY = 0;
        if (info.mountActive || info.animState === 'idle_armed') {
            wobbleY = WOBBLE_PATTERN[Math.floor(t / 250) % 8] || 0;
        } else {
            wobbleY = WOBBLE_PATTERN[info.safeFrameX % 8] || 0;
        }
        const bobMode = getBobMode(info.poseId, info.animState, dir);
        if (bobMode === 'frame') {
            wobbleY = getFrameBobY(info.poseId, info.animState, dir, info.frameFloat);
        } else if (bobMode === 'none') {
            wobbleY = 0;
        }

        // Body / anchor frame
        const bodyState = info.clip.bodyState || info.animState;
        const bodyFrameIndex = info.clip.bodyFrame === 'follow' ? info.safeFrameX : (Number(info.clip.bodyFrame) || 0);
        const baseRow = (skeleton.states && skeleton.states[bodyState] !== undefined) ? skeleton.states[bodyState] : 0;
        const anchorKey = bodyState + '_' + dir + '_' + bodyFrameIndex;
        const rawAnchors = (skeleton.anchors && skeleton.anchors[anchorKey]) || {};
        const headAnc = rawAnchors.head || [0, 0];
        const handAnc = rawAnchors.handR || [12, 12];

        // Weapon frame stats
        const poseId = info.mountActive ? '' : info.poseId;
        const wDef = poseId && weaponsDB[poseId] ? weaponsDB[poseId] : null;
        const wStats = wDef || {};
        const baseStats = wDef ? (getDirStats(poseId, dir) || {}) : {};
        const d = info.mountActive ? {} : getWeaponFrameStatsInterpolated(poseId, info.animState, dir, info.frameFloat, baseStats);
        const statsType = wStats.type || 'melee';

        const handX = drawX + handAnc[0];
        const handY = drawY + handAnc[1] + wobbleY;

        let baseAimAngle = 0, dirM = 1;
        if (statsType !== 'ranged') {
            if (dir === 0) baseAimAngle = Math.PI / 2;
            else if (dir === 1) { baseAimAngle = Math.PI; dirM = -1; }
            else if (dir === 3) { baseAimAngle = -Math.PI / 2; dirM = -1; }
        }
        let currentAnimRot = d.wRot || 0;
        let stabOffsetX = 0, stabOffsetY = 0;
        if (!info.mountActive) {
            if (info.isSwing) {
                if (wStats.id === 'trash_picker') {
                    const stabProgress = Math.sin(info.progress * Math.PI);
                    const stabDistance = 14;
                    if (dir === 0) stabOffsetY = stabProgress * stabDistance;
                    else if (dir === 1) stabOffsetX = -stabProgress * stabDistance;
                    else if (dir === 2) stabOffsetX = stabProgress * stabDistance;
                    else if (dir === 3) stabOffsetY = -stabProgress * stabDistance;
                } else if (statsType !== 'ranged') {
                    currentAnimRot += (d.wSwg || 90) * info.progress;
                }
            } else if (info.animState === 'shoot' && statsType === 'ranged') {
                const tiltAmount = Math.sin(info.progress * Math.PI) * (d.wSwg || 0);
                currentAnimRot -= tiltAmount * dirM;
            }
        }
        const totalWeaponRot = baseAimAngle + (currentAnimRot * dirM * Math.PI / 180);

        // Images
        const bodyImg = visible.body ? sourceImage('body') : null;
        const headImg = visible.head ? sourceImage('head') : null;
        const hatImg = visible.hat ? sourceImage('hat') : null;
        const weaponImg = (!info.mountActive && visible.weapon) ? sourceImage('weapon') : null;
        const companionImg = visible.companion ? sourceImage('companion') : null;

        // ---- Draw (scaled world coordinates, origin = player base) ----
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(zoom, zoom);

        if (companionImg) drawCompanion(companionImg, dir, t);

        const items = [];
        const add = function (z, fn) { items.push({ z: z, i: items.length, fn: fn }); };

        // Mount (drawn at baseX/baseY, not affected by pX/pY offsets)
        if (mountImg) {
            add(dir === 0 ? 40 : 0, function () {
                const moving = info.rawAnim === 'walk_armed' || info.rawAnim === 'walk_unarmed';
                const mf = moving ? [1, 2, 1, 0][Math.floor(t / 150) % 4] : 0;
                ctx.drawImage(mountImg, mf * 96, dir * 96, 96, 96, -48, -48 + mYOffset, 96, 96);
            });
        }

        // Accessory (weapon sheet overlay)
        if (!info.mountActive && visible.accessory && weaponImg) {
            const aX = Number(d.aX) || 0, aY = Number(d.aY) || 0;
            const aRot = (Number(d.aRot) || 0) * Math.PI / 180;
            const aZ = d.aZ !== undefined ? d.aZ : 1;
            add(aZ ? 50 : 10, function () {
                ctx.save();
                ctx.translate(offsetX + aX, offsetY + aY);
                ctx.rotate(aRot);
                if (d.wTileX !== undefined && d.wTileX !== null) {
                    const sx = Number(d.wTileX) * 16, sy = (Number(d.wTileY) || 0) * 16;
                    ctx.drawImage(weaponImg, sx, sy, 16, 16, -8, -8, 16, 16);
                } else {
                    ctx.drawImage(weaponImg, 48, dir * 64, 48, 64, -24, -32, 48, 64);
                }
                ctx.restore();
            });
        }

        // Body
        if (bodyImg) {
            add(20, function () {
                ctx.drawImage(bodyImg, bodyFrameIndex * fw, (baseRow + dir) * fh, fw, fh, offsetX, offsetY, fw, fh);
            });
        }

        // Head
        if (headImg) {
            add(30, function () {
                const frameH = headImg.naturalHeight ? headImg.naturalHeight / 4 : 0;
                if (!frameH) return;
                ctx.drawImage(headImg, 0, dir * frameH, fw, frameH, offsetX + headAnc[0], offsetY + headAnc[1] + wobbleY, fw, frameH);
            });
        }

        // Hat
        if (hatImg) {
            add(31, function () {
                const frameH = hatImg.naturalHeight ? hatImg.naturalHeight / 4 : 0;
                if (!frameH) return;
                ctx.drawImage(hatImg, 0, dir * frameH, fw, frameH, offsetX + headAnc[0], offsetY + headAnc[1] + wobbleY, fw, frameH);
            });
        }

        // Weapon + Hand
        if (weaponImg) {
            const wZ = d.wZ !== undefined ? d.wZ : 1;
            const hZ = d.hZ !== undefined ? d.hZ : 1;
            const pivotX = Number(wStats.pivotX) || 0, pivotY = Number(wStats.pivotY) || 0;
            const handBaseX = handX + (Number(d.wX) || 0) + stabOffsetX;
            const handBaseY = handY + (Number(d.wY) || 0) + stabOffsetY;
            add(wZ ? 50 : 10, function () {
                ctx.save();
                ctx.translate(handBaseX, handBaseY);
                ctx.rotate(totalWeaponRot);
                ctx.drawImage(weaponImg, 0, dir * 64, 48, 64, -pivotX - 24, -pivotY - 32, 48, 64);
                ctx.restore();
            });
            if (bodyImg) {
                add(hZ ? 51 : 11, function () {
                    ctx.save();
                    ctx.translate(handBaseX, handBaseY);
                    ctx.rotate(totalWeaponRot);
                    ctx.translate(Number(d.hX) || 0, Number(d.hY) || 0);
                    ctx.rotate((Number(d.hRot) || 0) * Math.PI / 180);
                    const tx = (d.tX !== undefined && d.tX !== null) ? Number(d.tX) : 13;
                    const ty = (d.tY !== undefined && d.tY !== null) ? Number(d.tY) : 0;
                    ctx.drawImage(bodyImg, tx * 16, ty * 16, 16, 16, -8, -8, 16, 16);
                    ctx.restore();
                });
            }
        }

        // Shield bubble (pulsing ring like the in-game spawn shield)
        if (visible.shield) {
            add(60, function () {
                const cycle = 2000;
                const rem = cycle - (t % cycle);
                const pulse = Math.abs(Math.sin(t / 150));
                const alpha = (rem / cycle) * 0.55 * pulse;
                const radius = fw / 2 + 4;
                ctx.beginPath();
                ctx.arc(drawX, drawY, radius, 0, Math.PI * 2);
                ctx.fillStyle = 'rgba(0,207,255,' + Math.max(0.02, alpha * 0.4).toFixed(3) + ')';
                ctx.fill();
                ctx.lineWidth = 2.5;
                ctx.strokeStyle = 'rgba(0,207,255,' + Math.max(0.08, alpha).toFixed(3) + ')';
                ctx.stroke();
            });
        }

        items.sort(function (a, b) { return a.z - b.z || a.i - b.i; });
        for (let i = 0; i < items.length; i++) items[i].fn();

        ctx.restore();

        if (state.guides) drawGuides(cx, cy, zoom);

        // ---- Overlay / controls sync ----
        setText(frameLabelEl, 'Frame: ' + (info.safeFrameX + 1) + '/' + info.frames);
        setText(zoomLabelEl, 'Zoom: ' + zoom + 'x');
        setText(stageBadgeEl, (ANIM_LABELS[info.rawAnim] || info.rawAnim) + ' · ' + DIR_LABELS[dir] +
            (info.mountActive ? ' · Mounted' : '') + (info.isSwing ? ' · Swing' : ''));
        if (frameSlider) {
            const maxV = String(Math.max(0, info.frames - 1));
            if (frameSlider.max !== maxV) frameSlider.max = maxV;
            if (document.activeElement !== frameSlider || !state.playing) {
                const v = String(info.safeFrameX);
                if (frameSlider.value !== v) frameSlider.value = v;
            }
        }
        if (playBtn) {
            const label = state.playing ? '⏸ Pause' : '▶ Play';
            if (playBtn.textContent !== label) playBtn.textContent = label;
        }
        if (mountNoteEl) {
            const showNote = info.mountActive ? '' : 'none';
            if (mountNoteEl.style.display !== showNote) mountNoteEl.style.display = showNote;
        }
    }

    // ---------------------------------------------------------
    // Playback / controls
    // ---------------------------------------------------------
    function pausePlayback() {
        if (!state.playing) return;
        const info = computeFrameInfo();
        state.pausedFrame = info.safeFrameX;
        state.playing = false;
    }

    function resumePlayback() {
        if (state.playing) return;
        const info = computeFrameInfo();
        const total = info.frames * 1000 / Math.max(1, info.fps);
        state.playTime = (info.safeFrameX / Math.max(1, info.frames)) * total;
        state.playing = true;
    }

    function stepFrame(delta) {
        const info = computeFrameInfo();
        if (state.playing) {
            state.pausedFrame = info.safeFrameX;
            state.playing = false;
        }
        const frames = info.frames;
        state.pausedFrame = ((state.pausedFrame + delta) % frames + frames) % frames;
    }

    function setFrameFromSlider(val) {
        const info = computeFrameInfo();
        if (state.playing) state.playing = false;
        const frames = info.frames;
        state.pausedFrame = ((Math.round(val) % frames) + frames) % frames;
    }

    function resetAnimationClock() {
        state.playTime = 0;
        state.pausedFrame = 0;
    }

    function bindControls() {
        if (uploadBtn && fileInput) uploadBtn.addEventListener('click', function () { fileInput.click(); });
        if (dropzone && fileInput) {
            dropzone.addEventListener('click', function () { fileInput.click(); });
            dropzone.addEventListener('keydown', function (ev) {
                if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); fileInput.click(); }
            });
        }
        if (fileInput) {
            fileInput.addEventListener('change', function () {
                handleFiles(fileInput.files);
                fileInput.value = '';
            });
        }
        if (dropzone) {
            ['dragenter', 'dragover'].forEach(function (evName) {
                dropzone.addEventListener(evName, function (ev) {
                    ev.preventDefault();
                    ev.stopPropagation();
                    dropzone.classList.add('drag-over');
                });
            });
            ['dragleave', 'dragend'].forEach(function (evName) {
                dropzone.addEventListener(evName, function (ev) {
                    ev.preventDefault();
                    ev.stopPropagation();
                    dropzone.classList.remove('drag-over');
                });
            });
            dropzone.addEventListener('drop', function (ev) {
                ev.preventDefault();
                ev.stopPropagation();
                dropzone.classList.remove('drag-over');
                if (ev.dataTransfer && ev.dataTransfer.files) handleFiles(ev.dataTransfer.files);
            });
        }
        window.addEventListener('dragover', function (ev) { ev.preventDefault(); });
        window.addEventListener('drop', function (ev) { ev.preventDefault(); });

        if (clearUploadsBtn) clearUploadsBtn.addEventListener('click', clearUploads);
        if (resetBtn) resetBtn.addEventListener('click', resetAll);
        if (reloadDataBtn) reloadDataBtn.addEventListener('click', function () {
            pushStatus('Reloading live data…', '');
            loadData({ keepSources: true, keepControls: true });
        });

        if (animSelect) animSelect.addEventListener('change', function () {
            state.anim = animSelect.value;
            resetAnimationClock();
        });
        if (dirSelect) dirSelect.addEventListener('change', function () {
            state.dir = Math.max(0, Math.min(3, Number(dirSelect.value) || 0));
            resetAnimationClock();
        });
        if (zoomSelect) zoomSelect.addEventListener('change', function () {
            state.zoom = Number(zoomSelect.value) || 3;
        });
        if (speedSelect) speedSelect.addEventListener('change', function () {
            state.speed = Number(speedSelect.value) || 1;
        });
        if (guidesToggle) guidesToggle.addEventListener('change', function () {
            state.guides = !!guidesToggle.checked;
        });
        bgButtons.forEach(function (btn) {
            btn.addEventListener('click', function () {
                state.bg = btn.getAttribute('data-bg') || 'green';
                bgButtons.forEach(function (b) { b.classList.toggle('active', b === btn); });
            });
        });
        if (playBtn) playBtn.addEventListener('click', function () {
            if (state.playing) pausePlayback(); else resumePlayback();
        });
        if (prevBtn) prevBtn.addEventListener('click', function () { stepFrame(-1); });
        if (nextBtn) nextBtn.addEventListener('click', function () { stepFrame(1); });
        if (frameSlider) {
            frameSlider.addEventListener('input', function () { setFrameFromSlider(frameSlider.value); });
        }
        if (poseSelectEl) poseSelectEl.addEventListener('change', function () {
            const id = poseSelectEl.value;
            if (id && weaponsDB[id]) weaponPoseId = id;
        });
        document.addEventListener('keydown', function (ev) {
            const tag = ev.target && ev.target.tagName ? String(ev.target.tagName).toLowerCase() : '';
            if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
            if (ev.key === ' ') { ev.preventDefault(); if (state.playing) pausePlayback(); else resumePlayback(); }
            else if (ev.key === 'ArrowLeft') { ev.preventDefault(); stepFrame(-1); }
            else if (ev.key === 'ArrowRight') { ev.preventDefault(); stepFrame(1); }
        });
    }

    // ---------------------------------------------------------
    // Main loop / init
    // ---------------------------------------------------------
    let lastTs = 0;
    function tick(ts) {
        requestAnimationFrame(tick);
        if (!lastTs) lastTs = ts;
        const dt = Math.max(0, Math.min(100, ts - lastTs));
        lastTs = ts;
        if (state.playing) state.playTime += dt * state.speed;
        render();
    }

    async function init() {
        bindControls();
        resizeCanvas();
        if (typeof ResizeObserver === 'function') {
            new ResizeObserver(function () { resizeCanvas(); }).observe(stageEl);
        }
        window.addEventListener('resize', resizeCanvas);
        renderFileList();
        pushStatus('Loading preview data…', '');
        await loadData();
        requestAnimationFrame(tick);
        window.addEventListener('beforeunload', function () {
            uploads.forEach(function (u) { try { URL.revokeObjectURL(u.url); } catch (e) { } });
        });
    }

    init();
})();
