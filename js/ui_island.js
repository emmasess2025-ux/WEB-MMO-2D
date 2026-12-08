// =========================================================
// 🏝️ DYNAMIC ISLAND, APP TRAY, TUTORIAL & NOTIFICATIONS UI
// =========================================================

// --- 🧠 MEMORIA INTELIGENTE DEL APP TRAY ---
window.isTrayWaitingInBg = false;

window.hideTrayForModal = function() {
    const appTray = document.getElementById('app-tray');
    if (appTray && appTray.classList.contains('open')) {
        window.isTrayWaitingInBg = true;
        appTray.classList.remove('open');
    }
};

window.restoreTrayAfterModal = function() {
    const appTray = document.getElementById('app-tray');
    if (window.isTrayWaitingInBg && appTray) {
        appTray.classList.add('open');
        window.isTrayWaitingInBg = false;
    }
};

// --- CONTROL DE LA ISLA DINÁMICA ---
let islandTimeout = null;

window.wakeUpIsland = function(duration = 5000) {
    const island = document.getElementById('dynamic-island');
    if (!island) return;

    island.classList.add('active');

    if (islandTimeout) clearTimeout(islandTimeout);

    islandTimeout = setTimeout(() => {
        island.classList.remove('active');
    }, duration);
};

let islandGlowTimeout = null;
window.triggerIslandGlow = function(color) {
    const island = document.getElementById('dynamic-island');
    if (!island) return;
    island.style.boxShadow = `0 0 15px ${color}, inset 0 0 10px ${color}`;
    if (islandGlowTimeout) clearTimeout(islandGlowTimeout);
    islandGlowTimeout = setTimeout(() => {
        island.style.boxShadow = '0 2px 10px rgba(0, 0, 0, 0.5), inset 0 1px 3px rgba(255, 255, 255, 0.1)';
    }, 3500);
};

// --- SISTEMA DE BANDEJA DE ENTRADA (ISLA DINÁMICA) ---
window.unreadPMs = [];

// --- NOTIFICATION SYSTEM QUEUE ---
window.pendingRequests = [];

window.checkPendingRequests = function() {
    const notifBtnContainer = document.getElementById('notif-btn-container');
    const notifModal = document.getElementById('notif-modal');
    const badge = document.getElementById('friend-notif-badge');

    if (window.pendingRequests.length === 0) {
        if (notifBtnContainer) notifBtnContainer.style.display = 'none';
        if (notifModal) notifModal.style.display = 'none';
        if (badge) badge.style.display = 'none';
    } else {
        if (notifBtnContainer) notifBtnContainer.style.display = 'block';
        if (badge) {
            badge.style.display = 'flex';
            badge.innerText = window.pendingRequests.length;
        }
        if (notifModal) notifModal.style.display = 'none';
    }
};

// --- TUTORIAL LOGIC ---
const tutorialSteps = [
    {
        title: "Welcome to the Game",
        desc: "Welcome! Survive, build, and fight in a persistent world. Here is how you can get started.",
        icon: "items/icons/info.png"
    },
    {
        title: "Movement & Combat",
        desc: "Use the on-screen joysticks (or WASD/Mouse) to move and aim. Click or tap the aim joystick to attack.",
        icon: "items/icons/ghost_gun.png"
    },
    {
        title: "Economy & Loot",
        desc: "Find loot in the world! Visit the Jeweler or the Junkyard NPCs to sell your items and earn coins.",
        icon: "items/icons/Bag.png"
    },
    {
        title: "Build & Socialize",
        desc: "Use your coins to buy weapons and building materials. Team up with other players by joining a Squad and take down and held bases for rewards on the long run!",
        icon: "items/icons/squads.png"
    }
];

let currentTutorialStep = 0;

function renderTutorialStep() {
    const step = tutorialSteps[currentTutorialStep];
    const tutorialTitle = document.getElementById('tutorial-title');
    const tutorialContent = document.getElementById('tutorial-content');
    const tutorialDots = document.getElementById('tutorial-dots');
    const tutorialNextBtn = document.getElementById('tutorial-next-btn');

    if (tutorialTitle) tutorialTitle.innerText = step.title;

    if (tutorialContent) {
        tutorialContent.innerHTML = `
            <img src="${step.icon}" style="width: 64px; height: 64px; margin-bottom: 15px; image-rendering: pixelated;">
            <p style="font-size: 15px; line-height: 1.5; color: #ccc; margin: 0;">${step.desc}</p>
        `;
    }

    if (tutorialDots) {
        tutorialDots.innerHTML = '';
        for (let i = 0; i < tutorialSteps.length; i++) {
            const dot = document.createElement('div');
            dot.style.width = '8px';
            dot.style.height = '8px';
            dot.style.borderRadius = '50%';
            dot.style.background = (i === currentTutorialStep) ? '#38ef7d' : 'rgba(255,255,255,0.3)';
            tutorialDots.appendChild(dot);
        }
    }

    if (tutorialNextBtn) {
        if (currentTutorialStep === tutorialSteps.length - 1) {
            tutorialNextBtn.innerText = "Finish ➔";
        } else {
            tutorialNextBtn.innerText = "Next ➔";
        }
    }
}

