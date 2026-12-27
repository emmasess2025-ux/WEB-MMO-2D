// =========================================================
// 🌐 NETWORK CLIENT & PACKET ROUTER (WEBSOCKET & MSGPACK)
// =========================================================

// Auth UI Elements
var authOverlay = window.authOverlay = window.authOverlay || document.getElementById('auth-overlay');
var authEmail = window.authEmail = window.authEmail || document.getElementById('auth-email');
var authUsername = window.authUsername = window.authUsername || document.getElementById('auth-username');
var authPassword = window.authPassword = window.authPassword || document.getElementById('auth-password');
var authMessage = window.authMessage = window.authMessage || document.getElementById('auth-message');
var loginBtn = window.loginBtn = window.loginBtn || document.getElementById('login-btn');
var registerBtn = window.registerBtn = window.registerBtn || document.getElementById('register-btn');

// --- CONEXIÓN INTELIGENTE (LOCAL vs PRODUCCIÓN) ---
// Flag principal: localhost/127.0.0.1 usa el servidor local; el resto usa Render.
// Para forzar local en LAN/móvil:  ?local=1
// Para apuntar a un servidor explícito: ?ws=ws://192.168.1.5:8080
// Para cambiar el default en código, usa USE_LOCAL_SERVER.
const USE_LOCAL_SERVER = false;
const hostName = window.location.hostname;
const isLocal = hostName === 'localhost' ||
    hostName === '127.0.0.1' ||
    /^10\./.test(hostName) ||
    /^192\.168\./.test(hostName) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(hostName) ||
    (hostName.indexOf('.') === -1 && hostName !== ''); // e.g. http://liros-pc:8794
const netParams = new URLSearchParams(window.location.search);
const forceLocalServer = netParams.get('local') === '1';
const wsOverride = (netParams.get('ws') || '').trim();

const localWsUrl = window.location.hostname
    ? `ws://${window.location.hostname}:8080`
    : 'ws://localhost:8080';
const renderWsUrl = 'wss://my-chat-server-ihxw.onrender.com';
const useLocalServer = USE_LOCAL_SERVER || forceLocalServer || isLocal;
const wsUrl = wsOverride || (useLocalServer ? localWsUrl : renderWsUrl);

window.AargonServer = {
    local: useLocalServer,
    url: wsUrl,
    renderUrl: renderWsUrl
};

try { console.info('[AargonServer]', useLocalServer ? 'local' : 'render', wsUrl); } catch (e) { }

var ws = window.ws = new WebSocket(wsUrl);

// Apply FX library / weapon profiles sent by the server (init, login, fx_update).
function applyFxServerData(data, preferEquipped) {
    if (!data || typeof data !== 'object') return false;
    var lib = data.fxLibrary;
    var profiles = data.fxProfiles;
    if (!Array.isArray(lib) && (!profiles || typeof profiles !== 'object')) return false;
    var preferredWeapon = '';
    if (preferEquipped && data) {
        preferredWeapon = (data.player && data.player.equippedWeapon) || data.equippedWeapon || '';
    }
    try {
        if (window.AargonFxRuntime && typeof window.AargonFxRuntime.setData === 'function') {
            window.AargonFxRuntime.setData(Array.isArray(lib) ? lib : undefined, profiles || undefined);
        }
        if (window.AargonFxStudio && typeof window.AargonFxStudio.applyServerData === 'function') {
            window.AargonFxStudio.applyServerData(lib, profiles, preferredWeapon);
        }
        return true;
    } catch (e) {
        return false;
    }
}
ws.binaryType = "arraybuffer"; // ⚡ THIS IS CRITICAL FOR MESSAGEPACK

// --- BOOT DIAGNOSTICS (visible on phones without a console) ---
var initReceived = false;
var bootDiagEl = null;

function getBootDiagEl() {
    if (bootDiagEl && bootDiagEl.parentNode) return bootDiagEl;
    var host = document.getElementById('loading-content') || document.getElementById('loading-screen');
    if (!host) return null;
    bootDiagEl = document.createElement('div');
    bootDiagEl.id = 'loading-diag';
    bootDiagEl.style.cssText = 'display:none;margin:18px auto 0;max-width:min(90vw,540px);padding:10px 12px;border-radius:10px;background:rgba(0,0,0,0.72);border:1px solid rgba(209,56,59,0.65);color:#ffd7d7;font:12px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace;text-align:left;white-space:pre-wrap;word-break:break-word;pointer-events:auto;';

    var textEl = document.createElement('div');
    textEl.className = 'boot-diag-text';
    bootDiagEl.appendChild(textEl);

    var actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;';

    var retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.textContent = 'Reintentar';
    retryBtn.style.cssText = 'padding:7px 12px;border-radius:8px;border:1px solid rgba(255,255,255,0.25);background:#d1383b;color:#fff;font:600 12px sans-serif;cursor:pointer;';
    retryBtn.onclick = function () { window.location.reload(); };
    actions.appendChild(retryBtn);

    if (useLocalServer) {
        var publicBtn = document.createElement('button');
        publicBtn.type = 'button';
        publicBtn.textContent = 'Usar servidor público';
        publicBtn.style.cssText = 'padding:7px 12px;border-radius:8px;border:1px solid rgba(255,255,255,0.25);background:rgba(255,255,255,0.1);color:#fff;font:600 12px sans-serif;cursor:pointer;';
        publicBtn.onclick = function () {
            var u = new URL(window.location.href);
            u.searchParams.set('ws', renderWsUrl);
            window.location.href = u.toString();
        };
        actions.appendChild(publicBtn);
    }

    bootDiagEl.appendChild(actions);
    host.appendChild(bootDiagEl);
    return bootDiagEl;
}

function showBootDiag(message, isError) {
    var screen = document.getElementById('loading-screen');
    if (!screen || screen.style.display === 'none') return;
    var el = getBootDiagEl();
    if (!el) return;
    el.style.display = 'block';
    el.style.borderColor = isError ? 'rgba(209,56,59,0.85)' : 'rgba(56,239,125,0.55)';
    el.style.color = isError ? '#ffd7d7' : '#d8f5d0';
    var textEl = el.querySelector('.boot-diag-text');
    if (textEl) textEl.textContent = message;
    if (isError) {
        var loadingText = document.getElementById('loading-text');
        if (loadingText) loadingText.innerText = 'ERROR AL INICIAR';
    }
}

function hideBootDiag() {
    if (bootDiagEl) bootDiagEl.style.display = 'none';
}

window.__aargonBootErrorHandler = function (item) {
    var extra = item && item.source ? '\n' + item.source + ':' + item.line : '';
    showBootDiag('Error: ' + (item && item.message ? item.message : 'desconocido') + extra, true);
};

window.AargonNetDiag = {
    url: wsUrl,
    local: useLocalServer,
    get state() { return ws.readyState; },
    get initReceived() { return initReceived; },
    get errors() { return window.__aargonBootErrors || []; }
};

if (typeof MessagePack === 'undefined') {
    showBootDiag('No se pudo cargar MessagePack.\nFalta js/vendor/msgpack.min.js o está bloqueado.', true);
}

if (window.__aargonBootErrors && window.__aargonBootErrors.length > 0) {
    var bootError = window.__aargonBootErrors[window.__aargonBootErrors.length - 1];
    showBootDiag(
        'Error: ' + (bootError.message || 'desconocido') +
        (bootError.source ? '\n' + bootError.source + ':' + bootError.line : ''),
        true
    );
}

if (window.location.protocol === 'https:' && wsUrl.indexOf('ws://') === 0) {
    showBootDiag('La página es HTTPS y el WebSocket es ws://.\nEl navegador lo bloquea. Abre la versión http:// del juego.', true);
}

ws.addEventListener('error', function () {
    showBootDiag('No se pudo conectar al servidor.\n' + wsUrl + '\nComprueba que el teléfono esté en la misma Wi-Fi y que el puerto 8080 sea accesible.', true);
});

ws.addEventListener('close', function () {
    if (!initReceived) {
        showBootDiag('La conexión se cerró antes de iniciar.\n' + wsUrl + '\nEstado: ' + ws.readyState, true);
    }
});

setTimeout(function () {
    if (initReceived) return;
    var state = ws.readyState;
    var reason = state === WebSocket.OPEN
        ? 'Conectado, pero el servidor no envió init.'
        : 'Sin conexión (estado ' + state + ').';
    showBootDiag(reason + '\n' + wsUrl, true);
}, 9000);

function drawNotifHeadIcon() {
    const notifCanvas = document.getElementById('notif-canvas');
    if (!notifCanvas) return;
    const hImg = window.headImg || (typeof headImg !== 'undefined' ? headImg : null);
    if (!hImg || !hImg.complete) return;

    const frameW = window.FRAME_WIDTH || (typeof FRAME_WIDTH !== 'undefined' ? FRAME_WIDTH : 48);
    const headFrameH = hImg.height / 4;
    const drawW = 32;
    const drawH = 32 * (headFrameH / frameW);
    const x = (notifCanvas.width - drawW) / 2;
    const y = (notifCanvas.height - drawH) / 2;

    if (window.AargonPixiIcons) {
        window.AargonPixiIcons.set(notifCanvas, {
            img: hImg,
            sx: 0,
            sy: 0,
            sw: frameW,
            sh: headFrameH,
            targetW: notifCanvas.width,
            targetH: notifCanvas.height,
            x: x,
            y: y,
            w: drawW,
            h: drawH
        });
        return;
    }

    const nCtx = notifCanvas.getContext('2d');
    if (!nCtx) return;
    nCtx.clearRect(0, 0, notifCanvas.width, notifCanvas.height);
    nCtx.drawImage(hImg, 0, 0, frameW, headFrameH, x, y, drawW, drawH);
}

// --- WEBSOCKET CONNECTION STATE ---
if (authMessage) {
    authMessage.style.color = '#f1c40f'; // Yellow
    authMessage.innerText = "Connecting to server...";
}

ws.onopen = () => {
    window.__aargonLoginSuccess = false;
    window.__aargonAutoLoginPending = !!localStorage.getItem('gameToken');
    if (authMessage) {
        authMessage.style.color = 'white';
        authMessage.innerText = "Server connected! Please log in.";
    }

    // Check if we have a saved session token!
    const savedToken = localStorage.getItem('gameToken');
    if (savedToken) {
        if (authMessage) {
            authMessage.style.color = '#f1c40f';
            authMessage.innerText = "Resuming session...";
        }
        ws.send(MessagePack.encode({ type: 'auto_login', token: savedToken }));
    } else {
        if (authMessage) {
            authMessage.innerText = ""; // Clear the "connecting" message
        }
    }
};

// (Dynamic Island handled in js/ui_island.js)
ws.onclose = () => {
    console.error('El servidor ha cerrado la conexión (Render Sleep Mode).');
    const disc = document.getElementById('disconnect-screen');
    if (disc) disc.style.display = 'flex';
};

// --- 🌍 MULTIVERSO: filtro local por planeta (defensivo, el server ya filtra) ---
function _mvId(rec) { return (typeof rec === 'object' && rec !== null) ? (rec.id || rec.itemId) : rec; }
function isItemVisibleLocal(itemId) {
    if (!itemId || itemId === 'none') return true;
    const cat = (window.MASTER_CATALOG && window.MASTER_CATALOG[itemId])
        || (window.FULL_CATALOG && window.FULL_CATALOG[itemId])
        || (typeof WEAPONS !== 'undefined' && WEAPONS[itemId])
        || (window.WEAPONS && window.WEAPONS[itemId]);
    if (!cat) return true; // si aún no tenemos definición, no ocultar (evita parpadeo)
    const c = (cat.category || '').toLowerCase();
    if (['head', 'body', 'hat'].includes(c)) return true; // mounts NO son globales
    const ip = cat.planetId || 'main';
    const cur = (typeof player !== 'undefined' && player && player.currentPlanet) || 'main';
    return ip === cur;
}
window.isItemVisibleLocal = isItemVisibleLocal;
function filterInventoryLocal(inv) {
    if (!Array.isArray(inv)) return inv;
    return inv.filter(rec => isItemVisibleLocal(_mvId(rec)));
}
window.filterInventoryLocal = filterInventoryLocal;
window.TILE_SCRIPTS = window.TILE_SCRIPTS || [];
function refreshTileScriptDatalist() {
    const dl = document.getElementById('tile-script-list');
    if (!dl) return;
    dl.innerHTML = '';
    (window.TILE_SCRIPTS || []).forEach(sid => {
        const o = document.createElement('option');
        o.value = sid;
        dl.appendChild(o);
    });
}
window.refreshTileScriptDatalist = refreshTileScriptDatalist;
window.__tiCd = window.__tiCd || {};
// kind: 'click' | 'step'. El server resuelve el scriptId autoritativamente.
function sendTileInteract(gx, gy, gl, kind) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const key = gx + ',' + gy + ',' + gl + ':' + kind;
    const now = Date.now();
    if (now - (window.__tiCd[key] || 0) < 1000) return;
    window.__tiCd[key] = now;
    ws.send(MessagePack.encode({ type: 'tile_interact', x: gx, y: gy, l: gl, kind: kind }));
}
window.sendTileInteract = sendTileInteract;

