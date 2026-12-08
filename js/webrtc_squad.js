// webrtc_squad.js - L�gica WebRTC Peer-to-Peer para el Chat de Voz del Clan
// No pasa audio por el servidor de Node.js, ahorrando 100% de CPU.

let localAudioStream = null;
const peerConnections = {}; // { userId: RTCPeerConnection }
const voiceParticipants = new Map(); // userId -> { username, head } // Qui�nes est�n en la sala
let isVoiceMuted = false;

// --- Speaking detection ---
let voiceAudioCtx = null;
const voiceAnalysers = {}; // key -> { source, analyser, data, speaking, lastSpokeAt }
const speakingState = new Map(); // remote userId -> boolean
let localSpeaking = false;
let speakingLoopId = null;

function ensureVoiceAudioCtx() {
    if (!voiceAudioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        voiceAudioCtx = new AC();
    }
    if (voiceAudioCtx.state === 'suspended') {
        voiceAudioCtx.resume().catch(() => { });
    }
    return voiceAudioCtx;
}

function detachVoiceAnalyser(key) {
    const entry = voiceAnalysers[key];
    if (!entry) return;
    try { entry.source.disconnect(); } catch (e) { }
    delete voiceAnalysers[key];
}

function attachVoiceAnalyser(key, stream) {
    if (!stream) return;
    const ctx = ensureVoiceAudioCtx();
    if (!ctx) return;
    detachVoiceAnalyser(key);
    try {
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.6;
        source.connect(analyser);
        voiceAnalysers[key] = {
            source,
            analyser,
            data: new Uint8Array(analyser.fftSize),
            speaking: false,
            lastSpokeAt: 0
        };
    } catch (e) {
        console.warn('[VOICE] analyser failed', key, e);
    }
}

function startSpeakingLoop() {
    if (speakingLoopId) return;
    const tick = () => {
        const now = Date.now();
        let changed = false;
        for (const key in voiceAnalysers) {
            const entry = voiceAnalysers[key];
            entry.analyser.getByteTimeDomainData(entry.data);

            let sum = 0;
            for (let i = 0; i < entry.data.length; i++) {
                const v = (entry.data[i] - 128) / 128;
                sum += v * v;
            }
            const rms = Math.sqrt(sum / entry.data.length);
            if (rms > 0.045) entry.lastSpokeAt = now;

            const speaking = (now - entry.lastSpokeAt) < 350;
            if (speaking !== entry.speaking) {
                entry.speaking = speaking;
                if (key === 'me') localSpeaking = speaking;
                else speakingState.set(key, speaking);
                changed = true;
            }
        }
        if (changed) updateParticipantsUI();
        if (Object.keys(voiceAnalysers).length === 0) {
            speakingLoopId = null;
            return;
        }
        speakingLoopId = requestAnimationFrame(tick);
    };
    speakingLoopId = requestAnimationFrame(tick);
}

function createVoiceStatusIcon(isMuted, speaking) {
    const img = document.createElement('img');
    img.src = isMuted
        ? 'items/icons/red_circle.png'
        : (speaking ? 'items/icons/green_circle.png' : 'items/icons/grey_circle.png');
    img.alt = '';
    img.style.width = '10px';
    img.style.height = '10px';
    img.style.objectFit = 'contain';
    img.style.imageRendering = 'pixelated';
    img.style.flexShrink = '0';
    return img;
}

// Configuraci�n de los servidores STUN (p�blicos y gratuitos de Google)
const rtcConfig = {
    iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' }
    ]
};

// ==========================================
// 1. UI: Botones y Lista (y Mini Widget)
// ==========================================
const joinVoiceBtn = document.getElementById('join-voice-btn');
const muteVoiceBtn = document.getElementById('mute-voice-btn');
const participantsList = document.getElementById('voice-chat-participants');

if (typeof window.setLang === 'function' && !window.setLang.__voiceI18nHooked) {
    const previousVoiceSetLang = window.setLang;
    window.setLang = function () {
        const result = previousVoiceSetLang.apply(this, arguments);
        const label = document.getElementById('join-voice-label');
        if (label) {
            label.textContent = localAudioStream
                ? ((typeof t === 'function') ? t('island.voiceLeave') : 'Desconectarse')
                : ((typeof t === 'function') ? t('island.voiceJoin') : 'Conectarse');
            label.style.display = localAudioStream ? 'none' : '';
        }
        if (joinVoiceBtn) {
            joinVoiceBtn.title = localAudioStream
                ? ((typeof t === 'function') ? t('island.voiceLeave') : 'Desconectarse')
                : ((typeof t === 'function') ? t('island.voiceJoin') : 'Conectarse');
        }
        try { updateParticipantsUI(); } catch (e) { }
        return result;
    };
    window.setLang.__voiceI18nHooked = true;
}

