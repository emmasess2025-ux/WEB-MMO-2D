// =========================================================
// AARGON PIXI MINIMAP
// The visible minimap canvas is a Pixi Application. The world background
// is baked into an offscreen canvas from worldMap (same coverage as the
// original minimap) and displayed as a Pixi texture. Players/markers are
// Pixi sprites. Falls back to Canvas2D in game_core.js if Pixi fails.
// =========================================================
(function () {
    'use strict';

    var flag = window.AargonRenderer;
    if (!flag || !flag.isPixi) return;

    var PIXI = null;
    var app = null;
    var ready = false;
    var failed = false;
    var loading = false;

    var bgSprite = null;
    var bgTexture = null;
    var bgCanvas = null;
    var bgCtx = null;
    var playerLayer = null;
    var markerGraphics = null;

    var playerRecords = new Map();
    var headTextureCache = new WeakMap();

    var lastW = 0;
    var lastH = 0;
    var bgTextureW = 0;
    var bgTextureH = 0;

    var bgDirty = true;
    var bgLastCameraX = -999999;
    var bgLastCameraY = -999999;
    var bgLastZoom = -1;
    var bgLastRevision = -1;

    function tileSize() {
        return window.TILE_SIZE || 16;
    }

    function parseColor(css, fallback) {
        if (typeof css === 'number') return css;
        var text = String(css || '').trim().toLowerCase();
        if (!text) return fallback;

        if (text.charAt(0) === '#') {
            var hex = text.slice(1);
            if (hex.length === 3) {
                hex = hex.charAt(0) + hex.charAt(0) + hex.charAt(1) + hex.charAt(1) + hex.charAt(2) + hex.charAt(2);
            }
            if (hex.length === 6) {
                var value = parseInt(hex, 16);
                if (isFinite(value)) return value;
            }
        }

        var match = text.match(/^rgba?\(([^)]+)\)$/);
        if (match) {
            var parts = match[1].split(',').map(function (part) { return Number(part.trim()); });
            if (parts.length >= 3) {
                return ((parts[0] & 255) << 16) | ((parts[1] & 255) << 8) | (parts[2] & 255);
            }
        }

        var named = {
            white: 0xffffff, black: 0x000000, red: 0xff0000, green: 0x00ff00,
            blue: 0x0000ff, yellow: 0xffff00, orange: 0xffa500, purple: 0x800080
        };
        return named[text] !== undefined ? named[text] : fallback;
    }

    function getHeadTexture(img, direction) {
        if (!img || !img.complete || !img.naturalWidth || !img.height) return null;

        var dir = Number(direction) || 0;
        var frameW = (typeof FRAME_WIDTH !== 'undefined') ? FRAME_WIDTH : 48;
        var frameH = img.height / 4;
        if (!(frameH > 0)) return null;

        var cache = headTextureCache.get(img);
        if (!cache) {
            cache = new Map();
            headTextureCache.set(img, cache);
        }

        var key = dir + ',' + frameW + ',' + frameH;
        var texture = cache.get(key);
        if (!texture) {
            var base = PIXI.Texture.from(img);
            base.source.scaleMode = 'nearest';
            texture = new PIXI.Texture({
                source: base.source,
                frame: new PIXI.Rectangle(0, dir * frameH, frameW, frameH)
            });
            cache.set(key, texture);
        }
        return texture;
    }

    function bakeBackground(cameraX, cameraY, scale, w, h) {
        if (!bgCanvas || !bgCtx) return;

        bgCanvas.width = w;
        bgCanvas.height = h;
        bgCtx.imageSmoothingEnabled = false;

        var radiusX = (w / 2) / scale;
        var radiusY = (h / 2) / scale;
        var startX = Math.floor((cameraX - radiusX) / tileSize());
        var endX = Math.ceil((cameraX + radiusX) / tileSize());
        var startY = Math.floor((cameraY - radiusY) / tileSize());
        var endY = Math.ceil((cameraY + radiusY) / tileSize());
        var tile = tileSize();

        // Layers 0-14 are visual. Layer 15 is logic and stays hidden.
        for (var layer = 0; layer <= 14; layer++) {
            for (var tx = startX; tx <= endX; tx++) {
                for (var ty = startY; ty <= endY; ty++) {
                    var tileData = worldMap.get(getMapKey(tx, ty, layer));
                    if (!tileData) continue;

                    var tsData = getTilesetData(tileData.tileId);
                    if (!tsData || !tsData.img) continue;

                    var drawX = (tx * tile - cameraX) * scale + (w / 2);
                    var drawY = (ty * tile - cameraY) * scale + (h / 2);
                    var tilesPerRow = Math.floor(tsData.img.width / tile);
                    if (tilesPerRow <= 0) continue;

                    var sx = (tsData.localId % tilesPerRow) * tile;
                    var sy = Math.floor(tsData.localId / tilesPerRow) * tile;
                    var rotation = tileData.rotation || 0;
                    var drawSize = Math.max(1, Number(minimapZoom) || 4);

                    if (rotation !== 0) {
                        bgCtx.save();
                        bgCtx.translate(drawX + (drawSize / 2), drawY + (drawSize / 2));
                        bgCtx.rotate(rotation * Math.PI / 180);
                        bgCtx.drawImage(
                            tsData.img,
                            sx, sy, tile, tile,
                            -drawSize / 2, -drawSize / 2, drawSize, drawSize
                        );
                        bgCtx.restore();
                    } else {
                        bgCtx.drawImage(
                            tsData.img,
                            sx, sy, tile, tile,
                            drawX, drawY, drawSize, drawSize
                        );
                    }
                }
            }
        }
    }

    function refreshBackgroundTexture() {
        if (!bgCanvas) return;

        if (!bgTexture || bgTextureW !== bgCanvas.width || bgTextureH !== bgCanvas.height) {
            if (bgTexture) bgTexture.destroy(false);
            bgTexture = PIXI.Texture.from(bgCanvas);
            if (bgTexture && bgTexture.source) bgTexture.source.scaleMode = 'nearest';
            bgTextureW = bgCanvas.width;
            bgTextureH = bgCanvas.height;
            bgSprite.texture = bgTexture;
            bgSprite.width = bgTextureW;
            bgSprite.height = bgTextureH;
        } else if (bgTexture && bgTexture.source) {
            bgTexture.source.update();
        }
    }

    function getPlayerRecord(key) {
        var rec = playerRecords.get(key);
        if (rec) return rec;

        var sprite = new PIXI.Sprite();
        sprite.anchor.set(0.5);
        playerLayer.addChild(sprite);
        rec = { sprite: sprite, texture: null };
        playerRecords.set(key, rec);
        return rec;
    }

    function drawPlayer(rec, p, isLocal, cameraX, cameraY, scale, canvasW, canvasH) {
        var mX = (p.worldX - cameraX) * scale + (canvasW / 2);
        var mY = (p.worldY - cameraY) * scale + (canvasH / 2);
        var headId = (p.equipped && p.equipped.head) ? p.equipped.head : 'head_default';
        var safeSprites = window.loadedItemSprites || {};
        var defaultHead = (typeof headImg !== 'undefined') ? headImg : null;
        var head = safeSprites[headId] || defaultHead;
        var texture = getHeadTexture(head, p.frameY);
        var drawSizeW = 32;
        var drawSizeH = 32;

        if (texture && head && head.height) {
            var headFrameH = head.height / 4;
            drawSizeH = drawSizeW * (headFrameH / ((typeof FRAME_WIDTH !== 'undefined') ? FRAME_WIDTH : 48));
            rec.sprite.texture = texture;
            rec.sprite.visible = true;
            rec.sprite.width = drawSizeW;
            rec.sprite.height = drawSizeH;
            rec.sprite.position.set(mX, mY + 2);
        } else {
            rec.sprite.visible = false;
        }

        var targetAccountId = isLocal ? player.accountId : p.accountId;
        var isFriend = !!(player.friends && player.friends.includes(targetAccountId));
        var color = isLocal ? '#f1c40f' : getColorForString(p.username);
        if (isLocal || isFriend) {
            var dSize = 4;
            var dY = mY - (drawSizeH / 2) + 3;
            markerGraphics
                .moveTo(mX, dY - dSize)
                .lineTo(mX + dSize, dY)
                .lineTo(mX, dY + dSize)
                .lineTo(mX - dSize, dY)
                .closePath()
                .fill({ color: parseColor(color, 0xf1c40f), alpha: 1 });
        }
    }

    function renderPlayers(cameraX, cameraY, scale, canvasW, canvasH) {
        markerGraphics.clear();
        var alive = new Set();

        for (var id in otherPlayers) {
            var p = otherPlayers[id];
            if (!p || p.worldX === undefined || !p.username || p.invisibleEnabled) continue;
            alive.add(String(id));
            var rec = getPlayerRecord(String(id));
            drawPlayer(rec, p, false, cameraX, cameraY, scale, canvasW, canvasH);
        }

        alive.add('self');
        var localRec = getPlayerRecord('self');
        drawPlayer(localRec, player, true, cameraX, cameraY, scale, canvasW, canvasH);

        playerRecords.forEach(function (rec, key) {
            if (!alive.has(key)) rec.sprite.visible = false;
        });
    }

    function render() {
        if (!ready || !app || failed) return;

        var cv = app.canvas;
        if (cv.width !== lastW || cv.height !== lastH) {
            resize(cv.width, cv.height);
        }

        var w = cv.width;
        var h = cv.height;
        if (!w || !h) return;

        var scale = Math.max(1, Number(minimapZoom) || 4) / tileSize();
        var cameraX = player.worldX + mapOffsetX;
        var cameraY = player.worldY + mapOffsetY;
        var revision = window.AargonWorldMapRevision || 0;

        var needsBake = bgDirty ||
            bgLastZoom !== minimapZoom ||
            revision !== bgLastRevision ||
            Math.abs(cameraX - bgLastCameraX) > tileSize() ||
            Math.abs(cameraY - bgLastCameraY) > tileSize();

        if (needsBake) {
            bakeBackground(cameraX, cameraY, scale, w, h);
            refreshBackgroundTexture();
            bgLastCameraX = cameraX;
            bgLastCameraY = cameraY;
            bgLastZoom = minimapZoom;
            bgLastRevision = revision;
            bgDirty = false;
        }

        var subPixelX = (bgLastCameraX - cameraX) * scale;
        var subPixelY = (bgLastCameraY - cameraY) * scale;
        bgSprite.position.set(subPixelX, subPixelY);

        renderPlayers(cameraX, cameraY, scale, w, h);
        app.renderer.render(app.stage);
    }

    function resize(w, h) {
        w = Math.max(1, Math.round(Number(w) || 1));
        h = Math.max(1, Math.round(Number(h) || 1));
        lastW = w;
        lastH = h;
        bgDirty = true;
        if (app && app.renderer) app.renderer.resize(w, h);
    }

    async function init() {
        if (ready || failed || loading) return;
        if (!window.PIXI) return;

        loading = true;
        try {
            PIXI = window.PIXI;
            var cv = document.getElementById('minimap-canvas');
            if (!cv) throw new Error('minimap-canvas not found');

            app = new PIXI.Application();
            await app.init({
                canvas: cv,
                width: cv.width || 500,
                height: cv.height || 300,
                backgroundAlpha: 0,
                antialias: false,
                autoDensity: false,
                resolution: 1,
                powerPreference: 'low-power',
                preference: 'webgl',
                autoStart: false,
                resizeTo: null
            });

            bgCanvas = document.createElement('canvas');
            bgCanvas.width = cv.width || 500;
            bgCanvas.height = cv.height || 300;
            bgCtx = bgCanvas.getContext('2d');

            bgSprite = new PIXI.Sprite();
            playerLayer = new PIXI.Container();
            markerGraphics = new PIXI.Graphics();

            app.stage.addChild(bgSprite, playerLayer, markerGraphics);

            lastW = cv.width;
            lastH = cv.height;
            bgDirty = true;
            ready = true;
            console.info('[AargonPixiMinimap] ready at ' + lastW + 'x' + lastH);
        } catch (e) {
            failed = true;
            console.warn('[AargonPixiMinimap] failed, Canvas2D fallback:', e && e.message ? e.message : e);
        } finally {
            loading = false;
        }
    }

    window.AargonPixiMinimap = {
        get ready() { return ready; },
        get failed() { return failed; },
        resize: resize,
        render: render,
        getStats: function () {
            return {
                ready: ready,
                failed: failed,
                players: playerRecords.size,
                width: lastW,
                height: lastH,
                baked: !bgDirty,
                cameraX: bgLastCameraX,
                cameraY: bgLastCameraY,
                zoom: bgLastZoom
            };
        }
    };

    window.addEventListener('aargon:pixi-ready', init);
    if (window.PIXI) init();
})();
