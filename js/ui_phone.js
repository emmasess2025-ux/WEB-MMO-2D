// =========================================================
// UI PHONE MODULE: Apps, Modals, Inbox, Social, Profiles
// =========================================================

// --- LÓGICA DE LA APP DE ACTUALIZACIONES ---
const appUpdates = document.getElementById('app-updates');
const updatesModal = document.getElementById('updates-modal');
const closeUpdatesModal = document.getElementById('close-updates-modal');
const updatesListContainer = document.getElementById('updates-list-container');

if (appUpdates) {
    appUpdates.addEventListener('click', () => {
        hideTrayForModal();
        renderPatchNotes();
        updatesModal.style.display = 'flex';
    });
}

if (closeUpdatesModal) {
    closeUpdatesModal.addEventListener('click', () => {
        updatesModal.style.display = 'none';
        restoreTrayAfterModal();
    });
}

function stripPatchEmojis(value) {
    let out = String(value || '');
    try {
        out = out.replace(/[\p{Extended_Pictographic}\uFE0F\u200D\u20E3]/gu, '');
    } catch (e) {
        out = out.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F\u200D]/gu, '');
    }
    return out.replace(/\u200B/g, '').replace(/[ \t]{2,}/g, ' ').trim();
}

function renderPatchNotes() {
    updatesListContainer.innerHTML = "";

    if (!window.PATCH_NOTES || window.PATCH_NOTES.length === 0) {
        updatesListContainer.innerHTML = '<div class="pn-empty">' + ((typeof t === 'function') ? t('updates.empty') : 'No hay noticias recientes.') + '</div>';
        return;
    }

    window.PATCH_NOTES.forEach((note, index) => {
        // Formatear la fecha
        const dateObj = new Date(note.date);
        const dateString = dateObj.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

        // Destacar el parche más reciente
        const isNewest = index === 0;

        const noteDiv = document.createElement('div');
        noteDiv.className = 'patch-note';

        const title = stripPatchEmojis(note.title);
        const version = stripPatchEmojis(note.version);
        const description = stripPatchEmojis(note.description);
        const newLabel = (typeof t === 'function') ? t('updates.new') : 'NEW';

        noteDiv.innerHTML = `
                    <div class="pn-head">
                        <h4 class="pn-title">${escapeHTML(title)}${isNewest ? ` <span class="pn-new">${escapeHTML(newLabel)}</span>` : ''}</h4>
                        <span class="pn-version">v${escapeHTML(version)}</span>
                    </div>
                    <div class="pn-date">${escapeHTML(dateString)}</div>
                    <div class="pn-desc">${escapeHTML(description)}</div>
                `;

        updatesListContainer.appendChild(noteDiv);
    });
}


// --- PROFILE MODAL LOGIC ---
const profileModal = document.getElementById('profile-modal');
const closeProfile = document.getElementById('close-profile');
// --- CONECTADO AL CANVAS CLÁSICO GIGANTE ---
const profileCanvas = document.getElementById('profile-canvas');
let prCtx = (window.AargonRenderer && window.AargonRenderer.isPixi)
    ? null
    : profileCanvas.getContext('2d');
// small head badge drawn next to the player name
const profileHeadCanvas = document.getElementById('profile-head-canvas');
let prHeadCtx = (window.AargonRenderer && window.AargonRenderer.isPixi)
    ? null
    : (profileHeadCanvas ? profileHeadCanvas.getContext('2d') : null);
const profileCardEl = document.querySelector('#profile-modal .profile-card');
const profileHeaderEl = document.querySelector('#profile-modal .profile-header');

// =========================================================
// 🧷 TIGHT HEAD CROP
// Head sheets are 48x64 per frame but the drawn head only occupies a
// small part of it (default H_D.png frame 0 is 12x15 at 18,17), so a
// badge sized to the FRAME is mostly transparent padding. We measure the
// real alpha bounds once per head image and crop to that, then scale by
// an integer factor so the badge hugs the sprite and pixels stay square.
// getImageData throws on a tainted canvas (no CORS), in which case we
// fall back to the full frame.
// =========================================================
const headBoxCache = new Map();
let headProbe = null;

function headTightBox(img, row, fw, fh) {
    const key = (img.src || '') + '|' + row + '|' + fw + 'x' + fh;
    if (headBoxCache.has(key)) return headBoxCache.get(key);

    let box = { x: 0, y: 0, w: fw, h: fh, tight: false };
    try {
        if (!headProbe) headProbe = document.createElement('canvas');
        headProbe.width = fw;
        headProbe.height = fh;
        const pctx = headProbe.getContext('2d', { willReadFrequently: true });
        pctx.clearRect(0, 0, fw, fh);
        pctx.imageSmoothingEnabled = false;
        pctx.drawImage(img, 0, row * fh, fw, fh, 0, 0, fw, fh);

        const data = pctx.getImageData(0, 0, fw, fh).data;
        let minX = fw, minY = fh, maxX = -1, maxY = -1;
        for (let y = 0; y < fh; y++) {
            for (let x = 0; x < fw; x++) {
                if (data[(y * fw + x) * 4 + 3] > 8) {
                    if (x < minX) minX = x;
                    if (x > maxX) maxX = x;
                    if (y < minY) minY = y;
                    if (y > maxY) maxY = y;
                }
            }
        }
        if (maxX >= minX && maxY >= minY) {
            box = { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1, tight: true };
        }
    } catch (err) {
        // tainted canvas -> keep the full frame
    }
    headBoxCache.set(key, box);
    return box;
}
const profileNameDisplay = document.getElementById('profile-name-display');

// Nuevas variables para el botón de opciones
const profileOptionsBtn = document.getElementById('profile-options-btn');
const profileOtherControls = document.getElementById('profile-other-controls');
const addFriendBtn = document.getElementById('add-friend-btn');

// Variables del Modal de Opciones
const optionsModal = document.getElementById('options-modal');
const closeOptionsModal = document.getElementById('close-options-modal');
const editNameInput = document.getElementById('edit-name-input');
const saveNameBtn = document.getElementById('save-name-btn');

// own-profile slot lane: both slots reuse the existing actions, so nothing
// about opening the bag or the options modal changes
const profileSelfOptionsBtn = document.getElementById('profile-self-options-btn');
const profileSelfBagBtn = document.getElementById('profile-self-bag-btn');
if (profileSelfOptionsBtn) {
    profileSelfOptionsBtn.addEventListener('click', () => {
        const b = document.getElementById('profile-options-btn');
        if (b) b.click();
    });
}
if (profileSelfBagBtn) {
    profileSelfBagBtn.addEventListener('click', () => {
        // the bag renders underneath the profile modal, so close the profile
        // first - same effect as the X, minus the source-modal restore
        if (typeof profileModal !== 'undefined' && profileModal) {
            profileModal.style.display = 'none';
        }
        isProfileOpen = false;
        if (window.AargonPixiPreviews && window.AargonPixiPreviews.disposeProfile) {
            window.AargonPixiPreviews.disposeProfile();
        }
        const b = document.getElementById('app-inventory');
        if (b) b.click();
    });
}

let isProfileOpen = false;
let profileTargetId = null;
let profileAnimFrame = 0;
let currentProfileData = null; // 👈 Guarda toda la data del jugador inspeccionado



// =========================================================
// 🗣️ SISTEMA DE DIÁLOGOS RPG (A PRUEBA DE FALLOS v3)
// =========================================================
let dialogFullText = "";
let dialogCurrentIndex = 0;
let dialogTimer = null;
let isDialogTyping = false;

function showRetroDialog(texto) {
    if (!texto) return; // Escudo por si el texto viene vacío

    const box = document.getElementById('retro-dialog-box');
    const textEl = document.getElementById('retro-dialog-text');
    const indicator = document.getElementById('retro-dialog-indicator');

    if (!box || !textEl) {
        console.error("No se encontró el HTML de la caja de diálogo.");
        return;
    }

    // 1. Congelar al jugador MIENTRAS LEE (Cortamos toda inercia)
    player.vx = 0;
    player.vy = 0;
    player.isMoving = false;

    // 🛑 EL FIX: También detenemos al jugador hacia donde haya estado caminando
    keys.w = false; keys.a = false; keys.s = false; keys.d = false;

    // 2. Reiniciar la caja (Asegurar que la flechita se oculte al iniciar nuevo diálogo)
    box.style.display = 'block';
    if (indicator) indicator.style.display = 'none';

    // 3. Preparar las variables del texto
    dialogFullText = String(texto); // Forzar a que sea cadena de texto
    dialogCurrentIndex = 0;
    textEl.textContent = "";
    isDialogTyping = true;

    // 4. Limpiar timers viejos por si acaso
    if (dialogTimer) clearInterval(dialogTimer);

    // 5. Iniciar el efecto de máquina de escribir (1 letra cada 35ms)
    // OJO: se re-renderiza por substring con pre-wrap para no aplastar espacios intermedios
    dialogTimer = setInterval(() => {
        dialogCurrentIndex++;
        textEl.textContent = dialogFullText.substring(0, dialogCurrentIndex);

        if (dialogCurrentIndex >= dialogFullText.length) {
            finishTypingDialog();
        }
    }, 35);
}

// Función para rellenar de golpe cuando se completa o el jugador se salta la animación
function finishTypingDialog() {
    if (dialogTimer) clearInterval(dialogTimer);
    const textEl = document.getElementById('retro-dialog-text');
    const indicator = document.getElementById('retro-dialog-indicator');

    if (textEl) textEl.textContent = dialogFullText;
    isDialogTyping = false;

    // Mostrar la flechita
    if (indicator) indicator.style.display = 'block';
}

// --- Lógica de Interacción (Hacer Clic en la caja) ---
window.handleDialogClick = function (e) {
    // Evitar que el clic en la caja de diálogo se propague al mapa detrás
    if (e && e.preventDefault) e.preventDefault();
    if (e && e.stopPropagation) e.stopPropagation();

    const box = document.getElementById('retro-dialog-box');

    if (isDialogTyping) {
        // Si está escribiendo y das clic, muestra todo el texto de golpe (Fast-Forward)
        finishTypingDialog();
    } else {
        // Si ya terminó de escribir y das clic, cerramos la caja y eres libre
        if (box) {
            box.style.display = 'none';
            // 🛑 EL FIX: Limpiamos la flechita para que no aparezca parpadeando la próxima vez que se abra de golpe
            const indicator = document.getElementById('retro-dialog-indicator');
            if (indicator) indicator.style.display = 'none';
        }
    }
};
function renderProfileUI(targetPlayer, targetId) {
    if (!targetPlayer) return;
    currentProfileData = targetPlayer;

    if (typeof profileNameDisplay !== 'undefined' && profileNameDisplay) {
        profileNameDisplay.innerText = targetPlayer.username || 'Player';
    }

    // Rank and ELO
    const targetElo = targetPlayer.elo !== undefined ? targetPlayer.elo : 1000;
    const rank = getPlayerRank(targetElo);
    const rankImgEl = document.getElementById('profile-rank-badge');
    const eloDisplay = document.getElementById('profile-elo-display');

    if (rankImgEl) {
        if (rank) {
            rankImgEl.src = rank.src;
            rankImgEl.style.display = 'block';
            rankImgEl.title = `${rank.name} (${targetElo} Pts)`;
        } else {
            rankImgEl.style.display = 'none';
        }
    }
    if (eloDisplay) {
        if (rank) {
            eloDisplay.innerText = targetElo;
            eloDisplay.style.display = 'block';
        } else {
            eloDisplay.style.display = 'none';
        }
    }

    // Rank line in the stats block: name comes from the Mongo ranks table
    // (window.RANKS), matched by the player's elo.
    const rankNameEl = document.getElementById('profile-rank-name');
    if (rankNameEl) rankNameEl.textContent = (rank && rank.name) ? rank.name : '—';

    // Clan Tag & Logo
    const tagContainer = document.getElementById('profile-squad-tag-container');
    if (tagContainer) {
        if (targetPlayer.squadName) {
            tagContainer.style.display = 'flex';
            const nameSpan = document.getElementById('profile-squad-name');
            if (nameSpan) nameSpan.innerText = `(${targetPlayer.squadName})`;

            const logoImg = document.getElementById('profile-squad-logo');
            if (logoImg) {
                if (targetPlayer.squadLogo) {
                    logoImg.src = targetPlayer.squadLogo;
                    logoImg.style.display = 'block';
                } else {
                    logoImg.style.display = 'none';
                }
            }
        } else {
            tagContainer.style.display = 'none';
        }
    }

    // Coins / Argons
    const coinsDisplay = document.getElementById('profile-coins-display');
    if (coinsDisplay) {
        const coinsVal = targetId === 'self' ? (player.coins || 0) : (targetPlayer.coins || 0);
        coinsDisplay.innerText = coinsVal;
    }

    // Kills, Losses, and KR
    const killsDisplay = document.getElementById('profile-kills-display');
    const lossesDisplay = document.getElementById('profile-losses-display');
    const krDisplay = document.getElementById('profile-kr-display');

    const k = targetId === 'self' ? (player.kills || 0) : (targetPlayer.kills || 0);
    const l = targetId === 'self' ? (player.losses || 0) : (targetPlayer.losses || 0);

    if (killsDisplay) killsDisplay.innerText = k;
    if (lossesDisplay) lossesDisplay.innerText = l;
    if (krDisplay) {
        const kr = l === 0 ? k.toFixed(2) : (k / l).toFixed(2);
        krDisplay.innerText = kr;
    }

    // Modal display
    if (typeof profileModal !== 'undefined' && profileModal) {
        profileModal.style.display = 'flex';
    }

    // Action buttons
    const mainActionsDiv = document.getElementById('profile-main-actions');
    const selfActionsDiv = document.getElementById('profile-self-actions');
    const moreOptionsBtn = document.getElementById('toggle-more-options-btn');
    const moreOptionsModal = document.getElementById('more-options-modal');
    const backFromMoreOptions = document.getElementById('back-from-more-options');
    const inviteSquadBtn = document.getElementById('invite-squad-btn');

    if (targetId === 'self') {
        // the old text button stays in the DOM as the click target for the
        // Options slot, but is no longer rendered
        if (typeof profileOptionsBtn !== 'undefined' && profileOptionsBtn) profileOptionsBtn.style.display = 'none';
        if (mainActionsDiv) mainActionsDiv.style.display = 'none';
        if (selfActionsDiv) selfActionsDiv.style.display = 'flex';
        if (moreOptionsBtn) moreOptionsBtn.style.display = 'none';
    } else {
        if (typeof profileOptionsBtn !== 'undefined' && profileOptionsBtn) profileOptionsBtn.style.display = 'none';
        if (selfActionsDiv) selfActionsDiv.style.display = 'none';
        if (mainActionsDiv) mainActionsDiv.style.display = 'flex';
        if (moreOptionsBtn) moreOptionsBtn.style.display = 'block';
        // add-friend-btn is shown by mainActionsDiv; its own display comes
        // from CSS (.profile-slot is a flex slot)

        const targetAccId = targetPlayer.accountId;
        const targetName = targetPlayer.username;
        const isFriend = player.friends && targetAccId && player.friends.includes(targetAccId);

        // Add / Remove Friend
        if (typeof addFriendBtn !== 'undefined' && addFriendBtn) {
            // The button is a hotbar-style slot holding an icon, so the label
            // lives in title/aria-label instead of innerText (which would wipe
            // the <img>). State is expressed with classes, not inline styles.
            const setFriendLabel = (key, fallback) => {
                const text = (typeof t === 'function') ? t(key) : fallback;
                addFriendBtn.title = text;
                addFriendBtn.setAttribute('aria-label', text);
            };
            const friendIcon = addFriendBtn.querySelector('img');
            const setFriendIcon = (file) => {
                if (friendIcon) friendIcon.src = 'items/icons/' + file;
            };
            addFriendBtn.classList.toggle('is-friend', !!isFriend);
            addFriendBtn.classList.remove('is-pending');

            if (isFriend) {
                setFriendLabel('profile.unfriend', 'Unfriend');
                setFriendIcon('unfriend.png');
                addFriendBtn.onclick = () => {
                    ws.send(MessagePack.encode({ type: 'remove_friend', targetId: targetAccId }));
                    if (typeof profileModal !== 'undefined') profileModal.style.display = 'none';
                };
            } else {
                setFriendLabel('profile.addFriend', 'Add Friend');
                setFriendIcon('add_friend.png');
                addFriendBtn.onclick = () => {
                    if (!targetAccId) {
                        alert("No puedes agregar como amigo a un Invitado.");
                        return;
                    }
                    ws.send(MessagePack.encode({ type: 'add_friend', friendAccountId: targetAccId }));
                    setFriendLabel('profile.friendSent', '✓ Sent');
                    addFriendBtn.classList.add('is-pending');
                    if (!player.friends) player.friends = [];
                    player.friends.push(targetAccId);
                };
            }
        }

        // Direct Message (PM)
        if (typeof profileMessageBtn !== 'undefined' && profileMessageBtn) {
            profileMessageBtn.onclick = () => {
                if (!targetAccId) {
                    alert("No puedes enviar mensajes a un Invitado.");
                    return;
                }
                if (typeof profileModal !== 'undefined') profileModal.style.display = 'none';
                lastPmSource = 'profile';
                openPMModal(targetAccId, targetName);
            };
        }

        // More Options & Invite to Squad
        if (moreOptionsBtn && moreOptionsModal) {
            moreOptionsBtn.onclick = () => {
                if (typeof profileModal !== 'undefined') profileModal.style.display = 'none';
                moreOptionsModal.style.display = 'flex';
                if (typeof window.refreshBlockBtnLabel === 'function') window.refreshBlockBtnLabel();

                if (inviteSquadBtn) {
                    if (!player.squad || !player.squadCanInvite) {
                        inviteSquadBtn.style.display = 'none';
                    } else {
                        inviteSquadBtn.style.display = 'block';
                        inviteSquadBtn.innerText = (typeof t === 'function') ? t('squad.invite') : "Invitar al Clan";
                        inviteSquadBtn.style.background = "rgba(155, 89, 182, 0.2)";
                        inviteSquadBtn.style.borderColor = "#9b59b6";
                        inviteSquadBtn.style.color = "white";
                        inviteSquadBtn.disabled = false;

                        inviteSquadBtn.onclick = () => {
                            const accId = currentProfileData?.accountId || targetAccId;
                            const uname = currentProfileData?.username || targetName;
                            const pId = (profileTargetId !== 'self' && profileTargetId !== 'offline') ? profileTargetId : null;

                            ws.send(MessagePack.encode({
                                type: 'send_squad_invite',
                                targetAccountId: accId,
                                targetUsername: uname,
                                targetPlayerId: pId
                            }));

                            inviteSquadBtn.dataset.inviting = "true";
                            inviteSquadBtn.innerText = "⏳ Enviando...";
                            inviteSquadBtn.style.background = "#7f8c8d";
                            inviteSquadBtn.style.borderColor = "#555";
                            inviteSquadBtn.disabled = true;
                        };
                    }
                }
            };
        }

        if (backFromMoreOptions) {
            backFromMoreOptions.onclick = () => {
                moreOptionsModal.style.display = 'none';
                if (typeof profileModal !== 'undefined') profileModal.style.display = 'flex';
            };
        }
    }

    // self only: show the Customize button; apply the saved look for everyone
    const customizeBtn = document.getElementById('profile-customize-btn');
    if (customizeBtn) customizeBtn.style.display = (targetId === 'self') ? 'flex' : 'none';
    if (targetId !== 'self' && typeof window.closeProfileCustomize === 'function') window.closeProfileCustomize();
    if (typeof window.applyProfileCustomization === 'function') {
        window.applyProfileCustomization(targetPlayer.customization || targetPlayer.profileCustomization || {});
    }

    drawProfileAnimation();
}

