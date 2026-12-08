// =========================================================
// AARGON RENDERER FLAG (Pixi-only)
// The game and editor now run on PixiJS by default and only.
// There is no longer a ?renderer=canvas or ?editor=canvas switch.
// Canvas2D is kept only for offscreen texture bakes (chunks, icons).
// =========================================================
(function () {
    'use strict';

    // Remove old persisted renderer choices from previous test builds.
    try { localStorage.removeItem('aargon_renderer'); } catch (e) { }

    function applyDataset() {
        if (document.documentElement) document.documentElement.dataset.renderer = 'pixi';
        if (document.body) document.body.dataset.renderer = 'pixi';
    }

    var api = {
        version: 'pixi-only-1',
        mode: 'pixi',
        isPixi: true,
        isCanvas: false,
        entityMode: 'pixi',
        isPixiEntities: true,
        cutover: true,
        editorPixi: true,
        fromUrl: false,
        setMode: function () { return false; }
    };

    window.AargonRenderer = api;
    applyDataset();

    try {
        console.info('[AargonRenderer] Pixi-only mode, version=' + api.version);
    } catch (e) { }
})();
