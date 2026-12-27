let currentInspectingItemId = null;

// --- INVENTORY & HOTBAR LOGIC ---
const appInventory = document.getElementById('app-inventory');
const inventoryModal = document.getElementById('inventory-modal');
const closeInventory = document.getElementById('close-inventory');
const inventoryGrid = document.getElementById('inventory-grid');

const equipModal = document.getElementById('equip-modal');
const closeEquipModal = document.getElementById('close-equip-modal');
const equipSlotsContainer = document.getElementById('equip-slots-container');

let equippingSlotIndex = 0; // Remembers which slot you are assigning an item to

// --- HELPER UNIFICADO: Obtener Datos de Arma de cualquier fuente ---
function getWeaponData(itemId) {
    if (!itemId || itemId === 'none') return null;
    if (typeof weaponsDB !== 'undefined' && weaponsDB && weaponsDB[itemId]) return weaponsDB[itemId];
    if (typeof WEAPONS !== 'undefined' && WEAPONS && WEAPONS[itemId]) return WEAPONS[itemId];
    if (window.weaponsDB && window.weaponsDB[itemId]) return window.weaponsDB[itemId];
    if (window.WEAPONS && window.WEAPONS[itemId]) return window.WEAPONS[itemId];
    if (window.MASTER_CATALOG && window.MASTER_CATALOG[itemId]) {
        const cat = window.MASTER_CATALOG[itemId];
        if (cat.category === 'weapon' || cat.type === 'ranged' || cat.type === 'melee' || cat.damage !== undefined) {
            return cat;
        }
    }
    return null;
}

// --- HELPER UNIFICADO: Obtener Datos del Catálogo Maestro ---
function getCatalogData(itemId) {
    if (!itemId || itemId === 'none') return null;
    if (window.MASTER_CATALOG && window.MASTER_CATALOG[itemId]) return window.MASTER_CATALOG[itemId];
    return null;
}

// --- HELPER UNIFICADO: Obtener Imagen / Sprite de Cualquier Ítem ---
function getItemSprite(itemId, isWeapon) {
    if (!itemId || itemId === 'none') return null;

    // 1. Buscar en loadedWeaponSprites
    if (typeof loadedWeaponSprites !== 'undefined' && loadedWeaponSprites && loadedWeaponSprites[itemId]) {
        return loadedWeaponSprites[itemId];
    }
    if (window.loadedWeaponSprites && window.loadedWeaponSprites[itemId]) {
        return window.loadedWeaponSprites[itemId];
    }

    // 2. Buscar en loadedItemSprites
    if (typeof loadedItemSprites !== 'undefined' && loadedItemSprites && loadedItemSprites[itemId]) {
        return loadedItemSprites[itemId];
    }
    if (window.loadedItemSprites && window.loadedItemSprites[itemId]) {
        return window.loadedItemSprites[itemId];
    }

    // 3. Fallback: Si no está precargado pero tenemos su ruta src, inicializar la imagen
    const wData = isWeapon || getWeaponData(itemId);
    if (wData && wData.src) {
        const img = new Image();
        img.crossOrigin = 'anonymous'; // DUST 1:1
        img.src = (typeof window.fixAssetUrl === 'function') ? window.fixAssetUrl(wData.src) : wData.src;
        if (!window.loadedWeaponSprites) window.loadedWeaponSprites = {};
        window.loadedWeaponSprites[itemId] = img;
        return img;
    }

    const cData = getCatalogData(itemId);
    if (cData && cData.src) {
        const img = new Image();
        img.crossOrigin = 'anonymous'; // DUST 1:1
        img.src = (typeof window.fixAssetUrl === 'function') ? window.fixAssetUrl(cData.src) : cData.src;
        if (!window.loadedItemSprites) window.loadedItemSprites = {};
        window.loadedItemSprites[itemId] = img;
        return img;
    }

    return null;
}

// 1. App Icon opens the Chooser Modal first!
if (appInventory) {
    appInventory.addEventListener('click', () => {
        if (typeof hideTrayForModal === 'function') hideTrayForModal();
        renderEquipModal();
        if (equipModal) equipModal.style.display = 'flex';
    });
}

if (closeEquipModal) {
    closeEquipModal.addEventListener('click', () => {
        if (equipModal) equipModal.style.display = 'none';
        if (typeof restoreTrayAfterModal === 'function') restoreTrayAfterModal();
    });
}

if (closeInventory) {
    closeInventory.addEventListener('click', () => {
        if (inventoryModal) inventoryModal.style.display = 'none';
        // the inspector is part of the inventory flow: close it too
        const detailModal = document.getElementById('item-detail-modal');
        if (detailModal) detailModal.style.display = 'none';
        detailReturnToInventory = false;
        if (typeof restoreTrayAfterModal === 'function') restoreTrayAfterModal();
    });
}

