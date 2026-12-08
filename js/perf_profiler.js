// =========================================================
// AARGON RENDER PROFILER (opt-in)
// ?perf=1  or  AargonPerf.enable()
// Measures coarse render sections only. No-op when disabled.
// =========================================================
(function () {
    'use strict';

    var params = new URLSearchParams(window.location.search);
    var requested = params.get('perf');
    var enabled = requested === '1' || requested === 'true';

    var panel = null;
    var frameStart = 0;
    var lastUi = 0;
    var frames = 0;
    var fpsFrames = 0;
    var fpsStart = 0;
    var sections = {};
    var counts = {};

    var api = {
        version: '1.0',
        enabled: false,
        begin: function (name) {
            if (!enabled) return;
            api._t[name] = performance.now();
        },
        end: function (name) {
            if (!enabled) return;
            var t = api._t[name];
            if (t === undefined) return;
            sections[name] = (sections[name] || 0) + (performance.now() - t);
            api._t[name] = undefined;
        },
        startFrame: function () {
            if (!enabled) return;
            frameStart = performance.now();
            fpsFrames++;
            if (!fpsStart) fpsStart = frameStart;
        },
        endFrame: function () {
            if (!enabled) return;
            frames++;
            var now = performance.now();
            sections.frame = (sections.frame || 0) + (now - frameStart);
            if (now - lastUi >= 500) {
                render(now);
            }
        },
        count: function (name, amount) {
            if (!enabled) return;
            counts[name] = (counts[name] || 0) + (amount === undefined ? 1 : amount);
        },
        enable: function () { enabled = true; api.enabled = true; ensurePanel(); updatePanel(); return true; },
        disable: function () { enabled = false; api.enabled = false; if (panel) panel.style.display = 'none'; return false; },
        toggle: function () { return enabled ? api.disable() : api.enable(); },
        _t: {}
    };

    function safe(fn, fallback) {
        try { return fn(); } catch (e) { return fallback; }
    }

    function avg(name) {
        return frames > 0 ? (sections[name] || 0) / frames : 0;
    }

    function fmt(n) {
        return (Math.round(n * 10) / 10).toFixed(1);
    }

    function ensurePanel() {
        if (panel) { panel.style.display = 'block'; return; }
        panel = document.createElement('div');
        panel.id = 'aargon-perf-panel';
        panel.style.cssText = [
            'position:fixed',
            'top:max(8px,env(safe-area-inset-top))',
            'left:50%',
            'transform:translateX(-50%)',
            'z-index:10000',
            'pointer-events:none',
            'min-width:230px',
            'max-width:94vw',
            'padding:8px 10px',
            'background:rgba(4,10,14,0.88)',
            'border:1px solid rgba(126,249,255,0.35)',
            'border-radius:8px',
            'color:#dff8ff',
            'font:10px/1.38 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace',
            'white-space:pre',
            'text-shadow:1px 1px 0 #000',
            'backdrop-filter:blur(8px)',
            '-webkit-backdrop-filter:blur(8px)'
        ].join(';');
        document.body.appendChild(panel);
    }

    function render(now) {
        var elapsed = now - lastUi;
        if (elapsed < 1) elapsed = 1;
        var fps = Math.round((fpsFrames * 1000) / elapsed);
        var frameMs = avg('frame');
        var pixi = window.AargonPixiWorld;
        var mode = window.AargonRenderer && window.AargonRenderer.isPixi
            ? (pixi && pixi.ready ? ('PIXI' + (pixi.entitiesReady ? '+E' : '')) : (pixi && pixi.failed ? '2D!' : 'PIXI...'))
            : '2D';
        var pixiStats = safe(function () { return pixi.getStats(); }, { chunks: 0 });
        var players = safe(function () { return 1 + Object.keys(otherPlayers).length; }, 1);
        var bullets = safe(function () { return projectiles.filter(function (p) { return p.active; }).length; }, 0);
        var sparks = safe(function () { return hitSparks.filter(function (p) { return p.active; }).length; }, 0);
        var rain = safe(function () { return window.rainParticles.filter(function (p) { return p.active; }).length; }, 0);
        var chunks = safe(function () { return floorChunks.size; }, 0);
        var zoom = safe(function () { return zoomLevel; }, 0);
        var scale = safe(function () { return dynamicRenderScale; }, 0);
        var dpr = window.devicePixelRatio || 1;
        var renderFactor = dpr * scale;
        var bakes = Math.round(((counts.chunkBake || 0) * 1000) / elapsed);

        var lines = [];
        lines.push('AARGON PERF · ' + mode + ' · ' + fps + ' FPS');
        lines.push('Frame ' + fmt(frameMs) + ' ms · Logic ' + fmt(avg('logic')) + ' ms');
        lines.push('Pixi ' + fmt(avg('pixi')) + ' ms · Canvas ' + fmt(avg('render')) + ' ms');
        lines.push(' Floor ' + fmt(avg('floor')) + ' · World ' + fmt(avg('world')));
        lines.push(' Overhead ' + fmt(avg('overhead')) + ' · FX ' + fmt(avg('fx')));
        lines.push(' Chunks ' + chunks + ' · Bakes ' + bakes + '/s · Pixi ' + pixiStats.chunks);
        lines.push(' Players ' + players + ' · Bullets ' + bullets + ' · Sparks ' + sparks);
        lines.push(' Rain ' + rain + ' · Zoom ' + fmt(zoom) + ' · Scale ' + Number(scale).toFixed(2));
        lines.push(' DPR ' + Number(dpr).toFixed(2) + ' · Render ' + Number(renderFactor).toFixed(2) + 'x');
        panel.textContent = lines.join('\n');

        frames = 0;
        fpsFrames = 0;
        fpsStart = now;
        lastUi = now;
        sections = {};
        counts = {};
    }

    api.enabled = enabled;
    window.AargonPerf = api;

    if (enabled) {
        ensurePanel();
        lastUi = performance.now();
        fpsStart = lastUi;
        console.info('[AargonPerf] enabled');
    }
})();
