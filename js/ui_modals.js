// =========================================================
//  SISTEMA DE LA JOYERÍA (MERCADO DE METALES)
// =========================================================
let isJewelerOpen = false;
let lastJewelerTile = null;
let currentSelectedMetalId = null;

// Small vendor icons/previews are rendered by the shared Pixi icon renderer
// and displayed as <img>. Canvas2D is only kept as an emergency fallback.
function renderVendorPixiIcon(sheet, sx, sy, size) {
    var spec = {
        img: sheet,
        sx: sx,
        sy: sy,
        sw: 16,
        sh: 16,
        targetW: size,
        targetH: size,
        x: 0,
        y: 0,
        w: size,
        h: size
    };

    if (window.AargonPixiIcons && window.AargonPixiIcons.create) {
        var img = window.AargonPixiIcons.create(
            spec,
            size,
            size,
            'vendor-pixi-icon',
            'width:' + size + 'px;height:' + size + 'px;image-rendering:pixelated;display:block;'
        );

        var retry = function () {
            if (!img.src && window.AargonPixiWorld && window.AargonPixiWorld.renderIcon) {
                var data = window.AargonPixiWorld.renderIcon(spec);
                if (data) img.src = data;
            }
        };

        if (!img.src) {
            window.addEventListener('aargon:pixi-ready', retry, { once: true });
            if (sheet && sheet.addEventListener) sheet.addEventListener('load', retry, { once: true });
            setTimeout(retry, 200);
        }
        return img;
    }

    // Emergency only: Pixi unavailable.
    var canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    canvas.className = 'vendor-pixi-icon';
    canvas.style.width = canvas.style.height = size + 'px';
    canvas.style.imageRendering = 'pixelated';
    var ctx = canvas.getContext('2d');
    if (ctx && sheet && sheet.complete) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(sheet, sx, sy, 16, 16, 0, 0, size, size);
    }
    return canvas;
}

function openJewelerModal() {
    const listDiv = document.getElementById('jeweler-list');
    listDiv.innerHTML = '';

    currentSelectedMetalId = null;
    document.getElementById('metal-visualizer').style.display = 'none';
    document.getElementById('visualizer-metal-placeholder').style.display = 'flex';

    let totalEarned = 0;
    let metalCounts = {};
    let hasItems = false;

    // 1. Contar items que sean metales
    if (player.inventory) {
        player.inventory.forEach(item => {
            let id = (typeof item === 'object') ? item.id : item;
            let qty = (typeof item === 'object') ? (item.quantity || 1) : 1;

            // Comprobamos si el ID existe en nuestro catálogo de metales
            if (CLIENT_METALS_CATALOG.some(m => m.id === id)) {
                metalCounts[id] = (metalCounts[id] || 0) + qty;
                hasItems = true;
            }
        });
    }

    // 2. Generar filas
    if (!hasItems) {
        listDiv.innerHTML = '<p style="color: #95a5a6; text-align:center; padding: 20px; font-style:italic;">No traes minerales en tu inventario.</p>';
    } else {
        CLIENT_METALS_CATALOG.forEach(m => {
            if (metalCounts[m.id]) {
                const qty = metalCounts[m.id];
                totalEarned += (qty * m.value);

                const sx = m.drawConfig?.sx ?? m.sx ?? 0;
                const sy = m.drawConfig?.sy ?? m.sy ?? 0;

                const row = document.createElement('div');
                row.className = 'trash-row';
                row.id = `row-metal-${m.id}`;
                row.onclick = () => selectMetalItemForPreview(m.id, qty);

                row.innerHTML = `
                            <div style="display:flex; align-items:center; gap:8px;">
                                <span id="icon-metal-${m.id}" style="width:20px; height:20px; display:inline-block; flex:0 0 20px;"></span>
                                <div style="font-weight:bold; font-size:13px;">${m.name}</div>
                            </div>
                        `;
                listDiv.appendChild(row);

                const iconSlot = document.getElementById(`icon-metal-${m.id}`);
                if (iconSlot) iconSlot.appendChild(renderVendorPixiIcon(metalsSpritesheet, sx, sy, 20));
            }
        });

        // Botón "Vender Todo"
        const allRow = document.createElement('div');
        allRow.className = 'trash-row';
        allRow.id = 'row-metal-all';
        allRow.style.marginTop = '8px';

        allRow.onclick = () => selectAllMetalsForPreview(metalCounts, totalEarned);
        allRow.innerHTML = `
                    <div style="font-weight:bold; font-size:13px; color:#bdc3c7;">${(typeof window.t === 'function') ? window.t('shop.sellAll') : 'Vender Todo'}</div>
                `;
        listDiv.appendChild(allRow);
    }

    const sellBtn = document.getElementById('btn-sell-metal-action');
    if (sellBtn) {
        sellBtn.disabled = false;
        sellBtn.style.opacity = '';
        const lbl = sellBtn.querySelector('span');
        if (lbl) lbl.innerText = (typeof window.t === 'function') ? window.t('shop.sell') : 'Vender';
    }

    document.getElementById('jeweler-modal').style.display = 'flex';
}