function isUserLoggedIn() {
    return (typeof isLoggedIn !== 'undefined' && !!isLoggedIn) || !!window.isLoggedIn;
}

function closeTutorial() {
    const tutorialModal = document.getElementById('tutorial-modal');
    if (tutorialModal) tutorialModal.style.display = 'none';
    window.restoreTrayAfterModal();

    if (window.ws && window.ws.readyState === WebSocket.OPEN && isUserLoggedIn()) {
        window.ws.send(MessagePack.encode({ type: 'tutorial_completed' }));
        if (window.player) window.player.hasSeenTutorial = true;
    }
}

// Open links outside the PWA / native webview when possible
function openExternalUrl(url) {
    const ua = navigator.userAgent || '';
    const isAndroid = /Android/i.test(ua);
    const isStandalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
        || window.navigator.standalone === true;

    // Capacitor: use the Browser plugin if it is installed
    const capPlugins = window.Capacitor && window.Capacitor.Plugins;
    if (capPlugins && capPlugins.Browser && typeof capPlugins.Browser.open === 'function') {
        try {
            capPlugins.Browser.open({ url });
            return;
        } catch (e) { /* fall through */ }
    }

    // Android installed PWA: intent:// leaves the app and opens Chrome
    if (isAndroid && isStandalone) {
        const stripped = String(url).replace(/^https?:\/\//i, '');
        const fallback = encodeURIComponent(url);
        try {
            window.location.href = `intent://${stripped}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${fallback};end`;
            return;
        } catch (e) { /* fall through */ }
    }

    // Everything else: real link with target=_blank
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
}
window.openExternalUrl = openExternalUrl;

// --- INITIALIZE DOM LISTENERS ---
window.addEventListener('DOMContentLoaded', () => {
    // Menu Toggle
    const menuToggle = document.getElementById('menu-toggle');
    const appTray = document.getElementById('app-tray');
    if (menuToggle && appTray) {
        menuToggle.addEventListener('click', () => {
            appTray.classList.toggle('open');
        });
    }

    // Dynamic Island Tap to Wake
    const island = document.getElementById('dynamic-island');
    if (island) {
        island.addEventListener('mousedown', () => window.wakeUpIsland(5000));
        island.addEventListener('touchstart', () => window.wakeUpIsland(5000));

        // Click on empty/non-button areas: grow the whole island for 3 seconds.
        let islandExpandTimer = null;
        const expandIsland = () => {
            island.classList.add('island-expanded');
            clearTimeout(islandExpandTimer);
            islandExpandTimer = setTimeout(() => {
                island.classList.remove('island-expanded');
                islandExpandTimer = null;
            }, 3000);
        };

        island.addEventListener('click', (e) => {
            const interactive = e.target.closest(
                'button, a, [role="button"], #island-squad-chat-btn, #island-notif-btn, #island-announce-btn, #tasks-btn'
            );
            if (interactive) return;
            expandIsland();
        });
    }

    // Island Announcements
    const announceBtn = document.getElementById('island-announce-btn');
    const announceBadge = document.getElementById('announce-badge');
    const closeAnnounceBtn = document.getElementById('close-announcement-btn');

    if (announceBtn) {
        const openAnnouncements = (e) => {
            e.stopPropagation();
            window.wakeUpIsland(5000);

            if (window.serverAnnouncementsQueue && window.serverAnnouncementsQueue.length > 0) {
                const msg = window.serverAnnouncementsQueue[0];
                const banner = document.getElementById('global-announcement-banner');
                const textEl = document.getElementById('global-announcement-text');
                if (banner && textEl) {
                    textEl.innerText = msg;
                    banner.style.animation = 'none';
                    banner.offsetHeight;
                    banner.style.display = 'block';
                    banner.style.animation = 'slideDownFade 0.5s ease-out forwards';
                }
            }
        };
        announceBtn.addEventListener('mousedown', openAnnouncements);
        announceBtn.addEventListener('touchstart', openAnnouncements, { passive: false });
    }

    if (closeAnnounceBtn) {
        closeAnnounceBtn.addEventListener('click', () => {
            const banner = document.getElementById('global-announcement-banner');

            if (window.serverAnnouncementsQueue && window.serverAnnouncementsQueue.length > 0) {
                window.serverAnnouncementsQueue.shift();
            }

            if (window.serverAnnouncementsQueue && window.serverAnnouncementsQueue.length > 0) {
                const msg = window.serverAnnouncementsQueue[0];
                const textEl = document.getElementById('global-announcement-text');
                if (textEl) textEl.innerText = msg;
                if (announceBadge) announceBadge.innerText = window.serverAnnouncementsQueue.length;
            } else {
                if (banner) banner.style.display = 'none';
                if (announceBtn) announceBtn.style.display = 'none';
            }
        });
    }

    // Island Notifications / Inbox Button
    const notifBtn = document.getElementById('island-notif-btn');
    const notifBadge = document.getElementById('notif-badge');
    if (notifBadge) notifBadge.style.display = 'none';

    if (notifBtn) {
        const openInbox = (e) => {
            e.stopPropagation();
            window.wakeUpIsland(5000);

            const inboxModal = document.getElementById('inbox-modal');
            if (inboxModal) inboxModal.style.display = 'flex';

            if (window.ws && window.ws.readyState === WebSocket.OPEN) {
                window.ws.send(MessagePack.encode({ type: 'get_inbox' }));
            }

            window.unreadPMs = [];
            if (notifBadge) notifBadge.style.display = 'none';
        };
        notifBtn.addEventListener('mousedown', openInbox);
        notifBtn.addEventListener('touchstart', openInbox);
    }

    // Feedback UI
    const appFeedbackBtn = document.getElementById('app-feedback');
    const feedbackModal = document.getElementById('feedback-modal');
    const closeFeedbackModalBtn = document.getElementById('close-feedback-modal');
    const submitFeedbackBtn = document.getElementById('submit-feedback-btn');
    const feedbackInput = document.getElementById('feedback-input');
    const feedbackCategoryBtns = document.querySelectorAll('.feedback-category-btn');
    const feedbackSuccessModal = document.getElementById('feedback-success-modal');
    const closeFeedbackSuccessBtn = document.getElementById('close-feedback-success-btn');

    let selectedFeedbackCategory = "Ideas";

    if (appFeedbackBtn) {
        appFeedbackBtn.addEventListener('click', () => {
            window.hideTrayForModal();
            const errEl = document.getElementById('feedback-error');
            if (!isUserLoggedIn()) {
                if (feedbackModal) feedbackModal.style.display = 'flex';
                if (errEl) {
                    errEl.textContent = (typeof t === 'function')
                        ? t('feedback.loginRequired')
                        : 'You must be logged in to submit feedback!';
                }
                if (submitFeedbackBtn) submitFeedbackBtn.disabled = true;
                return;
            }
            if (errEl) errEl.textContent = '';
            if (submitFeedbackBtn) submitFeedbackBtn.disabled = false;
            if (feedbackModal) feedbackModal.style.display = 'flex';
        });
    }

    feedbackCategoryBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            feedbackCategoryBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            selectedFeedbackCategory = btn.getAttribute('data-category') || "Ideas";
        });
    });

    if (closeFeedbackModalBtn) {
        closeFeedbackModalBtn.addEventListener('click', () => {
            if (feedbackModal) feedbackModal.style.display = 'none';
            if (feedbackInput) feedbackInput.value = '';
            const errEl = document.getElementById('feedback-error');
            if (errEl) errEl.textContent = '';
            if (submitFeedbackBtn) submitFeedbackBtn.disabled = false;
            window.restoreTrayAfterModal();
        });
    }

    if (closeFeedbackSuccessBtn) {
        closeFeedbackSuccessBtn.addEventListener('click', () => {
            if (feedbackSuccessModal) feedbackSuccessModal.style.display = 'none';
            window.restoreTrayAfterModal();
        });
    }

    if (submitFeedbackBtn) {
        submitFeedbackBtn.addEventListener('click', () => {
            const text = feedbackInput ? feedbackInput.value.trim() : '';
            const errEl = document.getElementById('feedback-error');
            if (!text) {
                if (errEl) {
                    errEl.textContent = (typeof t === 'function')
                        ? t('feedback.empty')
                        : 'Please write something first.';
                }
                return;
            }
            if (errEl) errEl.textContent = '';

            submitFeedbackBtn.innerText = "Sending...";
            submitFeedbackBtn.disabled = true;

            if (window.ws && window.ws.readyState === WebSocket.OPEN) {
                window.ws.send(MessagePack.encode({
                    type: 'submit_feedback',
                    category: selectedFeedbackCategory,
                    message: text
                }));
            }
        });
    }

    // Discord App Button
    const appDiscordBtn = document.getElementById('app-discord');
    if (appDiscordBtn) {
        appDiscordBtn.addEventListener('click', () => {
            const appTray = document.getElementById('app-tray');
            if (appTray) appTray.classList.remove('open');
            openExternalUrl('https://discord.com/invite/7WyCq2DQgD');
        });
    }

    // Notification Modals (Friend requests & Squad invites)
    const notifToggle = document.getElementById('notif-toggle');
    const notifModal = document.getElementById('notif-modal');
    const notifText = document.getElementById('notif-text');
    const notifYesBtn = document.getElementById('notif-yes-btn');
    const notifNoBtn = document.getElementById('notif-no-btn');
    const closeNotifModalBtn = document.getElementById('close-notif-modal');
    const modalAvatarCanvas = document.getElementById('modal-avatar-canvas');
    const modalCtx = (window.AargonPixiIcons || !modalAvatarCanvas)
        ? null
        : modalAvatarCanvas.getContext('2d');

        if (notifToggle) {
        notifToggle.addEventListener('click', () => {
            if (window.pendingRequests.length > 0) {
                const req = window.pendingRequests[0];

                if (notifText) {
                    const nameSpan = '<span id="safe-notif-name" style="color:#3498db; font-weight:bold;"></span>';
                    if (req.type === 'friend_request') {
                        notifText.innerHTML = `${nameSpan} ${(typeof t === 'function') ? t('island.friendRequest') : 'te ha enviado una solicitud de amistad.'} ${(typeof t === 'function') ? t('island.acceptQuestion') : '¿Aceptas?'}`;
                        const safeName = document.getElementById('safe-notif-name');
                        if (safeName) safeName.innerText = req.senderUsername;
                    } else if (req.type === 'squad_invite') {
                        const squadSpan = '<span id="safe-notif-squad" style="color:#f1c40f; font-weight:bold;"></span>';
                        notifText.innerHTML = `${nameSpan} ${(typeof t === 'function') ? t('island.squadInvite') : 'te invita a unirte a su clan:'} ${squadSpan} ${(typeof t === 'function') ? t('island.acceptQuestion') : '¿Aceptas?'}`;
                        const safeName = document.getElementById('safe-notif-name');
                        const safeSquad = document.getElementById('safe-notif-squad');
                        if (safeName) safeName.innerText = req.senderUsername;
                        if (safeSquad) safeSquad.innerText = `[${req.squadName}]`;
                    }
                }

                if (window.headImg && window.headImg.complete) {
                    const headFrameH = window.headImg.height / 4;
                    const frameW = window.FRAME_WIDTH || 48;
                    const drawW = 40;
                    const drawH = 40 * (headFrameH / frameW);
                    const x = (modalAvatarCanvas.width - drawW) / 2;
                    const y = modalAvatarCanvas.height - drawH;

                    if (window.AargonPixiIcons) {
                        window.AargonPixiIcons.set(modalAvatarCanvas, {
                            img: window.headImg,
                            sx: 0,
                            sy: 0,
                            sw: frameW,
                            sh: headFrameH,
                            targetW: modalAvatarCanvas.width,
                            targetH: modalAvatarCanvas.height,
                            x: x,
                            y: y,
                            w: drawW,
                            h: drawH
                        });
                    } else if (modalCtx) {
                        modalCtx.clearRect(0, 0, modalAvatarCanvas.width, modalAvatarCanvas.height);
                        modalCtx.drawImage(window.headImg, 0, 0, frameW, headFrameH, x, y, drawW, drawH);
                    }
                }

                if (notifModal) notifModal.style.display = 'flex';
                // 🛑 Ocultar el botón flotante en el instante que se abre el modal
                const notifBtnContainer = document.getElementById('notif-btn-container');
                if (notifBtnContainer) notifBtnContainer.style.display = 'none';
            }
        });
    }

    if (notifYesBtn) {
        notifYesBtn.addEventListener('click', () => {
            if (window.pendingRequests.length > 0) {
                const req = window.pendingRequests.shift();

                if (req.type === 'friend_request') {
                    if (window.ws) window.ws.send(MessagePack.encode({ type: 'add_friend', friendAccountId: req.senderAccountId, isReply: true }));
                    if (window.player) {
                        if (!window.player.friends) window.player.friends = [];
                        if (!window.player.friends.includes(req.senderAccountId)) window.player.friends.push(req.senderAccountId);
                    }
                } else if (req.type === 'squad_invite') {
                    if (window.ws) window.ws.send(MessagePack.encode({ type: 'accept_squad_invite', squadId: req.squadId }));
                }

                window.checkPendingRequests();
            }
        });
    }

    if (notifNoBtn) {
        notifNoBtn.addEventListener('click', () => {
            if (window.pendingRequests.length > 0) {
                window.pendingRequests.shift();
                window.checkPendingRequests();
            }
        });
    }

    if (closeNotifModalBtn) {
        closeNotifModalBtn.addEventListener('click', () => {
            if (notifModal) notifModal.style.display = 'none';
            window.checkPendingRequests();
        });
    }
});