// Init Mini Widget UI
let voiceMiniWidget = document.getElementById('voice-mini-widget');
if (!voiceMiniWidget) {
    voiceMiniWidget = document.createElement('div');
    voiceMiniWidget.id = 'voice-mini-widget';
    voiceMiniWidget.style.cssText = 'position:absolute; left:20px; top:80px; background:rgba(20,20,20,0.8); border:2px solid #333; border-radius:30px; padding:12px 6px; display:none; flex-direction:column; align-items:center; z-index:1000; box-shadow: 0 4px 10px rgba(0,0,0,0.5); font-family:sans-serif; transition: all 0.2s ease;';
    
    

    // Controls container
    const vwControls = document.createElement('div');
    vwControls.style.cssText = 'display:flex; flex-direction:column; gap:8px; margin-bottom:10px; border-bottom:1px solid #444; padding-bottom:10px; align-items:center; width:30px;';
    
    // Heads container
    const vwHeads = document.createElement('div');
    vwHeads.id = 'voice-mini-heads';
    vwHeads.style.cssText = 'display:flex; flex-direction:column; gap:5px; align-items:center;';
    
    const vwMute = document.createElement('button');
    vwMute.id = 'voice-mini-mute';
    vwMute.innerHTML = '<img src="items/icons/mic.png" style="width:14px; pointer-events:none;">';
    vwMute.style.cssText = 'background:#2ecc71; border:none; border-radius:50%; width:28px; height:28px; cursor:pointer; display:flex; align-items:center; justify-content:center; padding:0;';
    
    const vwHangup = document.createElement('button');
    vwHangup.innerHTML = '<img src="items/icons/phone.png" style="width:16px; pointer-events:none;">';
    vwHangup.style.cssText = 'background:#e74c3c; border:none; border-radius:50%; width:28px; height:28px; cursor:pointer; display:flex; align-items:center; justify-content:center; color:#fff; font-weight:bold; font-size:14px; padding:0;';
    
    vwControls.appendChild(vwMute);
    vwControls.appendChild(vwHangup);
    voiceMiniWidget.appendChild(vwControls);
    voiceMiniWidget.appendChild(vwHeads);
    document.body.appendChild(voiceMiniWidget);

    // Events for Mini Widget
    vwMute.addEventListener('click', () => { if(muteVoiceBtn) muteVoiceBtn.click(); });
    vwHangup.addEventListener('click', () => { if(joinVoiceBtn) joinVoiceBtn.click(); });
}