function openProfile(targetId, username, initialData = null) {
    isProfileOpen = true;
    profileTargetId = targetId;

    let targetPlayer;
    if (targetId === 'self') {
        targetPlayer = player;
    } else if (targetId === 'offline') {
        targetPlayer = {
            accountId: initialData ? initialData.accountId : null,
            username: username || (initialData ? initialData.username : 'Player'),
            role: initialData ? initialData.role : 'player',
            elo: initialData ? (initialData.elo || 1000) : 1000,
            kills: initialData ? (initialData.kills || 0) : 0,
            losses: initialData ? (initialData.losses || 0) : 0,
            coins: initialData ? (initialData.coins || 0) : 0,
            gems: initialData ? (initialData.gems || 0) : 0,
            squad: initialData ? initialData.squad : null,
            squadName: initialData ? initialData.squadName : null,
            squadLogo: initialData ? initialData.squadLogo : null,
            isGuest: false,
            equipped: {
                head: (initialData && initialData.equipped && initialData.equipped.head)
                    ? initialData.equipped.head : (initialData && initialData.headId ? initialData.headId : 'head_default'),
                body: (initialData && initialData.equipped && initialData.equipped.body)
                    ? initialData.equipped.body : 'body_default',
                hat: (initialData && initialData.equipped && initialData.equipped.hat)
                    ? initialData.equipped.hat : 'none'
            }
        };
    } else {
        const op = otherPlayers[targetId] || {};
        targetPlayer = {
            accountId: op.accountId || (initialData ? initialData.accountId : null),
            username: username || op.username || (initialData ? initialData.username : 'Player'),
            role: op.role || (initialData ? initialData.role : 'player'),
            elo: op.elo !== undefined ? op.elo : (initialData && initialData.elo !== undefined ? initialData.elo : 1000),
            kills: op.kills !== undefined ? op.kills : (initialData && initialData.kills !== undefined ? initialData.kills : 0),
            losses: op.losses !== undefined ? op.losses : (initialData && initialData.losses !== undefined ? initialData.losses : 0),
            coins: op.coins !== undefined ? op.coins : (initialData && initialData.coins !== undefined ? initialData.coins : 0),
            gems: op.gems !== undefined ? op.gems : (initialData && initialData.gems !== undefined ? initialData.gems : 0),
            squad: op.squad || (initialData ? initialData.squad : null),
            squadName: op.squadName || (initialData ? initialData.squadName : null),
            squadLogo: op.squadLogo || (initialData ? initialData.squadLogo : null),
            isGuest: op.isGuest !== undefined ? op.isGuest : (initialData ? initialData.isGuest : false),
            equipped: {
                head: (op.equipped && op.equipped.head) ? op.equipped.head : ((initialData && initialData.equipped && initialData.equipped.head) ? initialData.equipped.head : 'head_default'),
                body: (op.equipped && op.equipped.body) ? op.equipped.body : ((initialData && initialData.equipped && initialData.equipped.body) ? initialData.equipped.body : 'body_default'),
                hat: (op.equipped && op.equipped.hat) ? op.equipped.hat : ((initialData && initialData.equipped && initialData.equipped.hat) ? initialData.equipped.hat : 'none')
            }
        };
    }

    renderProfileUI(targetPlayer, targetId);

    // Si es otro jugador, pedir al servidor sus datos en vivo o de la BD
    if (targetId !== 'self' && typeof ws !== 'undefined' && ws.readyState === WebSocket.OPEN) {
        ws.send(MessagePack.encode({
            type: 'get_player_profile',
            targetId: targetId,
            username: username || targetPlayer.username,
            accountId: targetPlayer.accountId
        }));
    }
}

window.updateProfileModalWithData = function (profile, targetId) {
    if (!profile) return;
    if (profileTargetId === targetId || (currentProfileData && (currentProfileData.accountId === profile.accountId || currentProfileData.username === profile.username))) {
        const updated = Object.assign({}, currentProfileData || {}, profile);
        if (!updated.equipped) {
            updated.equipped = { head: 'head_default', body: 'body_default', hat: 'none' };
        }
        currentProfileData = updated;
        renderProfileUI(updated, profileTargetId);
    }
};

closeProfile.addEventListener('click', () => {
    isProfileOpen = false;
    profileModal.style.display = 'none';
    if (typeof window.closeProfileCustomize === 'function') window.closeProfileCustomize();
    if (window.AargonPixiPreviews && window.AargonPixiPreviews.disposeProfile) {
        window.AargonPixiPreviews.disposeProfile();
    }

    if (lastProfileSource === 'friends') {
        document.getElementById('friends-modal').style.display = 'flex';
        lastProfileSource = 'game';
    } else if (lastProfileSource === 'squad') {
        document.getElementById('my-squad-modal').style.display = 'flex';
        const _cm1 = document.getElementById('clan-members-modal');
        if (_cm1) _cm1.style.display = 'none';
        lastProfileSource = 'game';
    } else if (lastProfileSource === 'clan_members') {
        document.getElementById('clan-members-modal').style.display = 'flex';
        lastProfileSource = 'game';
    } else if (lastProfileSource === 'squad_member') {
        // Back from the profile: show only the inspector. If it was opened
        // from the members grid, keep that grid hidden until the inspector
        // closes (its close handler restores the grid).
        if (!window._smOpenedFromClanMembers) {
            document.getElementById('my-squad-modal').style.display = 'flex';
        }
        const _cm3 = document.getElementById('clan-members-modal');
        if (_cm3) _cm3.style.display = 'none';
        document.getElementById('squad-member-modal').style.display = 'flex'; // Frente
        lastProfileSource = 'game'; // Reseteamos
    }
});

profileOptionsBtn.addEventListener('click', () => {
    editNameInput.value = player.username;
    openWardrobe();
    profileModal.style.display = 'none'; // 🛑 HIDE PROFILE MODAL
    // The profile is hidden behind the wardrobe menu; free its contexts and
    // let drawProfilePreview re-create them when the profile is shown again.
    if (window.AargonPixiPreviews && window.AargonPixiPreviews.disposeProfile) {
        window.AargonPixiPreviews.disposeProfile();
    }
    optionsModal.style.display = 'flex';
});

// --- 🚩 REPORTAR / 🚫 BLOQUEAR (desde Más Opciones) ---
(function initModerationButtons() {
    const reportBtn = document.getElementById('report-player-btn');
    const blockBtn = document.getElementById('block-player-btn');
    const reportModal = document.getElementById('report-player-modal');
    const reportName = document.getElementById('report-player-name');
    const reportReason = document.getElementById('report-reason-select');
    const reportMsg = document.getElementById('report-message-input');
    const cancelReport = document.getElementById('cancel-report-btn');
    const confirmReport = document.getElementById('confirm-report-btn');
    let reportTarget = null;

    const targetAccount = () => (typeof currentProfileData !== 'undefined' && currentProfileData && currentProfileData.accountId) || null;
    const targetGameId = () => (typeof currentProfileData !== 'undefined' && currentProfileData && currentProfileData.gameId) || null;
    const closeReport = () => { if (reportModal) reportModal.style.display = 'none'; };

    if (reportBtn) reportBtn.addEventListener('click', () => {
        const gid = targetGameId();
        if (!gid) { alert('Este jugador no se puede reportar.'); return; }
        reportTarget = { gameId: gid, username: (currentProfileData && currentProfileData.username) || 'Jugador' };
        if (reportName) reportName.innerText = 'Jugador: ' + reportTarget.username;
        if (reportMsg) reportMsg.value = '';
        if (reportModal) reportModal.style.display = 'flex';
    });
    if (cancelReport) cancelReport.addEventListener('click', closeReport);
    if (reportModal) reportModal.addEventListener('click', (e) => { if (e.target === reportModal) closeReport(); });
    if (confirmReport) confirmReport.addEventListener('click', () => {
        if (!reportTarget) return;
        if (window.ws && window.ws.readyState === WebSocket.OPEN) {
            window.ws.send(MessagePack.encode({
                type: 'report_user', targetGameId: reportTarget.gameId,
                reason: reportReason ? reportReason.value : 'otro', message: reportMsg ? reportMsg.value : ''
            }));
        }
        closeReport();
    });

    if (blockBtn) blockBtn.addEventListener('click', () => {
        const acc = targetAccount();
        if (!acc) { alert('Este jugador es un invitado, no se puede bloquear.'); return; }
        const isBlocked = Array.isArray(player.blocked) && player.blocked.includes(acc);
        if (window.ws && window.ws.readyState === WebSocket.OPEN) {
            window.ws.send(MessagePack.encode({ type: isBlocked ? 'unblock_user' : 'block_user', targetAccountId: acc }));
        }
    });

    window.refreshBlockBtnLabel = function () {
        const bb = document.getElementById('block-player-btn');
        if (!bb) return;
        const acc = targetAccount();
        const isB = acc && Array.isArray(player.blocked) && player.blocked.includes(acc);
        bb.innerText = isB ? 'Desbloquear jugador' : 'Bloquear jugador';
    };
})();

// =========================================================
// ---  SISTEMA DEL MODAL DE OPCIONES ---
// =========================================================

// 1. Lógica de Pestañas (Tabs)
const opTabBtns = document.querySelectorAll('.op-tab-btn');
const opTabContents = document.querySelectorAll('.op-tab-content');

opTabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        opTabBtns.forEach(b => b.classList.remove('active'));
        opTabContents.forEach(c => c.style.display = 'none');

        btn.classList.add('active');

        const targetId = btn.getAttribute('data-target');
        document.getElementById(targetId).style.display = 'block';
    });
});

// 2. Cerrar Modal y AUTO-GUARDAR Todo (Nombre + Ropa)
closeOptionsModal.addEventListener('click', () => {

    // --- AUTO-GUARDAR NOMBRE ---
    const nameInput = document.getElementById('edit-name-input');
    if (nameInput) {
        const newName = nameInput.value.trim();
        // Verificamos que no esté vacío y que sea diferente al actual
        if (newName.length > 0 && newName !== player.username) {
            player.username = newName; // Actualizamos localmente

            // Si tienes un texto en la pantalla que muestra el nombre, lo actualizamos de una vez
            const profileNameDisplay = document.getElementById('profile-name-display');
            if (profileNameDisplay) profileNameDisplay.innerText = newName;

            if (typeof ws !== 'undefined' && ws && ws.readyState === WebSocket.OPEN) {
                // Enviamos el formato EXACTO que tu servidor espera:
                ws.send(MessagePack.encode({ type: 'change_username', newUsername: newName }));
            }
        }
    }

    // --- AUTO-GUARDAR ROPA ---
    const headId = ownedHeads[currentHeadIdx];
    const bodyId = ownedBodies[currentBodyIdx];
    const hatId = ownedHats[currentHatIdx];

    const isDifferent = (
        player.equipped.head !== headId ||
        player.equipped.body !== bodyId ||
        player.equipped.hat !== hatId
    );

    if (isDifferent) {
        player.equipped.head = headId;
        player.equipped.body = bodyId;
        player.equipped.hat = hatId;

        if (typeof ws !== 'undefined' && ws && ws.readyState === WebSocket.OPEN) {
            ws.send(MessagePack.encode({ type: 'update_wardrobe', head: headId, body: bodyId, hat: hatId }));
        }
    }

    // Ocultamos la ventana
    optionsModal.style.display = 'none';

    // The wardrobe previews own 3 WebGL contexts; release them on close.
    if (window.AargonPixiPreviews && window.AargonPixiPreviews.disposeWardrobe) {
        window.AargonPixiPreviews.disposeWardrobe();
    }

    // 🛑 RETURN TO PROFILE MODAL
    if (isProfileOpen) {
        profileModal.style.display = 'flex';
    }
});

// 3. The Isolated Walking Animation for the UI (CON ROPA Y SOMBRERO DINÁMICO)
function drawProfileAnimation() {
    if (window.AargonPixiPreviews && window.AargonPixiPreviews.drawProfile) {
        const handled = window.AargonPixiPreviews.drawProfile();
        if (handled || !window.AargonPixiPreviews.profileFailed) {
            if (isProfileOpen) requestAnimationFrame(drawProfileAnimation);
            return;
        }
    }

    if (!prCtx && profileCanvas) prCtx = profileCanvas.getContext('2d');
    if (!prCtx) return;
    prCtx.clearRect(0, 0, profileCanvas.width, profileCanvas.height);
    prCtx.imageSmoothingEnabled = false;

    // 1. ¿A quién estamos inspeccionando? Usamos la memoria exacta que guardó openProfile
    const targetP = currentProfileData || player;

    // 2. Obtener la ropa que lleva puesta
    const eq = targetP.equipped || { head: 'head_default', body: 'body_default', hat: 'none' };
    const safeSprites = window.loadedItemSprites || {};
    const dynBody = safeSprites[eq.body] || window.bodyImg || window.walkSprite;
    const dynHead = safeSprites[eq.head] || window.headImg;
    const dynHat = safeSprites[eq.hat]; // 🎩 Extraemos el sombrero

    if (!dynBody || !dynBody.complete) {
        requestAnimationFrame(drawProfileAnimation);
        return;
    }

    profileAnimFrame = (profileAnimFrame + 0.1) % 8;
    const fX = Math.floor(profileAnimFrame);

    // Fila 8: Caminar desarmado (Hacia abajo = Dirección 0)
    const bodyRow = SKELETON_DATA.states["walk_unarmed"] || 8;
    const headRow = 0;

    // Usar FRAME_WIDTH y FRAME_HEIGHT fijos para no deformar spritesheets grandes
    const pFrameW = FRAME_WIDTH;
    const pFrameH = FRAME_HEIGHT;

    // Fixed zoom: the canvas may shrink to crop empty margin, but the avatar
    // itself must keep the same on-screen size.
    const drawScale = 4.5;
    const drawW = pFrameW * drawScale;
    const drawH = pFrameH * drawScale;

    const drawX = (profileCanvas.width - drawW) / 2;
    const drawY = (profileCanvas.height - drawH) / 2;

    // 3. Dibujar CUERPO
    prCtx.drawImage(
        dynBody,
        fX * pFrameW, bodyRow * pFrameH, pFrameW, pFrameH,
        drawX, drawY,
        drawW, drawH
    );

    // Extraer el bamboleo de la cabeza para el cuadro exacto de la animación
    const fKey = `walk_unarmed_0_${fX}`;
    const rawAnchors = (SKELETON_DATA.anchors && SKELETON_DATA.anchors[fKey]) ? SKELETON_DATA.anchors[fKey] : {};
    const headAnc = rawAnchors.head || [0, 0];

    // ==========================================================
    // 🧠 EL WOBBLE (BAMBOLEO) MATEMÁTICO PARA EL PERFIL
    // ==========================================================
    const WOBBLE_PATTERN = [0, 1, 0, -1, 0, 1, 0, -1];
    const currentWalkFrame = fX % 8;
    const wobbleY = WOBBLE_PATTERN[currentWalkFrame] || 0;

    // Calculamos la coordenada FINAL para el perfil
    const finalHeadX = drawX + (headAnc[0] * drawScale);
    const finalHeadY = drawY + ((headAnc[1] + wobbleY) * drawScale);

    // 4. Dibujar CABEZA
    if (dynHead && dynHead.complete && dynHead.naturalWidth > 0) {
        const headFrameH = dynHead.height / 4;
        prCtx.drawImage(
            dynHead,
            0, headRow * headFrameH, pFrameW, headFrameH, // X es 0, igual que el sombrero
            finalHeadX, finalHeadY, drawW, headFrameH * drawScale
        );

        // same frame, cropped to the head's real pixels and scaled up
        if (prHeadCtx) {
            const hc = profileHeadCanvas;
            const box = headTightBox(dynHead, headRow, pFrameW, headFrameH);

            // integer scale, capped so the badge stays ~32px on its long side
            const PROFILE_HEAD_TARGET = 32;
            let hs = Math.floor(PROFILE_HEAD_TARGET / Math.max(box.w, box.h));
            if (!isFinite(hs) || hs < 1) hs = 1;
            if (hs > 12) hs = 12;

            const cw = box.w * hs;
            const ch = box.h * hs;
            if (hc.width !== cw || hc.height !== ch) {
                hc.width = cw;
                hc.height = ch;
                hc.style.width = cw + 'px';
                hc.style.height = ch + 'px';
            }

            prHeadCtx.imageSmoothingEnabled = false;
            prHeadCtx.clearRect(0, 0, cw, ch);
            prHeadCtx.drawImage(
                dynHead,
                box.x, headRow * headFrameH + box.y, box.w, box.h,
                0, 0, cw, ch
            );

            // publish the header strip's real height so the divider and the
            // three body columns sit right underneath it. Clamped to a 56px
            // floor so the title strip keeps its height whether or not the
            // rank badge is present (own profile has no rank badge).
            if (profileCardEl) {
                const measured = (profileHeaderEl && profileHeaderEl.offsetHeight) || ch;
                const headerH = Math.max(56, measured);
                const px = headerH + 'px';
                if (profileCardEl.style.getPropertyValue('--profile-header-h') !== px) {
                    profileCardEl.style.setProperty('--profile-header-h', px);
                }
            }
        }
    } else if (prHeadCtx) {
        prHeadCtx.clearRect(0, 0, profileHeadCanvas.width, profileHeadCanvas.height);
    }

    // 5. 🎩 Dibujar SOMBRERO
    if (dynHat && dynHat.complete && dynHat.naturalWidth > 0) {
        const hatFrameH = dynHat.height / 4;
        prCtx.drawImage(
            dynHat,
            0, 0, pFrameW, hatFrameH,
            finalHeadX, finalHeadY, drawW, hatFrameH * drawScale
        );
    }
    // ==========================================================

    // 🛑 EL FIX: Solo pedir el siguiente frame si la ventana sigue abierta
    if (isProfileOpen) {
        requestAnimationFrame(drawProfileAnimation);
    }
}
// --- LÓGICA DEL INBOX Y CHAT PRIVADO ---
const inboxModal = document.getElementById('inbox-modal');
const closeInboxModal = document.getElementById('close-inbox-modal');
const inboxListContainer = document.getElementById('inbox-list-container');