// =========================================================
// 💾 PERSISTENCIA LOCAL DEL GUEST (localStorage) + MERGE AL REGISTRAR
// =========================================================
window.getGuestId = function () {
    try {
        let gid = localStorage.getItem('aargon_guest_id');
        if (!gid) { gid = 'g_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36); localStorage.setItem('aargon_guest_id', gid); }
        return gid;
    } catch (e) { return null; }
};
window.saveGuestSnapshot = function () {
    try {
        if (window.__newPlayerReset) return; // no re-guardar si estamos reseteando
        if (!player || !player.isGuest) return;
        const snap = {
            coins: Number(player.coins) || 0,
            gems: Number(player.gems) || 0,
            inventory: player.inventory || [],
            hotbar: player.hotbar || [],
            equipped: player.equipped || {},
            companions: player.companions || []
        };
        localStorage.setItem('aargon_guest_save', JSON.stringify(snap));
    } catch (e) { }
};
window.loadGuestSnapshot = function () {
    try {
        const raw = localStorage.getItem('aargon_guest_save');
        return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
};
window.clearGuestSnapshot = function () {
    try { localStorage.removeItem('aargon_guest_save'); } catch (e) { }
};
// 🧹 Reset total para probar como jugador NUEVO (invitado).
// Uso en consola: resetToNewPlayer()  |  resetToNewPlayer({reload:false})
window.resetToNewPlayer = function (opts) {
    opts = opts || {};
    window.__newPlayerReset = true;
    try {
        ['aargon_guest_id', 'aargon_guest_save', 'aargon_guide_done', 'aargon_guide_target',
            'gameToken', 'gameUsername', 'gameCoins', 'gameHead'].forEach(function (k) {
                localStorage.removeItem(k);
            });
    } catch (e) { }
    try { if (typeof player !== 'undefined' && player) player.isGuest = true; } catch (e) { }
    try { if (typeof ws !== 'undefined' && ws && ws.readyState === WebSocket.OPEN) ws.close(); } catch (e) { }
    if (opts.reload === false) return;
    setTimeout(function () { location.reload(); }, 150);
};
window.newPlayerReset = window.resetToNewPlayer;
// Autoguardado del guest mientras juega
setInterval(() => { if (typeof player !== 'undefined' && player && player.isGuest) window.saveGuestSnapshot(); }, 3000);

function _applyWorldTiles(tiles) {
    if (!tiles || !tiles.length) return;
    for (let i = 0; i < tiles.length; i++) {
        const t = tiles[i];
        const l = t.l || 0;
        worldMap.set(getMapKey(t.x, t.y, l), {
            tileId: t.tileId, l: l, hasCollision: t.hasCollision || false, isSit: t.isSit || false, isSwim: t.isSwim || false,
            ySort: t.ySort || false, ySortBase: (t.ySortBase !== undefined && t.ySortBase !== null) ? t.ySortBase : null,
            triggerType: t.triggerType, destX: t.destX, destY: t.destY, itemId: t.itemId,
            rotation: t.rotation || 0, requiresClick: t.requiresClick || false,
            npcMessage: t.npcMessage || "", scriptId: t.scriptId || "",
            itemRow: t.itemRow || 0, shelfX: t.shelfX || 0, shelfY: t.shelfY || 0,
        });
        if (typeof markChunkDirty === 'function') markChunkDirty(t.x, t.y);
    }
    floorDirty = true;
}

function playDeathFxFor(owner) {
    if (!owner) return;
    var wx = Number(owner.worldX);
    var wy = Number(owner.worldY);
    if (!Number.isFinite(wx) || !Number.isFinite(wy)) {
        wx = Number(owner.targetX) || 0;
        wy = Number(owner.targetY) || 0;
    }
    var rt = window.AargonFxRuntime;
    var deathDir = (Number(owner.frameY) || 0);
    if (rt && typeof rt.playInWorld === 'function') {
        var weaponId = owner.equippedWeapon || 'none';
        try {
            rt.playInWorld(weaponId, 'death', wx, wy, {
                dir: deathDir,
                angle: typeof rt.frameAngle === 'function' ? rt.frameAngle(deathDir) : 0,
                fallbackWeaponId: 'ar_pistol'
            });
        } catch (e) { }
        var hasDeathEvents = false;
        try {
            hasDeathEvents = !!(typeof rt.resolveTimeline === 'function' &&
                rt.resolveTimeline(weaponId, 'death', { fallbackWeaponId: 'ar_pistol' }).length);
        } catch (e) { hasDeathEvents = false; }
        if (!hasDeathEvents && typeof rt.spawnShared === 'function') {
            try {
                var deathFeet = (typeof rt.resolveAnchor === 'function')
                    ? rt.resolveAnchor(weaponId, 'feet', { dir: deathDir, fallbackWeaponId: 'ar_pistol' })
                    : { x: 0, y: 0 };
                rt.spawnShared('footstep_dust', wx + (Number(deathFeet.x) || 0), wy + (Number(deathFeet.y) || 0), {
                    weaponId: weaponId,
                    angle: typeof rt.frameAngle === 'function' ? rt.frameAngle(deathDir) : 0
                });
            } catch (e) { }
        }
        return;
    }
    // Legacy fallback only when FX runtime is unavailable.
    try {
        let n = 0;
        if (typeof DustBurstFromPlayer === 'function') {
            n = DustBurstFromPlayer(wx, wy - 10, owner.__dustSnap) || 0;
        }
        if (!n && typeof DustBurst === 'function') DustBurst(wx, wy - 10);
    } catch (e) { }
}

ws.onmessage = (event) => {
    const data = MessagePack.decode(new Uint8Array(event.data));
    
    if (data.type === 'join_voice_lobby' || data.type === 'webrtc_signal') {
        console.log("?? [URGENT] RECEIVED AT TOP LEVEL OF ONMESSAGE:", data.type);
    }
    // --- NUEVO: SISTEMA UNIFICADO DE REPOSICIÓN (KNOCKBACK Y ANTI-HACK) ---
    if (data.type === 'force_position') {
        window.__aargonBridgeRestoreIds = [];
        if (data.reason === 'knockback') {
            player.kbX = (data.x - player.worldX) / 3;
            player.kbY = (data.y - player.worldY) / 3;

            // 🛑 EL FIX 1: Arrancamos el cronómetro de tambaleo
            player.staggerTimer = Date.now();
            return;
        }
        // 1. Regresar físicamente al personaje
        player.worldX = data.x;
        player.worldY = data.y;
        if (typeof requestBakeCatchup === 'function') requestBakeCatchup(1500);

        // 2. Detener cualquier inercia de movimiento
        player.vx = 0;
        player.vy = 0;
        lastNetworkString = ""; // Obliga al navegador a sincronizarse de golpe

        // 3. Flash rojo y penalti SOLO si es anti-hack real, NO por colisiones con paredes
        if (data.reason === 'antihack' || (!data.reason)) {
            player.speed = (typeof PLAYER_BASE_SPEED !== 'undefined') ? PLAYER_BASE_SPEED : 3.4; // Matar posible speedhack
            if (uiFadeOverlay) {
                uiFadeOverlay.style.background = 'red';
                uiFadeOverlay.style.opacity = '0.5';
                setTimeout(() => {
                    uiFadeOverlay.style.opacity = '0';
                    setTimeout(() => { uiFadeOverlay.style.background = 'black'; }, 200);
                }, 100);
            }
        }
        // reason:'wall' = colisión limpia, sin flash ni penalti
        return; // Detenemos la ejecución
    }

    // --- NEW: BLUEPRINTS (PREFABS) ---
    if (data.type === 'blueprint_list') {
        const listDiv = document.getElementById('prefabs-list');
        if (listDiv) {
            listDiv.innerHTML = '';
            if (!data.blueprints || data.blueprints.length === 0) {
                listDiv.innerHTML = '<div style="color: #aaa; text-align: center; padding: 10px;">No hay prefabs guardados.</div>';
            } else {
                data.blueprints.forEach(bp => {
                    const btn = document.createElement('button');
                    btn.style.background = '#222';
                    btn.style.border = '1px solid #444';
                    btn.style.color = 'white';
                    btn.style.padding = '10px';
                    btn.style.borderRadius = '5px';
                    btn.style.cursor = 'pointer';
                    btn.style.display = 'flex';
                    btn.style.justifyContent = 'space-between';
                    btn.innerHTML = `<span><b>${bp.name}</b></span> <span style="color:#aaa;">(${bp.w}x${bp.h})</span>`;
                    btn.onclick = () => {
                        // Cargar en el pincel
                        selectedGrid = {
                            w: bp.w,
                            h: bp.h,
                            isMultiLayer: bp.isMultiLayer,
                            multiTiles: bp.multiTiles,
                            tiles: []
                        };
                        document.getElementById('prefabs-modal').style.display = 'none';

                        // Auto-cambiar a Paint
                        worldMode = 'paint';
                        mapSelectionBox = null; // ELIMINA EL CUADRO MORADO DESPUES DE EQUIPAR
                        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
                        document.getElementById('world-paint-btn').classList.add('active');
                    };
                    listDiv.appendChild(btn);
                });
            }
        }
        return;
    }

    // --- NEW: AUTHENTICATION RESPONSES ---
    if (data.type === 'auth_error') {
        window.__aargonAutoLoginPending = false;
        authMessage.style.color = '#ff6b6b'; // Red
        authMessage.innerText = data.message;
    } // --- RECIBIR RESPUESTA DE LA TIENDA ---
    else if (data.type === 'soccer_update') {
        if (window.soccerMinigame) {
            window.soccerMinigame.updateBall(data.bx, data.by, data.s1, data.s2);

            // Show scoreboard UI if not already visible
            const sb = document.getElementById('soccer-scoreboard');
            if (sb && sb.style.display === 'none') {
                sb.style.display = 'block';
            }
        }
    }
    else if (data.type === 'companion_update') {
        if (!Array.isArray(player.companions)) player.companions = [];
        player.companions = data.companions || [];
        if (!player.equipped) player.equipped = {};
        player.equipped.companion = player.companions[0] || 'none';
        if (typeof window.saveGuestSnapshot === 'function') window.saveGuestSnapshot();
    }
    else if (data.type === 'block_state') {
        if (!Array.isArray(player.blocked)) player.blocked = [];
        if (data.blocked) { if (!player.blocked.includes(data.targetAccountId)) player.blocked.push(data.targetAccountId); }
        else { player.blocked = player.blocked.filter(x => x !== data.targetAccountId); }
        if (typeof window.refreshBlockBtnLabel === 'function') window.refreshBlockBtnLabel();
        if (typeof showNotification === 'function') showNotification(data.blocked ? 'Jugador bloqueado' : 'Jugador desbloqueado');
    }
    else if (data.type === 'report_sent') {
        alert(data.ok ? 'Reporte enviado. Gracias, lo revisaremos.' : 'No se pudo enviar el reporte.');
    }
    else if (data.type === 'reports_list') {
        if (typeof window.renderAdminReports === 'function') window.renderAdminReports(data.reports || []);
    }
    else if (data.type === 'delete_account_result') {
        if (data.ok) {
            try { localStorage.removeItem('gameToken'); } catch (e) {}
            alert('Tu cuenta ha sido eliminada. Hasta pronto.');
            window.location.reload();
        } else {
            alert(data.message || 'No se pudo eliminar la cuenta.');
        }
    }
    else if (data.type === 'delete_minigame') {
        if (window.soccerMinigame) {
            window.soccerMinigame.ball.active = false;
        }
        const sb = document.getElementById('soccer-scoreboard');
        if (sb) {
            sb.style.display = 'none';
        }
    }
    else if (data.type === 'inventory_update') {
        player.inventory = data.inventory;
        renderInventory();
        if (typeof window.saveGuestSnapshot === 'function') window.saveGuestSnapshot();
    } else if (data.type === 'guide_reward_granted') {
        if (data.ok && typeof data.newCoins === 'number') {
            player.coins = data.newCoins;
            if (typeof window.saveGuestSnapshot === 'function') window.saveGuestSnapshot();
        }
    } else if (data.type === 'bp_xp_added') {
        bpXP = data.totalXP;
        showNotification(`⭐ +${data.amount} BP XP!`);
        renderBattlePass();
    } else if (data.type === 'bp_premium_unlocked') {
        bpPremium = true;
        showNotification(`⭐ PREMIUM PASS UNLOCKED!`);
        renderBattlePass();
    } else if (data.type === 'bp_reward_claimed') {
        bpClaimedFree = data.bpClaimedFree;
        bpClaimedPremium = data.bpClaimedPremium;

        let rw = data.reward;
        let rewardName = rw.type === 'item' ? rw.id : `${rw.amount} ${rw.type}`;
        showNotification(`⭐ Claimed: ${rewardName}`);
        renderBattlePass();
    } else if (data.type === 'task_claimed') {
        myClaimedTasks = data.claimedTasks;
        if (typeof renderTasksModal === 'function') renderTasksModal();
        if (typeof checkTaskBadge === 'function') checkTaskBadge();

        // Texto flotante de éxito
        spawnDamageText(player.worldX, player.worldY, "¡RECOMPENSA!", true);
    } else if (data.type === 'coins_update') {
        player.coins = data.coins;
        const coinsDisplay = document.getElementById('profile-coins-display');
        if (coinsDisplay) coinsDisplay.innerText = player.coins;
    } else if (data.type === 'claim_error') {
        // NUNCA silencies un error en desarrollo. Si falla, el jugador debe saber por qué.
        alert("❌ No se pudo reclamar: " + (data.message || "Error desconocido"));
        // Forzamos a repintar para quitar el estado de "Procesando..."
        if (typeof renderTasksModal === 'function') renderTasksModal();
    } else if (data.type === 'argem_packages_data') {
        const grid = document.getElementById('argems-store-grid');
        if (!grid) return;
        grid.innerHTML = '';

        data.packages.forEach(pkg => {
            const card = document.createElement('div');
            card.className = 'argem-card';

            if (pkg.badge) {
                const badge = document.createElement('div');
                badge.className = 'argem-badge';
                badge.innerText = pkg.badge;
                card.appendChild(badge);
            }

            card.innerHTML += `
                        <div class="argem-icon"><img src="items/icons/argem.png" alt="Argem"></div>
                        <h3 class="argem-title">${escapeHTML(pkg.title || '')}</h3>
                        <div class="argem-amount">${pkg.gemsAmount}</div>
                    `;

            const btn = document.createElement('button');
            btn.className = 'auth-btn argem-buy';
            btn.innerText = pkg.priceString + ' USD';

            btn.onclick = () => {
                if (typeof ws !== 'undefined' && ws && ws.readyState === WebSocket.OPEN) {
                    btn.innerText = "Processing...";
                    ws.send(MessagePack.encode({ type: 'request_purchase_gems', packageId: pkg.id }));
                }
            };
            card.appendChild(btn);
            grid.appendChild(card);
        });

    } else if (data.type === 'stripe_checkout_url') {

        const width = 500;
        const height = 700;
        const left = (screen.width - width) / 2;
        const top = (screen.height - height) / 2;
        window.open(data.url, 'StripeCheckout', `width=${width},height=${height},top=${top},left=${left},scrollbars=yes,resizable=yes`);


        // Refetch packages to reset the buttons back from "Processing..."
        if (typeof ws !== 'undefined' && ws && ws.readyState === WebSocket.OPEN) {
            ws.send(MessagePack.encode({ type: 'get_argem_packages' }));
        }

    } else if (data.type === 'gems_purchase_success') {
        player.gems = data.newGems;
        const balanceDisplay = document.getElementById('argems-balance-display');
        if (balanceDisplay) {
            balanceDisplay.innerHTML = `${player.gems} <img src="items/icons/argem.png" alt="Argem" style="height: 1.2em; vertical-align: text-bottom; filter: drop-shadow(0 0 5px rgba(241,196,15,0.5)); image-rendering: pixelated; image-rendering: crisp-edges;">`;
            // Premium Glow Animation
            balanceDisplay.style.transition = 'all 0.15s cubic-bezier(0.175, 0.885, 0.32, 1.275)';
            balanceDisplay.style.color = '#fff';
            balanceDisplay.style.transform = 'scale(1.4)';
            balanceDisplay.style.textShadow = '0 0 20px #f1c40f, 0 0 40px #fff';

            setTimeout(() => {
                balanceDisplay.style.transition = 'all 1.5s cubic-bezier(0.25, 1, 0.5, 1)';
                balanceDisplay.style.color = '#f1c40f';
                balanceDisplay.style.transform = 'scale(1)';
                balanceDisplay.style.textShadow = '0 0 10px rgba(241,196,15,0.5)';
            }, 150);
        }

        // Show floating text (pool con active)
        if (typeof spawnDamageText === 'function') {
            spawnDamageText(player.worldX, player.worldY, data.message, false, '#f1c40f');
        }

        // Refetch packages to reset the buttons from "Processing..."
        if (typeof ws !== 'undefined' && ws && ws.readyState === WebSocket.OPEN) {
            ws.send(MessagePack.encode({ type: 'get_argem_packages' }));
        }

    } else if (data.type === 'buy_success') {
        // Actualizar billetera e inventario localmente
        player.coins = data.newCoins;
        player.inventory = data.newInventory;
        if (typeof window.saveGuestSnapshot === 'function') window.saveGuestSnapshot();

        // Efectos visuales de éxito
        shopModal.style.display = 'none';
        isShopOpen = false;
        if (window.AargonPixiPreviews && window.AargonPixiPreviews.disposeShop) {
            window.AargonPixiPreviews.disposeShop();
        }

        spawnDamageText(player.worldX, player.worldY, "¡COMPRADO!", true); // Texto verde flotante

        // Actualizar el perfil y la UI
        const coinsDisplay = document.getElementById('profile-coins-display');
        if (coinsDisplay) coinsDisplay.innerText = player.coins;

        // Resetear el botón
        const rawData = weaponsDB[currentShopItemId] || window.MASTER_CATALOG[currentShopItemId];
        buyItemBtn.innerHTML = ` <img src="items/icons/aargon-green.png" class="pixel-icon" style="width: 18px; height: 18px;" alt=""> <span id="shop-item-price">${rawData.price}</span>`;
        buyItemBtn.style.background = 'none';

        // EFECTOS VISUALES DE CELEBRACIÓN A PANTALLA COMPLETA
        const celebOverlay = document.getElementById('purchase-celebration');
        if (celebOverlay) {
            const celebContent = document.getElementById('celebration-content');
            const celebItemName = document.getElementById('celebration-item-name');
            

            if (rawData) {
                celebItemName.innerText = rawData.name;
                const wepData = window.weaponsDB[currentShopItemId];
                const isWep = !!wepData;
                const isRanged = isWep && wepData.type === 'ranged';
                const img = new Image();
                img.crossOrigin = 'anonymous';
                img.src = (typeof window.fixAssetUrl === 'function') ? window.fixAssetUrl(rawData.src) : rawData.src;
                img.onload = () => {
                    const canvas = document.createElement('canvas');
                    let sw = img.naturalWidth;
          let sh = img.naturalHeight;
          let sy = 0;
          let isMount = (img.naturalWidth === 384 && img.naturalHeight === 384);
          let isSpriteWep = !isMount && (img.naturalHeight >= 64 && img.naturalWidth >= 48);

          if (isMount) {
              sw = 96;
              sh = 96;
          } else if (isSpriteWep) {
              sw = 48;
              sh = 64;
              sy = (img.naturalHeight >= 128) ? 64 : 0;
          }
                    canvas.width = sw;
                    canvas.height = sh;
                    const ctx = canvas.getContext('2d');
                    
                    ctx.drawImage(img, 0, sy, sw, sh, 0, 0, sw, sh);
                    const croppedFront = canvas.toDataURL();
                    
                    ctx.globalCompositeOperation = 'source-in';
                    ctx.fillStyle = '#000000';
                    ctx.fillRect(0, 0, sw, sh);
                    const croppedEdge = canvas.toDataURL();
                    
                    document.querySelectorAll('.celeb-item-layer').forEach(layer => {
                        layer.src = croppedFront;
                        if (isMount) {
                            layer.style.transform = layer.style.transform.replace(/rotateZ\([^)]+\)/, 'rotateZ(0deg)');
                        } else {
                            if (layer.style.transform.includes('rotateZ')) {
                                layer.style.transform = layer.style.transform.replace(/rotateZ\([^)]+\)/, 'rotateZ(20deg)');
                            } else {
                                layer.style.transform += ' rotateZ(20deg)';
                            }
                        }
                    });
                    document.querySelectorAll('.celeb-item-layer-black').forEach(layer => {
                        layer.src = croppedEdge;
                        if (isMount) {
                            layer.style.transform = layer.style.transform.replace(/rotateZ\([^)]+\)/, 'rotateZ(0deg)');
                        } else {
                            if (layer.style.transform.includes('rotateZ')) {
                                layer.style.transform = layer.style.transform.replace(/rotateZ\([^)]+\)/, 'rotateZ(20deg)');
                            } else {
                                layer.style.transform += ' rotateZ(20deg)';
                            }
                        }
                    });
                };
            }

            celebOverlay.style.display = 'flex';
            celebOverlay.onclick = () => {
                celebContent.style.transform = 'scale(0)';
                celebContent.style.opacity = '0';
                celebOverlay.style.opacity = '0';
                setTimeout(() => { celebOverlay.style.display = 'none'; }, 600);
            };

            setTimeout(() => {
                celebOverlay.style.opacity = '1';
                celebContent.style.transform = 'scale(1)';
                celebContent.style.opacity = '1';
            }, 50);
        }
    }
    else if (data.type === 'buy_error') {
        // Resetear el botón y mostrar el error (ej: No tienes dinero)
        const rawData = weaponsDB[currentShopItemId] || window.MASTER_CATALOG[currentShopItemId];
        buyItemBtn.innerHTML = ` <img src="items/icons/aargon-green.png" class="pixel-icon" style="width: 18px; height: 18px;" alt=""> <span id="shop-item-price">${rawData.price}</span>`;
        buyItemBtn.style.background = 'none';

        // Usamos una alerta rápida (o puedes cambiarlo por tu sistema de notificaciones en el futuro)
        alert("❌ " + data.message);
    } else if (data.type === 'register_success') {
        authMessage.style.color = '#4cd137'; // Green
        authMessage.innerText = data.message;
    } else if (data.type === 'trigger_tutorial') {
        // Tutorial antiguo retirado (ahora lo cubre la guía de Boba). Ignorar.
    } else if (data.type === 'feedback_success') {
        // Restaurar botón
        const _fbBtn = document.getElementById('submit-feedback-btn');
        if (_fbBtn) {
            _fbBtn.innerText = (typeof t === 'function') ? t('feedback.submit') : "Submit";
            _fbBtn.disabled = false;
        }
        const _fbModal = document.getElementById('feedback-modal');
        if (_fbModal) _fbModal.style.display = 'none';
        const _fbInput = document.getElementById('feedback-input');
        if (_fbInput) _fbInput.value = '';
        const _fbErr = document.getElementById('feedback-error');
        if (_fbErr) _fbErr.textContent = '';

        // Mostrar el nuevo Modal de Éxito en lugar de alert()
        const _fbMsg = document.getElementById('feedback-success-msg');
        if (_fbMsg && data.message) _fbMsg.innerText = data.message;
        const _fbSuccessModal = document.getElementById('feedback-success-modal');
        if (_fbSuccessModal) _fbSuccessModal.style.display = 'flex';

        spawnDamageText(player.worldX, player.worldY, "Feedback Sent!", true);
    }// --- RECIBIR LISTA DE TODOS MIS SQUADS ---
    else if (data.type === 'my_squads_list_data') {
        squadsListContainer.innerHTML = "";

        data.squads.forEach(sq => {
            const row = document.createElement('div');
        // row styling matching the refined squad modal
        const isLeader = !!sq.isLeader;
        row.style.background = isLeader ? "rgba(241, 196, 15, 0.10)" : "rgba(0, 0, 0, 0.45)";
        row.style.border = "0px solid transparent";
        row.style.borderRadius = "3px"; row.style.padding = "12px"; row.style.cursor = "pointer";
        row.style.display = "flex"; row.style.justifyContent = "space-between"; row.style.alignItems = "center";

        // Logo only when the leader actually set one (no generated placeholder)
        const logoHtml = sq.logo
            ? `<img src="${escapeHTML(sq.logo)}" alt="" style="width: 42px; height: 42px; border-radius: 3px; object-fit: cover; border: none;" onerror="this.remove()">`
            : '';

        row.innerHTML = `
                        <div style="display: flex; align-items: center; gap: 12px;">
                            ${logoHtml}
                            <div>
                                <div style="color: #fff; font-weight: bold; font-family: sans-serif; font-size: 15px;">
                                    ${escapeHTML(sq.name)}
                                </div>
                            </div>
                        </div>
                    `;

            row.onclick = () => {
                lastSquadMenu = 'list'; // <--- ✨ ¡NUEVO! Memorizamos que vinimos de Mis Squads
                ws.send(MessagePack.encode({ type: 'get_squad_details', squadId: sq.id }));
            }; squadsListContainer.appendChild(row);
        });
        squadListModal.style.display = 'flex';
    } else if (data.type === 'squad_search_results') {
        renderSquadSearchResults(data.results);
    }
    // --- RECIBIR DETALLES DE UN SQUAD DE FORMA SILENCIOSA (Background) ---
    else if (data.type === 'my_squad_data_silent') {
        window.mySquadData = data.squad; // Solo guarda en RAM sin abrir la UI
    }
    // --- RECEIVE ADMIN VOICE CHAT ---
    else if (data.type === 'admin_voice_status') {
        if (data.playerId && otherPlayers[data.playerId]) {
            otherPlayers[data.playerId].isSpeaking = data.isSpeaking;
        }
        if (data.isSpeaking) {
            if (typeof resetVoiceMediaSource === 'function') resetVoiceMediaSource();
            // iOS Fallback: prepare for new message
            if (typeof iosVoiceFallbackActive !== 'undefined' && iosVoiceFallbackActive) {
                if (typeof voiceAccumulator !== 'undefined') voiceAccumulator = [];
            }
        } else {
            // iOS Fallback: Play accumulated message when admin stops speaking!
            // Añadimos un pequeño retraso de 300ms para asegurar que el ÚLTIMO fragmento llegue antes de reproducir.
            if (typeof iosVoiceFallbackActive !== 'undefined' && iosVoiceFallbackActive && typeof voiceAccumulator !== 'undefined') {
                setTimeout(() => {
                    if (voiceAccumulator.length > 0) {
                        try {
                            const blob = new Blob([voiceHeader, ...voiceAccumulator], { type: 'audio/webm' });
                            const url = URL.createObjectURL(blob);
                            if (typeof globalIosAudio !== 'undefined') {
                                globalIosAudio.src = url;
                                globalIosAudio.play().catch(e => console.warn("iOS Fallback Block:", e));
                            }
                        } catch (e) { }
                        voiceAccumulator = [];
                    }
                }, 400);
            }
        }
    }
    else if (data.type === 'admin_voice_chunk') {
        if (typeof handleAdminVoiceChunk === 'function') {
            handleAdminVoiceChunk(data.audio, data.adminX, data.adminY);
        }
    }
    // --- RECIBIR DETALLES DE UN SQUAD AL HACER CLIC ---
    else if (data.type === 'my_squad_data') {
        // 🔮 FIX: Ocultar todas las listas previas y Mostrar la pantalla de Detalles
        if (typeof squadListModal !== 'undefined') squadListModal.style.display = 'none';
        const searchModal = document.getElementById('squad-search-modal');
        if (searchModal) searchModal.style.display = 'none';
        const lbModal = document.getElementById('squad-leaderboard-modal');
        if (lbModal) lbModal.style.display = 'none';
        if (typeof mySquadModal !== 'undefined') mySquadModal.style.display = 'flex';

        const sq = data.squad;
        window.mySquadData = sq; // Save for tasks menu
        document.getElementById('my-squad-title').innerText = sq.name;
        const memberNumEl = document.getElementById('my-squad-member-count-num');
        if (memberNumEl) memberNumEl.innerText = String(sq.members.length + 1);

        // Base minutes (same stat shown in the leaderboard)
        const baseTimeEl = document.getElementById('my-squad-base-time');
        if (baseTimeEl) {
            const baseMins = Number(sq.territoryTimeMinutes || 0) || 0;
            baseTimeEl.textContent = (typeof t === 'function')
                ? t('squad.baseTime').replace('{n}', baseMins)
                : `Base: ${baseMins} min`;
        }

        // Description + clan look (customization tool)
        if (typeof window.applySquadCustomization === 'function') {
            window.applySquadCustomization(Object.assign({}, sq.customization || {}, {
                description: sq.description || ''
            }));
        }

        // Poner el Logo en Grande (nada si todavía no hay logo)
        const logoContainer = document.getElementById('my-squad-logo-container');
        const infoPanelEl = document.getElementById('my-squad-info-panel');
        if (logoContainer) {
            const _logoUrl = String(sq.logo || '').trim();
            if (_logoUrl && typeof window.renderSquadLogo === 'function') {
                logoContainer.style.display = 'flex';
                if (infoPanelEl) infoPanelEl.classList.remove('no-logo');
                window.renderSquadLogo(logoContainer, _logoUrl, sq.name, false);
                const _img = logoContainer.querySelector('img');
                if (_img) _img.onerror = () => {
                    logoContainer.innerHTML = '';
                    logoContainer.style.display = 'none';
                    if (infoPanelEl) infoPanelEl.classList.add('no-logo');
                };
            } else {
                logoContainer.innerHTML = '';
                logoContainer.style.display = 'none';
                if (infoPanelEl) infoPanelEl.classList.add('no-logo');
            }
        }
        
        const isLeader = (sq.leader && (sq.leader.id === player.accountId || sq.leader.accountId === player.accountId || sq.leader.name === player.username));
        const isMember = isLeader || (sq.members && sq.members.some(m => (m.accountId && m.accountId === player.accountId) || (m.name && m.name === player.username)));

        // Customize is leader-only (client gate; the server enforces it too)
        window.isMySquadLeader = !!isLeader;
        const customizeBtn = document.getElementById('open-squad-customize');
        if (customizeBtn) customizeBtn.style.display = isLeader ? 'block' : 'none';
        if (!isLeader) {
            const customizeModal = document.getElementById('squad-customize-modal');
            if (customizeModal) customizeModal.style.display = 'none';
        }

        // Mostrar botón de "Editar" SOLO si soy el líder
        const editBtn = document.getElementById('edit-squad-btn');
        if (isLeader) {
            editBtn.style.display = 'flex';
            editBtn.onclick = () => {
                originalSquadName = sq.name;
                currentEditSquadId = sq.id;
                editSquadNameInput.value = sq.name;
                editSquadLogoInput.value = sq.logo || "";
                squadEditMsg.innerText = "";
                if (typeof window.setEditSquadSaveLabel === 'function') {
                    window.setEditSquadSaveLabel((typeof t === 'function') ? t('profile.save') : "Guardar");
                } else {
                    confirmEditSquad.innerText = "Guardar";
                }
                const _infoTip = document.getElementById('edit-squad-info-tip');
                if (_infoTip) _infoTip.hidden = true;
                const previewName = document.getElementById('edit-squad-name-preview');
                if (previewName) previewName.innerText = sq.name;
                const previewLogo = document.getElementById('edit-squad-logo-preview');
                if (previewLogo) {
                    if (typeof window.renderEditSquadLogo === 'function') {
                        window.renderEditSquadLogo(previewLogo, sq.logo);
                    }
                }
                mySquadModal.style.display = 'none';
                squadEditModal.style.display = 'flex';
            };
        } else {
            editBtn.style.display = 'none';
        }

        // --- LÓGICA DE BOTONES DE ACCIÓN (EQUIPAR TAG Y ABANDONAR) ---
        const toggleTagBtn = document.getElementById('toggle-squad-tag-btn');
        const leaveBtn = document.getElementById('leave-squad-btn');

        if (isMember) {
            // 1. Botón de Equipar / Desequipar Tag
            if (toggleTagBtn) {
                toggleTagBtn.style.display = 'block';
                const isTagEquipped = (player.squad === sq.id);

                // Same look as Members / Customize: no colour accents
                toggleTagBtn.style.background = '';
                toggleTagBtn.style.color = '';
                toggleTagBtn.style.border = '';

                if (isTagEquipped) {
                    toggleTagBtn.setAttribute('data-i18n', 'squad.tagEquipped');
                } else {
                    toggleTagBtn.setAttribute('data-i18n', 'squad.tagEquip');
                }
                if (typeof window.applyTranslations === 'function') window.applyTranslations();

                toggleTagBtn.onclick = () => {
                    toggleTagBtn.removeAttribute('data-i18n');
                    toggleTagBtn.innerText = (typeof t === 'function') ? t('squad.processing') : "Processing...";
                    ws.send(MessagePack.encode({ type: 'toggle_squad_tag', squadId: sq.id }));
                };
            }

            // 2. Botón de Abandonar Clan (Solo para miembros que no sean el líder)
            if (leaveBtn) {
                if (isLeader) {
                    leaveBtn.style.display = 'none';
                } else {
                    leaveBtn.style.display = 'block';
                    leaveBtn.innerText = (typeof t === 'function') ? t('squad.leave') : "Leave";
                    leaveBtn.onclick = () => {
                        const doLeave = () => {
                            leaveBtn.removeAttribute('data-i18n');
                            leaveBtn.innerText = (typeof t === 'function') ? t('squad.leaving') : "Leaving...";
                            ws.send(MessagePack.encode({ type: 'leave_squad', squadId: sq.id }));
                        };
                        if (typeof window.showSquadLeaveConfirm === 'function') {
                            window.showSquadLeaveConfirm(leaveBtn, doLeave);
                        } else {
                            const confirmMsg = (typeof t === 'function')
                                ? t('squad.leaveConfirm').replace('{name}', sq.name)
                                : `Leave the clan "${sq.name}"?`;
                            if (confirm(confirmMsg)) doLeave();
                        }
                    };
                }
            }
        } else {
            // Modo solo lectura / búsqueda: Ocultar botones de Equipar y Abandonar
            if (toggleTagBtn) toggleTagBtn.style.display = 'none';
            if (leaveBtn) leaveBtn.style.display = 'none';
        }

        // Dibujar miembros
        renderSquadGrid(sq);

    }
    else if (data.type === 'squad_customization_saved') {
        if (window.mySquadData) {
            window.mySquadData.customization = data.customization;
            if (typeof data.description === 'string') window.mySquadData.description = data.description;
        }
        if (typeof window.applySquadCustomization === 'function') {
            window.applySquadCustomization(Object.assign({}, data.customization || {}, {
                description: (typeof data.description === 'string')
                    ? data.description
                    : ((window.mySquadData && window.mySquadData.description) || '')
            }));
        }
    }// --- RECIBIR DATOS DEL LEADERBOARD ---
    else if (data.type === 'squad_leaderboard_data') {
        currentLeaderboardData = {
            squads: data.squads,
            liveBases: data.liveBases
        };
        renderLeaderboard(); // Dibuja la pestaña actualmente seleccionada
    }// --- RESPUESTA: TAG EQUIPADO / DESEQUIPADO ---
    else if (data.type === 'toggle_squad_success') {
        // Actualizar mi propia memoria RAM con todos los atributos y poderes del nuevo squad
        player.squad = data.isActive ? data.squadId : null;
        player.squadName = data.squadName || null;
        player.squadLogo = data.squadLogo || null;
        player.squadCanInvite = !!data.squadCanInvite;
        player.squadCanKick = !!data.squadCanKick;
        player.squadCanAssignRoles = !!data.squadCanAssignRoles;
        player.isLeader = !!data.isLeader;
        player.squadRole = data.squadRole || null;
        player.squadTitle = data.squadTitle || null;

        // Actualizar botón de chat de clan en la isla dinámica
        if (document.getElementById('island-squad-chat-btn')) {
            document.getElementById('island-squad-chat-btn').style.display = player.squad ? 'flex' : 'none';
        }
        if (typeof updateSquadChatButton === 'function') updateSquadChatButton();

        // Solo si el modal de clan estaba abierto, refrescar detalles
        const mySquadModal = document.getElementById('my-squad-modal');
        if (mySquadModal && mySquadModal.style.display === 'flex' && data.squadId) {
            ws.send(MessagePack.encode({ type: 'get_squad_details', squadId: data.squadId }));
        }
    }
    else if (data.type === 'squad_leave_success') {
        if (typeof mySquadModal !== 'undefined') mySquadModal.style.display = 'none';
        if (typeof squadListModal !== 'undefined') {
            squadListModal.style.display = 'flex';
            ws.send(MessagePack.encode({ type: 'get_my_squads_list' }));
        } else if (typeof squadMainModal !== 'undefined') {
            squadMainModal.style.display = 'flex';
        }
        updateSquadChatButton();
    }
    else if (data.type === 'edit_squad_success') {
        if (data.newCoins !== undefined) {
            player.coins = data.newCoins;
            const coinsDisplay = document.getElementById('profile-coins-display');
            if (coinsDisplay) coinsDisplay.innerText = player.coins;
        }
        player.squadName = data.squadName;
        player.squadLogo = data.squadLogo;

        // Sin alert(): el botón pasa a "Guardado" con su icono y vuelve a Mi Clan
        const btnEdit = document.getElementById('confirm-edit-squad');
        if (btnEdit) {
            if (typeof window.setEditSquadSaveLabel === 'function') {
                window.setEditSquadSaveLabel((typeof t === 'function') ? t('squad.edit.saved') : "Guardado");
            }
            setTimeout(() => {
                const editEl = document.getElementById('squad-edit-modal');
                const myEl = document.getElementById('my-squad-modal');
                if (editEl) editEl.style.display = 'none';
                if (myEl) myEl.style.display = 'flex';
                if (typeof window.setEditSquadSaveLabel === 'function') {
                    window.setEditSquadSaveLabel((typeof t === 'function') ? t('profile.save') : "Guardar");
                }
            }, 1200);
        }

        // Volvemos a pedir los detalles para que la imagen se actualice mágicamente
        ws.send(MessagePack.encode({ type: 'get_squad_details', squadId: data.squadId }));
    }
    else if (data.type === 'edit_squad_error') {
        document.getElementById('squad-edit-msg').innerText = data.message;
        if (typeof window.setEditSquadSaveLabel === 'function') {
            window.setEditSquadSaveLabel((typeof t === 'function') ? t('squad.edit.retry') : "Reintentar");
        } else {
            document.getElementById('confirm-edit-squad').innerText = "Reintentar";
        }
    }
    // --- NO TIENE SQUADS ---
    else if (data.type === 'no_squads_found') {
        alert("Aún no perteneces a ningún Squad. ¡Crea uno o busca uno al cual unirte!");
    }
    else if (data.type === 'no_squad') {
        alert("Aún no perteneces a ningún Squad. ¡Crea uno o busca uno al cual unirte!");
    }// --- ÉXITO DE CLAN (CREAR, ACEPTAR O INVITAR) ---
    else if (data.type === 'squad_success') {
        if (data.newCoins !== undefined) {
            player.coins = data.newCoins;
            const coinsDisplay = document.getElementById('profile-coins-display');
            if (coinsDisplay) coinsDisplay.innerText = player.coins;
        }

        if (data.squadName !== undefined) {
            player.squadName = data.squadName;
            player.squadLogo = data.squadLogo;
            player.squad = data.squadId;
        }

        // 1. ¿Viene del botón de invitar en el perfil?
        const inviteBtn = document.getElementById('invite-squad-btn');
        if (inviteBtn && (inviteBtn.dataset.inviting === 'true' || inviteBtn.disabled || (inviteBtn.innerText && inviteBtn.innerText.includes('Enviando')))) {
            inviteBtn.dataset.inviting = 'false';
            inviteBtn.innerText = "✓ Invitación Enviada";
            inviteBtn.style.background = "#2ecc71";
            inviteBtn.style.borderColor = "#27ae60";
            inviteBtn.style.color = "white";

            if (typeof spawnDamageText === 'function') {
                spawnDamageText(player.worldX, player.worldY, "¡Invitación enviada!", true);
            }

            setTimeout(() => {
                inviteBtn.innerText = "Invitar al Clan";
                inviteBtn.style.fontSize = "15px";
                inviteBtn.style.background = "rgba(155, 89, 182, 0.2)";
                inviteBtn.style.borderColor = "#9b59b6";
                inviteBtn.style.color = "white";
                inviteBtn.disabled = false;
            }, 3000);
            return;
        }

        // 2. ¿Viene de fundar un clan nuevo? Mutamos el botón.
        const createBtn = document.getElementById('confirm-create-squad');
        if (createBtn && (createBtn.innerText.includes('Creando') || createBtn.disabled)) {
            createBtn.style.display = "none";

            const goBtn = document.getElementById('go-to-new-squad-btn');
            if (goBtn) {
                goBtn.style.display = "flex";
                goBtn.onclick = () => {
                    document.getElementById('squad-create-modal').style.display = 'none';
                    createBtn.style.display = "flex";
                    if (typeof window.setCreateSquadLabel === 'function') {
                        window.setCreateSquadLabel("2000", { price: true });
                    } else {
                        createBtn.innerText = "2000";
                    }
                    goBtn.style.display = "none";
                    lastSquadMenu = 'main';
                    ws.send(MessagePack.encode({ type: 'get_squad_details', squadId: data.squadId }));
                };
            }
            return;
        }

        // 3. Fallback silencioso (Ej. Aceptaste un invite de la Isla Dinámica)
        if (typeof spawnDamageText === 'function') {
            spawnDamageText(player.worldX, player.worldY, "¡Clan Actualizado!", true);
        }
        updateSquadChatButton();
    }
    else if (data.type === 'player_profile_data') {
        if (typeof window.updateProfileModalWithData === 'function') {
            window.updateProfileModalWithData(data.profile, data.targetId);
        }
    }
    else if (data.type === 'profile_customization_saved') {
        if (window.player) {
            window.player.profileCustomization = data.customization;
            window.player.customization = data.customization;
        }
        if (typeof window.applyProfileCustomization === 'function') {
            window.applyProfileCustomization(data.customization);
        }
        if (typeof window.setProfileCustomizeState === 'function') {
            window.setProfileCustomizeState(data.customization);
        }
    }
    else if (data.type === 'squad_error') {
        // 1. Mensajes del creador de Squads
        const createMsg = document.getElementById('squad-create-msg');
        if (createMsg) {
            createMsg.style.color = "#ff6b6b";
            createMsg.innerText = data.message;
        }
        const confirmBtn = document.getElementById('confirm-create-squad');
        if (confirmBtn) {
            if (typeof window.setCreateSquadLabel === 'function') {
                window.setCreateSquadLabel("2000", { price: true });
            } else {
                confirmBtn.innerText = "2000";
            }
        }

        // 2. Botón de Invitación de Perfil (Inyectar el error en el botón)
        const inviteBtn = document.getElementById('invite-squad-btn');
        if (inviteBtn && (inviteBtn.dataset.inviting === 'true' || inviteBtn.disabled || (inviteBtn.innerText && inviteBtn.innerText.includes('Enviando')))) {
            inviteBtn.dataset.inviting = 'false';
            inviteBtn.innerText = "❌ " + (data.message || 'Error');
            inviteBtn.style.fontSize = "12px";
            inviteBtn.style.background = "#e74c3c";
            inviteBtn.style.borderColor = "#c0392b";
            inviteBtn.style.color = "white";

            setTimeout(() => {
                inviteBtn.innerText = "Invitar al Clan";
                inviteBtn.style.fontSize = "15px";
                inviteBtn.style.background = "rgba(155, 89, 182, 0.2)";
                inviteBtn.style.borderColor = "#9b59b6";
                inviteBtn.style.color = "white";
                inviteBtn.disabled = false;
            }, 2500);
        }
    }
    else if (data.type === 'update_permissions') {
        player.squadCanInvite = !!data.canInvite;
        if (typeof data.canKick !== 'undefined') player.squadCanKick = !!data.canKick;
        if (typeof data.canAssignRoles !== 'undefined') player.squadCanAssignRoles = !!data.canAssignRoles;
        if (typeof data.title !== 'undefined') player.squadTitle = data.title;

        // Solo si el modal de squad YA estaba abierto por el usuario, refrescar silenciosamente
        const mySquadModal = document.getElementById('my-squad-modal');
        if (mySquadModal && mySquadModal.style.display === 'flex' && player.squad && typeof ws !== 'undefined' && ws.readyState === WebSocket.OPEN) {
            ws.send(MessagePack.encode({ type: 'get_squad_details', squadId: player.squad }));
        }
    }
    /// --- RECIBIR HISTORIAL DE PM ---
    else if (data.type === 'pm_history') {
        if (currentChatTargetId === data.targetAccountId) {
            pmTargetName.innerText = data.targetUsername;
            currentChatTargetName = data.targetUsername;

            // Extraemos la cabeza de forma segura
            currentChatTargetHead = (data.targetEquipped && data.targetEquipped.head) ? data.targetEquipped.head : 'head_default';

            // 👇 NUEVO: Dibujar el Avatar del encabezado (Header) con la cabeza correcta
            const pmHeaderAvatar = document.getElementById('pm-header-avatar');
            if (pmHeaderAvatar) {
                pmHeaderAvatar.innerHTML = "";
                pmHeaderAvatar.appendChild(createAvatarCanvas(44, data.targetAccountId, currentChatTargetHead));
            }

            renderPMHistory(data.history);
        }
    }// --- RECIBIR LISTA DE AMIGOS ---
    else if (data.type === 'friends_list_data') {
        renderFriendsList(data.friends);
    }
    // 👇 PEGA ESTO NUEVO AQUÍ 👇
    // --- RESPUESTA: AMIGO ELIMINADO ---
    else if (data.type === 'friend_removed') {
        if (player.friends) {
            // Lo borramos de la memoria RAM local
            player.friends = player.friends.filter(id => id !== data.targetId);
        }
        alert("Amigo eliminado de tu lista.");
        // Actualizamos la ventana gráfica pidiéndole la nueva lista al servidor
        ws.send(MessagePack.encode({ type: 'get_friends_list' }));
    }// --- RECIBIR RESULTADOS DE LA BÚSQUEDA ---
    else if (data.type === 'search_players_results') {
        renderSearchResults(data.results);
    }
    // 👆 HASTA AQUÍ 👆// --- RECIBIR LISTA DEL INBOX ---
    // 👆 HASTA AQUÃ  👆// --- RECIBIR LISTA DEL INBOX ---
    else if (data.type === 'inbox_data') {
        renderInbox(data.inbox);
    }
    // --- RECIBIR NUEVO PM (NOTIFICACIÓN) ---
    else if (data.type === 'receive_pm') {
        if (currentChatTargetId === data.senderAccountId && document.getElementById('pm-modal').style.display === 'flex') {
            renderPMHistory(data.history);
        } else {
            if (!unreadPMs.includes(data.senderAccountId)) {
                unreadPMs.push(data.senderAccountId);
            }
            const badge = document.getElementById('notif-badge');
            if (badge) {
                badge.style.display = 'flex';
                badge.innerText = unreadPMs.length;
            }
            const notifBtn = document.getElementById('island-notif-btn');
            if (notifBtn) {
                notifBtn.classList.remove('icon-pop-anim');
                void notifBtn.offsetWidth; // Trigger reflow
                notifBtn.classList.add('icon-pop-anim');
            }
            if (typeof wakeUpIsland === 'function') wakeUpIsland(5000);
            if (typeof triggerIslandGlow === 'function') triggerIslandGlow('#3498db'); // Blue glow for PM
        }
    }// --- SQUAD CHAT (RADIO) ---
    else if (data.type === 'squad_chat_history') {
        const sqHistoryContainer = document.getElementById('squad-chat-history-container');
        sqHistoryContainer.innerHTML = "";
        if (data.history.length === 0) {
            sqHistoryContainer.innerHTML = '<div style="text-align:center; color:#777; font-size: 12px; margin-top:20px; font-style:italic;">Radio silenciosa.</div>';
        } else {
            data.history.forEach(msg => sqHistoryContainer.appendChild(buildSquadChatBubble(msg)));
            sqHistoryContainer.scrollTop = sqHistoryContainer.scrollHeight;
        }
    }
    // --- NUEVO: WEBRTC VOICE LOBBY ---
        else if (data.type === 'webrtc_signal') {
            console.log("NET_CLIENT WEBRTC SIGNAL:", data);
            if (window.handleWebRTCSignal) window.handleWebRTCSignal(data);
        }
        else if (data.type === 'join_voice_lobby' || data.type === 'leave_voice_lobby' || data.type === 'voice_mute_status' || data.type === 'voice_lobby_state_response') {
            console.log("NET_CLIENT VOICE LOBBY EVENT:", data);
            if (window.handleVoiceLobbyUpdate) window.handleVoiceLobbyUpdate(data);
        }
      else if (data.type === 'new_squad_chat') {
        const sqHistoryContainer = document.getElementById('squad-chat-history-container');
        const sqChatModal = document.getElementById('squad-chat-modal');
        const sqBadge = document.getElementById('squad-notif-badge');

        // 1. Detectar la prioridad de la mención
        const textLower = data.message.text.toLowerCase();
        let incomingMention = 'none';

        if (textLower.includes(`@${player.username.toLowerCase()}`)) incomingMention = 'personal';
        else if (textLower.includes('@important')) incomingMention = 'important';
        else if (textLower.includes('@everyone')) incomingMention = 'everyone';

        // Si la ventana está abierta, lo añadimos a la plática
        if (sqChatModal.style.display === 'flex') {
            if (sqHistoryContainer.innerHTML.includes("Radio silenciosa")) sqHistoryContainer.innerHTML = "";
            sqHistoryContainer.appendChild(buildSquadChatBubble(data.message));
            sqHistoryContainer.scrollTop = sqHistoryContainer.scrollHeight;
        }
        // Si la ventana está cerrada, gestionamos el Badge Dinámico
        else {
            unreadSquadMessages++;

            // Solo actualiza el color si viene una mención (o si ya había una, la sobreescribe)
            if (incomingMention !== 'none') {
                squadMentionType = incomingMention;
            }

            if (sqBadge) {
                sqBadge.style.display = 'flex';

                // Mutar color y texto según la última mención recibida
                if (squadMentionType === 'personal') {
                    sqBadge.innerText = `@${unreadSquadMessages}`;
                    sqBadge.style.background = "#f1c40f"; // Amarillo brillante
                    sqBadge.style.color = "black";
                }
                else if (squadMentionType === 'important') {
                    sqBadge.innerText = `!${unreadSquadMessages}`;
                    sqBadge.style.background = "#e67e22"; // Naranja de alerta
                    sqBadge.style.color = "white";
                }
                else if (squadMentionType === 'everyone') {
                    sqBadge.innerText = `*${unreadSquadMessages}`;
                    sqBadge.style.background = "#9b59b6"; // Morado global
                    sqBadge.style.color = "white";
                }
                else {
                    sqBadge.innerText = unreadSquadMessages;
                    sqBadge.style.background = "#e74c3c"; // Rojo normal sin mención
                    sqBadge.style.color = "white";
                }
            }
            if (typeof wakeUpIsland === 'function') wakeUpIsland(5000);
        }
    }
    else 
        if (data.type === 'discovery_planets_list') {
            const listContainer = document.getElementById('discovery-list');
            if (!listContainer) return;
            
            listContainer.innerHTML = '';
            
            if (!data.planets || data.planets.length === 0) {
                listContainer.innerHTML = '<div style="color: #888; text-align: center; grid-column: 1 / -1; padding-top: 50px; font-family: sans-serif;">A�n no hay mundos p�blicos.</div>';
                return;
            }
            
            data.planets.forEach(p => {
                const card = document.createElement('div');
                card.style.cssText = 'background: #2a2a2a; border-radius: 8px; overflow: hidden; display: flex; flex-direction: column; cursor: pointer; transition: 0.2s; border: 1px solid #444;';
                card.onmouseover = () => { card.style.transform = 'translateY(-5px)'; card.style.borderColor = '#3498db'; card.style.boxShadow = '0 5px 15px rgba(52, 152, 219, 0.4)'; };
                card.onmouseout = () => { card.style.transform = 'translateY(0)'; card.style.borderColor = '#444'; card.style.boxShadow = 'none'; };
                card.onclick = () => {
                    // Send Join Request
                    ws.send(MessagePack.encode({ type: 'req_join_planet', planetId: p.planetId }));
                    if (window.closeDiscoveryModal) window.closeDiscoveryModal();
                };
                
                // Placeholder Image
                const img = document.createElement('div');
                img.style.cssText = 'height: 140px; background: #111; display: flex; justify-content: center; align-items: center; color: #555; font-size: 40px; border-bottom: 1px solid #333;';
                img.innerHTML = '&#127758;'; // World icon
                
                const info = document.createElement('div');
                info.style.cssText = 'padding: 15px; display: flex; flex-direction: column; gap: 8px;';
                
                const title = document.createElement('div');
                title.style.cssText = 'color: white; font-family: sans-serif; font-weight: bold; font-size: 16px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;';
                title.innerText = p.name;
                
                const stats = document.createElement('div');
                stats.style.cssText = 'display: flex; justify-content: space-between; color: #aaa; font-family: sans-serif; font-size: 12px;';
                stats.innerHTML = '<span>&#128101; Max: ' + p.maxPlayers + '</span><span>&#128065; ' + (p.visits || 0) + ' Visitas</span>';
                
                info.appendChild(title);
                info.appendChild(stats);
                card.appendChild(img);
                card.appendChild(info);
                listContainer.appendChild(card);
            });
            return;
        }

        if (data.type === 'init') {
        initReceived = true;
        window.__aargonInitReceived = true;
        applyFxServerData(data, true);
        hideBootDiag();
        // If login_success already arrived on this socket, an init flagged as
        // guest is the stale pre-auth snapshot: don't let it roll back account
        // position, hotbar or equipment to spawn/defaults.
        const ignoreGuestState = !!(data.isGuest && (window.__aargonLoginSuccess || window.__aargonAutoLoginPending));
        // 🚨 ACTUALIZA EL BOTÓN TAN PRONTO COMO ENTRA EL JUGADOR
        updateSquadChatButton();
        if(authOverlay) authOverlay.style.pointerEvents = 'none';
        // 💿 GUARDAR LA PLAYLIST
        bgmPlaylist = data.playlist || [];
        if(authOverlay) authOverlay.style.opacity = '0';
        window.PATCH_NOTES = data.patchNotes || []; // Guarda las noticias en la memoria local
        // 👇 NUEVO: GUARDAR DICCIONARIO Y CONSTRUIR LA UI 👇
        window.ZONE_CONFIG = data.zoneConfig || {};
        buildZoneUI();
        window.RANKS = data.ranksDB || [];
        // --- 🌍 MULTIVERSO: merge acumulativo, MASTER = solo visible en este planeta ---
        window.FULL_CATALOG = window.FULL_CATALOG || {};
        Object.assign(window.FULL_CATALOG, data.masterCatalog || {});
        window.MASTER_CATALOG = data.masterCatalog || {};
        window.FULL_WEAPONS = window.FULL_WEAPONS || {};
        Object.assign(window.FULL_WEAPONS, data.weaponsDB || {});
        if (data.currentPlanet && typeof player !== 'undefined' && player) {
            player.currentPlanet = data.currentPlanet;
        }
        // Inventario/hotbar ya filtrados por el servidor para este planeta
        if (!ignoreGuestState) {
            if (Array.isArray(data.inventory) && typeof player !== 'undefined' && player) {
                player.inventory = data.inventory;
                if (typeof renderInventory === 'function') { try { renderInventory(); } catch (e) {} }
            }
            if (Array.isArray(data.hotbar) && typeof player !== 'undefined' && player) {
                player.hotbar = data.hotbar;
                if (typeof renderHudHotbar === 'function') { try { renderHudHotbar(); } catch (e) {} }
            }
            if (typeof data.equippedWeapon !== 'undefined' && typeof player !== 'undefined' && player) {
                player.equippedWeapon = data.equippedWeapon;
            }
        }
        // 🌍 UGC: ids de tile scripts del planeta (para el dropdown del editor)
        if (Array.isArray(data.tileScripts)) {
            window.TILE_SCRIPTS = data.tileScripts;
            if (typeof refreshTileScriptDatalist === 'function') { try { refreshTileScriptDatalist(); } catch (e) {} }
        }
        // 🔊 UGC SOUNDS: precarga del planeta (cero lag en el primer playSound)
        if (Array.isArray(data.planetSounds)) {
            window.PLANET_SOUNDS = data.planetSounds;
            try {
                (data.planetSounds || []).forEach(s => {
                    if (s && s.url && typeof preloadSound === 'function') preloadSound(s.url);
                });
            } catch (e) {}
        }
        window.loadedItemSprites = window.loadedItemSprites || {};

        // 🌟 ASIGNAR TAREAS Y LOGROS GLOBALES 🌟
        globalTasks = data.globalTasks || {};
        if (!player || !player.accountId) {
            myTaskProgress = data.taskProgress || {};
            myClaimedTasks = data.claimedTasks || {};
        }
        console.log(`[DEBUG] Updated myClaimedTasks from ${data.type}:`, myClaimedTasks);
        if (typeof checkTaskBadge === 'function') checkTaskBadge();

        CLIENT_TRASH_CATALOG = data.trashCatalog || [];
        CLIENT_METALS_CATALOG = Object.values(data.masterCatalog || {})
            .filter(i => i.category === 'metal')
            .map(m => ({ ...m, value: m.price || 0 })); // ✍️ EL FIX: Clonamos el objeto y le creamos la variable 'value' copiando su 'price'
        
        // 🛡️ ESCUDO ANTI-CRASH: Si llega vacío, lee un objeto en blanco en lugar de crashear
        // Conteo por URL ÚNICA (el cache cuenta una vez por URL)
        const uniqueSrcs = new Set();
        Object.values(data.weaponsDB || {}).forEach(w => { if (w && w.src) uniqueSrcs.add(w.src); });
        Object.values(window.MASTER_CATALOG || {}).forEach(i => { if (i && i.src) uniqueSrcs.add(i.src); });
        (data.tilesetsDB || []).forEach(ts => { if (ts && ts.src) uniqueSrcs.add(ts.src); });

        totalAssetsToLoad = uniqueSrcs.size;
        assetsLoaded = 0;
        // ⚡ CACHE POR URL: no re-descargar lo ya tenido (ahorra Class B en R2)
        window.__imgCache = window.__imgCache || {};
        window.__imgCounted = {};
        function loadCountedImage(url, onDone) {
            if (!url) return null;
            let img = window.__imgCache[url];
            if (!img) {
                img = new Image();
                img.crossOrigin = 'anonymous'; // habilita getImageData (DUST 1:1) si el host manda CORS
                img.src = url;
                window.__imgCache[url] = img;
            }
            const countOnce = () => {
                if (!window.__imgCounted[url]) {
                    window.__imgCounted[url] = 1;
                    assetsLoaded++;
                    updateLoadingBar();
                    if (typeof onDone === 'function') { try { onDone(); } catch (e) {} }
                }
            };
            if (img.complete && img.naturalWidth !== 0) countOnce();
            else if (!img.__countHook) {
                img.__countHook = true;
                img.addEventListener('load', () => { img.__countHook = false; countOnce(); }, { once: true });
                img.addEventListener('error', () => { img.__countHook = false; countOnce(); }, { once: true });
            }
            return img;
        }

        // 🛡️ 🚨 EL FIX: Descargar tooooooda la ropa e ítems del Catálogo Maestro
        for (let itemId in window.MASTER_CATALOG) {
            const item = window.MASTER_CATALOG[itemId];
            if (item && item.src) {
                const _src = (typeof window.fixAssetUrl === 'function') ? window.fixAssetUrl(item.src) : item.src;
                window.loadedItemSprites[itemId] = loadCountedImage(_src);
            }
        }
        updateLoadingBar("Descargando mapas y armas...");

        // GUARDAR DB DE ARMAS Y PRECARGAR SUS SONIDOS A LA RAM
        WEAPONS = data.weaponsDB;
        window.WEAPONS = WEAPONS;
        window.CATEGORIES = data.categoriesDB || {};
        weaponsDB = data.weaponsDB;
        window.weaponsDB = weaponsDB;
        window.loadedWeaponSprites = loadedWeaponSprites;
        window.loadedItemSprites = window.loadedItemSprites || {};

        for (let wId in WEAPONS) {
            // Cargar imagen (cache por URL)
            if (WEAPONS[wId].src) {
                loadedWeaponSprites[wId] = loadCountedImage(WEAPONS[wId].src, () => {
                    renderHudHotbar();
                    if (typeof renderInventory === 'function' && document.getElementById('inventory-modal') && document.getElementById('inventory-modal').style.display === 'flex') {
                        renderInventory();
                    }
                });
            }
            // 🔊 EL FIX: Pre-cargar los sonidos de disparo a la RAM del celular
            if (WEAPONS[wId].audio) {
                if (WEAPONS[wId].audio.use) preloadSound(WEAPONS[wId].audio.use);
                if (WEAPONS[wId].audio.reload) preloadSound(WEAPONS[wId].audio.reload);
            }
        }

        // GUARDAR DB DE TILESETS Y DESCARGAR IMÁGENES (cache por URL)
        TILESET_CONFIG = data.tilesetsDB;
        TILESET_CONFIG.forEach(ts => {
            const clearChunks = () => {
                if (assetsLoaded >= totalAssetsToLoad) {
                    floorChunks.clear();
                    overheadChunks.clear();
                    dirtyChunks.clear();
                    if (typeof chunkSchedulerReset === 'function') chunkSchedulerReset();
                }
            };
            const img = loadCountedImage(ts.src, clearChunks);
            if (!img) {
                console.error('[Tileset] Failed to load image:', ts.id, ts.src);
                clearChunks();
            }
            loadedTilesets[ts.id] = img;
        });

        // Watchdog de seguridad: Si alguna imagen se queda colgada, forzamos la finalización de carga a los 3.5s
        setTimeout(() => {
            if (assetsLoaded < totalAssetsToLoad) {
                console.warn("[Loading Watchdog] Forzando entrada al juego por timeout de assets.");
                assetsLoaded = totalAssetsToLoad;
                updateLoadingBar("¡Listo!");
            }
        }, 3500);

        // 👇 AÑADE ESTA LÃ NEA AQUÃ  👇
        weaponsDB = data.weaponsDB;

        // (Esto ya lo tenías)
        if (data.skeleton) {
            SKELETON_DATA.anchors = data.skeleton;
        }

        // Escudo por si no hay nada que descargar
        if (totalAssetsToLoad === 0) {
            assetsLoaded = 1; totalAssetsToLoad = 1; updateLoadingBar("¡Listo!");
        }

        myId = data.id;
        if (!ignoreGuestState) {
            player.worldX = data.players[myId].worldX;
            player.worldY = data.players[myId].worldY;
            var initUnderBridges = Array.isArray(data.players[myId].underBridges)
                ? data.players[myId].underBridges.filter((z) => typeof z === 'string' && z.length > 0 && z.length <= 64).slice(0, 16)
                : [];
            player.underBridges = initUnderBridges;
            window.__aargonBridgeRestoreIds = initUnderBridges.slice();
            player.username = data.players[myId].username;
            player.accountId = data.players[myId].accountId;
            player.coins = data.players[myId].coins || 0;
            player.gems = data.players[myId].gems || 0;
            player.squadName = data.players[myId].squadName;
            player.squadLogo = data.players[myId].squadLogo;
            player.squad = data.players[myId].squad;
            player.elo = data.players[myId].elo || 1000;
            player.quickSwaps = data.players[myId].quickSwaps || [];
            player.hp = data.players[myId].hp !== undefined ? data.players[myId].hp : 100;
            player.isDead = data.players[myId].isDead || false;
            player.kills = data.players[myId].kills || 0;
            player.losses = data.players[myId].losses || 0;
        }

        // 🛑 EL FIX: Asegurarnos de que el cliente guarda toda la info de la zona, incluyendo su Tipo
        safeZones = data.safeZones || [];
        if (data.turfBases && typeof data.turfBases === 'object') {
            turfBases = Object.assign({}, data.turfBases);
            window.turfBases = turfBases;
        } else if (data.centralBase) {
            turfBases = {};
            if (data.centralBase.turfId) turfBases[data.centralBase.turfId] = data.centralBase;
            window.turfBases = turfBases;
        }
        centralBase = data.centralBase || Object.values(turfBases || {})[0] || null;
        window.centralBase = centralBase;
        // 🛑 EL FIX: Cargar la basura que ya estaba tirada cuando entraste
        groundItems = data.groundItems || {};
        // 🛑 EL FIX: Guardamos el catálogo dinámico
        CLIENT_TRASH_CATALOG = data.trashCatalog || [];

        // Actualizar la Isla Dinámica visualmente
        const islandFill = document.getElementById('island-hp-fill');
        const islandText = document.getElementById('island-hp-text');
        if (islandText && islandFill) {
            islandText.innerText = `${player.hp} / 100`;
            islandFill.style.width = `${player.hp}%`;
            islandFill.style.backgroundColor = '';
            islandFill.classList.remove('hp-damaged');
        }
        otherPlayers = {}; // CLEAR GHOSTS WHEN JOINING NEW PLANET
        for (let id in data.players) {
            if (id !== myId) {
                otherPlayers[id] = data.players[id];
                otherPlayers[id].targetX = data.players[id].worldX || 0;
                otherPlayers[id].targetY = data.players[id].worldY || 0;
            }
        }
        // 🔄 NEW: Store tiles as objects with layer and collision data!
        if (data.blocked) player.blocked = data.blocked;
        if (data.companions) player.companions = data.companions;
        // 💾 Guest: marcar y restaurar el progreso local
        if (!ignoreGuestState && data.isGuest !== undefined) player.isGuest = !!data.isGuest;
        if (player.isGuest) {
            const snap = (typeof window.loadGuestSnapshot === 'function') ? window.loadGuestSnapshot() : null;
            if (snap) {
                if (typeof snap.coins === 'number') player.coins = snap.coins;
                if (typeof snap.gems === 'number') player.gems = snap.gems;
                if (Array.isArray(snap.inventory)) player.inventory = snap.inventory;
                if (Array.isArray(snap.hotbar)) player.hotbar = snap.hotbar;
                if (snap.equipped) player.equipped = Object.assign({}, player.equipped, snap.equipped);
                if (Array.isArray(snap.companions)) player.companions = snap.companions;
                try { if (window.ws && ws.readyState === WebSocket.OPEN) ws.send(MessagePack.encode({ type: 'restore_guest', snapshot: snap })); } catch (e) { }
            }
        }
        if (data.worldMap) {
            worldMap.clear();
            if (typeof resetChunkWorldCache === 'function') resetChunkWorldCache();
            // Si el init trae el mapa vacío, el servidor lo enviará por lotes (map_chunk)
            window.mapStreamExpected = Array.isArray(data.worldMap) && data.worldMap.length === 0;
            window.mapStreamDone = false;
            _applyWorldTiles(data.worldMap);
            if (typeof requestBakeCatchup === 'function') requestBakeCatchup(2500);
        }
    } else if (data.type === 'map_chunk') {
        window.mapStreamExpected = true;
        _applyWorldTiles(data.tiles || []);
        if (data.done) {
            window.mapStreamDone = true;
            if (typeof requestBakeCatchup === 'function') requestBakeCatchup(2500);
        }
    } else if (data.type === 'spawn_hole') {
        digHoles.push({
            x: data.x,
            y: data.y,
            life: 200, // Durará unos segundos en pantalla
            maxLife: 200
        });
    }// 🗣️ NUEVO: ESCUCHAR MENSAJES DEL SISTEMA (SERVER ALERTAS)
    else if (data.type === 'unjail') {
        const m = document.getElementById('jail-alert-modal');
        if (m) m.style.display = 'none';
    }
    else if (data.type === 'system_message') {
        if (data.isJailAlert) {
            const m = document.getElementById('jail-alert-modal');
            const t = document.getElementById('jail-alert-text');
            if (m && t) {
                t.innerText = data.text;
                m.style.display = 'flex';
                const lo = document.getElementById('login-overlay');
                if (lo) {
                    lo.style.opacity = '0';
                    setTimeout(() => lo.style.display = 'none', 800);
                }
                const closeBtn = document.getElementById('close-jail-alert-btn');
                if (closeBtn) closeBtn.onclick = () => m.style.display = 'none';
            }
        } else if (data.isAlert) alert("System: " + data.text);
        // Inyectamos el texto directamente en el sistema de daño flotante (pool con active)
        if (typeof spawnDamageText === 'function') {
            spawnDamageText(player.worldX, player.worldY, data.text, false, data.color || "#3498db");
        }
    }
    else if (data.type === 'head_text') {
        // Texto flotante en una posición concreta del mundo (arriba de un jugador)
        if (typeof spawnDamageText === 'function' && typeof data.x === 'number' && typeof data.y === 'number') {
            let txt = data.text;
            let _key = data.textKey;
            // Respaldo: si el server aún manda solo texto en español, detectar el aviso
            if (!_key && txt) {
                const low = String(txt).toLowerCase();
                if (low.indexOf('inicia sesi') !== -1 || low.indexOf('iniciar sesi') !== -1) _key = 'guide.turfGuest';
                else if (low.indexOf('squad') !== -1) _key = 'guide.turfNoSquad';
            }
            if (_key && typeof window.t === 'function') {
                try { const tr = window.t(_key); if (tr && tr !== _key) txt = tr; } catch (e) { }
            }
            spawnDamageText(data.x, data.y, txt, false, data.color || '#e74c3c');
        }
    }// (Pon esto junto a tus otros else if, por ejemplo debajo de 'shoot' o 'hp_update')
    else if (data.type === 'global_announcement') {
        window.serverAnnouncementsQueue = window.serverAnnouncementsQueue || [];
        window.serverAnnouncementsQueue.push(data.message);

        const announceBtn = document.getElementById('island-announce-btn');
        const announceBadge = document.getElementById('announce-badge');

        if (announceBtn) {
            announceBtn.style.display = 'flex';
            // Trigger animation
            announceBtn.classList.remove('icon-pop-anim');
            void announceBtn.offsetWidth; // Trigger reflow
            announceBtn.classList.add('icon-pop-anim');

            if (announceBadge) {
                announceBadge.style.display = 'flex';
                announceBadge.innerText = window.serverAnnouncementsQueue.length;
            }
        }

        // Wake up the island to make sure it's visible
        if (typeof wakeUpIsland === 'function') {
            wakeUpIsland(5000);
        }
        if (typeof triggerIslandGlow === 'function') {
            triggerIslandGlow('#f1c40f'); // Gold glow for server announcements
        }
    }
    else if (data.type === 'spawn_item') {
        groundItems[data.id] = data.item;
    }
    else if (data.type === 'remove_item') {
        delete groundItems[data.id];
    } else if (data.type === 'sell_success') {
        player.inventory = data.newInventory;
        if (data.newCoins !== undefined) player.coins = data.newCoins;

        // 1. Cierra el Yonke (si estaba abierto)
        const junkyard = document.getElementById('junkyard-modal');
        if (junkyard) junkyard.style.display = 'none';
        isJunkyardOpen = false;
        // ⚠️ NO poner lastJunkyardTile = null aquí: el motor reabriría el modal al instante
        // porque el jugador sigue sobre la misma baldosa. Se resetea solo al caminar fuera.
        // Guide: tras vender, continuar a la tienda de armas
        if (typeof window._onSellSuccess === 'function') window._onSellSuccess();

        //  2. EL FIX: Cierra también la Joyería (si estaba abierta)
        const jeweler = document.getElementById('jeweler-modal');
        if (jeweler) jeweler.style.display = 'none';
        if (typeof isJewelerOpen !== 'undefined') isJewelerOpen = false;
        if (typeof lastJewelerTile !== 'undefined') lastJewelerTile = null;

        // 3. Actualizamos las monedas en el perfil (por si acaso)
        const coinsDisplay = document.getElementById('profile-coins-display');
        if (coinsDisplay) coinsDisplay.innerText = player.coins;

        // 4. Texto flotante de ganancia (pool con active)
        if (typeof spawnDamageText === 'function') {
            spawnDamageText(player.worldX, player.worldY, `+${data.earned}`, false, "#f1c40f");
        }
    } else if (data.type === 'inventory_update') {
        // 🛑 EL FIX: Tu juego guarda en su memoria local lo que envíe el servidor
        if (player) {
            player.inventory = data.inventory;
            if (typeof window.saveGuestSnapshot === 'function') window.saveGuestSnapshot();
        }
    }// Recibir daño a la base en vivo
    else if (data.type === 'base_update') {
        if (data.turfBases && typeof data.turfBases === 'object') {
            turfBases = Object.assign({}, data.turfBases);
            window.turfBases = turfBases;
        }
        if (data.base) {
            if (!turfBases || typeof turfBases !== 'object') turfBases = {};
            turfBases[data.base.turfId] = data.base;
            window.turfBases = turfBases;
            centralBase = data.base;
            window.centralBase = data.base;
        }
    }
    else if (data.type === 'squad_time_update') {
        if (window.mySquadData && window.mySquadData.name === data.squadName) {
            window.mySquadData.territoryTimeMinutes = data.territoryTimeMinutes;
            window.mySquadData.dailyTimeMinutes = data.dailyTimeMinutes;
            window.mySquadData.weeklyTimeMinutes = data.weeklyTimeMinutes;
        }
    }
    else if (data.type === 'squad_reset_event') {
        if (window.mySquadData) {
            if (data.dailyReset) window.mySquadData.dailyTimeMinutes = 0;
            if (data.weeklyReset) window.mySquadData.weeklyTimeMinutes = 0;
        }
        if (typeof window.refreshLeaderboardIfOpen === 'function') {
            window.refreshLeaderboardIfOpen();
        }
    }
    else if (data.type === 'base_delete') {
        if (data.turfId && turfBases) {
            delete turfBases[data.turfId];
        }
        if (data.turfBases && typeof data.turfBases === 'object') {
            turfBases = Object.assign({}, data.turfBases);
        }
        window.turfBases = turfBases;
        centralBase = Object.values(turfBases || {})[0] || null;
        window.centralBase = centralBase;
    } else if (data.type === 'new_safezone') {
        // 👇 NUEVO: AGREGAR ZONA NUEVA EN TIEMPO REAL 👇
        safeZones.push(data.zone);
    }// 👇 AÑADE ESTO 👇
    else if (data.type === 'safezone_deleted') {
        // Filtramos la lista para quitar la que el servidor nos ordenó borrar
        safeZones = safeZones.filter(z => z._id !== data.id);
    }// Recibir info del letrero
    else if (data.type === 'arena_info_update') {
        if (document.getElementById('arena-modal').style.display !== 'none' && window.currentViewingArenaId === data.arenaId) {

            document.getElementById('arena-modal-title').innerText = `🥊 ${data.name}`;

            const fightersEl = document.getElementById('arena-current-fighters');
            if (data.fighter1 && data.fighter2) {
                fightersEl.innerHTML = `<span style="color:#3498db">${data.fighter1}</span> <span style="color:white; font-size:12px;">vs</span> <span style="color:#e74c3c">${data.fighter2}</span>`;
            } else {
                fightersEl.innerHTML = "El Ring está Vacío";
            }

            const queueEl = document.getElementById('arena-queue-list');
            if (data.queue.length === 0) {
                queueEl.innerHTML = "<div style='text-align:center; color:#777; margin-top: 10px;'>No hay nadie en fila.</div>";
            } else {
                queueEl.innerHTML = data.queue.map((name, index) =>
                    `<div style="padding: 5px; border-bottom: 1px solid rgba(255,255,255,0.05);"><b>#${index + 1}</b> - ${name}</div>`
                ).join('');
            }

            const joinBtn = document.getElementById('arena-join-btn');
            if (data.inQueue) {
                joinBtn.innerText = "Salir de la Fila";
                joinBtn.style.background = "#7f8c8d";
                joinBtn.style.boxShadow = "0 4px 0 #34495e";
                joinBtn.onclick = () => ws.send(MessagePack.encode({ type: 'leave_arena_queue', arenaId: data.arenaId }));
            } else {
                joinBtn.innerText = "Entrar a la Fila";
                joinBtn.style.background = "#e74c3c";
                joinBtn.style.boxShadow = "0 4px 0 #c0392b";
                joinBtn.onclick = () => {
                    ws.send(MessagePack.encode({ type: 'join_arena_queue', arenaId: data.arenaId }));
                };
            }
        }
    }

    // Si el servidor avisa que alguien entró a la fila mientras tú estabas viendo el letrero
    else if (data.type === 'refresh_arena_ui') {
        if (document.getElementById('arena-modal').style.display !== 'none' && window.currentViewingArenaId === data.arenaId) {
            ws.send(MessagePack.encode({ type: 'get_arena_info', arenaId: data.arenaId }));
        }
    }

    // El teletransporte cinemático a la arena
    else if (data.type === 'match_found') {
        document.getElementById('arena-modal').style.display = 'none';

        player.isTeleporting = true;
        const fade = document.getElementById('fade-overlay');
        fade.style.background = 'white'; // Flashazo blanco de pelea
        fade.style.opacity = '1';

        setTimeout(() => {
            player.worldX = data.targetX;
            player.worldY = data.targetY;
            lastNetworkString = "";
            setTimeout(() => {
                fade.style.opacity = '0';
                fade.style.background = 'black';
                player.isTeleporting = false;
                spawnDamageText(player.worldX, player.worldY, "¡FIGHT!", true);
            }, 200);
        }, 250);
    }
    // 👇 AÑADE ESTE BLOQUE COMPLETO 👇
    else if (data.type === 'match_finished') {
        if (data.newElo !== undefined) player.elo = data.newElo;

        // 🔧 FIX: Limpiar el arenaId para que el modal pueda reabrir después del match
        window.currentViewingArenaId = null;

        // Al terminar la pelea, volver a donde estabas
        player.isTeleporting = true;
        const fade = document.getElementById('fade-overlay');
        fade.style.background = 'black';
        fade.style.opacity = '1';

        setTimeout(() => {
            player.worldX = data.returnX;
            player.worldY = data.returnY;
            lastNetworkString = "";
            setTimeout(() => {
                fade.style.opacity = '0';
                player.isTeleporting = false;

                // Mostrar un letreo épico flotante sobre tu personaje
                spawnDamageText(player.worldX, player.worldY, data.result, true);
            }, 200);
        }, 250);
    }
    else if (data.type === 'tile_update') {
        const key = getMapKey(data.x, data.y, data.l);
        if (data.tileId === -1) {
            worldMap.delete(key);
        } else {
            const existing = worldMap.get(key) || { hasCollision: false, isSit: false };
            worldMap.set(key, {
                tileId: data.tileId,
                l: data.l,
                hasCollision: data.hasCollision !== undefined ? data.hasCollision : existing.hasCollision,
                isSit: data.isSit !== undefined ? data.isSit : existing.isSit,
                rotation: data.rotation !== undefined ? data.rotation : (existing.rotation || 0),
                shelfX: data.shelfX !== undefined ? data.shelfX : (existing.shelfX || 0),
                shelfY: data.shelfY !== undefined ? data.shelfY : (existing.shelfY || 0),
                triggerType: data.triggerType !== undefined ? data.triggerType : existing.triggerType,
                destX: data.destX !== undefined ? data.destX : existing.destX,
                destY: data.destY !== undefined ? data.destY : existing.destY,
                itemId: data.itemId !== undefined ? data.itemId : existing.itemId,
                requiresClick: data.requiresClick !== undefined ? data.requiresClick : existing.requiresClick,
                isSwim: data.isSwim !== undefined ? data.isSwim : existing.isSwim,
                ySort: data.ySort !== undefined ? !!data.ySort : (existing.ySort || false),
                ySortBase: data.ySortBase !== undefined ? data.ySortBase : (existing.ySortBase !== undefined ? existing.ySortBase : null),
                npcMessage: data.npcMessage !== undefined ? data.npcMessage : existing.npcMessage,
                scriptId: data.scriptId !== undefined ? data.scriptId : existing.scriptId,
                itemRow: data.itemRow !== undefined ? data.itemRow : existing.itemRow
            });
        }
        markChunkDirty(data.x, data.y);
        minimapDirty = true;
        floorDirty = true;
    }
    else if (data.type === 'tile_update_bulk') {
        data.tiles.forEach(t => {
            const key = getMapKey(t.x, t.y, t.l);
            if (t.tileId === -1) {
                worldMap.delete(key);
            } else {
                const existing = worldMap.get(key) || { hasCollision: false, isSit: false };
                worldMap.set(key, {
                    tileId: t.tileId,
                    l: t.l,
                    hasCollision: t.hasCollision !== undefined ? t.hasCollision : existing.hasCollision,
                    isSit: t.isSit !== undefined ? t.isSit : existing.isSit,
                    rotation: t.rotation !== undefined ? t.rotation : (existing.rotation || 0),
                    shelfX: t.shelfX !== undefined ? t.shelfX : (existing.shelfX || 0),
                    shelfY: t.shelfY !== undefined ? t.shelfY : (existing.shelfY || 0),
                    triggerType: t.triggerType !== undefined ? t.triggerType : existing.triggerType,
                    destX: t.destX !== undefined ? t.destX : existing.destX,
                    destY: t.destY !== undefined ? t.destY : existing.destY,
                    itemId: t.itemId !== undefined ? t.itemId : existing.itemId,
                    requiresClick: t.requiresClick !== undefined ? t.requiresClick : existing.requiresClick,
                    isSwim: t.isSwim !== undefined ? t.isSwim : existing.isSwim,
                    ySort: t.ySort !== undefined ? !!t.ySort : (existing.ySort || false),
                    ySortBase: t.ySortBase !== undefined ? t.ySortBase : (existing.ySortBase !== undefined ? existing.ySortBase : null),
                    npcMessage: t.npcMessage !== undefined ? t.npcMessage : existing.npcMessage,
                    scriptId: t.scriptId !== undefined ? t.scriptId : existing.scriptId,
                    itemRow: t.itemRow !== undefined ? t.itemRow : existing.itemRow
                });
            }
            markChunkDirty(t.x, t.y);
        });
        minimapDirty = true;
        floorDirty = true;
    }
    else if (data.type === 'tile_meta_update') {
        const key = getMapKey(data.x, data.y, data.layer);
        let tile = worldMap.get(key);
        if (tile) {
            tile.layer = data.layer;
            tile.hasCollision = !!data.hasCollision;
            tile.isSit = !!data.isSit;
            if (data.triggerType !== undefined) tile.triggerType = data.triggerType;
            if (data.destX !== undefined) tile.destX = data.destX;
            if (data.destY !== undefined) tile.destY = data.destY;
            if (data.itemId !== undefined) tile.itemId = data.itemId;
            if (data.requiresClick !== undefined) tile.requiresClick = data.requiresClick;
            if (data.isSwim !== undefined) tile.isSwim = data.isSwim;
            if (data.ySort !== undefined) tile.ySort = !!data.ySort;
            if (data.ySortBase !== undefined) tile.ySortBase = data.ySortBase;
            if (data.npcMessage !== undefined) tile.npcMessage = data.npcMessage;
            if (data.scriptId !== undefined) tile.scriptId = data.scriptId;
            if (data.itemRow !== undefined) tile.itemRow = data.itemRow;
            if (data.shelfX !== undefined) tile.shelfX = data.shelfX;
            if (data.shelfY !== undefined) tile.shelfY = data.shelfY;
            worldMap.set(key, tile);
        }
        markChunkDirty(data.x, data.y);
        minimapDirty = true;
        floorDirty = true;
    }
    else if (data.type === 'open_dialog') {
        if (typeof showRetroDialog === 'function' && data.text) {
            try { showRetroDialog(String(data.text).slice(0, 500)); } catch (e) {}
        }
    }
    else if (data.type === 'shoot') {
        if (data.id === myId) return; // Ya spawneó localmente

        let spawnX = data.x;
        let spawnY = data.y;
        const wStats = (window.weaponsDB && window.weaponsDB[data.weaponId]) || (window.WEAPONS && window.WEAPONS[data.weaponId]) || null;

        if (otherPlayers[data.id]) {
            otherPlayers[data.id].lastShotTime = Date.now();
            const enemy = otherPlayers[data.id];

            // Dirección del cuerpo del tirador (la MISMA que usó para calcular el cañón).
            // Usamos el frameY autoritativo; el ángulo solo como respaldo si no llega.
            if (data.frameY !== undefined && data.frameY !== null) {
                enemy.frameY = data.frameY;
            } else {
                let deg = data.angle * (180 / Math.PI);
                if (deg > 45 && deg <= 135) enemy.frameY = 0;
                else if (deg > 135 || deg <= -135) enemy.frameY = 1;
                else if (deg > -45 && deg <= 45) enemy.frameY = 2;
                else if (deg > -135 && deg <= -45) enemy.frameY = 3;
            }

            // Origen autoritativo: usamos la posición exacta que envió el atacante
            // (spawnX/spawnY ya vienen de data.x/data.y), no la posición interpolada.
        }

        // ⚡ LAG COMPENSATION: avanzar la bala los ms que tardó en llegar
        const bulletLag = data.t ? Math.max(0, Math.min(Date.now() - data.t, 150)) : 0;
        spawnProjectile(spawnX, spawnY, data.angle, data.id, data.weaponId, bulletLag);
        // FX origin: the packet carries the authoritative muzzle point; convert it back
        // to the shooter's player origin so per-weapon FX anchors can resolve.
        var fxShootDir = (data.frameY !== undefined && data.frameY !== null)
            ? (Number(data.frameY) || 0)
            : (otherPlayers[data.id] ? (Number(otherPlayers[data.id].frameY) || 0) : 2);
        var fxShootTip = (window.AargonFxRuntime && typeof window.AargonFxRuntime.resolveAnchor === 'function')
            ? window.AargonFxRuntime.resolveAnchor(data.weaponId, 'weaponTip', { dir: fxShootDir, ignoreCustom: true })
            : { x: 0, y: 0 };
        var fxShootX = (Number(data.x) || 0) - (Number(fxShootTip.x) || 0);
        var fxShootY = (Number(data.y) || 0) - (Number(fxShootTip.y) || 0);
        if (window.AargonFxRuntime && typeof window.AargonFxRuntime.playInWorld === 'function') {
            window.AargonFxRuntime.playInWorld(data.weaponId, 'shoot', fxShootX, fxShootY, { angle: data.angle, dir: fxShootDir });
        }

        // 🔊 Play the sound!
        playItemSound(data.weaponId, 'use', 0.3);
    }
    // 💥 NUEVO: RECIBIR ESCOPETAZO (ARRAY DE BALAS)
    else if (data.type === 'shoot_shotgun') {
        if (data.id === myId) return; // Ya spawneó localmente

        let spawnX = data.x;
        let spawnY = data.y;
        const wStats = (window.weaponsDB && window.weaponsDB[data.weaponId]) || (window.WEAPONS && window.WEAPONS[data.weaponId]) || null;

        if (otherPlayers[data.id]) {
            otherPlayers[data.id].lastShotTime = Date.now(); // Levanta el arma del enemigo
            const enemy = otherPlayers[data.id];

            if (data.frameY !== undefined && data.frameY !== null) {
                enemy.frameY = data.frameY;
            } else if (data.angles && data.angles.length > 0) {
                const midAngle = data.angles[Math.floor(data.angles.length / 2)];
                let deg = midAngle * (180 / Math.PI);
                if (deg > 45 && deg <= 135) enemy.frameY = 0;
                else if (deg > 135 || deg <= -135) enemy.frameY = 1;
                else if (deg > -45 && deg <= 45) enemy.frameY = 2;
                else if (deg > -135 && deg <= -45) enemy.frameY = 3;
            }

            // Origen autoritativo: usamos data.x/data.y (spawnX/spawnY) sin recalcular.
        }

        // ⚡ LAG COMPENSATION: avanzar cada pellet los ms de lag
        const shotgunLag = data.t ? Math.max(0, Math.min(Date.now() - data.t, 150)) : 0;
        const avgAngle = (data.angles && data.angles.length > 0) ? data.angles[Math.floor(data.angles.length / 2)] : 0;

        data.angles.forEach(ang => {
            spawnProjectile(spawnX, spawnY, ang, data.id, data.weaponId, shotgunLag);
        });

        // 🔊 THE FIX: Trigger the sound!
        var fxShotDir = (data.frameY !== undefined && data.frameY !== null)
            ? (Number(data.frameY) || 0)
            : (otherPlayers[data.id] ? (Number(otherPlayers[data.id].frameY) || 0) : 2);
        var fxShotTip = (window.AargonFxRuntime && typeof window.AargonFxRuntime.resolveAnchor === 'function')
            ? window.AargonFxRuntime.resolveAnchor(data.weaponId, 'weaponTip', { dir: fxShotDir, ignoreCustom: true })
            : { x: 0, y: 0 };
        var fxShotX = (Number(data.x) || 0) - (Number(fxShotTip.x) || 0);
        var fxShotY = (Number(data.y) || 0) - (Number(fxShotTip.y) || 0);
        if (window.AargonFxRuntime && typeof window.AargonFxRuntime.playInWorld === 'function') {
            window.AargonFxRuntime.playInWorld(data.weaponId, 'shoot', fxShotX, fxShotY, { angle: avgAngle, dir: fxShotDir });
        }
        const isMe = (data.id === myId);
        playItemSound(data.weaponId, 'use', isMe ? 0.8 : 0.3);
    }// --- VER QUE OTROS DAN ESPADAZOS ---
    else if (data.type === 'player_swing') {
        if (otherPlayers[data.id]) {
            otherPlayers[data.id].isSwinging = true;
            otherPlayers[data.id].swingStartTime = Date.now();
        }
        if (otherPlayers[data.id] && window.AargonFxRuntime && typeof window.AargonFxRuntime.playInWorld === 'function') {
            var swEnemy = otherPlayers[data.id];
            var swAng = window.AargonFxRuntime.frameAngle(swEnemy.frameY || 0);
            window.AargonFxRuntime.playInWorld(data.weaponId, 'melee', (swEnemy.worldX || swEnemy.targetX || 0) + Math.cos(swAng) * 14, (swEnemy.worldY || swEnemy.targetY || 0) + Math.sin(swAng) * 14, { angle: swAng, dir: swEnemy.frameY || 0, fallbackWeaponId: 'ar_pistol' });
        }

        // 🔊 THE FIX: Escuchar los espadazos de otros jugadores
        playItemSound(data.weaponId, 'use', 0.3);
    }

    // =======================================================================
    // 💥 RECEPCIÓN MAESTRA DE VIDA, DAÑO, INTERFAZ, KILLS Y LOSSES 💥
    // =======================================================================
    else if (data.type === 'play_effect') {
            console.log('[FX] play_effect', data.effectType, data.x, data.y, 'count=' + data.count);
            if (data.effectType === 'spark') {
                var rtSpark = window.AargonFxRuntime;
                if (rtSpark && typeof rtSpark.spawnShared === 'function') {
                    var sparkOverrides = {};
                    if (data.color) sparkOverrides.color = String(data.color);
                    var sparkCount = Number(data.count);
                    if (Number.isFinite(sparkCount) && sparkCount > 0) sparkOverrides.burst = Math.max(1, Math.min(60, Math.round(sparkCount)));
                    var sparkLife = Number(data.life);
                    if (Number.isFinite(sparkLife) && sparkLife > 0) {
                        var sparkSec = Math.max(0.08, Math.min(5, sparkLife / 60));
                        sparkOverrides.life = (sparkSec * 0.5).toFixed(2) + ' \u2192 ' + sparkSec.toFixed(2);
                    }
                    rtSpark.spawnShared('hit_spark_small', data.x, data.y, { angle: Math.random() * Math.PI * 2 }, sparkOverrides);
                } else if (typeof spawnSpark === 'function') {
                    spawnSpark(data.x, data.y, 15, data.color || '#fff');
                }
            } else if (data.effectType === 'dust') {
                var rtDust = window.AargonFxRuntime;
                var useLegacyRainDust = data.mode === 'rain' && typeof DustBurst === 'function';
                if (rtDust && typeof rtDust.spawnShared === 'function' && !useLegacyRainDust) {
                    var dustOverrides = {};
                    if (data.color) dustOverrides.color = String(data.color);
                    var dustCount = Number(data.count);
                    if (Number.isFinite(dustCount) && dustCount > 0) dustOverrides.burst = Math.max(1, Math.min(60, Math.round(dustCount)));
                    var dustLife = Number(data.life);
                    if (Number.isFinite(dustLife) && dustLife > 0) {
                        var dustSec = Math.max(0.1, Math.min(10, dustLife / 60));
                        dustOverrides.life = (dustSec * 0.6).toFixed(2) + ' \u2192 ' + dustSec.toFixed(2);
                    }
                    rtDust.spawnShared('footstep_dust', data.x, data.y, { weaponId: 'none' }, dustOverrides);
                } else if (typeof DustBurst === 'function') {
                    // UGC dust rain (width/height/floor landing) keeps the specialized primitive.
                    try {
                        DustBurst(data.x, data.y, {
                            colors: data.color || undefined,
                            count: data.count || undefined,
                            life: data.life || undefined,
                            mode: data.mode || undefined,
                            height: data.height || undefined,
                            width: data.width || undefined
                        });
                    } catch (e) {}
                }
            }
        } else if (data.type === 'play_sound') {
            // UGC: soundId puede ser URL completa (.mp3/.wav/.ogg), ruta audio/*,
            // o nombre legacy (sounds/<id>.mp3). Usa el motor WebAudio con preload.
            if (typeof playSound === 'function') {
                const sid = String(data.soundId || '');
                let url = sid;
                if (!/^https?:\/\//i.test(sid) && !sid.startsWith('audio/')) {
                    url = `sounds/${sid}.mp3`;
                }
                try { playSound(url, 0.5); } catch (e) {}
            }
        } else if (data.type === 'hp_update') {

        // --- 1. SI YO RECIBÍ EL DAÑO O LA CURACIÓN ---
        if (data.targetId === myId) {
            const previousHp = player.hp;
            player.hp = data.newHp;
            player.health = data.newHp; // 🛑 EL FIX: Sincroniza la barra de vida sobre tu cabeza
            player.isDead = data.isDead;
            player.lastHpUpdateTime = Date.now();
            // 🛡️ Respawn shield: store when it expires so we can draw it
            if (data.shieldUntil) player.shieldUntil = data.shieldUntil;

            if (data.damageDealt > 0) {
                player.lastHitTime = Date.now();
                spawnDamageText(player.worldX, player.worldY, data.damageDealt, false);
                if (window.AargonFxRuntime && typeof window.AargonFxRuntime.playInWorld === 'function') {
                    window.AargonFxRuntime.playInWorld(player.equippedWeapon, 'hit', player.worldX || 0, player.worldY || 0, { dir: player.frameY || 0, angle: typeof window.AargonFxRuntime.frameAngle === 'function' ? window.AargonFxRuntime.frameAngle(player.frameY || 0) : 0, fallbackWeaponId: 'ar_pistol' });
                }

                // Efecto de Pantalla Roja (Sangre)
                const overlay = document.getElementById('damage-overlay');
                if (overlay) {
                    overlay.style.opacity = '1';
                    setTimeout(() => { overlay.style.opacity = '0'; }, 150);
                }
                if (typeof wakeUpIsland === 'function') wakeUpIsland(3000);

            } else if (data.damageDealt < 0) {
                // Curacion (Texto Verde)
                spawnDamageText(player.worldX, player.worldY, data.damageDealt, true);
                if (typeof wakeUpIsland === 'function') wakeUpIsland(2000);
            }

            // FX Studio death clip drives the death effect; empty clips fall
            // back to the shared Footstep Dust preset (still runtime-owned).
            if (data.isDead && !player.__dustDead) {
                player.__dustDead = true;
                playDeathFxFor(player);
            } else if (!data.isDead) {
                player.__dustDead = false;
            }


            // Actualizar la "Isla Dinámica" (UI)
            const islandFill = document.getElementById('island-hp-fill');
            const islandText = document.getElementById('island-hp-text');
            if (islandText) islandText.innerText = `${player.hp} / 100`;

            if (islandFill) {
                islandFill.style.width = `${player.hp}%`;
                islandFill.style.backgroundColor = '';
                const tookDamage = data.damageDealt > 0 || data.newHp < previousHp;
                const healedHp = data.damageDealt < 0 || data.newHp > previousHp;
                if (tookDamage) islandFill.classList.add('hp-damaged');
                else if (healedHp) islandFill.classList.remove('hp-damaged');
            }
        }

        // --- 2. SI OTRO JUGADOR RECIBIÓ EL DAÑO O LA CURACIÓN ---
        else if (otherPlayers[data.targetId]) {
            let enemy = otherPlayers[data.targetId];
            enemy.hp = data.newHp;
            enemy.health = data.newHp; // 🛑 EL FIX: Sincroniza la barra de vida del enemigo
            enemy.isDead = data.isDead;
            // FX Studio death clip / shared dust on enemy death.
            if (data.isDead && !enemy.__dustDead) {
                enemy.__dustDead = true;
                playDeathFxFor(enemy);
            } else if (!data.isDead) {
                enemy.__dustDead = false;
            }
            enemy.lastHpUpdateTime = Date.now();
            // 🛡️ Respawn shield
            if (data.shieldUntil) enemy.shieldUntil = data.shieldUntil;

            if (data.damageDealt > 0) {
                enemy.lastHitTime = Date.now();
                spawnDamageText(enemy.worldX, enemy.worldY, data.damageDealt, false);
                if (window.AargonFxRuntime && typeof window.AargonFxRuntime.playInWorld === 'function') {
                    window.AargonFxRuntime.playInWorld(enemy.equippedWeapon || player.equippedWeapon, 'hit', enemy.worldX || 0, enemy.worldY || 0, { dir: enemy.frameY || 0, angle: typeof window.AargonFxRuntime.frameAngle === 'function' ? window.AargonFxRuntime.frameAngle(enemy.frameY || 0) : 0, fallbackWeaponId: 'ar_pistol' });
                }
            } else if (data.damageDealt < 0) {
                spawnDamageText(enemy.worldX, enemy.worldY, data.damageDealt, true);
            }
        }

                // --- 3. ACTUALIZAR KILLS Y LOSSES EN LA PANTALLA ---
        if (data.isDead) {

            // Actualizar al Tirador (El que hizo la kill)
            if (data.shooterId === myId) {
                player.kills = data.shooterKills;
                spawnDamageText(player.worldX, player.worldY, "+1 Kill", true); // Flota texto verde en ti
            } else if (otherPlayers[data.shooterId]) {
                otherPlayers[data.shooterId].kills = data.shooterKills;
            }

            // Actualizar a la Víctima (El que murió)
            if (data.targetId === myId) {
                player.losses = data.targetLosses;
                spawnDamageText(player.worldX, player.worldY, "+1 Loss", false); // Flota texto rojo en ti
            } else if (otherPlayers[data.targetId]) {
                otherPlayers[data.targetId].losses = data.targetLosses;
            }
        }

        // 🏳️ TURF RESPAWN: teletransportar al spawn con fade
        // isTeleporting=true INMEDIATO para congelar movimiento desde el primer frame
        if (!data.isDead && data.targetId === myId && data.respawnX != null && data.respawnY != null) {
            player.isTeleporting = true; // ← congela input de movimiento al instante

            const fade = document.getElementById('fade-overlay');
            if (fade) {
                fade.style.background = 'black';
                fade.style.opacity = '0.9';
                setTimeout(() => {
                    // Mover al spawn exactamente cuando la pantalla está negra
                    player.worldX = data.respawnX;
                    player.worldY = data.respawnY;
                    player.vx = 0; player.vy = 0;
                    lastNetworkString = '';
                    spawnDamageText(player.worldX, player.worldY, 'Respawn', true);
                    // Desvanecer Y soltar el congelamiento solo al terminar el fade
                    setTimeout(() => {
                        fade.style.opacity = '0';
                        player.isTeleporting = false; // ← movimiento habilitado de nuevo
                    }, 220);
                }, 320);
            } else {
                // Fallback sin fade: mover y liberar inmediatamente
                player.worldX = data.respawnX;
                player.worldY = data.respawnY;
                player.vx = 0; player.vy = 0;
                lastNetworkString = '';
                player.isTeleporting = false;
            }
        }
    }
    else if (data.type === 'joined' || data.type === 'update') {
        // Ignore messages about our own character!
        if (data.id === myId) return;

        // 🛑 FAILSAFE 1: Ignorar si el servidor manda un paquete vacío
        if (!data.player) return;

        if (!otherPlayers[data.id]) {
            // First time seeing this player
            otherPlayers[data.id] = data.player;
            otherPlayers[data.id].targetX = data.player.worldX;
            otherPlayers[data.id].targetY = data.player.worldY;
        } else {
            const op = otherPlayers[data.id];

            // 🛑 FAILSAFE 2: Si el jugador localmente es un fantasma (null), borrar y abortar
            if (!op) {
                delete otherPlayers[data.id];
                return;
            }

            // 1. Update identity and state
            op.username = data.player.username;
            op.frameY = data.player.frameY;
            op.isMoving = data.player.isMoving;
            op.isSitting = data.player.isSitting;
            op.isSwimming = data.player.isSwimming;
            if (data.player.emote !== undefined) op.emote = data.player.emote || '';
            if (data.player.underBridges !== undefined) op.underBridges = data.player.underBridges;

            // Identity & Account
            if (data.player.accountId) op.accountId = data.player.accountId;
            if (data.player.gameId) op.gameId = data.player.gameId;
            if (data.player.role) op.role = data.player.role;
            if (data.player.isGuest !== undefined) op.isGuest = data.player.isGuest;

            // Stats & Currency
            if (data.player.coins !== undefined) op.coins = data.player.coins;
            if (data.player.gems !== undefined) op.gems = data.player.gems;
            if (data.player.kills !== undefined) op.kills = data.player.kills;
            if (data.player.losses !== undefined) op.losses = data.player.losses;
            if (data.player.elo !== undefined) op.elo = data.player.elo;
            if (data.player.squad !== undefined) op.squad = data.player.squad;

            // 🛑 THE JITTER FIX: The client will animate the legs locally!

            // 🛑 THE TELEPORT FIX: ONLY update the target destination. 
            // Never overwrite op.worldX/Y directly here!
            op.targetX = data.player.worldX;
            op.targetY = data.player.worldY;

            // Update wardrobe and stats
            op.equippedWeapon = data.player.equippedWeapon;
            op.isDead = data.player.isDead;
            op.invisibleEnabled = data.player.invisibleEnabled;
            op.equipped = data.player.equipped || op.equipped || { head: 'head_default', body: 'body_default', hands: 'none' };
            op.squadName = data.player.squadName;
            op.squadLogo = data.player.squadLogo;
            op.lastUpdateTick = Date.now(); // Feed the garbage collector

            // 💬 Chat bubble: only reset timer when it's a NEW message
            if (data.player.message && data.player.message !== op.message) {
                op.message = data.player.message;
                op.messageTimer = data.player.messageTimer > 0 ? data.player.messageTimer : 420;
            } else if (!data.player.message) {
                // Sender cleared their message (timer hit 0 on their side)
                op.message = '';
                op.messageTimer = 0;
            }
            op.isTyping = data.player.isTyping;
        }
    } else if (data.type === 'player_reload') {
        if (otherPlayers[data.id]) {
            var rlEnemy = otherPlayers[data.id];
            rlEnemy.isReloading = false;
            if (window.AargonFxRuntime && typeof window.AargonFxRuntime.playInWorld === 'function') {
                var rlAng = window.AargonFxRuntime.frameAngle(rlEnemy.frameY || 0);
                window.AargonFxRuntime.playInWorld(data.weaponId, 'reload', rlEnemy.worldX || 0, rlEnemy.worldY || 0, { angle: rlAng, dir: rlEnemy.frameY || 0, fallbackWeaponId: 'ar_pistol' });
            }
            try { if (typeof playItemSound === 'function') playItemSound(data.weaponId, 'reload', 0.25); } catch (e) {}
        }
    } else if (data.type === 'fx_update') {
        applyFxServerData(data);
    } else if (data.type === 'fx_saved') {
        if (window.AargonFxStudio && typeof window.AargonFxStudio.onServerSaved === 'function') {
            try { window.AargonFxStudio.onServerSaved(data); } catch (e) {}
        }
    } else if (data.type === 'fx_error') {
        if (window.AargonFxStudio && typeof window.AargonFxStudio.onServerError === 'function') {
            try { window.AargonFxStudio.onServerError(data); } catch (e) {}
        }
    } else if (data.type === 'bridge_under') {
        if (otherPlayers[data.id]) {
            otherPlayers[data.id].underBridges = Array.isArray(data.zones) ? data.zones.slice() : [];
        }
    } else if (data.type === 'player_count') {
        const mapPlayerCount = document.getElementById('map-player-count');
        if (mapPlayerCount) mapPlayerCount.innerText = `Players: ${data.count}`;
    } else if (data.type === 'admin_online_players_list') {
        if (typeof window.renderGodOnlinePlayers === 'function') {
            window.renderGodOnlinePlayers(data.players);
        }
    } else if (data.type === 'left' || data.type === 'player_leave') {
        delete otherPlayers[data.id];
        const gm = document.getElementById('god-modal');
        if (gm && gm.style.display !== 'none' && typeof window.renderGodOnlinePlayers === 'function') {
            window.renderGodOnlinePlayers();
        }
    } else if (data.type === 'login_success') {
        window.__aargonLoginSuccess = true;
        window.__aargonAutoLoginPending = false;
        applyFxServerData(data, true);
        // SLEDGEHAMMER HIDE THE LOGIN SCREEN
        authOverlay.style.display = 'none';
        if(authOverlay) authOverlay.style.opacity = '0';
        if(authOverlay) authOverlay.style.pointerEvents = 'none';
        // The live loading intro owns the cinematic camera until Play is pressed.
        // Logging in during boot must not snap the camera back to the player.
        if (!(window.AargonLoadingIntro && typeof window.AargonLoadingIntro.isActive === 'function' && window.AargonLoadingIntro.isActive())) {
            isCinematicLoading = false;
        }

        // Si player.squad existe (no es null), muestra el botón como 'flex', si no, 'none'
        if (document.getElementById('island-squad-chat-btn')) {
            document.getElementById('island-squad-chat-btn').style.display = player.squad ? 'flex' : 'none';
        }

        // SAVE THE TOKEN TO BROWSER MEMORY!
        if (data.token) {
            localStorage.setItem('gameToken', data.token);
            // Sincronizar datos con el index.html
            if (data.player) {
                localStorage.setItem('gameUsername', data.player.username);
                localStorage.setItem('gameCoins', data.player.coins || 0);
                if (data.player.equipped && data.player.equipped.head) {
                    localStorage.setItem('gameHead', 'items/players/head/' + data.player.equipped.head + '.png');
                }
            }
            // --- NUEVO: BATTLE PASS INIT ---
            if (data.activeSeason) {
                bpActiveSeason = data.activeSeason;
                bpXP = data.player.bpXP || 0;
                bpPremium = data.player.bpPremium || false;
                bpClaimedFree = data.player.bpClaimedFree || [];
                bpClaimedPremium = data.player.bpClaimedPremium || [];
                renderBattlePass(); // Pre-render
            }
        }
        // --- THE FIX: Load the friends array from the server into your local player! ---
        player.friends = data.friends || [];
        // Guide completed on this account (other device / previous session): skip intro.
        if (data.guideDone) {
            try { localStorage.setItem('aargon_guide_done', '1'); } catch (e) {}
            if (window.guide && ((window.guide.phase && window.guide.phase !== 'idle') || (window.guide.final && window.guide.final.active))) {
                try { if (typeof window.finishGuide === 'function') window.finishGuide(); } catch (e) {}
            }
        }

        // --- THE FIX: Load the inventory from the server! ---
        player.inventory = data.player.inventory || [];
        // --- THE PERSISTENCE FIX: Apply the loaded weapon! ---
        player.equippedWeapon = data.player.equippedWeapon || "none";

        // ▶ TEST-PLAY: ?planet=X entra directo tras login (Studio). Solo una vez.
        if (!window.__autoJoinedPlanet) {
            try {
                const qp = new URLSearchParams(window.location.search).get('planet');
                if (qp && typeof ws !== 'undefined' && ws.readyState === WebSocket.OPEN) {
                    window.__autoJoinedPlanet = qp;
                    setTimeout(() => {
                        if (ws.readyState === WebSocket.OPEN) {
                            ws.send(MessagePack.encode({ type: 'req_join_planet', planetId: qp }));
                        }
                    }, 800);
                }
            } catch (e) {}
        }

        // --- THE HOTBAR PERSISTENCE FIX ---
        player.hotbar = data.player.hotbar || ["none", "none", "none"];
        player.quickSwaps = data.player.quickSwaps || [];
        player.accountId = data.player.accountId;
        // --- PROFILE CUSTOMIZATION: hydrate from the login payload ---
        player.profileCustomization = data.player.profileCustomization || {};
        // Ya es una cuenta real: dejar de tratarlo como guest y limpiar su guardado local
        player.isGuest = false;
        if (typeof window.clearGuestSnapshot === 'function') window.clearGuestSnapshot();

        // --- 🌟 NUEVO: CARGAR TAREAS DEL SERVIDOR TRAS LOGIN 🌟 ---
        globalTasks = data.globalTasks || {};
        myTaskProgress = data.taskProgress || {};
        myClaimedTasks = data.claimedTasks || {}; console.log(`[DEBUG] Updated myClaimedTasks from ${data.type}:`, myClaimedTasks);
        if (typeof checkTaskBadge === 'function') checkTaskBadge();

        // 🌟 NUEVO: Pedir datos del squad si pertenece a uno, para las recompensas de Squad
        if (data.player.squad) {
            ws.send(MessagePack.encode({ type: 'get_squad_details_silent', squadId: data.player.squad }));
        }

        // 🛑 EL FIX 3: Cargar tu ropa desde el servidor al entrar
        player.equipped = data.player.equipped || { head: 'head_default', body: 'body_default', hands: 'none' };
        // 🐾 Compañeros equipados
        player.companions = Array.isArray(data.player.companions) ? data.player.companions : [];
        if (!player.equipped.companion) player.equipped.companion = player.companions[0] || 'none';
        // --- NUEVO: RECIBIR TU ROL ---
        player.role = data.player.role;

        // EL FIX: Comprobamos si los botones existen antes de intentar cambiarles el 'style'
        const appEditModeBtn = document.getElementById('app-edit-mode');
        const appGodPanelBtn = document.getElementById('app-god-panel');
        const appSkelBtn = document.getElementById('app-skel');
        const appAargScriptBtn = document.getElementById('app-aargscript');
        const appAssetsBtn = document.getElementById('app-assets');

        // Ocultar o Mostrar el botón del Editor según tu rol
        // Admin tools: solo admin o dueño del planeta. Studio/Assets: todo logueado no-guest.
        const isLoggedUser = !!player.accountId && player.role !== 'guest' && !player.isGuest;
        if (player.role === 'admin' || data.isPlanetOwner) {
            if (appEditModeBtn) appEditModeBtn.style.display = 'flex';
            if (appGodPanelBtn) appGodPanelBtn.style.display = 'flex';
            if (appSkelBtn) appSkelBtn.style.display = 'flex';
            if (appAargScriptBtn) appAargScriptBtn.style.display = 'flex';
            if (appAssetsBtn) appAssetsBtn.style.display = 'flex';
        } else {
            if (appEditModeBtn) appEditModeBtn.style.display = 'none';
            if (appGodPanelBtn) appGodPanelBtn.style.display = 'none';
            if (appSkelBtn) appSkelBtn.style.display = 'none';
            if (appAargScriptBtn) appAargScriptBtn.style.display = isLoggedUser ? 'flex' : 'none';
            if (appAssetsBtn) appAssetsBtn.style.display = isLoggedUser ? 'flex' : 'none';
            editMode = false;
        }
        // Set the active highlight to match the equipped weapon
        const slotIndex = player.hotbar.indexOf(player.equippedWeapon);
        if (slotIndex !== -1) {
            player.activeSlot = slotIndex;
        }

        // Redraw the HUD so it shows your saved items!
        renderHudHotbar();

        // MORPH THE TRAY BUTTON INTO "SIGN OUT"
        isLoggedIn = true;
        window.isLoggedIn = true;
        const authBg = appAuth.querySelector('.app-bg');
        const authText = appAuth.querySelector('span');

        authBg.innerHTML = '<img src="items/icons/door.png" class="pixel-icon" alt="Sign Out">';
        authBg.style.background = 'linear-gradient(135deg, #ff0844 0%, #ffb199 100%)';
        authText.innerText = 'Sign Out';

        // Update our local character with the DB memory
        player.username = data.player.username;
        player.worldX = data.player.worldX;
        player.worldY = data.player.worldY;
        var loginUnderBridges = Array.isArray(data.player.underBridges)
            ? data.player.underBridges.filter((z) => typeof z === 'string' && z.length > 0 && z.length <= 64).slice(0, 16)
            : [];
        player.underBridges = loginUnderBridges;
        window.__aargonBridgeRestoreIds = loginUnderBridges.slice();
        player.coins = data.player.coins || 0;
        player.gems = data.player.gems || 0;
        player.kills = data.player.kills || 0;
        player.losses = data.player.losses || 0;
        player.elo = data.player.elo || 1000;
        player.squadName = data.player.squadName;
        player.squadLogo = data.player.squadLogo;
        player.squad = data.player.squad;

        // Guardar tus atributos y permisos de squad al entrar al juego
        player.squadCanInvite = !!data.player.squadCanInvite;
        player.squadCanKick = !!data.player.squadCanKick;
        player.squadCanAssignRoles = !!data.player.squadCanAssignRoles;
        player.isLeader = !!data.player.isLeader;
        player.squadRole = data.player.squadRole || null;
        player.squadTitle = data.player.squadTitle || null;
        // Actualizar el botón de radio al loguearse
        updateSquadChatButton();
        // Force an immediate camera update
        lastNetworkString = "";
    }
    // --- NUEVO: RECIBIR SOLICITUD DE AMISTAD ---
    else if (data.type === 'friend_request') {
        window.pendingRequests = window.pendingRequests || [];
        window.pendingRequests.push(data);

        if (typeof window.checkPendingRequests === 'function') {
            window.checkPendingRequests();
        } else {
            const notifBtnContainer = document.getElementById('notif-btn-container');
            if (notifBtnContainer) notifBtnContainer.style.display = 'block';
            const friendBadge = document.getElementById('friend-notif-badge');
            if (friendBadge) {
                friendBadge.style.display = 'flex';
                friendBadge.innerText = window.pendingRequests.length;
            }
        }

        if (typeof wakeUpIsland === 'function') wakeUpIsland(5000);

        drawNotifHeadIcon();
    }
    // --- RECIBIR INVITACIÓN A UN CLAN ---
    else if (data.type === 'squad_invite') {
        window.pendingRequests = window.pendingRequests || [];
        window.pendingRequests.push(data);

        if (typeof window.checkPendingRequests === 'function') {
            window.checkPendingRequests();
        } else {
            const notifBtnContainer = document.getElementById('notif-btn-container');
            if (notifBtnContainer) notifBtnContainer.style.display = 'block';
            const friendBadge = document.getElementById('friend-notif-badge');
            if (friendBadge) {
                friendBadge.style.display = 'flex';
                friendBadge.innerText = window.pendingRequests.length;
            }
        }

        if (typeof wakeUpIsland === 'function') wakeUpIsland(5000);

        drawNotifHeadIcon();
    }
    // --- RECIBIR ACTUALIZACIÓN DEL GANI EDITOR ---
    else if (data.type === 'sync_skeleton') {
        SKELETON_DATA.anchors = data.anchors;
    } else if (data.type === 'sync_item_stats') {
        if (window.MASTER_CATALOG && window.MASTER_CATALOG[data.itemId]) {
            if (!window.MASTER_CATALOG[data.itemId].dirStats) window.MASTER_CATALOG[data.itemId].dirStats = {};
            window.MASTER_CATALOG[data.itemId].dirStats[data.direction] = data.stats;
        }
        if (window.weaponsDB && window.weaponsDB[data.itemId]) {
            if (!window.weaponsDB[data.itemId].dirStats) window.weaponsDB[data.itemId].dirStats = {};
            window.weaponsDB[data.itemId].dirStats[data.direction] = data.stats;
        }
    } else if (data.type === 'sync_melee_stats') {
        if (weaponsDB[data.weaponId]) {
            // Aseguramos que el objeto exista
            if (!weaponsDB[data.weaponId].dirStats) {
                weaponsDB[data.weaponId].dirStats = {};
            }
            // Sobreescribimos solo la configuración del lado que se editó
            weaponsDB[data.weaponId].dirStats[data.direction] = data.stats;
        }
    }
};