function updateParticipantsUI() {
    if (participantsList) participantsList.innerHTML = '';
    
    const vwHeads = document.getElementById('voice-mini-heads');
    
    const vwMute = document.getElementById('voice-mini-mute');
    if (vwHeads) vwHeads.innerHTML = '';
    
    if (voiceParticipants.size === 0 && !localAudioStream) {
        if (participantsList) participantsList.innerHTML = `<p class="island-empty" style="margin-top: 50px;">${(typeof t === 'function') ? t('island.voiceEmpty') : 'Nadie está conectado.'}</p>`;
    }
    
    if (localAudioStream) {
        if (voiceMiniWidget) voiceMiniWidget.style.display = 'flex';
    } else {
        if (voiceMiniWidget) voiceMiniWidget.style.display = 'none';
    }

    // Helper para renderizar la cabeza en canvas (sin recuadro, solo la cabeza)
    function buildAvatarBox(headId, isMuted, isMe, size = 32) {
        const box = document.createElement('div');
        box.style.width = size + "px";
        box.style.height = size + "px";
        box.style.background = "transparent";
        box.style.borderRadius = "0";
        box.style.display = "flex";
        box.style.alignItems = "center";
        box.style.justifyContent = "center";
        box.style.overflow = "visible";
        box.style.border = "0";
        box.style.position = "relative";
        box.style.flexShrink = "0";

        let cHeadId = headId || 'H_D';
        const safeSprites = window.loadedItemSprites || {};
        const dHead = safeSprites[cHeadId] || (typeof headImg !== 'undefined' ? headImg : null);
        
        if (dHead && dHead.complete && dHead.naturalWidth > 0) {
            const frameW = typeof FRAME_WIDTH !== 'undefined' ? FRAME_WIDTH : 32;
            const headFrameH = dHead.height / 4;
            const zoom = size / 30;
            const drawW = frameW * zoom;
            const drawH = headFrameH * zoom;
            const spec = {
                img: dHead,
                sx: 0, sy: 0, sw: frameW, sh: headFrameH,
                targetW: size, targetH: size,
                x: (size - drawW) / 2,
                y: (size - drawH) / 2 + (5 * zoom),
                w: drawW, h: drawH
            };

            if (window.AargonPixiIcons) {
                const img = document.createElement('img');
                img.width = size;
                img.height = size;
                img.style.width = size + 'px';
                img.style.height = size + 'px';
                img.style.imageRendering = 'pixelated';
                window.AargonPixiIcons.setImg(img, spec, true);
                box.appendChild(img);
            } else {
                const tCanvas = document.createElement('canvas');
                tCanvas.width = size;
                tCanvas.height = size;
                const tCtx = tCanvas.getContext('2d');
                tCtx.imageSmoothingEnabled = false;
                tCtx.drawImage(dHead, 0, 0, frameW, headFrameH, spec.x, spec.y, drawW, drawH);
                box.appendChild(tCanvas);
            }
        } else {
            box.innerHTML = '<span style="color:#fff; font-size:10px;">?</span>';
        }

        return box;
    }

    // Helper para la lista grande modal
    function createRow(name, headId, isMuted, isMe, userId) {
        const row = document.createElement('div');
        row.style.display = "flex";
        row.style.alignItems = "center";
        row.style.gap = "10px";
        row.style.background = "transparent";
        row.style.padding = "2px 0";
        row.style.borderRadius = "0";

        row.appendChild(buildAvatarBox(headId, isMuted, isMe, 32));

        const nameSpan = document.createElement('span');
        nameSpan.style.color = "#fff";
        nameSpan.style.fontSize = "12px";
        nameSpan.style.fontFamily = "sans-serif";
        nameSpan.style.flex = "1";
        nameSpan.innerText = name;

        const speaking = isMe ? localSpeaking : (speakingState.get(userId) || false);
        const status = createVoiceStatusIcon(isMuted, speaking);

        row.appendChild(nameSpan);
        row.appendChild(status);
        return row;
    }

    if (localAudioStream) {
        let myHead = (typeof player !== 'undefined' && player.equipped && player.equipped.head) ? player.equipped.head : 'H_D';
        const youLabel = (typeof t === 'function') ? t('island.you') : 'Tú';
        if (participantsList) participantsList.appendChild(createRow(youLabel, myHead, isVoiceMuted, true, 'me'));
        if (vwHeads) vwHeads.appendChild(buildAvatarBox(myHead, isVoiceMuted, true, 34));
        
        if (vwMute) {
            vwMute.style.background = isVoiceMuted ? "rgba(231, 76, 60, 0.5)" : "#2ecc71";
            vwMute.style.border = isVoiceMuted ? "1px solid #e74c3c" : "none";
            vwMute.innerHTML = isVoiceMuted ? '<img src="items/icons/mic_mute.png" style="width:14px; pointer-events:none;">' : '<img src="items/icons/mic.png" style="width:14px; pointer-events:none; filter: drop-shadow(0 0 5px rgba(255,255,255,0.8))">';
        }
    }

    voiceParticipants.forEach((data, uId) => {
        if (typeof myId !== 'undefined' && uId === myId) return;
        if (participantsList) participantsList.appendChild(createRow(data.username, data.head, data.isMuted, false, uId));
        if (vwHeads) vwHeads.appendChild(buildAvatarBox(data.head, data.isMuted, false, 34));
    });

    const lobbyPlus = document.getElementById('voice-lobby-join');
    if (lobbyPlus) lobbyPlus.style.display = localAudioStream ? 'none' : 'flex';
    const lobbyPill = document.querySelector('.voice-lobby-pill');
    if (lobbyPill) lobbyPill.classList.toggle('connected', !!localAudioStream);
}