const pmModal = document.getElementById('pm-modal');
const backToInboxBtn = document.getElementById('back-to-inbox-btn');
const pmTargetName = document.getElementById('pm-target-name');
const pmHistoryContainer = document.getElementById('pm-history-container');
const pmInput = document.getElementById('pm-input');
const pmSendBtn = document.getElementById('pm-send-btn');
const profileMessageBtn = document.getElementById('profile-message-btn');

let currentChatTargetId = ""; // AHORA USAMOS EL ID
let currentChatTargetName = "";
let currentChatTargetHead = "head_default"; // 👈 NUEVA VARIABLE
// =========================================================
// 👕 SISTEMA DE GUARDARROPA (CARRUSEL)
// =========================================================
let ownedHeads = [];
let ownedBodies = [];
let ownedHats = []; // 🎩 NUEVO
let currentHeadIdx = 0;
let currentBodyIdx = 0;
let currentHatIdx = 0;
let activeWardrobeCat = 'hat';

function wardrobeItemsFor(cat) {
    if (cat === 'head') return ownedHeads;
    if (cat === 'body') return ownedBodies;
    return ownedHats;
}

function wardrobeCurrentIndex(cat) {
    if (cat === 'head') return currentHeadIdx;
    if (cat === 'body') return currentBodyIdx;
    return currentHatIdx;
}

let wardrobeHatFolderImg = null;
function getWardrobeHatFolderImage() {
    if (!wardrobeHatFolderImg) {
        wardrobeHatFolderImg = new Image();
        wardrobeHatFolderImg.src = 'items/players/hat/cap.png';
    }
    return wardrobeHatFolderImg;
}

function getWardrobeIcon(itemId, cat, size = 64, spriteOverride = null) {
    if (!itemId || itemId === 'none') return null;

    let sprite = spriteOverride || null;
    if (!sprite) {
        try {
            if (typeof getItemSprite === 'function') sprite = getItemSprite(itemId, false);
        } catch (e) { }
    }
    if (!sprite) {
        const sprites = window.loadedItemSprites || {};
        sprite = sprites[itemId]
            || (cat === 'head' ? window.headImg : null)
            || (cat === 'body' ? window.bodyImg : null);
    }
    if (!sprite && cat === 'hat') sprite = getWardrobeHatFolderImage();
    if (!sprite) return null;

    const usePixiIcon = !!window.AargonPixiIcons;
    const canvas = document.createElement(usePixiIcon ? 'img' : 'canvas');
    canvas.width = size;
    canvas.height = size;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.objectFit = 'contain';
    canvas.style.imageRendering = 'pixelated';
    const ctx = usePixiIcon ? null : canvas.getContext('2d');

    const draw = () => {
        const nw = sprite.naturalWidth || sprite.width;
        const nh = sprite.naturalHeight || sprite.height;
        if (!nw || !nh) return;

        let sw = nw;
        let sh = nh;
        if (cat === 'head' || cat === 'hat') {
            sw = Math.min(48, nw);
            sh = nh / 4;
        } else if (cat === 'body') {
            sw = Math.min(48, nw);
            sh = Math.min(64, nh);
        }

        // Tight crop around the first frame's visible pixels (same as the inventory icons)
        let box = { x: 0, y: 0, w: sw, h: sh };
        if (typeof headTightBox === 'function') {
            box = headTightBox(sprite, 0, sw, sh);
        }
        const srcW = box.w || sw;
        const srcH = box.h || sh;
        const padding = 4;
        const scale = Math.min((size - padding * 2) / srcW, (size - padding * 2) / srcH);
        const dw = srcW * scale;
        const dh = srcH * scale;
        const spec = {
            img: sprite,
            sx: box.x, sy: box.y, sw: srcW, sh: srcH,
            targetW: size, targetH: size,
            x: (size - dw) / 2,
            y: (size - dh) / 2,
            w: dw, h: dh
        };

        if (usePixiIcon) {
            window.AargonPixiIcons.setImg(canvas, spec, true);
            return;
        }

        ctx.clearRect(0, 0, size, size);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(sprite, box.x, box.y, srcW, srcH, spec.x, spec.y, dw, dh);
    };

    if (sprite.complete && (sprite.naturalWidth || sprite.width)) {
        draw();
        setTimeout(draw, 0);
    } else {
        sprite.addEventListener('load', draw, { once: true });
    }
    return canvas;
}

function wardrobeCatLabel(cat) {
    if (cat === 'head') return (typeof t === 'function') ? t('wardrobe.heads') : 'Cabezas';
    if (cat === 'body') return (typeof t === 'function') ? t('wardrobe.bodies') : 'Cuerpos';
    return (typeof t === 'function') ? t('wardrobe.hats') : 'Sombreros';
}

function renderWardrobe() {
    const list = document.getElementById('wardrobe-items-list');
    if (!list) return;

    document.querySelectorAll('.wardrobe-cat-btn').forEach((btn) => {
        const cat = btn.getAttribute('data-cat') || 'hat';
        const label = wardrobeCatLabel(cat);
        btn.classList.toggle('active', cat === activeWardrobeCat);
        btn.title = label;

        const representative = cat === 'head'
            ? ownedHeads[0]
            : (cat === 'body' ? ownedBodies[0] : ownedHats.find((id) => id !== 'none'));
        const catIcon = cat === 'hat'
            ? getWardrobeIcon('hat_folder', 'hat', 46, getWardrobeHatFolderImage())
            : (representative ? getWardrobeIcon(representative, cat, 46) : null);

        btn.innerHTML = '';
        if (catIcon) {
            btn.classList.remove('is-text');
            btn.appendChild(catIcon);
        } else {
            btn.classList.add('is-text');
            btn.textContent = label;
        }
    });

    const items = wardrobeItemsFor(activeWardrobeCat);
    const currentIdx = wardrobeCurrentIndex(activeWardrobeCat);
    const catalog = window.MASTER_CATALOG || {};

    list.innerHTML = '';
    items.forEach((itemId, idx) => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'wardrobe-item' + (idx === currentIdx ? ' active' : '');

        const iconWrap = document.createElement('div');
        iconWrap.className = 'wardrobe-item-icon';
        if (itemId === 'none') {
            iconWrap.classList.add('is-empty-label');
            iconWrap.textContent = (typeof t === 'function') ? t('wardrobe.empty') : 'Vacío';
        } else {
            const icon = getWardrobeIcon(itemId, activeWardrobeCat);
            if (icon) iconWrap.appendChild(icon);
            else iconWrap.textContent = '?';
        }

        const label = (itemId === 'none')
            ? ((typeof t === 'function') ? t('wardrobe.empty') : 'Vacío')
            : ((catalog[itemId] && catalog[itemId].name) ? catalog[itemId].name : itemId);
        card.title = label;
        card.setAttribute('aria-label', label);

        card.appendChild(iconWrap);
        card.onclick = () => {
            if (activeWardrobeCat === 'head') currentHeadIdx = idx;
            else if (activeWardrobeCat === 'body') currentBodyIdx = idx;
            else currentHatIdx = idx;
            updateWardrobePreview();
            renderWardrobe();
        };
        list.appendChild(card);
    });
}

document.querySelectorAll('.wardrobe-cat-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
        activeWardrobeCat = btn.getAttribute('data-cat') || 'hat';
        renderWardrobe();
        updateWardrobePreview();
    });
});

const wardrobeCatListEl = document.getElementById('wardrobe-cat-list');
const wardrobeCatUpEl = document.getElementById('wardrobe-cat-up');
const wardrobeCatDownEl = document.getElementById('wardrobe-cat-down');
if (wardrobeCatUpEl && wardrobeCatListEl) {
    wardrobeCatUpEl.addEventListener('click', () => wardrobeCatListEl.scrollBy({ top: -156, behavior: 'smooth' }));
}
if (wardrobeCatDownEl && wardrobeCatListEl) {
    wardrobeCatDownEl.addEventListener('click', () => wardrobeCatListEl.scrollBy({ top: 156, behavior: 'smooth' }));
}

function openWardrobe() {
    ownedHeads = ['head_default'];
    ownedBodies = ['body_default'];
    ownedHats = ['none']; // 🎩 Por defecto puedes no llevar sombrero

    const safeCatalog = window.MASTER_CATALOG || {};

    if (player.inventory) {
        player.inventory.forEach(item => {
            const itemId = typeof item === 'object' ? item.id : item;
            const catalogItem = safeCatalog[itemId];

            if (catalogItem) {
                if (catalogItem.category === 'head' && !ownedHeads.includes(itemId)) ownedHeads.push(itemId);
                if (catalogItem.category === 'body' && !ownedBodies.includes(itemId)) ownedBodies.push(itemId);
                if (catalogItem.category === 'hat' && !ownedHats.includes(itemId)) ownedHats.push(itemId); // 🎩
            }
        });
    }

    if (!player.equipped) player.equipped = { head: 'head_default', body: 'body_default', hat: 'none' };
    currentHeadIdx = Math.max(0, ownedHeads.indexOf(player.equipped.head));
    currentBodyIdx = Math.max(0, ownedBodies.indexOf(player.equipped.body));
    currentHatIdx = Math.max(0, ownedHats.indexOf(player.equipped.hat));

    renderWardrobe();
    updateWardrobePreview();
}

function drawWardrobePreviewCanvas(canvas, headId, bodyId, hatId, dir = 0) {
    if (!canvas) return;

    if (window.AargonPixiPreviews && window.AargonPixiPreviews.drawWardrobe) {
        if (window.AargonPixiPreviews.drawWardrobe(canvas, headId, bodyId, hatId, dir)) return;
        if (!window.AargonPixiPreviews.wardrobeFailed(canvas)) return; // wait for Pixi init
    }

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;

    const safeSprites = window.loadedItemSprites || {};
    const bImg = safeSprites[bodyId] || window.bodyImg;
    const hImg = safeSprites[headId] || window.headImg;
    const hatImg = safeSprites[hatId];

    const frameW = 48; const frameH = 64;
    const zoom = Math.max(1, Math.min(canvas.width / frameW, canvas.height / frameH));
    const drawX = (canvas.width - (frameW * zoom)) / 2;
    const drawY = (canvas.height - (frameH * zoom)) / 2;
    const direction = Math.max(0, Math.min(3, dir | 0));

    if (bImg && bImg.complete && bImg.naturalWidth > 0) {
        ctx.drawImage(bImg, 0, direction * frameH, frameW, frameH, drawX, drawY, frameW * zoom, frameH * zoom);
    }
    if (hImg && hImg.complete && hImg.naturalWidth > 0) {
        const headFrameH = hImg.height / 4;
        ctx.drawImage(hImg, 0, direction * headFrameH, frameW, headFrameH, drawX, drawY, frameW * zoom, headFrameH * zoom);
    }

    if (hatImg && hatImg.complete && hatImg.naturalWidth > 0) {
        const hHeight = hatImg.height / 4;
        ctx.drawImage(hatImg, 0, direction * hHeight, frameW, hHeight, drawX, drawY, frameW * zoom, hHeight * zoom);
    }
}

function updateWardrobePreview() {
    const cat = activeWardrobeCat;
    const items = wardrobeItemsFor(cat);
    const idx = wardrobeCurrentIndex(cat);
    const count = items.length || 1;
    const prevIdx = (idx - 1 + count) % count;
    const nextIdx = (idx + 1) % count;

    const equippedFor = (itemIdx) => ({
        head: cat === 'head' ? (ownedHeads[itemIdx] || ownedHeads[currentHeadIdx]) : ownedHeads[currentHeadIdx],
        body: cat === 'body' ? (ownedBodies[itemIdx] || ownedBodies[currentBodyIdx]) : ownedBodies[currentBodyIdx],
        hat: cat === 'hat' ? (ownedHats[itemIdx] || ownedHats[currentHatIdx]) : ownedHats[currentHatIdx]
    });

    const current = equippedFor(idx);
    drawWardrobePreviewCanvas(document.getElementById('wardrobe-preview-canvas'), current.head, current.body, current.hat, 0);

    const prevSlot = document.getElementById('wardrobe-preview-prev');
    const nextSlot = document.getElementById('wardrobe-preview-next');
    if (prevSlot && nextSlot) {
        // Always show the three stacked avatars: previous / current / next.
        // With a single item, both sides repeat the current look facing left/right.
        const prev = equippedFor(prevIdx);
        const next = equippedFor(nextIdx);
        prevSlot.style.display = 'flex';
        nextSlot.style.display = 'flex';
        drawWardrobePreviewCanvas(document.getElementById('wardrobe-preview-prev-canvas'), prev.head, prev.body, prev.hat, 1);
        drawWardrobePreviewCanvas(document.getElementById('wardrobe-preview-next-canvas'), next.head, next.body, next.hat, 2);
    }
}

// CERRAR INBOX
closeInboxModal.addEventListener('click', () => {
    inboxModal.style.display = 'none';
});

// BOTÓN "ATRÁS" EN EL CHAT
backToInboxBtn.addEventListener('click', () => {
    pmModal.style.display = 'none';

    currentChatTargetId = "";
    currentChatTargetName = "";

    // 🛑 EL FIX: ¿A dónde regresamos?
    if (lastPmSource === 'profile') {
        // Si vinimos del perfil, reabrimos el perfil
        profileModal.style.display = 'flex';
        lastPmSource = 'inbox'; // Reseteamos por seguridad
    } else {
        // Si vinimos del Inbox normal, reabrimos el Inbox
        inboxModal.style.display = 'flex';
        ws.send(MessagePack.encode({ type: 'get_inbox' }));
    }
});

// ABRIR UN CHAT ESPECÍFICO
function openPMModal(targetAccountId, fallbackName) {
    inboxModal.style.display = 'none';
    currentChatTargetId = targetAccountId;
    currentChatTargetName = fallbackName || "Cargando...";
    pmTargetName.innerText = currentChatTargetName;

    const pmHeaderAvatar = document.getElementById('pm-header-avatar');
    // Ponemos un cuadrito gris cargando mientras esperamos al servidor
    pmHeaderAvatar.innerHTML = '<div style="width:44px; height:44px; background:transparent;"></div>';

    pmModal.style.display = 'flex';
    pmHistoryContainer.innerHTML = `<div class="island-empty">${(typeof t === 'function') ? t('island.loadingMessages') : 'Cargando mensajes...'}</div>`;

    // Pedimos el historial usando el ID
    ws.send(MessagePack.encode({ type: 'get_pm_history', targetAccountId: targetAccountId }));
    setTimeout(() => pmInput.focus(), 100);
}

// ENVIAR MENSAJE
function sendPM() {
    const text = pmInput.value.trim();
    if (text && currentChatTargetId) {
        ws.send(MessagePack.encode({ type: 'send_pm', targetAccountId: currentChatTargetId, targetUsername: currentChatTargetName, text: text }));
        pmInput.value = "";
    }
}
pmSendBtn.addEventListener('click', sendPM);
pmInput.addEventListener('keypress', (e) => { if (e.key === 'Enter') sendPM(); });