// =========================================================
//  CONSTRUCTOR DINÁMICO DE LA INTERFAZ DE ZONAS
// =========================================================
let activeZoneFilter = 'all'; // 'all' muestra todo. Si es 'trash', solo muestra basureros.
let showSafeZoneVisuals = false; // Memoria del interruptor principal

function buildZoneUI() {
    const selectEl = document.getElementById('zone-type-select');
    const modalSelectEl = document.getElementById('modal-zone-type-select');
    const filterContainer = document.getElementById('zone-filter-buttons');

    const defaultConfigs = {
        safe: { name: "Zona Segura", icon: "🛡️", colorBorder: "rgba(46, 204, 113, 0.8)", colorFill: "rgba(46, 204, 113, 0.2)" },
        trash: { name: "Basurero / Chatarra", icon: "🗑️", colorBorder: "rgba(230, 126, 34, 0.8)", colorFill: "rgba(230, 126, 34, 0.2)" },
        dig: { name: "Zona de Excavación", icon: "⛏️", colorBorder: "rgba(139, 69, 19, 0.8)", colorFill: "rgba(139, 69, 19, 0.2)" },
        turf: { name: "Turf (Respawn Clan)", icon: "🏴", colorBorder: "rgba(231, 76, 60, 0.9)", colorFill: "rgba(231, 76, 60, 0.15)" },
        indoor: { name: "Interior / Techo", icon: "🏠", colorBorder: "rgba(52, 152, 219, 0.8)", colorFill: "rgba(52, 152, 219, 0.2)" },
        npc: { name: "Zona NPC", icon: "🤖", colorBorder: "rgba(155, 89, 182, 0.8)", colorFill: "rgba(155, 89, 182, 0.2)" },
        bridge: { name: "Puente (Debajo/Encima)", icon: "🌉", colorBorder: "rgba(241, 196, 15, 0.9)", colorFill: "rgba(241, 196, 15, 0.15)" }
    };

    const configs = (window.ZONE_CONFIG && Object.keys(window.ZONE_CONFIG).length > 0)
        ? window.ZONE_CONFIG
        : defaultConfigs;

    if (selectEl) selectEl.innerHTML = '';
    if (modalSelectEl) modalSelectEl.innerHTML = '';
    if (filterContainer) {
        filterContainer.innerHTML = '<button class="tool-btn active zone-filter-btn" data-target="all" style="background: #3498db;">🌟 Todo</button>';
    }

    for (const [key, config] of Object.entries(configs)) {
        const zoneLabel = (typeof window.zoneLabelForKey === 'function')
            ? window.zoneLabelForKey(key, config)
            : config.name;
        if (selectEl) {
            selectEl.innerHTML += `<option value="${key}">${zoneLabel}</option>`;
        }
        if (modalSelectEl) {
            modalSelectEl.innerHTML += `<option value="${key}">${zoneLabel}</option>`;
        }
        if (filterContainer) {
            filterContainer.innerHTML += `<button class="tool-btn zone-filter-btn" data-target="${key}" style="background: rgba(255,255,255,0.1);">${zoneLabel}</button>`;
        }
    }

    document.querySelectorAll('.zone-filter-btn').forEach(btn => {
        btn.onclick = (e) => {
            document.querySelectorAll('.zone-filter-btn').forEach(b => {
                b.style.background = 'rgba(255,255,255,0.1)';
                b.classList.remove('active');
            });

            const targetBtn = e.currentTarget || e.target;
            targetBtn.style.background = '#3498db';
            targetBtn.classList.add('active');
            activeZoneFilter = targetBtn.getAttribute('data-target');
        };
    });
}