// ==========================================
// 2. Conectarse / Desconectarse
// ==========================================
if (joinVoiceBtn) {
    joinVoiceBtn.addEventListener('click', async () => {
        if (!localAudioStream) {
            // CONECTAR
            try {
                
                // Explicitly request echo cancellation and ideal constraints for iOS
                
                // BUGFIX iOS: Web Audio API hijacks the mic session. Suspend it first.
                let didSuspend = false;
                if (typeof audioCtx !== 'undefined' && audioCtx.state === 'running') {
                    console.log("[WEBRTC] Suspending AudioContext for iOS mic fix...");
                    await audioCtx.suspend();
                    didSuspend = true;
                }

                localAudioStream = await navigator.mediaDevices.getUserMedia({ 
                    audio: { 
                        echoCancellation: true, 
                        noiseSuppression: false, 
                        autoGainControl: false
                    }, 
                    video: false 
                });
                
                // Explicitly ensure the track is enabled
                if (localAudioStream.getAudioTracks().length > 0) {
                    localAudioStream.getAudioTracks()[0].enabled = true;
                }
                
                // BUGFIX iOS: Resume AudioContext after mic is captured
                if (didSuspend && typeof audioCtx !== 'undefined') {
                    console.log("[WEBRTC] Resuming AudioContext...");
                    await audioCtx.resume();
                }
                
                if (false) { // dummy block to balance
                    localAudioStream.getAudioTracks()[0].enabled = true;
                }

                
                const joinLabelOnConnect = document.getElementById('join-voice-label');
                const joinIconOnConnect = document.getElementById('join-voice-icon');
                if (joinLabelOnConnect) {
                    joinLabelOnConnect.textContent = (typeof t === 'function') ? t('island.voiceLeave') : 'Desconectarse';
                    joinLabelOnConnect.style.display = 'none';
                }
                if (joinIconOnConnect) joinIconOnConnect.src = 'items/icons/hang_up.png';
                joinVoiceBtn.classList.add('connected');
                joinVoiceBtn.title = (typeof t === 'function') ? t('island.voiceLeave') : 'Desconectarse';
                joinVoiceBtn.style.background = '';
                muteVoiceBtn.style.display = "block";
                isVoiceMuted = false;
                localSpeaking = false;
                attachVoiceAnalyser('me', localAudioStream);
                startSpeakingLoop();
                muteVoiceBtn.innerHTML = '<img src="items/icons/mic.png" style="width:16px; pointer-events:none;">';
                muteVoiceBtn.style.background = ""; muteVoiceBtn.style.border = "";

                // Avisar al servidor
                if (typeof ws !== 'undefined' && ws.readyState === WebSocket.OPEN) {
                    ws.send(MessagePack.encode({ type: 'join_voice_lobby', isMuted: isVoiceMuted }));
                }
                
                updateParticipantsUI();
            } catch (err) {
                console.error("Error al acceder al micr�fono:", err);
                alert("Debes permitir el acceso al micr�fono para usar el chat de voz.");
            }
        } else {
            // DESCONECTAR
            localAudioStream.getTracks().forEach(track => track.stop());
            localAudioStream = null;
            detachVoiceAnalyser('me');
            localSpeaking = false;

            const joinLabelOffConnect = document.getElementById('join-voice-label');
            const joinIconOffConnect = document.getElementById('join-voice-icon');
            if (joinLabelOffConnect) {
                joinLabelOffConnect.textContent = (typeof t === 'function') ? t('island.voiceJoin') : 'Conectarse';
                joinLabelOffConnect.style.display = '';
            }
            if (joinIconOffConnect) joinIconOffConnect.src = 'items/icons/green_square.png';
            joinVoiceBtn.classList.remove('connected');
            joinVoiceBtn.title = (typeof t === 'function') ? t('island.voiceJoin') : 'Conectarse';
            joinVoiceBtn.style.background = '';
            muteVoiceBtn.style.display = "none";
            
            // Cerrar todas las conexiones peer to peer
            for (let id in peerConnections) {
                peerConnections[id].close();
                delete peerConnections[id];
            }
            Object.keys(voiceAnalysers).forEach((key) => detachVoiceAnalyser(key));
            speakingState.clear();
            localSpeaking = false;
            // NO limpiamos voiceParticipants porque queremos seguir viendo qui�n est� en el lobby

            // Avisar al servidor
            if (typeof ws !== 'undefined' && ws.readyState === WebSocket.OPEN) {
                ws.send(MessagePack.encode({ type: 'leave_voice_lobby' }));
            }
            
            updateParticipantsUI();
        }
    });
}