function renderEquipModal() {
    if (!equipSlotsContainer) return;
    equipSlotsContainer.innerHTML = "";
    for (let i = 0; i < 3; i++) {
        const slot = document.createElement('div');
        slot.style.width = "75px";
        slot.style.height = "75px";
        slot.style.background = "rgba(0,0,0,0.3)";
        slot.style.border = "2px solid rgba(255,255,255,0.3)";
        slot.style.borderRadius = "12px";
        slot.style.display = "flex";
        slot.style.justifyContent = "center";
        slot.style.alignItems = "center";
        slot.style.cursor = "pointer";
        slot.style.transition = "all 0.2s ease";

        slot.onmouseenter = () => {
            slot.style.background = "rgba(255,255,255,0.15)";
            slot.style.borderColor = "rgba(46, 204, 113, 0.8)";
            slot.style.transform = "scale(1.05)";
        };
        slot.onmouseleave = () => {
            slot.style.background = "rgba(0,0,0,0.3)";
            slot.style.borderColor = "rgba(255,255,255,0.3)";
            slot.style.transform = "scale(1)";
        };

        // Show what is currently in that slot (DINÁMICO)
        const currentSlotItem = (player.hotbar && player.hotbar[i]) || "none";
        if (currentSlotItem && currentSlotItem !== "none") {
            const iconElement = getWeaponIcon(currentSlotItem);
            if (iconElement) {
                iconElement.style.width = "100%";
                iconElement.style.transform = "scale(1.3)";
                slot.appendChild(iconElement);
            }
        } else {
            slot.innerText = (typeof t === 'function') ? t('inv.empty') : "EMPTY";
            slot.style.fontSize = "11px";
            slot.style.fontWeight = "900";
            slot.style.letterSpacing = "1px";
            slot.style.color = "rgba(255,255,255,0.35)";
        }

        // Click a slot -> Open the full backpack to fill it!
        slot.onclick = () => {
            equippingSlotIndex = i; // Remember the slot!
            if (equipModal) equipModal.style.display = 'none';
            renderInventory();
            if (inventoryModal) inventoryModal.style.display = 'flex';
        };
        equipSlotsContainer.appendChild(slot);
    }
}

// --- CREADOR DE ÍCONOS DINÁMICO (CUADRADO PERFECTO 64x64) ---
function getWeaponIcon(itemId) {
    if (!itemId || itemId === 'none') return null;

    const stats = getWeaponData(itemId);
    const catItem = getCatalogData(itemId);
    const isWeapon = !!stats;
    const isMount = (!isWeapon && catItem && catItem.category === 'mount');
    const img = getItemSprite(itemId, isWeapon);

    const usePixiIcon = !!window.AargonPixiIcons;
    const tCanvas = document.createElement(usePixiIcon ? 'img' : 'canvas');
    tCanvas.width = 64;
    tCanvas.height = 64;
    tCanvas.style.width = "100%";
    tCanvas.style.height = "100%";
    tCanvas.style.objectFit = "contain";
    tCanvas.style.imageRendering = "pixelated";
    const tCtx = usePixiIcon ? null : tCanvas.getContext('2d');

    const drawIcon = () => {
        const sprite = getItemSprite(itemId, isWeapon);
        if (!sprite || !sprite.complete || sprite.naturalWidth === 0) return false;

        let spec = null;

        if (isMount || (sprite.naturalWidth === 384 && sprite.naturalHeight === 384)) {
            spec = { img: sprite, sx: 0, sy: 0, sw: 96, sh: 96, targetW: 64, targetH: 64, x: 0, y: 0, w: 64, h: 64 };
        } else if (isWeapon) {
            const frameW = 48;
            const frameH = 64;
            let srcY = 0;
            let destX = 8;
            let destY = -8;

            if (stats && stats.type === 'ranged') {
                srcY = frameH;
                destX = 15;
                destY = -2;
            }

            spec = { img: sprite, sx: 0, sy: srcY, sw: frameW, sh: frameH, targetW: 64, targetH: 64, x: destX, y: destY, w: frameW, h: frameH };
        } else if (catItem) {
            const sx = catItem.drawConfig?.sx ?? catItem.sx ?? 0;
            const sy = catItem.drawConfig?.sy ?? catItem.sy ?? 0;
            spec = { img: sprite, sx: sx, sy: sy, sw: 16, sh: 16, targetW: 64, targetH: 64, x: 16, y: 16, w: 32, h: 32 };
        } else {
            spec = { img: sprite, sx: 0, sy: 0, sw: sprite.naturalWidth, sh: sprite.naturalHeight, targetW: 64, targetH: 64, x: 16, y: 16, w: 32, h: 32 };
        }

        if (usePixiIcon) {
            window.AargonPixiIcons.setImg(tCanvas, spec, true);
            return true;
        }

        tCtx.clearRect(0, 0, 64, 64);
        tCtx.imageSmoothingEnabled = false;
        tCtx.drawImage(sprite, spec.sx, spec.sy, spec.sw, spec.sh, spec.x, spec.y, spec.w, spec.h);
        return true;
    };

    if (img) {
        if (img.complete && img.naturalWidth > 0) {
            drawIcon();
            setTimeout(drawIcon, 0);
        } else {
            img.addEventListener('load', () => { drawIcon(); }, { once: true });
        }
    }

    return tCanvas;
}