// --- UPDATED LOGIN BUTTON ---
loginBtn.addEventListener('click', () => {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
        authMessage.style.color = '#f1c40f';
        authMessage.innerText = "Still connecting... please wait.";
        return;
    }

    if (authEmail.value && authPassword.value) {
        ws.send(MessagePack.encode({
            type: 'login',
            email: authEmail.value.trim().toLowerCase(), // Send email instead of username
            password: authPassword.value
        }));
    } else {
        authMessage.innerText = "Please enter your email and password.";
    }
});

// --- UPDATED REGISTER BUTTON ---
registerBtn.addEventListener('click', () => {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
        authMessage.style.color = '#f1c40f';
        authMessage.innerText = "Still connecting... please wait.";
        return;
    }

    if (authEmail.value && authUsername.value && authPassword.value) {
        ws.send(MessagePack.encode({
            type: 'register',
            email: authEmail.value.trim().toLowerCase(), // Add email
            username: authUsername.value.trim(),         // Add display name
            password: authPassword.value,
            guestSnapshot: (typeof window.loadGuestSnapshot === 'function') ? window.loadGuestSnapshot() : null,
            guideDone: (() => { try { return localStorage.getItem('aargon_guide_done') === '1'; } catch (e) { return false; } })()
        }));
    } else {
        authMessage.style.color = '#ff6b6b';
        authMessage.innerText = "Please fill out Email, Display Name, and Password to sign up.";
    }
});

