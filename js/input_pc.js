// ==========================================
// 🎮 INPUT PC SYSTEM (WASD & MOUSE ENGINE)
// ==========================================

// Global state for PC inputs
window.keys = window.keys || { w: false, a: false, s: false, d: false };
window.mouseX = window.mouseX || window.innerWidth / 2;
window.mouseY = window.mouseY || window.innerHeight / 2;
window.isMouseDown = window.isMouseDown || false;
window.isAiming = !!window.isAiming;

// Device input class: lets touch-only settings hide on desktop / keyboard PCs.
(function () {
    function applyInputDeviceClass() {
        if (!document.body) return;
        var isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
        document.body.classList.toggle('device-touch', !!isTouch);
        document.body.classList.toggle('device-desktop', !isTouch);
    }
    applyInputDeviceClass();
    window.addEventListener('DOMContentLoaded', applyInputDeviceClass);
})();

// Hide joysticks on PC, hide profile blocker on touch/mobile
window.addEventListener('DOMContentLoaded', () => {
    const isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
    if (!isTouch) {
        const leftJoy = document.getElementById('joystick-zone');
        const rightJoy = document.getElementById('aim-zone');

        if (leftJoy) leftJoy.style.display = 'none';
        if (rightJoy) rightJoy.style.display = 'none';
    } else {
        const profileBlockBtn = document.getElementById('btn-toggle-profile-block');
        if (profileBlockBtn) profileBlockBtn.style.display = 'none';
    }
});

// Tab to chat toggle
window.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
        e.preventDefault();
        const chatBox = document.getElementById('chat-container');
        const chatBtn = document.getElementById('chat-toggle');
        if (chatBox && chatBox.classList.contains('expanded')) {
            if (typeof sendMessage === 'function') sendMessage();
        } else if (chatBtn) {
            chatBtn.click();
        }
    }
});

// Key listeners for WASD
window.addEventListener('keydown', (e) => {
    const isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
    if (isTouch) return;

    if (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA') {
        if (e.key === 'Enter' && typeof sendMessage === 'function') {
            const chatBox = document.getElementById('chat-container');
            if (chatBox && chatBox.classList.contains('expanded')) {
                sendMessage();
            }
        }
        return;
    }

    const key = e.key.toLowerCase();
    if (["w", "a", "s", "d"].includes(key)) {
        window.keys[key] = true;
    }
});

window.addEventListener('keyup', (e) => {
    const isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
    if (isTouch) return;

    const key = e.key.toLowerCase();
    if (["w", "a", "s", "d"].includes(key)) {
        window.keys[key] = false;
    }
});

// Mouse tracking & shooting trigger
window.addEventListener('mousemove', (e) => {
    const isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
    if (isTouch) return;

    window.mouseX = e.clientX;
    window.mouseY = e.clientY;
});

window.addEventListener('mousedown', (e) => {
    const isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
    if (isTouch) return;

    if (e.target.tagName && e.target.tagName.toLowerCase() === 'canvas') {
        if (e.button === 2) {
            window.isAiming = true;
            return;
        }
        if (e.button !== 0) return;
        window.isMouseDown = true;
        // 🧱 UGC: click en tile con script (solo si requiere clic y está cerca; suprime el disparo)
        try {
            if (typeof editMode === 'undefined' || !editMode) {
                const ZS = (typeof zoomLevel !== 'undefined' ? zoomLevel : 1);
                const RX = (typeof renderWorldX !== 'undefined' ? renderWorldX : (window.player ? window.player.worldX : 0));
                const RY = (typeof renderWorldY !== 'undefined' ? renderWorldY : (window.player ? window.player.worldY : 0));
                const SCX = (typeof screenCenterX !== 'undefined' ? screenCenterX : window.innerWidth / 2);
                const SCY = (typeof screenCenterY !== 'undefined' ? screenCenterY : window.innerHeight / 2);
                const TS = (typeof TILE_SIZE !== 'undefined' ? TILE_SIZE : 16);
                const clickX = (e.clientX - SCX) / ZS + RX;
                const clickY = (e.clientY - SCY) / ZS + RY;
                const gx = Math.floor(clickX / TS), gy = Math.floor(clickY / TS);
                const tileKey = (typeof getMapKey === 'function') ? getMapKey(gx, gy, 15) : '';
                const tile = (typeof worldMap !== 'undefined' && tileKey) ? worldMap.get(tileKey) : null;
                window.AargonLastLogicClick = {
                    clientX: e.clientX,
                    clientY: e.clientY,
                    usedRX: RX,
                    usedRY: RY,
                    usedSCX: SCX,
                    usedSCY: SCY,
                    zoom: ZS,
                    clickX: clickX,
                    clickY: clickY,
                    gx: gx,
                    gy: gy,
                    key: tileKey,
                    found: !!tile,
                    requiresClick: !!(tile && tile.requiresClick),
                    triggerType: tile ? tile.triggerType : null,
                    itemId: tile ? tile.itemId : null,
                    distance: window.player ? Math.hypot(window.player.worldX - clickX, window.player.worldY - clickY) : null
                };
                if (tile && tile.requiresClick && window.player) {
                    if (Math.hypot(window.player.worldX - clickX, window.player.worldY - clickY) < TS * 4) {
                        if (tile.scriptId && typeof sendTileInteract === 'function') sendTileInteract(gx, gy, 15, 'click');
                        if (tile.triggerType && tile.triggerType !== 'none' && typeof executeTileLogic === 'function') {
                            try { executeTileLogic(tile, gx + ',' + gy); } catch (err) {}
                        }
                        window.__tileClickSuppress = true;
                    }
                }
            }
        } catch (err) {}
    }
});

window.addEventListener('mouseup', (e) => {
    if (e && e.button === 2) {
        window.isAiming = false;
        return;
    }
    window.isMouseDown = false;
    window.__tileClickSuppress = false;
});

window.addEventListener('contextmenu', (e) => {
    if (e.target && e.target.tagName && e.target.tagName.toLowerCase() === 'canvas') e.preventDefault();
});

window.addEventListener('blur', () => {
    window.isAiming = false;
    window.isMouseDown = false;
});