// --- HELPER: Detectar si un ítem es cosmético (Ropa, Cabezas, Cuerpos, Sombreros) ---
function isCosmeticItem(itemId) {
    if (!itemId || itemId === 'none') return false;

    // Si está definido como arma de combate en cualquier DB, NO es solo un cosmético
    if (getWeaponData(itemId)) {
        return false;
    }

    // Si está en el catálogo maestro, verificamos su categoría
    const catItem = getCatalogData(itemId);
    if (catItem) {
        const cat = (catItem.category || '').toLowerCase();
        if (['head', 'body', 'hat', 'heads', 'bodies', 'hats', 'clothing', 'clothes', 'wearable', 'cosmetic', 'skin'].includes(cat)) {
            return true;
        }
    }

    // Si no está categorizado explícitamente pero tiene prefijo o id de cabeza/cuerpo/sombrero
    const idStr = String(itemId).toLowerCase();
    if (idStr.startsWith('head_') || idStr.startsWith('body_') || idStr.startsWith('hat_') || idStr === 'head_default' || idStr === 'body_default') {
        return true;
    }

    return false;
}

let activeInventoryTab = 'general';
window.activeInventoryTab = activeInventoryTab;
let activeInventoryCategory = 'all';

// --- Categoría de un item (catálogo Mongo o arma) ---
function itemCategoryFor(itemId) {
    const c = getCatalogData(itemId);
    if (c && c.category) return String(c.category).toLowerCase();
    if (typeof getWeaponData === 'function' && getWeaponData(itemId)) return 'weapon';
    return 'unknown';
}

// --- Riel de categorías: iconos recortados de items, sin texto ---
function renderInvCategories(items) {
    const list = document.getElementById('inv-cat-list');
    if (!list) return;

    const seen = new Map();
    items.forEach(it => {
        const cat = itemCategoryFor(it.id);
        if (!cat || cat === 'unknown') return;
        if (cat === 'body' || cat === 'head' || cat === 'hat') return;
        if (!seen.has(cat)) seen.set(cat, it.id);
    });

    if (activeInventoryCategory !== 'all' && !seen.has(activeInventoryCategory)) {
        activeInventoryCategory = 'all';
    }

    list.innerHTML = '';

    const makeBtn = (cat, label) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'inv-cat-btn' + (activeInventoryCategory === cat ? ' active' : '');
        btn.dataset.cat = cat;
        btn.title = label || cat;
        return btn;
    };

    // "All" first, as plain text
    const allBtn = makeBtn('all', 'All');
    allBtn.textContent = 'All';
    allBtn.classList.add('is-text');
    allBtn.onclick = () => selectInvCategory('all');
    list.appendChild(allBtn);

    // categories in the same order as the Mongo categories table
    const present = [...seen.keys()];
    const dbOrder = (window.CATEGORIES && typeof window.CATEGORIES === 'object') ? Object.keys(window.CATEGORIES) : [];
    present.sort((a, b) => {
        const ia = dbOrder.indexOf(a);
        const ib = dbOrder.indexOf(b);
        if (ia === -1 && ib === -1) return a.localeCompare(b);
        if (ia === -1) return 1;
        if (ib === -1) return -1;
        return ia - ib;
    });

    present.forEach(cat => {
        const dbCat = window.CATEGORIES && window.CATEGORIES[cat];
        const btn = makeBtn(cat, dbCat && dbCat.displayName);
        const icon = getWeaponIcon(seen.get(cat));
        if (icon) btn.appendChild(icon);
        btn.onclick = () => selectInvCategory(cat);
        list.appendChild(btn);
    });
}

function selectInvCategory(cat) {
    activeInventoryCategory = cat;
    const list = document.getElementById('inv-cat-list');
    if (list) {
        list.querySelectorAll('.inv-cat-btn').forEach(b => {
            b.classList.toggle('active', b.dataset.cat === cat);
        });
    }
    renderInventory();
}

// --- Pestañas del inventario (General / Companions) ---
function initInventoryTabs() {
    const tabs = document.querySelectorAll('.inv-tab-btn');
    if (!tabs.length) return;
    tabs.forEach(btn => {
        btn.addEventListener('click', () => {
            activeInventoryTab = btn.getAttribute('data-tab') || 'general';
            window.activeInventoryTab = activeInventoryTab;
            activeInventoryCategory = 'all';
            tabs.forEach(b => {
                const on = (b === btn);
                b.classList.toggle('active', on);
            });
            renderInventory();
        });
    });
}
initInventoryTabs();

// up / down scroll buttons for the category rail
const invCatListEl = document.getElementById('inv-cat-list');
const invCatUpEl = document.getElementById('inv-cat-up');
const invCatDownEl = document.getElementById('inv-cat-down');
if (invCatUpEl && invCatListEl) {
    invCatUpEl.addEventListener('click', () => invCatListEl.scrollBy({ top: -156, behavior: 'smooth' }));
}
if (invCatDownEl && invCatListEl) {
    invCatDownEl.addEventListener('click', () => invCatListEl.scrollBy({ top: 156, behavior: 'smooth' }));
}

