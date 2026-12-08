// =========================================================
// AARGON CUTOVER INPUT (opt-in with ?cutover=1)
// Moves gameplay input from the hidden gameCanvas to the Pixi canvas.
// Default mode is untouched.
// =========================================================
(function () {
    'use strict';

    var flag = window.AargonRenderer;
    if (!flag || !flag.cutover) return;

    var canvas = null;
    var active = false;
    var initialPinchDistance = null;
    var lastWaitKey = '';

    function minZoom() { return (typeof MIN_ZOOM !== 'undefined') ? MIN_ZOOM : 0.9; }
    function maxZoom() { return (typeof MAX_ZOOM !== 'undefined') ? MAX_ZOOM : 2.9; }
    function zoomStep() { return (typeof ZOOM_STEP !== 'undefined') ? ZOOM_STEP : 0.23; }

    function worldFromClient(clientX, clientY) {
        return {
            x: (clientX - (window.innerWidth / 2)) / zoomLevel + player.worldX,
            y: (clientY - (window.innerHeight / 2)) / zoomLevel + player.worldY
        };
    }

    function openProfileAt(clientX, clientY) {
        if (typeof editMode !== 'undefined' && editMode) return;
        var holdingItem = player && player.equippedWeapon && player.equippedWeapon !== 'none';
        if (!isTouchDevice && window.profileBlockEnabled && holdingItem) return;

        var pos = worldFromClient(clientX, clientY);
        var HIT_RADIUS = 20;

        if (Math.abs(pos.x - player.worldX) < HIT_RADIUS && Math.abs(pos.y - player.worldY) < HIT_RADIUS) {
            openProfile('self', player.username);
            return true;
        }
        for (var id in otherPlayers) {
            var p = otherPlayers[id];
            if (p && p.worldX !== undefined &&
                Math.abs(pos.x - p.worldX) < HIT_RADIUS &&
                Math.abs(pos.y - p.worldY) < HIT_RADIUS) {
                openProfile(id, p.username, p);
                return true;
            }
        }
        return false;
    }

    function handleTouchTap(touch) {
        if (typeof editMode !== 'undefined' && editMode) return;
        var pos = worldFromClient(touch.clientX, touch.clientY);
        var gx = Math.floor(pos.x / TILE_SIZE);
        var gy = Math.floor(pos.y / TILE_SIZE);
        var tile = worldMap.get(getMapKey(gx, gy, 15));

        if (tile && tile.requiresClick) {
            var dist = Math.hypot(player.worldX - pos.x, player.worldY - pos.y);
            if (dist < TILE_SIZE * 3) {
                if (typeof executeTileLogic === 'function') executeTileLogic(tile, gx + ',' + gy);
                if (tile.scriptId && typeof sendTileInteract === 'function') {
                    try { sendTileInteract(gx, gy, 15, 'click'); } catch (e) { }
                }
                return;
            }
        }
        openProfileAt(touch.clientX, touch.clientY);
    }

    function attach(target) {
        if (!target || canvas) return;
        canvas = target;

        canvas.addEventListener('touchstart', function (e) {
            e.preventDefault();

            if (e.touches.length === 2) {
                initialPinchDistance = Math.hypot(
                    e.touches[0].clientX - e.touches[1].clientX,
                    e.touches[0].clientY - e.touches[1].clientY
                );
                return;
            }

            if (e.touches.length === 1) {
                var tray = document.getElementById('app-tray');
                if (tray && tray.classList.contains('open')) tray.classList.remove('open');

                var chat = document.getElementById('chat-container');
                if (chat && chat.classList.contains('expanded') && e.touches[0].clientY > 80) {
                    if (typeof closeChat === 'function') closeChat();
                }
                handleTouchTap(e.touches[0]);
            }
        }, { passive: false });

        canvas.addEventListener('touchmove', function (e) {
            if (e.touches.length === 2 && initialPinchDistance) {
                e.preventDefault();
                var dist = Math.hypot(
                    e.touches[0].clientX - e.touches[1].clientX,
                    e.touches[0].clientY - e.touches[1].clientY
                );
                var diff = dist - initialPinchDistance;
                if (diff > 40 && zoomLevel < maxZoom()) {
                    zoomLevel += zoomStep();
                    initialPinchDistance = dist;
                } else if (diff < -40 && zoomLevel > minZoom()) {
                    zoomLevel -= zoomStep();
                    initialPinchDistance = dist;
                }
            }
        }, { passive: false });

        canvas.addEventListener('touchend', function (e) {
            if (e.touches.length < 2) initialPinchDistance = null;
        });

        canvas.addEventListener('click', function (e) {
            openProfileAt(e.clientX, e.clientY);
        });

        console.info('[AargonCutover] input attached to Pixi canvas');
    }

    function findCanvas() {
        var c = document.getElementById('pixi-world-canvas');
        if (c) { attach(c); return true; }
        return false;
    }

    function sync(editModeNow) {
        var pixi = window.AargonPixiWorld;
        var ready = !!(pixi && (pixi.canCutover !== undefined ? pixi.canCutover : (pixi.ready && !pixi.failed)));
        var shouldBeActive = !!flag.cutover && ready && !editModeNow;
        if (shouldBeActive === active) return;
        active = shouldBeActive;
        document.body.classList.toggle('cutover-active', active);
        if (active) {
            if (!canvas) findCanvas();
            lastWaitKey = '';
            console.info('[AargonCutover] active');
        } else {
            console.info('[AargonCutover] inactive (fallback/editor)');
        }
    }

    function reportWait(editModeNow) {
        if (active || !flag.cutover || editModeNow) return;
        var loading = document.getElementById('loading-screen');
        if (loading && loading.style.display !== 'none') return;
        var pixi = window.AargonPixiWorld;
        if (!pixi || pixi.failed || !pixi.getStats) return;
        var st = pixi.getStats();
        var missing = [];
        ['propsReady', 'entitiesReady', 'overheadReady', 'basesReady', 'companionsReady', 'fxReady', 'weatherReady', 'labelsReady', 'shopsReady'].forEach(function (k) {
            if (!st[k]) missing.push(k);
        });
        if (!missing.length) missing.push('canCutover');
        var key = missing.join(',');
        if (key !== lastWaitKey) {
            lastWaitKey = key;
            console.warn('[AargonCutover] waiting for:', key, st);
        }
    }

    window.AargonCutover = {
        sync: function (editModeNow) {
            sync(editModeNow);
            reportWait(editModeNow);
        },
        get active() { return active; }
    };

    window.addEventListener('aargon:pixi-ready', function (e) {
        if (e && e.detail) attach(e.detail);
    });
    findCanvas();
})();