// =========================================================
// 🏭 FÁBRICA UNIVERSAL DE TARJETAS DE JUGADORES (DRY)
// =========================================================
function createPlayerCard(playerData, onClickCallback, inboxData = null) {
    const isAdmin = (playerData.role === 'admin');
    // Admin = gold-tinted card only (no badge)
    const rowBg = isAdmin ? "rgba(241, 196, 15, 0.18)" : "rgba(255,255,255,0.05)";
    const nameColor = isAdmin ? "#f1c40f" : "#ffffff";
    const adminBadge = "";

    const row = document.createElement('div');
    row.style.padding = "5px";
    row.style.background = rowBg;
    row.style.borderRadius = "5px";
    row.style.cursor = "pointer";
    row.style.display = "flex";
    row.style.alignItems = "center";
    row.style.transition = "0.2s";
    if (isAdmin) row.style.boxShadow = "0 0 12px rgba(241, 196, 15, 0.18)";

    row.onmouseenter = () => row.style.transform = "scale(1.02)";
    row.onmouseleave = () => row.style.transform = "scale(1)";

    const AVATAR_SIZE = 36;
    const avatarDiv = document.createElement('div');
    avatarDiv.style.width = AVATAR_SIZE + "px"; avatarDiv.style.height = AVATAR_SIZE + "px";
    avatarDiv.style.flexShrink = "0";
    avatarDiv.style.position = "relative";

    // 🛑 EL FIX DE LA CABEZA: Buscar de forma segura en cualquier formato
    const headToDraw = (playerData.equipped && playerData.equipped.head)
        ? playerData.equipped.head
        : (playerData.targetHeadId || playerData.headId || 'head_default');

    const safeSprites = window.loadedItemSprites || {};
    const headImgForAvatar = safeSprites[headToDraw] || window.headImg;

    const usePixiAvatar = !!window.AargonPixiIcons;
    const aEl = document.createElement(usePixiAvatar ? 'img' : 'canvas');
    aEl.width = AVATAR_SIZE;
    aEl.height = AVATAR_SIZE;
    if (usePixiAvatar) {
        aEl.style.width = AVATAR_SIZE + 'px';
        aEl.style.height = AVATAR_SIZE + 'px';
        aEl.style.imageRendering = 'pixelated';
    }
    const aCtx = usePixiAvatar ? null : aEl.getContext('2d');
    if (aCtx) aCtx.imageSmoothingEnabled = false;

    if (headImgForAvatar && headImgForAvatar.complete) {
        const hH = headImgForAvatar.height / 4;
        setTimeout(() => {
            // crop to the head's real pixels so the card has no empty bands
            const box = (typeof headTightBox === 'function') ? headTightBox(headImgForAvatar, 0, 48, hH) : null;
            let spec;
            if (box && box.tight) {
                // continuous scale: every head fills the same long side,
                // no more size jumps from integer rounding
                const scale = AVATAR_SIZE / Math.max(box.w, box.h);
                const dw = box.w * scale;
                const dh = box.h * scale;
                spec = {
                    img: headImgForAvatar,
                    sx: box.x, sy: box.y, sw: box.w, sh: box.h,
                    targetW: AVATAR_SIZE, targetH: AVATAR_SIZE,
                    x: (AVATAR_SIZE - dw) / 2, y: (AVATAR_SIZE - dh) / 2,
                    w: dw, h: dh
                };
            } else {
                const zoom = AVATAR_SIZE / 30;
                spec = {
                    img: headImgForAvatar,
                    sx: 0, sy: 0, sw: 48, sh: hH,
                    targetW: AVATAR_SIZE, targetH: AVATAR_SIZE,
                    x: (AVATAR_SIZE - 48 * zoom) / 2,
                    y: (AVATAR_SIZE - hH * zoom) / 2 + (4 * zoom),
                    w: 48 * zoom, h: hH * zoom
                };
            }

            if (usePixiAvatar) {
                window.AargonPixiIcons.setImg(aEl, spec, true);
            } else {
                aCtx.clearRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
                if (box && box.tight) {
                    aCtx.drawImage(headImgForAvatar, spec.sx, spec.sy, spec.sw, spec.sh,
                        spec.x, spec.y, spec.w, spec.h);
                } else {
                    aCtx.drawImage(headImgForAvatar, 0, 0, 48, hH,
                        spec.x, spec.y, spec.w, spec.h);
                }
            }
        }, 10);
    }
    avatarDiv.appendChild(aEl);

    // online/offline dot, bottom-right of the head crop
    if (!inboxData) {
        const dot = document.createElement('img');
        dot.src = playerData.isOnline ? 'items/icons/green_circle.png' : 'items/icons/grey_circle.png';
        dot.alt = '';
        dot.style.position = 'absolute';
        dot.style.left = '80%';
        dot.style.bottom = '-1px';
        dot.style.transform = 'translateX(-50%)';
        dot.style.width = '12px';
        dot.style.height = '12px';
        dot.style.imageRendering = 'pixelated';
        avatarDiv.appendChild(dot);
    }

    const textDiv = document.createElement('div');
    textDiv.style.flex = "1";
    textDiv.style.minWidth = "0";
    textDiv.style.display = "flex";
    textDiv.style.flexDirection = "column";

    if (inboxData) {
        textDiv.style.overflow = "hidden";
        textDiv.innerHTML = `
                    <div style="display: flex; justify-content: space-between;">
                        <span class="player-card-name" style="color: ${nameColor}; font-weight: bold; font-family: sans-serif; font-size: 13px;">${escapeHTML(playerData.username)}</span>
                        ${adminBadge}
                        <span style="color: #777; font-family: sans-serif; font-size: 11px; flex-shrink: 0; margin-left: 6px;">${formatPMTime(inboxData.time)}</span>
                    </div>
                    <span style="color: #aaa; font-family: sans-serif; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHTML(inboxData.lastMessage)}</span>
                `;
    } else {
        textDiv.innerHTML = `
                    <div style="display: flex; align-items: center; min-width: 0;">
                        <span class="player-card-name" style="color: ${nameColor}; font-weight: bold; font-family: sans-serif; font-size: 13px;">${escapeHTML(playerData.username)}</span>
                        ${adminBadge}
                    </div>
                `;
    }

    row.appendChild(avatarDiv);
    row.appendChild(textDiv);
    row.addEventListener('click', onClickCallback);

    return row;
}

// 1. INBOX MINIMALISTA (OPTIMIZADO CON FRAGMENT)
function renderInbox(inboxData) {
    inboxListContainer.innerHTML = "";
    if (inboxData.length === 0) {
        inboxListContainer.innerHTML = `<div class="island-empty">${(typeof t === 'function') ? t('island.noMessages') : 'No tienes mensajes activos.'}</div>`;
        return;
    }

    // 📦 LA CAJA INVISIBLE
    const fragment = document.createDocumentFragment();

    inboxData.forEach(chat => {
        const pData = { username: chat.targetUser, targetHeadId: chat.targetHeadId, role: 'player' };
        const card = createPlayerCard(pData, () => openPMModal(chat.targetAccountId, chat.targetUser), chat);
        fragment.appendChild(card); // Meter a la caja invisible
    });

    // 💥 Pegar la caja de golpe a la pantalla
    inboxListContainer.appendChild(fragment);
}

// --- HELPERS PARA AVATARES (AHORA USA CABEZAS DINÁMICAS) ---
function createAvatarCanvas(size = 36, targetAccountId = null) {
    // 1. Buscar qué cabeza tiene equipada el jugador
    let headId = 'head_default';
    if (targetAccountId === player.accountId) {
        headId = player.equipped?.head || 'head_default';
    } else if (targetAccountId) {
        for (let id in otherPlayers) {
            if (otherPlayers[id].accountId === targetAccountId) {
                headId = otherPlayers[id].equipped?.head || 'head_default';
                break;
            }
        }
    }

    // 2. Cargar la imagen del catálogo
    const safeSprites = window.loadedItemSprites || {};
    const dHead = safeSprites[headId] || headImg;
    const frameW = FRAME_WIDTH;
    const headFrameH = dHead && dHead.height ? dHead.height / 4 : 0;
    const zoom = size / 30;
    const drawW = frameW * zoom;
    const drawH = headFrameH * zoom;
    const spec = {
        img: dHead,
        sx: 0, sy: 0, sw: frameW, sh: headFrameH,
        targetW: size, targetH: size,
        x: (size - drawW) / 2,
        y: (size - drawH) / 2 + (4 * zoom),
        w: drawW, h: drawH
    };

    if (window.AargonPixiIcons) {
        const img = document.createElement('img');
        img.width = size;
        img.height = size;
        img.style.width = size + 'px';
        img.style.height = size + 'px';
        img.style.imageRendering = 'pixelated';

        if (dHead && dHead.complete && dHead.naturalWidth > 0) {
            window.AargonPixiIcons.setImg(img, spec, true);
        } else if (dHead) {
            dHead.addEventListener('load', () => window.AargonPixiIcons.setImg(img, spec, true), { once: true });
        }
        return img;
    }

    const tCanvas = document.createElement('canvas');
    tCanvas.width = size;
    tCanvas.height = size;
    const tCtx = tCanvas.getContext('2d');
    tCtx.imageSmoothingEnabled = false;

    if (dHead && dHead.complete && dHead.naturalWidth > 0) {
        tCtx.drawImage(
            dHead,
            0, 0, frameW, headFrameH, // Fila 0 (Mirando al frente)
            spec.x, spec.y,
            drawW, drawH
        );
    }
    return tCanvas;
}

function formatPMTime(dateString) {
    if (!dateString) return "";
    const d = new Date(dateString);
    // Convierte la fecha del servidor en hora local (ej: "02:15 PM")
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// DIBUJAR LAS BURBUJAS (Con Avatar a un lado y Hora abajo)
function renderPMHistory(history) {
    pmHistoryContainer.innerHTML = "";
    if (history.length === 0) {
        pmHistoryContainer.innerHTML = `<div class="island-empty">${(typeof t === 'function') ? t('island.noPMs') : 'No hay mensajes. ¡Di hola!'}</div>`;
        return;
    }

    history.forEach(msg => {
        const isMe = (msg.senderId === player.accountId);

        // Contenedor invisible para acomodar la burbuja a la izquierda o derecha
        const row = document.createElement('div');
        row.style.width = "100%";
        row.style.display = "flex";
        row.style.justifyContent = isMe ? "flex-end" : "flex-start";
        row.style.alignItems = "flex-end"; // Alinea la burbuja y el avatar por la base
        row.style.gap = "8px";
        row.style.marginBottom = "8px";

        // --- 1. MINI AVATAR ---
        // 👇 EL FIX: Si soy yo, usa mi cabeza. Si es el otro, usa la cabeza que mandó el server.
        const headToUse = isMe ? (player.equipped?.head || 'head_default') : currentChatTargetHead;
        const avatar = createAvatarCanvas(34, msg.senderId, headToUse);
        avatar.style.borderRadius = "0";
        avatar.style.background = "transparent";
        avatar.style.flexShrink = "0";
        avatar.style.border = "0";

        // --- 2. CONTENEDOR DE BURBUJA + HORA ---
        const bubbleGroup = document.createElement('div');
        bubbleGroup.style.display = "flex";
        bubbleGroup.style.flexDirection = "column";
        bubbleGroup.style.maxWidth = "75%"; // Limita el ancho del texto
        bubbleGroup.style.minWidth = "0";
        bubbleGroup.style.alignItems = isMe ? "flex-end" : "flex-start";

        const bubble = document.createElement('div');
        bubble.style.padding = "10px 14px";
        bubble.style.fontFamily = "sans-serif";
        bubble.style.fontSize = "14px";
        bubble.style.lineHeight = "1.4";
        bubble.style.wordBreak = "break-word";
        bubble.style.overflowWrap = "anywhere";
        bubble.style.maxWidth = "100%";

        if (isMe) {
            bubble.style.background = "rgba(255,255,255,0.14)";
            bubble.style.color = "#fff";
            bubble.style.borderRadius = "3px";
        } else {
            bubble.style.background = "rgba(255,255,255,0.06)";
            bubble.style.color = "#fff";
            bubble.style.borderRadius = "3px";
        }
        bubble.innerText = msg.text;

        // Hora bajo la burbuja
        const timeSpan = document.createElement('span');
        timeSpan.style.fontSize = "10px";
        timeSpan.style.color = "#777";
        timeSpan.style.marginTop = "4px";
        timeSpan.style.fontFamily = "sans-serif";
        timeSpan.innerText = formatPMTime(msg.timestamp || Date.now());

        bubbleGroup.appendChild(bubble);
        bubbleGroup.appendChild(timeSpan);

        // Ensamblar la fila: [Burbuja] + [Avatar] si eres tú, o [Avatar] + [Burbuja] si es el otro
        if (isMe) {
            row.appendChild(bubbleGroup);
            row.appendChild(avatar);
        } else {
            row.appendChild(avatar);
            row.appendChild(bubbleGroup);
        }

        pmHistoryContainer.appendChild(row);
    });

    pmHistoryContainer.scrollTop = pmHistoryContainer.scrollHeight;
}

// 🟢 FUNCIÓN MAESTRA DEL BOTÓN DE RADIO
function updateSquadChatButton() {
    const btn = document.getElementById('island-squad-chat-btn');
    if (btn) {
        // Si player.squad tiene un ID (no es nulo ni vacío), muestra el botón. Si no, lo oculta.
        btn.style.display = (player.squad && player.squad !== "null") ? 'flex' : 'none';
    }
}

// ==========================================
// 🟢 LÓGICA DEL SQUAD CHAT (RADIO, MENCIONES Y AVATARES)
// ==========================================
const islandSquadChatBtn = document.getElementById('island-squad-chat-btn');
const squadNotifBadge = document.getElementById('squad-notif-badge');

const squadChatModal = document.getElementById('squad-chat-modal');
const closeSquadChatBtn = document.getElementById('close-squad-chat-btn');
const sqChatHistoryContainer = document.getElementById('squad-chat-history-container');
const sqChatInput = document.getElementById('sq-chat-input');
const sqChatSendBtn = document.getElementById('sq-chat-send-btn');
const sqChatHeaderLogo = document.getElementById('sq-chat-header-logo');
const sqChatHeaderName = document.getElementById('sq-chat-header-name');
const sqChatOnlineCount = document.getElementById('sq-chat-online-count');
// --- NUEVO: VARIABLES DEL PANEL DE VOZ ---
const toggleVoicePanelBtn = document.getElementById('toggle-voice-panel-btn');
const squadVoicePanel = document.getElementById('squad-voice-panel');

const closeVoicePanelBtn = document.getElementById('close-voice-panel-btn');
if (closeVoicePanelBtn && squadVoicePanel) {
    closeVoicePanelBtn.addEventListener('click', () => {
        squadVoicePanel.style.opacity = '0';
        squadVoicePanel.style.transform = 'translateX(-40px)';
        if (squadChatModal) squadChatModal.classList.remove('voice-open');

        if (toggleVoicePanelBtn) {
            toggleVoicePanelBtn.style.transform = 'scale(1)';
            const micImg = toggleVoicePanelBtn.querySelector('img');
            if (micImg) micImg.style.filter = 'drop-shadow(0 0 5px rgba(52, 152, 219, 0.8))';
        }
        
        setTimeout(() => {
            if (squadVoicePanel.style.opacity === '0') {
                squadVoicePanel.style.visibility = 'hidden';
            }
        }, 400);
    });
}


if (toggleVoicePanelBtn && squadVoicePanel) {
    toggleVoicePanelBtn.addEventListener('click', () => {
        // En lugar de display none/flex, usamos opacity y transform para animarlo
        if (squadVoicePanel.style.visibility === 'hidden' || squadVoicePanel.style.opacity === '0') {
            
            squadVoicePanel.style.visibility = 'visible';
            squadVoicePanel.style.opacity = '1';
            squadVoicePanel.style.transform = 'translateX(0)';
            if (squadChatModal) squadChatModal.classList.add('voice-open');
              
              // Request latest lobby state
              if (typeof window.ws !== 'undefined' && window.ws.readyState === WebSocket.OPEN && typeof window.MessagePack !== 'undefined') {
                  console.log("CLIENT SENDING request_voice_lobby_state");
                  window.ws.send(window.MessagePack.encode({ type: 'request_voice_lobby_state' }));
              } else {
                  console.log("CLIENT FAILED TO SEND request_voice_lobby_state. ws:", typeof window.ws, "MessagePack:", typeof window.MessagePack);
              }
            
            toggleVoicePanelBtn.style.transform = 'scale(1.2)';
            toggleVoicePanelBtn.querySelector('img').style.filter = 'drop-shadow(0 0 10px #3498db)';
        } else {
            squadVoicePanel.style.opacity = '0';
            squadVoicePanel.style.transform = 'translateX(-40px)';
            if (squadChatModal) squadChatModal.classList.remove('voice-open');
            
            toggleVoicePanelBtn.style.transform = 'scale(1)';
            toggleVoicePanelBtn.querySelector('img').style.filter = 'drop-shadow(0 0 5px rgba(52, 152, 219, 0.8))';
            
            // Esperar a que termine la animacion para ocultarlo totalmente y no estorbe los clicks
            setTimeout(() => {
                if (squadVoicePanel.style.opacity === '0') {
                    squadVoicePanel.style.visibility = 'hidden';
                }
            }, 400); // 400ms dura la animacion
        }
    });
}
let unreadSquadMessages = 0;
let squadMentionType = 'none'; // 🛑 NUEVO: Guarda si es personal, everyone, important o none

// Función para contar jugadores del clan en vivo
function updateSquadOnlineCount() {
    if (!player.squad) return;
    let count = 1; // Tú siempre estás conectado
    for (let id in otherPlayers) {
        if (otherPlayers[id].squad === player.squad) count++;
    }
    if (sqChatOnlineCount) sqChatOnlineCount.innerText = `${count} ${(typeof t === 'function') ? t('island.online') : 'Online'}`;
}

if (typeof window.setLang === 'function' && !window.setLang.__islandChatI18nHooked) {
    const previousChatSetLang = window.setLang;
    window.setLang = function () {
        const result = previousChatSetLang.apply(this, arguments);
        try {
            if (player && player.squad && typeof updateSquadOnlineCount === 'function') updateSquadOnlineCount();
            if (optionsModal && optionsModal.style.display === 'flex' && typeof renderWardrobe === 'function') renderWardrobe();
        } catch (e) { }
        return result;
    };
    window.setLang.__islandChatI18nHooked = true;
}

// Construir Burbujas (Con Avatar, Menciones y Anuncios de Sistema estilo WhatsApp)
function buildSquadChatBubble(msg) {
    // --- ANUNCIO DE SISTEMA ESTILO WHATSAPP (PILL COMPACTO CENTRADO) ---
    if (msg.isSystem || msg.type === 'system' || msg.isAnnouncement || msg.senderId === 'system') {
        const centerRow = document.createElement('div');
        centerRow.style.width = "100%";
        centerRow.style.display = "flex";
        centerRow.style.justifyContent = "center";
        centerRow.style.margin = "4px 0";

        const pill = document.createElement('div');
        pill.style.background = "rgba(255, 255, 255, 0.06)";
        pill.style.backdropFilter = "none";
        pill.style.webkitBackdropFilter = "none";
        pill.style.border = "none";
        pill.style.borderRadius = "3px";
        pill.style.padding = "3px 8px";
        pill.style.fontSize = "9.5px";
        pill.style.fontFamily = "sans-serif";
        pill.style.color = "#bbb";
        pill.style.textAlign = "center";
        pill.style.maxWidth = "82%";
        pill.style.lineHeight = "1.25";
        pill.style.boxShadow = "none";
        pill.style.wordBreak = "break-word";
        pill.style.overflowWrap = "anywhere";

        let safeText = escapeHTML(msg.text || "");

        // 1. Resaltar nombres de jugadores:
        // El primer @username es quien ejecuta/otorga (en Cyan brillante #54a0ff)
        // El segundo @username es quien recibe (en Oro brillante #f1c40f)
        let mentionIdx = 0;
        safeText = safeText.replace(/@([a-zA-Z0-9_-]+)/g, (match, uname) => {
            mentionIdx++;
            if (mentionIdx === 1) {
                return `<span style="color:#54a0ff; font-weight:bold;">@${uname}</span>`;
            } else {
                return `<span style="color:#f1c40f; font-weight:bold;">@${uname}</span>`;
            }
        });

        // 2. Resaltar atributos y poderes [poder] en color verde esmeralda / tag destacado
        safeText = safeText.replace(/\[(.*?)\]/g, `<span style="color:#2ecc71; font-weight:bold; background:rgba(46,204,113,0.12); padding:1px 4px; border-radius:4px; border:1px solid rgba(46,204,113,0.25);">$1</span>`);

        pill.innerHTML = safeText;
        centerRow.appendChild(pill);
        return centerRow;
    }

    const isMe = (msg.senderId === player.accountId);
    const senderColor = isMe ? "#f1c40f" : getColorForString(msg.senderName);

    const row = document.createElement('div');
    row.style.width = "100%";
    row.style.display = "flex";
    row.style.justifyContent = isMe ? "flex-end" : "flex-start";
    row.style.alignItems = "flex-end"; // Alinear por abajo como WhatsApp
    row.style.gap = "8px";
    row.style.marginBottom = "8px";

    // 1. DIBUJAR EL AVATAR DE QUIEN ENVÍA
    const usePixiPM = !!window.AargonPixiIcons;
    const avatarCanvas = document.createElement(usePixiPM ? 'img' : 'canvas');
    avatarCanvas.width = 34;
    avatarCanvas.height = 34;
    avatarCanvas.style.width = "34px";
    avatarCanvas.style.height = "34px";
    avatarCanvas.style.borderRadius = "0";
    avatarCanvas.style.background = "transparent";
    avatarCanvas.style.border = "0";
    avatarCanvas.style.flexShrink = "0";
    if (usePixiPM) avatarCanvas.style.imageRendering = "pixelated";

    const aCtx = usePixiPM ? null : avatarCanvas.getContext('2d');
    if (aCtx) aCtx.imageSmoothingEnabled = false;
    const headImg = window.loadedItemSprites[msg.senderHead] || window.headImg;

    if (headImg && headImg.complete) {
        const hH = headImg.height / 4;
        const zoom = 34 / 30; // Escalar al tamaño de la burbuja
        const spec = {
            img: headImg,
            sx: 0, sy: 0, sw: 48, sh: hH,
            targetW: 34, targetH: 34,
            x: (34 - 48 * zoom) / 2,
            y: (34 - hH * zoom) / 2 + 4 * zoom,
            w: 48 * zoom, h: hH * zoom
        };
        setTimeout(() => {
            if (usePixiPM) {
                window.AargonPixiIcons.setImg(avatarCanvas, spec, true);
            } else {
                aCtx.imageSmoothingEnabled = false;
                aCtx.drawImage(headImg, 0, 0, 48, hH, spec.x, spec.y, spec.w, spec.h);
            }
        }, 10);
    } else if (headImg && usePixiPM) {
        headImg.addEventListener('load', () => {
            const hH = headImg.height / 4;
            const zoom = 34 / 30;
            window.AargonPixiIcons.setImg(avatarCanvas, {
                img: headImg,
                sx: 0, sy: 0, sw: 48, sh: hH,
                targetW: 34, targetH: 34,
                x: (34 - 48 * zoom) / 2,
                y: (34 - hH * zoom) / 2 + 4 * zoom,
                w: 48 * zoom, h: hH * zoom
            }, true);
        }, { once: true });
    }

    // 2. PARSEAR MENCIONES (@Usuario, @everyone, @important)
    let safeText = escapeHTML(msg.text);

    // A) Resaltar Tags Globales (@everyone, @important) en color ROJO/NARANJA
    safeText = safeText.replace(/@(everyone|important)\b/gi, `<span style="background: rgba(231, 76, 60, 0.4); color: #ff7675; padding: 2px 5px; border-radius: 6px; font-weight: bold; border: 1px solid #e74c3c; box-shadow: 0 0 5px rgba(231,76,60,0.5);">$&</span>`);

    // B) Resaltar mi nombre (@Lero) en color AMARILLO BRILLANTE
    const mentionRegex = new RegExp(`@${player.username}\\b`, 'gi');
    safeText = safeText.replace(mentionRegex, `<span style="background: rgba(241, 196, 15, 0.4); color: #f1c40f; padding: 2px 5px; border-radius: 6px; font-weight: bold; border: 1px solid #f1c40f; box-shadow: 0 0 5px rgba(241,196,15,0.5);">$&</span>`);

    // Si encuentra tu nombre, lo resalta en amarillo brillante dentro del texto
    safeText = safeText.replace(mentionRegex, `<span style="background: rgba(241, 196, 15, 0.4); color: #f1c40f; padding: 2px 5px; border-radius: 6px; font-weight: bold; border: 1px solid #f1c40f;">$&</span>`);

    // 3. ENSAMBLAR LA BURBUJA
    const bubbleGroup = document.createElement('div');
    bubbleGroup.style.display = "flex";
    bubbleGroup.style.flexDirection = "column";
    bubbleGroup.style.maxWidth = "75%";
    bubbleGroup.style.minWidth = "0";
    bubbleGroup.style.alignItems = isMe ? "flex-end" : "flex-start";

    const div = document.createElement('div');
    div.style.background = isMe ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.06)";
    div.style.borderLeft = "0";
    div.style.padding = "8px 10px";
    div.style.borderRadius = "3px";
    div.style.fontFamily = "sans-serif";
    div.style.wordBreak = "break-word";
    div.style.overflowWrap = "anywhere";
    div.style.maxWidth = "100%";

    div.innerHTML = `
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; gap: 10px;">
                    <span style="font-weight: 700; font-size: 11px; color: #bbb;">${escapeHTML(msg.senderName)}</span>
                </div>
                <div style="color: white; font-size: 13px; line-height: 1.3; word-wrap: break-word;">${safeText}</div>
            `;

    const timeSpan = document.createElement('span');
    timeSpan.style.fontSize = "9px";
    timeSpan.style.color = "#777";
    timeSpan.style.marginTop = "4px";
    timeSpan.style.fontFamily = "sans-serif";
    timeSpan.innerText = formatPMTime(msg.timestamp);

    bubbleGroup.appendChild(div);
    bubbleGroup.appendChild(timeSpan);

    // Si soy yo, avatar a la derecha. Si es otro, avatar a la izquierda.
    if (isMe) {
        row.appendChild(bubbleGroup);
        row.appendChild(avatarCanvas);
    } else {
        row.appendChild(avatarCanvas);
        row.appendChild(bubbleGroup);
    }
    return row;
}