function selectMetalItemForPreview(itemId, totalOwned) {
    const oldRow = document.querySelector('#jeweler-list .trash-row.selected');
    if (oldRow) oldRow.classList.remove('selected');
    document.getElementById(`row-metal-${itemId}`).classList.add('selected');

    currentSelectedMetalId = itemId;
    document.getElementById('visualizer-metal-placeholder').style.display = 'none';
    const vis = document.getElementById('metal-visualizer');
    vis.style.display = 'flex';

    const m = CLIENT_METALS_CATALOG.find(x => x.id === itemId);
    const sx = m.drawConfig?.sx ?? m.sx ?? 0;
    const sy = m.drawConfig?.sy ?? m.sy ?? 0;

    vis.innerHTML = `
                <span id="metal-preview-slot" style="width:64px; height:64px; display:flex; align-items:center; justify-content:center; overflow:hidden; margin-bottom:5px;"></span>
                <div style="font-weight: bold; color: #fff; margin-bottom: 5px; font-size: 16px;">${m.name}</div>
                <div style="font-size: 11px; color: #bdc3c7; margin-bottom: 15px;">Valor: <span style="color: #fff;">${m.value}  <img src="items/icons/aargon-green.png" class="pixel-icon" style="width: 20px; height: 20px; vertical-align: -2px;" alt=""> c/u</span></div>
                
                <div style="display:flex; align-items:center; justify-content:center; gap:6px; margin-bottom:8px;">
                    <input type="number" id="sell-metal-qty" min="1" max="${totalOwned}" value="1" style="width:34px; text-align:center; background:transparent; color:#fff; border:0; outline:none; font-size:14px; font-weight:600;">
                    <div style="display:flex; flex-direction:column; line-height:1;">
                        <button type="button" id="sell-metal-qty-up" class="qty-btn" aria-label="Subir cantidad">▲</button>
                        <button type="button" id="sell-metal-qty-down" class="qty-btn" aria-label="Bajar cantidad">▼</button>
                    </div>
                    <span style="font-size: 12px; color: #7f8c8d;">/ ${totalOwned}</span>
                </div>

                <div style="margin-bottom: 5px; padding-top: 0; width:100%; text-align:center;">
                    <div style="font-size: 24px; font-weight: bold; color: #fff;" id="calc-metal-payout">+${m.value}  <img src="items/icons/aargon-green.png" class="pixel-icon" style="width: 20px; height: 20px; vertical-align: -2px;" alt=""></div>
                </div>
            `;

    const metalPreviewSlot = document.getElementById('metal-preview-slot');
    if (metalPreviewSlot) metalPreviewSlot.appendChild(renderVendorPixiIcon(metalsSpritesheet, sx, sy, 64));

    const sqi = document.getElementById('sell-metal-qty');
    sqi.oninput = () => {
        let val = parseInt(sqi.value) || 0;
        if (val > totalOwned) { val = totalOwned; sqi.value = val; }
        if (val < 1) val = 1;
        document.getElementById('calc-metal-payout').innerHTML = `+${val * m.value}  <img src="items/icons/aargon-green.png" class="pixel-icon" style="width: 20px; height: 20px; vertical-align: -2px;" alt="">`;
    };

    const applyQty = (next) => {
        let val = parseInt(next, 10) || 1;
        val = Math.max(1, Math.min(totalOwned, val));
        sqi.value = val;
        sqi.oninput();
    };
    const qtyUp = document.getElementById('sell-metal-qty-up');
    const qtyDown = document.getElementById('sell-metal-qty-down');
    if (qtyUp) qtyUp.onclick = () => applyQty((parseInt(sqi.value, 10) || 1) + 1);
    if (qtyDown) qtyDown.onclick = () => applyQty((parseInt(sqi.value, 10) || 1) - 1);

    const sellBtn = document.getElementById('btn-sell-metal-action');
    if (sellBtn) {
        sellBtn.disabled = false;
        sellBtn.style.opacity = '';
        const lbl = sellBtn.querySelector('span');
        if (lbl) lbl.innerText = (typeof window.t === 'function') ? window.t('shop.sell') : 'Vender';
        sellBtn.onclick = () => {
            const qty = parseInt(sqi.value) || 1;
            if (typeof ws !== 'undefined' && ws && ws.readyState === WebSocket.OPEN && qty > 0) {
                ws.send(MessagePack.encode({ type: 'sell_individual_metal', itemId: itemId, quantity: qty }));
            }
        };
    }
}