// Send our state to the server ONLY when something changes


// Herramienta de testeo de consola para la animacion de compra
window.testBuyCelebration = function(itemName = 'Arma de Prueba', iconSrc = 'items/icons/aargon-green.png') {
    const celebOverlay = document.getElementById('purchase-celebration');
    if (!celebOverlay) return console.error('Overlay no encontrado');
    const celebContent = document.getElementById('celebration-content');
    const celebItemName = document.getElementById('celebration-item-name');
    

    celebItemName.innerText = itemName;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = (typeof window.fixAssetUrl === 'function') ? window.fixAssetUrl(iconSrc) : iconSrc;
    img.onload = () => {
        const canvas = document.createElement('canvas');
        const isWep = img.naturalHeight >= 64 && img.naturalWidth >= 48; 
        const isRanged = isWep && (img.naturalHeight >= 128); // if it has a second row, probably a gun
        let sw = img.naturalWidth;
          let sh = img.naturalHeight;
          let sy = 0;
          let isMount = (img.naturalWidth === 384 && img.naturalHeight === 384);
          let isSpriteWep = !isMount && (img.naturalHeight >= 64 && img.naturalWidth >= 48);

          if (isMount) {
              sw = 96;
              sh = 96;
          } else if (isSpriteWep) {
              sw = 48;
              sh = 64;
              sy = (img.naturalHeight >= 128) ? 64 : 0;
          }
        canvas.width = sw;
        canvas.height = sh;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, sy, sw, sh, 0, 0, sw, sh);
        const croppedFront = canvas.toDataURL();
        
        ctx.globalCompositeOperation = 'source-in';
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, sw, sh);
        const croppedEdge = canvas.toDataURL();
        
        document.querySelectorAll('.celeb-item-layer').forEach(layer => {
                        layer.src = croppedFront;
                        if (isMount) {
                            layer.style.transform = layer.style.transform.replace(/rotateZ\([^)]+\)/, 'rotateZ(0deg)');
                        } else {
                            if (layer.style.transform.includes('rotateZ')) {
                                layer.style.transform = layer.style.transform.replace(/rotateZ\([^)]+\)/, 'rotateZ(20deg)');
                            } else {
                                layer.style.transform += ' rotateZ(20deg)';
                            }
                        }
                    });
                    document.querySelectorAll('.celeb-item-layer-black').forEach(layer => {
                        layer.src = croppedEdge;
                        if (isMount) {
                            layer.style.transform = layer.style.transform.replace(/rotateZ\([^)]+\)/, 'rotateZ(0deg)');
                        } else {
                            if (layer.style.transform.includes('rotateZ')) {
                                layer.style.transform = layer.style.transform.replace(/rotateZ\([^)]+\)/, 'rotateZ(20deg)');
                            } else {
                                layer.style.transform += ' rotateZ(20deg)';
                            }
                        }
                    });
    };

    celebOverlay.style.display = 'flex';
    celebOverlay.onclick = () => {
        celebContent.style.transform = 'scale(0)';
        celebContent.style.opacity = '0';
                celebOverlay.style.opacity = '0';
                setTimeout(() => { celebOverlay.style.display = 'none'; }, 600);
    };
    setTimeout(() => {
                celebOverlay.style.opacity = '1';
                celebContent.style.transform = 'scale(1)';
                celebContent.style.opacity = '1';
            }, 50);
};