if (muteVoiceBtn) {
    muteVoiceBtn.addEventListener('click', () => {
        if (localAudioStream) {
            isVoiceMuted = !isVoiceMuted;
            localAudioStream.getAudioTracks()[0].enabled = !isVoiceMuted;
            
            if (isVoiceMuted) {
                muteVoiceBtn.innerHTML = '<img src="items/icons/mic_mute.png" style="width:16px; pointer-events:none;">';
                muteVoiceBtn.style.background = ""; muteVoiceBtn.style.border = "";
            } else {
                muteVoiceBtn.innerHTML = '<img src="items/icons/mic.png" style="width:16px; pointer-events:none;">';
                muteVoiceBtn.style.background = ""; muteVoiceBtn.style.border = "";
            }
            
            // Broadcast mute status to squad
            if (typeof ws !== 'undefined' && ws.readyState === WebSocket.OPEN) {
                ws.send(MessagePack.encode({ type: 'voice_mute_status', isMuted: isVoiceMuted }));
            }
            
            updateParticipantsUI();
        }
    });
}

// Discord-like lobby pill: the plus joins the lobby
const voiceLobbyJoinBtn = document.getElementById('voice-lobby-join');
if (voiceLobbyJoinBtn && joinVoiceBtn) {
    voiceLobbyJoinBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!localAudioStream) joinVoiceBtn.click();
    });
}

const voiceLobbyPill = document.querySelector('.voice-lobby-pill');
if (voiceLobbyPill && joinVoiceBtn) {
    voiceLobbyPill.addEventListener('click', (e) => {
        if (e.target.closest('#voice-lobby-join')) return;
        if (!localAudioStream) joinVoiceBtn.click();
    });
}

// ==========================================
// 3. Manejo de Se�ales WebRTC
// ==========================================
async function createPeerConnection(targetId, username, isInitiator, head = 'H_D') {
    console.log("[WEBRTC] createPeerConnection called:", { targetId, username, isInitiator });
    if (peerConnections[targetId]) {
        console.log("[WEBRTC] Connection already exists for", targetId);
        return peerConnections[targetId];
    }

    try {
        const pc = new RTCPeerConnection(rtcConfig);
        peerConnections[targetId] = pc;
        console.log("[WEBRTC] RTCPeerConnection created");

        if (localAudioStream) {
            console.log("[WEBRTC] Adding local tracks to PC");
            localAudioStream.getTracks().forEach(track => pc.addTrack(track, localAudioStream));
        } else {
            console.log("[WEBRTC] WARNING: localAudioStream is null!");
        }

        pc.ontrack = (event) => {
            console.log("[WEBRTC] ontrack received from", targetId, "Track enabled:", event.track.enabled, "Muted:", event.track.muted);
            event.track.onunmute = () => {
                console.log("[WEBRTC] Track unmuted from", targetId);
                audio.play().catch(e => console.log("Play failed:", e));
            };
            event.track.onmute = () => console.log("[WEBRTC] Track muted from", targetId);
            const audio = new Audio();
            audio.srcObject = (event.streams && event.streams[0]) ? event.streams[0] : new MediaStream([event.track]);
            audio.autoplay = true;
            audio.playsInline = true; // Crucial for iOS/PWA
            
                        document.body.appendChild(audio);

            attachVoiceAnalyser(targetId, audio.srcObject);
            startSpeakingLoop();

            // Forzar reproduccion para evitar bloqueos de autoplay en iOS
            audio.play().catch(err => console.warn("Autoplay blocked by browser:", err));
            updateParticipantsUI();
        };

        pc.onicecandidate = (event) => {
            if (event.candidate && typeof ws !== 'undefined' && ws.readyState === WebSocket.OPEN) {
                ws.send(MessagePack.encode({
                    type: 'webrtc_signal',
                    targetId: targetId,
                    signalData: { type: 'ice', candidate: { candidate: event.candidate.candidate, sdpMid: event.candidate.sdpMid, sdpMLineIndex: event.candidate.sdpMLineIndex } }
                }));
            }
        };

        if (isInitiator) {
            console.log("[WEBRTC] I am initiator. Creating offer for", targetId);
            const offer = await pc.createOffer();
            console.log("[WEBRTC] Offer created");
            await pc.setLocalDescription(offer);
            console.log("[WEBRTC] Local description set. Sending webrtc_signal...");
            ws.send(MessagePack.encode({
                type: 'webrtc_signal',
                targetId: targetId,
                signalData: { type: 'offer', offer: { type: offer.type, sdp: offer.sdp } }
            }));
            console.log("[WEBRTC] webrtc_signal sent!");
        }
        return pc;
    } catch (err) {
        console.error("[WEBRTC] FATAL ERROR in createPeerConnection:", err);
    }
}