function renderInventory() {
    if (!inventoryGrid) return;
    inventoryGrid.innerHTML = "";

    // --- 1. EL SLOT "EMPTY" PARA DESEQUIPAR / VACIAR MANOS ---
    const noneSlot = document.createElement('div');
    noneSlot.style.width = "100%";
    noneSlot.style.aspectRatio = "1/1";
    noneSlot.style.background = "transparent";
    noneSlot.style.border = "none";
    noneSlot.style.borderRadius = "10px";
    noneSlot.style.display = "flex";
    noneSlot.style.flexDirection = "column";
    noneSlot.style.justifyContent = "center";
    noneSlot.style.alignItems = "center";
    noneSlot.style.cursor = "pointer";
    noneSlot.style.transition = "transform 0.2s ease";
    noneSlot.title = "Vaciar manos / Desequipar";
    noneSlot.innerHTML = "<span style='font-size: 16px; margin-bottom: 2px;'></span><span style='font-size: 9px; font-weight: 900; letter-spacing: 0.5px; color: #fff;'>EMPTY</span>";

    noneSlot.onmouseenter = () => {
        noneSlot.style.transform = "scale(1.04)";
    };
    noneSlot.onmouseleave = () => {
        noneSlot.style.transform = "scale(1)";
    };

    noneSlot.onclick = () => {
        const previousWeapon = player.equippedWeapon;

        // 💾 GUARDAR ESTADO AL VACIAR LAS MANOS
        if (previousWeapon !== "none" && WEAPONS && WEAPONS[previousWeapon] && WEAPONS[previousWeapon].type === 'ranged') {
            player.weaponAmmo[previousWeapon] = player.ammo;
        }

        if (player.hotbar) {
            player.hotbar[equippingSlotIndex] = "none";
        }

        if (player.activeSlot === equippingSlotIndex) {
            player.equippedWeapon = "none";
            if (typeof playItemSound === 'function') playItemSound(previousWeapon, 'equip', 0.5);
        }

        renderHudHotbar();
        if (inventoryModal) inventoryModal.style.display = 'none';
        if (typeof restoreTrayAfterModal === 'function') restoreTrayAfterModal();

        if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(MessagePack.encode({ type: 'update_hotbar', slotIndex: equippingSlotIndex, weaponId: "none" }));
            if (player.activeSlot === equippingSlotIndex) {
                ws.send(MessagePack.encode({ type: 'equip_weapon', weaponId: player.equippedWeapon || 'none' }));
            }
        }
    };

    // --- 2. FILTRAR ITEMS REALES (EXCLUYENDO ROPA, CABEZAS, SOMBREROS) ---
    const rawList = player.inventory || [];
    const validItems = [];

    rawList.forEach(rawItem => {
        if (!rawItem) return;
        const itemId = (typeof rawItem === 'object') ? rawItem.id : rawItem;
        const qty = (typeof rawItem === 'object') ? (rawItem.quantity || 1) : 1;
        if (!itemId || itemId === "none") return;

        // Si es cosmético, se gestiona exclusivamente desde el perfil / armario
        if (isCosmeticItem(itemId)) return;

        // 🐾 Pestañas: General vs Companions
        const _catItem = getCatalogData(itemId);
        const _cat = _catItem && (_catItem.category || '').toLowerCase();
        const _isCompanion = (_cat === 'companion');
        if (activeInventoryTab === 'companions') { if (!_isCompanion) return; }
        else { if (_isCompanion) return; }

        // 🌍 MULTIVERSO: ocultar items que no pertenecen a este planeta
        if (typeof isItemVisibleLocal === 'function') {
            if (!isItemVisibleLocal(itemId)) return;
        } else if (window.MASTER_CATALOG && !window.MASTER_CATALOG[itemId]) {
            // Fallback: si el server ya filtró el catálogo, lo que no está ahí es de otro mundo
            const full = window.FULL_CATALOG && window.FULL_CATALOG[itemId];
            if (full) {
                const cur = (typeof player !== 'undefined' && player && player.currentPlanet) || 'main';
                const ip = full.planetId || 'main';
                if (ip !== 'main' && ip !== cur) return;
            }
        }

        validItems.push({ id: itemId, qty: qty, raw: rawItem });
    });

    // --- 2b. RIEL DE CATEGORÍAS + FILTRO ---
    renderInvCategories(validItems);
    const filteredItems = (activeInventoryCategory === 'all')
        ? validItems
        : validItems.filter(it => itemCategoryFor(it.id) === activeInventoryCategory);

    // EMPTY (clear hands) stays in the unfiltered "All" view
    if (activeInventoryTab !== 'companions' && activeInventoryCategory === 'all') {
        inventoryGrid.appendChild(noneSlot);
    }

    // --- 3. GENERACIÓN DINÁMICA DE CARDS (5x5: EMPTY + 24 slots) ---
    const minSlots = 24;
    const totalSlotsToRender = Math.max(minSlots, filteredItems.length);

    for (let i = 0; i < totalSlotsToRender; i++) {
        const slot = document.createElement('div');
        slot.style.width = "100%";
        slot.style.aspectRatio = "1/1";
        slot.style.borderRadius = "10px";
        slot.style.display = "flex";
        slot.style.justifyContent = "center";
        slot.style.alignItems = "center";
        slot.style.position = "relative";
        slot.style.transition = "all 0.2s ease";
        slot.style.boxSizing = "border-box";

        const itemData = filteredItems[i];

        if (itemData) {
            const itemId = itemData.id;
            const qty = itemData.qty;
            slot.dataset.itemId = itemId; // para que el tutorial del guide lo localice

            slot.style.background = "transparent";
            slot.style.border = "none";
            slot.style.cursor = "pointer";

            // Hover effect
            slot.onmouseenter = () => {
                slot.style.transform = "scale(1.04)";
            };
            slot.onmouseleave = () => {
                slot.style.transform = "scale(1)";
            };

            // Ícono pixel-art unificado (idéntico y perfectamente alineado como en el hotbar y ranuras)
            const iconElement = getWeaponIcon(itemId);
            if (iconElement) {
                iconElement.style.transform = "scale(1.15)";
                slot.appendChild(iconElement);
            }

            // Indicador de la ranura que se está equipando (solo esa)
            const isInSelectedSlot = !!(player.hotbar && player.hotbar[equippingSlotIndex] === itemId);
            if (isInSelectedSlot) {
                const equipBadge = document.createElement('div');
                equipBadge.style.position = 'absolute';
                equipBadge.style.top = '3px';
                equipBadge.style.left = '3px';
                equipBadge.style.background = 'rgba(0, 0, 0, 0.85)';
                equipBadge.style.color = '#fff';
                equipBadge.style.fontSize = '10px';
                equipBadge.style.fontWeight = 'bold';
                equipBadge.style.padding = '2px 5px';
                equipBadge.style.borderRadius = '5px';
                equipBadge.style.border = 'none';
                equipBadge.innerText = `E${equippingSlotIndex + 1}`;
                slot.appendChild(equipBadge);
            }

            // Badge de Cantidad (x2, x3, etc.)
            if (qty > 1) {
                const badge = document.createElement('div');
                badge.style.position = 'absolute';
                badge.style.bottom = '3px';
                badge.style.right = '3px';
                badge.style.background = 'rgba(0, 0, 0, 0.85)';
                badge.style.color = '#fff';
                badge.style.fontSize = '10px';
                badge.style.padding = '2px 5px';
                badge.style.borderRadius = '5px';
                badge.style.fontWeight = 'bold';
                badge.style.border = 'none';
                badge.innerText = `x${qty}`;
                slot.appendChild(badge);
            }

            // Abrir Inspector
            slot.onclick = () => {
                openItemInspector(itemId, qty);
            };

            const isWeapon = getWeaponData(itemId);
            const catalogItem = getCatalogData(itemId);
            const itemName = (isWeapon && isWeapon.name) || (catalogItem && catalogItem.name) || itemId;
            slot.title = `${itemName} (x${qty})`;

        } else {
            // Slot vacío (placeholder de cuadrícula)
            slot.style.background = "transparent";
            slot.style.border = "none";
            slot.style.cursor = "default";
        }

        inventoryGrid.appendChild(slot);
    }
}

