// =========================================================
// AARGON PIXI WORLD — Phase 2 (floor/tilemap bridge)
// Renders the already-baked floor chunks with PixiJS.
// Canvas2D keeps entities, overhead, effects and UI.
// If anything fails, renderFrame() returns false and Canvas2D
// keeps drawing the floor as fallback.
// =========================================================
// Proof of concept: ?tilemap=1 draws the floor directly from the tileset
// atlas (visible tile sprites) instead of baking 512x512 chunk canvases.
// Tilemap floor is the default renderer. Use ?tilemap=0 only as a fallback
// to the old chunk-canvas floor.
window.AargonTilemapFloor = (function () {
    try {
        var v = new URLSearchParams(window.location.search).get('tilemap');
        return v !== '0';
    } catch (e) {
        return true;
    }
})();
// Opt-in Y-sort blocks from the editor (tiles with ySort=true). Tiles without
// the flag keep the classic layer order (0-7 below, 8-14 above the player).
// ?ysort=0 disables the sorted container completely as a fallback.
window.AargonYSort = (function () {
    try {
        var v = new URLSearchParams(window.location.search).get('ysort');
        return v !== '0';
    } catch (e) {
        return true;
    }
})();
(function () {
    'use strict';

    var flag = window.AargonRenderer;
    if (!flag || !flag.isPixi) return;

    var PIXI = null;
    var app = null;
    var worldLayer = null;
    var chunkLayer = null;
    var tilemapYSortLayer = null;
    var groundItemLayer = null;
    var holeLayer = null;
    var holeGraphics = null;
    var ready = false;
    var propsReady = false;
    var failed = false;
    var loading = false;

    var chunkSprites = new Map();     // key -> { sprite, texture, version }
    var overheadSprites = new Map();  // key -> { sprite, texture, version }
    var groundItemSprites = new Map(); // item id -> sprite
    var trashTextures = new Map();     // "sx,sy" -> Texture
    var trashBaseTexture = null;
    var hadHoles = false;
    var entityLayer = null;
    var entityRecords = new Map();
    var frameTextureCache = new WeakMap();
    var entityMode = !!(flag && flag.isPixiEntities);
    var entitiesReady = false;
    var overheadLayer = null;
    var overheadReady = false;
    var baseLayer = null;
    var baseRecords = new Map();
    var baseImageCache = new Map();
    var basesReady = false;
    var companionLayer = null;
    var bridgeAboveLayer = null;
    var companionRecords = new Map();
    var companionsReady = false;
    var projectileLayer = null;
    var fxGraphics = null;
    var fxTopLayer = null;
    var fxRuntimeLayer = null;
    var lastFxTick = 0;
    var localMuzzleGraphics = null;
    var sparkGraphics = null;
    var dustGraphics = null;
    var fxReady = false;
    var hadFx = false;
    var weatherLayer = null;
    var nightSprite = null;
    var nightTexture = null;
    var rainGraphics = null;
    var weatherReady = false;
    var weatherWasActive = false;
    var nightKey = '';
    var labelLayer = null;
    var damageLayer = null;
    var labelRecords = new Map();
    var remoteLogoLayer = null;
    var damageSprites = [];
    var labelImageCache = new Map();
    var labelsReady = false;
    var shopLayer = null;
    var shopRecords = new Map();
    var shopsReady = false;
    var lastShopSig = '';
    var editorOverlayLayer = null;
    var editorZoneGraphics = null;
    var editorCollisionGraphics = null;
    var editorLogicGraphics = null;
    var editorSelectionGraphics = null;
    var editorGhostLayer = null;
    var editorHoverGraphics = null;
    var editorGridGraphics = null;
    var editorBaseHitboxGraphics = null;
    var editorZoneLabelLayer = null;
    var editorZoneSig = '';
    var editorTileSig = '';
    var editorSelectionSig = '';
    var editorHoverSig = '';
    var editorGridSig = '';
    var editorBaseSig = '';
    var editorTileTextureCache = new Map();
    var iconDataCache = new Map();
    var guideGlowGraphics = null;
    var soccerBallSprite = null;
    var soccerFallbackGraphics = null;
    var lastX = null;
    var lastY = null;
    var lastZoom = null;
    var lastW = 0;
    var lastH = 0;
    var lastRes = 0;
    var dirty = true;
    var lastFilterMode = 'nearest';

    // Tilemap PoC (window.AargonTilemapFloor): visible tile sprites read
    // directly from the tileset images. No 512x512 canvases, no per-chunk
    // texture uploads.
    var tilemapLayers = null;
    var tilemapUnderBridgeContainers = null;
    var tilemapBounds = null;
    var tilemapRemoveBounds = null;
    var tilemapVisibleBounds = null;
    var tilemapYSortMode = false;
    var tilemapRowPool = [];
    var tilemapRowPoolLimit = 2000;
    var bridgeSpriteFx = new Map(); // sprite -> { target, origParent, fallbackParent }
    var bridgeLastFxTime = 0;
    var bridgeFadeMs = 180;
    var tilemapMapRev = -1;
    var tilemapEditorSig = '';
    var tileTextureCache = new Map();
    var tilesetTextureCache = new Map();
    var lastTilemapSig = '';
    var lastTilemapBuild = 0;
    var tilemapNeedsRetry = false;
    var tilemapBuilds = 0;
    var tilemapFullBuilds = 0;
    var tilemapAddQueue = [];
    var tilemapQueued = new Set();

    function floorChunks() {
        return window.AargonFloorChunks || null;
    }

    function overheadChunksRef() {
        return window.AargonOverheadChunks || null;
    }

    function chunkVersion(key) {
        var versions = window.AargonChunkVersions;
        return versions ? (versions.get(key) || 0) : 0;
    }

    // Integer zoom stays crisp (nearest). Fractional zoom uses linear so the
    // tile grid does not shimmer while walking / pinching.
    function chunkFilterMode(zoom) {
        return (Math.abs(Number(zoom) - Math.round(Number(zoom))) < 0.01) ? 'nearest' : 'linear';
    }

    function applyChunkFilter(zoom) {
        var mode = chunkFilterMode(zoom);
        if (mode === lastFilterMode) return;
        lastFilterMode = mode;
        if (typeof chunkSprites !== 'undefined' && chunkSprites) {
            chunkSprites.forEach(function (rec) {
                if (rec && rec.texture && rec.texture.source) rec.texture.source.scaleMode = mode;
            });
        }
        if (typeof overheadSprites !== 'undefined' && overheadSprites) {
            overheadSprites.forEach(function (rec) {
                if (rec && rec.texture && rec.texture.source) rec.texture.source.scaleMode = mode;
            });
        }
    }

    // ---------------------------------------------------------
    // Tilemap PoC: visible tile sprites from the tileset atlas.
    // ---------------------------------------------------------
    function tilemapTexture(tileId) {
        if (tileId === undefined || tileId === null) return null;
        var cached = tileTextureCache.get(tileId);
        if (cached) return cached;
        var ts = null;
        try { ts = (typeof getTilesetData === 'function') ? getTilesetData(tileId) : null; } catch (e) { ts = null; }
        if (!ts || !ts.img || !ts.img.complete || !ts.img.naturalWidth) return null;
        var TS = tileSizeRef();
        var base = tilesetTextureCache.get(ts.img);
        if (!base) {
            base = PIXI.Texture.from(ts.img);
            base.source.scaleMode = lastFilterMode;
            tilesetTextureCache.set(ts.img, base);
        }
        var perRow = Math.floor(ts.img.width / TS);
        if (perRow < 1) return null;
        var sx = (ts.localId % perRow) * TS;
        var sy = Math.floor(ts.localId / perRow) * TS;
        var tex = null;
        try {
            tex = new PIXI.Texture({ source: base.source, frame: new PIXI.Rectangle(sx, sy, TS, TS) });
        } catch (e) {
            tex = null;
        }
        if (!tex) return null;
        tileTextureCache.set(tileId, tex);
        return tex;
    }

    function tilemapLegacyParent(l) {
        return l < 8 ? chunkLayer : overheadLayer;
    }

    function ensureTilemapLayers() {
        if (tilemapLayers) return;
        tilemapLayers = [];
        tilemapUnderBridgeContainers = [];
        for (var l = 0; l < 16; l++) {
            var container = new PIXI.Container();
            tilemapLegacyParent(l).addChild(container);
            tilemapLayers.push({ container: container, rows: null, used: new Map(), free: [] });
            if (l < 8) {
                // Remote players under a bridge painted on this floor layer are
                // drawn in this container: above the previous floor layers and
                // below this layer's bridge art.
                var under = new PIXI.Container();
                chunkLayer.addChildAt(under, chunkLayer.getChildIndex(container));
                tilemapUnderBridgeContainers.push(under);
            }
        }
    }

    function tilemapIsHidden(hidden, l) {
        if (!hidden) return false;
        if (typeof hidden.has === 'function') return hidden.has(l);
        if (Array.isArray(hidden)) return hidden.indexOf(l) !== -1;
        return false;
    }

    function tilemapApplyLayerState(editor, hidden, activeLayer) {
        if (!tilemapLayers) return;
        for (var l = 0; l < 16; l++) {
            var st = tilemapLayers[l];
            var vis = editor ? !tilemapIsHidden(hidden, l) : (l !== 15);
            var alpha = editor ? ((l === activeLayer) ? 1 : 0.3) : 1;
            if (st.container) {
                st.container.visible = vis;
                st.container.alpha = alpha;
            }
            if (st.rows) {
                st.rows.forEach(function (row) {
                    row.visible = vis;
                    row.alpha = alpha;
                });
            }
        }
    }

    function tilemapSpriteAttach(sprite, parent) {
        if (sprite.parent === parent) return;
        if (sprite.parent) sprite.parent.removeChild(sprite);
        parent.addChild(sprite);
    }

    function tilemapReleaseRow(row) {
        if (!row) return;
        row.removeChildren();
        if (row.parent) row.parent.removeChild(row);
        row.zIndex = 0;
        row._tileRowKey = undefined;
        if (tilemapRowPool.length < tilemapRowPoolLimit) tilemapRowPool.push(row);
        else row.destroy({ children: false });
    }

    // Opt-in Y-sort blocks: a tile marked with ySort=true belongs to the
    // square selection that was checked in the editor. Every tile in that
    // selection uses ySortBase (the selection's center row) as its Y axis,
    // so the whole selected square behaves as one single tile.
    function tilemapRowContainer(st, l, rowKey) {
        if (!st.rows) st.rows = new Map();
        var row = st.rows.get(rowKey);
        if (!row) {
            row = tilemapRowPool.pop();
            if (!row) row = new PIXI.Container();
            row.removeChildren();
            row.visible = true;
            row.alpha = 1;
            row.zIndex = (rowKey + 1) * 100 + l;
            row._tileRowKey = rowKey;
            st.rows.set(rowKey, row);
            tilemapYSortLayer.addChild(row);
        }
        return row;
    }

    function tilemapSpriteParent(st, l, gx, gy, td) {
        if (tilemapYSortMode && td && td.ySort) {
            var base = td.ySortBase;
            base = (base !== null && base !== undefined) ? Number(base) : NaN;
            if (!isFinite(base)) base = gy;
            return tilemapRowContainer(st, l, base);
        }
        return st.container;
    }

    function setTilemapYSortMode(on) {
        on = !!on;
        if (tilemapYSortMode === on) return;
        tilemapYSortMode = on;
        if (tilemapLayers) {
            for (var l = 0; l < 16; l++) {
                var st = tilemapLayers[l];
                if (on) {
                    // Legacy per-layer containers stay alive for unflagged tiles.
                    if (!st.rows) st.rows = new Map();
                } else if (st.rows) {
                    st.rows.forEach(function (row) { tilemapReleaseRow(row); });
                    st.rows.clear();
                    st.rows = null;
                }
            }
        }
        var ep = on ? tilemapYSortLayer : entityLayer;
        if (ep) {
            entityRecords.forEach(function (rec) {
                if (!rec || !rec.container) return;
                if (rec.container.parent !== ep) {
                    if (rec.container.parent) rec.container.parent.removeChild(rec.container);
                    ep.addChild(rec.container);
                }
                applyEntitySort(rec);
            });
        }
        var cp = on ? tilemapYSortLayer : companionLayer;
        if (cp) {
            companionRecords.forEach(function (rec) {
                if (!rec || !rec.sprite) return;
                if (rec.sprite.parent !== cp) {
                    if (rec.sprite.parent) rec.sprite.parent.removeChild(rec.sprite);
                    cp.addChild(rec.sprite);
                }
                applyCompanionSort(rec);
            });
        }
    }

    function tilemapPlace(l, gx, gy, td) {
        var st = tilemapLayers[l];
        if (!st) return;
        var key = gx + ',' + gy;
        var sprite = st.used.get(key);
        if (!sprite) {
            sprite = st.free.pop();
            if (!sprite) sprite = new PIXI.Sprite();
            st.used.set(key, sprite);
        }
        tilemapSpriteAttach(sprite, tilemapSpriteParent(st, l, gx, gy, td));
        var tex = tilemapTexture(td.tileId);
        if (!tex) {
            sprite.visible = false;
            tilemapNeedsRetry = true;
            return;
        }
        var TS = tileSizeRef();
        sprite.texture = tex;
        var rot = Number(td.rotation) || 0;
        if (rot) {
            sprite.anchor.set(0.5);
            sprite.rotation = rot * Math.PI / 180;
            sprite.position.set(gx * TS + TS / 2, gy * TS + TS / 2);
        } else {
            sprite.anchor.set(0);
            sprite.rotation = 0;
            sprite.position.set(gx * TS, gy * TS);
        }
        sprite.visible = tilemapIsVisible(gx, gy);
    }

    function tilemapIsVisible(gx, gy) {
        var b = tilemapVisibleBounds;
        if (!b) return true;
        return gx >= b.startCol && gx <= b.endCol && gy >= b.startRow && gy <= b.endRow;
    }

    function cullTilemap() {
        if (!tilemapLayers || !tilemapVisibleBounds) return;
        for (var l = 0; l < tilemapLayers.length; l++) {
            var st = tilemapLayers[l];
            st.used.forEach(function (sprite, key) {
                var p = key.split(',');
                var gx = Number(p[0]);
                var gy = Number(p[1]);
                var vis = tilemapIsVisible(gx, gy);
                if (sprite.visible !== vis) sprite.visible = vis;
            });
        }
    }

    function tilemapRemove(l, key) {
        var st = tilemapLayers[l];
        if (!st) return;
        var sprite = st.used.get(key);
        if (!sprite) return;
        sprite.visible = false;
        st.used.delete(key);
        st.free.push(sprite);
    }

    function tilemapClearAll() {
        if (!tilemapLayers) return;
        for (var l = 0; l < tilemapLayers.length; l++) {
            var st = tilemapLayers[l];
            if (st.rows && st.rows.size) {
                // Row containers hold both used and pooled sprites. Detach them
                // all, recycle the containers, then pool the used sprites.
                st.rows.forEach(function (row) { tilemapReleaseRow(row); });
                st.rows.clear();
            }
            st.used.forEach(function (sprite) { sprite.visible = false; st.free.push(sprite); });
            st.used.clear();
        }
        tilemapAddQueue.length = 0;
        tilemapQueued.clear();
        tilemapBounds = null;
        tilemapRemoveBounds = null;
    }

    function tilemapPruneRows() {
        if (!tilemapLayers || !tilemapYSortMode) return;
        for (var l = 2; l <= 14; l++) {
            var st = tilemapLayers[l];
            if (!st.rows || !st.rows.size) continue;
            var needed = new Set();
            st.used.forEach(function (sprite) {
                if (sprite && sprite.parent && sprite.parent._tileRowKey !== undefined) {
                    needed.add(sprite.parent._tileRowKey);
                }
            });
            if (needed.size === st.rows.size) continue;
            var drop = [];
            st.rows.forEach(function (row, key) {
                if (!needed.has(key)) drop.push(key);
            });
            for (var i = 0; i < drop.length; i++) {
                var key = drop[i];
                tilemapReleaseRow(st.rows.get(key));
                st.rows.delete(key);
            }
        }
    }

    function tilemapRemoveBand(x0, x1, y0, y1, maxLayer) {
        if (x1 < x0 || y1 < y0) return;
        for (var l = 0; l <= maxLayer; l++) {
            for (var y = y0; y <= y1; y++) {
                for (var x = x0; x <= x1; x++) tilemapRemove(l, x + ',' + y);
            }
        }
    }

    function queueTilemapCell(l, gx, gy, map) {
        var st = tilemapLayers[l];
        if (!st) return;
        var key = gx + ',' + gy;
        if (st.used.has(key)) return;
        var qk = l + ':' + key;
        if (tilemapQueued.has(qk)) return;
        var td = map.get(mapKeyRef(gx, gy, l));
        if (!td) return;
        tilemapQueued.add(qk);
        tilemapAddQueue.push({ l: l, gx: gx, gy: gy, td: td, qk: qk });
    }

    function processTilemapQueue() {
        if (!tilemapAddQueue.length) return;
        var budgetMs = (typeof isTouchDevice !== 'undefined' && isTouchDevice) ? 2 : 3;
        var t0 = performance.now();
        while (tilemapAddQueue.length && (performance.now() - t0) < budgetMs) {
            var job = tilemapAddQueue.shift();
            tilemapQueued.delete(job.qk);
            var keep = tilemapRemoveBounds;
            if (!keep) continue;
            if (job.gx < keep.startCol || job.gx > keep.endCol ||
                job.gy < keep.startRow || job.gy > keep.endRow) continue;
            if (job.td) tilemapPlace(job.l, job.gx, job.gy, job.td);
        }
    }

    function tilemapRefreshUsed(map) {
        if (!tilemapLayers) return;
        for (var l = 0; l < 16; l++) {
            var st = tilemapLayers[l];
            var keys = Array.from(st.used.keys());
            for (var i = 0; i < keys.length; i++) {
                var key = keys[i];
                var parts = key.split(',');
                var gx = Number(parts[0]);
                var gy = Number(parts[1]);
                var td = map.get(mapKeyRef(gx, gy, l));
                if (td) tilemapPlace(l, gx, gy, td);
                else tilemapRemove(l, key);
            }
        }
    }

    function applyTilemapFilter(zoom) {
        // Integer zoom -> nearest (crisp, no grid seams).
        // Fractional zoom -> linear (smooth while pinch-zooming).
        var mode = chunkFilterMode(zoom);
        if (mode === lastFilterMode) return;
        lastFilterMode = mode;
        tilesetTextureCache.forEach(function (base) {
            if (base && base.source) base.source.scaleMode = mode;
        });
    }

    function syncTilemap(state) {
        ensureTilemapLayers();
        if (window.AargonTilemapReset) {
            tilemapClearAll();
            tilemapMapRev = -1;
            tilemapEditorSig = '';
            window.AargonTilemapReset = false;
        }
        // Render the tiles we already have while the rest of the world streams in.
        // The old hard gate (wait for mapStreamDone) left the whole floor black
        // for the entire stream, which made a live loading backdrop impossible.
        var streamingWorld = !!(window.mapStreamExpected && !window.mapStreamDone);
        var map = worldMapRef();
        if (!map) return;
        processTilemapQueue();
        var w = Math.max(1, Number(state.screenW) || window.innerWidth);
        var h = Math.max(1, Number(state.screenH) || window.innerHeight);
        var zoom = Math.max(0.1, Number(state.zoom) || 1);
        var worldX = Number(state.worldX) || 0;
        var worldY = Number(state.worldY) || 0;
        var TS = tileSizeRef();
        // Build a 12-tile ring ahead/behind; keep a 16-tile ring cached.
        // Walking back and forth inside that ring reuses sprites instead of
        // queueing/removing the same rows again.
        var ADD_MARGIN = 4;
        var REMOVE_MARGIN = 8;
        var viewStartCol = (worldX - (w / zoom / 2)) / TS;
        var viewEndCol = (worldX + (w / zoom / 2)) / TS;
        var viewStartRow = (worldY - (h / zoom / 2)) / TS;
        var viewEndRow = (worldY + (h / zoom / 2)) / TS;
        var startCol = Math.floor(viewStartCol) - ADD_MARGIN;
        var endCol = Math.floor(viewEndCol) + ADD_MARGIN;
        var startRow = Math.floor(viewStartRow) - ADD_MARGIN;
        var endRow = Math.floor(viewEndRow) + ADD_MARGIN;
        tilemapVisibleBounds = {
            startCol: Math.floor(viewStartCol) - 1,
            endCol: Math.ceil(viewEndCol) + 1,
            startRow: Math.floor(viewStartRow) - 1,
            endRow: Math.ceil(viewEndRow) + 1
        };
        var removeStartCol = Math.floor(viewStartCol) - REMOVE_MARGIN;
        var removeEndCol = Math.floor(viewEndCol) + REMOVE_MARGIN;
        var removeStartRow = Math.floor(viewStartRow) - REMOVE_MARGIN;
        var removeEndRow = Math.floor(viewEndRow) + REMOVE_MARGIN;

        var ed = state.editor || null;
        var editor = !!(ed && window.AargonEditorPixiActive);
        var wantYSort = !editor && window.AargonYSort !== false;
        if (wantYSort !== tilemapYSortMode) {
            tilemapClearAll();
            setTilemapYSortMode(wantYSort);
            tilemapMapRev = -1;
            tilemapEditorSig = '';
            lastTilemapSig = '';
            tilemapNeedsRetry = false;
        }
        var hidden = editor ? ed.hiddenLayers : null;
        var activeLayer = editor ? Number(ed.activeLayer) : -1;
        var hiddenSig = '';
        if (hidden) {
            try {
                hiddenSig = (typeof hidden.has === 'function')
                    ? Array.from(hidden).sort(function (a, b) { return a - b; }).join(',')
                    : String(hidden);
            } catch (e) { hiddenSig = ''; }
        }
        var editorSig = editor ? (activeLayer + ':' + hiddenSig) : '';
        var mapRev = window.AargonWorldMapRevision || 0;
        var sig = startCol + ',' + endCol + ',' + startRow + ',' + endRow + '|' + zoom + '|' + mapRev + '|' + editorSig;
        var now = performance.now();
        if (sig === lastTilemapSig && !tilemapNeedsRetry) return;
        if (tilemapNeedsRetry && sig === lastTilemapSig && (now - lastTilemapBuild) < 200) return;
        tilemapNeedsRetry = false;

        tilemapApplyLayerState(editor, hidden, activeLayer);

        var maxLayer = editor ? 15 : 14;
        var addCell = function (l, gx, gy) {
            var td = map.get(mapKeyRef(gx, gy, l));
            if (td) tilemapPlace(l, gx, gy, td);
        };

        var jumped = false;
        if (tilemapBounds) {
            if (Math.abs(startCol - tilemapBounds.startCol) > 6 ||
                Math.abs(startRow - tilemapBounds.startRow) > 6) jumped = true;
        }
        // While the world streams in, mapRev changes on every incoming batch:
        // do not rebuild the whole visible floor each time (that would thrash
        // the main thread). Only real edits/jumps/planet resets force a full
        // rebuild; new streamed cells are filled in incrementally below.
        var forceFull = !tilemapBounds || jumped || editorSig !== tilemapEditorSig ||
            (!streamingWorld && mapRev !== tilemapMapRev);
        if (forceFull) {
            // Full build on first load, planet change, map edits, zoom/editor
            // changes, and teleports/large jumps. The teleport fade covers it.
            // Never during normal walking (bounds move by one tile).
            tilemapClearAll();
            tilemapFullBuilds++;
            for (var l = 0; l <= maxLayer; l++) {
                if (tilemapIsHidden(hidden, l)) continue;
                for (var gy = startRow; gy <= endRow; gy++) {
                    for (var gx = startCol; gx <= endCol; gx++) addCell(l, gx, gy);
                }
            }
            tilemapMapRev = mapRev;
            tilemapEditorSig = editorSig;
        } else {
            var old = tilemapBounds;
            // Remove only the bands that left the larger keep ring.
            var oldR = tilemapRemoveBounds;
            if (oldR) {
                if (removeStartCol > oldR.startCol) tilemapRemoveBand(oldR.startCol, removeStartCol - 1, oldR.startRow, oldR.endRow, maxLayer);
                if (removeEndCol < oldR.endCol) tilemapRemoveBand(removeEndCol + 1, oldR.endCol, oldR.startRow, oldR.endRow, maxLayer);
                var rx0 = Math.max(removeStartCol, oldR.startCol);
                var rx1 = Math.min(removeEndCol, oldR.endCol);
                if (removeStartRow > oldR.startRow) tilemapRemoveBand(rx0, rx1, oldR.startRow, removeStartRow - 1, maxLayer);
                if (removeEndRow < oldR.endRow) tilemapRemoveBand(rx0, rx1, removeEndRow + 1, oldR.endRow, maxLayer);
            }
            // Add only the new left/right columns.
            var leftEnd = Math.min(endCol, old.startCol - 1);
            if (startCol <= leftEnd) {
                for (var ll = 0; ll <= maxLayer; ll++) {
                    if (tilemapIsHidden(hidden, ll)) continue;
                    for (var ly = startRow; ly <= endRow; ly++) {
                        for (var lx = startCol; lx <= leftEnd; lx++) queueTilemapCell(ll, lx, ly, map);
                    }
                }
            }
            var rightStart = Math.max(startCol, old.endCol + 1);
            if (rightStart <= endCol) {
                for (var rl2 = 0; rl2 <= maxLayer; rl2++) {
                    if (tilemapIsHidden(hidden, rl2)) continue;
                    for (var ry = startRow; ry <= endRow; ry++) {
                        for (var rx = rightStart; rx <= endCol; rx++) queueTilemapCell(rl2, rx, ry, map);
                    }
                }
            }
            // Add only the new top/bottom rows in the shared horizontal span.
            var midStartX = Math.max(startCol, old.startCol);
            var midEndX = Math.min(endCol, old.endCol);
            if (midStartX <= midEndX) {
                var topEnd = Math.min(endRow, old.startRow - 1);
                if (startRow <= topEnd) {
                    for (var tl = 0; tl <= maxLayer; tl++) {
                        if (tilemapIsHidden(hidden, tl)) continue;
                        for (var ty = startRow; ty <= topEnd; ty++) {
                            for (var tx = midStartX; tx <= midEndX; tx++) queueTilemapCell(tl, tx, ty, map);
                        }
                    }
                }
                var bottomStart = Math.max(startRow, old.endRow + 1);
                if (bottomStart <= endRow) {
                    for (var bl = 0; bl <= maxLayer; bl++) {
                        if (tilemapIsHidden(hidden, bl)) continue;
                        for (var by = bottomStart; by <= endRow; by++) {
                            for (var bx = midStartX; bx <= midEndX; bx++) queueTilemapCell(bl, bx, by, map);
                        }
                    }
                }
            }
        }
        // While the world is still streaming in, queue visible cells that have
        // data now (processTilemapQueue places them within its per-frame budget).
        if (streamingWorld) {
            var fillStartCol = Math.floor(viewStartCol) - 1;
            var fillEndCol = Math.ceil(viewEndCol) + 1;
            var fillStartRow = Math.floor(viewStartRow) - 1;
            var fillEndRow = Math.ceil(viewEndRow) + 1;
            for (var fl = 0; fl <= maxLayer; fl++) {
                if (tilemapIsHidden(hidden, fl)) continue;
                var fLayer = tilemapLayers[fl];
                if (!fLayer) continue;
                for (var fy = fillStartRow; fy <= fillEndRow; fy++) {
                    for (var fx = fillStartCol; fx <= fillEndCol; fx++) {
                        if (fLayer.used.has(fx + ',' + fy)) continue;
                        queueTilemapCell(fl, fx, fy, map);
                    }
                }
            }
        }
        tilemapMapRev = mapRev;
        tilemapBounds = { startCol: startCol, endCol: endCol, startRow: startRow, endRow: endRow };
        tilemapRemoveBounds = { startCol: removeStartCol, endCol: removeEndCol, startRow: removeStartRow, endRow: removeEndRow };
        tilemapPruneRows();
        if (tilemapNeedsRetry) tilemapRefreshUsed(map);
        cullTilemap();
        lastTilemapSig = sig;
        lastTilemapBuild = now;
        tilemapBuilds++;
        dirty = true;
    }

    // Pixi only uploads a texture when its sprite becomes visible. A 512x512
    // upload on a phone is expensive, and it used to land exactly on the frame
    // the chunk entered the viewport (the square "pop"). Warm prefetched
    // chunk textures off-screen, a couple per frame, so arrival is free.
    var warmQueue = [];
    var warmedCount = 0;
    var warmBoostUntil = 0;
    function warmTexture(source) {
        try {
            if (!source || !app || !app.renderer || !app.renderer.texture) return;
            if (typeof app.renderer.texture.initSource === 'function') {
                app.renderer.texture.initSource(source);
                warmedCount++;
            }
        } catch (e) { }
    }
    function queueWarm(source) {
        if (source) warmQueue.push(source);
    }
    function processWarmQueue(limit) {
        var n = limit || 1;
        while (n-- > 0 && warmQueue.length) warmTexture(warmQueue.shift());
    }

    function chunkPixelSize() {
        return (window.CHUNK_SIZE || 32) * (window.TILE_SIZE || 16);
    }

    function groundItemsRef() {
        try { return groundItems; } catch (e) { return null; }
    }

    function digHolesRef() {
        try { return digHoles; } catch (e) { return null; }
    }

    function trashImage() {
        try { return trashSpritesheet; } catch (e) { return null; }
    }

    function getTrashBaseTexture() {
        var img = trashImage();
        if (!img || !img.complete || !img.naturalWidth) return null;
        if (!trashBaseTexture) {
            trashBaseTexture = PIXI.Texture.from(img);
            trashBaseTexture.source.scaleMode = 'nearest';
        }
        return trashBaseTexture;
    }

    function getTrashTexture(sx, sy) {
        var base = getTrashBaseTexture();
        if (!base) return null;
        var key = sx + ',' + sy;
        var texture = trashTextures.get(key);
        if (!texture) {
            texture = new PIXI.Texture({
                source: base.source,
                frame: new PIXI.Rectangle(sx, sy, 16, 16)
            });
            trashTextures.set(key, texture);
        }
        return texture;
    }

    function syncGroundItems() {
        var items = groundItemsRef() || {};
        var alive = new Set();

        for (var id in items) {
            var item = items[id];
            if (!item) continue;
            var texture = getTrashTexture(item.sx || 0, item.sy || 0);
            if (!texture) continue;
            alive.add(id);

            var sprite = groundItemSprites.get(id);
            if (!sprite) {
                sprite = new PIXI.Sprite(texture);
                sprite.anchor.set(0.5);
                sprite.width = 16;
                sprite.height = 16;
                sprite.position.set(Number(item.x) || 0, Number(item.y) || 0);
                groundItemLayer.addChild(sprite);
                groundItemSprites.set(id, sprite);
                dirty = true;
            } else if (sprite.x !== item.x || sprite.y !== item.y || sprite.texture !== texture) {
                sprite.position.set(Number(item.x) || 0, Number(item.y) || 0);
                sprite.texture = texture;
                sprite.width = 16;
                sprite.height = 16;
                dirty = true;
            }
        }

        groundItemSprites.forEach(function (sprite, id) {
            if (alive.has(id)) return;
            groundItemLayer.removeChild(sprite);
            sprite.destroy();
            groundItemSprites.delete(id);
            dirty = true;
        });
    }

    function syncHoles() {
        if (!holeGraphics) return;
        holeGraphics.clear();

        var holes = digHolesRef() || [];
        for (var i = 0; i < holes.length; i++) {
            var hole = holes[i];
            if (!hole) continue;
            var fade = Math.max(0, Math.min(1, (hole.life || 0) / 50));
            if (fade <= 0) continue;
            holeGraphics
                .ellipse(Number(hole.x) || 0, Number(hole.y) || 0, 12, 6)
                .fill({ color: 0x3e2723, alpha: 0.8 * fade })
                .stroke({ width: 1, color: 0x000000, alpha: 0.5 * fade });
        }

        if (holes.length > 0 || hadHoles) dirty = true;
        hadHoles = holes.length > 0;
    }

    function syncProps() {
        var items = groundItemsRef() || {};
        var hasItems = false;
        for (var id in items) { if (items[id]) { hasItems = true; break; } }

        var img = trashImage();
        var canDrawItems = !hasItems || (img && img.complete && img.naturalWidth > 0);

        if (!groundItemLayer || !holeLayer) return;

        if (!canDrawItems) {
            propsReady = false;
            groundItemLayer.visible = false;
            holeLayer.visible = false;
            return;
        }

        propsReady = true;
        groundItemLayer.visible = true;
        holeLayer.visible = true;
        syncGroundItems();
        syncHoles();
    }

    // =========================================================
    // Entities (Phase 3B, opt-in with ?entities=pixi)
    // =========================================================

    function localPlayerRef() {
        try { return player; } catch (e) { return window.player || null; }
    }

    function otherPlayersRef() {
        try { return otherPlayers; } catch (e) { return window.otherPlayers || {}; }
    }

    // True while the cinematic loading intro is touring the world. The intro
    // wants pure map views: no player, companion or nameplate sprites.
    function loadingIntroShowing() {
        try {
            return !!(window.AargonLoadingIntro &&
                typeof window.AargonLoadingIntro.isCameraActive === 'function' &&
                window.AargonLoadingIntro.isCameraActive());
        } catch (e) { return false; }
    }

    // A remote player under a bridge is hidden unless the local player is
    // under the same bridge zone as well.
    function isRemoteHiddenByBridge(p) {
        if (!p || !Array.isArray(p.underBridges) || !p.underBridges.length) return false;
        var list = window.__aargonBridgeUnder;
        if (!list || !list.length) return true;
        for (var i = 0; i < p.underBridges.length; i++) {
            var zid = String(p.underBridges[i]);
            for (var j = 0; j < list.length; j++) {
                if (list[j] && String(list[j].id) === zid) return false;
            }
        }
        return true;
    }

    function safeZonesRef() {
        try { return safeZones || []; } catch (e) { return window.safeZones || []; }
    }

    // Returns the under-bridge container just below the lowest bridge layer
    // (0-7) among the given bridge zone ids, or null if none is a low layer.
    function underBridgeParentForZoneIds(ids) {
        if (!tilemapLayers || !tilemapUnderBridgeContainers || !window.AargonTilemapFloor) return null;
        if (!ids || !ids.length) return null;
        var zones = safeZonesRef();
        if (!zones || !zones.length) return null;
        var minLayer = 99;
        for (var i = 0; i < ids.length; i++) {
            var zid = String(ids[i]);
            for (var j = 0; j < zones.length; j++) {
                var z = zones[j];
                if (!z || z.zoneType !== 'bridge' || String(z._id) !== zid) continue;
                var layers = (Array.isArray(z.bridgeLayers) && z.bridgeLayers.length) ? z.bridgeLayers : [8, 9, 10, 11, 12, 13, 14];
                for (var k = 0; k < layers.length; k++) {
                    var l = Number(layers[k]);
                    if (isFinite(l) && l >= 0 && l <= 7 && l < minLayer) minLayer = l;
                }
            }
        }
        if (minLayer > 7) return null;
        return tilemapUnderBridgeContainers[minLayer] || null;
    }

    function remoteUnderBridgeParent(p) {
        if (!p || !Array.isArray(p.underBridges) || !p.underBridges.length) return null;
        return underBridgeParentForZoneIds(p.underBridges);
    }

    // Local player under a bridge: use the active under list layers directly.
    function localUnderBridgeParent() {
        if (!tilemapLayers || !tilemapUnderBridgeContainers || !window.AargonTilemapFloor) return null;
        var list = window.__aargonBridgeUnder;
        if (!list || !list.length) return null;
        var minLayer = 99;
        for (var i = 0; i < list.length; i++) {
            var z = list[i];
            if (!z) continue;
            var layers = (Array.isArray(z.layers) && z.layers.length) ? z.layers : [8, 9, 10, 11, 12, 13, 14];
            for (var k = 0; k < layers.length; k++) {
                var l = Number(layers[k]);
                if (isFinite(l) && l >= 0 && l <= 7 && l < minLayer) minLayer = l;
            }
        }
        if (minLayer > 7) return null;
        return tilemapUnderBridgeContainers[minLayer] || null;
    }

    // Boba/companions follow the same bridge side triggers with their own
    // position, so they stay under the bridge art until they actually leave.
    function companionBridgeZoneUnder(rec, x, y) {
        var zones = safeZonesRef();
        if (!zones || !zones.length) { rec.underBridgeZones = []; return; }
        if (!rec.bridgeStates) rec.bridgeStates = {};
        var states = rec.bridgeStates;
        var under = [];
        var seen = {};
        for (var i = 0; i < zones.length; i++) {
            var z = zones[i];
            if (!z || z.zoneType !== 'bridge') continue;
            var id = z._id || ('idx_' + i);
            seen[id] = true;
            var st = states[id];
            if (!st) st = states[id] = { inside: false, under: false, lastX: x, lastY: y };
            var inside = x >= z.xMin && x <= z.xMax && y >= z.yMin && y <= z.yMax;
            var jump = !isFinite(st.lastX) || !isFinite(st.lastY) || Math.hypot(x - st.lastX, y - st.lastY) > 64;
            if (jump) {
                st.inside = inside;
                st.under = false;
            } else if (inside && !st.inside) {
                var px = st.lastX, py = st.lastY;
                var dx = px < z.xMin ? (z.xMin - px) : (px > z.xMax ? (px - z.xMax) : 0);
                var dy = py < z.yMin ? (z.yMin - py) : (py > z.yMax ? (py - z.yMax) : 0);
                var side = null;
                if (dx > 0 || dy > 0) {
                    if (dx > dy) side = px < z.xMin ? 'W' : 'E';
                    else side = py < z.yMin ? 'N' : 'S';
                }
                var s = z.bridgeSides || {};
                var role = 'none';
                if (side === 'N') role = s.N || 'under';
                else if (side === 'S') role = s.S || 'under';
                else if (side === 'E') role = s.E || 'over';
                else if (side === 'W') role = s.W || 'over';
                if (role === 'under') st.under = true;
                else if (role === 'over') st.under = false;
                st.inside = true;
            } else if (!inside && st.inside) {
                st.inside = false;
                st.under = false;
            }
            st.lastX = x;
            st.lastY = y;
            if (!inside) st.under = false;
            if (st.under) under.push(String(id));
        }
        for (var k in states) { if (!seen[k]) delete states[k]; }
        rec.underBridgeZones = under;
    }

    function companionUnderBridgeParent(rec) {
        if (!rec || !Array.isArray(rec.underBridgeZones) || !rec.underBridgeZones.length) return null;
        return underBridgeParentForZoneIds(rec.underBridgeZones);
    }

    function skeletonRef() {
        try { return SKELETON_DATA; } catch (e) { return window.SKELETON_DATA || { states: {}, anchors: {} }; }
    }

    function bodyImageRef() {
        try { return bodyImg; } catch (e) { return window.bodyImg || null; }
    }

    function headImageRef() {
        try { return headImg; } catch (e) { return window.headImg || null; }
    }

    function frameWidth() {
        try { return FRAME_WIDTH; } catch (e) { return 48; }
    }

    function frameHeight() {
        try { return FRAME_HEIGHT; } catch (e) { return 64; }
    }

    function getFrameTexture(img, sx, sy, sw, sh) {
        if (!img || !img.complete || !img.naturalWidth) return null;
        var key = sx + ',' + sy + ',' + sw + ',' + sh;
        var cache = frameTextureCache.get(img);
        if (!cache) {
            cache = new Map();
            frameTextureCache.set(img, cache);
        }
        var texture = cache.get(key);
        if (!texture) {
            var base = PIXI.Texture.from(img);
            base.source.scaleMode = 'nearest';
            texture = new PIXI.Texture({
                source: base.source,
                frame: new PIXI.Rectangle(sx, sy, sw, sh)
            });
            cache.set(key, texture);
        }
        return texture;
    }

    function renderIcon(spec) {
        if (!ready || !app || !PIXI || !spec || !spec.img) return null;
        var img = spec.img;
        if (!img.complete || !img.naturalWidth) return null;

        var sx = spec.sx || 0;
        var sy = spec.sy || 0;
        var sw = spec.sw || img.naturalWidth;
        var sh = spec.sh || img.naturalHeight;
        var targetW = Math.max(1, Math.round(spec.targetW || sw));
        var targetH = Math.max(1, Math.round(spec.targetH || sh));
        var drawW = spec.w || targetW;
        var drawH = spec.h || targetH;
        var x = spec.x || 0;
        var y = spec.y || 0;
        var alpha = (spec.alpha === undefined || spec.alpha === null) ? 1 : spec.alpha;
        var key = [
            img.src || '', sx, sy, sw, sh,
            x, y, drawW, drawH, targetW, targetH, alpha
        ].join('|');

        if (iconDataCache.has(key)) return iconDataCache.get(key);

        var texture = getFrameTexture(img, sx, sy, sw, sh);
        if (!texture) return null;

        var sprite = new PIXI.Sprite(texture);
        sprite.position.set(x, y);
        sprite.width = drawW;
        sprite.height = drawH;
        sprite.alpha = alpha;

        var container = new PIXI.Container();
        container.addChild(sprite);

        var renderTexture = PIXI.RenderTexture.create({
            width: targetW,
            height: targetH,
            resolution: 1
        });

        try {
            app.renderer.render({ container: container, target: renderTexture });
            var canvas = app.renderer.extract.canvas(renderTexture);
            var dataUrl = canvas.toDataURL('image/png');
            iconDataCache.set(key, dataUrl);
            return dataUrl;
        } catch (e) {
            console.warn('[AargonPixiWorld] icon render failed:', e && e.message ? e.message : e);
            return null;
        } finally {
            renderTexture.destroy(true);
            container.destroy({ children: true });
        }
    }

    function entityParentContainer() {
        return (tilemapYSortMode && tilemapYSortLayer) ? tilemapYSortLayer : entityLayer;
    }

    function companionParentContainer() {
        return (tilemapYSortMode && tilemapYSortLayer) ? tilemapYSortLayer : companionLayer;
    }

    // Y-sort key for a player/NPC: the tile row of their feet/hitbox center.
    // Row containers for tile row gy use zIndex (gy+1)*100 + layer, so an
    // entity at row r (z = r*100 + 50) is behind tiles on its own row and
    // below, and in front of every tile row above it.
    function applyEntitySort(rec) {
        if (!rec || !rec.container) return;
        if (!tilemapYSortMode) {
            rec.container.zIndex = rec.isLocal ? 1000 : 10;
            return;
        }
        var row = Math.floor((Number(rec.sortBaseY) || 0) / tileSizeRef());
        rec.container.zIndex = row * 100 + 50 + (rec.isLocal ? 0.5 : 0);
    }

    function applyCompanionSort(rec) {
        if (!rec || !rec.sprite) return;
        if (!tilemapYSortMode) {
            rec.sprite.zIndex = 0;
            return;
        }
        var row = Math.floor((Number(rec.sortBaseY) || 0) / tileSizeRef());
        rec.sprite.zIndex = row * 100 + 40;
    }

    function makeEntityRecord(key, isLocal) {
        var container = new PIXI.Container();
        container.sortableChildren = true;
        container.zIndex = isLocal ? 1000 : 10;

        var mount = new PIXI.Sprite();
        mount.anchor.set(0);
        mount.visible = false;
        mount.zIndex = 0;

        var body = new PIXI.Sprite();
        body.anchor.set(0);
        body.visible = false;
        body.zIndex = 20;

        var head = new PIXI.Sprite();
        head.anchor.set(0);
        head.visible = false;
        head.zIndex = 30;

        var hat = new PIXI.Sprite();
        hat.anchor.set(0);
        hat.visible = false;
        hat.zIndex = 31;

        var accessoryC = new PIXI.Container();
        accessoryC.zIndex = 10;
        accessoryC.visible = false;
        var accessory = new PIXI.Sprite();
        accessory.anchor.set(0.5);
        accessoryC.addChild(accessory);

        var weaponC = new PIXI.Container();
        weaponC.zIndex = 50;
        weaponC.visible = false;
        var weapon = new PIXI.Sprite();
        weapon.anchor.set(0.5);
        weaponC.addChild(weapon);

        var handC = new PIXI.Container();
        handC.zIndex = 51;
        handC.visible = false;
        var hand = new PIXI.Sprite();
        hand.anchor.set(0.5);
        handC.addChild(hand);

        var shield = new PIXI.Graphics();
        shield.zIndex = 60;
        shield.visible = false;

        var hit = new PIXI.Graphics();
        hit.zIndex = 61;
        hit.visible = false;

        container.addChild(mount, body, head, hat, accessoryC, weaponC, handC, shield, hit);
        (entityParentContainer() || entityLayer).addChild(container);

        return {
            key: key,
            isLocal: isLocal,
            container: container,
            mount: mount,
            body: body,
            head: head,
            hat: hat,
            accessoryC: accessoryC,
            accessory: accessory,
            weaponC: weaponC,
            weapon: weapon,
            handC: handC,
            hand: hand,
            shield: shield,
            hit: hit
        };
    }

    function updateEntityRecord(rec, p, isLocal) {
        if (!p || p.worldX === undefined || p.worldY === undefined) {
            rec.container.visible = false;
            return;
        }
        rec.container.visible = true;

        var fw = frameWidth();
        var fh = frameHeight();
        var dirIdx = Number(p.frameY) || 0;
        if (dirIdx > 3) dirIdx = 0;

        var currentlyMoving = p.isVisuallyMoving !== undefined ? p.isVisuallyMoving : !!p.isMoving;
        var isSwimming = !!p.isSwimming;
        var actualWeapon = p.equippedWeapon;
        var effectiveWeapon = actualWeapon;
        var isSitting = !!p.isSitting;
        var itemInfo = null;
        var equippedMount = null;

        if (effectiveWeapon && effectiveWeapon !== 'none' && !isSwimming) {
            itemInfo = window.getCatalogData ? window.getCatalogData(effectiveWeapon) : null;
            if (itemInfo && itemInfo.category === 'mount') {
                equippedMount = effectiveWeapon;
                effectiveWeapon = 'none';
            }
        }

        var pYOffset = -12;
        var mYOffset = 16;
        var pXOffset = 0;
        if (itemInfo && itemInfo.category === 'mount') {
            var config = itemInfo.dirStats && itemInfo.dirStats[dirIdx] ? itemInfo.dirStats[dirIdx] : null;
            if (config) {
                if (config.pY !== undefined) pYOffset = Number(config.pY);
                if (config.mY !== undefined) mYOffset = Number(config.mY);
                if (config.pX !== undefined) pXOffset = Number(config.pX);
            }
        }

        var baseX = Number(p.worldX) || 0;
        var baseY = Number(p.worldY) || 0;
        var drawX = baseX;
        var drawY = baseY;
        var mountAbove = dirIdx === 0;
        var mountImage = equippedMount && window.loadedItemSprites ? window.loadedItemSprites[equippedMount] : null;
        var hasMount = !!(mountImage && mountImage.complete && mountImage.naturalWidth > 0);

        if (hasMount) {
            var mountFrameX = 0;
            var currentlyMovingForMount = p.isVisuallyMoving !== undefined ? p.isVisuallyMoving : p.isMoving;
            if (currentlyMovingForMount) {
                var syncFrame = Math.floor(Date.now() / 150) % 4;
                var animMap = [1, 2, 1, 0];
                mountFrameX = animMap[syncFrame] || 0;
            }
            var mountTexture = getFrameTexture(mountImage, mountFrameX * 96, dirIdx * 96, 96, 96);
            rec.mount.texture = mountTexture;
            rec.mount.visible = !!mountTexture;
            rec.mount.position.set(baseX - 48, baseY - 48 + mYOffset);
            rec.mount.width = 96;
            rec.mount.height = 96;
            rec.mount.zIndex = mountAbove ? 40 : 0;
            isSitting = true;
            drawX += pXOffset;
            drawY += pYOffset;
        } else {
            rec.mount.visible = false;
        }

        var equippedBody = (p.equipped && p.equipped.body) ? p.equipped.body : 'body_default';
        var equippedHead = (p.equipped && p.equipped.head) ? p.equipped.head : 'head_default';
        var dynBodyImg = (window.loadedItemSprites && window.loadedItemSprites[equippedBody]) ? window.loadedItemSprites[equippedBody] : bodyImageRef();
        var dynHeadImg = (window.loadedItemSprites && window.loadedItemSprites[equippedHead]) ? window.loadedItemSprites[equippedHead] : headImageRef();

        var state = 'idle';
        var maxFrames = 4;
        var displayFrameX = Number(p.frameX) || 0;
        var reloadProgress = null;
        var shootProgress = null;

        if (isSitting) {
            state = 'sit';
            maxFrames = 1;
            displayFrameX = 0;
        } else if (p.isReloading && effectiveWeapon && effectiveWeapon !== 'none') {
            var reloadClip = window.getAnimClip ? window.getAnimClip('reload') : null;
            var reloadStats = (window.weaponsDB && window.weaponsDB[effectiveWeapon]) || {};
            var reloadMs = Math.max(1, Number(reloadStats.reloadTime) || Number(p.reloadDuration) || 1000);
            var reloadStart = Number(p.reloadStartTime) || 0;
            reloadProgress = reloadStart
                ? Math.max(0, Math.min(1, (Date.now() - reloadStart) / reloadMs))
                : 0;
            state = 'reload';
            maxFrames = window.getFrameCount
                ? window.getFrameCount(effectiveWeapon, 'reload', dirIdx)
                : (reloadClip ? reloadClip.frames : 8);
            displayFrameX = Math.min(maxFrames - 1, Math.floor(reloadProgress * maxFrames));
        } else if (effectiveWeapon && effectiveWeapon !== 'none'
            && window.WEAPONS && window.WEAPONS[effectiveWeapon]
            && window.WEAPONS[effectiveWeapon].type === 'ranged'
            && p.lastShotTime
            && (Date.now() - p.lastShotTime) < Math.min(180, Number(window.WEAPONS[effectiveWeapon].fireRate) || 300)) {
            var shootClip = window.getAnimClip ? window.getAnimClip('shoot') : null;
            var shootMs = Math.max(1, Math.min(180, Number(window.WEAPONS[effectiveWeapon].fireRate) || 300));
            shootProgress = Math.max(0, Math.min(1, (Date.now() - p.lastShotTime) / shootMs));
            state = 'shoot';
            maxFrames = window.getFrameCount
                ? window.getFrameCount(effectiveWeapon, 'shoot', dirIdx)
                : (shootClip ? shootClip.frames : 4);
            displayFrameX = Math.min(maxFrames - 1, Math.floor(shootProgress * maxFrames));
        } else if (effectiveWeapon && effectiveWeapon !== 'none') {
            var armedClip = window.getAnimClip
                ? window.getAnimClip(currentlyMoving ? 'walk_armed' : 'idle_armed')
                : null;
            if (currentlyMoving) {
                state = 'walk_armed';
                maxFrames = window.getFrameCount
                    ? window.getFrameCount(effectiveWeapon, 'walk_armed', dirIdx)
                    : (armedClip ? armedClip.frames : 6);
            } else {
                state = 'idle_armed';
                maxFrames = window.getFrameCount
                    ? window.getFrameCount(effectiveWeapon, 'idle_armed', dirIdx)
                    : (armedClip ? armedClip.frames : 8);
            }
        } else {
            state = currentlyMoving ? 'walk_unarmed' : 'idle';
            maxFrames = currentlyMoving ? 8 : 4;
        }

        // Skeleton editor preview override: drive state/dir/frame from the timeline.
        if (p === window.player && window.skelPreviewOverride && window.skelPreviewOverride.active) {
            var ov = window.skelPreviewOverride;
            state = ov.state;
            dirIdx = ov.dir;
            displayFrameX = ov.frame;
            maxFrames = Math.max(1, ov.frames || 1);
        }

        var safeFrameX = ((displayFrameX % maxFrames) + maxFrames) % maxFrames;
        var skeleton = skeletonRef();
        var clipConfig = window.getAnimClip
            ? window.getAnimClip(state)
            : { bodyState: state, bodyFrame: 'follow' };
        var bodyState = (ov && ov.bodyState) || clipConfig.bodyState || state;
        var bodyFrame = (ov && ov.bodyFrame !== undefined)
            ? ov.bodyFrame
            : (clipConfig.bodyFrame === 'follow' ? safeFrameX : (Number(clipConfig.bodyFrame) || 0));
        var baseRow = (skeleton.states && skeleton.states[bodyState]) || 0;
        var anchorKey = bodyState + '_' + dirIdx + '_' + bodyFrame;

        var frameFloat = safeFrameX;
        if (ov && ov.animFrameFloat !== undefined) {
            frameFloat = ov.animFrameFloat;
        } else if (state === 'reload') {
            frameFloat = Math.min(maxFrames - 0.0001, (reloadProgress || 0) * maxFrames);
        } else if (state === 'shoot') {
            frameFloat = Math.min(maxFrames - 0.0001, (shootProgress || 0) * maxFrames);
        } else if (window.getAnimFrameFloat) {
            frameFloat = window.getAnimFrameFloat(p, state, dirIdx, safeFrameX, maxFrames);
        }
        var rawAnchors = (skeleton.anchors && skeleton.anchors[anchorKey]) || {};
        var headAnc = rawAnchors.head || [0, 0];
        var handAnc = rawAnchors.handR || [12, 12];

        var WOBBLE_PATTERN = [0, 1, 0, -1, 0, 1, 0, -1];
        var wobbleY = 0;
        if (isSitting) {
            wobbleY = WOBBLE_PATTERN[Math.floor(Date.now() / 250) % 8] || 0;
        } else if (state === 'idle_armed' || (displayFrameX === 0 && !p.isMoving && !p.isVisuallyMoving && effectiveWeapon !== 'none')) {
            // idle_armed anima el arma por frame; el bob default usa el reloj
            // original de pared para evitar jitter atado a los frames.
            wobbleY = WOBBLE_PATTERN[Math.floor(Date.now() / 250) % 8] || 0;
        } else {
            wobbleY = WOBBLE_PATTERN[displayFrameX % 8] || 0;
        }

        // Bob de cabeza/mano: por frame, default automático, o desactivado.
        var bobMode = window.getBobMode
            ? window.getBobMode(effectiveWeapon, state, dirIdx)
            : 'default';
        if (bobMode === 'frame') {
            var bobFrame = (window.getInterpMode && window.getInterpMode(effectiveWeapon, state, dirIdx) === 'linear')
                ? frameFloat
                : safeFrameX;
            wobbleY = window.getFrameBobY
                ? window.getFrameBobY(effectiveWeapon, state, dirIdx, bobFrame)
                : 0;
        } else if (bobMode === 'none') {
            wobbleY = 0;
        }

        var swimDrop = isSwimming ? 14 : 0;
        var hideBody = isSwimming;
        var offsetX = drawX - (fw / 2);
        var offsetY = drawY - (fh / 2);

        var stats = {};
        var d = {};
        var aZ = 1, wZ = 1, hZ = 1;
        var weaponsDB = window.weaponsDB || {};
        if (effectiveWeapon && effectiveWeapon !== 'none' && weaponsDB[effectiveWeapon]) {
            stats = weaponsDB[effectiveWeapon];
            var baseStats = stats.dirStats ? (stats.dirStats[dirIdx] || stats.dirStats[0] || {}) : {};
            d = window.getWeaponFrameStatsInterpolated
                ? window.getWeaponFrameStatsInterpolated(effectiveWeapon, state, dirIdx, frameFloat, baseStats)
                : (window.getWeaponFrameStats
                    ? window.getWeaponFrameStats(effectiveWeapon, state, dirIdx, safeFrameX, baseStats)
                    : baseStats);
            aZ = d.aZ !== undefined ? d.aZ : 1;
            wZ = d.wZ !== undefined ? d.wZ : 1;
            hZ = d.hZ !== undefined ? d.hZ : 1;
        }

        // Transición entre estados (reload → idle/walk, walk → idle, etc.).
        var nowTransition = performance.now();
        var interpChannels = window.getInterpChannels
            ? window.getInterpChannels(effectiveWeapon, state, dirIdx)
            : null;

        if (p._animState !== state) {
            if (p._animState !== undefined && p._lastWeaponStats) {
                p._animTransitionFrom = p._lastWeaponStats;
                p._animTransitionFromWobble = Number(p._lastWobbleY) || 0;
                p._animTransitionStart = nowTransition;
                p._animTransitionMs = window.getTransitionMs
                    ? window.getTransitionMs(effectiveWeapon, state, dirIdx)
                    : 120;
            }
            p._animState = state;
        }

        if (p._animTransitionFrom && p._animTransitionMs > 0) {
            var transitionT = Math.max(0, Math.min(1, (nowTransition - p._animTransitionStart) / p._animTransitionMs));
            if (window.blendWeaponStats) {
                d = window.blendWeaponStats(p._animTransitionFrom, d, transitionT, interpChannels);
            }
            wobbleY = p._animTransitionFromWobble + (wobbleY - p._animTransitionFromWobble) * transitionT;
            if (transitionT >= 1) p._animTransitionFrom = null;
        }

        p._lastWeaponStats = Object.assign({}, d);
        p._lastWobbleY = wobbleY;

        var handX = drawX + handAnc[0];
        var handY = drawY + handAnc[1] + wobbleY;

        var baseAimAngle = 0;
        var dirM = 1;
        if (stats.type !== 'ranged') {
            if (dirIdx === 0) baseAimAngle = Math.PI / 2;
            else if (dirIdx === 1) { baseAimAngle = Math.PI; dirM = -1; }
            else if (dirIdx === 3) { baseAimAngle = -Math.PI / 2; dirM = -1; }
        }

        var currentAnimRot = d.wRot || 0;
        var stabOffsetX = 0;
        var stabOffsetY = 0;

        if (p.isSwinging && stats.type !== 'ranged') {
            var elapsed = Date.now() - (p.swingStartTime || 0);
            if (elapsed < (p.swingDuration || 200)) {
                var progress = elapsed / (p.swingDuration || 200);
                if (stats.id === 'trash_picker') {
                    var stabDistance = 14;
                    var stabProgress = Math.sin(progress * Math.PI);
                    if (dirIdx === 0) stabOffsetY = stabProgress * stabDistance;
                    else if (dirIdx === 1) stabOffsetX = -stabProgress * stabDistance;
                    else if (dirIdx === 2) stabOffsetX = stabProgress * stabDistance;
                    else if (dirIdx === 3) stabOffsetY = -stabProgress * stabDistance;
                } else {
                    currentAnimRot += (d.wSwg || 90) * progress;
                }
            } else {
                p.isSwinging = false;
            }
        } else if (stats.type === 'ranged') {
            var timeSinceShot = Date.now() - (p.lastShotTime || 0);
            var recoilDuration = Math.min(150, (stats.fireRate || 300) / 2);
            if (timeSinceShot < recoilDuration) {
                var recoilProgress = timeSinceShot / recoilDuration;
                var tiltAmount = Math.sin(recoilProgress * Math.PI) * (d.wSwg || 0);
                currentAnimRot -= tiltAmount * dirM;
            }
        }

        var totalWeaponRot = baseAimAngle + (currentAnimRot * dirM * Math.PI / 180);

        var wSprite = effectiveWeapon && window.loadedWeaponSprites ? window.loadedWeaponSprites[effectiveWeapon] : null;

        // Accessory
        var accVisible = !!(wSprite && wSprite.complete && wSprite.naturalWidth > 0 && !isSitting);
        rec.accessoryC.visible = accVisible;
        rec.accessoryC.position.set(offsetX + (d.aX || 0), offsetY + (d.aY || 0));
        rec.accessoryC.rotation = (d.aRot || 0) * Math.PI / 180;
        rec.accessoryC.zIndex = aZ ? 50 : 10;
        if (accVisible) {
            if (d.wTileX !== undefined && d.wTileX !== null) {
                rec.accessory.texture = getFrameTexture(wSprite, d.wTileX * 16, (d.wTileY || 0) * 16, 16, 16);
                rec.accessory.width = 16;
                rec.accessory.height = 16;
            } else {
                rec.accessory.texture = getFrameTexture(wSprite, 48, dirIdx * 64, 48, 64);
                rec.accessory.width = 48;
                rec.accessory.height = 64;
            }
            rec.accessory.position.set(0, 0);
        }

        // Body
        var bodyTexture = !hideBody ? getFrameTexture(dynBodyImg, bodyFrame * fw, (baseRow + dirIdx) * fh, fw, fh) : null;
        if (bodyTexture) rec.body.texture = bodyTexture;
        rec.body.visible = !!bodyTexture;
        rec.body.position.set(offsetX, offsetY);
        rec.body.width = fw;
        rec.body.height = fh;

        // Head
        var headFrameH = dynHeadImg && dynHeadImg.height ? dynHeadImg.height / 4 : 0;
        var headTexture = headFrameH ? getFrameTexture(dynHeadImg, 0, dirIdx * headFrameH, fw, headFrameH) : null;
        var finalHeadX = offsetX + headAnc[0];
        var finalHeadY = offsetY + headAnc[1] + wobbleY + swimDrop;
        if (headTexture) rec.head.texture = headTexture;
        rec.head.visible = !!headTexture;
        rec.head.position.set(finalHeadX, finalHeadY);
        rec.head.width = fw;
        rec.head.height = headFrameH;

        // Hat
        var equippedHat = (p.equipped && p.equipped.hat) ? p.equipped.hat : 'none';
        var dynHatImg = window.loadedItemSprites ? window.loadedItemSprites[equippedHat] : null;
        var hatFrameH = dynHatImg && dynHatImg.height ? dynHatImg.height / 4 : 0;
        var hatTexture = hatFrameH ? getFrameTexture(dynHatImg, 0, dirIdx * hatFrameH, fw, hatFrameH) : null;
        if (hatTexture) rec.hat.texture = hatTexture;
        rec.hat.visible = !!hatTexture;
        rec.hat.position.set(finalHeadX, finalHeadY);
        rec.hat.width = fw;
        rec.hat.height = hatFrameH;

        // Weapon
        var weaponVisible = !!(wSprite && wSprite.complete && wSprite.naturalWidth > 0 && !isSitting);
        rec.weaponC.visible = weaponVisible;
        rec.weaponC.position.set(handX + (d.wX || 0) + stabOffsetX, handY + (d.wY || 0) + stabOffsetY);
        rec.weaponC.rotation = totalWeaponRot;
        rec.weaponC.zIndex = wZ ? 50 : 10;
        if (weaponVisible) {
            rec.weapon.texture = getFrameTexture(wSprite, 0, dirIdx * 64, 48, 64);
            rec.weapon.width = 48;
            rec.weapon.height = 64;
            rec.weapon.position.set(-(stats.pivotX || 0), -(stats.pivotY || 0));
        }

        // Hand
        var handVisible = !!(weaponVisible && dynBodyImg && dynBodyImg.complete && dynBodyImg.naturalWidth > 0);
        rec.handC.visible = handVisible;
        rec.handC.position.set(rec.weaponC.position.x, rec.weaponC.position.y);
        rec.handC.rotation = totalWeaponRot;
        rec.handC.zIndex = hZ ? 51 : 11;
        if (handVisible) {
            rec.hand.texture = getFrameTexture(dynBodyImg, (d.tX || 13) * 16, (d.tY || 0) * 16, 16, 16);
            rec.hand.width = 16;
            rec.hand.height = 16;
            rec.hand.position.set(d.hX || 0, d.hY || 0);
            rec.hand.rotation = (d.hRot || 0) * Math.PI / 180;
        }

        // Shield
        var now = Date.now();
        var shieldVisible = !!(p.shieldUntil && now < p.shieldUntil);
        rec.shield.visible = shieldVisible;
        rec.shield.clear();
        if (shieldVisible) {
            var shieldRemaining = p.shieldUntil - now;
            var shieldTotal = 2000;
            var pulse = Math.abs(Math.sin(now / 150));
            var shieldAlpha = (shieldRemaining / shieldTotal) * 0.55 * pulse;
            var radius = (fw / 2 + 4);
            rec.shield.position.set(drawX, drawY);
            rec.shield.circle(0, 0, radius).stroke({ width: 2.5, color: 0x00cfff, alpha: Math.max(0.08, shieldAlpha) });
            rec.shield.circle(0, 0, radius).fill({ color: 0x00cfff, alpha: Math.max(0.02, shieldAlpha * 0.4) });
        }

        // Hit flash
        var timeSinceHit = now - (p.lastHitTime || 0);
        var isHit = timeSinceHit < 150;
        rec.hit.visible = !!(isHit && !p.isDead);
        rec.hit.clear();
        if (rec.hit.visible) {
            rec.hit.position.set(drawX, drawY);
            rec.hit.circle(0, 0, 12).fill({ color: 0xff0000, alpha: 0.5 });
        }
        rec.container.alpha = p.isDead ? 0.3 : (isHit ? 0.6 : 1);

        // Dust snapshots (fx_dust.js still consumes these)
        try {
            var snap = { parts: [] };
            if (dynBodyImg && dynBodyImg.complete && dynBodyImg.naturalWidth > 0) {
                snap.parts.push({
                    img: dynBodyImg,
                    sx: bodyFrame * fw,
                    sy: (baseRow + dirIdx) * fh,
                    sw: fw,
                    sh: fh,
                    ox: -(fw / 2),
                    oy: -(fh / 2)
                });
            }
            if (dynHeadImg && dynHeadImg.complete && dynHeadImg.naturalWidth > 0) {
                snap.parts.push({
                    img: dynHeadImg,
                    sx: 0,
                    sy: dirIdx * headFrameH,
                    sw: fw,
                    sh: headFrameH,
                    ox: headAnc[0],
                    oy: headAnc[1] + wobbleY
                });
            }
            if (dynHatImg && dynHatImg.complete && dynHatImg.naturalWidth > 0) {
                snap.parts.push({
                    img: dynHatImg,
                    sx: 0,
                    sy: dirIdx * hatFrameH,
                    sw: fw,
                    sh: hatFrameH,
                    ox: headAnc[0],
                    oy: headAnc[1] + wobbleY
                });
            }
            if (snap.parts.length) p.__dustSnap = snap;
        } catch (e) { }

        if (typeof rec.container.sortChildren === 'function') rec.container.sortChildren();
        rec.sortBaseY = baseY + 3;
        applyEntitySort(rec);
    }

    function getEntityRecord(key, isLocal) {
        var rec = entityRecords.get(key);
        if (!rec) {
            rec = makeEntityRecord(key, isLocal);
            entityRecords.set(key, rec);
        }
        return rec;
    }

    function getBaseImage(src) {
        if (!src) return null;
        var img = baseImageCache.get(src);
        if (!img) {
            img = new Image();
            img.crossOrigin = 'anonymous';
            img.src = src;
            baseImageCache.set(src, img);
        }
        return img;
    }

    function getBaseList() {
        try {
            if (typeof getAllTurfBases === 'function') return getAllTurfBases() || [];
        } catch (e) { }
        try { return centralBase ? [centralBase] : []; } catch (e) { return []; }
    }

    function makeBaseRecord(key) {
        var container = new PIXI.Container();
        var shadow = new PIXI.Graphics();
        var sprite = new PIXI.Sprite();
        sprite.anchor.set(0.5);
        var bar = new PIXI.Graphics();
        var label = new PIXI.Text({
            text: '',
            style: {
                fontFamily: 'sans-serif',
                fontSize: 8,
                fontWeight: 'bold',
                fill: '#ffffff',
                stroke: '#000000',
                strokeThickness: 3,
                align: 'center'
            }
        });
        label.anchor.set(0.5);
        label.resolution = 2;

        container.addChild(shadow, sprite, bar, label);
        baseLayer.addChild(container);
        return { key: key, container: container, shadow: shadow, sprite: sprite, bar: bar, label: label, lastLabel: '', lastHp: null };
    }

    function updateBaseRecord(rec, base) {
        var now = Date.now();
        var isHover = (base.isHover !== false && base.hasHover !== false);
        var hoverY = isHover ? Math.sin(now / 300) * 5 : 0;
        var wx = Number(base.worldX) || 0;
        var wy = Number(base.worldY) || 0;
        var offsetX = Number(base.spriteOffsetX) || 0;
        var offsetY = Number(base.spriteOffsetY) || 0;

        var timeSinceBaseHit = now - (base.lastHitTime || 0);
        var isUnderAttack = timeSinceBaseHit < 30000;
        var activeSrc = (isUnderAttack && base.srcHit) ? base.srcHit : base.srcIdle;

        rec.shadow.clear();
        rec.shadow.position.set(wx, wy + 8);
        rec.shadow.ellipse(0, 0, 14, 5).fill({ color: 0x000000, alpha: 0.5 });

        if (!activeSrc) {
            rec.sprite.visible = false;
            rec.bar.visible = false;
            rec.label.visible = false;
            rec.container.visible = true;
            return;
        }

        var img = getBaseImage(activeSrc);
        if ((!img || !img.complete || !img.naturalWidth) && activeSrc !== base.srcIdle && base.srcIdle) {
            activeSrc = base.srcIdle;
            img = getBaseImage(activeSrc);
        }
        if (!img || !img.complete || !img.naturalWidth) {
            rec.sprite.visible = false;
            rec.bar.visible = false;
            rec.label.visible = false;
            return;
        }

        var frameW = base.frameWidth || 0;
        var frameH = base.frameHeight || 0;
        var totalFrames = base.frameCount || 0;
        var nw = img.naturalWidth;
        var nh = img.naturalHeight;

        if (!frameW || !frameH) {
            if (totalFrames > 0) {
                frameW = Math.floor(nw / totalFrames);
                frameH = nh;
            } else if (nw === 768 && nh === 112) {
                frameW = 128;
                frameH = 112;
                totalFrames = 6;
            } else if (nw >= nh && nw % nh === 0) {
                frameW = nh;
                frameH = nh;
                totalFrames = Math.max(1, Math.floor(nw / frameW));
            } else {
                frameH = nh || 64;
                frameW = frameH;
                totalFrames = Math.max(1, Math.floor(nw / frameW));
            }
        } else if (!totalFrames) {
            totalFrames = Math.max(1, Math.floor(nw / frameW));
        }

        var baseSpeed = base.animSpeed || 150;
        var animSpeed = isUnderAttack ? Math.max(50, Math.floor(baseSpeed * 0.65)) : baseSpeed;
        var currentFrameX = 0;
        if (totalFrames > 1) {
            currentFrameX = Math.floor((now / animSpeed) % totalFrames) * frameW;
        }

        var renderScale = base.renderScale || 1.0;
        var finalW = frameW * renderScale;
        var finalH = frameH * renderScale;

        var texture = getFrameTexture(img, currentFrameX, 0, frameW, frameH);
        if (texture) rec.sprite.texture = texture;
        rec.sprite.visible = !!texture;
        rec.sprite.width = finalW;
        rec.sprite.height = finalH;
        rec.sprite.position.set(wx + offsetX, wy + hoverY - 10 + offsetY);

        var barW = Math.max(50, Math.min(100, (base.frameWidth || 64) * 0.75));
        var barH = 6;
        var barX = wx - (barW / 2);
        var barY = wy - (finalH / 2) - 14 + hoverY + offsetY;
        var baseHp = Number(base.hp) || 0;
        var baseMaxHp = Number(base.maxHp) || 100;
        var hpPercent = Math.max(0, Math.min(1, baseHp / baseMaxHp));
        var barColor = hpPercent < 0.3 ? 0xe74c3c : (isUnderAttack ? 0xe67e22 : 0x3498db);

        rec.bar.visible = true;
        rec.bar.clear();
        rec.bar.rect(barX, barY, barW, barH).fill({ color: 0x000000, alpha: 0.8 });
        rec.bar.rect(barX, barY, barW * hpPercent, barH).fill({ color: barColor, alpha: 1 });

        var status = (base.name || 'Base').toUpperCase();
        if (base.currentOwnerSquadId) {
            status = (base.name || 'Base') + ': ' + String(base.currentOwnerSquadId).toUpperCase();
        }
        status += ' - ' + Math.floor(baseHp) + '/' + baseMaxHp;

        if (status !== rec.lastLabel) {
            rec.lastLabel = status;
            rec.label.text = status;
        }
        rec.label.visible = true;
        rec.label.position.set(wx, barY - 4);
        rec.container.visible = true;
    }

    function syncBases() {
        if (!baseLayer) return;

        var bases = getBaseList();
        if (!bases.length) {
            basesReady = true;
            baseLayer.visible = true;
            baseRecords.forEach(function (rec) {
                if (rec.container.parent) rec.container.parent.removeChild(rec.container);
                rec.container.destroy({ children: true });
            });
            baseRecords.clear();
            return;
        }

        var allReady = true;
        for (var i = 0; i < bases.length; i++) {
            var base = bases[i];
            if (!base) continue;
            // Load both variants once so an attack does not switch layers.
            if (base.srcHit) getBaseImage(base.srcHit);
            if (!base.srcIdle) { allReady = false; break; }
            var idleImg = getBaseImage(base.srcIdle);
            if (!idleImg || !idleImg.complete || !idleImg.naturalWidth) { allReady = false; break; }
        }

        if (!allReady) {
            basesReady = false;
            baseLayer.visible = false;
            return;
        }

        basesReady = true;
        baseLayer.visible = true;
        var active = new Set();

        for (var b = 0; b < bases.length; b++) {
            var baseObj = bases[b];
            if (!baseObj) continue;
            var key = String(baseObj.turfId || baseObj.id || ('base_' + b));
            active.add(key);
            var rec = baseRecords.get(key);
            if (!rec) {
                rec = makeBaseRecord(key);
                baseRecords.set(key, rec);
            }
            updateBaseRecord(rec, baseObj);
        }

        baseRecords.forEach(function (rec, key) {
            if (active.has(key)) return;
            if (rec.container.parent) rec.container.parent.removeChild(rec.container);
            rec.container.destroy({ children: true });
            baseRecords.delete(key);
        });

        dirty = true;
    }

    function ownerCompanions(owner) {
        var list = Array.isArray(owner.companions) ? owner.companions.filter(Boolean) : [];
        if (list.length === 0 && owner.equipped && owner.equipped.companion && owner.equipped.companion !== 'none') {
            list = [owner.equipped.companion];
        }
        return list;
    }

    function companionImage(id) {
        if (!id || !window.loadedItemSprites) return null;
        return window.loadedItemSprites[id] || null;
    }

    function makeCompanionRecord(key) {
        var sprite = new PIXI.Sprite();
        sprite.anchor.set(0.5);
        sprite.width = 32;
        sprite.height = 32;
        (companionParentContainer() || companionLayer).addChild(sprite);
        return { key: key, sprite: sprite, bridgeStates: {}, underBridgeZones: [] };
    }

    function updateCompanionRecord(rec, owner, img, i, isLocal) {
        var now = Date.now();
        if (!owner._compStates) owner._compStates = [];
        var st = owner._compStates[i] || (owner._compStates[i] = {});

        var offs = [[0, -24], [24, 0], [-24, 0], [0, 24]];
        var ownerDir = Math.max(0, Math.min(3, owner.frameY || 0));
        var ow = Number(owner.worldX) || 0;
        var oh = Number(owner.worldY) || 0;
        var cinematic = isLocal && window.guide && window.guide.phase !== 'idle';
        var gw = isLocal && window.guide ? window.guide.walk : null;
        var walking = !!(gw && gw.active);
        var holding = isLocal && !!(window.guide && window.guide.hold);

        if (walking) {
            var speed = 2.2;
            var distToPlayer = Math.hypot(ow - gw.bx, oh - gw.by);
            var distToTarget = Math.hypot(gw.tx - gw.bx, gw.ty - gw.by);
            var nowMs = Date.now();
            var wx = gw.tx, wy = gw.ty;

            if (gw.path && gw.path.length) {
                if (gw.pathIdx === undefined) gw.pathIdx = 0;
                if (gw.pathIdx < gw.path.length) {
                    wx = gw.path[gw.pathIdx].x;
                    wy = gw.path[gw.pathIdx].y;
                    if (Math.hypot(wx - gw.bx, wy - gw.by) < 7) gw.pathIdx++;
                }
            }

            if (distToTarget < 10) {
                gw.active = false;
                if (gw.holdAtEnd) window.guide.hold = { x: gw.tx, y: gw.ty };
                if (typeof gw.onArrive === 'function') {
                    var onArrive = gw.onArrive;
                    gw.onArrive = null;
                    onArrive();
                } else {
                    var box = document.getElementById('guide-dialog');
                    if (box) box.style.display = 'block';
                    if (typeof window.playGuideLine === 'function') window.playGuideLine('arrival');
                }
            } else if (distToPlayer > 220) {
                if (!gw.waitStart) gw.waitStart = nowMs;
                if ((nowMs - gw.waitStart) > 5000 && !gw.hurryShown) {
                    gw.hurryShown = true;
                    if (typeof window.showGuideHurry === 'function') window.showGuideHurry();
                }
                gw.mdx = 0;
                gw.mdy = 0;
            } else {
                if (gw.waitStart && distToPlayer < 170) {
                    gw.waitStart = 0;
                    gw.hurryShown = false;
                }
                if (!gw.waitStart && typeof guideStep === 'function') {
                    var step = guideStep(gw.bx, gw.by, wx, wy, speed);
                    if (step) {
                        gw.bx = step.x;
                        gw.by = step.y;
                        gw.mdx = step.dx;
                        gw.mdy = step.dy;
                    } else {
                        gw.mdx = 0;
                        gw.mdy = 0;
                    }
                    if (Math.hypot(gw.bx - (gw.stuckX || gw.bx), gw.by - (gw.stuckY || gw.by)) > 2) {
                        gw.stuckX = gw.bx;
                        gw.stuckY = gw.by;
                        gw.stuckT = nowMs;
                    } else if (nowMs - (gw.stuckT || nowMs) > 2500) {
                        try {
                            if (typeof _guideFindPathAuto === 'function') {
                                gw.path = _guideFindPathAuto(gw.bx, gw.by, gw.tx, gw.ty);
                                gw.pathIdx = 0;
                            }
                        } catch (e) { }
                        gw.stuckT = nowMs;
                        gw.stuckX = gw.bx;
                        gw.stuckY = gw.by;
                    }
                }
            }
        }

        var spread = i * 18;
        var twx, twy;
        if (owner.isMoving) {
            var off = offs[ownerDir];
            var px = off[1] !== 0 ? (i % 2 === 0 ? 1 : -1) : 0;
            var py = off[0] !== 0 ? (i % 2 === 0 ? 1 : -1) : 0;
            twx = ow + off[0] + px * spread;
            twy = oh + off[1] + py * spread;
            st.idleSince = now;
            st.roamTarget = null;
        } else {
            if (!st.idleSince) st.idleSince = now;
            if (now - st.idleSince > 900) {
                if (!st.roamTarget || now > (st.roamUntil || 0)) {
                    var tx, ty, tries = 0;
                    do {
                        var ang = Math.random() * Math.PI * 2;
                        var rad = 20 + Math.random() * 18;
                        tx = ow + Math.cos(ang) * rad;
                        ty = oh + Math.sin(ang) * rad;
                        tries++;
                    } while (typeof guideCollides === 'function' && guideCollides(tx, ty) && tries < 10);
                    st.roamTarget = { x: tx, y: ty };
                    st.roamUntil = now + 1200 + Math.random() * 1800;
                }
                twx = st.roamTarget.x;
                twy = st.roamTarget.y;
            } else {
                twx = (st.wx !== undefined) ? st.wx : ow;
                twy = (st.wy !== undefined) ? st.wy : (oh - 20 - i * 14);
            }
        }

        var forceFace = null;
        if (holding && i === 0) {
            twx = window.guide.hold.x;
            twy = window.guide.hold.y;
        } else if (cinematic && i === 0) {
            twx = ow + 22;
            twy = oh;
            forceFace = 1;
        } else if (walking && i === 0) {
            twx = gw.bx;
            twy = gw.by;
            var mdx = (gw.mdx !== undefined) ? gw.mdx : (gw.tx - gw.bx);
            var mdy = (gw.mdy !== undefined) ? gw.mdy : (gw.ty - gw.by);
            if (Math.abs(mdx) > 0.2 || Math.abs(mdy) > 0.2) {
                forceFace = (Math.abs(mdx) >= Math.abs(mdy)) ? (mdx >= 0 ? 2 : 1) : (mdy >= 0 ? 0 : 3);
            }
        }

        if (st.wx === undefined) { st.wx = twx; st.wy = twy; }
        var idleRoam = (!owner.isMoving && !cinematic && !walking && !holding);
        if (idleRoam) {
            var ddx = twx - st.wx, ddy = twy - st.wy;
            var dd = Math.hypot(ddx, ddy);
            if (dd > 0.4) {
                var sl = Math.min(1.2, dd);
                var nx = st.wx + (ddx / dd) * sl;
                var ny = st.wy + (ddy / dd) * sl;
                if (typeof guideCollides !== 'function' || !guideCollides(nx, ny)) {
                    st.wx = nx;
                    st.wy = ny;
                } else {
                    st.roamTarget = null;
                    st.roamUntil = 0;
                }
            }
        } else {
            var lerp = holding ? 0.3 : (cinematic ? 0.25 : (walking ? 1 : (owner.isMoving ? 0.16 : 0.06)));
            st.wx += (twx - st.wx) * lerp;
            st.wy += (twy - st.wy) * lerp;
        }

        var minDist = 16;
        var ox = ow - st.wx, oy = oh - st.wy;
        var od = Math.hypot(ox, oy);
        if (od < minDist && od > 0.001) {
            st.wx = ow - (ox / od) * minDist;
            st.wy = oh - (oy / od) * minDist;
        }

        var cdir = ownerDir;
        if (!owner.isMoving) {
            var dxv = twx - st.wx, dyv = twy - st.wy;
            if (Math.abs(dxv) > 0.5 || Math.abs(dyv) > 0.5) {
                if (Math.abs(dxv) >= Math.abs(dyv)) cdir = dxv >= 0 ? 2 : 1;
                else cdir = dyv >= 0 ? 0 : 3;
            }
        }
        if (forceFace !== null) cdir = forceFace;

        var FRAME = 32;
        var cols = Math.max(1, Math.floor(img.naturalWidth / FRAME));
        var rows = Math.max(1, Math.floor(img.naturalHeight / FRAME));
        var row = Math.min(cdir, rows - 1);
        var frame = Math.floor((now + i * 180) / 120) % cols;
        var texture = getFrameTexture(img, frame * FRAME, row * FRAME, FRAME, FRAME);

        rec.sprite.texture = texture;
        rec.sprite.visible = !!texture;
        rec.sprite.width = 32;
        rec.sprite.height = 32;
        rec.sprite.position.set(st.wx, st.wy);
        rec.sortBaseY = st.wy + 3;
        companionBridgeZoneUnder(rec, st.wx, st.wy);
        applyCompanionSort(rec);
    }

    function projectilesRef() {
        try { return projectiles; } catch (e) { return window.projectiles || []; }
    }

    function worldMapRef() {
        try { return worldMap; } catch (e) { return window.worldMap || null; }
    }

    function mapKeyRef(x, y, l) {
        try { return getMapKey(x, y, l); } catch (e) { return x + ',' + y + ',' + l; }
    }

    function tileSizeRef() {
        try { return TILE_SIZE; } catch (e) { return window.TILE_SIZE || 16; }
    }

    function syncShops(state) {
        if (!shopLayer) return;
        var map = worldMapRef();
        if (!map) { shopsReady = false; shopLayer.visible = false; return; }

        var w = Math.max(1, Number(state.screenW) || window.innerWidth);
        var h = Math.max(1, Number(state.screenH) || window.innerHeight);
        var zoom = Math.max(0.1, Number(state.zoom) || 1);
        var worldX = Number(state.worldX) || 0;
        var worldY = Number(state.worldY) || 0;
        var TS = tileSizeRef();
        var startCol = Math.floor((worldX - (w / zoom / 2)) / TS) - 1;
        var endCol = Math.floor((worldX + (w / zoom / 2)) / TS) + 1;
        var startRow = Math.floor((worldY - (h / zoom / 2)) / TS) - 1;
        var endRow = Math.floor((worldY + (h / zoom / 2)) / TS) + 1;

        // Shops are static world sprites. Re-scanning the viewport every frame
        // is wasted work; rebuild only when the visible tile range, zoom, map,
        // or editor layer visibility changes.
        var shopSig = startCol + ',' + endCol + ',' + startRow + ',' + endRow + '|' + zoom + '|' +
            (window.AargonWorldMapRevision || 0) + '|' + (window.__editorPixiSig || '');
        if (shopsReady && shopSig === lastShopSig) return;
        lastShopSig = shopSig;

        var active = new Set();
        var allReady = true;

        for (var gy = startRow; gy <= endRow; gy++) {
            for (var gx = startCol; gx <= endCol; gx++) {
                var key = mapKeyRef(gx, gy, 15);
                var tile = map.get(key);
                if (!tile || tile.triggerType !== 'shop' || !tile.itemId) continue;

                var img = window.loadedItemSprites ? window.loadedItemSprites[tile.itemId] : null;
                if (!img || !img.complete || !img.naturalWidth) { allReady = false; continue; }

                active.add(key);
                var rec = shopRecords.get(key);
                if (!rec) {
                    var sprite = new PIXI.Sprite();
                    sprite.anchor.set(0.5);
                    var price = new PIXI.Text({
                        text: '',
                        style: {
                            fontFamily: 'sans-serif',
                            fontSize: 6,
                            fontWeight: '900',
                            fill: '#f1c40f',
                            stroke: '#000000',
                            strokeThickness: 2,
                            align: 'center'
                        }
                    });
                    price.anchor.set(0.5, 1);
                    price.resolution = 2;
                    shopLayer.addChild(sprite, price);
                    rec = { key: key, sprite: sprite, price: price, lastPrice: null };
                    shopRecords.set(key, rec);
                    dirty = true;
                }

                var isMount = (img.naturalWidth === 384 && img.naturalHeight === 384);
                var sW = isMount ? 96 : 48;
                var sH = isMount ? 96 : 64;
                var renderScale = 0.9;
                var frameY = tile.itemRow || 0;
                var texture = getFrameTexture(img, 0, frameY * sH, sW, sH);
                rec.sprite.texture = texture;
                rec.sprite.width = sW * renderScale;
                rec.sprite.height = sH * renderScale;
                rec.sprite.position.set(
                    gx * TS + (TS / 2) + (tile.shelfX || 0),
                    gy * TS + TS - ((sH * renderScale) / 2) - 4 + (tile.shelfY || 0)
                );

                var stats = (window.weaponsDB && window.weaponsDB[tile.itemId])
                    || (window.MASTER_CATALOG && window.MASTER_CATALOG[tile.itemId])
                    || {};
                if (stats.price !== undefined) {
                    var priceText = '$' + stats.price;
                    if (rec.lastPrice !== priceText) {
                        rec.lastPrice = priceText;
                        rec.price.text = priceText;
                    }
                    rec.price.visible = true;
                    rec.price.position.set(gx * TS + (TS / 2), gy * TS + TS + 5);
                } else {
                    rec.price.visible = false;
                }
            }
        }

        shopRecords.forEach(function (rec, key) {
            if (active.has(key)) return;
            if (rec.sprite.parent) rec.sprite.parent.removeChild(rec.sprite);
            rec.sprite.destroy();
            if (rec.price.parent) rec.price.parent.removeChild(rec.price);
            rec.price.destroy();
            shopRecords.delete(key);
            dirty = true;
        });

        var editorPixi = !!(window.AargonEditorPixiActive && typeof editMode !== 'undefined' && editMode);
        var layer15Hidden = editorPixi &&
            typeof hiddenLayers !== 'undefined' &&
            hiddenLayers.has &&
            hiddenLayers.has(15);

        if (layer15Hidden) {
            shopsReady = true;
            shopLayer.visible = false;
            return;
        }

        var editorActiveLayer = (editorPixi && typeof activeLayer !== 'undefined') ? activeLayer : 15;
        shopLayer.alpha = (editorPixi && editorActiveLayer !== 15) ? 0.3 : 1;
        shopsReady = allReady;
        shopLayer.visible = allReady;
    }

    function pixiColor(value, fallback) {
        try { return new PIXI.Color(value || fallback).toNumber(); } catch (e) { return fallback; }
    }

    function hitSparksRef() {
        try { return hitSparks; } catch (e) { return window.hitSparks || []; }
    }

    function dustPoolRef() {
        return window.dustPool || [];
    }

    function syncFx() {
        if (!fxGraphics || !localMuzzleGraphics) return;
        fxGraphics.clear();
        localMuzzleGraphics.clear();
        if (guideGlowGraphics) guideGlowGraphics.clear();

        var any = false;

        if (guideGlowGraphics && window.guide && window.guide.itemGlow) {
            var gt = window.guide.itemGlow;
            var TS = tileSizeRef();
            var gx = (Number(gt.tx) || 0) * TS + (TS / 2);
            var gy = (Number(gt.ty) || 0) * TS + (TS / 2);
            var pulse = 0.5 + 0.5 * Math.sin(Date.now() / 300);
            var rad = 11 + pulse * 6;
            guideGlowGraphics.circle(gx, gy, rad).stroke({
                width: 2,
                color: 0xf1c40f,
                alpha: 0.55 + pulse * 0.45
            });
            any = true;
        }
        var list = projectilesRef() || [];
        var shootFxCache = {};
        var localForShoot = localPlayerRef();
        var fallbackWeapon = (localForShoot && localForShoot.equippedWeapon) ? localForShoot.equippedWeapon : 'ar_pistol';

        for (var i = 0; i < list.length; i++) {
            var p = list[i];
            if (!p || !p.active) continue;

            // Projectile visuals follow the weapon's FX Studio shoot clip:
            // if the shoot clip resolves no effect events, the tracer is hidden too.
            var pWeapon = p.weapon || fallbackWeapon;
            if (shootFxCache[pWeapon] === undefined) {
                shootFxCache[pWeapon] = true;
                try {
                    if (window.AargonFxRuntime && window.AargonFxRuntime.getData) {
                        var fxData = window.AargonFxRuntime.getData();
                        if (fxData && fxData.profiles && fxData.profiles[pWeapon]) {
                            shootFxCache[pWeapon] = window.AargonFxRuntime.resolveAction(pWeapon, 'shoot', { fallbackWeaponId: 'ar_pistol' }).length > 0;
                        }
                    }
                } catch (e) { shootFxCache[pWeapon] = true; }
            }
            if (!shootFxCache[pWeapon]) continue;

            any = true;
            var color = pixiColor(p.color, 0xf1c40f);
            var vMag = Math.hypot(p.vx || 0, p.vy || 0);
            var x = Number(p.x) || 0;
            var y = Number(p.y) || 0;

            if (vMag > 0.1) {
                var dirX = p.vx / vMag;
                var dirY = p.vy / vMag;
                var trailLen = Math.min(10, vMag * 1.5);
                fxGraphics.circle(x, y, 4.2).fill({ color: color, alpha: 0.16 });
                fxGraphics
                    .moveTo(x, y)
                    .lineTo(x - dirX * trailLen, y - dirY * trailLen)
                    .stroke({ width: 2.2, color: color, alpha: 1, cap: 'round' });
                fxGraphics.circle(x, y, 1.8).fill({ color: 0xffffff, alpha: 1 });
            } else {
                fxGraphics.circle(x, y, 5).fill({ color: color, alpha: 0.18 });
                fxGraphics.circle(x, y, 3).fill({ color: color, alpha: 1 });
            }
        }

        // No hardcoded muzzle flash: muzzle FX is owned by the FX Studio
        // shoot clip (AargonFxRuntime.playInWorld) so removing its markers
        // actually stops the effect in-game.

        // Hit sparks
        sparkGraphics.clear();
        var sparks = hitSparksRef() || [];
        for (var s = 0; s < sparks.length; s++) {
            var spark = sparks[s];
            if (!spark || !spark.active) continue;
            spark.life--;
            if (spark.life <= 0) {
                spark.active = false;
                continue;
            }
            any = true;
            var sAlpha = Math.max(0, spark.life / spark.maxLife);
            var sRadius = (1 - (spark.life / spark.maxLife)) * 12;
            var sx = Number(spark.x) || 0;
            var sy = Number(spark.y) || 0;
            sparkGraphics.circle(sx, sy, sRadius).stroke({ width: 2, color: 0xffffff, alpha: sAlpha });
            sparkGraphics.circle(sx, sy, sRadius * 0.5).fill({ color: pixiColor(spark.color, 0xffffff), alpha: sAlpha });
        }

        // Dust (1px pixel particles)
        dustGraphics.clear();
        var dust = dustPoolRef() || [];
        for (var d = 0; d < dust.length; d++) {
            var dp = dust[d];
            if (!dp || !dp.active) continue;
            dp.life--;
            if (dp.life <= 0) {
                dp.active = false;
                continue;
            }
            if (!dp.rest) {
                dp.vy += dp.gravity;
                dp.x += dp.vx;
                dp.y += dp.vy;
                dp.vx *= 0.985;
                if (dp.y >= dp.groundY) {
                    dp.y = dp.groundY;
                    dp.rest = true;
                }
            }
            any = true;
            var fadeStart = dp.maxLife * 0.4;
            var dAlpha = dp.life < fadeStart ? Math.max(0, dp.life / fadeStart) : 1;
            dustGraphics.rect(Number(dp.x) || 0, Number(dp.y) || 0, 1, 1).fill({ color: pixiColor(dp.color, 0xffffff), alpha: dAlpha });
        }

        if (any) {
            dirty = true;
            hadFx = true;
        } else if (hadFx) {
            dirty = true;
            hadFx = false;
        }
    }

    function makeNightTexture(w, h, zoom) {
        var canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w));
        canvas.height = Math.max(1, Math.round(h));
        var ctx = canvas.getContext('2d');
        var cx = canvas.width / 2;
        var cy = canvas.height / 2 - (20 * zoom);

        var grad = ctx.createRadialGradient(cx, cy, 40 * zoom, cx, cy, 300 * zoom);
        grad.addColorStop(0, 'rgba(10, 15, 40, 0.05)');
        grad.addColorStop(0.5, 'rgba(10, 15, 40, 0.6)');
        grad.addColorStop(1, 'rgba(5, 5, 20, 0.9)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        if (nightTexture) nightTexture.destroy(true);
        nightTexture = PIXI.Texture.from(canvas);
        nightTexture.source.scaleMode = 'linear';

        if (!nightSprite) {
            nightSprite = new PIXI.Sprite(nightTexture);
            weatherLayer.addChildAt(nightSprite, 0);
        } else {
            nightSprite.texture = nightTexture;
        }
        nightSprite.position.set(0, 0);
        nightSprite.width = canvas.width;
        nightSprite.height = canvas.height;
    }

    function syncSoccer() {
        if (!soccerBallSprite || !soccerFallbackGraphics) return;
        var soccer = window.soccerMinigame;
        if (!soccer || !soccer.ball || !soccer.ball.active) {
            soccerBallSprite.visible = false;
            soccerFallbackGraphics.clear();
            soccerFallbackGraphics.visible = false;
            return;
        }
        if (Date.now() - soccer.ball.lastUpdateTime > 1000) {
            soccer.ball.active = false;
            var sb = document.getElementById('soccer-scoreboard');
            if (sb) sb.style.display = 'none';
            soccerBallSprite.visible = false;
            soccerFallbackGraphics.clear();
            soccerFallbackGraphics.visible = false;
            return;
        }

        var x = Number(soccer.ball.x) || 0;
        var y = Number(soccer.ball.y) || 0;
        var img = soccer.ballImage;
        if (img && img.complete && img.naturalWidth) {
            var texture = getFrameTexture(img, 0, 0, img.naturalWidth, img.naturalHeight);
            if (texture) soccerBallSprite.texture = texture;
            soccerBallSprite.visible = !!texture;
            soccerBallSprite.width = 16;
            soccerBallSprite.height = 16;
            soccerBallSprite.position.set(x, y);
            soccerFallbackGraphics.clear();
            soccerFallbackGraphics.visible = false;
        } else {
            soccerBallSprite.visible = false;
            soccerFallbackGraphics.visible = true;
            soccerFallbackGraphics.clear();
            soccerFallbackGraphics.circle(x, y, 8).fill({ color: 0xffffff, alpha: 1 }).stroke({ width: 2, color: 0x000000, alpha: 1 });
            soccerFallbackGraphics.circle(x, y, 3.2).fill({ color: 0x000000, alpha: 1 });
        }
        dirty = true;
    }

    function setEditorMode(active) {
        if (failed) return;
        var cv = document.getElementById('pixi-world-canvas');
        if (!cv) return;
        cv.style.display = active ? 'none' : '';
        if (remoteLogoLayer) remoteLogoLayer.style.display = active ? 'none' : '';
    }

    function syncWeather(state) {
        if (!weatherLayer || !rainGraphics) return;

        var w = Math.max(1, Number(state.screenW) || window.innerWidth);
        var h = Math.max(1, Number(state.screenH) || window.innerHeight);
        var zoom = Math.max(0.1, Number(state.zoom) || 1);

        var mode = (window.gameSettings && window.gameSettings.timeMode) || 'auto';
        var hour = new Date().getHours();
        var isNight = mode === 'night' || (mode === 'auto' && (hour >= 18 || hour < 6));

        if (isNight) {
            var key = Math.round(w) + 'x' + Math.round(h) + '@' + zoom.toFixed(2);
            if (key !== nightKey || !nightSprite) {
                nightKey = key;
                makeNightTexture(w, h, zoom);
            }
            nightSprite.visible = true;
            dirty = true;
        } else if (nightSprite) {
            nightSprite.visible = false;
        }

        rainGraphics.clear();

        var rainEnabled = !!(window.gameSettings && window.gameSettings.rainEnabled) && !state.underRoof;
        var rain = window.rainParticles || [];
        var anyRain = false;

        if (rainEnabled) {
            var spawned = 0;
            for (var i = 0; i < rain.length && spawned < 3; i++) {
                if (!rain[i].active) {
                    var r = rain[i];
                    r.active = true;
                    r.x = (Math.random() * w * 1.5) - (w * 0.25);
                    r.y = Math.random() * -100 - 10;
                    r.targetY = (Math.random() * h * 0.8) + (h * 0.2);
                    r.len = Math.random() * 20 + 15;
                    r.vx = -2.5;
                    r.vy = Math.random() * 10 + 20;
                    r.isSplashing = false;
                    r.splashLife = 6;
                    spawned++;
                }
            }

            var player = localPlayerRef();
            var pvx = player ? (player.vx || 0) : 0;
            var pvy = player ? (player.vy || 0) : 0;

            for (var j = 0; j < rain.length; j++) {
                var drop = rain[j];
                if (!drop.active) continue;

                if (!drop.isSplashing) {
                    drop.x += (drop.vx - (pvx * 1.3)) * zoom;
                    drop.y += (drop.vy - (pvy * 1.3)) * zoom;

                    var visualWindX = drop.vx - (pvx * 1.6);
                    rainGraphics
                        .moveTo(drop.x, drop.y)
                        .lineTo(drop.x + (visualWindX * (drop.len / drop.vy)), drop.y + drop.len)
                        .stroke({ width: 1, color: 0xaed6f1, alpha: 0.5 });

                    if (drop.y > drop.targetY) drop.isSplashing = true;
                } else {
                    drop.x -= pvx * zoom;
                    drop.y -= pvy * zoom;
                    drop.splashLife--;

                    var splashRadius = (6 - drop.splashLife) * 0.8 * zoom;
                    rainGraphics
                        .ellipse(drop.x, drop.y, splashRadius * 2, splashRadius)
                        .stroke({ width: 1, color: 0xaed6f1, alpha: Math.max(0, drop.splashLife / 6) });

                    if (drop.splashLife <= 0) drop.active = false;
                }
                anyRain = true;
            }
        } else {
            for (var k = 0; k < rain.length; k++) rain[k].active = false;
        }

        if (isNight || anyRain) {
            dirty = true;
            weatherWasActive = true;
        } else if (weatherWasActive) {
            dirty = true;
            weatherWasActive = false;
        }
    }

    function labelTextStyle(fill, size, strokeThickness) {
        return {
            fontFamily: 'Arial',
            fontSize: size,
            fontWeight: 'bold',
            fill: fill,
            stroke: '#000000',
            strokeThickness: strokeThickness,
            align: 'center'
        };
    }

    function getLabelImage(src) {
        if (!src) return null;
        var img = labelImageCache.get(src);
        if (!img) {
            img = new Image();
            img.crossOrigin = 'anonymous';
            img.src = src;
            labelImageCache.set(src, img);
        }
        return img;
    }

    function makeLabelRecord(key, isLocal) {
        var container = new PIXI.Container();
        container.zIndex = isLocal ? 1000 : 10;

        var hpBar = new PIXI.Graphics();

        var nameText = new PIXI.Text({ text: '', style: labelTextStyle('#ffffff', 7, 2.5) });
        nameText.anchor.set(0, 0.5);
        nameText.resolution = 2;

        var squadText = new PIXI.Text({ text: '', style: labelTextStyle('#ffffff', 7, 2.5) });
        squadText.anchor.set(0, 0.5);
        squadText.resolution = 2;

        var logo = new PIXI.Sprite();
        logo.anchor.set(0);
        logo.width = 10;
        logo.height = 10;
        logo.visible = false;

        var messageText = new PIXI.Text({ text: '', style: labelTextStyle('#ffffff', 7, 2.5) });
        messageText.anchor.set(0.5, 1);
        messageText.resolution = 2;
        messageText.visible = false;

        var typingText = new PIXI.Text({ text: '', style: labelTextStyle('#ffffff', 7, 2.5) });
        typingText.anchor.set(0.5, 1);
        typingText.resolution = 2;
        typingText.visible = false;

        var mic = new PIXI.Sprite();
        mic.anchor.set(0.5, 1);
        mic.visible = false;

        container.addChild(hpBar, logo, nameText, squadText, messageText, typingText, mic);
        labelLayer.addChild(container);

        return {
            key: key,
            isLocal: isLocal,
            container: container,
            hpBar: hpBar,
            nameText: nameText,
            squadText: squadText,
            logo: logo,
            messageText: messageText,
            typingText: typingText,
            mic: mic,
            lastName: '',
            lastSquad: '',
            lastColor: ''
        };
    }

    function ensureRemoteLogoEl(rec) {
        if (rec.remoteLogoEl) return rec.remoteLogoEl;
        if (!remoteLogoLayer) return null;

        var img = document.createElement('img');
        img.className = 'pixi-squad-logo';
        img.alt = '';
        img.style.position = 'absolute';
        img.style.left = '0';
        img.style.top = '0';
        img.style.display = 'none';
        img.style.pointerEvents = 'none';
        img.style.imageRendering = 'pixelated';
        img.style.objectFit = 'contain';
        img.onload = function () { rec.remoteLogoFailed = false; };
        img.onerror = function () {
            rec.remoteLogoFailed = true;
            img.style.display = 'none';
        };
        remoteLogoLayer.appendChild(img);
        rec.remoteLogoEl = img;
        return img;
    }

    function syncRemoteLogos(state) {
        if (!remoteLogoLayer || !worldLayer) return;

        var zoom = Math.max(0.1, Number(state.zoom) || 1);
        var w = Math.max(1, Number(state.screenW) || window.innerWidth);
        var h = Math.max(1, Number(state.screenH) || window.innerHeight);
        var originX = worldLayer.position.x;
        var originY = worldLayer.position.y;

        labelRecords.forEach(function (rec) {
            var img = rec.remoteLogoEl;
            if (!img) return;

            var visible = !!rec.remoteLogoUrl &&
                !rec.remoteLogoFailed &&
                rec.container.visible &&
                rec.nameText.visible &&
                rec.logo.alpha > 0.01;

            if (!visible) {
                img.style.display = 'none';
                return;
            }

            var sx = originX + (rec.container.x + rec.logo.x) * zoom;
            var sy = originY + (rec.container.y + rec.logo.y) * zoom;

            if (sx < -20 || sy < -20 || sx > w + 20 || sy > h + 20) {
                img.style.display = 'none';
                return;
            }

            var size = 10 * zoom;
            img.style.display = 'block';
            img.style.width = size + 'px';
            img.style.height = size + 'px';
            img.style.transform = 'translate3d(' + sx + 'px,' + sy + 'px,0)';
            img.style.opacity = String(rec.logo.alpha);
        });
    }

    function updateLabelRecord(rec, p, isLocal) {
        var wx = Number(p.worldX) || 0;
        var wy = Number(p.worldY) || 0;
        rec.container.position.set(wx, wy);
        rec.container.visible = !!p.username;

        var gs = window.gameSettings || {};
        var showNames = gs.showNametags !== false;
        var nameOpacity = (gs.nameOpacity !== undefined) ? gs.nameOpacity : 0.85;
        var color = isLocal ? '#f1c40f' : (typeof getColorForString === 'function' ? getColorForString(p.username || '') : '#ffffff');

        rec.nameText.visible = showNames;
        rec.squadText.visible = showNames;
        rec.logo.visible = false;

        if (showNames) {
            var name = p.username || '';
            if (rec.lastName !== name) {
                rec.lastName = name;
                rec.nameText.text = name;
            }
            if (rec.lastColor !== color) {
                rec.lastColor = color;
                rec.nameText.style.fill = color;
            }

            var squad = p.squadName ? ' [' + p.squadName + ']' : '';
            if (rec.lastSquad !== squad) {
                rec.lastSquad = squad;
                rec.squadText.text = squad;
            }
            rec.squadText.visible = !!squad;

            var totalW = rec.nameText.width + (squad ? rec.squadText.width : 0);
            var startX = -(totalW / 2);
            rec.nameText.position.set(startX, 20);
            rec.squadText.position.set(startX + rec.nameText.width, 20);
            rec.nameText.alpha = nameOpacity;
            rec.squadText.alpha = Math.max(0.1, nameOpacity - 0.15);

            var logoWidth = 0;
            var logoSrc = p.squadLogo || '';
            var isRemoteLogo = !!logoSrc &&
                /^https?:\/\//i.test(logoSrc) &&
                logoSrc.indexOf(window.location.origin) !== 0;
            var canLoadLogo = !!logoSrc && (
                logoSrc.indexOf('data:') === 0 ||
                logoSrc.indexOf('/') === 0 ||
                logoSrc.indexOf('items/') === 0 ||
                logoSrc.indexOf(window.location.origin) === 0
            );

            if (squad && isRemoteLogo) {
                rec.remoteLogoUrl = logoSrc;
                var remoteEl = ensureRemoteLogoEl(rec);
                if (remoteEl && remoteEl.getAttribute('src') !== logoSrc) {
                    rec.remoteLogoFailed = false;
                    remoteEl.setAttribute('src', logoSrc);
                }
                rec.logo.position.set(startX + rec.nameText.width + rec.squadText.width + 4, 12);
                rec.logo.width = 10;
                rec.logo.height = 10;
                rec.logo.alpha = Math.max(0.1, nameOpacity - 0.1);
                rec.logo.visible = false;
                logoWidth = 14;
            } else {
                rec.remoteLogoUrl = '';
                if (rec.remoteLogoEl) rec.remoteLogoEl.style.display = 'none';

                if (squad && canLoadLogo) {
                    var logoImg = getLabelImage(logoSrc);
                    if (logoImg && logoImg.complete && logoImg.naturalWidth > 0) {
                        try {
                            var logoTexture = getFrameTexture(logoImg, 0, 0, logoImg.naturalWidth, logoImg.naturalHeight);
                            rec.logo.texture = logoTexture;
                            rec.logo.visible = !!logoTexture;
                            rec.logo.position.set(startX + rec.nameText.width + rec.squadText.width + 4, 12);
                            rec.logo.width = 10;
                            rec.logo.height = 10;
                            rec.logo.alpha = Math.max(0.1, nameOpacity - 0.1);
                            logoWidth = 14;
                        } catch (e) {
                            rec.logo.visible = false;
                        }
                    }
                }
            }

            if (logoWidth) {
                var shift = logoWidth / 2;
                rec.nameText.x -= shift;
                rec.squadText.x -= shift;
                rec.logo.x -= shift;
            }
        }

        // HP bar (same 4s window/fade as Canvas2D)
        var hp = (p.hp !== undefined) ? p.hp : 100;
        var maxHp = isLocal ? (p.maxHp || 100) : 100;
        var lastHpUpdate = p.lastHpUpdateTime || 0;
        var timeSinceUpdate = Date.now() - lastHpUpdate;
        var showHp = !(!lastHpUpdate && hp === maxHp) && timeSinceUpdate <= 4000;
        rec.hpBar.visible = showHp;
        rec.hpBar.clear();
        if (showHp) {
            var hpAlpha = timeSinceUpdate > 3000 ? Math.max(0, 1 - ((timeSinceUpdate - 3000) / 1000)) : 1;
            var hpPercent = Math.max(0, Math.min(1, hp / maxHp));
            var hpColor = hpPercent > 0.3 ? 0x2ecc71 : 0xe74c3c;
            rec.hpBar.rect(-12, -37, 24, 4).fill({ color: 0x000000, alpha: 0.6 * hpAlpha });
            rec.hpBar.rect(-12, -37, 24 * hpPercent, 4).fill({ color: hpColor, alpha: hpAlpha });
        }

        // Chat bubble / typing / speaking
        var timer = p.messageTimer || 0;
        var isTyping = !!p.isTyping;
        var isSpeaking = !!p.isSpeaking;
        rec.messageText.visible = false;
        rec.typingText.visible = false;
        rec.mic.visible = false;

        if (timer > 0 && p.message) {
            rec.messageText.text = p.message;
            rec.messageText.position.set(0, -17);
            rec.messageText.visible = true;
        } else if (isTyping) {
            var dots = (Math.floor(Date.now() / 400) % 3) + 1;
            rec.typingText.text = '.'.repeat(dots);
            rec.typingText.position.set(0, -17);
            rec.typingText.visible = true;
        }

        if (isSpeaking) {
            var micImg = getLabelImage('items/icons/mic.png');
            if (micImg && micImg.complete && micImg.naturalWidth > 0) {
                try {
                    var micTexture = getFrameTexture(micImg, 0, 0, micImg.naturalWidth, micImg.naturalHeight);
                    rec.mic.texture = micTexture;
                    rec.mic.visible = !!micTexture;
                    var pulse = 1 + (Math.sin(Date.now() / 150) * 0.15);
                    rec.mic.width = 16 * pulse;
                    rec.mic.height = 18 * pulse;
                    rec.mic.position.set(0, -32);
                } catch (e) {
                    rec.mic.visible = false;
                }
            }
        }
    }

    function syncDamageTexts() {
        if (!damageLayer) return;

        if (damageSprites.length === 0) {
            var pool = (typeof damageTexts !== 'undefined' && damageTexts) ? damageTexts : (window.damageTexts || []);
            for (var i = 0; i < pool.length; i++) {
                var txt = new PIXI.Text({ text: '', style: labelTextStyle('#ffffff', 10, 3) });
                txt.anchor.set(0.5, 1);
                txt.resolution = 2;
                txt.visible = false;
                damageLayer.addChild(txt);
                damageSprites.push(txt);
            }
        }

        var pool2 = (typeof damageTexts !== 'undefined' && damageTexts) ? damageTexts : (window.damageTexts || []);
        for (var j = 0; j < pool2.length; j++) {
            var dt = pool2[j];
            var sprite = damageSprites[j];
            if (!sprite) continue;
            if (!dt || !dt.active) {
                sprite.visible = false;
                continue;
            }

            dt.life--;
            if (dt.life <= 0) {
                dt.active = false;
                sprite.visible = false;
                continue;
            }
            dt.y -= 0.6;

            sprite.text = dt.text || '';
            sprite.style.fill = dt.color || '#ffffff';
            sprite.position.set(Number(dt.x) || 0, Number(dt.y) || 0);
            sprite.alpha = Math.max(0, Math.min(1, dt.life / (dt.maxLife / 2)));
            sprite.visible = true;
            dirty = true;
        }
    }

    function syncLabels() {
        if (!labelLayer) return;
        labelsReady = true;
        labelLayer.visible = true;
        if (damageLayer) damageLayer.visible = true;

        // Loading intro: remote players keep their nameplates/health bars (so
        // the world looks alive), but the local player's label is hidden.
        var hideLocalLabel = loadingIntroShowing();

        var active = new Set();
        var local = localPlayerRef();
        if (local && local.username && !hideLocalLabel) {
            active.add('local');
            updateLabelRecord(getLabelRecord('local', true), local, true);
        }

        var others = otherPlayersRef() || {};
        for (var id in others) {
            var p = others[id];
            if (!p || !p.username || p.worldX === undefined || p.invisibleEnabled) continue;
            var key = 'o:' + id;
            active.add(key);
            var lrec = getLabelRecord(key, false);
            updateLabelRecord(lrec, p, false);
            if (isRemoteHiddenByBridge(p)) lrec.container.visible = false;
        }

        labelRecords.forEach(function (rec, key) {
            if (active.has(key)) return;
            if (rec.container.parent) rec.container.parent.removeChild(rec.container);
            rec.container.destroy({ children: true });
            if (rec.remoteLogoEl && rec.remoteLogoEl.parentNode) {
                rec.remoteLogoEl.parentNode.removeChild(rec.remoteLogoEl);
            }
            labelRecords.delete(key);
        });

        syncDamageTexts();
        dirty = true;
    }

    function getLabelRecord(key, isLocal) {
        var rec = labelRecords.get(key);
        if (!rec) {
            rec = makeLabelRecord(key, isLocal);
            labelRecords.set(key, rec);
        }
        return rec;
    }

    function syncCompanions() {
        if (!companionLayer) return;

        var owners = [];
        var local = localPlayerRef();
        // Loading intro: hide only the local player's companions; companions
        // of other players stay in the world.
        if (local && !loadingIntroShowing()) owners.push({ key: 'local', owner: local, isLocal: true });
        var others = otherPlayersRef() || {};
        for (var id in others) {
            var op = others[id];
            if (!op || !op.username || op.worldX === undefined || op.invisibleEnabled) continue;
            owners.push({ key: 'o:' + id, owner: op, isLocal: false });
        }

        var active = new Set();
        var pending = [];
        var any = false;

        for (var oi = 0; oi < owners.length; oi++) {
            var entry = owners[oi];
            var comps = ownerCompanions(entry.owner);
            for (var ci = 0; ci < comps.length; ci++) {
                any = true;
                var img = companionImage(comps[ci]);
                if (!img || !img.complete || !img.naturalWidth) {
                    companionsReady = false;
                    companionLayer.visible = false;
                    return;
                }
                var key = entry.key + ':' + ci;
                active.add(key);
                pending.push({ key: key, owner: entry.owner, img: img, index: ci, isLocal: entry.isLocal });
            }
        }

        if (!any) {
            companionsReady = true;
            companionLayer.visible = true;
            companionRecords.forEach(function (rec) {
                if (rec.sprite.parent) rec.sprite.parent.removeChild(rec.sprite);
                rec.sprite.destroy();
            });
            companionRecords.clear();
            return;
        }

        companionsReady = true;
        companionLayer.visible = true;

        for (var p = 0; p < pending.length; p++) {
            var item = pending[p];
            var rec = companionRecords.get(item.key);
            if (!rec) {
                rec = makeCompanionRecord(item.key);
                companionRecords.set(item.key, rec);
            }
            updateCompanionRecord(rec, item.owner, item.img, item.index, item.isLocal);
            var compTarget = companionUnderBridgeParent(rec) || companionParentContainer();
            if (compTarget && rec.sprite.parent !== compTarget) {
                if (rec.sprite.parent) rec.sprite.parent.removeChild(rec.sprite);
                compTarget.addChild(rec.sprite);
            }
        }

        companionRecords.forEach(function (rec, key) {
            if (active.has(key)) return;
            if (rec.sprite.parent) rec.sprite.parent.removeChild(rec.sprite);
            rec.sprite.destroy();
            companionRecords.delete(key);
        });

        dirty = true;
    }

    function syncEntities() {
        if (!entityLayer) return;

        if (!entityMode) {
            entitiesReady = false;
            entityLayer.visible = false;
            return;
        }

        var local = localPlayerRef();
        var bodyImgNow = bodyImageRef();
        var headImgNow = headImageRef();
        if (!local || !bodyImgNow || !bodyImgNow.complete || !bodyImgNow.naturalWidth ||
            !headImgNow || !headImgNow.complete || !headImgNow.naturalWidth) {
            entitiesReady = false;
            entityLayer.visible = false;
            return;
        }

        entitiesReady = true;
        entityLayer.visible = true;

        var active = new Set();
        var others = otherPlayersRef() || {};

        for (var id in others) {
            var p = others[id];
            if (!p || p.worldX === undefined || !p.username || p.invisibleEnabled) continue;
            var key = 'o:' + id;
            active.add(key);
            var erec = getEntityRecord(key, false);
            updateEntityRecord(erec, p, false);
            // Under a bridge: draw the remote player under the bridge art
            // instead of hiding them, so peeking parts stay visible.
            var entityTarget = remoteUnderBridgeParent(p) || entityParentContainer();
            if (entityTarget && erec.container.parent !== entityTarget) {
                if (erec.container.parent) erec.container.parent.removeChild(erec.container);
                entityTarget.addChild(erec.container);
            }
        }

        active.add('local');
        var localRec = getEntityRecord('local', true);
        updateEntityRecord(localRec, local, true);
        var localTarget = localUnderBridgeParent() || entityParentContainer();
        if (localTarget && localRec.container.parent !== localTarget) {
            if (localRec.container.parent) localRec.container.parent.removeChild(localRec.container);
            localTarget.addChild(localRec.container);
        }
        // Loading intro: the camera tours the map without drawing the local
        // player; remote players remain visible so the world feels alive.
        if (loadingIntroShowing()) {
            localRec.container.visible = false;
        }

        entityRecords.forEach(function (rec, key) {
            if (active.has(key)) return;
            if (rec.container.parent) rec.container.parent.removeChild(rec.container);
            rec.container.destroy({ children: true });
            entityRecords.delete(key);
        });

        // Entities animate every frame (wobble, recoil, frames).
        dirty = true;
    }

    function fail(reason) {
        failed = true;
        ready = false;
        propsReady = false;
        entitiesReady = false;
        overheadReady = false;
        basesReady = false;
        companionsReady = false;
        fxReady = false;
        weatherReady = false;
        labelsReady = false;
        shopsReady = false;
        console.error('[AargonPixiWorld] disabled, Canvas2D fallback:', reason);
        var cv = document.getElementById('pixi-world-canvas');
        if (cv && cv.parentNode) cv.parentNode.removeChild(cv);
        if (remoteLogoLayer) remoteLogoLayer.style.display = 'none';
        document.body.classList.remove('pixi-world-active');
    }

    function loadPixi() {
        if (window.PIXI) {
            PIXI = window.PIXI;
            return Promise.resolve();
        }
        return new Promise(function (resolve, reject) {
            var s = document.createElement('script');
            s.src = 'js/vendor/pixi.min.js?v=8';
            s.async = true;
            s.onload = function () {
                if (window.PIXI) {
                    PIXI = window.PIXI;
                    resolve();
                } else {
                    reject(new Error('PixiJS loaded without global PIXI'));
                }
            };
            s.onerror = function () { reject(new Error('Could not load js/vendor/pixi.min.js')); };
            document.head.appendChild(s);
        });
    }

    function makeChunkSprite(key) {
        var canvas = floorChunks().get(key);
        if (!canvas || !canvas.width || !canvas.height) return null;

        var texture = PIXI.Texture.from(canvas);
        texture.source.scaleMode = lastFilterMode;
        queueWarm(texture.source);

        var sprite = new PIXI.Sprite(texture);
        var px = chunkPixelSize();
        var parts = key.split(',');
        var cx = Number(parts[0]) || 0;
        var cy = Number(parts[1]) || 0;

        sprite.position.set(cx * px, cy * px);
        sprite.width = px;
        sprite.height = px;
        chunkLayer.addChild(sprite);

        return { sprite: sprite, texture: texture, version: chunkVersion(key) };
    }

    function syncChunks() {
        var chunks = floorChunks();
        if (!chunks) return;

        var alive = new Set();

        chunks.forEach(function (canvas, key) {
            if (!canvas || !canvas.width || !canvas.height) return;
            alive.add(key);

            var record = chunkSprites.get(key);
            if (!record) {
                record = makeChunkSprite(key);
                if (!record) return;
                chunkSprites.set(key, record);
                dirty = true;
                return;
            }

            var version = chunkVersion(key);
            if (version !== record.version) {
                record.texture.source.update();
                record.version = version;
                dirty = true;
            }
        });

        chunkSprites.forEach(function (record, key) {
            if (alive.has(key)) return;
            chunkLayer.removeChild(record.sprite);
            record.sprite.destroy();
            record.texture.destroy(true);
            chunkSprites.delete(key);
            dirty = true;
        });
    }

    function makeOverheadSprite(key) {
        var canvas = overheadChunksRef().get(key);
        if (!canvas || !canvas.width || !canvas.height) return null;

        var texture = PIXI.Texture.from(canvas);
        texture.source.scaleMode = lastFilterMode;
        queueWarm(texture.source);

        var sprite = new PIXI.Sprite(texture);
        var px = chunkPixelSize();
        var parts = key.split(',');
        var cx = Number(parts[0]) || 0;
        var cy = Number(parts[1]) || 0;

        sprite.position.set(cx * px, cy * px);
        sprite.width = px;
        sprite.height = px;
        overheadLayer.addChild(sprite);

        return { sprite: sprite, texture: texture, version: chunkVersion(key) };
    }

    function syncOverheadChunks() {
        var chunks = overheadChunksRef();
        if (!chunks || !overheadLayer) return;

        var alive = new Set();

        chunks.forEach(function (canvas, key) {
            if (!canvas || !canvas.width || !canvas.height) return;
            alive.add(key);

            var record = overheadSprites.get(key);
            if (!record) {
                record = makeOverheadSprite(key);
                if (!record) return;
                overheadSprites.set(key, record);
                dirty = true;
                return;
            }

            var version = chunkVersion(key);
            if (version !== record.version) {
                record.texture.source.update();
                record.version = version;
                dirty = true;
            }
        });

        overheadSprites.forEach(function (record, key) {
            if (alive.has(key)) return;
            overheadLayer.removeChild(record.sprite);
            record.sprite.destroy();
            record.texture.destroy(true);
            overheadSprites.delete(key);
            dirty = true;
        });

        overheadReady = true;
    }

    function editorTileSize(ed) {
        return Math.max(1, Number((ed && ed.tileSize) || window.TILE_SIZE || 16));
    }

    function getEditorTileTexture(tileId) {
        if (tileId === -1 || tileId === undefined || tileId === null) return null;
        var cached = editorTileTextureCache.get(tileId);
        if (cached !== undefined) return cached;
        if (typeof getTilesetData !== 'function') return null;

        var ts = getTilesetData(tileId);
        if (!ts || !ts.img || !ts.img.complete || !ts.img.naturalWidth) return null;

        var size = window.TILE_SIZE || 16;
        var perRow = Math.floor(ts.img.width / size);
        if (perRow <= 0) return null;

        var sx = (ts.localId % perRow) * size;
        var sy = Math.floor(ts.localId / perRow) * size;
        var texture = getFrameTexture(ts.img, sx, sy, size, size);
        if (texture) editorTileTextureCache.set(tileId, texture);
        return texture;
    }

    function addEditorGhost(container, tileId, worldX, worldY, rotation, alpha) {
        if (!container) return;
        var texture = getEditorTileTexture(tileId);
        if (!texture) return;

        var size = window.TILE_SIZE || 16;
        var sprite = new PIXI.Sprite(texture);
        sprite.anchor.set(0.5);
        sprite.position.set(worldX + size / 2, worldY + size / 2);
        sprite.width = size;
        sprite.height = size;
        sprite.rotation = (Number(rotation) || 0) * Math.PI / 180;
        sprite.alpha = alpha;
        container.addChild(sprite);
    }

    function clearEditorGhosts(container) {
        if (!container) return;
        var children = container.removeChildren();
        for (var i = 0; i < children.length; i++) {
            if (children[i]) children[i].destroy();
        }
    }

    function parseEditorColor(css, fallbackColor, fallbackAlpha) {
        var alpha = (fallbackAlpha === undefined) ? 1 : fallbackAlpha;
        if (typeof css === 'number') return { color: css, alpha: alpha };

        var text = String(css || '').trim().toLowerCase();
        if (!text) return { color: fallbackColor, alpha: alpha };

        if (text.charAt(0) === '#') {
            var hex = text.slice(1);
            if (hex.length === 3) {
                hex = hex.charAt(0) + hex.charAt(0) + hex.charAt(1) + hex.charAt(1) + hex.charAt(2) + hex.charAt(2);
            }
            if (hex.length === 6) {
                var value = parseInt(hex, 16);
                if (isFinite(value)) return { color: value, alpha: alpha };
            }
        }

        var match = text.match(/^rgba?\(([^)]+)\)$/);
        if (match) {
            var parts = match[1].split(',').map(function (part) { return Number(part.trim()); });
            if (parts.length >= 3) {
                return {
                    color: ((parts[0] & 255) << 16) | ((parts[1] & 255) << 8) | (parts[2] & 255),
                    alpha: isFinite(parts[3]) ? parts[3] : alpha
                };
            }
        }

        var named = {
            white: 0xffffff, black: 0x000000, red: 0xff0000, green: 0x00ff00,
            blue: 0x0000ff, yellow: 0xffff00, orange: 0xffa500, purple: 0x800080
        };
        return { color: named[text] !== undefined ? named[text] : fallbackColor, alpha: alpha };
    }

    function editorViewRect(state, ed) {
        var tile = editorTileSize(ed);
        var zoom = Math.max(0.1, Number(state.zoom) || 1);
        var screenW = Math.max(1, Number(state.screenW) || window.innerWidth);
        var screenH = Math.max(1, Number(state.screenH) || window.innerHeight);
        var worldX = Number(state.worldX) || 0;
        var worldY = Number(state.worldY) || 0;
        var halfW = (screenW / zoom) / 2;
        var halfH = (screenH / zoom) / 2;

        return {
            minX: Math.floor((worldX - halfW) / tile) - 1,
            maxX: Math.floor((worldX + halfW) / tile) + 1,
            minY: Math.floor((worldY - halfH) / tile) - 1,
            maxY: Math.floor((worldY + halfH) / tile) + 1
        };
    }

    function drawEditorZones(state, ed) {
        if (!editorZoneGraphics) return;
        editorZoneGraphics.clear();

        if (editorZoneLabelLayer) {
            var oldLabels = editorZoneLabelLayer.removeChildren();
            for (var i = 0; i < oldLabels.length; i++) {
                if (oldLabels[i]) oldLabels[i].destroy();
            }
        }

        if (!ed.showSafeZoneVisuals || !ed.safeZones || !ed.safeZones.length) return;

        var zoom = Math.max(0.1, Number(state.zoom) || 1);
        var configs = window.ZONE_CONFIG || {};
        var fallback = { icon: '❓', colorBorder: 'white', colorFill: 'rgba(255,255,255,0.2)' };

        for (var z = 0; z < ed.safeZones.length; z++) {
            var zone = ed.safeZones[z];
            if (!zone) continue;

            var zType = zone.zoneType || 'safe';
            if (ed.activeZoneFilter && ed.activeZoneFilter !== 'all' && ed.activeZoneFilter !== zType) continue;

            var config = configs[zType] || fallback;
            var border = parseEditorColor(config.colorBorder, 0xffffff, 1);
            var fill = parseEditorColor(config.colorFill, 0xffffff, 0.2);
            var w = Number(zone.xMax) - Number(zone.xMin);
            var h = Number(zone.yMax) - Number(zone.yMin);
            if (!(w > 0) || !(h > 0)) continue;

            editorZoneGraphics
                .rect(Number(zone.xMin), Number(zone.yMin), w, h)
                .fill({ color: fill.color, alpha: fill.alpha })
                .stroke({ width: Math.max(1, 2 / zoom), color: border.color, alpha: border.alpha });

            if (zType === 'bridge') {
                var sides = zone.bridgeSides || {};
                var sideRoles = {
                    N: sides.N || 'under',
                    S: sides.S || 'under',
                    E: sides.E || 'over',
                    W: sides.W || 'over'
                };
                var roleColors = { under: 0x00e5ff, over: 0x2ecc71, none: 0x7f8c8d };
                var sideWidth = Math.max(2, 5 / zoom);
                var zx0 = Number(zone.xMin), zy0 = Number(zone.yMin), zx1 = Number(zone.xMax), zy1 = Number(zone.yMax);
                var drawSide = function (role, x1, y1, x2, y2) {
                    editorZoneGraphics
                        .moveTo(x1, y1)
                        .lineTo(x2, y2)
                        .stroke({ width: sideWidth, color: roleColors[role] || 0x7f8c8d, alpha: 0.95 });
                };
                drawSide(sideRoles.N, zx0, zy0, zx1, zy0);
                drawSide(sideRoles.S, zx0, zy1, zx1, zy1);
                drawSide(sideRoles.W, zx0, zy0, zx0, zy1);
                drawSide(sideRoles.E, zx1, zy0, zx1, zy1);
            }

            if (editorZoneLabelLayer && zone.name) {
                var style = labelTextStyle(config.colorBorder || '#ffffff', 10, 3);
                var label = new PIXI.Text({ text: (config.icon || '') + ' ' + zone.name, style: style });
                label.resolution = 2;
                label.anchor.set(0.5);
                label.position.set(Number(zone.xMin) + w / 2, Number(zone.yMin) + h / 2);
                editorZoneLabelLayer.addChild(label);
            }
        }
    }

    function drawEditorTileOverlays(state, ed, bounds) {
        if (!editorCollisionGraphics || !editorLogicGraphics) return;
        editorCollisionGraphics.clear();
        editorLogicGraphics.clear();

        if (!ed.showCollisionOverlay && !ed.showLogicOverlay) return;
        if (typeof worldMap === 'undefined' || !worldMap || typeof getMapKey !== 'function') return;

        var tile = editorTileSize(ed);
        for (var x = bounds.minX; x <= bounds.maxX; x++) {
            for (var y = bounds.minY; y <= bounds.maxY; y++) {
                for (var l = 0; l <= 15; l++) {
                    var t = worldMap.get(getMapKey(x, y, l));
                    if (!t) continue;

                    var wx = x * tile;
                    var wy = y * tile;

                    if (ed.showCollisionOverlay && t.hasCollision) {
                        editorCollisionGraphics
                            .rect(wx, wy, tile, tile)
                            .fill({ color: 0xff0000, alpha: 0.4 });
                    }

                    if (ed.showLogicOverlay && (
                        (t.triggerType && t.triggerType !== 'none') ||
                        t.requiresClick ||
                        (t.gameType && t.gameType !== 'none') ||
                        (t.destX !== undefined && t.destX !== null && t.destX !== '') ||
                        (t.itemId && t.itemId !== '')
                    )) {
                        editorLogicGraphics
                            .rect(wx, wy, tile, tile)
                            .fill({ color: 0x9b59b6, alpha: 0.5 });
                    }
                    if (ed.showLogicOverlay && t.ySort) {
                        editorLogicGraphics
                            .rect(wx + 1, wy + 1, Math.max(1, tile - 2), Math.max(1, tile - 2))
                            .fill({ color: 0x00e5ff, alpha: 0.55 });
                    }
                }
            }
        }
    }

    function drawEditorSelection(state, ed) {
        if (!editorSelectionGraphics) return;
        editorSelectionGraphics.clear();
        clearEditorGhosts(editorGhostLayer);

        var tile = editorTileSize(ed);
        var zoom = Math.max(0.1, Number(state.zoom) || 1);
        var box = ed.mapSelectionBox;

        if (ed.worldMode === 'select' && ed.isDraggingMapBox && ed.mapSelectStart && ed.mapSelectEnd) {
            box = {
                minX: Math.min(ed.mapSelectStart.x, ed.mapSelectEnd.x),
                maxX: Math.max(ed.mapSelectStart.x, ed.mapSelectEnd.x),
                minY: Math.min(ed.mapSelectStart.y, ed.mapSelectEnd.y),
                maxY: Math.max(ed.mapSelectStart.y, ed.mapSelectEnd.y)
            };
        }

        if (box) {
            var bw = (box.maxX - box.minX + 1) * tile;
            var bh = (box.maxY - box.minY + 1) * tile;
            var bx = box.minX * tile;
            var by = box.minY * tile;

            editorSelectionGraphics
                .rect(bx, by, bw, bh)
                .fill({ color: 0x8e44ad, alpha: 0.3 })
                .stroke({ width: Math.max(1, 2 / zoom), color: 0x8e44ad, alpha: 1 });

            if (ed.isDraggingSelection && ed.draggedTilesBuffer) {
                var dx = box.minX - ed.dragOriginalMinX;
                var dy = box.minY - ed.dragOriginalMinY;
                for (var i = 0; i < ed.draggedTilesBuffer.length; i++) {
                    var dt = ed.draggedTilesBuffer[i];
                    if (!dt) continue;
                    addEditorGhost(
                        editorGhostLayer,
                        dt.tileId,
                        (dt.x + dx) * tile,
                        (dt.y + dy) * tile,
                        dt.rotation || 0,
                        0.6
                    );
                }
            }
        }

        var selected = ed.selectedGrid;
        if (ed.worldMode === 'paint' && selected && (selected.w > 1 || selected.h > 1 || selected.isMultiLayer)) {
            var gx = Number(ed.editorMouseGridX) || 0;
            var gy = Number(ed.editorMouseGridY) || 0;

            if (selected.isMultiLayer && selected.multiTiles) {
                for (var m = 0; m < selected.multiTiles.length; m++) {
                    var mt = selected.multiTiles[m];
                    if (!mt) continue;
                    var layer = mt.layer !== undefined ? mt.layer : mt.l;
                    if (ed.hiddenLayers && ed.hiddenLayers.has && ed.hiddenLayers.has(layer)) continue;
                    var mtId = mt.tileId !== undefined ? mt.tileId : (mt.id !== undefined ? mt.id : -1);
                    if (mtId === -1) continue;
                    addEditorGhost(
                        editorGhostLayer,
                        mtId,
                        (gx + mt.x) * tile,
                        (gy + mt.y) * tile,
                        mt.rotation !== undefined ? mt.rotation : (mt.rot || 0),
                        0.5
                    );
                }
            } else if (selected.tiles) {
                for (var r = 0; r < selected.h; r++) {
                    for (var c = 0; c < selected.w; c++) {
                        var cell = selected.tiles[r] && selected.tiles[r][c];
                        var cellId = (cell && typeof cell === 'object') ? cell.id : cell;
                        if (cellId === undefined || cellId < 0) continue;
                        var cellRot = (cell && typeof cell === 'object') ? (cell.rot || 0) : 0;
                        addEditorGhost(
                            editorGhostLayer,
                            cellId,
                            (gx + c) * tile,
                            (gy + r) * tile,
                            cellRot,
                            0.5
                        );
                    }
                }
            }
        }
    }

    function drawEditorHover(state, ed) {
        if (!editorHoverGraphics) return;
        editorHoverGraphics.clear();

        var tile = editorTileSize(ed);
        var zoom = Math.max(0.1, Number(state.zoom) || 1);
        var hoverX = Number(ed.editorMouseGridX);
        var hoverY = Number(ed.editorMouseGridY);

        if (ed.pointerSeen && !ed.isTouchDevice && isFinite(hoverX) && isFinite(hoverY)) {
            editorHoverGraphics
                .rect(hoverX * tile, hoverY * tile, tile, tile)
                .stroke({ width: Math.max(1, 1 / zoom), color: 0xffffff, alpha: 0.35 });
        }

        if (ed.inspectingCoord) {
            var parts = String(ed.inspectingCoord).split(',');
            var ix = Number(parts[0]);
            var iy = Number(parts[1]);
            var il = Number(parts[2]);
            if (il === ed.activeLayer && isFinite(ix) && isFinite(iy)) {
                editorHoverGraphics
                    .rect(ix * tile, iy * tile, tile, tile)
                    .stroke({ width: Math.max(1, 2 / zoom), color: 0xf1c40f, alpha: 1 });
            }
        }
    }

    function drawEditorGrid(state, ed, bounds) {
        if (!editorGridGraphics) return;
        editorGridGraphics.clear();
        if (!ed.showGridOverlay) return;

        var tile = editorTileSize(ed);
        var zoom = Math.max(0.1, Number(state.zoom) || 1);
        var width = Math.max(0.5, 1 / zoom);
        var minWorldX = bounds.minX * tile;
        var maxWorldX = (bounds.maxX + 1) * tile;
        var minWorldY = bounds.minY * tile;
        var maxWorldY = (bounds.maxY + 1) * tile;

        for (var x = bounds.minX; x <= bounds.maxX + 1; x++) {
            var wx = x * tile;
            editorGridGraphics.moveTo(wx, minWorldY).lineTo(wx, maxWorldY);
        }
        for (var y = bounds.minY; y <= bounds.maxY + 1; y++) {
            var wy = y * tile;
            editorGridGraphics.moveTo(minWorldX, wy).lineTo(maxWorldX, wy);
        }
        editorGridGraphics.stroke({ width: width, color: 0xffffff, alpha: 0.1 });
    }

    function drawEditorBaseHitboxes(state) {
        if (!editorBaseHitboxGraphics) return;
        editorBaseHitboxGraphics.clear();
        if (typeof getAllTurfBases !== 'function') return;

        var bases = getAllTurfBases() || (typeof centralBase !== 'undefined' && centralBase ? [centralBase] : []);
        var zoom = Math.max(0.1, Number(state.zoom) || 1);

        for (var i = 0; i < bases.length; i++) {
            var base = bases[i];
            if (!base) continue;

            var x = Number(base.worldX || 0) + Number(base.hitboxOffsetX || 0);
            var y = Number(base.worldY || 0) + Number(base.hitboxOffsetY || 0);
            var w = Number(base.hitboxW || 32);
            var h = Number(base.hitboxH || 32);

            editorBaseHitboxGraphics
                .rect(x - w / 2, y - h / 2, w, h)
                .stroke({ width: Math.max(1, 2 / zoom), color: 0xe74c3c, alpha: 0.8 });
        }
    }

    function editorHashMix(hash, value) {
        hash ^= (Number(value) || 0) | 0;
        return Math.imul(hash, 16777619);
    }

    function editorGridHash(grid) {
        if (!grid) return '0';
        var hash = 2166136261;
        hash = editorHashMix(hash, grid.w);
        hash = editorHashMix(hash, grid.h);
        hash = editorHashMix(hash, grid.isMultiLayer ? 1 : 0);

        if (grid.tiles) {
            for (var r = 0; r < grid.tiles.length; r++) {
                var row = grid.tiles[r] || [];
                for (var c = 0; c < row.length; c++) {
                    var cell = row[c];
                    if (cell && typeof cell === 'object') {
                        hash = editorHashMix(hash, cell.id !== undefined ? cell.id : cell.tileId);
                        hash = editorHashMix(hash, cell.rot || 0);
                    } else {
                        hash = editorHashMix(hash, cell);
                    }
                }
            }
        }

        var multi = grid.multiTiles || [];
        for (var m = 0; m < multi.length; m++) {
            var t = multi[m] || {};
            hash = editorHashMix(hash, t.x);
            hash = editorHashMix(hash, t.y);
            hash = editorHashMix(hash, t.layer !== undefined ? t.layer : t.l);
            hash = editorHashMix(hash, t.tileId !== undefined ? t.tileId : t.id);
            hash = editorHashMix(hash, t.rotation !== undefined ? t.rotation : t.rot);
        }

        return (hash >>> 0).toString(36);
    }

    function editorZonesHash(zones) {
        if (!zones || !zones.length) return '0';
        var hash = 2166136261;
        for (var i = 0; i < zones.length; i++) {
            var z = zones[i] || {};
            hash = editorHashMix(hash, z.xMin);
            hash = editorHashMix(hash, z.yMin);
            hash = editorHashMix(hash, z.xMax);
            hash = editorHashMix(hash, z.yMax);
            var name = String(z.name || '');
            var type = String(z.zoneType || '');
            hash = editorHashMix(hash, name.length * 131 + type.length);
            for (var c = 0; c < name.length; c++) hash = editorHashMix(hash, name.charCodeAt(c));
            for (var t = 0; t < type.length; t++) hash = editorHashMix(hash, type.charCodeAt(t));
            if (z.zoneType === 'bridge') {
                var bs = z.bridgeSides || {};
                hash = editorHashMix(hash, (z.bridgeOpacity !== undefined ? z.bridgeOpacity : 0.4) * 100);
                ['N', 'S', 'E', 'W'].forEach(function (side) {
                    var role = String(bs[side] || '');
                    for (var r = 0; r < role.length; r++) hash = editorHashMix(hash, role.charCodeAt(r));
                });
            }
        }
        return (hash >>> 0).toString(36);
    }

    function editorBasesHash(bases) {
        if (!bases || !bases.length) return '0';
        var hash = 2166136261;
        for (var i = 0; i < bases.length; i++) {
            var b = bases[i] || {};
            hash = editorHashMix(hash, b.worldX);
            hash = editorHashMix(hash, b.worldY);
            hash = editorHashMix(hash, b.hitboxOffsetX);
            hash = editorHashMix(hash, b.hitboxOffsetY);
            hash = editorHashMix(hash, b.hitboxW);
            hash = editorHashMix(hash, b.hitboxH);
        }
        return (hash >>> 0).toString(36);
    }

    function syncEditorOverlay(state) {
        if (!editorOverlayLayer) return;

        var ed = state && state.editor;
        if (!ed) {
            if (editorOverlayLayer.visible) {
                editorOverlayLayer.visible = false;
                editorZoneSig = '';
                editorTileSig = '';
                editorSelectionSig = '';
                editorHoverSig = '';
                editorGridSig = '';
                editorBaseSig = '';
                dirty = true;
            }
            return;
        }

        editorOverlayLayer.visible = true;

        var tile = editorTileSize(ed);
        var zoom = Math.max(0.1, Number(state.zoom) || 1);
        var camX = Math.floor((Number(state.worldX) || 0) / tile);
        var camY = Math.floor((Number(state.worldY) || 0) / tile);
        var screenW = Math.round(Number(state.screenW) || 0);
        var screenH = Math.round(Number(state.screenH) || 0);
        var zoomKey = zoom.toFixed(2);
        var hiddenKey = ed.hiddenLayers
            ? Array.from(ed.hiddenLayers).sort(function (a, b) { return a - b; }).join(',')
            : '';
        var box = ed.mapSelectionBox;
        var boxKey = box ? [box.minX, box.minY, box.maxX, box.maxY].join(',') : '';
        var dragKey = (ed.isDraggingMapBox && ed.mapSelectStart && ed.mapSelectEnd)
            ? [ed.mapSelectStart.x, ed.mapSelectStart.y, ed.mapSelectEnd.x, ed.mapSelectEnd.y].join(',')
            : '';

        var zoneSig = [
            ed.showSafeZoneVisuals ? 1 : 0,
            ed.activeZoneFilter || 'all',
            zoomKey,
            ed.safeZones ? editorZonesHash(ed.safeZones) : '0'
        ].join('|');
        if (zoneSig !== editorZoneSig) {
            editorZoneSig = zoneSig;
            drawEditorZones(state, ed);
            dirty = true;
        }

        var tileSig = [
            ed.showCollisionOverlay ? 1 : 0,
            ed.showLogicOverlay ? 1 : 0,
            camX, camY, screenW, screenH, zoomKey,
            window.AargonWorldMapRevision || 0
        ].join('|');
        if (tileSig !== editorTileSig) {
            editorTileSig = tileSig;
            drawEditorTileOverlays(state, ed, editorViewRect(state, ed));
            dirty = true;
        }

        var selectionSig = [
            ed.worldMode || '', ed.activeLayer, hiddenKey, zoomKey,
            boxKey, dragKey,
            ed.isDraggingSelection ? 1 : 0,
            ed.draggedTilesBuffer ? ed.draggedTilesBuffer.length : 0,
            ed.editorMouseGridX, ed.editorMouseGridY,
            editorGridHash(ed.selectedGrid)
        ].join('|');
        if (selectionSig !== editorSelectionSig) {
            editorSelectionSig = selectionSig;
            drawEditorSelection(state, ed);
            dirty = true;
        }

        var hoverSig = [
            ed.inspectingCoord || '',
            ed.editorMouseGridX, ed.editorMouseGridY,
            ed.activeLayer, ed.isTouchDevice ? 1 : 0, ed.pointerSeen ? 1 : 0, zoomKey
        ].join('|');
        if (hoverSig !== editorHoverSig) {
            editorHoverSig = hoverSig;
            drawEditorHover(state, ed);
            dirty = true;
        }

        var gridSig = [ed.showGridOverlay ? 1 : 0, camX, camY, screenW, screenH, zoomKey].join('|');
        if (gridSig !== editorGridSig) {
            editorGridSig = gridSig;
            drawEditorGrid(state, ed, editorViewRect(state, ed));
            dirty = true;
        }

        var bases = (typeof getAllTurfBases === 'function')
            ? (getAllTurfBases() || [])
            : ((typeof centralBase !== 'undefined' && centralBase) ? [centralBase] : []);
        var baseSig = [editorBasesHash(bases), zoomKey].join('|');
        if (baseSig !== editorBaseSig) {
            editorBaseSig = baseSig;
            drawEditorBaseHitboxes(state);
            dirty = true;
        }
    }

    function checkReady() {
        if (ready || failed) return ready;
        if (window.AargonTilemapFloor) {
            ready = true;
            fxReady = true;
            weatherReady = true;
            overheadReady = true;
            dirty = true;
            document.body.classList.add('pixi-world-active');
            console.info('[AargonPixiWorld] ready — tilemap floor');
            return ready;
        }
        var chunks = floorChunks();
        if (chunks && chunks.size > 0) {
            syncChunks();
            syncOverheadChunks();
            ready = true;
            fxReady = true;
            weatherReady = true;
            dirty = true;
            document.body.classList.add('pixi-world-active');
            console.info('[AargonPixiWorld] ready — floor chunks:', chunks.size, 'overhead chunks:', overheadSprites.size);
        }
        return ready;
    }

    // Bridge zones: when the local player is "under", the selected layers'
    // tiles inside the zone fade smoothly to the configured opacity in place.
    // Under-players (local, Boba, remote) are moved to the under-bridge
    // container just below the bridge layer, so the bridge art covers them
    // while players above the bridge stay normally above the bridge layer.
    // Called every frame after syncTilemap so newly streamed tiles are covered.
    function applyBridgeAlpha(nowMs) {
        var list = window.__aargonBridgeUnder;
        var desired = null;
        if (list && list.length && tilemapLayers) {
            desired = new Map();
            var TS = tileSizeRef();
            var defaultLayers = [8, 9, 10, 11, 12, 13, 14];
            for (var i = 0; i < list.length; i++) {
                var z = list[i];
                if (!z) continue;
                var xMin = Number(z.xMin) || 0;
                var xMax = Number(z.xMax) || 0;
                var yMin = Number(z.yMin) || 0;
                var yMax = Number(z.yMax) || 0;
                if (!(xMax > xMin) || !(yMax > yMin)) continue;
                var opacity = (z.opacity !== undefined && z.opacity !== null) ? Number(z.opacity) : 0.4;
                if (!isFinite(opacity)) opacity = 0.4;
                opacity = Math.max(0.05, Math.min(1, opacity));
                if (opacity >= 1) continue;

                var layers = (Array.isArray(z.layers) && z.layers.length) ? z.layers : defaultLayers;
                var x0 = Math.floor(xMin / TS);
                var x1 = Math.floor((xMax - 0.001) / TS);
                var y0 = Math.floor(yMin / TS);
                var y1 = Math.floor((yMax - 0.001) / TS);

                for (var li = 0; li < layers.length; li++) {
                    var l = Number(layers[li]);
                    var st = tilemapLayers[l];
                    if (!st) continue;
                    for (var gy = y0; gy <= y1; gy++) {
                        for (var gx = x0; gx <= x1; gx++) {
                            var sprite = st.used.get(gx + ',' + gy);
                            if (!sprite) continue;
                            var prev = desired.get(sprite);
                            if (prev === undefined || opacity < prev) desired.set(sprite, opacity);
                        }
                    }
                }
            }
        }

        var now = (nowMs !== undefined) ? Number(nowMs) : performance.now();
        if (!isFinite(now)) now = performance.now();
        var dt = bridgeLastFxTime ? Math.max(0, Math.min(64, now - bridgeLastFxTime)) : 16;
        bridgeLastFxTime = now;
        var step = dt / bridgeFadeMs;
        var changed = false;

        if (desired) {
            desired.forEach(function (op, sprite) {
                var entry = bridgeSpriteFx.get(sprite);
                if (!entry) {
                    entry = { target: 1 };
                    bridgeSpriteFx.set(sprite, entry);
                }
                entry.target = op;
            });
        }

        var finished = [];
        bridgeSpriteFx.forEach(function (entry, sprite) {
            var isDesired = !!(desired && desired.has(sprite));
            var target = isDesired ? entry.target : 1;
            var cur = Number(sprite.alpha);
            if (!isFinite(cur)) cur = 1;
            var next = cur;
            if (next < target) next = Math.min(target, next + step);
            else if (next > target) next = Math.max(target, next - step);
            if (Math.abs(next - cur) > 0.0001) {
                sprite.alpha = next;
                changed = true;
            }
            if (!isDesired && next >= 1) finished.push(sprite);
        });

        for (var f = 0; f < finished.length; f++) {
            var fs = finished[f];
            if (fs && fs.alpha !== 1) {
                fs.alpha = 1;
                changed = true;
            }
            bridgeSpriteFx.delete(fs);
        }
        return changed;
    }

    function renderFrame(state) {
        if (failed || !app) return false;
        if (!ready && !checkReady()) return false;

        try {
            var w = Math.max(1, Math.round(state.screenW || window.innerWidth));
            var h = Math.max(1, Math.round(state.screenH || window.innerHeight));
            var zoom = Math.max(0.1, Number(state.zoom) || 1);
            var resolution = Math.max(0.5, Number(state.dpr || window.devicePixelRatio || 1) * Number(state.renderScale || 1));

            if (w !== lastW || h !== lastH || resolution !== lastRes) {
                app.renderer.resize(w, h, resolution);
                lastW = w;
                lastH = h;
                lastRes = resolution;
                dirty = true;
            }

            if (window.AargonTilemapFloor) {
                syncTilemap(state);
                applyTilemapFilter(zoom);
                if (applyBridgeAlpha(performance.now())) dirty = true;
            } else {
                syncChunks();
                syncOverheadChunks();
                if (applyBridgeAlpha(performance.now())) dirty = true;
                applyChunkFilter(zoom);
                if (!warmBoostUntil) warmBoostUntil = performance.now() + 3000;
                var warmLimit = (performance.now() < warmBoostUntil) ? 4 : ((typeof isTouchDevice !== 'undefined' && isTouchDevice) ? 1 : 2);
                processWarmQueue(warmLimit);
            }
            syncProps();
            syncEntities();
            syncCompanions();
            syncBases();
            syncFx();
            syncSoccer();
            syncWeather(state);
            syncShops(state);
            syncLabels();
            syncEditorOverlay(state);

            if (overheadLayer) overheadLayer.alpha = state.underRoof ? 0.3 : 1;

            var worldX = Number(state.worldX) || 0;
            var worldY = Number(state.worldY) || 0;

            if (worldX !== lastX || worldY !== lastY || zoom !== lastZoom) {
                dirty = true;
            }

            if (fxRuntimeLayer && window.AargonFxRuntime) {
                var fxNow = performance.now();
                var fxDt = lastFxTick ? Math.max(0, Math.min(64, fxNow - lastFxTick)) : 16.7;
                lastFxTick = fxNow;
                if (window.AargonFxRuntime.update(fxRuntimeLayer, fxDt) > 0) dirty = true;
            }

            if (!dirty) return true;

            worldLayer.scale.set(zoom);
            var camX = (w / 2) - (worldX * zoom);
            var camY = (h / 2) - (worldY * zoom);
            if (window.AargonTilemapFloor) {
                // Whole-pixel camera: crisp tiles and no subpixel shimmer.
                camX = Math.round(camX);
                camY = Math.round(camY);
            }
            worldLayer.position.set(camX, camY);
            syncRemoteLogos({ zoom: zoom, screenW: w, screenH: h });

            // Cull chunk sprites that are fully outside the viewport.
            var px = chunkPixelSize();
            var halfW = (w / zoom) / 2;
            var halfH = (h / zoom) / 2;
            chunkSprites.forEach(function (record) {
                var sx = record.sprite.x;
                var sy = record.sprite.y;
                record.sprite.visible = !(sx + px < worldX - halfW || sx > worldX + halfW ||
                    sy + px < worldY - halfH || sy > worldY + halfH);
            });

            overheadSprites.forEach(function (record) {
                var sx = record.sprite.x;
                var sy = record.sprite.y;
                record.sprite.visible = !(sx + px < worldX - halfW || sx > worldX + halfW ||
                    sy + px < worldY - halfH || sy > worldY + halfH);
            });

            app.renderer.render(app.stage);
            lastX = worldX;
            lastY = worldY;
            lastZoom = zoom;
            dirty = false;
            return true;
        } catch (e) {
            if (window.AARGON_PIXI_DEBUG) console.error('[AargonPixiWorld] frame error', e);
            fail(e && e.message ? e.message : e);
            return false;
        }
    }

    var api = {
        version: 'phase3-overhead-1',
        get ready() { return ready; },
        get propsReady() { return propsReady; },
        get entitiesReady() { return entitiesReady; },
        get overheadReady() { return overheadReady; },
        get basesReady() { return basesReady; },
        get companionsReady() { return companionsReady; },
        get fxReady() { return fxReady; },
        get fxRuntimeParticles() {
            return (window.AargonFxRuntime && fxRuntimeLayer) ? window.AargonFxRuntime.count(fxRuntimeLayer) : 0;
        },
        spawnFx: function (effect, x, y, opts) {
            if (!fxRuntimeLayer || !window.AargonFxRuntime || !effect) return 0;
            return window.AargonFxRuntime.spawn(fxRuntimeLayer, effect, x, y, opts || {});
        },
        playWeaponFx: function (weaponId, action, x, y, opts) {
            if (!fxRuntimeLayer || !window.AargonFxRuntime) return false;
            var rt = window.AargonFxRuntime;
            var options = opts || {};
            var timelineFn = rt.resolveActionTimeline || rt.resolveTimeline;
            var events = typeof timelineFn === 'function'
                ? timelineFn.call(rt, weaponId, action, options)
                : rt.resolveAction(weaponId, action, options);
            if (!events.length) return false;
            for (var i = 0; i < events.length; i++) {
                (function (ev) {
                    var run = function () {
                        if (!window.AargonFxRuntime) return;
                        if (ev.kind === 'sound') {
                            window.AargonFxRuntime.playSoundEvent(weaponId, ev, options);
                            return;
                        }
                        if (!fxRuntimeLayer || !ev.effect) return;
                        var sx = Number(x) || 0;
                        var sy = Number(y) || 0;
                        // Player-attached FX: resolve the effect's anchor
                        // (per-weapon FX override -> built-in weapon point -> default).
                        if (options.useAnchors !== false && typeof rt.resolveAnchor === 'function') {
                            var anchorName = ev.effect.anchor || 'weaponTip';
                            var anchor = rt.resolveAnchor(weaponId, anchorName, {
                                dir: options.dir,
                                angle: options.angle,
                                fallbackWeaponId: options.fallbackWeaponId
                            });
                            if (anchor) {
                                sx += Number(anchor.x) || 0;
                                sy += Number(anchor.y) || 0;
                            }
                        }
                        var spawnOpts = Object.assign({}, options, { weaponId: weaponId });
                        if (ev.track === 'trail' && typeof window.AargonFxRuntime.spawnTrail === 'function') {
                            window.AargonFxRuntime.spawnTrail(fxRuntimeLayer, ev.effect, sx, sy, spawnOpts);
                        } else {
                            window.AargonFxRuntime.spawn(fxRuntimeLayer, ev.effect, sx, sy, spawnOpts);
                        }
                    };
                    if (ev.delayMs > 0) setTimeout(run, ev.delayMs);
                    else run();
                })(events[i]);
            }
            return true;
        },
        get weatherReady() { return weatherReady; },
        get labelsReady() { return labelsReady; },
        get shopsReady() { return shopsReady; },
        get canCutover() {
            return !!(ready && !failed && entityMode && propsReady && entitiesReady &&
                overheadReady && basesReady && companionsReady && fxReady && weatherReady &&
                labelsReady && shopsReady);
        },
        get entityMode() { return entityMode; },
        get failed() { return failed; },
        setEditorMode: setEditorMode,
        renderFrame: renderFrame,
        renderIcon: renderIcon,
        getStats: function () {
            return {
                ready: ready,
                propsReady: propsReady,
                entitiesReady: entitiesReady,
                overheadReady: overheadReady,
                basesReady: basesReady,
                companionsReady: companionsReady,
                fxReady: fxReady,
                weatherReady: weatherReady,
                labelsReady: labelsReady,
                shopsReady: shopsReady,
                entityMode: entityMode,
                failed: failed,
                chunks: chunkSprites.size,
                overheadChunks: overheadSprites.size,
                groundItems: groundItemSprites.size,
                entities: entityRecords.size,
                companions: companionRecords.size,
                bases: baseRecords.size,
                worldX: lastX,
                worldY: lastY,
                layerX: worldLayer ? worldLayer.position.x : 0,
                layerY: worldLayer ? worldLayer.position.y : 0,
                zoom: lastZoom,
                width: lastW,
                height: lastH,
                resolution: lastRes
            };
        },
        debugTileSprite: function (l, gx, gy) {
            if (!tilemapLayers || !tilemapLayers[l]) return null;
            var st = tilemapLayers[l];
            var sp = st.used.get(gx + ',' + gy);
            if (!sp) return null;
            return {
                layer: l, gx: gx, gy: gy,
                visible: sp.visible, alpha: sp.alpha, z: sp.zIndex, x: sp.x, y: sp.y, w: sp.width, h: sp.height,
                parentIsRow: !!(sp.parent && sp.parent.parent === tilemapYSortLayer),
                parentIsBridgeAbove: !!(sp.parent && sp.parent === bridgeAboveLayer),
                parentZ: sp.parent ? sp.parent.zIndex : null,
                parentVisible: sp.parent ? sp.parent.visible : null,
                parentAlpha: sp.parent ? sp.parent.alpha : null,
                parentCount: sp.parent && sp.parent.children ? sp.parent.children.length : null
            };
        },
        debugYSort: function () {
            var ents = [];
            var comps = [];
            var parentNameOf = function (ep) {
                var parentName = ep === tilemapYSortLayer ? 'ysort' : (ep === entityLayer ? 'entityLayer' : (ep === companionLayer ? 'companionLayer' : 'other'));
                if (tilemapUnderBridgeContainers) {
                    var ui = tilemapUnderBridgeContainers.indexOf(ep);
                    if (ui !== -1) parentName = 'underBridge' + ui;
                }
                return parentName;
            };
            entityRecords.forEach(function (rec, key) {
                ents.push({
                    key: key,
                    local: rec.isLocal,
                    visible: rec.container.visible,
                    parent: parentNameOf(rec.container.parent),
                    z: rec.container.zIndex,
                    x: rec.container.x,
                    y: rec.container.y,
                    sortBaseY: rec.sortBaseY,
                    bodyVisible: rec.body.visible,
                    bodyTex: !!rec.body.texture,
                    headVisible: rec.head.visible,
                    headTex: !!rec.head.texture
                });
            });
            companionRecords.forEach(function (rec, key) {
                comps.push({
                    key: key,
                    parent: parentNameOf(rec.sprite.parent),
                    visible: rec.sprite.visible,
                    x: rec.sprite.x,
                    y: rec.sprite.y,
                    underZones: Array.isArray(rec.underBridgeZones) ? rec.underBridgeZones.slice() : []
                });
            });
            return {
                ysortMode: tilemapYSortMode,
                layerChildren: tilemapYSortLayer ? tilemapYSortLayer.children.length : -1,
                layerVisible: tilemapYSortLayer ? tilemapYSortLayer.visible : null,
                layerAlpha: tilemapYSortLayer ? tilemapYSortLayer.alpha : null,
                layerParent: tilemapYSortLayer && tilemapYSortLayer.parent ? (tilemapYSortLayer.parent === worldLayer ? 'worldLayer' : 'other') : null,
                worldChildren: worldLayer ? worldLayer.children.map(function (c) {
                    var name = c === tilemapYSortLayer ? 'ysort' : c === entityLayer ? 'entities' : c === overheadLayer ? 'overhead' : c === chunkLayer ? 'chunk' : c === companionLayer ? 'companions' : c === labelLayer ? 'labels' : c === shopLayer ? 'shops' : c === groundItemLayer ? 'ground' : c === holeLayer ? 'holes' : c === projectileLayer ? 'projectiles' : c === baseLayer ? 'bases' : c === fxTopLayer ? 'fxTop' : c === damageLayer ? 'damage' : c === editorOverlayLayer ? 'editor' : c === bridgeAboveLayer ? 'bridgeAbove' : 'other';
                    return name + ':' + (c.visible ? 'v' : 'h');
                }) : null,
                companions: comps,
                entities: ents
            };
        },
        debugChunkWarm: function () {
            return {
                queued: warmQueue.length,
                warmed: warmedCount,
                filter: lastFilterMode,
                initSource: !!(app && app.renderer && app.renderer.texture && typeof app.renderer.texture.initSource === 'function')
            };
        },
        debugTilemap: function () {
            var floorSprites = 0, overheadSprites = 0, floorPool = 0, overheadPool = 0;
            var floorVisible = 0, overheadVisible = 0;
            var ySortRows = 0, ySortTiles = 0;
            var bridgeActive = 0;
            bridgeSpriteFx.forEach(function (entry, sprite) {
                if (sprite && sprite.alpha !== 1) bridgeActive++;
            });
            if (tilemapLayers) {
                for (var l = 0; l < 16; l++) {
                    var st = tilemapLayers[l];
                    var n = st.used.size;
                    var p = n + st.free.length;
                    if (l < 8) { floorSprites += n; floorPool += p; }
                    else { overheadSprites += n; overheadPool += p; }
                    if (st.rows) ySortRows += st.rows.size;
                    st.used.forEach(function (sprite) {
                        if (sprite.parent && sprite.parent._tileRowKey !== undefined) ySortTiles++;
                        if (!sprite.visible) return;
                        if (l < 8) floorVisible++; else overheadVisible++;
                    });
                }
            }
            return {
                enabled: !!window.AargonTilemapFloor,
                floorSprites: floorSprites,
                overheadSprites: overheadSprites,
                floorVisible: floorVisible,
                overheadVisible: overheadVisible,
                floorPool: floorPool,
                overheadPool: overheadPool,
                tileTextures: tileTextureCache.size,
                tilesetTextures: tilesetTextureCache.size,
                builds: tilemapBuilds,
                fullBuilds: tilemapFullBuilds,
                queue: tilemapAddQueue.length,
                sig: lastTilemapSig,
                filter: lastFilterMode,
                ySort: tilemapYSortMode,
                ySortRows: ySortRows,
                ySortTiles: ySortTiles,
                bridgeDimmed: bridgeActive,
                bridgeFx: bridgeSpriteFx.size
            };
        }
    };

    window.AargonPixiWorld = api;

    async function init() {
        if (loading || failed) return;
        loading = true;
        try {
            await loadPixi();

            var w = window.innerWidth;
            var h = window.innerHeight;
            var resolution = Math.max(0.5, (window.devicePixelRatio || 1) * (window.dynamicRenderScale || 1));

            app = new PIXI.Application();
            await app.init({
                width: w,
                height: h,
                backgroundAlpha: 0,
                antialias: false,
                autoDensity: true,
                resolution: resolution,
                powerPreference: 'high-performance',
                preference: 'webgl',
                autoStart: false,
                resizeTo: null
            });

            var cv = app.canvas;
            cv.id = 'pixi-world-canvas';
            cv.style.imageRendering = 'pixelated';
            cv.addEventListener('webglcontextlost', function (event) {
                if (event) event.preventDefault();
                fail('WebGL context lost');
            });

            // Insert immediately before the game canvas so the existing DOM
            // order keeps the Canvas2D layer (entities) above the Pixi floor.
            var gameCanvas = document.getElementById('gameCanvas');
            if (gameCanvas && gameCanvas.parentNode) {
                gameCanvas.parentNode.insertBefore(cv, gameCanvas);
            } else {
                document.body.appendChild(cv);
            }
            window.dispatchEvent(new CustomEvent('aargon:pixi-ready', { detail: cv }));

            worldLayer = new PIXI.Container();
            chunkLayer = new PIXI.Container();
            shopLayer = new PIXI.Container();
            groundItemLayer = new PIXI.Container();
            holeLayer = new PIXI.Container();
            tilemapYSortLayer = new PIXI.Container();
            tilemapYSortLayer.sortableChildren = true;
            entityLayer = new PIXI.Container();
            entityLayer.sortableChildren = true;
            companionLayer = new PIXI.Container();
            bridgeAboveLayer = new PIXI.Container();
            projectileLayer = new PIXI.Container();
            guideGlowGraphics = new PIXI.Graphics();
            fxGraphics = new PIXI.Graphics();
            soccerBallSprite = new PIXI.Sprite();
            soccerBallSprite.anchor.set(0.5);
            soccerBallSprite.visible = false;
            soccerFallbackGraphics = new PIXI.Graphics();
            soccerFallbackGraphics.visible = false;
            projectileLayer.addChild(guideGlowGraphics, fxGraphics, soccerBallSprite, soccerFallbackGraphics);
            overheadLayer = new PIXI.Container();
            baseLayer = new PIXI.Container();
            fxTopLayer = new PIXI.Container();
            localMuzzleGraphics = new PIXI.Graphics();
            sparkGraphics = new PIXI.Graphics();
            dustGraphics = new PIXI.Graphics();
            fxTopLayer.addChild(localMuzzleGraphics, sparkGraphics, dustGraphics);
            fxRuntimeLayer = new PIXI.Container();
            fxTopLayer.addChild(fxRuntimeLayer);
            labelLayer = new PIXI.Container();
            labelLayer.sortableChildren = true;
            damageLayer = new PIXI.Container();
            holeGraphics = new PIXI.Graphics();
            holeLayer.addChild(holeGraphics);

            // Editor overlays live in the same Pixi world so editing can use a
            // single visible canvas. They are hidden outside editMode.
            editorOverlayLayer = new PIXI.Container();
            editorOverlayLayer.visible = false;
            editorZoneGraphics = new PIXI.Graphics();
            editorCollisionGraphics = new PIXI.Graphics();
            editorLogicGraphics = new PIXI.Graphics();
            editorSelectionGraphics = new PIXI.Graphics();
            editorGhostLayer = new PIXI.Container();
            editorHoverGraphics = new PIXI.Graphics();
            editorGridGraphics = new PIXI.Graphics();
            editorBaseHitboxGraphics = new PIXI.Graphics();
            editorZoneLabelLayer = new PIXI.Container();
            editorOverlayLayer.addChild(
                editorZoneGraphics,
                editorCollisionGraphics,
                editorLogicGraphics,
                editorSelectionGraphics,
                editorGhostLayer,
                editorHoverGraphics,
                editorGridGraphics,
                editorBaseHitboxGraphics,
                editorZoneLabelLayer
            );

            worldLayer.addChild(chunkLayer, shopLayer, groundItemLayer, holeLayer, tilemapYSortLayer, companionLayer, entityLayer, bridgeAboveLayer, projectileLayer, overheadLayer, baseLayer, fxTopLayer, labelLayer, damageLayer, editorOverlayLayer);
            app.stage.addChild(worldLayer);

            // Remote squad logos cannot become WebGL textures without CORS.
            // Display only those logos as DOM images above the Pixi canvas.
            remoteLogoLayer = document.createElement('div');
            remoteLogoLayer.id = 'pixi-squad-logos';
            remoteLogoLayer.style.position = 'fixed';
            remoteLogoLayer.style.inset = '0';
            remoteLogoLayer.style.pointerEvents = 'none';
            remoteLogoLayer.style.overflow = 'hidden';
            remoteLogoLayer.style.zIndex = '1';
            document.body.appendChild(remoteLogoLayer);

            weatherLayer = new PIXI.Container();
            rainGraphics = new PIXI.Graphics();
            weatherLayer.addChild(rainGraphics);
            app.stage.addChild(weatherLayer);

            lastW = w;
            lastH = h;
            lastRes = resolution;

            console.info('[AargonPixiWorld] initialized at ' + w + 'x' + h + ' @' + resolution.toFixed(2) + 'x');
        } catch (e) {
            fail(e && e.message ? e.message : e);
        } finally {
            loading = false;
        }
    }

    init();
})();
