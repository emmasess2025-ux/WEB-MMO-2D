// =========================================================
// AARGON PIXI ICONS
// Small UI icons/avatars rendered by the shared Pixi renderer and
// displayed as <img> elements. This avoids one WebGL context per icon.
// =========================================================
(function () {
    'use strict';

    var flag = window.AargonRenderer;
    if (!flag || !flag.isPixi) return;

    var STYLE_PROPS = [
        'width', 'height', 'minWidth', 'minHeight', 'maxWidth', 'maxHeight',
        'borderRadius', 'border', 'background', 'backgroundColor', 'boxShadow',
        'filter', 'imageRendering', 'objectFit', 'flexShrink', 'margin', 'padding'
    ];

    function copyComputedStyle(canvas, img) {
        try {
            var cs = window.getComputedStyle(canvas);
            for (var i = 0; i < STYLE_PROPS.length; i++) {
                var prop = STYLE_PROPS[i];
                if (cs[prop]) img.style[prop] = cs[prop];
            }
        } catch (e) { }
    }

    function getCanvas(target) {
        return typeof target === 'string' ? document.getElementById(target) : target;
    }

    function ensureImg(canvas) {
        if (!canvas) return null;
        if (canvas.__pixiIconImg && canvas.__pixiIconImg.parentNode) return canvas.__pixiIconImg;

        var img = document.createElement('img');
        img.className = canvas.className || '';
        img.alt = canvas.getAttribute('alt') || '';
        img.setAttribute('data-pixi-icon', '1');
        img.style.cssText = canvas.style.cssText;
        img.style.imageRendering = 'pixelated';

        var display = canvas.style.display && canvas.style.display !== 'none'
            ? canvas.style.display
            : (canvas.dataset.pixiDisplay || '');
        canvas.dataset.pixiDisplay = display;
        img.style.display = display;

        copyComputedStyle(canvas, img);

        if (!img.style.width && canvas.width) img.style.width = canvas.width + 'px';
        if (!img.style.height && canvas.height) img.style.height = canvas.height + 'px';

        canvas.style.display = 'none';
        if (canvas.parentNode) canvas.parentNode.insertBefore(img, canvas.nextSibling);
        canvas.__pixiIconImg = img;
        return img;
    }

    function syncSize(canvas, img) {
        if (canvas.style.width) img.style.width = canvas.style.width;
        else if (canvas.width) img.style.width = canvas.width + 'px';
        if (canvas.style.height) img.style.height = canvas.style.height;
        else if (canvas.height) img.style.height = canvas.height + 'px';
    }

    function set(target, spec, visible) {
        var canvas = getCanvas(target);
        if (!canvas || !window.AargonPixiWorld || !window.AargonPixiWorld.renderIcon) return false;

        var img = ensureImg(canvas);
        if (!img) return false;

        syncSize(canvas, img);

        if (visible !== undefined) {
            canvas.dataset.pixiDisplay = visible ? '' : 'none';
            img.style.display = visible ? '' : 'none';
        } else {
            img.style.display = canvas.dataset.pixiDisplay || '';
        }

        var data = window.AargonPixiWorld.renderIcon(spec);
        if (!data) return false;
        if (img.src !== data) img.src = data;
        return true;
    }

    function setVisible(target, visible) {
        var canvas = getCanvas(target);
        if (!canvas) return;
        var img = ensureImg(canvas);
        if (!img) return;
        canvas.dataset.pixiDisplay = visible ? '' : 'none';
        img.style.display = visible ? '' : 'none';
    }

    function setImg(img, spec, visible) {
        if (!img || !window.AargonPixiWorld || !window.AargonPixiWorld.renderIcon) return false;
        if (visible !== undefined) img.style.display = visible ? '' : 'none';
        var data = window.AargonPixiWorld.renderIcon(spec);
        if (!data) return false;
        if (img.src !== data) img.src = data;
        return true;
    }

    function create(spec, width, height, className, styleText) {
        var img = document.createElement('img');
        img.setAttribute('data-pixi-icon', '1');
        img.className = className || '';
        if (styleText) img.style.cssText = styleText;
        img.style.width = (width || 32) + 'px';
        img.style.height = (height || 32) + 'px';
        img.style.imageRendering = 'pixelated';

        var apply = function () {
            if (!window.AargonPixiWorld || !window.AargonPixiWorld.renderIcon) return;
            var data = window.AargonPixiWorld.renderIcon(spec);
            if (data) img.src = data;
        };

        apply();
        if (!img.src && spec && spec.img && spec.img.addEventListener) {
            spec.img.addEventListener('load', apply, { once: true });
        }
        return img;
    }

    window.AargonPixiIcons = {
        set: set,
        setImg: setImg,
        setVisible: setVisible,
        create: create
    };
})();
