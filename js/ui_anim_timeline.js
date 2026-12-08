// =========================================================
// AARGON ANIMATION TIMELINE
// First slice: walk_armed frames, per-direction FPS,
// auto-follow facing and preview override.
// =========================================================
(function () {
    'use strict';

    var editor = document.getElementById('skeleton-editor');
    var timeline = document.getElementById('skel-timeline');
    if (!editor || !timeline) return;

    var CLIPS = window.AargonAnimClips || {
        idle: { frames: 4, fps: 12, bodyState: 'idle', bodyFrame: 'follow' },
        idle_armed: { frames: 8, fps: 8, bodyState: 'walk_armed', bodyFrame: 0 },
        walk_armed: { frames: 6, fps: 12, bodyState: 'walk_armed', bodyFrame: 'follow' },
        walk_unarmed: { frames: 8, fps: 12, bodyState: 'walk_unarmed', bodyFrame: 'follow' }
    };
    var DIR_NAMES = ['Down', 'Left', 'Right', 'Up'];

    var stateSelect = document.getElementById('edit-skel-state');
    var dirSelect = document.getElementById('edit-skel-dir');
    var frameInput = document.getElementById('edit-skel-frame');
    var clipLabel = document.getElementById('skel-tl-clip');
    var frameLabel = document.getElementById('skel-tl-frame');
    var timingLabel = document.getElementById('skel-tl-timing');
    var playBtn = document.getElementById('skel-tl-play');
    var loopBtn = document.getElementById('skel-tl-loop');
    var addFrameBtn = document.getElementById('skel-tl-add-frame');
    var delFrameBtn = document.getElementById('skel-tl-del-frame');
    var fpsInput = document.getElementById('skel-tl-fps');
    var followBtn = document.getElementById('skel-tl-follow');
    var clearBtn = document.getElementById('skel-tl-clear');
    var saveBtn = document.getElementById('skel-tl-save');
    var bobSelect = document.getElementById('skel-tl-bob');
    var interpSelect = document.getElementById('skel-tl-interp');
    var transInput = document.getElementById('skel-tl-trans');
    var channelButtons = Array.prototype.slice.call(
        document.querySelectorAll('[data-interp-channel]')
    );
    var zoomLabel = document.getElementById('skel-tl-zoom');
    var framesEl = document.getElementById('skel-tl-frames');
    var dirFpsInputs = Array.prototype.slice.call(
        document.querySelectorAll('[data-skel-dir-fps]')
    );

    var playing = false;
    var loop = true;
    var follow = true;
    var currentFrame = 0;
    var currentFrameFloat = 0;
    var rafId = 0;
    var lastTime = 0;
    var wasOpen = editor.style.display !== 'none';
    var editorToolbar = document.getElementById('editor-toolbar');
    var prevToolbarDisplay = null;
    var localFps = {};

    function playerRef() {
        return window.player || null;
    }

    function weaponDb() {
        return window.weaponsDB || null;
    }

    function weaponId() {
        var pl = playerRef();
        if (!pl || !pl.equippedWeapon || pl.equippedWeapon === 'none') return null;
        return pl.equippedWeapon;
    }

    function currentState() {
        return stateSelect ? stateSelect.value : 'walk_armed';
    }

    function currentDir() {
        return dirSelect ? Number(dirSelect.value) || 0 : 0;
    }

    function currentClip() {
        return CLIPS[currentState()] || CLIPS.walk_armed;
    }

    function currentFrameCount() {
        var wId = weaponId();
        if (wId && typeof window.getFrameCount === 'function') {
            return window.getFrameCount(wId, currentState(), currentDir());
        }
        return Math.max(1, Number(currentClip().frames) || 1);
    }

    function setFrameCount(count) {
        var wId = weaponId();
        var db = weaponDb();
        if (!wId || !db || !db[wId]) return;

        var state = currentState();
        var dir = currentDir();
        if (!db[wId].dirStats) db[wId].dirStats = {};
        if (!db[wId].dirStats[dir]) db[wId].dirStats[dir] = {};
        var stats = db[wId].dirStats[dir];
        if (!stats.frameCounts) stats.frameCounts = {};

        count = Math.max(1, Math.min(64, Math.round(Number(count) || 1)));
        stats.frameCounts[state] = count;

        var catalog = window.MASTER_CATALOG && window.MASTER_CATALOG[wId];
        if (catalog) {
            if (!catalog.dirStats) catalog.dirStats = {};
            if (!catalog.dirStats[dir]) catalog.dirStats[dir] = {};
            if (!catalog.dirStats[dir].frameCounts) catalog.dirStats[dir].frameCounts = {};
            catalog.dirStats[dir].frameCounts[state] = count;
        }

        if (currentFrame >= count) currentFrame = count - 1;
        if (currentFrameFloat >= count) currentFrameFloat = count - 1;
        refresh();
        if (typeof window.updateSkelPreview === 'function') window.updateSkelPreview();
    }

    function editorOpen() {
        return editor.style.display !== 'none';
    }

    function dirName(dir) {
        return DIR_NAMES[dir] || 'Down';
    }

    function statsFor(dir) {
        var wId = weaponId();
        var db = weaponDb();
        if (!wId || !db || !db[wId]) return null;

        if (!db[wId].dirStats) db[wId].dirStats = {};
        if (!db[wId].dirStats[dir]) db[wId].dirStats[dir] = {};

        var catalog = window.MASTER_CATALOG && window.MASTER_CATALOG[wId];
        if (catalog) {
            if (!catalog.dirStats) catalog.dirStats = {};
            if (!catalog.dirStats[dir]) catalog.dirStats[dir] = {};
        }
        return db[wId].dirStats[dir];
    }

    function storedFps(dir) {
        var state = currentState();
        var clip = currentClip();
        var stats = statsFor(dir);

        if (stats) {
            if (stats.animFps && stats.animFps[state]) {
                return clampFps(stats.animFps[state], clip.fps);
            }
            if (state === 'walk_armed' && stats.fps) {
                return clampFps(stats.fps, clip.fps);
            }
        }

        var key = state + '_' + dir;
        if (localFps[key]) return clampFps(localFps[key], clip.fps);
        return clip.fps;
    }

    function setFps(dir, value) {
        var state = currentState();
        var fps = clampFps(value, currentClip().fps);
        var stats = statsFor(dir);

        if (stats) {
            if (!stats.animFps) stats.animFps = {};
            stats.animFps[state] = fps;
            if (state === 'walk_armed') stats.fps = fps;

            var wId = weaponId();
            var catalog = window.MASTER_CATALOG && window.MASTER_CATALOG[wId];
            if (catalog && catalog.dirStats && catalog.dirStats[dir]) {
                if (!catalog.dirStats[dir].animFps) catalog.dirStats[dir].animFps = {};
                catalog.dirStats[dir].animFps[state] = fps;
                if (state === 'walk_armed') catalog.dirStats[dir].fps = fps;
            }
        } else {
            localFps[state + '_' + dir] = fps;
        }
        return fps;
    }

    function clampFps(value, fallback) {
        var n = Number(value);
        if (!isFinite(n) || n <= 0) n = fallback;
        return Math.max(1, Math.min(60, Math.round(n)));
    }

    function storedBobMode() {
        var state = currentState();
        var clip = currentClip();
        var stats = statsFor(currentDir());
        if (stats && stats.bobMode && stats.bobMode[state]) return stats.bobMode[state];
        return clip.bobMode || 'default';
    }

    function setBobMode(mode) {
        mode = (mode === 'frame' || mode === 'none') ? mode : 'default';
        var state = currentState();
        var dir = currentDir();
        var stats = statsFor(dir);

        if (stats) {
            if (!stats.bobMode) stats.bobMode = {};
            stats.bobMode[state] = mode;

            var wId = weaponId();
            var catalog = window.MASTER_CATALOG && window.MASTER_CATALOG[wId];
            if (catalog && catalog.dirStats && catalog.dirStats[dir]) {
                if (!catalog.dirStats[dir].bobMode) catalog.dirStats[dir].bobMode = {};
                catalog.dirStats[dir].bobMode[state] = mode;
            }
        }

        refreshBobControl();
        if (typeof window.updateSkelPreview === 'function') window.updateSkelPreview();
    }

    function refreshBobControl() {
        if (!bobSelect) return;
        var mode = storedBobMode();
        bobSelect.value = mode;

        var boby = document.getElementById('sl-boby');
        if (boby) {
            boby.disabled = mode !== 'frame';
            boby.title = mode === 'frame'
                ? 'Bob por frame'
                : 'Cambia el modo de Bob a “Por frame” para editarlo';
        }

        var note = document.getElementById('bob-mode-note');
        if (note) {
            note.innerText = 'Modo: ' + (mode === 'frame' ? 'por frame' : (mode === 'default' ? 'default (auto)' : 'sin bob'));
        }
    }

    function storedInterpMode() {
        var state = currentState();
        var clip = currentClip();
        var stats = statsFor(currentDir());
        if (stats && stats.interpMode && stats.interpMode[state]) {
            return stats.interpMode[state];
        }
        return clip.interpMode || 'step';
    }

    function setInterpMode(mode) {
        mode = mode === 'linear' ? 'linear' : 'step';
        var state = currentState();
        var dir = currentDir();
        var stats = statsFor(dir);

        if (stats) {
            if (!stats.interpMode) stats.interpMode = {};
            stats.interpMode[state] = mode;

            var wId = weaponId();
            var catalog = window.MASTER_CATALOG && window.MASTER_CATALOG[wId];
            if (catalog && catalog.dirStats && catalog.dirStats[dir]) {
                if (!catalog.dirStats[dir].interpMode) catalog.dirStats[dir].interpMode = {};
                catalog.dirStats[dir].interpMode[state] = mode;
            }
        }

        refreshInterpControl();
        updateOverride();
    }

    function refreshInterpControl() {
        if (!interpSelect) return;
        interpSelect.value = storedInterpMode();
    }

    function storedTransitionMs() {
        var state = currentState();
        var clip = currentClip();
        var stats = statsFor(currentDir());
        if (stats && stats.transitionMs && stats.transitionMs[state] !== undefined) {
            return Math.max(0, Math.min(1000, Number(stats.transitionMs[state]) || 0));
        }
        return Math.max(0, Math.min(1000, Number(clip.transitionMs) || 120));
    }

    function setTransitionMs(ms) {
        ms = Math.max(0, Math.min(1000, Math.round(Number(ms) || 0)));
        var state = currentState();
        var dir = currentDir();
        var stats = statsFor(dir);

        if (stats) {
            if (!stats.transitionMs) stats.transitionMs = {};
            stats.transitionMs[state] = ms;

            var wId = weaponId();
            var catalog = window.MASTER_CATALOG && window.MASTER_CATALOG[wId];
            if (catalog && catalog.dirStats && catalog.dirStats[dir]) {
                if (!catalog.dirStats[dir].transitionMs) catalog.dirStats[dir].transitionMs = {};
                catalog.dirStats[dir].transitionMs[state] = ms;
            }
        }
        refreshTransitionControl();
    }

    function refreshTransitionControl() {
        if (!transInput) return;
        transInput.value = storedTransitionMs();
    }

    function storedChannels() {
        var out = { h: true, w: true, bob: true, hit: true, acc: true };
        var state = currentState();
        var stats = statsFor(currentDir());
        var saved = stats && stats.interpChannels && stats.interpChannels[state];
        if (saved) {
            Object.keys(out).forEach(function (key) {
                if (Object.prototype.hasOwnProperty.call(saved, key)) out[key] = !!saved[key];
            });
        }
        return out;
    }

    function setChannel(key, on) {
        if (['h', 'w', 'bob', 'hit', 'acc'].indexOf(key) < 0) return;
        var state = currentState();
        var dir = currentDir();
        var stats = statsFor(dir);

        if (stats) {
            if (!stats.interpChannels) stats.interpChannels = {};
            if (!stats.interpChannels[state]) stats.interpChannels[state] = {};
            stats.interpChannels[state][key] = !!on;

            var wId = weaponId();
            var catalog = window.MASTER_CATALOG && window.MASTER_CATALOG[wId];
            if (catalog && catalog.dirStats && catalog.dirStats[dir]) {
                if (!catalog.dirStats[dir].interpChannels) catalog.dirStats[dir].interpChannels = {};
                if (!catalog.dirStats[dir].interpChannels[state]) catalog.dirStats[dir].interpChannels[state] = {};
                catalog.dirStats[dir].interpChannels[state][key] = !!on;
            }
        }
        refreshChannelButtons();
    }

    function refreshChannelButtons() {
        var channels = storedChannels();
        channelButtons.forEach(function (btn) {
            var key = btn.getAttribute('data-interp-channel');
            btn.classList.toggle('active', !!channels[key]);
        });
    }

    function currentStats() {
        var wId = weaponId();
        var db = weaponDb();
        if (!wId || !db || !db[wId] || !db[wId].dirStats) return null;
        return db[wId].dirStats[currentDir()] || null;
    }

    function frameHasKeys(frame) {
        var stats = currentStats();
        if (!stats || !stats.animFrames) return false;
        var stateFrames = stats.animFrames[currentState()];
        return !!(stateFrames && stateFrames[frame]);
    }

    function buildFrames() {
        if (!framesEl) return;
        framesEl.innerHTML = '';
        var total = currentFrameCount();
        for (var i = 0; i < total; i++) {
            (function (frame) {
                var btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'skel-tl-frame'
                    + (frame === currentFrame ? ' active' : '')
                    + (frameHasKeys(frame) ? ' has-keys' : '');
                btn.innerText = frame;
                btn.title = 'Frame ' + frame + (frameHasKeys(frame) ? ' · con keys' : '');
                btn.onclick = function () {
                    selectFrame(frame, true);
                };
                framesEl.appendChild(btn);
            })(i);
        }
    }

    function refreshFpsInputs() {
        var dir = currentDir();
        if (fpsInput) fpsInput.value = storedFps(dir);
        dirFpsInputs.forEach(function (input) {
            var d = Number(input.getAttribute('data-skel-dir-fps')) || 0;
            input.value = storedFps(d);
            var label = input.closest('label');
            if (label) label.classList.toggle('current', d === dir);
        });
    }

    function refreshTimingLabel() {
        if (!timingLabel) return;
        if (currentState() === 'reload') {
            var wId = weaponId();
            var db = weaponDb();
            var stats = wId && db && db[wId];
            var dirStats = stats && stats.dirStats && stats.dirStats[currentDir()];
            var reloadMs = Number((stats && stats.reloadTime) || (dirStats && dirStats.reloadTime)) || 0;
            timingLabel.innerText = reloadMs ? reloadMs + 'ms' : 'reloadTime';
            return;
        }
        if (currentState() === 'shoot') {
            var shootWeapon = weaponId() && weaponDb() && weaponDb()[weaponId()];
            var shootMs = Math.max(1, Math.min(180, Number(shootWeapon && shootWeapon.fireRate) || 300));
            timingLabel.innerText = shootMs + 'ms';
            return;
        }
        timingLabel.innerText = currentClip().fps + ' fps';
    }

    function updateOverride() {
        if (!editorOpen()) {
            window.skelPreviewOverride = { active: false };
            return;
        }
        var clip = currentClip();
        var state = currentState();
        var bodyState = clip.bodyState || state;
        var bodyFrame = clip.bodyFrame === 'follow'
            ? currentFrame
            : (Number(clip.bodyFrame) || 0);
        window.skelPreviewOverride = {
            active: true,
            state: state,
            dir: currentDir(),
            frame: currentFrame,
            animFrame: currentFrame,
            animFrameFloat: currentFrameFloat,
            bodyState: bodyState,
            bodyFrame: bodyFrame,
            frames: currentFrameCount()
        };
    }

    function refresh() {
        var total = currentFrameCount();
        if (currentFrame >= total) currentFrame = total - 1;
        if (currentFrame < 0) currentFrame = 0;

        if (clipLabel) clipLabel.innerText = currentState() + ' · ' + dirName(currentDir());
        if (frameLabel) frameLabel.innerText = 'F ' + currentFrame + ' / ' + total;
        if (frameInput) {
            frameInput.value = currentFrame;
            frameInput.max = String(total - 1);
        }

        currentFrameFloat = currentFrame;
        buildFrames();
        refreshFpsInputs();
        refreshBobControl();
        refreshInterpControl();
        refreshTransitionControl();
        refreshChannelButtons();
        refreshTimingLabel();
        updateOverride();
    }

    function selectFrame(frame, manual) {
        var total = currentFrameCount();
        currentFrame = Math.max(0, Math.min(total - 1, Math.round(Number(frame) || 0)));
        if (manual) currentFrameFloat = currentFrame;
        if (frameInput) frameInput.value = currentFrame;
        if (frameLabel) frameLabel.innerText = 'F ' + currentFrame + ' / ' + total;
        buildFrames();
        updateOverride();
        if (manual && typeof window.updateSkelPreview === 'function') {
            window.updateSkelPreview();
        }
    }

    function applyDir(dir) {
        dir = Math.max(0, Math.min(3, Number(dir) || 0));
        if (dirSelect) dirSelect.value = String(dir);
        if (typeof window.setSkelEditDir === 'function') {
            window.setSkelEditDir(dir);
        } else if (typeof window.updateSkelPreview === 'function') {
            window.updateSkelPreview();
        }
        refresh();
    }

    function setFollow(on) {
        follow = !!on;
        window.skelDirLocked = !follow;
        if (followBtn) {
            followBtn.classList.toggle('active', follow);
            followBtn.innerText = follow ? 'Sigue mirada' : 'Mirada fija';
        }
    }

    function play() {
        if (!editorOpen() || playing) return;
        playing = true;
        lastTime = 0;
        if (playBtn) {
            playBtn.innerText = 'II';
            playBtn.classList.add('active');
        }
        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(tick);
    }

    function pause() {
        playing = false;
        if (playBtn) {
            playBtn.innerText = '▶';
            playBtn.classList.remove('active');
        }
        if (rafId) cancelAnimationFrame(rafId);
        rafId = 0;
        if (editorOpen() && typeof window.updateSkelPreview === 'function') {
            window.updateSkelPreview();
        }
    }

    function tick(now) {
        if (!playing) return;
        if (!lastTime) lastTime = now;
        var dt = Math.min(100, now - lastTime);
        lastTime = now;

        var total = currentFrameCount();
        var fps = storedFps(currentDir());
        currentFrameFloat += (dt / 1000) * fps;

        if (currentFrameFloat >= total) {
            if (loop) {
                currentFrameFloat = currentFrameFloat % total;
            } else {
                currentFrameFloat = total - 1;
                selectFrame(total - 1, false);
                pause();
                return;
            }
        }

        var next = Math.floor(currentFrameFloat);
        if (next !== currentFrame) {
            selectFrame(next, false);
        } else {
            updateOverride();
        }

        rafId = requestAnimationFrame(tick);
    }

    function setLoop(on) {
        loop = !!on;
        if (loopBtn) {
            loopBtn.classList.toggle('active', loop);
            loopBtn.innerText = loop ? 'Loop' : 'Once';
        }
    }

    function saveFpsForAllDirections() {
        if (!window.isLoggedIn) return false;
        var state = currentState();
        var wId = weaponId();
        var db = weaponDb();
        var saved = false;

        for (var dir = 0; dir < 4; dir++) {
            var input = null;
            for (var i = 0; i < dirFpsInputs.length; i++) {
                if (Number(dirFpsInputs[i].getAttribute('data-skel-dir-fps')) === dir) {
                    input = dirFpsInputs[i];
                    break;
                }
            }
            var fps = input ? clampFps(input.value, currentClip().fps) : storedFps(dir);

            if (!wId || !db || !db[wId]) {
                localFps[state + '_' + dir] = fps;
                continue;
            }

            if (!db[wId].dirStats) db[wId].dirStats = {};
            if (!db[wId].dirStats[dir]) db[wId].dirStats[dir] = {};
            var stats = db[wId].dirStats[dir];
            if (!stats.animFps) stats.animFps = {};
            stats.animFps[state] = fps;
            if (state === 'walk_armed') stats.fps = fps;

            var catalog = window.MASTER_CATALOG && window.MASTER_CATALOG[wId];
            if (catalog) {
                if (!catalog.dirStats) catalog.dirStats = {};
                if (!catalog.dirStats[dir]) catalog.dirStats[dir] = {};
                if (!catalog.dirStats[dir].animFps) catalog.dirStats[dir].animFps = {};
                catalog.dirStats[dir].animFps[state] = fps;
                if (state === 'walk_armed') catalog.dirStats[dir].fps = fps;
            }

            if (window.ws && window.MessagePack) {
                window.ws.send(window.MessagePack.encode({
                    type: 'update_melee_stats',
                    weaponId: wId,
                    direction: dir,
                    stats: stats
                }));
                saved = true;
            }
        }

        return saved;
    }

    function clearCurrentFrame() {
        var stats = currentStats();
        if (!stats || !stats.animFrames) return false;
        var state = currentState();
        var frame = currentFrame;
        if (!stats.animFrames[state] || !stats.animFrames[state][frame]) return false;

        delete stats.animFrames[state][frame];
        if (!Object.keys(stats.animFrames[state]).length) delete stats.animFrames[state];
        if (!Object.keys(stats.animFrames).length) delete stats.animFrames;

        refresh();
        if (typeof window.updateSkelPreview === 'function') window.updateSkelPreview();
        return true;
    }

    function updateZoomLabel() {
        if (!zoomLabel || typeof window.getAargonZoom !== 'function') return;
        zoomLabel.innerText = Number(window.getAargonZoom()).toFixed(1) + '×';
    }

    // --- Events -------------------------------------------------
    if (stateSelect) {
        stateSelect.addEventListener('change', function () {
            currentFrame = 0;
            refresh();
            if (typeof window.updateSkelPreview === 'function') window.updateSkelPreview();
        });
    }

    if (dirSelect) {
        dirSelect.addEventListener('change', function () {
            setFollow(false);
            applyDir(dirSelect.value);
        });
    }

    if (frameInput) {
        frameInput.addEventListener('change', function () {
            selectFrame(frameInput.value, true);
        });
    }

    if (playBtn) {
        playBtn.onclick = function () {
            if (playing) pause();
            else play();
        };
    }

    if (loopBtn) {
        loopBtn.onclick = function () {
            setLoop(!loop);
        };
    }

    if (addFrameBtn) {
        addFrameBtn.onclick = function () {
            setFrameCount(currentFrameCount() + 1);
        };
    }

    if (delFrameBtn) {
        delFrameBtn.onclick = function () {
            setFrameCount(currentFrameCount() - 1);
        };
    }

    if (followBtn) {
        followBtn.onclick = function () {
            setFollow(!follow);
            if (follow) {
                var pl = playerRef();
                if (pl) applyDir(pl.frameY || 0);
            }
        };
    }

    if (bobSelect) {
        bobSelect.addEventListener('change', function () {
            setBobMode(bobSelect.value);
        });
    }

    if (interpSelect) {
        interpSelect.addEventListener('change', function () {
            setInterpMode(interpSelect.value);
        });
    }

    if (transInput) {
        transInput.addEventListener('change', function () {
            setTransitionMs(transInput.value);
        });
    }

    channelButtons.forEach(function (btn) {
        btn.onclick = function () {
            var key = btn.getAttribute('data-interp-channel');
            var channels = storedChannels();
            setChannel(key, !channels[key]);
        };
    });

    if (fpsInput) {
        fpsInput.addEventListener('change', function () {
            var v = setFps(currentDir(), fpsInput.value);
            fpsInput.value = v;
            refreshFpsInputs();
        });
    }

    if (saveBtn) {
        saveBtn.onclick = function () {
            var saved = saveFpsForAllDirections();
            saveBtn.innerText = saved ? 'Guardado' : (window.isLoggedIn ? 'Local' : 'Guest');
            refreshFpsInputs();
            setTimeout(function () {
                saveBtn.innerText = 'Guardar';
            }, 1200);
        };
    }

    if (clearBtn) {
        clearBtn.onclick = function () {
            var cleared = clearCurrentFrame();
            clearBtn.innerText = cleared ? 'Frame limpio' : 'Sin keys';
            setTimeout(function () {
                clearBtn.innerText = 'Limpiar frame';
            }, 1200);
        };
    }

    // Keep the "has keys" dot in sync while editing the per-frame sliders.
    [
        'sl-wx', 'sl-wy', 'sl-wrot', 'sl-wz',
        'sl-hx', 'sl-hy', 'sl-hrot', 'sl-hz',
        'sl-tx', 'sl-ty', 'sl-boby',
        'sl-ax', 'sl-ay', 'sl-arot', 'sl-az',
        'sl-hitx', 'sl-hity', 'sl-hitrot', 'sl-hitlen', 'sl-hitwid'
    ].forEach(function (id) {
        var input = document.getElementById(id);
        if (input) input.addEventListener('input', buildFrames);
    });

    dirFpsInputs.forEach(function (input) {
        input.addEventListener('change', function () {
            var dir = Number(input.getAttribute('data-skel-dir-fps')) || 0;
            input.value = setFps(dir, input.value);
            refreshFpsInputs();
        });
    });

    // --- Facing sync / editor lifecycle -------------------------
    setInterval(function () {
        var open = editorOpen();
        timeline.style.display = open ? 'flex' : 'none';

        if (open !== wasOpen) {
            wasOpen = open;
            if (open) {
                if (editorToolbar) prevToolbarDisplay = editorToolbar.style.display;
                var pl = playerRef();
                if (follow && pl) applyDir(pl.frameY || 0);
                else refresh();
            } else {
                pause();
                var fxOpen = document.getElementById('fx-studio')
                    && document.getElementById('fx-studio').style.display !== 'none';
                if (editorToolbar && !fxOpen) {
                    editorToolbar.style.display = prevToolbarDisplay || '';
                }
                window.skelPreviewOverride = { active: false };
            }
        }

        if (open && editorToolbar) {
            editorToolbar.style.display = 'none';
        }

        if (!open) return;

        updateZoomLabel();

        if (!window.skelPreviewOverride || !window.skelPreviewOverride.active) {
            updateOverride();
        }

        if (follow) {
            var player = playerRef();
            if (player) {
                var facing = Math.max(0, Math.min(3, Number(player.frameY) || 0));
                if (facing !== currentDir()) applyDir(facing);
            }
        }
    }, 120);

    timeline.style.display = 'none';
    setFollow(true);
    setLoop(true);
    refresh();
    updateZoomLabel();

    window.AargonAnimTimeline = {
        refresh: refresh,
        play: play,
        pause: pause,
        setFrame: selectFrame,
        setDir: applyDir,
        setFollow: setFollow,
        get state() { return currentState(); },
        get dir() { return currentDir(); },
        get frame() { return currentFrame; },
        get fps() { return storedFps(currentDir()); },
        get playing() { return playing; },
        get override() { return window.skelPreviewOverride; }
    };
})();
