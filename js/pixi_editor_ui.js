// =========================================================
// AARGON PIXI EDITOR UI
// Large interactive editor surfaces (tile palette / spritesheet) are
// displayed as CSS images with DOM overlays. This avoids Canvas2D and
// also avoids allocating huge WebGL render textures.
// =========================================================
(function () {
    'use strict';

    var flag = window.AargonRenderer;
    if (!flag || !flag.isPixi) return;

    function ensureLayers(canvas, storageKey) {
        if (canvas[storageKey]) return canvas[storageKey];

        var wrapper = document.createElement('div');
        wrapper.style.position = 'relative';
        wrapper.style.display = 'block';
        wrapper.style.width = canvas.width + 'px';
        wrapper.style.height = canvas.height + 'px';
        wrapper.style.lineHeight = '0';

        canvas.parentNode.insertBefore(wrapper, canvas);
        wrapper.appendChild(canvas);

        canvas.style.display = 'block';
        canvas.style.imageRendering = 'pixelated';
        canvas.style.backgroundRepeat = 'no-repeat';
        canvas.style.backgroundPosition = '0 0';
        canvas.style.backgroundSize = canvas.width + 'px ' + canvas.height + 'px';

        var overlay = document.createElement('div');
        overlay.style.position = 'absolute';
        overlay.style.inset = '0';
        overlay.style.pointerEvents = 'none';
        overlay.style.overflow = 'hidden';
        wrapper.appendChild(overlay);

        var selection = document.createElement('div');
        selection.style.position = 'absolute';
        selection.style.pointerEvents = 'none';
        selection.style.boxSizing = 'border-box';
        selection.style.display = 'none';
        overlay.appendChild(selection);

        var record = {
            wrapper: wrapper,
            overlay: overlay,
            selection: selection,
            grid: null
        };
        canvas[storageKey] = record;
        return record;
    }

    function syncCanvasBox(canvas, rec) {
        rec.wrapper.style.width = canvas.width + 'px';
        rec.wrapper.style.height = canvas.height + 'px';
        canvas.style.setProperty('background-size', canvas.width + 'px ' + canvas.height + 'px', 'important');
    }

    function setBackgroundImage(canvas, img) {
        if (img && img.src) {
            canvas.style.setProperty(
                'background-image',
                'url("' + String(img.src).replace(/"/g, '\\"') + '")',
                'important'
            );
        } else {
            canvas.style.setProperty('background-image', 'none', 'important');
        }
        canvas.style.setProperty('background-repeat', 'no-repeat', 'important');
        canvas.style.setProperty('background-position', '0 0', 'important');
        canvas.style.setProperty('background-color', 'rgba(0,0,0,0.4)', 'important');
    }

    function drawPalette(canvas, img, selectStart, selectEnd, paletteTool, scaledSize) {
        if (!canvas) return false;
        var rec = ensureLayers(canvas, '__pixiPalette');
        syncCanvasBox(canvas, rec);
        setBackgroundImage(canvas, img);

        if (selectStart && selectEnd && paletteTool === 'select') {
            var minC = Math.min(selectStart.c, selectEnd.c);
            var maxC = Math.max(selectStart.c, selectEnd.c);
            var minR = Math.min(selectStart.r, selectEnd.r);
            var maxR = Math.max(selectStart.r, selectEnd.r);
            var w = (maxC - minC + 1) * scaledSize;
            var h = (maxR - minR + 1) * scaledSize;

            rec.selection.style.display = 'block';
            rec.selection.style.left = (minC * scaledSize) + 'px';
            rec.selection.style.top = (minR * scaledSize) + 'px';
            rec.selection.style.width = w + 'px';
            rec.selection.style.height = h + 'px';
            rec.selection.style.border = '2px solid #f1c40f';
            rec.selection.style.background = 'rgba(241, 196, 15, 0.3)';
        } else {
            rec.selection.style.display = 'none';
        }
        return true;
    }

    function drawSpritesheet(canvas, img, tileSize, selX, selY, selSize) {
        if (!canvas) return false;
        var rec = ensureLayers(canvas, '__pixiSpritesheet');
        syncCanvasBox(canvas, rec);
        setBackgroundImage(canvas, img);

        if (!rec.grid) {
            rec.grid = document.createElement('div');
            rec.grid.style.position = 'absolute';
            rec.grid.style.inset = '0';
            rec.grid.style.pointerEvents = 'none';
            rec.overlay.insertBefore(rec.grid, rec.selection);
        }

        var line = 'rgba(255,255,255,0.15)';
        rec.grid.style.backgroundImage =
            'linear-gradient(to right, ' + line + ' 1px, transparent 1px),' +
            'linear-gradient(to bottom, ' + line + ' 1px, transparent 1px)';
        rec.grid.style.backgroundSize = tileSize + 'px ' + tileSize + 'px';

        rec.selection.style.display = 'block';
        rec.selection.style.left = selX + 'px';
        rec.selection.style.top = selY + 'px';
        rec.selection.style.width = selSize + 'px';
        rec.selection.style.height = selSize + 'px';
        rec.selection.style.border = '3px solid #e67e22';
        rec.selection.style.background = 'rgba(230, 126, 34, 0.3)';
        return true;
    }

    window.AargonPixiEditorUI = {
        drawPalette: drawPalette,
        drawSpritesheet: drawSpritesheet
    };
})();