// Abrir Chat
const openSquadChat = (e) => {
    if (e) e.stopPropagation();
    if (!player.squad) return;

    wakeUpIsland(5000);

    // Always reopen on the Squad Radio view; the voice lobby is opened with the mic button.
    if (squadChatModal) squadChatModal.classList.remove('voice-open');
    if (squadVoicePanel) {
        squadVoicePanel.style.visibility = 'hidden';
        squadVoicePanel.style.opacity = '0';
        squadVoicePanel.style.transform = 'translateX(-40px)';
    }

    unreadSquadMessages = 0;
    squadMentionType = 'none';
    squadNotifBadge.style.display = 'none';

    updateSquadOnlineCount(); // Calcular conectados

    sqChatHeaderName.innerText = player.squadName || ((typeof t === 'function') ? t('squad.myClan') : "Mi Clan");
    if (player.squadLogo) {
        sqChatHeaderLogo.innerHTML = `<img src="${player.squadLogo}" style="width: 100%; height: 100%; object-fit: cover;">`;
    }

    squadChatModal.style.display = 'flex';
    sqChatHistoryContainer.innerHTML = '<div style="text-align:center; color:#777; font-size: 12px; margin-top:20px;">Conectando a la frecuencia...</div>';

    if (typeof ws !== 'undefined' && ws && ws.readyState === WebSocket.OPEN) {
        ws.send(MessagePack.encode({ type: 'get_squad_chat' }));
    }

    setTimeout(() => sqChatInput.focus(), 100);
};

if (islandSquadChatBtn) {
    islandSquadChatBtn.addEventListener('mousedown', openSquadChat);
    islandSquadChatBtn.addEventListener('touchstart', openSquadChat, { passive: false });
}

if (closeSquadChatBtn) {
    closeSquadChatBtn.addEventListener('click', () => {
        squadChatModal.style.display = 'none';
        if (squadVoicePanel) {
            squadVoicePanel.style.visibility = 'hidden';
            squadVoicePanel.style.opacity = '0';
            squadVoicePanel.style.transform = 'translateX(-40px)';
        }
        squadChatModal.classList.remove('voice-open');
    });
}

// Enviar Mensaje
function executeSquadChatSend() {
    const txt = sqChatInput.value.trim();
    if (txt && ws.readyState === WebSocket.OPEN) {
        ws.send(MessagePack.encode({ type: 'send_squad_chat', text: txt }));
        sqChatInput.value = "";
    }
}
if (sqChatSendBtn) sqChatSendBtn.addEventListener('click', executeSquadChatSend);
if (sqChatInput) sqChatInput.addEventListener('keypress', (e) => { if (e.key === 'Enter') executeSquadChatSend(); });

// ==========================================
// 🧠 MOTOR DE AUTOCOMPLETADO DE MENCIONES
// ==========================================
const sqMentionDropdown = document.getElementById('sq-mention-dropdown');

// Vigilar cuando el usuario escribe en el chat
if (sqChatInput) {
    sqChatInput.addEventListener('input', (e) => {
        const val = sqChatInput.value;
        const cursorStart = sqChatInput.selectionStart;

        // Cortar el texto hasta donde está el cursor y buscar si la última palabra empieza con @
        const textBeforeCursor = val.substring(0, cursorStart);
        const match = textBeforeCursor.match(/@(\w*)$/); // Busca @ seguido de cualquier letra

        if (match) {
            const searchStr = match[1].toLowerCase();
            showMentionDropdown(searchStr, match.index, cursorStart);
        } else {
            sqMentionDropdown.style.display = 'none';
        }
    });

    // Si el jugador da clic fuera, ocultar el menú con un micro-retraso para permitir el clic
    sqChatInput.addEventListener('blur', () => {
        setTimeout(() => { sqMentionDropdown.style.display = 'none'; }, 200);
    });
}

// Construir y Mostrar la Lista Dinámica
function showMentionDropdown(searchStr, startIndex, endIndex) {
    sqMentionDropdown.innerHTML = '';

    // 1. Tags Globales del Sistema
    let candidates = [
        { name: 'everyone', color: '#e74c3c', desc: 'Notifica a todos', icon: '📢' },
        { name: 'important', color: '#f39c12', desc: 'Aviso urgente', icon: '⚠️' }
    ];

    // 2. Jugadores del Clan Online (Escaneando tu mapa local)
    if (player.squad) {
        for (let id in otherPlayers) {
            if (otherPlayers[id].squad === player.squad) {
                candidates.push({
                    name: otherPlayers[id].username,
                    color: '#3498db',
                    desc: 'Online',
                    icon: '🟢'
                });
            }
        }
    }

    // 3. Filtrar según lo que escribió el usuario (ej: "@lu" muestra a "Luis")
    const filtered = candidates.filter(c => c.name.toLowerCase().includes(searchStr));

    if (filtered.length === 0) {
        sqMentionDropdown.style.display = 'none';
        return;
    }

    // 4. Dibujar la lista
    filtered.forEach(c => {
        const item = document.createElement('div');
        item.style.padding = "10px 15px";
        item.style.borderBottom = "1px solid rgba(255,255,255,0.05)";
        item.style.display = "flex";
        item.style.justifyContent = "space-between";
        item.style.alignItems = "center";
        item.style.cursor = "pointer";
        item.style.fontFamily = "sans-serif";

        // Efecto Hover
        item.onmouseenter = () => item.style.background = "rgba(255,255,255,0.1)";
        item.onmouseleave = () => item.style.background = "transparent";

        item.innerHTML = `
                    <div style="display:flex; align-items:center; gap:10px;">
                        <span style="font-size:14px;">${c.icon}</span>
                        <span style="color:white; font-weight:bold; font-size:14px;">@${c.name}</span>
                    </div>
                    <span style="color:#777; font-size:10px; font-weight:bold;">${c.desc}</span>
                `;

        // Acción al dar clic (Inyectar el nombre al input)
        item.onmousedown = (e) => {
            e.preventDefault(); // Evita perder el foco
            const val = sqChatInput.value;
            const textBefore = val.substring(0, startIndex);
            const textAfter = val.substring(endIndex);

            // Ensamblar texto (Agregamos un espacio al final para seguir escribiendo)
            sqChatInput.value = textBefore + '@' + c.name + ' ' + textAfter;
            sqMentionDropdown.style.display = 'none';
            sqChatInput.focus();
        };

        sqMentionDropdown.appendChild(item);
    });

    sqMentionDropdown.style.display = 'flex';
}


// --- Friends: friends list <-> global search view ---
function setFriendsView(view) {
    const list = document.getElementById('tab-my-friends');
    const search = document.getElementById('tab-search-players');
    const btn = document.getElementById('friends-search-toggle');
    if (!list || !search) return;

    const isSearch = (view === 'search');
    list.style.display = isSearch ? 'none' : 'flex';
    search.style.display = isSearch ? 'flex' : 'none';

    if (btn) {
        const key = isSearch ? 'friends.tabMy' : 'friends.tabSearch';
        const icon = document.getElementById('friends-search-icon');
        const label = btn.querySelector('span');
        if (icon) icon.src = isSearch ? 'items/icons/friends.png' : 'items/icons/lupa.png';
        if (label) label.setAttribute('data-i18n', key);
        btn.setAttribute('data-i18n-title', key);
        if (typeof window.applyTranslations === 'function') window.applyTranslations();
    }
}
window.setFriendsView = setFriendsView;

const friendsSearchToggle = document.getElementById('friends-search-toggle');
if (friendsSearchToggle) {
    friendsSearchToggle.addEventListener('click', () => {
        const search = document.getElementById('tab-search-players');
        const inSearch = search && getComputedStyle(search).display !== 'none';
        setFriendsView(inSearch ? 'list' : 'search');
        if (!inSearch) {
            const input = document.getElementById('search-players-input');
            if (input) input.focus();
        }
    });
}

// --- Friends: More Actions popover ---
const friendsMoreBtn = document.getElementById('friends-more-btn');
const friendsMoreMenu = document.getElementById('friends-more-menu');
if (friendsMoreBtn && friendsMoreMenu) {
    friendsMoreBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        friendsMoreMenu.style.display = friendsMoreMenu.style.display === 'block' ? 'none' : 'block';
    });
    document.addEventListener('click', (e) => {
        if (friendsMoreMenu.style.display === 'block' &&
            !friendsMoreMenu.contains(e.target) && e.target !== friendsMoreBtn) {
            friendsMoreMenu.style.display = 'none';
        }
    });
    friendsMoreMenu.querySelectorAll('[data-action]').forEach(btn => {
        btn.addEventListener('click', () => {
            const action = btn.dataset.action;
            friendsMoreMenu.style.display = 'none';
            if (action === 'add') {
                setFriendsView('search');
                const input = document.getElementById('search-players-input');
                if (input) input.focus();
            } else if (action === 'refresh') {
                const container = document.getElementById('friends-list-container');
                if (container) {
                    container.innerHTML = '<div style="text-align:center; color:#777; font-size: 14px; margin-top:20px;">' +
                        ((typeof t === 'function') ? t('friends.loading') : 'Cargando amigos...') + '</div>';
                }
                if (typeof ws !== 'undefined' && ws.readyState === WebSocket.OPEN) {
                    ws.send(MessagePack.encode({ type: 'get_friends_list' }));
                }
            }
        });
    });
}

// --- LÓGICA DE LA BÚSQUEDA GLOBAL ---
const searchPlayersInput = document.getElementById('search-players-input');
const searchResultsContainer = document.getElementById('search-results-container');
let searchTimeout = null;

if (searchPlayersInput) {
    searchPlayersInput.addEventListener('input', (e) => {
        const text = e.target.value;
        if (searchTimeout) clearTimeout(searchTimeout);

        if (text.length >= 3) {
            searchResultsContainer.innerHTML = '<div style="text-align:center; color:#aaa; font-size: 13px; margin-top:10px;">' + ((typeof t === 'function') ? t('friends.searching') : 'Buscando...') + '</div>';
            // Esperamos medio segundo después de que deje de escribir para no hacer spam al servidor
            searchTimeout = setTimeout(() => {
                if (typeof ws !== 'undefined' && ws && ws.readyState === WebSocket.OPEN) {
                    ws.send(MessagePack.encode({ type: 'search_players', query: text }));
                }
            }, 500);
        } else {
                searchResultsContainer.innerHTML = '<div style="text-align:center; color:#777; font-size: 13px; margin-top:10px; font-style: italic;">' + ((typeof t === 'function') ? t('friends.searchHint') : 'Ingresa al menos 3 letras.') + '</div>';
        }
    });
}

// 3. BUSCADOR GLOBAL MINIMALISTA
function renderSearchResults(results) {
    searchResultsContainer.innerHTML = "";
    if (results.length === 0) {
        searchResultsContainer.innerHTML = '<div style="text-align:center; color:#e74c3c; font-size: 13px; margin-top:10px;">' + ((typeof t === 'function') ? t('friends.searchNone') : 'No se encontró a nadie con ese nombre.') + '</div>';
        return;
    }

    results.forEach(res => {
        let onlineId = Object.keys(otherPlayers).find(id => otherPlayers[id].accountId === res.accountId);
        if (res.accountId === player.accountId) onlineId = 'self';

        if (onlineId && onlineId !== 'self' && otherPlayers[onlineId].equipped) {
            res.equipped = otherPlayers[onlineId].equipped;
        } else if (onlineId === 'self') {
            res.equipped = player.equipped;
        }

        res.isOnline = !!onlineId;
        const card = createPlayerCard(res, () => {
            lastProfileSource = 'friends'; // 💾 ¡AÑADE ESTA LÍNEA AQUÍ TAMBIÉN!
            document.getElementById('friends-modal').style.display = 'none';
            if (onlineId && onlineId !== 'offline') openProfile(onlineId, res.username, res);
            else {
                offlineFriendAccountId = res.accountId;
                openProfile('offline', res.username, res);
            }
        });
        searchResultsContainer.appendChild(card);
    });
}

// --- LÓGICA DE LA APP DE AMIGOS ---
const appFriends = document.getElementById('app-friends');
const friendsModal = document.getElementById('friends-modal');
const closeFriendsModal = document.getElementById('close-friends-modal');
const friendsListContainer = document.getElementById('friends-list-container');

let offlineFriendAccountId = null; // Memoria temporal para poder enviarle PMs a alguien offline

// Abrir la app desde el Menú
appFriends.addEventListener('click', () => {
    hideTrayForModal();
    if (typeof setFriendsView === 'function') setFriendsView('list');
    friendsListContainer.innerHTML = '<div style="text-align:center; color:#777; font-size: 14px; margin-top:20px;">' + ((typeof t === 'function') ? t('friends.loading') : 'Cargando amigos...') + '</div>';
    friendsModal.style.display = 'flex';

    // Le pedimos al servidor nuestra lista fresca
    ws.send(MessagePack.encode({ type: 'get_friends_list' }));
});