// =========================================================
// 🔍 SISTEMA DE INSPECCIÓN DE OBJETOS
// =========================================================

// On desktop the inspector docks to the right of the inventory; on phones it
// replaces it (inventory hidden, restored when the inspector closes).
const DETAIL_SIDE_BREAKPOINT = 1250;
let detailReturnToInventory = false;

function isPhoneDetailLayout() {
    return window.innerWidth <= DETAIL_SIDE_BREAKPOINT;
}

function layoutItemDetail() {
    const modal = document.getElementById('item-detail-modal');
    const card = document.getElementById('item-detail-card');
    const invModal = document.getElementById('inventory-modal');
    const invCard = document.getElementById('inventory-card');
    if (!modal || !card) return;

    const invVisible = !!(invModal && invModal.style.display === 'flex');

    if (!isPhoneDetailLayout() && invVisible && invCard) {
        const ir = invCard.getBoundingClientRect();
        const gap = 12;
        // invisible, click-through overlay: the inventory stays usable
        modal.style.background = 'transparent';
        modal.style.backdropFilter = 'none';
        modal.style.webkitBackdropFilter = 'none';
        modal.style.pointerEvents = 'none';
        modal.style.justifyContent = 'flex-start';
        modal.style.alignItems = 'flex-start';
        // dock the card to the right of the inventory, aligned with its roof
        card.style.position = 'fixed';
        card.style.top = Math.round(ir.top) + 'px';
        card.style.left = Math.round(Math.min(ir.right + gap, window.innerWidth - 362)) + 'px';
        card.style.margin = '0';
        card.style.maxHeight = Math.max(220, Math.round(Math.min(ir.height, window.innerHeight - ir.top - 12))) + 'px';
        card.style.overflowY = 'auto';
        card.style.pointerEvents = 'auto';
    } else {
        // centred overlay (phones, or no inventory behind it) — no dim/blur
        modal.style.background = 'transparent';
        modal.style.backdropFilter = 'none';
        modal.style.webkitBackdropFilter = 'none';
        modal.style.pointerEvents = 'auto';
        modal.style.justifyContent = 'center';
        modal.style.alignItems = 'center';
        card.style.position = '';
        card.style.top = '';
        card.style.left = '';
        card.style.margin = '';
        card.style.maxHeight = '';
        card.style.overflowY = '';
        card.style.pointerEvents = '';
    }
}

function closeItemDetail(restoreInventory) {
    const modal = document.getElementById('item-detail-modal');
    if (modal) modal.style.display = 'none';
    const inv = document.getElementById('inventory-modal');
    if (restoreInventory !== false && detailReturnToInventory && inv) {
        inv.style.display = 'flex';
    }
    detailReturnToInventory = false;
}

window.addEventListener('resize', () => {
    const modal = document.getElementById('item-detail-modal');
    if (modal && modal.style.display === 'flex') layoutItemDetail();
});