// 🎉 Celebración genérica (título + nombre + icono). Usada por la guía.
window.showCelebration = function (title, itemName, iconSrc, onClose) {
    const celebOverlay = document.getElementById('purchase-celebration');
    if (!celebOverlay) return;
    const celebContent = document.getElementById('celebration-content');
    const celebItemName = document.getElementById('celebration-item-name');
    const celebTitle = document.getElementById('celebration-title');
    if (celebTitle) celebTitle.innerText = title || '¡COMPRA EXITOSA!';
    if (celebItemName) celebItemName.innerText = itemName || '';

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = (typeof window.fixAssetUrl === 'function') ? window.fixAssetUrl(iconSrc || '') : (iconSrc || '');
    img.onload = () => {
        const canvas = document.createElement('canvas');
        let sw = img.naturalWidth, sh = img.naturalHeight, sy = 0, rot = 'rotateZ(20deg)';
        if (img.naturalWidth === 128 && img.naturalHeight === 128) {
            // Sprite de compañero (4x4 de 32x32): usar primer frame
            sw = 32; sh = 32; sy = 0; rot = 'rotateZ(0deg)';
        } else if (img.naturalWidth === 384 && img.naturalHeight === 384) {
            sw = 96; sh = 96; rot = 'rotateZ(0deg)';
        } else if (img.naturalHeight >= 64 && img.naturalWidth >= 48) {
            sw = 48; sh = 64; sy = (img.naturalHeight >= 128) ? 64 : 0;
        }
        canvas.width = sw; canvas.height = sh;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, sy, sw, sh, 0, 0, sw, sh);
        const front = canvas.toDataURL();
        ctx.globalCompositeOperation = 'source-in'; ctx.fillStyle = '#000000'; ctx.fillRect(0, 0, sw, sh);
        const edge = canvas.toDataURL();
        document.querySelectorAll('.celeb-item-layer').forEach(l => { l.src = front; l.style.transform = l.style.transform.replace(/rotateZ\([^)]+\)/, rot); });
        document.querySelectorAll('.celeb-item-layer-black').forEach(l => { l.src = edge; l.style.transform = l.style.transform.replace(/rotateZ\([^)]+\)/, rot); });
    };

    celebOverlay.style.display = 'flex';
    celebOverlay.onclick = () => {
        if (celebContent) { celebContent.style.transform = 'scale(0)'; celebContent.style.opacity = '0'; }
        celebOverlay.style.opacity = '0';
        setTimeout(() => { celebOverlay.style.display = 'none'; if (typeof onClose === 'function') onClose(); }, 600);
    };
    setTimeout(() => {
        celebOverlay.style.opacity = '1';
        if (celebContent) { celebContent.style.transform = 'scale(1)'; celebContent.style.opacity = '1'; }
    }, 50);
};