function selectAllMetalsForPreview(metalCounts, totalEarned) {
    const oldRow = document.querySelector('#jeweler-list .trash-row.selected');
    if (oldRow) oldRow.classList.remove('selected');
    document.getElementById('row-metal-all').classList.add('selected');

    currentSelectedMetalId = 'all';
    document.getElementById('visualizer-metal-placeholder').style.display = 'none';
    const vis = document.getElementById('metal-visualizer');
    vis.style.display = 'flex';

    let breakdownHTML = `<div style="width:100%; flex: 1; min-height: 0; overflow-y: auto; text-align:left; padding:0; margin-bottom:15px;">`;

    CLIENT_METALS_CATALOG.forEach(m => {
        if (metalCounts[m.id]) {
            const qty = metalCounts[m.id];
            breakdownHTML += `
                <div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:8px; padding-bottom:4px;">
                    <span style="color:#bdc3c7;">${m.name} <span style="color:#7f8c8d;">(x${qty})</span></span>
                    <span style="color:#fff; font-family:monospace;">+${qty * m.value}</span>
                </div>`;
        }
    });
    breakdownHTML += `</div>`;

    vis.innerHTML = `
                <div style="font-size: 11px; color: #7f8c8d; margin-bottom: 5px; flex-shrink: 0;">Recibo de Venta:</div>
                ${breakdownHTML}
                <div style="margin-bottom: 15px; padding-top: 0; width:100%; text-align:center; flex-shrink: 0;">
                    <div style="font-size: 26px; font-weight: bold; color: #fff;">+${totalEarned}  <img src="items/icons/aargon-green.png" class="pixel-icon" style="width: 20px; height: 20px; vertical-align: -2px;" alt=""></div>
                </div>
            `;

    const sellBtn = document.getElementById('btn-sell-metal-action');
    if (sellBtn) {
        sellBtn.disabled = false;
        sellBtn.style.opacity = '';
        const lbl = sellBtn.querySelector('span');
        if (lbl) lbl.innerText = (typeof window.t === 'function') ? window.t('shop.sell') : 'Vender';
        sellBtn.onclick = () => {
            if (lbl) lbl.innerText = (typeof window.t === 'function') ? window.t('shop.processing') : 'Procesando...';
            sellBtn.style.opacity = '0.5';
            sellBtn.disabled = true;

            if (typeof ws !== 'undefined' && ws && ws.readyState === WebSocket.OPEN) {
                ws.send(MessagePack.encode({ type: 'sell_all_metals' }));
            }
        };
    }
}