closeFriendsModal.addEventListener('click', () => {
    friendsModal.style.display = 'none';
    restoreTrayAfterModal();
});

// 2. LISTA DE AMIGOS MINIMALISTA (OPTIMIZADO CON FRAGMENT)
function renderFriendsList(friendsData) {
    const container = document.getElementById('friends-list-container');
    if (!container) return;
    container.innerHTML = "";

    if (friendsData.length === 0) {
        container.innerHTML = '<div style="text-align:center; color:#777; font-size: 13px; margin-top:20px; font-style:italic;">' + ((typeof t === 'function') ? t('friends.empty') : 'Tu lista de amigos está vacía.') + '</div>';
        return;
    }

    // 📦 LA CAJA INVISIBLE
    const fragment = document.createDocumentFragment();

    friendsData.forEach(friend => {
        let onlineId = Object.keys(otherPlayers).find(id => otherPlayers[id].accountId === friend.accountId);

        if (onlineId && otherPlayers[onlineId].equipped) {
            friend.equipped = otherPlayers[onlineId].equipped;
        }

        friend.isOnline = !!onlineId;
        const card = createPlayerCard(friend, () => {
            lastProfileSource = 'friends';
            document.getElementById('friends-modal').style.display = 'none';
            if (onlineId) openProfile(onlineId, friend.username, friend);
            else openProfile('offline', friend.username, friend);
        });
        fragment.appendChild(card); // Meter a la caja invisible
    });

    // 💥 Pegar la caja de golpe a la pantalla
    container.appendChild(fragment);
}

// --- LÓGICA DE SQUADS (FRONTEND) ---
const openSquadsBtn = document.getElementById('open-squads-btn');
const squadMainModal = document.getElementById('squad-main-modal');
const closeSquadMain = document.getElementById('close-squad-main');

const btnCreateSquad = document.getElementById('btn-create-squad');
const squadCreateModal = document.getElementById('squad-create-modal');
const closeCreateSquad = document.getElementById('close-create-squad');
const confirmCreateSquad = document.getElementById('confirm-create-squad');
window.setCreateSquadLabel = function (text, opts) {
    const label = document.getElementById('confirm-create-squad-label');
    const saveIcon = document.getElementById('create-squad-save-icon');
    const priceIcon = document.getElementById('create-squad-price-icon');
    if (label) label.textContent = text;
    else if (confirmCreateSquad) confirmCreateSquad.innerText = text;
    const isPrice = !!(opts && opts.price);
    if (priceIcon) priceIcon.style.display = isPrice ? 'inline-block' : 'none';
    if (saveIcon) saveIcon.style.display = isPrice ? 'none' : 'inline-block';
};
const newSquadNameInput = document.getElementById('new-squad-name');
const squadCreateMsg = document.getElementById('squad-create-msg');

// --- LÓGICA DEL LEADERBOARD ---
const btnSquadLeaderboard = document.getElementById('btn-squad-leaderboard');
const leaderboardModal = document.getElementById('leaderboard-modal');
const closeLeaderboardModal = document.getElementById('close-leaderboard-modal');
const lbTabBtns = document.querySelectorAll('.lb-tab-btn');
const leaderboardContent = document.getElementById('leaderboard-content');

let currentLeaderboardData = { squads: [], liveBases: [] };
let activeLbTab = 'live';

// 1. Abrir Modal y pedir datos al servidor
if (btnSquadLeaderboard) {
    btnSquadLeaderboard.addEventListener('click', () => {
        squadMainModal.style.display = 'none';
        leaderboardContent.innerHTML = '<div class="lb-empty">' + ((typeof t === 'function') ? t('squad.lb.loading') : 'Cargando clasificaciones...') + '</div>';
        leaderboardModal.style.display = 'flex';
        ws.send(MessagePack.encode({ type: 'get_squad_leaderboard' }));
    });
}

if (closeLeaderboardModal) {
    closeLeaderboardModal.addEventListener('click', () => {
        leaderboardModal.style.display = 'none';
        squadMainModal.style.display = 'flex'; // Volver al menú de Squads
    });
}

// 2. Lógica de Pestañas
lbTabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        lbTabBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        activeLbTab = btn.getAttribute('data-target');
        renderLeaderboard(); // Redibujar con la nueva categoría
    });
});

// 3. Renderizador Maestro de Clasificaciones
function renderLeaderboard() {
    leaderboardContent.innerHTML = "";

    // --- PESTAÑA: EN VIVO (ESTADO DE LAS BASES) ---
    if (activeLbTab === 'live') {
        if (currentLeaderboardData.liveBases.length === 0) {
            leaderboardContent.innerHTML = '<div class="lb-empty">' + ((typeof t === 'function') ? t('squad.lb.noBases') : 'No hay bases activas en el servidor.') + '</div>';
            return;
        }

        currentLeaderboardData.liveBases.forEach(base => {
            const hpPct = Math.max(0, base.hp / base.maxHp) * 100;

            const logoHtml = base.ownerLogo
                ? `<img src="${escapeHTML(base.ownerLogo)}" alt="" class="lb-logo" onerror="this.remove()">`
                : '';

            leaderboardContent.innerHTML += `
                        <div class="lb-base">
                            <div class="lb-base-name">${escapeHTML(base.name || '')}</div>
                            <div style="display: flex; align-items: center; gap: 12px;">
                                ${logoHtml}
                                <div style="flex: 1; min-width: 0;">
                                    <div class="lb-owner">${escapeHTML(base.owner || '')}</div>
                                    <div class="lb-hp">
                                        <div class="lb-hp-fill" style="width: ${hpPct}%;"></div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    `;
        });
        return;
    }

    // --- PESTAÑAS: DIARIO, SEMANAL, HISTÓRICO ---
    // Decidir qué campo de la base de datos usar para ordenar
    let sortField = 'territoryTimeMinutes';
    if (activeLbTab === 'daily') sortField = 'dailyTimeMinutes';
    if (activeLbTab === 'weekly') sortField = 'weeklyTimeMinutes';

    // Clonar y ordenar el array de mayor a menor
    let sortedSquads = [...currentLeaderboardData.squads].sort((a, b) => b[sortField] - a[sortField]);

    // Filtrar los que tienen 0 minutos para que no aparezca basura
    sortedSquads = sortedSquads.filter(sq => sq[sortField] > 0);

    if (sortedSquads.length === 0) {
        leaderboardContent.innerHTML = '<div class="lb-empty">' + ((typeof t === 'function') ? t('squad.lb.noScores') : 'Nadie ha puntuado en esta categoría aún.') + '</div>';
        return;
    }

    sortedSquads.forEach((sq, index) => {
        let rankColor = "#888";
        if (index === 0) rankColor = "#f1c40f";
        else if (index === 1) rankColor = "#bdc3c7";
        else if (index === 2) rankColor = "#d35400";

        const logoHtml = sq.logo
            ? `<img src="${escapeHTML(sq.logo)}" alt="" class="lb-logo" onerror="this.remove()">`
            : '';

        // Creamos el elemento en lugar de usar += para poder añadirle el onclick
        const row = document.createElement('div');
        row.className = 'lb-row';
        row.innerHTML = `
                    <div class="lb-rank" style="color: ${rankColor};">#${index + 1}</div>
                    ${logoHtml}
                    <div class="lb-name">${escapeHTML(sq.name)}</div>
                    <div class="lb-time">${sq[sortField]} min</div>
                `;

        // (dentro de renderLeaderboard)
        row.onclick = () => {
            lastSquadMenu = 'leaderboard';
            leaderboardModal.style.display = 'none';
            if (typeof window.resetMySquadModalForLoading === 'function') {
                window.resetMySquadModalForLoading((typeof t === 'function') ? t('inv.loading') : "Cargando...");
            } else {
                document.getElementById('my-squad-title').innerText = (typeof t === 'function') ? t('inv.loading') : "Cargando...";
                document.getElementById('squad-members-list').innerHTML = "";
            }
            document.getElementById('my-squad-modal').style.display = 'flex';
            const _cmLb = document.getElementById('clan-members-modal');
            if (_cmLb) _cmLb.style.display = 'none';

            ws.send(MessagePack.encode({ type: 'get_squad_details', squadId: sq._id }));
        };
        leaderboardContent.appendChild(row);
    });
}

// --- LÓGICA DE BÚSQUEDA DE SQUADS ---
const btnOpenSearch = document.getElementById('btn-search-squads');
const searchModal = document.getElementById('squad-search-modal');
const closeSearchBtn = document.getElementById('close-search-squads');
const searchInput = document.getElementById('search-squads-input');
const resultsContainer = document.getElementById('squad-search-results-container');

// Abrir el buscador y cargar la lista inicial (vacía = todos)
btnOpenSearch.onclick = () => {
    document.getElementById('squad-main-modal').style.display = 'none';
    searchModal.style.display = 'flex';
    ws.send(MessagePack.encode({ type: 'search_squads', query: "" }));
};

closeSearchBtn.onclick = () => {
    searchModal.style.display = 'none';
    document.getElementById('squad-main-modal').style.display = 'flex';
};

// Búsqueda en tiempo real al escribir
searchInput.oninput = (e) => {
    ws.send(MessagePack.encode({ type: 'search_squads', query: e.target.value }));
};

// Reset the clan info modal to a clean loading state (no old squad flash)
window.resetMySquadModalForLoading = function (loadingText) {
    const title = document.getElementById('my-squad-title');
    if (title) title.innerText = loadingText || ((typeof t === 'function') ? t('inv.loading') : "Cargando...");

    const num = document.getElementById('my-squad-member-count-num');
    if (num) num.innerText = '0';

    const baseTime = document.getElementById('my-squad-base-time');
    if (baseTime) baseTime.textContent = '';

    const panel = document.getElementById('my-squad-info-panel');
    if (panel) panel.classList.add('no-logo');

    const logo = document.getElementById('my-squad-logo-container');
    if (logo) {
        logo.innerHTML = '';
        logo.style.display = 'none';
    }

    const desc = document.getElementById('my-squad-description');
    if (desc) {
        desc.textContent = '';
        desc.style.display = 'none';
    }

    ['leave-squad-btn', 'toggle-squad-tag-btn', 'open-squad-customize', 'edit-squad-btn'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    });

    const members = document.getElementById('squad-members-list');
    if (members) members.innerHTML = '';

    window.isMySquadLeader = false;

    if (typeof window.applySquadCustomization === 'function') {
        window.applySquadCustomization({ bg: '#121214', pattern: 'noise' });
    }
};

function renderSquadSearchResults(results) {
    resultsContainer.innerHTML = "";

    if (results.length === 0) {
        resultsContainer.innerHTML = '<div class="squad-search-empty">' + ((typeof t === 'function') ? t('squad.search.none') : 'No se encontraron clanes.') + '</div>';
        return;
    }

    results.forEach(sq => {
        const row = document.createElement('div');
        row.className = 'squad-search-row';
        row.style.background = "rgba(0, 0, 0, 0.45)";
        row.style.border = "0px solid transparent";
        row.style.borderRadius = "3px";
        row.style.padding = "12px";
        row.style.cursor = "pointer";
        row.style.display = "flex";
        row.style.alignItems = "center";
        row.style.gap = "12px";

        // Logo only when the leader actually set one (no generated placeholder)
        const logoHtml = sq.logo
            ? `<img src="${escapeHTML(sq.logo)}" alt="" style="width: 42px; height: 42px; border-radius: 3px; object-fit: cover;" onerror="this.remove()">`
            : '';

        row.innerHTML = `
            ${logoHtml}
            <div style="flex: 1; min-width: 0;">
                <div style="color: #fff; font-weight: bold; font-size: 15px; font-family: sans-serif; word-break: break-word;">${escapeHTML(sq.name)}</div>
                <div style="color: #aaa; font-size: 11px; font-family: sans-serif; margin-top: 3px;">${sq.memberCount} ${(typeof t === 'function') ? t('squad.membersWord') : 'miembros'} | ${sq.infamia} min</div>
            </div>
        `;

        // (dentro de renderSquadSearchResults)
        row.onclick = () => {
            lastSquadMenu = 'search';
            document.getElementById('squad-search-modal').style.display = 'none';
            // Clean buffer: never show the previous squad while loading
            if (typeof window.resetMySquadModalForLoading === 'function') {
                window.resetMySquadModalForLoading((typeof t === 'function') ? t('inv.loading') : "Cargando...");
            } else {
                document.getElementById('my-squad-title').innerText = (typeof t === 'function') ? t('inv.loading') : "Cargando...";
                document.getElementById('squad-members-list').innerHTML = "";
            }
            document.getElementById('my-squad-modal').style.display = 'flex';
            const _cmSr = document.getElementById('clan-members-modal');
            if (_cmSr) _cmSr.style.display = 'none';

            ws.send(MessagePack.encode({ type: 'get_squad_details', squadId: sq.id }));
        };

        resultsContainer.appendChild(row);
    });
}

// --- VARIABLES DE SQUADS (LISTA Y DETALLES) ---
let lastSquadMenu = 'main';
const btnMySquads = document.getElementById('btn-my-squads');
const squadListModal = document.getElementById('squad-list-modal');
const squadsListContainer = document.getElementById('squads-list-container');
const backToSquadMain = document.getElementById('back-to-squad-main');

const mySquadModal = document.getElementById('my-squad-modal');
const closeMySquad = document.getElementById('close-my-squad');
const mySquadTitle = document.getElementById('my-squad-title');
const mySquadMemberCount = document.getElementById('my-squad-member-count');
const squadMembersList = document.getElementById('squad-members-list');

// 1. Clic en "Mis Squads" -> Pide la LISTA
btnMySquads.addEventListener('click', () => {
    squadMainModal.style.display = 'none';
    // 🛑 EL FIX: Pantalla de carga instantánea
    squadsListContainer.innerHTML = '<div style="text-align:center; color:#777; margin-top:20px;">Cargando...</div>';
    squadListModal.style.display = 'flex';
    ws.send(MessagePack.encode({ type: 'get_my_squads_list' }));
});

// 2. Botón Atrás de la lista
backToSquadMain.addEventListener('click', () => {
    squadListModal.style.display = 'none';
    squadMainModal.style.display = 'flex';
});

// 3. Cerrar el modal de detalles
function resetSquadHeaderState() {
    const infoPanel = document.getElementById('my-squad-info-panel');
    if (infoPanel) infoPanel.classList.remove('squad-header-compact');
    const container = document.getElementById('squad-members-list');
    if (container) container.scrollTop = 0;
}

// --- Leave squad confirmation popover (tooltip style) ---
const squadLeaveConfirm = document.getElementById('squad-leave-confirm');
const squadLeaveYes = document.getElementById('squad-leave-yes');
const squadLeaveNo = document.getElementById('squad-leave-no');

function hideSquadLeaveConfirm() {
    if (squadLeaveConfirm) {
        squadLeaveConfirm.style.display = 'none';
        squadLeaveConfirm._anchor = null;
    }
}

window.showSquadLeaveConfirm = function (anchorEl, onYes) {
    if (!squadLeaveConfirm || !anchorEl) return;
    if (squadLeaveConfirm.style.display !== 'none' && squadLeaveConfirm._anchor === anchorEl) {
        hideSquadLeaveConfirm();
        return;
    }
    squadLeaveConfirm._anchor = anchorEl;
    squadLeaveConfirm._onYes = onYes;
    squadLeaveConfirm.style.display = 'block';

    const r = anchorEl.getBoundingClientRect();
    const pr = squadLeaveConfirm.getBoundingClientRect();
    let left = Math.max(8, Math.min(r.left, window.innerWidth - pr.width - 8));
    let top = r.top - pr.height - 8;
    squadLeaveConfirm.classList.remove('squad-confirm-pop--below');
    if (top < 8) {
        top = Math.min(r.bottom + 8, window.innerHeight - pr.height - 8);
        squadLeaveConfirm.classList.add('squad-confirm-pop--below');
    }
    squadLeaveConfirm.style.left = left + 'px';
    squadLeaveConfirm.style.top = top + 'px';
};

if (squadLeaveYes) {
    squadLeaveYes.addEventListener('click', () => {
        const cb = squadLeaveConfirm && squadLeaveConfirm._onYes;
        hideSquadLeaveConfirm();
        if (typeof cb === 'function') cb();
    });
}
if (squadLeaveNo) squadLeaveNo.addEventListener('click', hideSquadLeaveConfirm);

document.addEventListener('click', (e) => {
    if (!squadLeaveConfirm || squadLeaveConfirm.style.display === 'none') return;
    if (squadLeaveConfirm.contains(e.target)) return;
    if (e.target.closest && e.target.closest('#leave-squad-btn')) return;
    hideSquadLeaveConfirm();
});

window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && squadLeaveConfirm && squadLeaveConfirm.style.display !== 'none') {
        e.stopImmediatePropagation();
        hideSquadLeaveConfirm();
    }
}, true);

closeMySquad.addEventListener('click', () => {
    hideSquadLeaveConfirm();
    mySquadModal.style.display = 'none';
    const clanMembersModal = document.getElementById('clan-members-modal');
    if (clanMembersModal) clanMembersModal.style.display = 'none';
    resetSquadHeaderState();

    if (lastSquadMenu === 'search') {
        document.getElementById('squad-search-modal').style.display = 'flex';
    } else if (lastSquadMenu === 'list') {
        squadListModal.style.display = 'flex';
    } else if (lastSquadMenu === 'leaderboard') {
        // 🛑 EL FIX: Regresar al Leaderboard
        document.getElementById('leaderboard-modal').style.display = 'flex';
    } else {
        squadMainModal.style.display = 'flex';
    }
});

// Members modal (split from the clan info modal)
const clanMembersModalEl = document.getElementById('clan-members-modal');
const openClanMembersBtn = document.getElementById('open-clan-members');
const closeClanMembersBtn = document.getElementById('close-clan-members');

if (openClanMembersBtn) {
    openClanMembersBtn.addEventListener('click', () => {
        if (mySquadModal) mySquadModal.style.display = 'none';
        if (clanMembersModalEl) clanMembersModalEl.style.display = 'flex';
    });
}
if (closeClanMembersBtn) {
    closeClanMembersBtn.addEventListener('click', () => {
        if (clanMembersModalEl) clanMembersModalEl.style.display = 'none';
        if (mySquadModal) mySquadModal.style.display = 'flex';
    });
}

