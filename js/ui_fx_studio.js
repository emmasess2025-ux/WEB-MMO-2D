// =========================================================
// AARGON FX STUDIO — visual shell
// Ownership model: shared library vs per-weapon effects.
// The particle runtime / Mongo persistence connect in the next phase.
// =========================================================
(function () {
    'use strict';

    var root = document.getElementById('fx-studio');
    if (!root) return;

    // PIXI is loaded dynamically by pixi_world.js; keep a local reference
    // so strict mode never reads an undeclared global.
    var PIXI = window.PIXI || null;

    var WEAPON = {
        id: 'ar_pistol',
        name: 'Pistola',
        palette: {
            primary: '#b06cff',
            accent: '#ffffff'
        }
    };

    // Shared, reusable base effects (the library).
    var library = [
        {
            id: 'muzzle_pistol_fire',
            name: 'Muzzle Pistol Fire',
            type: 'Weapon / Muzzle',
            anchor: 'weaponTip',
            texture: 'fx_spark_01',
            blend: 'add',
            burst: 8,
            life: '0.15 – 0.35',
            speed: '120 – 260',
            gravity: 0,
            color: '#ffffff → #ffb347'
        },
        {
            id: 'hit_spark_small',
            name: 'Hit Spark Small',
            type: 'Impact',
            anchor: 'weaponTip',
            texture: 'fx_spark_01',
            blend: 'add',
            burst: 6,
            life: '0.10 – 0.25',
            speed: '80 – 180',
            gravity: 0,
            color: '#ffffff → #ffd166'
        },
        {
            id: 'footstep_dust',
            name: 'Footstep Dust',
            type: 'Movement',
            anchor: 'feet',
            texture: 'fx_smoke_01',
            blend: 'normal',
            burst: 4,
            life: '0.25 – 0.55',
            speed: '20 – 60',
            gravity: -4,
            color: '#bdc3c7 → #7f8c8d'
        },
        {
            id: 'slash_arc_fire',
            name: 'Slash Arc Fire',
            type: 'Melee',
            anchor: 'weaponTip',
            texture: 'fx_slash_01',
            blend: 'add',
            burst: 1,
            life: '0.12 – 0.22',
            speed: '0 – 0',
            gravity: 0,
            color: '#ffb347 → #e74c3c'
        },
        {
            id: 'reload_smoke_small',
            name: 'Reload Smoke Small',
            type: 'Weapon / Reload',
            anchor: 'hand',
            texture: 'fx_smoke_01',
            blend: 'normal',
            burst: 10,
            life: '0.40 – 0.90',
            speed: '10 – 40',
            gravity: -6,
            color: '#bdc3c7 → #555555'
        }
    ];
    library.forEach(function (effect) { effect.shared = true; });

    // Effects owned by this weapon: full config, independent from the library.
    var weaponEffects = [
        {
            id: 'wfx_pistol_muzzle',
            name: 'Muzzle Pistol',
            baseId: 'muzzle_pistol_fire',
            type: 'Weapon / Muzzle',
            anchor: 'weaponTip',
            texture: 'fx_spark_01',
            blend: 'add',
            burst: 10,
            life: '0.12 – 0.30',
            speed: '140 – 300',
            gravity: 0,
            color: '$primary → $accent',
            shared: false
        },
        {
            id: 'wfx_pistol_reload',
            name: 'Reload Pistol',
            baseId: 'reload_smoke_small',
            type: 'Weapon / Reload',
            anchor: 'hand',
            texture: 'fx_smoke_01',
            blend: 'normal',
            burst: 12,
            life: '0.35 – 0.80',
            speed: '12 – 45',
            gravity: -5,
            color: '$accent → #7f8c8d',
            shared: false
        }
    ];

    // Clips = one timeline per state. Events point to a shared preset or an owned effect.
    var clips = [
        { id: 'idle', name: 'Idle', frames: 8, fps: 12, events: [] },
        {
            id: 'walk', name: 'Walk Armed', frames: 8, fps: 12, events: [
                { frame: 0, label: 'Footstep', track: 'sound' },
                { frame: 4, label: 'Footstep', track: 'sound' }
            ]
        },
        {
            id: 'run', name: 'Run Armed', frames: 8, fps: 16, events: [
                { frame: 0, label: 'Step', track: 'sound' },
                { frame: 2, label: 'Dust', track: 'emitter', effectId: 'footstep_dust' },
                { frame: 4, label: 'Step', track: 'sound' },
                { frame: 6, label: 'Dust', track: 'emitter', effectId: 'footstep_dust' }
            ]
        },
        { id: 'aim', name: 'Aim', frames: 4, fps: 12, events: [] },
        {
            id: 'shoot', name: 'Shoot', frames: 6, fps: 14, events: [
                { frame: 0, label: 'Shoot', track: 'emitter', effectId: 'wfx_pistol_muzzle' },
                { frame: 2, label: 'Casing', track: 'trail' },
                { frame: 4, label: 'Smoke', track: 'emitter', effectId: 'wfx_pistol_reload' }
            ]
        },
        {
            id: 'reload', name: 'Reload', frames: 12, fps: 10, events: [
                { frame: 1, label: 'Smoke', track: 'emitter', effectId: 'wfx_pistol_reload' },
                { frame: 8, label: 'Click', track: 'sound' }
            ]
        },
        {
            id: 'melee', name: 'Melee Combo', frames: 12, fps: 16, events: [
                { frame: 0, label: 'Slash 1', track: 'emitter', effectId: 'slash_arc_fire' },
                { frame: 3, label: 'Hit', track: 'emitter', effectId: 'hit_spark_small' },
                { frame: 7, label: 'Slash 2', track: 'emitter', effectId: 'slash_arc_fire' }
            ]
        },
        {
            id: 'hit', name: 'Hit Reaction', frames: 4, fps: 12, events: [
                { frame: 0, label: 'Impact', track: 'emitter', effectId: 'hit_spark_small' }
            ]
        },
        { id: 'death', name: 'Death', frames: 10, fps: 10, events: [] },
        {
            id: 'emote_dance', name: 'Emote: Dance', frames: 24, fps: 12, events: [
                { frame: 0, label: 'Start', track: 'emitter' },
                { frame: 8, label: 'Aura', track: 'trail' },
                { frame: 20, label: 'End', track: 'emitter' }
            ]
        }
    ];

    var currentClip = clips.find(function (clip) { return clip.id === 'shoot'; }) || clips[0];
    var markers = currentClip.events;
    var TOTAL_FRAMES = currentClip.frames;

    // Rows = weapon families. Cells = inherited / override / empty + clip id.
    var stanceMatrix = {
        columns: [
            { key: 'idle', label: 'Idle' },
            { key: 'walk', label: 'Walk' },
            { key: 'run', label: 'Run' },
            { key: 'aim', label: 'Aim' },
            { key: 'shoot', label: 'Shoot' },
            { key: 'reload', label: 'Reload' },
            { key: 'melee', label: 'Melee' },
            { key: 'hit', label: 'Hit' },
            { key: 'death', label: 'Death' },
            { key: 'emote', label: 'Emote' }
        ],
        rows: [
            {
                name: 'Pistola', cells: {
                    idle: ['inherited', 'idle'], walk: ['inherited', 'walk'], run: ['inherited', 'run'],
                    aim: ['override', 'aim'], shoot: ['override', 'shoot'], reload: ['override', 'reload'],
                    melee: ['inherited', 'melee'], hit: ['inherited', 'hit'], death: ['inherited', 'death'],
                    emote: ['empty', null]
                }
            },
            {
                name: 'Rifle', cells: {
                    idle: ['inherited', 'idle'], walk: ['inherited', 'walk'], run: ['inherited', 'run'],
                    aim: ['override', 'aim'], shoot: ['override', 'shoot'], reload: ['override', 'reload'],
                    melee: ['inherited', 'melee'], hit: ['inherited', 'hit'], death: ['inherited', 'death'],
                    emote: ['empty', null]
                }
            },
            {
                name: 'Escopeta', cells: {
                    idle: ['inherited', 'idle'], walk: ['inherited', 'walk'], run: ['inherited', 'run'],
                    aim: ['override', 'aim'], shoot: ['override', 'shoot'], reload: ['override', 'reload'],
                    melee: ['inherited', 'melee'], hit: ['inherited', 'hit'], death: ['inherited', 'death'],
                    emote: ['empty', null]
                }
            },
            {
                name: 'Espada', cells: {
                    idle: ['override', 'idle'], walk: ['inherited', 'walk'], run: ['inherited', 'run'],
                    aim: ['empty', null], shoot: ['empty', null], reload: ['empty', null],
                    melee: ['override', 'melee'], hit: ['inherited', 'hit'], death: ['inherited', 'death'],
                    emote: ['empty', null]
                }
            },
            {
                name: 'Daga', cells: {
                    idle: ['override', 'idle'], walk: ['inherited', 'walk'], run: ['inherited', 'run'],
                    aim: ['empty', null], shoot: ['empty', null], reload: ['empty', null],
                    melee: ['override', 'melee'], hit: ['inherited', 'hit'], death: ['inherited', 'death'],
                    emote: ['empty', null]
                }
            },
            {
                name: 'Bastón', cells: {
                    idle: ['inherited', 'idle'], walk: ['inherited', 'walk'], run: ['inherited', 'run'],
                    aim: ['override', 'aim'], shoot: ['override', 'shoot'], reload: ['empty', null],
                    melee: ['override', 'melee'], hit: ['inherited', 'hit'], death: ['inherited', 'death'],
                    emote: ['empty', null]
                }
            },
            {
                name: 'Emote', cells: {
                    idle: ['empty', null], walk: ['empty', null], run: ['empty', null],
                    aim: ['empty', null], shoot: ['empty', null], reload: ['empty', null],
                    melee: ['empty', null], hit: ['empty', null], death: ['empty', null],
                    emote: ['override', 'emote_dance']
                }
            }
        ]
    };

    var selectedEffect = null;
    var selectedMarker = null;
    var currentFrame = 0;
    var playing = false;
    var loop = true;
    var speed = 1;
    var lastTime = 0;
    var rafId = 0;

    var libraryList = document.getElementById('fx-library-list');
    var weaponList = document.getElementById('fx-weapon-list');
    var ownedCount = document.getElementById('fx-owned-count');
    var ruler = document.getElementById('fx-ruler');
    var playhead = document.getElementById('fx-playhead');
    var frameLabel = document.getElementById('fx-frame-label');
    var timelineStatus = document.getElementById('fx-timeline-status');
    var playBtn = document.getElementById('fx-play');
    var loopBtn = document.getElementById('fx-loop');
    var slowBtn = document.getElementById('fx-slow');
    var gizmosBtn = document.getElementById('fx-gizmos');
    var saveBtn = document.getElementById('fx-save');
    var testBtn = document.getElementById('fx-test');
    var closeBtn = document.getElementById('fx-close');
    var clipSelect = document.getElementById('fx-clip-select');
    var clipMeta = document.getElementById('fx-clip-meta');
    var matrixPanel = document.getElementById('fx-matrix-panel');
    var matrixBackdrop = document.getElementById('fx-matrix-backdrop');
    var matrixTable = document.getElementById('fx-matrix-table');
    var openMatrixBtn = document.getElementById('fx-open-matrix');
    var closeMatrixBtn = document.getElementById('fx-close-matrix');
    var countEvents = document.getElementById('fx-count-events');
    var countEmitters = document.getElementById('fx-count-emitters');
    var countTrails = document.getElementById('fx-count-trails');
    var effectBadge = document.getElementById('fx-effect-badge');
    var effectOwner = document.getElementById('fx-effect-owner');
    var effectBase = document.getElementById('fx-inspector-base');
    var effectNote = document.getElementById('fx-inspector-note');
    var duplicateBtn = document.getElementById('fx-duplicate');
    var assignBtn = document.getElementById('fx-assign');
    var testEffectBtn = document.getElementById('fx-test-effect');
    var assignTarget = document.getElementById('fx-assign-target');
    var markerEffectLine = document.getElementById('fx-marker-effect');
    var palettePrimary = document.getElementById('fx-palette-primary');
    var paletteAccent = document.getElementById('fx-palette-accent');
    var usePaletteBtn = document.getElementById('fx-use-palette');

    var inspector = {
        name: document.getElementById('fx-inspector-name'),
        anchor: document.getElementById('fx-inspector-anchor'),
        texture: document.getElementById('fx-inspector-texture'),
        blend: document.getElementById('fx-inspector-blend'),
        burst: document.getElementById('fx-inspector-burst'),
        gravity: document.getElementById('fx-inspector-gravity'),
        life: document.getElementById('fx-inspector-life'),
        speed: document.getElementById('fx-inspector-speed'),
        color: document.getElementById('fx-inspector-color')
    };

    function allEffects() {
        return library.concat(weaponEffects);
    }

    function findEffect(id) {
        return allEffects().find(function (effect) { return effect.id === id; }) || null;
    }

    function isOwn(effect) {
        return !!effect && effect.shared === false;
    }

    function resolveColor(value) {
        return String(value)
            .replace(/\$primary/g, WEAPON.palette.primary)
            .replace(/\$accent/g, WEAPON.palette.accent);
    }

    // =====================================================
    // Pixi preview runtime
    // A small, real particle burst inside the FX preview.
    // It is still not the in-world weapon emitter.
    // =====================================================
    var studioOpen = false;
    var previewApp = null;
    var previewLayer = null;
    var previewInitPromise = null;
    var previewTexture = null;
    var previewResizeHandler = null;
    var previewParticles = [];
    var previewPixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    var ANCHOR_POINTS = {
        head: [0.50, 0.36],
        hand: [0.54, 0.50],
        weaponTip: [0.69, 0.50],
        feet: [0.50, 0.63],
        root: [0.50, 0.57]
    };

    function loadPixiForPreview() {
        if (window.PIXI) {
            PIXI = window.PIXI;
            return Promise.resolve(PIXI);
        }
        return new Promise(function (resolve, reject) {
            var script = document.createElement('script');
            script.src = 'js/vendor/pixi.min.js?v=8';
            script.async = true;
            script.onload = function () {
                if (window.PIXI) {
                    PIXI = window.PIXI;
                    resolve(PIXI);
                } else {
                    reject(new Error('PIXI cargó sin global'));
                }
            };
            script.onerror = function () { reject(new Error('No se pudo cargar Pixi')); };
            document.head.appendChild(script);
        });
    }

    function makeFxTexture() {
        if (previewTexture) return previewTexture;
        var size = 64;
        var canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        var ctx = canvas.getContext('2d');
        var gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
        gradient.addColorStop(0, 'rgba(255,255,255,1)');
        gradient.addColorStop(0.25, 'rgba(255,255,255,0.95)');
        gradient.addColorStop(0.6, 'rgba(255,255,255,0.35)');
        gradient.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, size, size);
        previewTexture = PIXI.Texture.from(canvas);
        previewTexture.source.scaleMode = 'linear';
        return previewTexture;
    }

    function resizePreview() {
        if (!previewApp) return;
        var host = document.getElementById('fx-preview');
        if (!host) return;
        previewApp.renderer.resize(
            Math.max(1, host.clientWidth),
            Math.max(1, host.clientHeight)
        );
    }

    function ensurePreview() {
        if (previewApp) return Promise.resolve(previewApp);
        if (previewInitPromise) return previewInitPromise;

        previewInitPromise = loadPixiForPreview().then(function () {
            var host = document.getElementById('fx-preview');
            if (!host) throw new Error('Preview no encontrado');

            var canvas = document.createElement('canvas');
            canvas.id = 'fx-preview-canvas';
            canvas.className = 'fx-preview-canvas';
            host.insertBefore(canvas, host.firstChild);

            var app = new PIXI.Application();
            return app.init({
                canvas: canvas,
                width: Math.max(1, host.clientWidth),
                height: Math.max(1, host.clientHeight),
                backgroundAlpha: 0,
                antialias: true,
                autoDensity: true,
                resolution: previewPixelRatio,
                preference: 'webgl',
                autoStart: false,
                sharedTicker: false
            }).then(function () {
                previewApp = app;
                previewLayer = new PIXI.Container();
                app.stage.addChild(previewLayer);
                app.ticker.add(updatePreviewParticles);
                previewResizeHandler = resizePreview;
                window.addEventListener('resize', previewResizeHandler);

                if (studioOpen) {
                    app.ticker.start();
                } else {
                    app.ticker.stop();
                    if (app.canvas) app.canvas.style.display = 'none';
                }
                return app;
            });
        }).catch(function (error) {
            previewInitPromise = null;
            timelineStatus.innerText = 'Preview Pixi no disponible: ' + error.message;
            throw error;
        });

        return previewInitPromise;
    }

    function pausePreview() {
        if (!previewApp) return;
        previewApp.ticker.stop();
        if (previewApp.canvas) previewApp.canvas.style.display = 'none';
        if (previewLayer) {
            previewParticles.forEach(function (particle) {
                if (particle.sprite && particle.sprite.parent === previewLayer) {
                    previewLayer.removeChild(particle.sprite);
                }
                if (particle.sprite) particle.sprite.destroy();
            });
        }
        previewParticles.length = 0;
    }

    function resumePreview() {
        ensurePreview().then(function (app) {
            if (!studioOpen) return;
            if (app.canvas) app.canvas.style.display = '';
            resizePreview();
            app.ticker.start();
            if (selectedEffect) previewEffect(selectedEffect);
        }).catch(function () { });
    }

    function parseRange(value, fallback) {
        var numbers = String(value).match(/-?\d+(\.\d+)?/g);
        if (!numbers || !numbers.length) return [fallback, fallback];
        var a = Number(numbers[0]);
        var b = numbers.length > 1 ? Number(numbers[1]) : a;
        return [Math.min(a, b), Math.max(a, b)];
    }

    function randomBetween(a, b) {
        return a + Math.random() * (b - a);
    }

    function parseEffectColors(effect) {
        var resolved = resolveColor(effect.color);
        var parts = resolved.split('→').map(function (part) { return part.trim(); }).filter(Boolean);
        var colors = parts.map(function (hex) {
            var clean = String(hex).replace('#', '');
            if (clean.length === 3) clean = clean.split('').map(function (c) { return c + c; }).join('');
            var value = parseInt(clean, 16);
            return isNaN(value) ? 0xffffff : value;
        });
        return colors.length ? colors : [0xffffff];
    }

    function spawnBurst(effect) {
        if (!effect) return;
        ensurePreview().then(function (app) {
            if (!previewApp || !previewLayer) return;

            var colors = parseEffectColors(effect);
            var count = Math.max(1, Math.min(90, Number(effect.burst) || 8));
            var life = parseRange(effect.life, 0.3);
            var speed = parseRange(effect.speed, 160);
            var anchor = ANCHOR_POINTS[effect.anchor] || ANCHOR_POINTS.weaponTip;
            var originX = app.screen.width * anchor[0];
            var originY = app.screen.height * anchor[1];
            var type = String(effect.type || '');
            var radial = type.indexOf('Impact') >= 0;
            var baseAngle = type.indexOf('Melee') >= 0 ? -Math.PI / 3
                : (type.indexOf('Movement') >= 0 ? -Math.PI / 2 : 0);
            var spread = type.indexOf('Muzzle') >= 0 ? Math.PI / 5 : Math.PI;

            // A short anchor flash makes every assignment visible,
            // even for one-particle effects like a slash.
            var flash = new PIXI.Sprite(makeFxTexture());
            flash.anchor.set(0.5);
            flash.blendMode = 'add';
            flash.tint = 0xffffff;
            flash.position.set(originX, originY);
            flash.scale.set(1.15);
            flash.alpha = 1;
            previewLayer.addChild(flash);
            previewParticles.push({
                sprite: flash,
                vx: 0,
                vy: 0,
                life: 0.16,
                maxLife: 0.16,
                gravity: 0,
                spin: 0,
                baseScale: 1.15,
                flash: true
            });

            for (var i = 0; i < count; i++) {
                if (previewParticles.length >= 240) break;

                var sprite = new PIXI.Sprite(makeFxTexture());
                sprite.anchor.set(0.5);
                sprite.blendMode = effect.blend === 'add' ? 'add' : 'normal';
                sprite.tint = colors[Math.floor(Math.random() * colors.length)];

                var angle = radial
                    ? Math.random() * Math.PI * 2
                    : baseAngle + (Math.random() - 0.5) * spread * 2;
                var velocity = randomBetween(speed[0], speed[1]);
                var lifetime = randomBetween(life[0], life[1]);
                var scale = randomBetween(0.35, 0.72);

                sprite.position.set(originX, originY);
                sprite.rotation = Math.random() * Math.PI * 2;
                sprite.scale.set(scale);
                sprite.alpha = 1;
                previewLayer.addChild(sprite);

                previewParticles.push({
                    sprite: sprite,
                    vx: Math.cos(angle) * velocity,
                    vy: Math.sin(angle) * velocity,
                    life: lifetime,
                    maxLife: lifetime,
                    gravity: Number(effect.gravity) || 0,
                    spin: (Math.random() - 0.5) * 7,
                    baseScale: scale
                });
            }
        }).catch(function () { });
    }

    function updatePreviewParticles(ticker) {
        if (!previewLayer) return;
        var dt = Math.min(50, ticker.deltaMS) / 1000;

        for (var i = previewParticles.length - 1; i >= 0; i--) {
            var particle = previewParticles[i];
            particle.life -= dt;
            if (particle.life <= 0) {
                previewLayer.removeChild(particle.sprite);
                particle.sprite.destroy();
                previewParticles.splice(i, 1);
                continue;
            }

            var remaining = particle.life / particle.maxLife;

            if (particle.flash) {
                particle.sprite.alpha = Math.max(0, remaining) * 0.9;
                particle.sprite.scale.set(particle.baseScale * (1 + (1 - remaining) * 1.4));
                continue;
            }

            particle.vy += particle.gravity * 18 * dt;
            particle.vx *= 1 - 1.4 * dt;
            particle.vy *= 1 - 1.4 * dt;
            particle.sprite.x += particle.vx * dt;
            particle.sprite.y += particle.vy * dt;
            particle.sprite.rotation += particle.spin * dt;

            particle.sprite.alpha = Math.max(0, remaining);
            particle.sprite.scale.set(particle.baseScale * (0.35 + remaining * 0.9));
        }
    }

    function fireMarker(marker) {
        if (!marker || !marker.effectId) return;
        var effect = findEffect(marker.effectId);
        if (effect) spawnBurst(effect);
    }

    function previewEffect(effect) {
        if (!effect) return;
        spawnBurst(effect);
        // A second burst makes the preview readable even for 0.15s effects.
        window.setTimeout(function () {
            if (studioOpen) spawnBurst(effect);
        }, 180);
    }

    function emitRange(from, to) {
        markers.forEach(function (marker) {
            if (marker.effectId && marker.frame >= from && marker.frame < to) {
                fireMarker(marker);
            }
        });
    }

    function pct(frame) {
        return (Math.max(0, Math.min(TOTAL_FRAMES, frame)) / TOTAL_FRAMES) * 100;
    }

    function renderRuler() {
        ruler.innerHTML = '';
        for (var f = 0; f <= TOTAL_FRAMES; f += 3) {
            var label = document.createElement('span');
            label.style.left = pct(f) + '%';
            label.innerText = f;
            ruler.appendChild(label);
        }
    }

    function renderEffectCard(effect, list) {
        var card = document.createElement('div');
        card.className = 'fx-preset-card' + (isOwn(effect) ? ' owned' : '')
            + (selectedEffect && selectedEffect.id === effect.id ? ' active' : '');
        card.setAttribute('data-fx-effect', effect.id);
        card.innerHTML = '<strong>' + effect.name + '<i class="fx-badge '
            + (isOwn(effect) ? 'own' : 'shared') + '" title="'
            + (isOwn(effect) ? 'Efecto propio de ' + WEAPON.name : 'Preset compartido de la biblioteca')
            + '">' + (isOwn(effect) ? 'Propio' : 'Base') + '</i></strong><span>' + effect.type + '</span>';
        card.onclick = function () {
            selectEffect(effect.id);
        };
        list.appendChild(card);
    }

    function renderLists() {
        if (libraryList) {
            var libraryScroll = libraryList.scrollTop;
            libraryList.innerHTML = '';
            library.forEach(function (effect) { renderEffectCard(effect, libraryList); });
            libraryList.scrollTop = libraryScroll;
        }
        if (weaponList) {
            var weaponScroll = weaponList.scrollTop;
            weaponList.innerHTML = '';
            weaponEffects.forEach(function (effect) { renderEffectCard(effect, weaponList); });
            weaponList.scrollTop = weaponScroll;
        }
        if (ownedCount) ownedCount.innerText = weaponEffects.length;
    }

    function updateSwatches() {
        if (!selectedEffect) return;
        var resolved = resolveColor(selectedEffect.color);
        var swatches = root.querySelectorAll('.fx-color-row span');
        var parts = resolved.split('→');
        if (swatches[0]) swatches[0].style.background = (parts[0] || '#ffffff').trim();
        if (swatches[1]) swatches[1].style.background = (parts[1] || parts[0] || '#ffb347').trim();
    }

    function updateAssignButton() {
        if (assignTarget) {
            assignTarget.innerText = selectedMarker
                ? 'Evento: ' + currentClip.name + ' · f' + selectedMarker.frame
                : 'Evento: ninguno';
        }
        if (markerEffectLine) {
            var assigned = selectedMarker ? markerEffectName(selectedMarker) : '';
            markerEffectLine.innerText = assigned ? 'Asignado: ' + assigned : 'Asignado: —';
        }
        if (!assignBtn) return;
        assignBtn.disabled = !(selectedMarker && selectedEffect);
        assignBtn.title = selectedMarker
            ? 'Asignar a ' + currentClip.name + ' · frame ' + selectedMarker.frame
            : 'Selecciona un evento en la timeline';
    }

    function renderInspector() {
        if (!selectedEffect) return;

        var own = isOwn(selectedEffect);
        if (inspector.name) inspector.name.value = selectedEffect.name;
        if (effectBase) effectBase.value = own ? (selectedEffect.baseId || '—') : 'Biblioteca compartida';
        if (effectBadge) {
            effectBadge.className = 'fx-badge ' + (own ? 'own' : 'shared');
            effectBadge.innerText = own ? 'Propio' : 'Compartido';
        }
        if (effectOwner) effectOwner.innerText = own ? WEAPON.name : 'Biblioteca';

        if (inspector.anchor) inspector.anchor.value = selectedEffect.anchor;
        if (inspector.texture) inspector.texture.value = selectedEffect.texture;
        if (inspector.blend) inspector.blend.value = selectedEffect.blend;
        if (inspector.burst) inspector.burst.value = selectedEffect.burst;
        if (inspector.gravity) inspector.gravity.value = selectedEffect.gravity;
        if (inspector.life) inspector.life.value = selectedEffect.life;
        if (inspector.speed) inspector.speed.value = selectedEffect.speed;
        if (inspector.color) inspector.color.value = selectedEffect.color;

        updateSwatches();
        renderLists();

        if (duplicateBtn) {
            duplicateBtn.disabled = !selectedEffect.shared;
            duplicateBtn.title = selectedEffect.shared
                ? 'Crea una copia independiente para ' + WEAPON.name
                : 'Ya es un efecto propio de ' + WEAPON.name;
        }

        if (effectNote) {
            effectNote.innerText = own
                ? 'Efecto propio de ' + WEAPON.name + '. Los cambios solo afectan a esta arma. Runtime pendiente.'
                : 'Preset compartido. Los cambios afectan a todas las armas que lo usan. Runtime pendiente.';
        }

        updateAssignButton();
    }

    function selectEffect(id, opts) {
        var effect = findEffect(id);
        if (!effect) return;
        selectedEffect = effect;
        renderInspector();
        if (!opts || !opts.quiet) {
            timelineStatus.innerText = 'Efecto: ' + effect.name + ' · '
                + (isOwn(effect) ? 'propio de ' + WEAPON.name : 'compartido');
            if (studioOpen) previewEffect(effect);
        }
    }

    function renderClipOptions() {
        if (!clipSelect) return;
        clipSelect.innerHTML = '';
        clips.forEach(function (clip) {
            var opt = document.createElement('option');
            opt.value = clip.id;
            opt.innerText = clip.name;
            clipSelect.appendChild(opt);
        });
        clipSelect.value = currentClip.id;
    }

    function renderClipMeta() {
        if (clipMeta) clipMeta.innerText = currentClip.frames + 'f · ' + currentClip.fps + ' fps';
    }

    function selectClip(id, opts) {
        var clip = clips.find(function (c) { return c.id === id; });
        if (!clip) return;

        currentClip = clip;
        markers = clip.events;
        TOTAL_FRAMES = clip.frames;
        selectedMarker = null;
        currentFrame = 0;

        if (clipSelect) clipSelect.value = clip.id;
        if (countEvents) countEvents.innerText = clip.events.length;
        if (countEmitters) countEmitters.innerText = clip.events.filter(function (e) { return e.track === 'emitter'; }).length;
        if (countTrails) countTrails.innerText = clip.events.filter(function (e) { return e.track === 'trail'; }).length;

        renderRuler();
        renderMarkers();
        renderClipMeta();
        updatePlayhead();
        updateAssignButton();

        if (!opts || !opts.quiet) {
            timelineStatus.innerText = 'Clip: ' + clip.name + ' · ' + clip.frames + 'f';
        }
    }

    function markerEffectName(marker) {
        if (!marker.effectId) return '';
        var effect = findEffect(marker.effectId);
        if (!effect) return marker.effectId;
        return effect.name;
    }

    function renderMarkers() {
        ['emitter', 'trail', 'sound'].forEach(function (track) {
            var lane = document.getElementById('fx-track-' + track);
            if (lane) lane.innerHTML = '';
        });

        markers.forEach(function (marker) {
            var lane = document.getElementById('fx-track-' + marker.track);
            if (!lane) return;
            var el = document.createElement('button');
            var effectName = markerEffectName(marker);
            var hasEffect = !!effectName;
            el.type = 'button';
            el.className = 'fx-marker' + (hasEffect ? ' has-effect' : '')
                + (selectedMarker === marker ? ' active' : '')
                + (marker.frame <= 0 ? ' at-start' : '')
                + (marker.frame >= TOTAL_FRAMES ? ' at-end' : '');
            el.style.left = pct(marker.frame) + '%';
            el.innerHTML = '<span class="fx-marker-label">' + marker.label + '</span>'
                + (hasEffect ? '<span class="fx-marker-fx">' + effectName + '</span>' : '');
            el.title = marker.label + ' · frame ' + marker.frame + (effectName ? ' → ' + effectName : '');
            el.onclick = function () {
                selectedMarker = marker;
                currentFrame = marker.frame;
                updatePlayhead();
                renderMarkers();
                updateAssignButton();
                timelineStatus.innerText = marker.label + ' · f' + marker.frame
                    + (effectName ? ' → ' + effectName : ' · sin efecto');
            };
            lane.appendChild(el);
        });
    }

    function assignSelectedEffect() {
        if (!selectedMarker) {
            timelineStatus.innerText = 'Selecciona un evento en la timeline';
            return;
        }
        if (!selectedEffect) return;

        selectedMarker.effectId = selectedEffect.id;
        renderMarkers();
        updateAssignButton();
        timelineStatus.innerText = 'Asignado ' + selectedEffect.name + ' a '
            + currentClip.name + ' · f' + selectedMarker.frame;
        if (studioOpen) previewEffect(selectedEffect);
    }

    function duplicateSelectedEffect() {
        if (!selectedEffect || !selectedEffect.shared) {
            timelineStatus.innerText = 'Selecciona un preset de la biblioteca para duplicarlo';
            return;
        }

        var copy = {};
        Object.keys(selectedEffect).forEach(function (key) { copy[key] = selectedEffect[key]; });
        copy.id = 'wfx_' + Date.now().toString(36) + '_' + Math.floor(Math.random() * 1000);
        copy.name = selectedEffect.name + ' (propio)';
        copy.baseId = selectedEffect.id;
        copy.shared = false;
        weaponEffects.push(copy);

        selectEffect(copy.id, { quiet: true });
        timelineStatus.innerText = 'Creado efecto propio: ' + copy.name;
        if (studioOpen) previewEffect(copy);
    }

    function syncPalette() {
        if (palettePrimary) WEAPON.palette.primary = palettePrimary.value;
        if (paletteAccent) WEAPON.palette.accent = paletteAccent.value;
        if (selectedEffect) updateSwatches();
        timelineStatus.innerText = 'Perfil de ' + WEAPON.name + ' actualizado';
    }

    function useWeaponPalette() {
        if (!selectedEffect) return;
        selectedEffect.color = '$primary → $accent';
        renderInspector();
        timelineStatus.innerText = 'Color vinculado a la paleta de ' + WEAPON.name;
        if (studioOpen) previewEffect(selectedEffect);
    }

    function renderMatrix() {
        if (!matrixTable) return;
        matrixTable.innerHTML = '';

        var table = document.createElement('table');
        var thead = document.createElement('thead');
        var headRow = document.createElement('tr');
        var corner = document.createElement('th');
        corner.className = 'fx-matrix-corner';
        corner.innerText = 'Stance';
        headRow.appendChild(corner);

        stanceMatrix.columns.forEach(function (col) {
            var th = document.createElement('th');
            th.innerText = col.label;
            headRow.appendChild(th);
        });
        thead.appendChild(headRow);
        table.appendChild(thead);

        var tbody = document.createElement('tbody');
        stanceMatrix.rows.forEach(function (row) {
            var tr = document.createElement('tr');
            var label = document.createElement('th');
            label.className = 'fx-matrix-row-label';
            label.innerText = row.name;
            tr.appendChild(label);

            stanceMatrix.columns.forEach(function (col) {
                var td = document.createElement('td');
                var cell = row.cells[col.key];
                var state = cell ? cell[0] : 'empty';
                var clipId = cell ? cell[1] : null;
                var btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'fx-matrix-cell ' + state + (clipId === currentClip.id ? ' current' : '');
                btn.title = row.name + ' · ' + col.label + ' · ' + (state === 'empty' ? 'vacío' : state);
                if (clipId) {
                    btn.onclick = function () {
                        closeMatrix();
                        selectClip(clipId);
                        timelineStatus.innerText = row.name + ' · ' + col.label;
                    };
                } else {
                    btn.disabled = true;
                }
                td.appendChild(btn);
                tr.appendChild(td);
            });
            tbody.appendChild(tr);
        });
        table.appendChild(tbody);
        matrixTable.appendChild(table);
    }

    function openMatrix() {
        renderMatrix();
        if (matrixBackdrop) matrixBackdrop.style.display = 'block';
        if (matrixPanel) matrixPanel.style.display = 'flex';
    }

    function closeMatrix() {
        if (matrixBackdrop) matrixBackdrop.style.display = 'none';
        if (matrixPanel) matrixPanel.style.display = 'none';
    }

    function updatePlayhead() {
        var value = pct(currentFrame);
        playhead.style.left = value + '%';
        frameLabel.innerText = 'F ' + Math.floor(currentFrame) + ' / ' + TOTAL_FRAMES;
    }

    function tick(now) {
        if (!playing) return;
        if (!lastTime) lastTime = now;
        var dt = Math.min(0.1, (now - lastTime) / 1000);
        lastTime = now;

        var previousFrame = currentFrame;
        currentFrame += dt * currentClip.fps * speed;

        if (currentFrame >= TOTAL_FRAMES) {
            emitRange(previousFrame, TOTAL_FRAMES + 0.0001);
            if (loop) {
                currentFrame = 0;
                emitRange(-0.0001, 0.0001);
            } else {
                currentFrame = TOTAL_FRAMES;
                playing = false;
                playBtn.innerText = '▶';
                playBtn.classList.remove('active');
            }
        } else {
            emitRange(previousFrame, currentFrame);
        }
        updatePlayhead();
        rafId = requestAnimationFrame(tick);
    }

    function setPlaying(next) {
        playing = next;
        lastTime = 0;
        playBtn.innerText = playing ? 'II' : '▶';
        playBtn.classList.toggle('active', playing);
        if (rafId) cancelAnimationFrame(rafId);
        rafId = 0;
        if (playing) rafId = requestAnimationFrame(tick);
    }

    var skelEditor = document.getElementById('skeleton-editor');
    var editorToolbar = document.getElementById('editor-toolbar');
    var coordHelper = document.getElementById('coord-helper');
    var prevToolbarDisplay = null;
    var prevCoordDisplay = null;

    function openStudio() {
        if (skelEditor) skelEditor.style.display = 'none';
        if (editorToolbar) {
            prevToolbarDisplay = editorToolbar.style.display;
            editorToolbar.style.display = 'none';
        }
        if (coordHelper) {
            prevCoordDisplay = coordHelper.style.display;
            coordHelper.style.display = 'none';
        }
        studioOpen = true;
        root.style.display = 'block';
        closeMatrix();
        renderLists();
        renderClipMeta();
        updatePlayhead();
        updateAssignButton();
        if (!selectedEffect) selectEffect(weaponEffects[0].id, { quiet: true });
        resumePreview();
    }

    function closeStudio() {
        studioOpen = false;
        setPlaying(false);
        closeMatrix();
        pausePreview();
        root.style.display = 'none';
        if (skelEditor) skelEditor.style.display = 'flex';
        if (editorToolbar) editorToolbar.style.display = prevToolbarDisplay || '';
        if (coordHelper) coordHelper.style.display = prevCoordDisplay || '';
    }

    // Header button in the Gani editor.
    var openBtn = document.getElementById('btn-open-fx-studio');
    if (openBtn) openBtn.addEventListener('click', openStudio);

    playBtn.onclick = function () { setPlaying(!playing); };
    loopBtn.onclick = function () {
        loop = !loop;
        loopBtn.classList.toggle('active', loop);
    };
    slowBtn.onclick = function () {
        speed = speed === 1 ? 0.5 : (speed === 0.5 ? 0.25 : 1);
        slowBtn.innerText = speed + '×';
    };
    gizmosBtn.onclick = function () {
        var on = gizmosBtn.classList.toggle('active');
        root.querySelectorAll('.fx-anchor').forEach(function (el) {
            el.style.display = on ? '' : 'none';
        });
    };
    saveBtn.onclick = function () {
        timelineStatus.innerText = 'Guardado en shell · Mongo pendiente';
    };
    testBtn.onclick = function () {
        closeStudio();
        var skel = document.getElementById('skeleton-editor');
        if (skel) skel.style.display = 'none';
        // Leave a clean world preview after "Probar".
        if (editorToolbar) editorToolbar.style.display = 'none';
        if (coordHelper) coordHelper.style.display = 'none';
    };
    closeBtn.onclick = closeStudio;

    if (clipSelect) {
        clipSelect.addEventListener('change', function () {
            selectClip(clipSelect.value);
        });
    }
    if (openMatrixBtn) openMatrixBtn.onclick = openMatrix;
    if (closeMatrixBtn) closeMatrixBtn.onclick = closeMatrix;
    if (matrixBackdrop) matrixBackdrop.onclick = closeMatrix;
    if (testEffectBtn) testEffectBtn.onclick = function () {
        if (!selectedEffect) return;
        previewEffect(selectedEffect);
        timelineStatus.innerText = 'Preview: ' + selectedEffect.name;
    };
    if (duplicateBtn) duplicateBtn.onclick = duplicateSelectedEffect;
    if (assignBtn) assignBtn.onclick = assignSelectedEffect;
    if (usePaletteBtn) usePaletteBtn.onclick = useWeaponPalette;
    if (palettePrimary) palettePrimary.addEventListener('input', syncPalette);
    if (paletteAccent) paletteAccent.addEventListener('input', syncPalette);

    root.querySelectorAll('.fx-mode').forEach(function (btn) {
        btn.onclick = function () {
            root.querySelectorAll('.fx-mode').forEach(function (b) { b.classList.remove('active'); });
            btn.classList.add('active');
            var mode = btn.getAttribute('data-fx-mode');
            timelineStatus.innerText = 'Modo: ' + mode
                + (selectedEffect ? ' · ' + selectedEffect.name : '');
        };
    });

    root.querySelectorAll('.fx-tree-item').forEach(function (item) {
        item.onclick = function () {
            root.querySelectorAll('.fx-tree-item').forEach(function (i) { i.classList.remove('active'); });
            item.classList.add('active');
        };
    });

    function syncInspector() {
        if (!selectedEffect) return;
        selectedEffect.anchor = inspector.anchor.value;
        selectedEffect.texture = inspector.texture.value;
        selectedEffect.blend = inspector.blend.value;
        selectedEffect.burst = Number(inspector.burst.value) || 0;
        selectedEffect.gravity = Number(inspector.gravity.value) || 0;
        selectedEffect.life = inspector.life.value;
        selectedEffect.speed = inspector.speed.value;
        selectedEffect.color = inspector.color.value;

        renderInspector();
        timelineStatus.innerText = selectedEffect.shared
            ? 'Editando preset compartido · afecta a todas las armas'
            : 'Editando efecto propio · solo ' + WEAPON.name;
    }

    ['anchor', 'texture', 'blend', 'burst', 'gravity', 'life', 'speed', 'color'].forEach(function (key) {
        if (inspector[key]) inspector[key].addEventListener('change', syncInspector);
        if (inspector[key]) inspector[key].addEventListener('input', syncInspector);
    });

    renderClipOptions();
    selectClip(currentClip.id, { quiet: true });
    selectEffect(weaponEffects[0].id, { quiet: true });
    timelineStatus.innerText = 'Efecto: ' + weaponEffects[0].name + ' · propio de ' + WEAPON.name;

    window.AargonFxStudio = {
        open: openStudio,
        close: closeStudio,
        selectClip: selectClip,
        selectEffect: selectEffect,
        get visible() { return root.style.display !== 'none'; },
        get selectedEffect() { return selectedEffect; },
        get selectedMarker() { return selectedMarker; },
        get clip() { return currentClip; },
        get frame() { return currentFrame; },
        get weapon() { return WEAPON; },
        get library() { return library; },
        get weaponEffects() { return weaponEffects; },
        get previewReady() { return !!previewApp; },
        get previewParticles() { return previewParticles.length; }
    };
})();