document.getElementById('btn-close-jeweler').onclick = () => {
    document.getElementById('jeweler-modal').style.display = 'none';
    isJewelerOpen = false;
    // Keep lastJewelerTile while the player is still on the trigger tile.
    // The engine clears it when they step off, allowing a re-open on re-entry.
};

// Y AÑADIMOS EL DISPARADOR PARA CUANDO PISES EL BLOQUE
// Busca la función executeTileLogic() y agrega esta condición:

let isJunkyardOpen = false;
let lastJunkyardTile = null;
// 👇 AÑADE ESTA LÍNEA 👇
let lastNpcTile = null;

let CLIENT_TRASH_CATALOG = [];

// =========================================================
//  SISTEMA DEL YONKE (INTERFAZ DINÁMICA)
// =========================================================
let currentSelectedTrashId = null;

function openJunkyardModal() {
    const listDiv = document.getElementById('junkyard-list');
    listDiv.innerHTML = '';

    // Resetear la pantalla derecha
    currentSelectedTrashId = null;
    document.getElementById('trash-visualizer').style.display = 'none';
    document.getElementById('visualizer-placeholder').style.display = 'flex';

    let totalEarned = 0;
    let trashCounts = {};
    let hasItems = false;

    // 1. Contar items
    if (player.inventory) {
        player.inventory.forEach(item => {
            let id = (typeof item === 'object') ? item.id : item;
            let qty = (typeof item === 'object') ? (item.quantity || 1) : 1;

            if (id && id.startsWith('trash_')) {
                trashCounts[id] = (trashCounts[id] || 0) + qty;
                hasItems = true;
            }
        });
    }

    // 2. Generar filas
    if (!hasItems) {
        listDiv.innerHTML = '<p style="color: #95a5a6; text-align:center; padding: 20px; font-style:italic;">No traes basura en tu inventario.</p>';
    } else {
        // A. Filas individuales
        CLIENT_TRASH_CATALOG.forEach(t => {
            if (trashCounts[t.id]) {
                const qty = trashCounts[t.id];
                totalEarned += (qty * t.value);

                const row = document.createElement('div');
                row.className = 'trash-row';
                row.id = `row-${t.id}`;
                row.onclick = () => selectTrashItemForPreview(t.id, qty);

                row.innerHTML = `
                    <div style="display:flex; align-items:center; gap:8px;">
                        <span id="icon-${t.id}" style="width:20px; height:20px; display:inline-block; flex:0 0 20px;"></span>
                        <div style="font-weight:bold; font-size:13px;">${t.name}</div>
                    </div>
                `;
                listDiv.appendChild(row);

                const iconSlot = document.getElementById(`icon-${t.id}`);
                if (iconSlot) iconSlot.appendChild(renderVendorPixiIcon(trashSpritesheet, t.sx, t.sy, 20));
            }
        });

        // B. 🛑 EL FIX: Fila especial de "TODA LA MOCHILA" al final de la lista
        const allRow = document.createElement('div');
        allRow.className = 'trash-row';
        allRow.id = 'row-all';
        allRow.style.marginTop = '8px';

        allRow.onclick = () => selectAllTrashForPreview(trashCounts, totalEarned);
        allRow.innerHTML = `
            <div style="font-weight:bold; font-size:13px; color:#bdc3c7;">${(typeof window.t === 'function') ? window.t('shop.sellAll') : 'Vender Todo'}</div>
        `;
        listDiv.appendChild(allRow);
    }

    const sellBtn = document.getElementById('btn-sell-action');
    if (sellBtn) {
        sellBtn.disabled = false;
        sellBtn.style.opacity = '';
        const lbl = sellBtn.querySelector('span');
        if (lbl) lbl.innerText = (typeof window.t === 'function') ? window.t('shop.sell') : 'Vender';
    }

    document.getElementById('junkyard-modal').style.display = 'flex';
}