function openItemInspector(itemId, quantity) {
    currentInspectingItemId = itemId;
    const modal = document.getElementById('item-detail-modal');
    const title = document.getElementById('item-detail-name');
    const qtyTxt = document.getElementById('item-detail-qty');
    const statsBox = document.getElementById('item-detail-stats');
    const btnEquip = document.getElementById('btn-equip-item');
    const btnQuickSwap = document.getElementById('btn-quickswap-item');
    const canvas = document.getElementById('item-detail-canvas');
    if (!modal || !title || !statsBox || !btnEquip || !canvas) return;

    const usePixiIcon = !!window.AargonPixiIcons;
    const ctx = usePixiIcon ? null : canvas.getContext('2d');

    // 🛑 LIMPIEZA INICIAL DE SEGURIDAD
    if (usePixiIcon) {
        window.AargonPixiIcons.setVisible(canvas, false);
    } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    title.innerText = (typeof t === 'function') ? t('inv.loading') : "Cargando...";
    statsBox.innerHTML = "";
    btnEquip.style.display = 'none';
    btnEquip.disabled = false;
        if (qtyTxt) qtyTxt.innerText = `x${quantity}`;

    const isWeapon = getWeaponData(itemId);
    const catalogItem = getCatalogData(itemId);

    if (isWeapon || (catalogItem && catalogItem.category === 'mount')) {
        const w = isWeapon || catalogItem;
        title.innerText = w.name || itemId;
        title.style.color = '#e74c3c';

        let typeIcon = w.type === 'ranged' ? 'Ranged' : (w.category === 'mount' ? 'Montura' : 'Melee');

        // Plain text stats (no pills / boxes)
        statsBox.innerHTML = `
            <div style="display: flex; justify-content: center; gap: 12px; flex-wrap: wrap; font-size: 11px;">
                <span style="color: #aaa;"><b>${typeIcon}</b></span>
                <span style="color: #e74c3c;"><b>${w.damage || 0} DMG</b></span>
                <span style="color: #f39c12;"><b>${w.speed || w.fireRate || 1} SPD</b></span>
            </div>
        `;

        btnEquip.style.display = 'block';
        btnEquip.innerText = (player.equippedWeapon === itemId)
            ? ((typeof t === 'function') ? t('inv.equippedWeapon') : "Equipada")
            : ((typeof t === 'function') ? t('inv.equipWeapon') : "Equipar");
        if (player.equippedWeapon === itemId) btnEquip.disabled = true;

        if (btnQuickSwap) {
            btnQuickSwap.style.display = 'block';
            if (player.quickSwaps && player.quickSwaps.includes(itemId)) {
                btnQuickSwap.innerText = (typeof t === 'function') ? t('inv.inHotkey') : "En Hotkey";
                                            } else {
                btnQuickSwap.innerText = (typeof t === 'function') ? t('inv.addHotkey') : "Add to Hotkey";
                                            }
        }

        const wsImg = getItemSprite(itemId, isWeapon);
        const frameW = 48;
        const frameH = 64;

        canvas.width = 64;
        canvas.height = 64;
        canvas.style.width = "96px";
        canvas.style.height = "96px";
        canvas.style.objectFit = "contain";
        canvas.style.imageRendering = "pixelated";

        const drawWeaponInspector = () => {
            const sprite = getItemSprite(itemId, isWeapon);
            if (!sprite || !sprite.complete || sprite.naturalWidth === 0) return;

            let srcY = 0;
            let destX = 8;
            let destY = -8;

            if (w.type === 'ranged') {
                srcY = frameH;
                destX = 15;
                destY = -2;
            }

            if (usePixiIcon) {
                window.AargonPixiIcons.set(canvas, {
                    img: sprite,
                    sx: 0,
                    sy: srcY,
                    sw: frameW,
                    sh: frameH,
                    targetW: canvas.width,
                    targetH: canvas.height,
                    x: destX,
                    y: destY,
                    w: frameW,
                    h: frameH
                }, true);
                return;
            }

            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(sprite, 0, srcY, frameW, frameH, destX, destY, frameW, frameH);
        };

        if (wsImg) {
            if (wsImg.complete && wsImg.naturalWidth > 0) {
                drawWeaponInspector();
                setTimeout(drawWeaponInspector, 0);
            } else {
                wsImg.addEventListener('load', () => { drawWeaponInspector(); }, { once: true });
            }
        }
    }
    // 📦 INSPECTOR UNIVERSAL PARA CUALQUIER OTRO OBJETO
    else if (catalogItem) {
        if (btnQuickSwap) btnQuickSwap.style.display = 'none';

        const item = catalogItem;

        title.innerText = item.name || itemId;
        title.style.color = '#00d2d3';

        let loreText = window.CATEGORIES && window.CATEGORIES[item.category] ? window.CATEGORIES[item.category].description : "Un objeto misterioso de este mundo.";
        const catColor = window.CATEGORIES && window.CATEGORIES[item.category] ? window.CATEGORIES[item.category].color : "#f39c12";
        const catName = window.CATEGORIES && window.CATEGORIES[item.category] ? window.CATEGORIES[item.category].displayName : item.category;


        const itemValue = item.value || item.price || 0;
        
        // MOUNT & COSMETICS EQUIP LOGIC
        if (['mount', 'head', 'body', 'hat', 'companion'].includes(item.category)) {
            const isEquipped = (item.category === 'companion')
                ? (Array.isArray(player.companions) && player.companions.includes(itemId))
                : (player.equipped && player.equipped[item.category] === itemId);
            btnEquip.style.display = 'block';
            btnEquip.innerText = isEquipped
                ? ((typeof t === 'function') ? t('inv.equipped') : "Equipado")
                : ((typeof t === 'function') ? t('inv.equip') : "Equipar");
            btnEquip.disabled = isEquipped;
        }

        statsBox.innerHTML = `
            <div style="display: flex; justify-content: center; gap: 12px; flex-wrap: wrap; margin-bottom: 10px; font-size: 11px;">
                <span style="color: #f39c12; text-transform: uppercase;"><b>${item.category || 'Item'}</b></span>
                <span style="color: #2ecc71;">Value: <b>${itemValue} 🪙</b></span>
            </div>
            <div style="color:#95a5a6; font-size: 11px; font-style: italic; line-height: 1.3;">"${loreText}"</div>
        `;

        const img = getItemSprite(itemId, false);
        canvas.width = 64;
        canvas.height = 64;
        canvas.style.width = "auto";
        canvas.style.height = "96px";
        canvas.style.objectFit = "contain";

        const drawCatInspector = () => {
            const sprite = getItemSprite(itemId, false);
            if (!sprite || !sprite.complete || sprite.naturalWidth === 0) return;

            let drawSx = item.drawConfig?.sx ?? item.sx ?? 0;
              let drawSy = item.drawConfig?.sy ?? item.sy ?? 0;
              let frameSize = 16;
              let isMnt = (item.category === 'mount') || (sprite.naturalWidth === 384 && sprite.naturalHeight === 384);
              if (isMnt) {
                  frameSize = 96;
                  drawSx = 0;
                  drawSy = 0;
              }

              if (usePixiIcon) {
                  window.AargonPixiIcons.set(canvas, {
                      img: sprite,
                      sx: drawSx,
                      sy: drawSy,
                      sw: frameSize,
                      sh: frameSize,
                      targetW: canvas.width,
                      targetH: canvas.height,
                      x: 0,
                      y: 0,
                      w: 64,
                      h: 64
                  }, true);
                  return;
              }

              ctx.clearRect(0, 0, canvas.width, canvas.height);
              ctx.imageSmoothingEnabled = false;
              ctx.drawImage(sprite, drawSx, drawSy, frameSize, frameSize, 0, 0, 64, 64);
        };

        if (img) {
            if (img.complete && img.naturalWidth > 0) {
                drawCatInspector();
                setTimeout(drawCatInspector, 0);
            } else {
                img.addEventListener('load', () => { drawCatInspector(); }, { once: true });
            }
        }
    } else {
        if (btnQuickSwap) btnQuickSwap.style.display = 'none';
        title.innerText = (typeof t === 'function') ? t('inv.unknown') : "Objeto Desconocido";
        statsBox.innerHTML = `<div style="color:orange;">ID: ${itemId}<br>${(typeof t === 'function') ? t('inv.notFound') : 'No se encontró en la base de datos local.'}</div>`;
    }

    // Phones: the inspector replaces the inventory; desktops keep both.
    const invModalForDetail = document.getElementById('inventory-modal');
    if (invModalForDetail) {
        detailReturnToInventory = invModalForDetail.style.display === 'flex';
        if (isPhoneDetailLayout()) invModalForDetail.style.display = 'none';
    }
    modal.style.display = 'flex';
    layoutItemDetail();
}

