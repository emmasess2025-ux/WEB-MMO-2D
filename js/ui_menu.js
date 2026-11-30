/* =========================================================
   🎛️ ArgConsole — Phase 1 of the consolidated menu
   Flag-gated:  ?ui=console   (or localStorage argui = "console")

   Layout: the scrolling navigation lives in its OWN tall rectangle on
   the left of the panel; the right side is a content pane that shows
   the selected entry (and will host real section content in Phase 2).

   Phase 1 stays a launcher: every row calls the same function or
   element the old app tray / HUD already uses. Drop the flag and the
   previous UI returns untouched.
   ========================================================= */

(function () {
    'use strict';

    var params = new URLSearchParams(window.location.search);
    var ENABLED = params.get('ui') === 'console' ||
        window.localStorage.getItem('argui') === 'console';

    window.ArgConsole = {
        enabled: ENABLED,
        open: openConsole,
        close: closeConsole,
        toggle: toggleConsole,
        isOpen: isOpen
    };

    if (!ENABLED) return;

    /* ---------------- registry ---------------- */
    var SECTIONS = [
        {
            id: 'personaje', label: 'Personaje', icon: 'Person.png',
            items: [
                {
                    label: 'Perfil', sub: 'Tu carta de jugador: nivel, rango y estadísticas.',
                    call: function () {
                        if (typeof window.openProfile === 'function' && window.player) {
                            window.openProfile('self', window.player.username);
                        }
                    }
                },
                { label: 'Inventario', sub: 'Mochila, objetos y espacio disponible.', click: '#app-inventory' },
                {
                    label: 'Armario', sub: 'Ropa, accesorios y aspecto del personaje.',
                    call: function () {
                        if (typeof window.openWardrobe === 'function') window.openWardrobe();
                    }
                }
            ]
        },
        {
            id: 'squad', label: 'Squad', icon: 'squads.png',
            items: [
                { label: 'Centro de clanes', sub: 'Miembros, roles y guerra territorial.', click: '#open-squads-btn' },
                { label: 'Ranking territorial', sub: 'Tabla de dominio y bases en vivo.', click: '#btn-squad-leaderboard' }
            ]
        },
        {
            id: 'misiones', label: 'Misiones', icon: 'achievemements.png',
            items: [
                { label: 'Tareas y logros', sub: 'Diarias, semanales y sus recompensas.', click: '#tasks-btn' },
                { label: 'Pase de batalla', sub: 'Progreso de la temporada actual.', click: '#app-battlepass' }
            ]
        },
        {
            id: 'tienda', label: 'Tienda', icon: 'argem.png',
            items: [
                {
                    label: 'Joyería', sub: 'Argem, gemas y canjes.',
                    call: function () { if (typeof window.openJewelerModal === 'function') window.openJewelerModal(); }
                },
                {
                    label: 'Desguace', sub: 'Chatarra, metales y reciclaje.',
                    call: function () { if (typeof window.openJunkyardModal === 'function') window.openJunkyardModal(); }
                },
                { label: 'Argems', sub: 'Moneda premium de la cuenta.', click: '#app-argems' },
                { label: 'Tienda de objetos', sub: 'Se conecta en la fase 2.', disabled: true }
            ]
        },
        {
            id: 'social', label: 'Social', icon: 'friends.png',
            items: [
                { label: 'Amigos', sub: 'Lista de amigos y solicitudes.', click: '#app-friends' },
                { label: 'Novedades', sub: 'Notas de parche y anuncios.', click: '#app-updates' },
                { label: 'Comentarios', sub: 'Enviar feedback al equipo.', click: '#app-feedback' }
            ]
        },
        {
            id: 'mapa', label: 'Mapa', icon: 'Location.png',
            items: [
                { label: 'Mapa del mundo', sub: 'Abrir el mapa y recentrar la cámara.', click: '#map-toggle' },
                {
                    label: 'Descubrimientos', sub: 'Lugares que ya has encontrado.',
                    call: function () { if (typeof window.openDiscoveryModal === 'function') window.openDiscoveryModal(); }
                }
            ]
        },
        {
            id: 'ajustes', label: 'Ajustes', icon: 'settings.png',
            items: [
                { label: 'Cuenta', sub: 'Iniciar sesión o cerrar sesión.', click: '#app-auth' },
                {
                    label: 'Opciones', sub: 'Gráficos, sonido y idioma.',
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
                { label: 'Casa', sub: 'Tu hogar y objetos colocados.', click: '#app-house' }
            ]
        },
        {
            id: 'staff', label: 'Staff', icon: 'admin.png',
            hint: 'Herramientas de administración.',
            gate: function () { return isAppVisible('app-god-panel'); },
            items: [
                { label: 'Panel Dios', sub: 'Comandos de administrador.', click: '#app-god-panel' },
                { label: 'Modo edición', sub: 'Editor de mapas en vivo.', click: '#app-edit-mode' },
                { label: 'Skeleton', sub: 'Editor de animaciones.', click: '#app-skel' },
                { label: 'AargScript', sub: 'Scripting del servidor.', click: '#app-aargscript' }
            ]
        }
    ];

    /* ---------------- state ---------------- */
    var root = null;
    var navScroll = null, detailEl = null, chipEl = null, toastEl = null;
    var flat = [];              // [{ section, item }]
    var currentIndex = 0;

    /* ---------------- helpers ---------------- */
    function isAppVisible(id) {
        var el = document.getElementById(id);
        if (!el) return false;
        var cs = window.getComputedStyle(el);
        return cs.display !== 'none' && cs.visibility !== 'hidden';
    }

    function visibleSections() {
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
        link.href = 'css/ui_menu.css?v=2';
        document.head.appendChild(link);
    }

    function build() {
        if (root) return;

        ensureStyles();

        // the legacy tray stays in the DOM, just never shown in console mode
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
            '    <nav class="arg-box arg-nav">' +
            '      <div class="arg-scroll" id="arg-nav-scroll"></div>' +
            '    </nav>' +
            '    <section class="arg-box arg-content">' +
            '      <div class="arg-detail" id="arg-detail"></div>' +
            '    </section>' +
            '  </div>' +
            '  <div class="arg-foot">&#8593;&#8595; mover &middot; ENTER abrir &middot; ESC cerrar</div>' +
            '  <div class="arg-toast" id="arg-toast"></div>' +
            '</div>';

        document.body.appendChild(root);

        navScroll = root.querySelector('#arg-nav-scroll');
        detailEl = root.querySelector('#arg-detail');
        chipEl = root.querySelector('#arg-chip');
        toastEl = root.querySelector('#arg-toast');

        root.querySelector('#arg-close').addEventListener('click', closeConsole);
        root.addEventListener('mousedown', function (e) {
            if (e.target === root) closeConsole();   // backdrop
        });

        renderNav();
        selectIndex(0);
    }

    /* ---------------- render: left list ---------------- */
    function renderNav() {
        flat = [];
        navScroll.innerHTML = '';

        visibleSections().forEach(function (section) {
            var head = document.createElement('div');
            head.className = 'arg-group';
            head.innerHTML = '<img src="items/icons/' + section.icon + '" alt="">' +
                '<span>' + section.label + '</span>';
            navScroll.appendChild(head);

            section.items.forEach(function (item) {
                var idx = flat.length;
                flat.push({ section: section, item: item });

                var b = document.createElement('button');
                b.className = 'arg-item';
                b.type = 'button';
                b.textContent = item.label;
                if (item.disabled) b.setAttribute('disabled', '');

                b.addEventListener('focus', function () { selectIndex(idx, false); });
                b.addEventListener('mouseenter', function () { selectIndex(idx, false); });
                if (!item.disabled) {
                    b.addEventListener('click', function () {
                        selectIndex(idx, false);
                        openCurrent();
                    });
                }
                navScroll.appendChild(b);
            });
        });
    }

    /* ---------------- render: right pane ---------------- */
    function selectIndex(idx, focusRow) {
        if (!flat.length) return;
        if (idx < 0) idx = 0;
        if (idx >= flat.length) idx = flat.length - 1;

        currentIndex = idx;
        var entry = flat[idx];

        var rows = navScroll.querySelectorAll('.arg-item');
        if (focusRow && rows[idx]) rows[idx].focus();

        var html =
            '<div class="arg-detail-kicker">' + entry.section.label + '</div>' +
            '<div class="arg-detail-title">' + entry.item.label + '</div>' +
            (entry.item.sub ? '<div class="arg-detail-sub">' + entry.item.sub + '</div>' : '');

        if (entry.item.disabled) {
            html += '<div class="arg-note">Todavía no está conectado. Entra en la fase 2 ' +
                'cuando el contenido de esta sección se mueva dentro de la consola.</div>';
        } else {
            html += '<button class="arg-open" id="arg-open">Abrir</button>';
        }

        detailEl.innerHTML = html;

        var openBtn = detailEl.querySelector('#arg-open');
        if (openBtn) openBtn.addEventListener('click', openCurrent);
    }

    function openCurrent() {
        var entry = flat[currentIndex];
        if (!entry || entry.item.disabled) return;
        activate(entry.item);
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

        var tray = document.getElementById('app-tray');
        if (tray) tray.classList.remove('open');

        root.classList.add('is-open');

        var rows = navScroll.querySelectorAll('.arg-item:not([disabled])');
        if (rows[currentIndex]) rows[currentIndex].focus();
        else if (rows[0]) rows[0].focus();
    }

    function closeConsole() {
        if (root) root.classList.remove('is-open');
    }

    function toggleConsole() {
        if (isOpen()) closeConsole();
        else openConsole();
    }

    function refreshChip() {
        if (!chipEl) return;
        var p = window.player || {};
        var name = p.username || 'Invitado';
        var lvl = (p.level !== undefined && p.level !== null)
            ? ' &middot; Nv <b>' + p.level + '</b>' : '';
        chipEl.innerHTML = '<b>' + name + '</b>' + lvl;
    }

    /* ---------------- keyboard ---------------- */
    function moveFocus(delta) {
        var rows = navScroll.querySelectorAll('.arg-item:not([disabled])');
        if (!rows.length) return;

        var active = document.activeElement;
        var pos = -1;
        for (var i = 0; i < rows.length; i++) {
            if (rows[i] === active) { pos = i; break; }
        }
        if (pos === -1) {
            // nothing focused yet: land on the nearest enabled row
            var all = Array.prototype.slice.call(navScroll.querySelectorAll('.arg-item'));
            var want = all.indexOf(active) + delta;
            if (want < 0) want = 0;
            if (want >= all.length) want = all.length - 1;
            var target = all[want];
            if (target && !target.hasAttribute('disabled')) target.focus();
            return;
        }

        var next = pos + delta;
        if (next < 0) next = 0;
        if (next >= rows.length) next = rows.length - 1;
        rows[next].focus();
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
            case 'Enter':
                openCurrent();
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
        if (isOpen()) e.stopPropagation();
    }, true);

    /* ---------------- hooks ---------------- */
    // Registered after ui_island.js, so the legacy toggle already ran:
    // we just make sure it ends up closed and the console takes over.
    window.addEventListener('DOMContentLoaded', function () {
        var btn = document.getElementById('menu-toggle');
        if (!btn) return;
        btn.addEventListener('click', openConsole);
    });
})();