// Funci�n expuesta para ser llamada desde net_client.js cuando llega un mensaje
window.handleWebRTCSignal = async (data) => {
    console.log("WEBRTC SIGNAL RECV:", data.signalData.type, "from:", data.senderId);
    const { senderId, senderName, signalData } = data;

    // Si recibimos un offer, creamos conexi�n y respondemos
    if (signalData.type === 'offer') {
        const pc = await createPeerConnection(senderId, senderName, false, data.senderHead || 'H_D');
        let existing = voiceParticipants.get(senderId);
        voiceParticipants.set(senderId, { 
            username: senderName, 
            head: data.senderHead || 'H_D',
            isMuted: existing ? existing.isMuted : false
        });
        updateParticipantsUI();
        
        await pc.setRemoteDescription(new RTCSessionDescription(signalData.offer));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        
        ws.send(MessagePack.encode({
            type: 'webrtc_signal',
            targetId: senderId,
            signalData: { type: 'answer', answer: { type: answer.type, sdp: answer.sdp } }
        }));
    } 
    // Si recibimos una respuesta a nuestra oferta
    else if (signalData.type === 'answer') {
        if (peerConnections[senderId]) {
            await peerConnections[senderId].setRemoteDescription(new RTCSessionDescription(signalData.answer));
        }
    } 
    // Si recibimos un candidato de ICE
    else if (signalData.type === 'ice') {
        if (peerConnections[senderId]) {
            await peerConnections[senderId].addIceCandidate(new RTCIceCandidate(signalData.candidate));
        }
    }
};

window.handleVoiceLobbyUpdate = (data) => {
    console.log("VOICE LOBBY UPDATE:", data.type, "userId:", data.userId, "myId:", typeof myId !== 'undefined' ? myId : null);
    if (data.type === 'join_voice_lobby') {
        // Alguien se conect�, yo inicio la llamada hacia �l
        if (localAudioStream && data.userId !== (typeof myId !== 'undefined' ? myId : null)) {
            createPeerConnection(data.userId, data.username, true, data.head);
            voiceParticipants.set(data.userId, { username: data.username, head: data.head, isMuted: data.isMuted });
            updateParticipantsUI();
        }
    } else if (data.type === 'leave_voice_lobby') {
        if (peerConnections[data.userId]) {
            peerConnections[data.userId].close();
            delete peerConnections[data.userId];
        }
        detachVoiceAnalyser(data.userId);
        speakingState.delete(data.userId);
        voiceParticipants.delete(data.userId);
        updateParticipantsUI();
    } else if (data.type === 'voice_lobby_state_response') {
        // Sync full state (never include ourselves: the local row is rendered separately)
        if (typeof myId !== 'undefined' && myId) voiceParticipants.delete(myId);
        data.members.forEach(member => {
            if (typeof myId !== 'undefined' && member.userId === myId) return;
            if (!voiceParticipants.has(member.userId)) {
                voiceParticipants.set(member.userId, { username: member.username, head: member.head, isMuted: member.isMuted });
            } else {
                voiceParticipants.get(member.userId).isMuted = member.isMuted;
            }
        });
        
        // Remove players who left
        const currentIds = new Set(data.members.map(m => m.userId));
        for (let uid of voiceParticipants.keys()) {
            if (!currentIds.has(uid) && uid !== (typeof myId !== 'undefined' ? myId : null)) {
                detachVoiceAnalyser(uid);
                speakingState.delete(uid);
                voiceParticipants.delete(uid);
            }
        }
        updateParticipantsUI();
    } else if (data.type === 'voice_mute_status') {
        console.log("MUTE STATUS APPLIED TO UI:", data.userId, data.isMuted);
        if (voiceParticipants.has(data.userId)) {
            voiceParticipants.get(data.userId).isMuted = data.isMuted;
            updateParticipantsUI();
        }
    }
};