// Eventos de los Botones del Inspector
const btnCloseItemDetail = document.getElementById('btn-close-item-detail');
if (btnCloseItemDetail) {
    btnCloseItemDetail.onclick = () => {
        closeItemDetail(true);
    };
}

// --- EL BOTÓN VERDE DEL INSPECTOR AHORA SE CONECTA A TU HOTBAR ---
const btnEquipItem = document.getElementById('btn-equip-item');
if (btnEquipItem) {
    btnEquipItem.onclick = () => {
        if (ws && ws.readyState === WebSocket.OPEN && currentInspectingItemId) {
            
            // Re-evaluar si es arma o cosm�tico
            const isWeapon = getWeaponData(currentInspectingItemId);
            const catalogItem = getCatalogData(currentInspectingItemId);

            // 🐾/🧢 Cosmético (head/body/hat/mount/companion): equipar por categoría
            const _cat = catalogItem && (catalogItem.category || '').toLowerCase();
            if (!isWeapon && ['head', 'body', 'hat', 'mount', 'companion'].includes(_cat)) {
                if (!player.equipped) player.equipped = {};
                if (_cat !== 'companion') player.equipped[_cat] = currentInspectingItemId; // el compañero lo confirma el server (companion_update)
                ws.send(MessagePack.encode({ type: 'equip_cosmetic', itemId: currentInspectingItemId, category: _cat }));
                const _m = document.getElementById('item-detail-modal');
                if (_m) _m.style.display = 'none';
                if (inventoryModal) inventoryModal.style.display = 'none';
                if (typeof restoreTrayAfterModal === 'function') restoreTrayAfterModal();
                return;
            }
            
            // 1. Asignar el arma a tu Hotbar activo
            if (player.hotbar) {
                player.hotbar[equippingSlotIndex] = currentInspectingItemId;
            }
            if (player.activeSlot === equippingSlotIndex) {
                player.equippedWeapon = currentInspectingItemId;
            }

            // 2. Actualizar la interfaz (El HUD de abajo)
            renderHudHotbar();

            // 3. Avisar al servidor del cambio
            ws.send(MessagePack.encode({
                type: 'update_hotbar',
                slotIndex: equippingSlotIndex,
                weaponId: currentInspectingItemId
            }));
            if (player.activeSlot === equippingSlotIndex) {
                ws.send(MessagePack.encode({ type: 'equip_weapon', weaponId: currentInspectingItemId }));
            }

            // 4. Cerrar ambos menús (El inspector flotante y la cuadrícula grande)
            const modal = document.getElementById('item-detail-modal');
            if (modal) modal.style.display = 'none';
            if (inventoryModal) inventoryModal.style.display = 'none';
            if (typeof restoreTrayAfterModal === 'function') restoreTrayAfterModal();
        }
    };
}

