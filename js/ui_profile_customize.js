/* =========================================================
   Profile customization: background color, pattern, bio box.
   UI lives in #profile-customize-panel (right of the profile card).
   Saved server-side via { type:'save_profile_customization' }.
   ========================================================= */
(function () {
    'use strict';

    var DEFAULTS = {
        bg: '#121214',
        pattern: 'noise',
        bio: '',
        size: 13,
        color: '#ffffff',
        bold: false,
        italic: false,
        align: 'left'
    };

    var NOISE = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'96\' height=\'96\'%3E%3Cfilter id=\'n\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'.9\' numOctaves=\'2\' stitchTiles=\'stitch\'/%3E%3CfeColorMatrix type=\'saturate\' values=\'0\'/%3E%3C/filter%3E%3Crect width=\'96\' height=\'96\' filter=\'url(%23n)\' opacity=\'.06\'/%3E%3C/svg%3E")';

    var PATTERNS = {
        noise: { image: NOISE, size: '96px 96px', repeat: 'repeat' },
        none: { image: 'none', size: 'auto', repeat: 'repeat' },
        dots: { image: 'radial-gradient(rgba(255,255,255,.08) 1px, transparent 1px)', size: '4px 4px', repeat: 'repeat' },
        scanlines: { image: 'repeating-linear-gradient(0deg, rgba(255,255,255,.05) 0 1px, transparent 1px 3px)', size: 'auto', repeat: 'repeat' }
    };

    function $(id) { return document.getElementById(id); }

    function getPlayer() {
        try { return (typeof player !== 'undefined') ? player : window.player; }
        catch (e) { return window.player; }
    }

    function normalize(c) {
        c = c || {};
        return {
            bg: (typeof c.bg === 'string' && c.bg) ? c.bg : DEFAULTS.bg,
            pattern: PATTERNS[c.pattern] ? c.pattern : DEFAULTS.pattern,
            bio: (typeof c.bio === 'string') ? c.bio.slice(0, 200) : '',
            size: Math.min(20, Math.max(10, parseInt(c.size, 10) || 13)),
            color: (typeof c.color === 'string' && c.color) ? c.color : DEFAULTS.color,
            bold: !!c.bold,
            italic: !!c.italic,
            align: (['left', 'center', 'right'].indexOf(c.align) >= 0) ? c.align : 'left'
        };
    }

    /* Applies a customization object to the profile card + bio box. */
    window.applyProfileCustomization = function (custom) {
        var card = document.querySelector('#profile-modal .profile-card');
        if (!card) return;
        var c = normalize(custom);
        var p = PATTERNS[c.pattern];

        card.style.backgroundColor = c.bg;
        card.style.backgroundImage = p.image;
        card.style.backgroundSize = p.size;
        card.style.backgroundRepeat = p.repeat;

        var bio = $('profile-bio');
        if (bio) {
            bio.textContent = c.bio;               /* textContent: never render HTML */
            bio.style.display = c.bio ? 'block' : 'none';
            bio.style.fontSize = c.size + 'px';
            bio.style.color = c.color;
            bio.style.fontWeight = c.bold ? 'bold' : 'normal';
            bio.style.fontStyle = c.italic ? 'italic' : 'normal';
            bio.style.textAlign = c.align;
        }

        window.lastProfileCustomization = c;
    };

    function readInputs() {
        return normalize({
            bg: ($('pc-bg-hex').value || '').trim() || $('pc-bg').value,
            pattern: $('pc-pattern').value,
            bio: $('pc-bio').value,
            size: $('pc-size').value,
            color: $('pc-text-color').value,
            bold: $('pc-bold').classList.contains('active'),
            italic: $('pc-italic').classList.contains('active'),
            align: (document.querySelector('.pc-tool[data-align].active') || {}).dataset
                ? document.querySelector('.pc-tool[data-align].active').dataset.align
                : 'left'
        });
    }

    function preview() {
        window.applyProfileCustomization(readInputs());
    }

    function syncPickerFromHex() {
        var v = ($('pc-bg-hex').value || '').trim();
        if (/^#[0-9a-f]{6}$/i.test(v)) $('pc-bg').value = v;
        else if (/^#[0-9a-f]{3}$/i.test(v)) {
            $('pc-bg').value = '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
        }
    }

    function setState(custom) {
        var c = normalize(custom);
        $('pc-bg').value = /^#[0-9a-f]{6}$/i.test(c.bg) ? c.bg : DEFAULTS.bg;
        $('pc-bg-hex').value = c.bg;
        $('pc-pattern').value = c.pattern;
        $('pc-bio').value = c.bio;
        $('pc-size').value = c.size;
        $('pc-text-color').value = /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : DEFAULTS.color;
        $('pc-bold').classList.toggle('active', c.bold);
        $('pc-italic').classList.toggle('active', c.italic);
        var alignBtns = document.querySelectorAll('.pc-tool[data-align]');
        for (var i = 0; i < alignBtns.length; i++) {
            alignBtns[i].classList.toggle('active', alignBtns[i].dataset.align === c.align);
        }
    }

    function openPanel() {
        var src = window.lastProfileCustomization || DEFAULTS;
        setState(src);
        $('profile-customize-panel').style.display = 'block';
        preview();
    }

    window.openProfileCustomize = openPanel;
    window.closeProfileCustomize = function () {
        var p = $('profile-customize-panel');
        if (p) p.style.display = 'none';
    };
    window.setProfileCustomizeState = setState;

    function save() {
        var c = readInputs();
        var sock = (typeof ws !== 'undefined') ? ws : window.ws;
        var MP = (typeof MessagePack !== 'undefined') ? MessagePack : window.MessagePack;
        if (sock && sock.readyState === 1 && MP) {
            try { sock.send(MP.encode({ type: 'save_profile_customization', customization: c })); }
            catch (e) { /* offline/guest: keep local look */ }
        }
        var p = getPlayer();
        if (p) { p.profileCustomization = c; p.customization = c; }
        window.applyProfileCustomization(c);
    }

    function reset() {
        setState(DEFAULTS);
        save();
    }

    function bind() {
        if (!$('profile-customize-panel')) return;

        $('profile-customize-btn').addEventListener('click', function () {
            var panel = $('profile-customize-panel');
            if (panel.style.display === 'block') { panel.style.display = 'none'; return; }
            openPanel();
        });

        $('pc-bg').addEventListener('input', function () {
            $('pc-bg-hex').value = $('pc-bg').value;
            preview();
        });
        $('pc-bg-hex').addEventListener('input', function () {
            syncPickerFromHex();
            preview();
        });
        ['pc-pattern', 'pc-bio', 'pc-size', 'pc-text-color'].forEach(function (id) {
            $(id).addEventListener('input', preview);
            $(id).addEventListener('change', preview);
        });
        $('pc-bold').addEventListener('click', function () { this.classList.toggle('active'); preview(); });
        $('pc-italic').addEventListener('click', function () { this.classList.toggle('active'); preview(); });

        var alignBtns = document.querySelectorAll('.pc-tool[data-align]');
        for (var i = 0; i < alignBtns.length; i++) {
            alignBtns[i].addEventListener('click', function () {
                for (var j = 0; j < alignBtns.length; j++) alignBtns[j].classList.remove('active');
                this.classList.add('active');
                preview();
            });
        }

        $('pc-save').addEventListener('click', save);
        $('pc-reset').addEventListener('click', reset);
        $('pc-close').addEventListener('click', function () { window.closeProfileCustomize(); });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
    else bind();
})();
