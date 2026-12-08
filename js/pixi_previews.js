// =========================================================
// AARGON PIXI PREVIEWS
// Modal previews rendered with PixiJS. The Canvas2D implementations remain
// as fallback when Pixi is disabled or a preview fails.
// =========================================================
(function () {
    'use strict';

    var flag = window.AargonRenderer;
    if (!flag || !flag.isPixi) return;

    var PIXI = null;

    var shopApp = null;
    var shopReady = false;
    var shopFailed = false;
    var shopLoading = false;
    var bodySprite = null;
    var headSprite = null;
    var hatSprite = null;
    var weaponPivot = null;
    var weaponSprite = null;
    var handPivot = null;
    var handInner = null;
    var handSprite = null;
    var bulletGraphics = null;
    var wardrobeApps = new Map();
    var wardrobeFailures = new Set();
    var profileApp = null;
    var profileReady = false;
    var profileFailed = false;
    var profileLoading = false;
    var profileBody = null;
    var profileHead = null;
    var profileHat = null;
    var profileHeadApp = null;
    var profileHeadReady = false;
    var profileHeadFailed = false;
    var profileHeadLoading = false;
    var profileHeadSprite = null;
    var textureCache = new WeakMap();

    // Destroying an Application with removeView=true makes Pixi call
    // `or.release()`, which destroys the global batch pool shared by every
    // renderer (including the world). The world then crashes on its next
    // render. Keep removeView=false so only this app's resources are freed.
    function destroyApp(app) {
        if (!app) return null;
        var canvas = null;
        try { canvas = app.canvas; } catch (e) { canvas = null; }
        try {
            app.destroy(false, { children: true, texture: false, textureSource: false });
        } catch (e) {
            console.warn('[AargonPixiPreviews] dispose failed:', e && e.message ? e.message : e);
        }
        return canvas;
    }

    // A destroyed WebGL canvas is not safe to initialise again. Replacing the
    // element keeps the same id/classes/size while giving Pixi a clean canvas.
    function freshCanvas(oldCanvas) {
        if (!oldCanvas || !oldCanvas.parentNode) return oldCanvas;
        var fresh = oldCanvas.cloneNode(false);
        oldCanvas.parentNode.replaceChild(fresh, oldCanvas);
        return fresh;
    }

    function getFrameTexture(img, sx, sy, sw, sh) {
        if (!img || !img.complete || !img.naturalWidth) return null;
        var cache = textureCache.get(img);
        if (!cache) {
            cache = new Map();
            textureCache.set(img, cache);
        }
        var key = sx + ',' + sy + ',' + sw + ',' + sh;
        var texture = cache.get(key);
        if (!texture) {
            var base = PIXI.Texture.from(img);
            base.source.scaleMode = 'nearest';
            texture = new PIXI.Texture({
                source: base.source,
                frame: new PIXI.Rectangle(sx, sy, sw, sh)
            });
            cache.set(key, texture);
        }
        return texture;
    }

    function parseColor(css, fallback) {
        if (typeof css === 'number') return css;
        var text = String(css || '').trim().toLowerCase();
        if (!text) return fallback;
        if (text.charAt(0) === '#') {
            var hex = text.slice(1);
            if (hex.length === 3) {
                hex = hex.charAt(0) + hex.charAt(0) + hex.charAt(1) + hex.charAt(1) + hex.charAt(2) + hex.charAt(2);
            }
            if (hex.length === 6) {
                var value = parseInt(hex, 16);
                if (isFinite(value)) return value;
            }
        }
        var match = text.match(/^rgba?\(([^)]+)\)$/);
        if (match) {
            var parts = match[1].split(',').map(function (p) { return Number(p.trim()); });
            if (parts.length >= 3) {
                return ((parts[0] & 255) << 16) | ((parts[1] & 255) << 8) | (parts[2] & 255);
            }
        }
        return fallback;
    }

    async function initShopPreview() {
        if (shopReady || shopFailed || shopLoading) return;
        if (!window.PIXI) return;

        shopLoading = true;
        var app = null;
        try {
            PIXI = window.PIXI;
            var canvas = document.getElementById('shop-player-preview');
            if (!canvas) throw new Error('shop-player-preview not found');

            app = new PIXI.Application();
            shopApp = app;
            await app.init({
                canvas: canvas,
                width: canvas.width || 200,
                height: canvas.height || 300,
                backgroundAlpha: 0,
                antialias: false,
                autoDensity: false,
                resolution: 1,
                powerPreference: 'low-power',
                preference: 'webgl',
                autoStart: false,
                sharedTicker: false,
                resizeTo: null
            });
            if (shopApp !== app) { destroyApp(app); return; }

            bodySprite = new PIXI.Sprite();
            headSprite = new PIXI.Sprite();
            hatSprite = new PIXI.Sprite();
            weaponPivot = new PIXI.Container();
            weaponSprite = new PIXI.Sprite();
            weaponSprite.anchor.set(0.5);
            weaponPivot.addChild(weaponSprite);
            handPivot = new PIXI.Container();
            handInner = new PIXI.Container();
            handSprite = new PIXI.Sprite();
            handSprite.anchor.set(0.5);
            handInner.addChild(handSprite);
            handPivot.addChild(handInner);
            bulletGraphics = new PIXI.Graphics();

            bodySprite.visible = false;
            headSprite.visible = false;
            hatSprite.visible = false;
            weaponPivot.visible = false;
            handPivot.visible = false;

            shopApp.stage.addChild(bodySprite, headSprite, hatSprite, weaponPivot, handPivot, bulletGraphics);
            shopReady = true;
            console.info('[AargonPixiPreviews] shop ready');
        } catch (e) {
            if (shopApp === app) {
                shopFailed = true;
                shopApp = null;
                console.warn('[AargonPixiPreviews] shop failed, Canvas2D fallback:', e && e.message ? e.message : e);
            } else if (app) {
                destroyApp(app);
            }
        } finally {
            shopLoading = false;
        }
    }

    function drawShopPreview() {
        if (!shopReady && !shopFailed && !shopLoading) {
            initShopPreview();
            return false;
        }
        if (!shopReady || !shopApp) return false;

        var canvas = shopApp.canvas;
        var centerX = canvas.width / 2;
        var centerY = canvas.height / 2;
        var previewZoom = 3;
        var dir = shopPreviewFacingRow;

        var catalogData = window.MASTER_CATALOG ? window.MASTER_CATALOG[currentShopItemId] : null;
        var weaponData = weaponsDB[currentShopItemId] || WEAPONS[currentShopItemId];
        var itemData = weaponData || catalogData || {};
        var category = itemData.category || (weaponData ? 'weapon' : 'unknown');
        var isWeapon = (category === 'weapon' || weaponData !== undefined);
        var isClothing = !isWeapon;

        var stateKey = isWeapon ? 'walk_armed' : 'walk_unarmed';
        var baseRow = SKELETON_DATA.states[stateKey] !== undefined
            ? SKELETON_DATA.states[stateKey]
            : (isWeapon ? 4 : 8);
        var maxFrames = isWeapon ? 6 : 8;

        shopAnimFrame = (shopAnimFrame + 0.1) % maxFrames;
        var frameX = Math.floor(shopAnimFrame);

        var eq = player.equipped || { head: 'head_default', body: 'body_default', hat: 'none' };
        var safeSprites = window.loadedItemSprites || {};
        var previewBodyId = (category === 'body') ? currentShopItemId : eq.body;
        var previewHeadId = (category === 'head') ? currentShopItemId : eq.head;
        var previewHatId = (category === 'hat') ? currentShopItemId : eq.hat;

        var defaultBody = (typeof bodyImg !== 'undefined') ? bodyImg : window.bodyImg;
        var defaultHead = (typeof headImg !== 'undefined') ? headImg : window.headImg;
        var dynBody = safeSprites[previewBodyId] || defaultBody;
        var dynHead = safeSprites[previewHeadId] || defaultHead;
        var dynHat = safeSprites[previewHatId];

        var bW = (typeof FRAME_WIDTH !== 'undefined') ? FRAME_WIDTH : 48;
        var bH = (typeof FRAME_HEIGHT !== 'undefined') ? FRAME_HEIGHT : 64;
        var offsetX = centerX - ((bW / 2) * previewZoom);
        var offsetY = centerY - ((bH / 2) * previewZoom);

        var fKey = stateKey + '_' + dir + '_' + frameX;
        var rawAnchors = SKELETON_DATA.anchors[fKey] || {};
        var headAnc = rawAnchors.head || [0, 0];
        var handAnc = rawAnchors.handR || [12, 12];
        var handX = centerX + (handAnc[0] * previewZoom);
        var handY = centerY + (handAnc[1] * previewZoom);

        var WOBBLE_PATTERN = [0, 1, 0, -1, 0, 1, 0, -1];
        var wobbleY = isClothing ? (WOBBLE_PATTERN[frameX % 8] || 0) : 0;
        var headX = offsetX + (headAnc[0] * previewZoom);
        var headY = offsetY + ((headAnc[1] + wobbleY) * previewZoom);

        var bodyTexture = getFrameTexture(dynBody, frameX * bW, (baseRow + dir) * bH, bW, bH);
        if (bodyTexture) {
            bodySprite.texture = bodyTexture;
            bodySprite.visible = true;
            bodySprite.position.set(offsetX, offsetY);
            bodySprite.width = bW * previewZoom;
            bodySprite.height = bH * previewZoom;
        } else {
            bodySprite.visible = false;
        }

        var headFrameH = dynHead && dynHead.height ? dynHead.height / 4 : 0;
        var headTexture = headFrameH
            ? getFrameTexture(dynHead, 0, dir * headFrameH, bW, headFrameH)
            : null;
        if (headTexture) {
            headSprite.texture = headTexture;
            headSprite.visible = true;
            headSprite.position.set(headX, headY);
            headSprite.width = bW * previewZoom;
            headSprite.height = headFrameH * previewZoom;
        } else {
            headSprite.visible = false;
        }

        var hatFrameH = dynHat && dynHat.height ? dynHat.height / 4 : 0;
        var hatTexture = hatFrameH
            ? getFrameTexture(dynHat, 0, dir * hatFrameH, bW, hatFrameH)
            : null;
        if (hatTexture) {
            hatSprite.texture = hatTexture;
            hatSprite.visible = true;
            hatSprite.position.set(headX, headY);
            hatSprite.width = bW * previewZoom;
            hatSprite.height = hatFrameH * previewZoom;
        } else {
            hatSprite.visible = false;
        }

        if (isWeapon) {
            var wData = weaponData || {};
            var wSprite = loadedWeaponSprites[currentShopItemId];
            var now = Date.now();
            if (now - lastShopShotTime > 1500) {
                lastShopShotTime = now;
                shopShotTimer = { x: 0, y: 0, alpha: 1.0 };
            }

            if (wSprite && wSprite.complete && dir !== 3) {
                var gW = 48;
                var gH = 64;
                var d = wData.dirStats ? (wData.dirStats[dir] || wData.dirStats[0] || {}) : {};
                var aimAngle = 0;
                var dirM = 1;
                if (wData.type !== 'ranged') {
                    if (dir === 0) aimAngle = Math.PI / 2;
                    else if (dir === 1) { aimAngle = Math.PI; dirM = -1; }
                    else if (dir === 3) { aimAngle = -Math.PI / 2; dirM = -1; }
                }
                var totalWeaponRot = aimAngle + ((d.wRot || 0) * dirM * Math.PI / 180);
                var pivotX = (wData.pivotX || 0) * previewZoom;
                var pivotY = (wData.pivotY || 0) * previewZoom;
                var weaponTexture = getFrameTexture(wSprite, 0, dir * gH, gW, gH);

                if (weaponTexture) {
                    weaponSprite.texture = weaponTexture;
                    weaponSprite.width = gW * previewZoom;
                    weaponSprite.height = gH * previewZoom;
                    weaponSprite.position.set(-pivotX, -pivotY);
                    weaponPivot.position.set(
                        handX + ((d.wX || 0) * previewZoom),
                        handY + ((d.wY || 0) * previewZoom)
                    );
                    weaponPivot.rotation = totalWeaponRot;
                    weaponPivot.visible = true;
                } else {
                    weaponPivot.visible = false;
                }

                if (dynBody && dynBody.complete) {
                    var handTexture = getFrameTexture(
                        dynBody,
                        (d.tX !== undefined ? d.tX : 13) * 16,
                        (d.tY || 0) * 16,
                        16, 16
                    );
                    if (handTexture) {
                        handSprite.texture = handTexture;
                        handSprite.width = 16 * previewZoom;
                        handSprite.height = 16 * previewZoom;
                        handInner.position.set((d.hX || 0) * previewZoom, (d.hY || 0) * previewZoom);
                        handInner.rotation = (d.hRot || 0) * Math.PI / 180;
                        handPivot.position.set(
                            handX + ((d.wX || 0) * previewZoom),
                            handY + ((d.wY || 0) * previewZoom)
                        );
                        handPivot.rotation = totalWeaponRot;
                        handPivot.visible = true;
                    } else {
                        handPivot.visible = false;
                    }
                } else {
                    handPivot.visible = false;
                }
            } else {
                weaponPivot.visible = false;
                handPivot.visible = false;
            }

            if (bulletGraphics) bulletGraphics.clear();
            if (shopShotTimer && wData.type === 'ranged' && bulletGraphics) {
                var mX = d.hitX || 0;
                var mY = d.hitY || 0;
                var bX = centerX + (mX * previewZoom);
                var bY = centerY + (mY * previewZoom) - (5 * previewZoom);
                var bVel = 8;
                var bSize = 6;
                var bx = 0, by = 0, bw = 0, bh = 0;
                if (dir === 0) {
                    shopShotTimer.y += bVel;
                    bx = bX - bSize / 2; by = bY + shopShotTimer.y; bw = bSize; bh = bSize * 2;
                } else if (dir === 1) {
                    shopShotTimer.x -= bVel;
                    bx = bX + shopShotTimer.x - bSize * 2; by = bY - bSize / 2; bw = bSize * 2; bh = bSize;
                } else if (dir === 2) {
                    shopShotTimer.x += bVel;
                    bx = bX + shopShotTimer.x; by = bY - bSize / 2; bw = bSize * 2; bh = bSize;
                }

                if (bw > 0 && bh > 0) {
                    var bulletColor = parseColor(wData.color, 0xf1c40f);
                    var bulletAlpha = Math.max(0, shopShotTimer.alpha);
                    bulletGraphics
                        .rect(bx - 2, by - 2, bw + 4, bh + 4)
                        .fill({ color: bulletColor, alpha: bulletAlpha * 0.2 });
                    bulletGraphics
                        .rect(bx, by, bw, bh)
                        .fill({ color: bulletColor, alpha: bulletAlpha });
                }
                shopShotTimer.alpha -= 0.05;
                if (shopShotTimer.alpha <= 0) shopShotTimer = null;
            }
        } else {
            weaponPivot.visible = false;
            handPivot.visible = false;
            if (bulletGraphics) bulletGraphics.clear();
        }

        shopApp.renderer.render(shopApp.stage);
        return true;
    }

    async function initWardrobeApp(rec) {
        var app = null;
        try {
            PIXI = window.PIXI;
            var canvas = rec.canvas;
            app = new PIXI.Application();
            rec.app = app;
            await app.init({
                canvas: canvas,
                width: canvas.width || 96,
                height: canvas.height || 128,
                backgroundAlpha: 0,
                antialias: false,
                autoDensity: false,
                resolution: 1,
                powerPreference: 'low-power',
                preference: 'webgl',
                autoStart: false,
                sharedTicker: false,
                resizeTo: null
            });
            if (rec.disposed || rec.app !== app) { destroyApp(app); return; }

            var body = new PIXI.Sprite();
            var head = new PIXI.Sprite();
            var hat = new PIXI.Sprite();
            app.stage.addChild(body, head, hat);

            rec.body = body;
            rec.head = head;
            rec.hat = hat;
            rec.loading = false;
            if (rec.pending) {
                drawWardrobePreview(
                    rec.canvas,
                    rec.pending.headId,
                    rec.pending.bodyId,
                    rec.pending.hatId,
                    rec.pending.dir
                );
            }
        } catch (e) {
            if (rec.disposed || (app && rec.app !== app)) {
                if (app) destroyApp(app);
                return;
            }
            rec.failed = true;
            rec.loading = false;
            if (rec.canvas && rec.canvas.id) wardrobeFailures.add(rec.canvas.id);
            console.warn('[AargonPixiPreviews] wardrobe failed, Canvas2D fallback:', e && e.message ? e.message : e);
        }
    }

    function drawWardrobePreview(canvas, headId, bodyId, hatId, dir) {
        if (!canvas || !canvas.id) return false;
        if (wardrobeFailures.has(canvas.id)) return false;

        var rec = wardrobeApps.get(canvas.id);
        if (!rec) {
            rec = {
                canvas: canvas,
                app: null,
                body: null,
                head: null,
                hat: null,
                loading: true,
                failed: false,
                pending: { headId: headId, bodyId: bodyId, hatId: hatId, dir: dir }
            };
            wardrobeApps.set(canvas.id, rec);
            initWardrobeApp(rec);
            return false;
        }
        if (rec.loading) {
            rec.pending = { headId: headId, bodyId: bodyId, hatId: hatId, dir: dir };
            return false;
        }
        if (rec.failed || !rec.app) return false;

        var frameW = 48;
        var frameH = 64;
        var zoom = Math.max(1, Math.min(canvas.width / frameW, canvas.height / frameH));
        var drawX = (canvas.width - (frameW * zoom)) / 2;
        var drawY = (canvas.height - (frameH * zoom)) / 2;
        var direction = Math.max(0, Math.min(3, dir | 0));

        var safeSprites = window.loadedItemSprites || {};
        var defaultBody = (typeof bodyImg !== 'undefined') ? bodyImg : window.bodyImg;
        var defaultHead = (typeof headImg !== 'undefined') ? headImg : window.headImg;
        var bImg = safeSprites[bodyId] || defaultBody;
        var hImg = safeSprites[headId] || defaultHead;
        var hatImg = safeSprites[hatId];

        var bodyTexture = getFrameTexture(bImg, 0, direction * frameH, frameW, frameH);
        if (bodyTexture) {
            rec.body.texture = bodyTexture;
            rec.body.visible = true;
            rec.body.position.set(drawX, drawY);
            rec.body.width = frameW * zoom;
            rec.body.height = frameH * zoom;
        } else {
            rec.body.visible = false;
        }

        var headFrameH = hImg && hImg.height ? hImg.height / 4 : 0;
        var headTexture = headFrameH
            ? getFrameTexture(hImg, 0, direction * headFrameH, frameW, headFrameH)
            : null;
        if (headTexture) {
            rec.head.texture = headTexture;
            rec.head.visible = true;
            rec.head.position.set(drawX, drawY);
            rec.head.width = frameW * zoom;
            rec.head.height = headFrameH * zoom;
        } else {
            rec.head.visible = false;
        }

        var hatFrameH = hatImg && hatImg.height ? hatImg.height / 4 : 0;
        var hatTexture = hatFrameH
            ? getFrameTexture(hatImg, 0, direction * hatFrameH, frameW, hatFrameH)
            : null;
        if (hatTexture) {
            rec.hat.texture = hatTexture;
            rec.hat.visible = true;
            rec.hat.position.set(drawX, drawY);
            rec.hat.width = frameW * zoom;
            rec.hat.height = hatFrameH * zoom;
        } else {
            rec.hat.visible = false;
        }

        rec.app.renderer.render(rec.app.stage);
        return true;
    }

    async function initProfileApp() {
        if (profileReady || profileFailed || profileLoading) return;
        profileLoading = true;
        var app = null;
        try {
            PIXI = window.PIXI;
            var canvas = document.getElementById('profile-canvas');
            if (!canvas) throw new Error('profile-canvas not found');

            app = new PIXI.Application();
            profileApp = app;
            await app.init({
                canvas: canvas,
                width: canvas.width || 100,
                height: canvas.height || 130,
                backgroundAlpha: 0,
                antialias: false,
                autoDensity: false,
                resolution: 1,
                powerPreference: 'low-power',
                preference: 'webgl',
                autoStart: false,
                sharedTicker: false,
                resizeTo: null
            });
            if (profileApp !== app) { destroyApp(app); return; }

            profileBody = new PIXI.Sprite();
            profileHead = new PIXI.Sprite();
            profileHat = new PIXI.Sprite();
            app.stage.addChild(profileBody, profileHead, profileHat);
            profileReady = true;
        } catch (e) {
            if (profileApp === app) {
                profileFailed = true;
                profileApp = null;
                console.warn('[AargonPixiPreviews] profile failed, Canvas2D fallback:', e && e.message ? e.message : e);
            } else if (app) {
                destroyApp(app);
            }
        } finally {
            profileLoading = false;
        }
    }

    async function initProfileHeadApp() {
        if (profileHeadReady || profileHeadFailed || profileHeadLoading) return;
        profileHeadLoading = true;
        var app = null;
        try {
            PIXI = window.PIXI;
            var canvas = document.getElementById('profile-head-canvas');
            if (!canvas) throw new Error('profile-head-canvas not found');

            app = new PIXI.Application();
            profileHeadApp = app;
            await app.init({
                canvas: canvas,
                width: canvas.width || 96,
                height: canvas.height || 128,
                backgroundAlpha: 0,
                antialias: false,
                autoDensity: false,
                resolution: 1,
                powerPreference: 'low-power',
                preference: 'webgl',
                autoStart: false,
                sharedTicker: false,
                resizeTo: null
            });
            if (profileHeadApp !== app) { destroyApp(app); return; }

            profileHeadSprite = new PIXI.Sprite();
            profileHeadSprite.anchor.set(0);
            app.stage.addChild(profileHeadSprite);
            profileHeadReady = true;
        } catch (e) {
            if (profileHeadApp === app) {
                profileHeadFailed = true;
                profileHeadApp = null;
                console.warn('[AargonPixiPreviews] profile head failed:', e && e.message ? e.message : e);
            } else if (app) {
                destroyApp(app);
            }
        } finally {
            profileHeadLoading = false;
        }
    }

    function drawProfilePreview() {
        if (typeof isProfileOpen !== 'undefined' && !isProfileOpen) return false;

        // The profile stays "open" while the wardrobe menu covers it. Do not
        // allocate WebGL contexts for a hidden profile; it re-initialises when
        // the modal becomes visible again.
        var modalEl = document.getElementById('profile-modal');
        if (modalEl && modalEl.style.display === 'none') return false;

        if (!profileReady && !profileFailed && !profileLoading) initProfileApp();
        if (!profileHeadReady && !profileHeadFailed && !profileHeadLoading) initProfileHeadApp();
        if (!profileReady || !profileApp) return false;

        var targetP = (typeof currentProfileData !== 'undefined' && currentProfileData) ? currentProfileData : player;
        var eq = (targetP && targetP.equipped) || { head: 'head_default', body: 'body_default', hat: 'none' };
        var safeSprites = window.loadedItemSprites || {};
        var defaultBody = (typeof bodyImg !== 'undefined') ? bodyImg : window.bodyImg;
        var defaultHead = (typeof headImg !== 'undefined') ? headImg : window.headImg;
        var dynBody = safeSprites[eq.body] || window.bodyImg || window.walkSprite || defaultBody;
        var dynHead = safeSprites[eq.head] || window.headImg || defaultHead;
        var dynHat = safeSprites[eq.hat];

        profileAnimFrame = (profileAnimFrame + 0.1) % 8;
        var fX = Math.floor(profileAnimFrame);
        var bodyRow = (typeof SKELETON_DATA !== 'undefined' && SKELETON_DATA.states && SKELETON_DATA.states["walk_unarmed"] !== undefined)
            ? SKELETON_DATA.states["walk_unarmed"]
            : 8;
        var headRow = 0;

        var pFrameW = (typeof FRAME_WIDTH !== 'undefined') ? FRAME_WIDTH : 48;
        var pFrameH = (typeof FRAME_HEIGHT !== 'undefined') ? FRAME_HEIGHT : 64;
        var drawScale = 4.5;
        var drawW = pFrameW * drawScale;
        var drawH = pFrameH * drawScale;
        var drawX = (profileApp.canvas.width - drawW) / 2;
        var drawY = (profileApp.canvas.height - drawH) / 2;

        var bodyTexture = getFrameTexture(dynBody, fX * pFrameW, bodyRow * pFrameH, pFrameW, pFrameH);
        if (bodyTexture) {
            profileBody.texture = bodyTexture;
            profileBody.visible = true;
            profileBody.position.set(drawX, drawY);
            profileBody.width = drawW;
            profileBody.height = drawH;
        } else {
            profileBody.visible = false;
        }

        var fKey = 'walk_unarmed_0_' + fX;
        var rawAnchors = (typeof SKELETON_DATA !== 'undefined' && SKELETON_DATA.anchors && SKELETON_DATA.anchors[fKey])
            ? SKELETON_DATA.anchors[fKey]
            : {};
        var headAnc = rawAnchors.head || [0, 0];
        var WOBBLE_PATTERN = [0, 1, 0, -1, 0, 1, 0, -1];
        var wobbleY = WOBBLE_PATTERN[fX % 8] || 0;
        var finalHeadX = drawX + (headAnc[0] * drawScale);
        var finalHeadY = drawY + ((headAnc[1] + wobbleY) * drawScale);

        var headFrameH = dynHead && dynHead.height ? dynHead.height / 4 : 0;
        var headTexture = headFrameH
            ? getFrameTexture(dynHead, 0, headRow * headFrameH, pFrameW, headFrameH)
            : null;
        if (headTexture) {
            profileHead.texture = headTexture;
            profileHead.visible = true;
            profileHead.position.set(finalHeadX, finalHeadY);
            profileHead.width = drawW;
            profileHead.height = headFrameH * drawScale;
        } else {
            profileHead.visible = false;
        }

        var hatFrameH = dynHat && dynHat.height ? dynHat.height / 4 : 0;
        var hatTexture = hatFrameH
            ? getFrameTexture(dynHat, 0, 0, pFrameW, hatFrameH)
            : null;
        if (hatTexture) {
            profileHat.texture = hatTexture;
            profileHat.visible = true;
            profileHat.position.set(finalHeadX, finalHeadY);
            profileHat.width = drawW;
            profileHat.height = hatFrameH * drawScale;
        } else {
            profileHat.visible = false;
        }

        profileApp.renderer.render(profileApp.stage);

        if (profileHeadReady && profileHeadApp && profileHeadSprite) {
            if (dynHead && dynHead.complete && dynHead.naturalWidth > 0 && headFrameH > 0) {
                var box = (typeof headTightBox === 'function')
                    ? headTightBox(dynHead, headRow, pFrameW, headFrameH)
                    : { x: 0, y: 0, w: pFrameW, h: headFrameH };
                var PROFILE_HEAD_TARGET = 32;
                var hs = Math.floor(PROFILE_HEAD_TARGET / Math.max(box.w, box.h));
                if (!isFinite(hs) || hs < 1) hs = 1;
                if (hs > 12) hs = 12;
                var cw = box.w * hs;
                var ch = box.h * hs;
                var hc = profileHeadApp.canvas;

                if (hc.width !== cw || hc.height !== ch) {
                    hc.width = cw;
                    hc.height = ch;
                    hc.style.width = cw + 'px';
                    hc.style.height = ch + 'px';
                    profileHeadApp.renderer.resize(cw, ch);
                }

                var headBadgeTexture = getFrameTexture(
                    dynHead,
                    box.x,
                    headRow * headFrameH + box.y,
                    box.w,
                    box.h
                );
                if (headBadgeTexture) {
                    profileHeadSprite.texture = headBadgeTexture;
                    profileHeadSprite.visible = true;
                    profileHeadSprite.position.set(0, 0);
                    profileHeadSprite.width = cw;
                    profileHeadSprite.height = ch;
                } else {
                    profileHeadSprite.visible = false;
                }
                profileHeadApp.renderer.render(profileHeadApp.stage);

                if (typeof profileCardEl !== 'undefined' && profileCardEl) {
                    var measured = (typeof profileHeaderEl !== 'undefined' && profileHeaderEl && profileHeaderEl.offsetHeight) || ch;
                    var headerH = Math.max(56, measured);
                    var px = headerH + 'px';
                    if (profileCardEl.style.getPropertyValue('--profile-header-h') !== px) {
                        profileCardEl.style.setProperty('--profile-header-h', px);
                    }
                }
            } else {
                profileHeadSprite.visible = false;
                profileHeadApp.renderer.render(profileHeadApp.stage);
            }
        }

        return true;
    }

    function disposeShopPreview() {
        var canvas = destroyApp(shopApp);
        shopApp = null;
        shopReady = false;
        shopLoading = false;
        shopFailed = false;
        bodySprite = null;
        headSprite = null;
        hatSprite = null;
        weaponPivot = null;
        weaponSprite = null;
        handPivot = null;
        handInner = null;
        handSprite = null;
        bulletGraphics = null;
        if (typeof shopShotTimer !== 'undefined') shopShotTimer = null;
        freshCanvas(canvas);
    }

    function disposeWardrobePreviews() {
        wardrobeApps.forEach(function (rec) {
            rec.disposed = true;
            var canvas = destroyApp(rec.app);
            if (rec.canvas && rec.canvas.id) wardrobeFailures.delete(rec.canvas.id);
            freshCanvas(canvas || rec.canvas);
        });
        wardrobeApps.clear();
        wardrobeFailures.clear();
    }

    function disposeProfilePreviews() {
        var profileCanvas = destroyApp(profileApp);
        var headCanvas = destroyApp(profileHeadApp);

        profileApp = null;
        profileReady = false;
        profileLoading = false;
        profileFailed = false;
        profileBody = null;
        profileHead = null;
        profileHat = null;

        profileHeadApp = null;
        profileHeadReady = false;
        profileHeadLoading = false;
        profileHeadFailed = false;
        profileHeadSprite = null;

        freshCanvas(profileCanvas);
        freshCanvas(headCanvas);
    }

    window.AargonPixiPreviews = {
        get shopReady() { return shopReady; },
        get shopFailed() { return shopFailed; },
        get profileFailed() { return profileFailed; },
        drawShop: drawShopPreview,
        drawWardrobe: drawWardrobePreview,
        drawProfile: drawProfilePreview,
        disposeShop: disposeShopPreview,
        disposeWardrobe: disposeWardrobePreviews,
        disposeProfile: disposeProfilePreviews,
        disposeAll: function () {
            disposeShopPreview();
            disposeWardrobePreviews();
            disposeProfilePreviews();
        },
        wardrobeFailed: function (canvas) {
            return !!(canvas && canvas.id && wardrobeFailures.has(canvas.id));
        },
        getStats: function () {
            return {
                shopReady: shopReady,
                shopFailed: shopFailed,
                wardrobeCanvases: wardrobeApps.size,
                profileReady: profileReady,
                profileHeadReady: profileHeadReady,
                profileFailed: profileFailed,
                activeContexts: (shopReady ? 1 : 0) + wardrobeApps.size +
                    (profileReady ? 1 : 0) + (profileHeadReady ? 1 : 0)
            };
        }
    };
})();