// --- Squad customization tool (background, pattern, bio text style) ---
const SQUAD_CUSTOM_PATTERNS = {
    noise: {
        image: 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'96\' height=\'96\'%3E%3Cfilter id=\'n\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'.9\' numOctaves=\'2\' stitchTiles=\'stitch\'/%3E%3CfeColorMatrix type=\'saturate\' values=\'0\'/%3E%3C/filter%3E%3Crect width=\'96\' height=\'96\' filter=\'url(%23n)\' opacity=\'.06\'/%3E%3C/svg%3E")',
        size: '96px 96px'
    },
    none: { image: 'none', size: 'auto' },
    dots: { image: 'radial-gradient(rgba(255,255,255,.08) 1px, transparent 1px)', size: '4px 4px' },
    scanlines: { image: 'repeating-linear-gradient(0deg, rgba(255,255,255,.05) 0 1px, transparent 1px 3px)', size: 'auto' }
};
const SQUAD_CUSTOM_DEFAULTS = {
    bg: '#121214',
    pattern: 'noise',
    description: '',
    size: 13,
    color: '#ffffff',
    bold: false,
    italic: false,
    align: 'left'
};

function normalizeSquadCustomization(c) {
    c = c || {};
    return {
        bg: (typeof c.bg === 'string' && /^#[0-9a-f]{3,8}$/i.test(c.bg.trim())) ? c.bg.trim() : SQUAD_CUSTOM_DEFAULTS.bg,
        pattern: SQUAD_CUSTOM_PATTERNS[c.pattern] ? c.pattern : 'noise',
        description: (typeof c.description === 'string') ? c.description.slice(0, 200) : '',
        size: Math.min(20, Math.max(10, parseInt(c.size, 10) || 13)),
        color: (typeof c.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(c.color.trim())) ? c.color.trim() : '#ffffff',
        bold: !!c.bold,
        italic: !!c.italic,
        align: (['left', 'center', 'right'].indexOf(c.align) >= 0) ? c.align : 'left'
    };
}

window.applySquadCustomization = function (custom) {
    const frame = document.querySelector('#my-squad-modal .squad-standard-frame');
    if (!frame) return;
    const c = normalizeSquadCustomization(custom);
    frame.style.backgroundColor = c.bg;
    const p = SQUAD_CUSTOM_PATTERNS[c.pattern];
    frame.style.backgroundImage = p.image;
    frame.style.backgroundSize = p.size;
    frame.style.backgroundRepeat = 'repeat';

    const desc = document.getElementById('my-squad-description');
    if (desc) {
        desc.textContent = c.description;
        desc.style.display = c.description ? 'block' : 'none';
        desc.style.fontSize = c.size + 'px';
        desc.style.color = c.color;
        desc.style.fontWeight = c.bold ? 'bold' : 'normal';
        desc.style.fontStyle = c.italic ? 'italic' : 'normal';
        desc.style.textAlign = c.align;
    }
    window.lastSquadCustomization = c;
};

const squadCustomizeModal = document.getElementById('squad-customize-modal');
const openSquadCustomizeBtn = document.getElementById('open-squad-customize');
const closeSquadCustomizeBtn = document.getElementById('close-squad-customize');
const sqBg = document.getElementById('sq-bg');
const sqBgHex = document.getElementById('sq-bg-hex');
const sqPattern = document.getElementById('sq-pattern');
const sqDesc = document.getElementById('sq-desc');
const sqSize = document.getElementById('sq-size');
const sqDescColor = document.getElementById('sq-desc-color');
const sqBold = document.getElementById('sq-bold');
const sqItalic = document.getElementById('sq-italic');
const sqAlignBtns = document.querySelectorAll('#squad-customize-modal .sq-tool[data-align]');
const sqSave = document.getElementById('sq-save');

function readSquadCustomInputs() {
    const aligned = document.querySelector('#squad-customize-modal .sq-tool[data-align].active');
    return {
        bg: (sqBgHex.value || '').trim() || sqBg.value,
        pattern: sqPattern.value,
        description: sqDesc ? sqDesc.value : '',
        size: sqSize ? sqSize.value : 13,
        color: sqDescColor ? sqDescColor.value : '#ffffff',
        bold: sqBold ? sqBold.classList.contains('active') : false,
        italic: sqItalic ? sqItalic.classList.contains('active') : false,
        align: aligned ? aligned.dataset.align : 'left'
    };
}

function previewSquadCustom() {
    window.applySquadCustomization(readSquadCustomInputs());
}

function setSquadCustomInputs(custom) {
    const c = normalizeSquadCustomization(custom);
    sqBgHex.value = c.bg;
    sqBg.value = /^#[0-9a-f]{6}$/i.test(c.bg) ? c.bg : '#121214';
    sqPattern.value = c.pattern;
    if (sqDesc) sqDesc.value = c.description;
    if (sqSize) sqSize.value = c.size;
    if (sqDescColor) sqDescColor.value = /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '#ffffff';
    if (sqBold) sqBold.classList.toggle('active', c.bold);
    if (sqItalic) sqItalic.classList.toggle('active', c.italic);
    sqAlignBtns.forEach(b => b.classList.toggle('active', b.dataset.align === c.align));
}

if (openSquadCustomizeBtn) {
    openSquadCustomizeBtn.addEventListener('click', () => {
        // Leader-only: never open for anyone else
        if (!window.isMySquadLeader) return;
        const base = (window.mySquadData && window.mySquadData.customization) || window.lastSquadCustomization || {};
        const custom = Object.assign({}, base, {
            description: (window.mySquadData && window.mySquadData.description) || base.description || ''
        });
        setSquadCustomInputs(custom);
        if (squadCustomizeModal) squadCustomizeModal.style.display = 'flex';
        previewSquadCustom();
    });
}
if (closeSquadCustomizeBtn) {
    closeSquadCustomizeBtn.addEventListener('click', () => {
        if (squadCustomizeModal) squadCustomizeModal.style.display = 'none';
    });
}
if (sqBg) sqBg.addEventListener('input', () => { sqBgHex.value = sqBg.value; previewSquadCustom(); });
if (sqBgHex) sqBgHex.addEventListener('input', () => {
    const v = (sqBgHex.value || '').trim();
    if (/^#[0-9a-f]{6}$/i.test(v)) sqBg.value = v;
    previewSquadCustom();
});
if (sqPattern) sqPattern.addEventListener('change', previewSquadCustom);
if (sqDesc) sqDesc.addEventListener('input', previewSquadCustom);
if (sqSize) sqSize.addEventListener('change', previewSquadCustom);
if (sqDescColor) sqDescColor.addEventListener('input', previewSquadCustom);
if (sqBold) sqBold.addEventListener('click', () => { sqBold.classList.toggle('active'); previewSquadCustom(); });
if (sqItalic) sqItalic.addEventListener('click', () => { sqItalic.classList.toggle('active'); previewSquadCustom(); });
sqAlignBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        sqAlignBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        previewSquadCustom();
    });
});
if (sqSave) {
    sqSave.addEventListener('click', () => {
        const custom = normalizeSquadCustomization(readSquadCustomInputs());
        if (typeof ws !== 'undefined' && ws.readyState === WebSocket.OPEN) {
            ws.send(MessagePack.encode({
                type: 'save_squad_customization',
                squadId: (window.mySquadData && window.mySquadData.id) || null,
                customization: custom
            }));
        }
        window.applySquadCustomization(custom);
    });
}

// --- CONTROLADOR DE ENCABEZADO COLAPSABLE EN MÓVIL ---
const squadMembersListScrollEl = document.getElementById('squad-members-list');
if (squadMembersListScrollEl) {
    squadMembersListScrollEl.addEventListener('scroll', () => {
        const infoPanel = document.getElementById('my-squad-info-panel');
        if (!infoPanel) return;
        const st = squadMembersListScrollEl.scrollTop;
        if (st > 18) {
            if (!infoPanel.classList.contains('squad-header-compact')) {
                infoPanel.classList.add('squad-header-compact');
            }
        } else if (st < 6) {
            if (infoPanel.classList.contains('squad-header-compact')) {
                infoPanel.classList.remove('squad-header-compact');
            }
        }
    }, { passive: true });
}

// =========================================================
// --- 🛡️ DIBUJAR CUADRÍCULA DE MIEMBROS DEL SQUAD ---
// =========================================================
function renderSquadGrid(sq) {
    const container = document.getElementById('squad-members-list');
    if (!container) return;
    container.innerHTML = '';
    resetSquadHeaderState();

    container.style.gridTemplateColumns = 'repeat(5, 1fr)';
    container.style.gap = '4px';

    const safeSprites = window.loadedItemSprites || {};
    const defaultHead = window.headImg;

    const allMembers = [
        { ...sq.leader, isLeader: true, title: (typeof t === 'function') ? t('squad.leader') : "Líder" },
        ...sq.members
    ];

    // 📦 LA CAJA INVISIBLE
    const fragment = document.createDocumentFragment();

    allMembers.forEach(member => {
        const card = document.createElement('div');
        card.className = 'squad-member-cell';
        card.style.display = 'flex';
        card.style.flexDirection = 'column';
        card.style.alignItems = 'center';
        card.style.width = '100%';
        card.style.minWidth = '0';
        card.style.gap = '2px';

        const usePixiMember = !!window.AargonPixiIcons;
        const canvas = document.createElement(usePixiMember ? 'img' : 'canvas');
        canvas.className = 'squad-member-canvas';
        canvas.width = 144;
        canvas.height = 144;
        canvas.style.width = '100%';
        canvas.style.maxWidth = '65px';
        canvas.style.aspectRatio = '1 / 1';
        canvas.style.background = 'transparent';
        canvas.style.border = 'none';
        canvas.style.imageRendering = 'pixelated';

        const nameLabel = document.createElement('span');
        nameLabel.className = 'squad-member-name';
        nameLabel.innerText = member.name || member.username || "Desconocido";

        if (member.isLeader) {
            nameLabel.style.color = '#f1c40f';
            nameLabel.style.fontWeight = 'bold';
            canvas.style.filter = 'drop-shadow(0 0 5px rgba(241, 196, 15, 0.5))';
        } else {
            nameLabel.style.color = 'white';
            nameLabel.style.fontWeight = 'normal';
            canvas.style.filter = 'none';
        }

        nameLabel.style.fontSize = '9px';
        nameLabel.style.fontFamily = 'sans-serif';
        nameLabel.style.width = '100%';
        nameLabel.style.textAlign = 'center';
        nameLabel.style.whiteSpace = 'nowrap';
        nameLabel.style.overflow = 'hidden';
        nameLabel.style.textOverflow = 'ellipsis';

        card.appendChild(canvas);
        card.appendChild(nameLabel);

        // 🔥 En lugar de mandarlo al DOM real, lo metemos al Fragment
        fragment.appendChild(card);

        const ctx = usePixiMember ? null : canvas.getContext('2d');
        let headId = 'head_default';

        if (member.equipped && member.equipped.head) {
            headId = member.equipped.head;
        } else if (member.head) {
            headId = member.head;
        }

        if (member.name === player.username || member.accountId === player.accountId) {
            headId = player.equipped?.head || 'head_default';
        }

        const hImg = safeSprites[headId] || defaultHead;

        const drawHead = (img) => {
            const sourceX = 12;
            const sourceY = 12;
            const cropSize = 24;

            if (usePixiMember) {
                window.AargonPixiIcons.setImg(canvas, {
                    img: img,
                    sx: sourceX,
                    sy: sourceY,
                    sw: cropSize,
                    sh: cropSize,
                    targetW: 144,
                    targetH: 144,
                    x: 0,
                    y: 0,
                    w: 144,
                    h: 144
                }, true);
                return;
            }

            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.imageSmoothingEnabled = false;
            ctx.webkitImageSmoothingEnabled = false;
            ctx.drawImage(img, sourceX, sourceY, cropSize, cropSize, 0, 0, 144, 144);
        };

        if (hImg && hImg.complete && hImg.naturalWidth > 0) {
            drawHead(hImg);
        } else if (hImg) {
            hImg.addEventListener('load', () => drawHead(hImg), { once: true });
        }

        card.style.cursor = 'pointer';
        card.onclick = () => {
            const isLeader = (sq.leader && (sq.leader.id === player.accountId || sq.leader.accountId === player.accountId || sq.leader.name === player.username));
            const isMember = isLeader || (sq.members && sq.members.some(m => (m.accountId && m.accountId === player.accountId) || (m.name && m.name === player.username)));

            if (!isMember) {
                lastProfileSource = 'clan_members';
                document.getElementById('my-squad-modal').style.display = 'none';
                const _cm = document.getElementById('clan-members-modal');
                if (_cm) _cm.style.display = 'none';
                if (member.accountId === player.accountId || member.name === player.username) {
                    openProfile('self', player.username);
                } else {
                    let onlineId = Object.keys(otherPlayers).find(id => otherPlayers[id].accountId === member.accountId);
                    if (onlineId) openProfile(onlineId, nameLabel.innerText, member);
                    else openProfile('offline', nameLabel.innerText, member);
                }
            } else {
                openSquadMemberModal(member, sq);
            }
        };
    });

    // 💥 Pegar la cuadrícula entera con sus 25 cabezas de 1 solo golpe
    container.appendChild(fragment);
}
function createSquadMemberRow(name, title, isLeader) {
    const row = document.createElement('div');
    row.style.background = isLeader ? "rgba(241, 196, 15, 0.1)" : "rgba(255,255,255,0.05)";
    row.style.border = isLeader ? "1px solid rgba(241, 196, 15, 0.3)" : "1px solid rgba(255,255,255,0.1)";
    row.style.padding = "12px 15px";
    row.style.borderRadius = "10px";
    row.style.display = "flex";
    row.style.justifyContent = "space-between";
    row.style.alignItems = "center";

    const nameSpan = document.createElement('span');
    nameSpan.style.color = isLeader ? "#f1c40f" : "white";
    nameSpan.style.fontWeight = "bold";
    nameSpan.style.fontFamily = "sans-serif";
    nameSpan.innerText = name;

    const titleSpan = document.createElement('span');
    titleSpan.style.color = isLeader ? "#f39c12" : "#3498db";
    titleSpan.style.fontSize = "12px";
    titleSpan.style.fontFamily = "sans-serif";
    titleSpan.style.background = "rgba(0,0,0,0.5)";
    titleSpan.style.padding = "4px 8px";
    titleSpan.style.borderRadius = "6px";
    titleSpan.innerText = title;

    row.appendChild(nameSpan);
    row.appendChild(titleSpan);
    return row;
}

// Abrir/Cerrar Menú Principal
if (openSquadsBtn) {
    openSquadsBtn.addEventListener('click', () => {
        hideTrayForModal();
        squadMainModal.style.display = 'flex';
        player.vx = 0; player.vy = 0; player.isMoving = false;
    });
}
if (closeSquadMain) closeSquadMain.addEventListener('click', () => {
    squadMainModal.style.display = 'none';
    restoreTrayAfterModal();
});

// Abrir/Cerrar Ventana de "Crear"
btnCreateSquad.addEventListener('click', () => {
    squadMainModal.style.display = 'none';
    squadCreateModal.style.display = 'flex';
    squadCreateMsg.innerText = ""; // Limpiar errores pasados
    newSquadNameInput.value = "";
    const logoInput = document.getElementById('new-squad-logo');
    if (logoInput) logoInput.value = "";
    const goBtnReset = document.getElementById('go-to-new-squad-btn');
    if (goBtnReset) goBtnReset.style.display = 'none';
    if (confirmCreateSquad) confirmCreateSquad.style.display = 'flex';
    if (typeof window.setCreateSquadLabel === 'function') {
        window.setCreateSquadLabel("2000", { price: true });
    }
    const previewName = document.getElementById('create-squad-name-preview');
        if (previewName) previewName.innerText = (typeof t === 'function') ? t('squad.create.previewName') : "Tu Clan";
    const previewLogo = document.getElementById('create-squad-logo-preview');
    if (previewLogo) {
        if (typeof window.renderEditSquadLogo === 'function') {
            window.renderEditSquadLogo(previewLogo, '');
        } else {
            previewLogo.innerHTML = "";
        }
    }
});

// Live Preview para Crear Squad
if (newSquadNameInput) {
    newSquadNameInput.addEventListener('input', (e) => {
        const previewName = document.getElementById('create-squad-name-preview');
        if (previewName) {
            previewName.innerText = e.target.value.trim() || ((typeof t === 'function') ? t('squad.create.previewName') : "Tu Clan");
        }
        const previewLogo = document.getElementById('create-squad-logo-preview');
        const newLogoInput = document.getElementById('new-squad-logo');
        if (previewLogo && newLogoInput && typeof window.renderEditSquadLogo === 'function') {
            window.renderEditSquadLogo(previewLogo, newLogoInput.value.trim());
        }
    });
}

const newSquadLogoInput = document.getElementById('new-squad-logo');
if (newSquadLogoInput) {
    newSquadLogoInput.addEventListener('input', (e) => {
        const previewLogo = document.getElementById('create-squad-logo-preview');
        if (previewLogo) {
            const url = e.target.value.trim();
            if (typeof window.renderEditSquadLogo === 'function') {
                window.renderEditSquadLogo(previewLogo, url);
            } else {
                previewLogo.innerHTML = "";
            }
        }
    });
}

// Cerrar Ventana de "Crear" y regresar al Menú Principal
closeCreateSquad.addEventListener('click', () => {
    squadCreateModal.style.display = 'none';
    squadMainModal.style.display = 'flex';
});

// Botón de Confirmar Creación
confirmCreateSquad.addEventListener('click', () => {
    const squadName = newSquadNameInput.value.trim();
    const squadLogo = document.getElementById('new-squad-logo').value.trim();
    if (squadName.length < 3) {
        squadCreateMsg.style.color = "#ff6b6b";
        squadCreateMsg.innerText = "El nombre es muy corto.";
        return;
    }
    window.setCreateSquadLabel("Creando...");
    ws.send(MessagePack.encode({ type: 'create_squad', squadName: squadName, logo: squadLogo }));
});

// --- LÓGICA DE EDITAR SQUAD ---
const squadEditModal = document.getElementById('squad-edit-modal');
const closeEditSquad = document.getElementById('close-edit-squad');
const confirmEditSquad = document.getElementById('confirm-edit-squad');
window.setEditSquadSaveLabel = function (text, opts) {
    const label = document.getElementById('confirm-edit-squad-label');
    const priceIcon = document.getElementById('edit-squad-save-price-icon');
    const saveIcon = document.getElementById('edit-squad-save-icon');
    if (label) {
        label.textContent = text;
    } else if (confirmEditSquad) {
        confirmEditSquad.innerText = text;
    }
    const isPrice = !!(opts && opts.price);
    if (priceIcon) {
        priceIcon.style.display = isPrice ? 'inline-block' : 'none';
    }
    if (saveIcon) {
        saveIcon.style.display = isPrice ? 'none' : 'inline-block';
    }
};