// Recompensa de la guía
if (typeof ws !== 'undefined') {
    // se maneja en el router principal (ver más abajo)
}



// =========================================================
// Squad logo: image fallback to a monogram when empty/broken
// =========================================================
function squadLogoInitials(name) {
    const clean = String(name || '').trim().replace(/\s+/g, ' ');
    if (!clean) return '?';
    const parts = clean.split(' ');
    if (parts.length >= 2 && parts[0] && parts[1]) {
        return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return clean.slice(0, 2).toUpperCase();
}

function showSquadLogoFallback(el, name) {
    if (!el) return;
    el.innerHTML = '';
    const span = document.createElement('span');
    span.className = 'squad-logo-fallback';
    span.textContent = squadLogoInitials(name);
    el.appendChild(span);
}

function renderSquadLogo(el, url, name, allowFallback) {
    if (!el) return;
    el.dataset.squadName = name || '';
    const clean = String(url || '').trim();
    if (clean && !/^\s*javascript:/i.test(clean)) {
        const img = document.createElement('img');
        img.alt = '';
        img.style.width = '100%';
        img.style.height = '100%';
        img.style.objectFit = 'cover';
        img.onerror = () => {
            if (allowFallback === false) el.innerHTML = '';
            else showSquadLogoFallback(el, name);
        };
        img.src = clean;
        el.innerHTML = '';
        el.appendChild(img);
    } else if (allowFallback === false) {
        el.innerHTML = '';
    } else {
        showSquadLogoFallback(el, name);
    }
}

window.renderSquadLogo = renderSquadLogo;
window.showSquadLogoFallback = showSquadLogoFallback;

// Clan settings preview: empty outline with a literal "NO LOGO YET"
function showEditSquadLogoEmpty(el) {
    if (!el) return;
    el.innerHTML = '';
    const span = document.createElement('span');
    span.className = 'squad-logo-empty';
    span.textContent = 'NO LOGO YET';
    el.appendChild(span);
}

function renderEditSquadLogo(el, url) {
    if (!el) return;
    const clean = String(url || '').trim();
    if (clean && !/^\s*javascript:/i.test(clean)) {
        const img = document.createElement('img');
        img.alt = '';
        img.style.width = '100%';
        img.style.height = '100%';
        img.style.objectFit = 'cover';
        img.onerror = () => showEditSquadLogoEmpty(el);
        img.src = clean;
        el.innerHTML = '';
        el.appendChild(img);
    } else {
        showEditSquadLogoEmpty(el);
    }
}

window.renderEditSquadLogo = renderEditSquadLogo;