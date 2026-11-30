/* =========================================================
   🎛️ ArgConsole — Phase 1 of the consolidated menu
   Flag-gated:  ?ui=console   (or localStorage argui = "console")

   Scope of Phase 1, deliberately narrow:
   - one shell, one rail of sections, one list of actions
   - every action calls the SAME function / element the old app tray
     or HUD already uses, so no gameplay wiring changes
   - the old #app-tray is hidden but untouched, so removing the flag
     restores the previous UI exactly

   Phase 2 is moving each modal's *content* into the pane. Nothing
   here assumes that has happened.
   ========================================================= */

(function () {
    'use strict';

    var params = new URLSearchParams(window.location.search);
    var ENABLED = params.get('ui') === 'console' ||
        window.localStorage.getItem('argui') === 'console';

    // Public handle even when disabled, so other code can feature-detect.
    window.ArgConsole = {
        enabled: ENABLED,
        open: openConsole,
        close: closeConsole,
        toggle: toggleConsole,
        isOpen: isOpen
    };

    if (!ENABLED) return;

    /* ---------------- registry ---------------- */
    // click: selector of the element that already opens this surface
    // call:  global function to call instead (for surfaces with no button)
    var SECTIONS = [
        {
            id: 'personaje', label: 'Personaje', icon: 'Person.png',
            hint: 'Carta de jugador, mochila y ropa.',
            items: [
                {
                    label: 'Perfil', sub: 'Tu carta de jugador',
                    call: function () {
                        if (typeof window.openProfile === 'function' && window.player) {
                            window.openProfile('self', window.player.username);
                        }
                    }
                },
                { label: 'Inventario', sub: 'Mochila y objetos', click: '#app-inventory' },
                {
                    label: 'Armario', sub: 'Ropa y accesorios',
                    call: function () {
                        if (typeof window.openWardrobe === 'function') window.openWardrobe();
                    }
                }
            ]
        },
        {
            id: 'squad', label: 'Squad', icon: 'squads.png',
            hint: 'Clanes, miembros y guerra territorial.',
            items: [
                { label: 'Centro de clanes', sub: 'Miembros, roles y Turf Wars', click: '#open-squads-btn' },
                { label: 'Ranking territorial', sub: 'Tabla de dominio y bases', click: '#btn-squad-leaderboard' }
            ]
        },
        {
            id: 'misiones', label: 'Misiones', icon: 'achievemements.png',
            hint: 'Lo que hay que hacer hoy.',
            items: [
                { label: 'Tareas y logros', sub: 'Diarias, semanales, recompensas', click: '#tasks-btn' },
                { label: 'Pase de batalla', sub: 'Progreso de temporada', click: '#app-battlepass' }
            ]
        },
        {
            id: 'tienda', label: 'Tienda', icon: 'argem.png',
            hint: 'Compra, vende y canjea.',
            items: [
                {
                    label: 'Joyería', sub: 'Argem y gemas',
                    call: function () { if (typeof window.openJewelerModal === 'function') window.openJewelerModal(); }
                },
                {
                    label: 'Desguace', sub: 'Chatarra y metales',
                    call: function () { if (typeof window.openJunkyardModal === 'function') window.openJunkyardModal(); }
                },
                { label: 'Argems', sub: 'Moneda premium', click: '#app-argems' },
                { label: 'Tienda de objetos', sub: 'Se conecta en la fase 2', disabled: true }
            ]
        },
        {
            id: 'social', label: 'Social', icon: 'friends.png',
            hint: 'Gente, mensajes y novedades.',
            items: [
                { label: 'Amigos', sub: 'Lista y solicitudes', click: '#app-friends' },
                { label: 'Novedades', sub: 'Notas de parche', click: '#app-updates' },
                { label: 'Comentarios', sub: 'Enviar feedback', click: '#app-feedback' }
            ]
        },
        {
            id: 'mapa', label: 'Mapa', icon: 'Location.png',
            hint: 'Dónde estás y qué falta por descubrir.',
            items: [
                { label: 'Mapa del mundo', sub: 'Abrir mapa', click: '#map-toggle' },
                {
                    label: 'Descubrimientos', sub: 'Lugares encontrados',
                    call: function () { if (typeof window.openDiscoveryModal === 'function') window.openDiscoveryModal(); }
                }
            ]
        },
        {
            id: 'ajustes', label: 'Ajustes', icon: 'settings.png',
            hint: 'Cuenta, opciones y soporte.',
            items: [
                { label: 'Cuenta', sub: 'Iniciar o cerrar sesión', click: '#app-auth' },
                {
                    label: 'Opciones', sub: 'Gráficos, sonido, idioma',
                    call: function () {
                        // the options button lives inside the profile modal
                        if (typeof window.openProfile === 'function' && window.player) {
                            window.openProfile('self', window.player.username);
                        }
                        window.setTimeout(function () {
                            var b = document.getElementById('profile-options-btn');
                            if (b) b.click();
                        }, 350);
                    }
                },
                { label: 'Casa', sub: 'Tu hogar y objetos colocados', click: '#app-house' }
            ]
        },
        {
            id: 'staff', label: 'Staff', icon: 'admin.png',
            hint: 'Herramientas de administración y scripting.',
            gate: function () { return isAppVisible('app-god-panel'); },
            items: [
                { label: 'Panel Dios', sub: 'Comandos de administrador', click: '#app-god-panel' },
                { label: 'Modo edición', sub: 'Editor de mapas', click: '#app-edit-mode' },
                { label: 'Skeleton', sub: 'Editor de animaciones', click: '#app-skel' },
                { label: 'AargScript', sub: 'Scripting del servidor', click: '#app-aargscript' }
            ]
        }
    ];

    /* ---------------- state ---------------- */
    var root = null, railEl = null, rowsEl = null, headEl = null,
        chipEl = null, toastEl = null, closeEl = null;
    var currentSection = 0;

    /* ---------------- helpers ---------------- */
    function isAppVisible(id) {
        var el = document.getElementById(id);
        if (!el) return false;
        var cs = window.getComputedStyle(el);
        return cs.display !== 'none' && cs.visibility !== 'hidden';
    }

    function sectionsNow() {
        return SECTIONS.filter(function (s) {
            return typeof s.gate !== 'function' || s.gate();
        });
    }

    function isOpen() {
        return !!(root && root.classList.contains('is-open'));
    }

    function toast(msg) {
        if (!toastEl) return;
        toastEl.textContent = msg;
        toastEl.classList.add('is-on');
        window.clearTimeout(toast._t);
        toast._t = window.setTimeout(function () {
            toastEl.classList.remove('is-on');
        }, 1400);
    }

    /* ---------------- build ---------------- */
    function ensureStyles() {
        if (document.getElementById('arg-console-css')) return;
        var link = document.createElement('link');
        link.id = 'arg-console-css';
        link.rel = 'stylesheet';
        link.href = 'css/ui_menu.css?v=1';
        document.head.appendChild(link);
    }

    function build() {
        if (root) return;

        ensureStyles();

        // the old tray stays in the DOM but never shows in console mode
        var st = document.createElement('style');
        st.id = 'arg-console-tray-off';
        st.textContent = '#app-tray{display:none !important;}';
        document.head.appendChild(st);

        root = document.createElement('div');
        root.id = 'arg-console';
        root.setAttribute('role', 'dialog');
        root.setAttribute('aria-modal', 'true');
        root.setAttribute('aria-label', 'Consola de menú');
        root.innerHTML =
            '<div class="arg-panel">' +
            '  <div class="arg-head">' +
            '    <div class="arg-title">Consola</div>' +
            '    <div style="display:flex;align-items:center;gap:8px">' +
            '      <div class="arg-chip" id="arg-chip"></div>' +
            '      <button class="arg-close" id="arg-close" title="Cerrar (ESC)">&#215;</button>' +
            '    </div>' +
            '  </div>' +
            '  <div class="arg-body">' +
            '    <nav class="arg-rail" id="arg-rail"></nav>' +
            '    <section class="arg-pane">' +
            '      <div class="arg-pane-head" id="arg-pane-head"></div>' +
            '      <div class="arg-rows" id="arg-rows"></div>' +
            '    </section>' +
            '  </div>' +
            '  <div class="arg-foot">&#8593;&#8595; mover &middot; ENTER abrir &middot; ESC cerrar</div>' +
            '  <div class="arg-toast" id="arg-toast"></div>' +
            '</div>';

        document.body.appendChild(root);

        railEl = root.querySelector('#arg-rail');
        rowsEl = root.querySelector('#arg-rows');
        headEl = root.querySelector('#arg-pane-head');
        chipEl = root.querySelector('#arg-chip');
        toastEl = root.querySelector('#arg-toast');
        closeEl = root.querySelector('#arg-close');

        closeEl.addEventListener('click', closeConsole);
        root.addEventListener('mousedown', function (e) {
            if (e.target === root) closeConsole();   // click the backdrop
        });

        renderRail();
        renderPane();
    }

    /* ---------------- render ---------------- */
    function renderRail() {
        var list = sectionsNow();
        if (currentSection >= list.length) currentSection = 0;

        railEl.innerHTML = '';
        list.forEach(function (s, i) {
            var b = document.createElement('button');
            b.className = 'arg-rail-item' + (i === currentSection ? ' is-active' : '');
            b.type = 'button';
            b.innerHTML = '<img src="items/icons/' + s.icon + '" alt="">' +
                '<span>' + s.label + '</span>';
            b.addEventListener('click', function () {
                currentSection = i;
                renderRail();
                renderPane();
            });
            railEl.appendChild(b);
        });
    }

    function renderPane() {
        var s = sectionsNow()[currentSection];
        if (!s) return;

        headEl.textContent = s.hint || '';
        rowsEl.innerHTML = '';

        s.items.forEach(function (item) {
            var b = document.createElement('button');
            b.className = 'arg-row';
            b.type = 'button';
            if (item.disabled) b.setAttribute('disabled', '');
            b.innerHTML = item.label +
                (item.sub ? '<small>' + item.sub + '</small>' : '');

            if (!item.disabled) {
                b.addEventListener('click', function () { activate(item); });
            }
            rowsEl.appendChild(b);
        });
    }

    /* ---------------- activation ---------------- */
    function activate(item) {
        var el = null;
        if (item.click) {
            el = document.querySelector(item.click);
            if (!el) {
                toast('Todavía no está conectado');
                return;
            }
        } else if (!item.call) {
            toast('Todavía no está conectado');
            return;
        }

        closeConsole();

        // let the overlay finish closing before the target modal opens
        window.setTimeout(function () {
            try {
                if (typeof item.call === 'function') item.call();
                else el.click();
            } catch (err) {
                console.warn('[arg-console] action failed:', err);
                toast('No se pudo abrir');
            }
        }, 70);
    }

    /* ---------------- open / close ---------------- */
    function openConsole() {
        build();
        refreshChip();

        // make sure the legacy tray is shut
        var tray = document.getElementById('app-tray');
        if (tray) tray.classList.remove('open');

        root.classList.add('is-open');
        var first = rowsEl.querySelector('.arg-row:not([disabled])');
        if (first) first.focus();
    }

    function closeConsole() {
        if (!root) return;
        root.classList.remove('is-open');
    }

    function toggleConsole() {
        if (isOpen()) closeConsole();
        else openConsole();
    }

    function refreshChip() {
        if (!chipEl) return;
        var p = window.player || {};
        var name = p.username || 'Invitado';
        var lvl = (p.level !== undefined && p.level !== null) ? ' &middot; Nv <b>' + p.level + '</b>' : '';
        chipEl.innerHTML = '<b>' + name + '</b>' + lvl;
    }

    /* ---------------- input ---------------- */
    function rowsFocusable() {
        return Array.prototype.slice.call(rowsEl.querySelectorAll('.arg-row:not([disabled])'));
    }

    function moveFocus(delta) {
        var rows = rowsFocusable();
        if (!rows.length) return;
        var i = rows.indexOf(document.activeElement);
        var next = (i === -1) ? (delta > 0 ? 0 : rows.length - 1) : (i + delta);
        if (next < 0) next = 0;
        if (next >= rows.length) next = rows.length - 1;
        rows[next].focus();
    }

    function switchSection(delta) {
        var list = sectionsNow();
        if (!list.length) return;
        currentSection = (currentSection + delta + list.length) % list.length;
        renderRail();
        renderPane();
        var first = rowsFocusable()[0];
        if (first) first.focus();
    }

    function onKeyDown(e) {
        if (!isOpen()) return;

        switch (e.key) {
            case 'Escape':
                closeConsole();
                e.preventDefault();
                break;
            case 'ArrowDown':
                moveFocus(1);
                e.preventDefault();
                break;
            case 'ArrowUp':
                moveFocus(-1);
                e.preventDefault();
                break;
            case 'ArrowRight':
                switchSection(1);
                e.preventDefault();
                break;
            case 'ArrowLeft':
                switchSection(-1);
                e.preventDefault();
                break;
            case 'Enter':
                if (document.activeElement && document.activeElement.classList.contains('arg-row')) {
                    document.activeElement.click();
                }
                e.preventDefault();
                break;
            default:
                break;
        }
    }

    // capture phase: the game must not receive movement keys while the menu is up
    window.addEventListener('keydown', function (e) {
        if (!isOpen()) return;
        onKeyDown(e);
        e.stopPropagation();
    }, true);

    window.addEventListener('keyup', function (e) {
        if (!isOpen()) return;
        e.stopPropagation();
    }, true);

    /* ---------------- hooks ---------------- */
    // Registered after ui_island.js, so the legacy toggle has already run
    // by the time this fires: we just make sure the tray ends up closed.
    window.addEventListener('DOMContentLoaded', function () {
        var btn = document.getElementById('menu-toggle');
        if (!btn) return;
        btn.addEventListener('click', function () {
            openConsole();
        });
    });

    // Allow ?ui=console &ui=... style toggling from the console API too
    window.ArgConsole = {
        enabled: true,
        open: openConsole,
        close: closeConsole,
        toggle: toggleConsole,
        isOpen: isOpen
    };
})();