// --- PANTALLA DERECHA: VENTA INDIVIDUAL ---
function selectTrashItemForPreview(itemId, totalOwned) {
    const oldRow = document.querySelector('.trash-row.selected');
    if (oldRow) oldRow.classList.remove('selected');
    document.getElementById(`row-${itemId}`).classList.add('selected');

    currentSelectedTrashId = itemId;
    document.getElementById('visualizer-placeholder').style.display = 'none';
    const vis = document.getElementById('trash-visualizer');
    vis.style.display = 'flex';

    const t = CLIENT_TRASH_CATALOG.find(x => x.id === itemId);

    // Inyectamos el HTML dinámico para 1 solo ítem
    vis.innerHTML = `
        <span id="junk-preview-slot" style="width:64px; height:64px; display:flex; align-items:center; justify-content:center; overflow:hidden; margin-bottom:5px;"></span>
        <div style="font-weight: bold; color: #fff; margin-bottom: 5px; font-size: 16px;">${t.name}</div>
        <div style="font-size: 11px; color: #bdc3c7; margin-bottom: 15px;">Valor: <span style="color: #fff;">${t.value}  <img src="items/icons/aargon-green.png" class="pixel-icon" style="width: 20px; height: 20px; vertical-align: -2px;" alt=""> c/u</span></div>
        
        <div style="display:flex; align-items:center; justify-content:center; gap:6px; margin-bottom:8px;">
            <input type="number" id="sell-quantity-input" min="1" max="${totalOwned}" value="1" style="width:34px; text-align:center; background:transparent; color:#fff; border:0; outline:none; font-size:14px; font-weight:600;">
            <div style="display:flex; flex-direction:column; line-height:1;">
                <button type="button" id="sell-qty-up" class="qty-btn" aria-label="Subir cantidad">▲</button>
                <button type="button" id="sell-qty-down" class="qty-btn" aria-label="Bajar cantidad">▼</button>
            </div>
            <span style="font-size: 12px; color: #7f8c8d;">/ ${totalOwned}</span>
        </div>

        <div style="margin-bottom: 5px; padding-top: 0; width:100%; text-align:center;">
            <div style="font-size: 24px; font-weight: bold; color: #fff;" id="calc-junk-payout">+${t.value}  <img src="items/icons/aargon-green.png" class="pixel-icon" style="width: 20px; height: 20px; vertical-align: -2px;" alt=""></div>
        </div>
    `;

    const junkPreviewSlot = document.getElementById('junk-preview-slot');
    if (junkPreviewSlot) junkPreviewSlot.appendChild(renderVendorPixiIcon(trashSpritesheet, t.sx, t.sy, 64));

    // Lógica matemática del input
    const sqi = document.getElementById('sell-quantity-input');
    sqi.oninput = () => {
        let val = parseInt(sqi.value) || 0;
        if (val > totalOwned) { val = totalOwned; sqi.value = val; } // Limitar al máximo
        if (val < 1) val = 1;
        document.getElementById('calc-junk-payout').innerHTML = `+${val * t.value}  <img src="items/icons/aargon-green.png" class="pixel-icon" style="width: 20px; height: 20px; vertical-align: -2px;" alt="">`;
    };

    const applyQty = (next) => {
        let val = parseInt(next, 10) || 1;
        val = Math.max(1, Math.min(totalOwned, val));
        sqi.value = val;
        sqi.oninput();
    };
    const qtyUp = document.getElementById('sell-qty-up');
    const qtyDown = document.getElementById('sell-qty-down');
    if (qtyUp) qtyUp.onclick = () => applyQty((parseInt(sqi.value, 10) || 1) + 1);
    if (qtyDown) qtyDown.onclick = () => applyQty((parseInt(sqi.value, 10) || 1) - 1);

    // Botón Vender Individual
    const sellBtn = document.getElementById('btn-sell-action');
    if (sellBtn) {
        sellBtn.disabled = false;
        sellBtn.style.opacity = '';
        const lbl = sellBtn.querySelector('span');
        if (lbl) lbl.innerText = (typeof window.t === 'function') ? window.t('shop.sell') : 'Vender';
        sellBtn.onclick = () => {
            const qty = parseInt(sqi.value) || 1;
            if (typeof ws !== 'undefined' && ws && ws.readyState === WebSocket.OPEN && qty > 0) {
                ws.send(MessagePack.encode({ type: 'sell_individual_trash', itemId: itemId, quantity: qty }));
            }
        };
    }
}