// Info tooltip for the "can change name for 350" note
const editSquadInfoBtn = document.getElementById('edit-squad-info-btn');
const editSquadInfoTip = document.getElementById('edit-squad-info-tip');
function hideEditSquadInfoTip() {
    if (editSquadInfoTip) editSquadInfoTip.hidden = true;
}
function showEditSquadInfoTip() {
    if (editSquadInfoTip) editSquadInfoTip.hidden = false;
}
if (editSquadInfoBtn && editSquadInfoTip) {
    editSquadInfoBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        editSquadInfoTip.hidden = !editSquadInfoTip.hidden;
    });
    document.addEventListener('click', (e) => {
        if (!editSquadInfoTip.hidden &&
            !editSquadInfoTip.contains(e.target) &&
            e.target !== editSquadInfoBtn) {
            editSquadInfoTip.hidden = true;
        }
    });

    // Desktop: hover shows the tip; touch devices rely on the click toggle
    const _canHover = window.matchMedia && window.matchMedia('(hover: hover)').matches;
    if (_canHover) {
        editSquadInfoBtn.addEventListener('mouseenter', showEditSquadInfoTip);
        editSquadInfoBtn.addEventListener('mouseleave', () => {
            if (!editSquadInfoTip.matches(':hover')) hideEditSquadInfoTip();
        });
        editSquadInfoTip.addEventListener('mouseenter', showEditSquadInfoTip);
        editSquadInfoTip.addEventListener('mouseleave', hideEditSquadInfoTip);
    }
}
const editSquadNameInput = document.getElementById('edit-squad-name');
const editSquadLogoInput = document.getElementById('edit-squad-logo');
const squadEditMsg = document.getElementById('squad-edit-msg');
let currentEditSquadId = null;
let originalSquadName = ""; // Para saber si le cobramos o no

if (closeEditSquad) {
    closeEditSquad.addEventListener('click', () => {
        squadEditModal.style.display = 'none';
        mySquadModal.style.display = 'flex';
        if (typeof hideEditSquadInfoTip === 'function') hideEditSquadInfoTip();
    });
}

// Live Preview para Editar Squad
if (editSquadNameInput) {
    editSquadNameInput.addEventListener('input', (e) => {
        const previewName = document.getElementById('edit-squad-name-preview');
        if (previewName) {
            previewName.innerText = e.target.value.trim() || originalSquadName || "Nombre";
        }
        if (editSquadNameInput.value.trim() !== originalSquadName) {
            window.setEditSquadSaveLabel("350", { price: true });
        } else {
            window.setEditSquadSaveLabel((typeof t === 'function') ? t('profile.save') : "Guardar");
        }
        // Refresh the monogram when there is no logo image
        if (editSquadLogoInput && !editSquadLogoInput.value.trim()) {
            const previewLogo = document.getElementById('edit-squad-logo-preview');
            if (previewLogo && typeof window.renderEditSquadLogo === 'function') {
                window.renderEditSquadLogo(previewLogo, '');
            }
        }
    });
}

if (editSquadLogoInput) {
    editSquadLogoInput.addEventListener('input', (e) => {
        const previewLogo = document.getElementById('edit-squad-logo-preview');
        if (previewLogo) {
            const url = e.target.value.trim();
            const name = editSquadNameInput ? (editSquadNameInput.value.trim() || originalSquadName) : '';
            if (typeof window.renderEditSquadLogo === 'function') {
                window.renderEditSquadLogo(previewLogo, url);
            } else {
                previewLogo.innerHTML = "🏴‍☠️";
            }
        }
    });
}

if (confirmEditSquad) {
    confirmEditSquad.addEventListener('click', () => {
        window.setEditSquadSaveLabel("Procesando...");        ws.send(MessagePack.encode({
            type: 'edit_squad',
            squadId: currentEditSquadId,
            newName: editSquadNameInput.value.trim(),
            newLogo: editSquadLogoInput.value.trim()
        }));
    });
}

// Atajo ESC para navegación rápida en Squads
window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        const chatInput = document.getElementById('chat-input');
        if (document.activeElement === chatInput) return;

        if (squadMemberModal && squadMemberModal.style.display === 'flex') {
            const btn = document.getElementById('close-squad-member');
            if (btn) btn.click();
            return;
        }
        if (squadEditModal && squadEditModal.style.display === 'flex') {
            if (closeEditSquad) closeEditSquad.click();
            return;
        }
        if (squadCreateModal && squadCreateModal.style.display === 'flex') {
            if (closeCreateSquad) closeCreateSquad.click();
            return;
        }
        const clanMembersEscape = document.getElementById('clan-members-modal');
        if (clanMembersEscape && clanMembersEscape.style.display === 'flex') {
            const b = document.getElementById('close-clan-members');
            if (b) b.click();
            return;
        }
        if (mySquadModal && mySquadModal.style.display === 'flex') {
            if (closeMySquad) closeMySquad.click();
            return;
        }
        if (squadListModal && squadListModal.style.display === 'flex') {
            if (backToSquadMain) backToSquadMain.click();
            return;
        }
        const searchModalEl = document.getElementById('squad-search-modal');
        if (searchModalEl && searchModalEl.style.display === 'flex') {
            const btn = document.getElementById('close-search-squads');
            if (btn) btn.click();
            return;
        }
        if (leaderboardModal && leaderboardModal.style.display === 'flex') {
            if (closeLeaderboardModal) closeLeaderboardModal.click();
            return;
        }
        if (squadMainModal && squadMainModal.style.display === 'flex') {
            if (closeSquadMain) closeSquadMain.click();
            return;
        }
    }
});

let currentEditingMember = null;
let currentEditingSquad = null;
const squadMemberModal = document.getElementById('squad-member-modal');

function openSquadMemberModal(member, squad) {
    currentEditingMember = member; // Guardamos TODO el objeto del miembro
    currentEditingSquad = squad || window.mySquadData;

    const leaderAccountId = squad && squad.leader ? (squad.leader.accountId || squad.leader.id || squad.leader._id) : null;
    const amILeader = (leaderAccountId && player && (leaderAccountId.toString() === (player.accountId || '').toString())) ||
        (squad && squad.leader && player && squad.leader.name === player.username) ||
        (player && player.isLeader && player.squad && squad && (player.squad === squad.id || player.squad === squad._id));
    let myMemberData = squad && squad.members ? squad.members.find(m => (player && m.accountId && m.accountId.toString() === (player.accountId || '').toString()) || (player && m.name && m.name === player.username)) : null;
    const iCanAssignRoles = amILeader || (player && player.squadCanAssignRoles) || (myMemberData && myMemberData.canAssignRoles);
    const iCanKick = amILeader || (player && player.squadCanKick) || (myMemberData && myMemberData.canKick);

    document.getElementById('sm-name').innerText = member.name || member.username || "Desconocido";
    // ✅ EL FIX CORRECTO (Usando tu Catálogo Maestro):
    const headId = (member.equipped && member.equipped.head) ? member.equipped.head : 'head_default';
    const canvas = document.getElementById('sm-head-canvas');
    const usePixiIcon = !!window.AargonPixiIcons;
    const ctx = usePixiIcon ? null : canvas.getContext('2d');

    // Extraer la imagen precargada en la RAM del juego
    const safeSprites = window.loadedItemSprites || {};
    const hImg = safeSprites[headId] || window.headImg;

    const drawHead = (img) => {
        // El recorte maestro (Igual que en la cuadrícula del Squad)
        const sourceX = 12;
        const sourceY = 12;
        const cropSize = 24;

        if (usePixiIcon) {
            window.AargonPixiIcons.set(canvas, {
                img: img,
                sx: sourceX,
                sy: sourceY,
                sw: cropSize,
                sh: cropSize,
                targetW: 64,
                targetH: 64,
                x: 0,
                y: 0,
                w: 64,
                h: 64
            });
            return;
        }

        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingEnabled = false;

        // Dibujamos el recorte ocupando los 64x64 píxeles del Canvas
        ctx.drawImage(
            img,
            sourceX, sourceY, cropSize, cropSize,
            0, 0, 64, 64
        );
    };

    // Dibujar si ya descargó, o esperar a que cargue
    if (hImg && hImg.complete && hImg.naturalWidth > 0) {
        drawHead(hImg);
    } else if (hImg) {
        hImg.addEventListener('load', () => drawHead(hImg), { once: true });
    }
    const titleInput = document.getElementById('sm-title');
    const chkInvite = document.getElementById('sm-can-invite');
    const chkKick = document.getElementById('sm-can-kick');
    const chkAssign = document.getElementById('sm-can-assign');
    const kickBtn = document.getElementById('sm-kick-btn');

    // 1. Cargar datos
    titleInput.value = member.title || ((typeof t === 'function') ? t('squad.member') : "Miembro");
    chkInvite.checked = !!member.canInvite;
    chkKick.checked = !!member.canKick;
    chkAssign.checked = !!member.canAssignRoles;

    // Guardar snapshot de estado ya sincronizado para evitar disparos dobles
    member._savedTitle = (member.title || ((typeof t === 'function') ? t('squad.member') : "Miembro")).trim();
    member._savedInvite = !!member.canInvite;
    member._savedKick = !!member.canKick;
    member._savedAssign = !!member.canAssignRoles;

    // 2. Bloquear inputs si no tengo permisos o si es el líder
    const isEditingLeader = member.isLeader || (leaderAccountId && leaderAccountId === member.accountId);
    const canIEditThisPerson = iCanAssignRoles && !isEditingLeader;

    titleInput.disabled = !canIEditThisPerson;
    chkInvite.disabled = !canIEditThisPerson;
    chkKick.disabled = !canIEditThisPerson;
    chkAssign.disabled = !canIEditThisPerson;

    // 3. Botón de Expulsar
    kickBtn.style.display = (iCanKick && !isEditingLeader && member.accountId !== player.accountId) ? 'block' : 'none';

    // Hide the members grid behind the inspector; restore it when closing
    const clanMembersBehind = document.getElementById('clan-members-modal');
    const clanMembersVisible = !!(clanMembersBehind &&
        (clanMembersBehind.style.display === 'flex' ||
            getComputedStyle(clanMembersBehind).display === 'flex'));
    window._smOpenedFromClanMembers = clanMembersVisible;
    if (clanMembersVisible) clanMembersBehind.style.display = 'none';

    squadMemberModal.style.display = 'flex';
}

// ==========================================
// 💾 FUNCIÓN DE AUTO-GUARDADO CON DEBOUNCE (APILAMIENTO DE CAMBIOS)
// ==========================================
let squadMemberAutoSaveTimeout = null;

function triggerAutoSaveSquadMember() {
    if (!currentEditingMember || squadMemberModal.style.display === 'none') return;

    // 1. Actualizar memoria local en RAM al instante para fluidez en la interfaz
    const titleVal = document.getElementById('sm-title').value.trim();
    const canInviteVal = document.getElementById('sm-can-invite').checked;
    const canKickVal = document.getElementById('sm-can-kick').checked;
    const canAssignVal = document.getElementById('sm-can-assign').checked;

    currentEditingMember.title = titleVal;
    currentEditingMember.canInvite = canInviteVal;
    currentEditingMember.canKick = canKickVal;
    currentEditingMember.canAssignRoles = canAssignVal;

    if (window.mySquadData && window.mySquadData.members) {
        const localMem = window.mySquadData.members.find(m => m.accountId === currentEditingMember.accountId);
        if (localMem) {
            localMem.title = titleVal;
            localMem.canInvite = canInviteVal;
            localMem.canKick = canKickVal;
            localMem.canAssignRoles = canAssignVal;
        }
    }

    // 2. Debounce de 700ms: Si el usuario marca varias casillas, se apilan en un solo envío
    if (squadMemberAutoSaveTimeout) {
        clearTimeout(squadMemberAutoSaveTimeout);
    }
    squadMemberAutoSaveTimeout = setTimeout(() => {
        flushAutoSaveSquadMember();
    }, 700);
}

function flushAutoSaveSquadMember() {
    if (squadMemberAutoSaveTimeout) {
        clearTimeout(squadMemberAutoSaveTimeout);
        squadMemberAutoSaveTimeout = null;
    }

    if (!currentEditingMember || squadMemberModal.style.display === 'none') return;

    const sq = currentEditingSquad || window.mySquadData;
    const squadId = sq ? (sq.id || sq._id) : null;
    const titleVal = document.getElementById('sm-title').value.trim();
    const canInviteVal = document.getElementById('sm-can-invite').checked;
    const canKickVal = document.getElementById('sm-can-kick').checked;
    const canAssignVal = document.getElementById('sm-can-assign').checked;

    // Comprobar contra el último estado guardado en el servidor
    if (currentEditingMember._savedTitle === titleVal &&
        currentEditingMember._savedInvite === canInviteVal &&
        currentEditingMember._savedKick === canKickVal &&
        currentEditingMember._savedAssign === canAssignVal) {
        return; // 🛑 Sin cambios reales respecto a lo guardado
    }

    currentEditingMember._savedTitle = titleVal;
    currentEditingMember._savedInvite = canInviteVal;
    currentEditingMember._savedKick = canKickVal;
    currentEditingMember._savedAssign = canAssignVal;

    if (typeof ws !== 'undefined' && ws && ws.readyState === WebSocket.OPEN) {
        ws.send(MessagePack.encode({
            type: 'update_squad_member',
            squadId: squadId,
            targetAccountId: currentEditingMember.accountId,
            title: titleVal,
            canInvite: canInviteVal,
            canKick: canKickVal,
            canAssignRoles: canAssignVal
        }));
    }
}

// Alias de compatibilidad
function autoSaveSquadMember() {
    flushAutoSaveSquadMember();
}

const smTitleInput = document.getElementById('sm-title');
if (smTitleInput) {
    // 🛑 No disparar en cada tecla ('input'), sino únicamente al salir del campo ('blur' / 'change') o pulsar Enter
    smTitleInput.addEventListener('change', triggerAutoSaveSquadMember);
    smTitleInput.addEventListener('blur', triggerAutoSaveSquadMember);
    smTitleInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            smTitleInput.blur();
        }
    });
}
document.getElementById('sm-can-invite').addEventListener('change', triggerAutoSaveSquadMember);
document.getElementById('sm-can-kick').addEventListener('change', triggerAutoSaveSquadMember);
document.getElementById('sm-can-assign').addEventListener('change', triggerAutoSaveSquadMember);

// Devuelve a la lista de miembros si el inspector se abrió desde ahí
function restoreClanMembersAfterInspector() {
    const cm = document.getElementById('clan-members-modal');
    if (window._smOpenedFromClanMembers && cm) cm.style.display = 'flex';
    window._smOpenedFromClanMembers = false;
}

// ==========================================
// 🛑 BOTÓN DE EXPULSAR MIEMBRO DEL CLAN
// ==========================================
const kickBtnElement = document.getElementById('sm-kick-btn');
if (kickBtnElement) {
    kickBtnElement.onclick = () => {
        const sq = currentEditingSquad || window.mySquadData;
        if (!currentEditingMember || !sq) return;
        const _kickName = currentEditingMember.name || ((typeof t === 'function') ? t('squad.thisMember') : "este miembro");
        const _kickMsg = (typeof t === 'function')
            ? t('squad.kickConfirm').replace('{name}', _kickName)
            : `¿Estás seguro de que quieres expulsar a ${_kickName} del clan?`;
        if (confirm(_kickMsg)) {
            if (typeof ws !== 'undefined' && ws && ws.readyState === WebSocket.OPEN) {
                ws.send(MessagePack.encode({
                    type: 'kick_squad_member',
                    squadId: sq.id || sq._id,
                    targetAccountId: currentEditingMember.accountId
                }));
            }
            squadMemberModal.style.display = 'none';
            currentEditingMember = null;
            currentEditingSquad = null;
            restoreClanMembersAfterInspector();
        }
    };
}

// ==========================================
// 👁️ BOTÓN DE VER PERFIL (CON NAVEGACIÓN)
// ==========================================
document.getElementById('sm-profile-btn').onclick = () => {
    if (!currentEditingMember) return;

    squadMemberModal.style.display = 'none';
    document.getElementById('my-squad-modal').style.display = 'none';
    document.getElementById('clan-members-modal').style.display = 'none';

    lastProfileSource = 'squad_member';

    // 🛑 EL FIX DEFINITIVO DE IDENTIDAD
    if (currentEditingMember.accountId === player.accountId) {
        openProfile('self', player.username);
    } else {
        let onlineId = Object.keys(otherPlayers).find(id => otherPlayers[id].accountId === currentEditingMember.accountId);
        if (onlineId) {
            openProfile(onlineId, currentEditingMember.name, currentEditingMember);
        } else {
            openProfile('offline', currentEditingMember.name, currentEditingMember);
        }
    }
};

// ==========================================
// ❌ CERRAR MODAL
// ==========================================
document.getElementById('close-squad-member').onclick = () => {
    // Guardar inmediatamente cualquier cambio pendiente antes de cerrar
    flushAutoSaveSquadMember();
    squadMemberModal.style.display = 'none';
    currentEditingMember = null;
    currentEditingSquad = null;
    restoreClanMembersAfterInspector();
};


window.refreshLeaderboardIfOpen = function () {
    const modal = document.getElementById('leaderboard-modal');
    if (modal && modal.style.display === 'flex' && typeof ws !== 'undefined' && ws && ws.readyState === WebSocket.OPEN) {
        ws.send(MessagePack.encode({ type: 'get_squad_leaderboard' }));
    }
};

// =========================================================
// House: dummy "Coming Soon" modal
// =========================================================
const appHouseBtn = document.getElementById('app-house');
const houseSoonModal = document.getElementById('house-soon-modal');
const closeHouseSoon = document.getElementById('close-house-soon');

if (appHouseBtn && houseSoonModal) {
    appHouseBtn.addEventListener('click', () => {
        if (typeof hideTrayForModal === 'function') hideTrayForModal();
        houseSoonModal.style.display = 'flex';
    });
}

if (closeHouseSoon) {
    closeHouseSoon.addEventListener('click', () => {
        if (houseSoonModal) houseSoonModal.style.display = 'none';
        if (typeof restoreTrayAfterModal === 'function') restoreTrayAfterModal();
    });
}