function renderHudHotbar() {
    for (let i = 0; i < 3; i++) {
        const slot = document.getElementById('hud-slot-' + i);
        if (!slot) continue;
        slot.innerHTML = "";

        // --- THE FIX: Only glow if Active AND a weapon is equipped ---
        if (player.activeSlot === i && player.equippedWeapon !== "none") {
            // plain: no colour and no glow, just a brighter outline
            slot.style.border = "2px solid rgba(255, 255, 255, 0.55)";
            slot.style.boxShadow = "none";
        } else {
            slot.style.border = "2px solid rgba(255, 255, 255, 0.2)";
            slot.style.boxShadow = "none";
        }

        // --- HUD DINÁMICO ---
        const hudItem = player.hotbar ? player.hotbar[i] : "none";
        if (hudItem && hudItem !== "none") {
            const iconElement = getWeaponIcon(hudItem);
            if (iconElement) {
                iconElement.style.transform = "scale(1.3)";
                iconElement.style.opacity = (player.activeSlot === i && player.equippedWeapon === "none") ? "0.3" : "1";
                slot.appendChild(iconElement);
            }
        }

        // 👆 LA MAGIA MULTI-TOUCH
        slot.onpointerdown = (e) => {
            if (e) e.preventDefault();

            const qsMenu = document.getElementById('quickswap-menu');
            if (qsMenu && qsMenu.style.display !== 'none') {
                qsMenu.style.display = 'none';
            }

            // 🔊 Memorize what we are holding BEFORE we change it
            const previousWeapon = player.equippedWeapon;

            // 💾 GUARDAR EL ESTADO DE LAS BALAS ANTES DE GUARDAR EL ARMA
            if (previousWeapon !== "none" && WEAPONS && WEAPONS[previousWeapon] && WEAPONS[previousWeapon].type === 'ranged') {
                player.weaponAmmo[previousWeapon] = player.ammo;
            }

            if (player.activeSlot === i) {
                player.equippedWeapon = (player.equippedWeapon === "none") ? ((player.hotbar && player.hotbar[i]) || "none") : "none";
            } else {
                player.activeSlot = i;
                player.equippedWeapon = (player.hotbar && player.hotbar[i]) || "none";
            }

            const soundToPlay = player.equippedWeapon !== "none" ? player.equippedWeapon : previousWeapon;
            if (typeof playItemSound === 'function') playItemSound(soundToPlay, 'equip', 0.5);

            if (player.reloadTimeout) clearTimeout(player.reloadTimeout);

            const stats = WEAPONS ? WEAPONS[player.equippedWeapon] : null;
            if (stats) {
                if (stats.type === 'melee') {
                    player.ammo = Infinity;
                    player.isReloading = false;
                } else {
                    // 💾 CARGAR EL ESTADO DE LAS BALAS
                    if (!player.weaponAmmo) player.weaponAmmo = {};
                    if (player.weaponAmmo[player.equippedWeapon] === undefined) {
                        player.weaponAmmo[player.equippedWeapon] = stats.magSize;
                    }
                    player.ammo = player.weaponAmmo[player.equippedWeapon];

                    // Solo recargamos si el arma se guardó vacía
                    if (player.ammo <= 0) {
                        player.isReloading = true;
                        if (typeof playItemSound === 'function') playItemSound(player.equippedWeapon, 'reload', 0.6);
                        player.reloadTimeout = setTimeout(() => {
                            player.ammo = stats.magSize;
                            if (ws && ws.readyState === WebSocket.OPEN) {
                                ws.send(MessagePack.encode({ type: 'reload_weapon', weaponId: player.equippedWeapon }));
                            }
                            player.weaponAmmo[player.equippedWeapon] = stats.magSize;
                            player.isReloading = false;
                        }, stats.reloadTime);
                    } else {
                        player.isReloading = false;
                    }
                }
            } else {
                player.ammo = 0;
                player.isReloading = false;
            }

            renderHudHotbar();

            if (ws && ws.readyState === WebSocket.OPEN) {
                ws.send(MessagePack.encode({ type: 'equip_weapon', weaponId: player.equippedWeapon }));
            }
        };
    }
}

// Global exports & initialization
window.renderHudHotbar = renderHudHotbar;
window.renderInventory = renderInventory;
window.renderEquipModal = renderEquipModal;
window.openItemInspector = openItemInspector;
window.getWeaponIcon = getWeaponIcon;
window.getWeaponData = getWeaponData;
window.getCatalogData = getCatalogData;
window.getItemSprite = getItemSprite;

setTimeout(() => {
    if (typeof renderHudHotbar === 'function') renderHudHotbar();
}, 200);