// --- PANTALLA DERECHA: DESGLOSE DE "TODO" ---
function selectAllTrashForPreview(trashCounts, totalEarned) {
    const oldRow = document.querySelector('.trash-row.selected');
    if (oldRow) oldRow.classList.remove('selected');
    document.getElementById('row-all').classList.add('selected');

    currentSelectedTrashId = 'all';
    document.getElementById('visualizer-placeholder').style.display = 'none';
    const vis = document.getElementById('trash-visualizer');
    vis.style.display = 'flex';

    // 🛑 EL FIX CSS: Agregamos flex: 1 y min-height: 0 para un scroll perfecto interno
    let breakdownHTML = `<div style="width:100%; flex: 1; min-height: 0; overflow-y: auto; text-align:left; margin-bottom:15px;">`;

    CLIENT_TRASH_CATALOG.forEach(t => {
        if (trashCounts[t.id]) {
            const qty = trashCounts[t.id];
            breakdownHTML += `
                <div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:8px; padding-bottom:4px;">
                    <span style="color:#bdc3c7;">${t.name} <span style="color:#7f8c8d;">(x${qty})</span></span>
                    <span style="color:#fff; font-family:monospace;">+${qty * t.value}</span>
                </div>`;
        }
    });
    breakdownHTML += `</div>`;

    vis.innerHTML = `
        <div style="font-size: 11px; color: #7f8c8d; margin-bottom: 5px; flex-shrink: 0;">Recibo de Venta:</div>
        
        ${breakdownHTML}

        <div style="margin-bottom: 15px; padding-top: 0; width:100%; text-align:center; flex-shrink: 0;">
            <div style="font-size: 26px; font-weight: bold; color: #fff;">+${totalEarned}  <img src="items/icons/aargon-green.png" class="pixel-icon" style="width: 20px; height: 20px; vertical-align: -2px;" alt=""></div>
        </div>
    `;

    // Botón Vender Todo
    const sellBtn = document.getElementById('btn-sell-action');
    if (sellBtn) {
        sellBtn.disabled = false;
        sellBtn.style.opacity = '';
        const lbl = sellBtn.querySelector('span');
        if (lbl) lbl.innerText = (typeof window.t === 'function') ? window.t('shop.sell') : 'Vender';
        sellBtn.onclick = () => {
            if (lbl) lbl.innerText = (typeof window.t === 'function') ? window.t('shop.processing') : 'Procesando...';
            sellBtn.style.opacity = '0.5';
            sellBtn.disabled = true;

            if (typeof ws !== 'undefined' && ws && ws.readyState === WebSocket.OPEN) {
                ws.send(MessagePack.encode({ type: 'sell_all_trash' }));
            }
        };
    }
}

// Botón Cerrar Global
document.getElementById('btn-close-junkyard').onclick = () => {
    document.getElementById('junkyard-modal').style.display = 'none';
    isJunkyardOpen = false;
};



// --- CONECTAR LOS BOTONES DEL YONKE (VERSIÓN NUEVA) ---

// 1. Botón Cerrar
document.getElementById('btn-close-junkyard').onclick = () => {
    document.getElementById('junkyard-modal').style.display = 'none';
    isJunkyardOpen = false;
};
// Botón Cerrar
document.getElementById('btn-close-junkyard').onclick = () => {
    document.getElementById('junkyard-modal').style.display = 'none';
    isJunkyardOpen = false;
    // Keep lastJunkyardTile while the player is still on the trigger tile.
    // The engine clears it when they step off, allowing a re-open on re-entry.
};

