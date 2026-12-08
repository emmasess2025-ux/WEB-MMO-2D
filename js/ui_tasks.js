// =========================================================
// 🌟 SISTEMA DE LOGROS Y TAREAS (UI_TASKS)
// =========================================================
if (typeof globalTasks === 'undefined') {
    window.globalTasks = {};
    window.myTaskProgress = {};
    window.myClaimedTasks = {};
}

const tasksBtn = document.getElementById('tasks-btn');
const tasksModal = document.getElementById('tasks-modal');
const closeTasksBtn = document.getElementById('close-tasks-modal');
const tasksBadge = document.getElementById('tasks-badge');
const tasksList = document.getElementById('tasks-list');

let activeTasksInterval = null;
let currentTaskCategory = 'daily';

if (tasksBtn) {
    tasksBtn.addEventListener('click', () => {
        if (!player || !player.accountId) return alert("⚠️ You must log in to view achievements.");
        if (tasksModal) tasksModal.style.display = 'flex';
        renderTasksModal();
    });
}

if (closeTasksBtn) {
    closeTasksBtn.addEventListener('click', () => {
        if (tasksModal) tasksModal.style.display = 'none';
        if (activeTasksInterval) {
            clearInterval(activeTasksInterval);
            activeTasksInterval = null;
        }
    });
}

document.querySelectorAll('.task-tab-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
        document.querySelectorAll('.task-tab-btn').forEach(b => {
            b.classList.remove('active');
        });
        e.currentTarget.classList.add('active');
        currentTaskCategory = e.currentTarget.getAttribute('data-category');
        renderTasksModal();
    });
});

function checkTaskBadge() {
    if (!tasksBadge) return;
    let hasUnclaimed = false;
    const now = Date.now();

    for (let taskId in globalTasks) {
        const task = globalTasks[taskId];

        let isClaimed = false;
        if (Array.isArray(myClaimedTasks)) {
            isClaimed = myClaimedTasks.includes(taskId);
        } else if (myClaimedTasks && typeof myClaimedTasks === 'object') {
            if (myClaimedTasks[taskId]) {
                const lastClaimedTime = Number(myClaimedTasks[taskId]);
                if (!task.isRepeatable) isClaimed = true;
                else isClaimed = (now - lastClaimedTime) < (task.resetIntervalMs || 86400000);
            }
        }

        if (isClaimed) continue;

        let completed = false;
        if (task.requirementType === 'login') completed = true;
        else if (task.requirementType === 'kills') completed = ((player && player.kills) >= task.requirementValue);
        else if (task.requirementType === 'elo') completed = ((player && player.elo) >= task.requirementValue);
        else if (task.requirementType === 'play_hours') completed = ((myTaskProgress[taskId] || 0) >= task.requirementValue);
        else if (task.requirementType === 'squad_base_minutes') {
            if (window.mySquadData && window.mySquadData.territoryTimeMinutes >= task.requirementValue) {
                const isLeader = window.mySquadData.leader && player && window.mySquadData.leader.accountId === player.accountId;
                let lockedByAntiCheat = false;
                if (!isLeader && window.mySquadData.members && player) {
                    const memberInfo = window.mySquadData.members.find(m => m.accountId === player.accountId);
                    if (memberInfo && memberInfo.joinedAt) {
                        const joinedTime = new Date(memberInfo.joinedAt).getTime();
                        let milestoneDate = null;
                        if (window.mySquadData.milestonesAchieved && window.mySquadData.milestonesAchieved[taskId]) {
                            milestoneDate = new Date(window.mySquadData.milestonesAchieved[taskId]).getTime();
                        }

                        if (milestoneDate && joinedTime > milestoneDate) {
                            lockedByAntiCheat = true;
                        } else {
                            const daysInSquad = (Date.now() - joinedTime) / (1000 * 60 * 60 * 24);
                            if (daysInSquad < 15 && !milestoneDate) {
                                lockedByAntiCheat = true;
                            }
                        }
                    }
                }
                completed = !lockedByAntiCheat;
            }
        }

        if (completed) {
            hasUnclaimed = true;
            break;
        }
    }

    tasksBadge.style.display = hasUnclaimed ? 'flex' : 'none';
    if (hasUnclaimed) tasksBadge.innerText = '!';
}
window.checkTaskBadge = checkTaskBadge;

function renderTasksModal() {
    if (!tasksList) return;
    tasksList.innerHTML = "";

    if (activeTasksInterval) clearInterval(activeTasksInterval);

    const now = Date.now();

    for (let taskId in globalTasks) {
        const task = globalTasks[taskId];
        if (task.category !== currentTaskCategory) continue;

        const isRepeatable = task.isRepeatable || task.category === "daily";
        const cooldownMs = task.resetIntervalMs || 86400000;

        let isClaimed = false;
        let lastClaimedTime = null;
        let timeRemainingMs = 0;

        if (Array.isArray(myClaimedTasks)) {
            isClaimed = myClaimedTasks.includes(taskId);
            if (isClaimed && isRepeatable) {
                timeRemainingMs = 1;
            }
        } else if (myClaimedTasks && typeof myClaimedTasks === "object") {
            if (myClaimedTasks[taskId]) {
                lastClaimedTime = Number(myClaimedTasks[taskId]);
                if (!isRepeatable) {
                    isClaimed = true;
                } else {
                    timeRemainingMs = (lastClaimedTime + cooldownMs) - now;
                    isClaimed = timeRemainingMs > 0;
                }
            }
        }

        let currentVal = 0;
        let lockedByAntiCheat = false;
        let antiCheatMsg = "";
        if (task.requirementType === "login") currentVal = 1;
        else if (task.requirementType === "kills") currentVal = (player && player.kills) || 0;
        else if (task.requirementType === "elo") currentVal = (player && player.elo) || 0;
        else if (task.requirementType === "play_hours") currentVal = myTaskProgress[taskId] || 0;
        else if (task.requirementType === "squad_base_minutes") {
            currentVal = (window.mySquadData && window.mySquadData.territoryTimeMinutes) ? window.mySquadData.territoryTimeMinutes : 0;
            if (window.mySquadData && window.mySquadData.members && player) {
                const isLeader = window.mySquadData.leader && window.mySquadData.leader.accountId === player.accountId;
                if (!isLeader) {
                    const memberInfo = window.mySquadData.members.find(m => m.accountId === player.accountId);
                    if (memberInfo && memberInfo.joinedAt) {
                        const joinedTime = new Date(memberInfo.joinedAt).getTime();
                        let milestoneDate = null;
                        if (window.mySquadData.milestonesAchieved && window.mySquadData.milestonesAchieved[taskId]) {
                            milestoneDate = new Date(window.mySquadData.milestonesAchieved[taskId]).getTime();
                        }

                        if (milestoneDate && joinedTime > milestoneDate) {
                            continue;
                        } else {
                            const daysInSquad = (Date.now() - joinedTime) / (1000 * 60 * 60 * 24);
                            if (daysInSquad < 15 && !milestoneDate) {
                                lockedByAntiCheat = true;
                                antiCheatMsg = `${(typeof t === 'function') ? t('island.availableIn') : 'Disponible en'} ${Math.ceil(15 - daysInSquad)}d`;
                            }
                        }
                    }
                }
            }
        }

        const progressPercent = Math.min(100, Math.floor((currentVal / task.requirementValue) * 100));
        const canClaim = (currentVal >= task.requirementValue) && !isClaimed && !lockedByAntiCheat;

        const card = document.createElement("div");
        card.className = "task-card";

        if (isClaimed) {
            card.classList.add("claimed");
        }

        let rewardDisplay = "";
        if (task.rewardType === "coins") {
            rewardDisplay = `<img src="items/icons/aargon-green.png" class="task-reward-icon" alt=""><span class="task-reward-value">+${task.rewardValue}</span>`;
        } else if (task.rewardType === "bp_xp") {
            rewardDisplay = `<span class="task-reward-value">+${task.rewardValue} BP XP</span>`;
        } else {
            rewardDisplay = `<span class="task-reward-value">${task.rewardValue}</span>`;
        }

        if (task.bpXpReward && task.rewardType !== "bp_xp") {
            rewardDisplay += ` <span class="task-reward-value">+${task.bpXpReward} BP XP</span>`;
        }

        const claimLabel = (typeof t === 'function') ? t('island.claim') : 'Reclamar';
        const claimedLabel = (typeof t === 'function') ? t('island.claimed') : 'Reclamado';
        const cooldownLabel = (typeof t === 'function') ? t('island.cooldown') : 'En enfriamiento';

        let btnHtml = "";
        if (isClaimed && isRepeatable) {
            if (lastClaimedTime) {
                const expireTime = lastClaimedTime + cooldownMs;
                btnHtml = `<button class="claim-btn task-timer" data-expire="${expireTime}" disabled>--:--:--</button>`;
            } else {
                btnHtml = `<button class="claim-btn" disabled>${cooldownLabel}</button>`;
            }
        } else if (isClaimed && !isRepeatable) {
            btnHtml = `<button class="claim-btn" disabled>${claimedLabel}</button>`;
        } else if (lockedByAntiCheat) {
            btnHtml = `<button class="claim-btn locked" disabled>${antiCheatMsg}</button>`;
        } else {
            btnHtml = `<button class="claim-btn ${canClaim ? "can-claim" : ""}" ${canClaim ? "" : "disabled"}>${claimLabel}</button>`;
        }

        card.innerHTML = `
                    <div class="task-card-top">
                        <div class="task-card-info">
                            <div class="task-card-title">${task.title}</div>
                            <div class="task-card-desc">${task.description}</div>
                        </div>
                        <div class="task-card-reward">${rewardDisplay}</div>
                    </div>
                    <div class="task-card-progress-row">
                        <div class="task-progress">
                            <div class="task-progress-fill" style="width: ${progressPercent}%;"></div>
                        </div>
                        <div class="task-progress-label">${Math.min(currentVal, task.requirementValue)} / ${task.requirementValue}</div>
                    </div>
                    ${btnHtml}
                `;

        if (canClaim) {
            const btn = card.querySelector(".claim-btn");
            btn.addEventListener("click", (e) => {
                e.target.innerText = (typeof t === 'function') ? t('island.claiming') : 'Procesando...';
                e.target.disabled = true;
                if (typeof ws !== 'undefined' && ws.readyState === WebSocket.OPEN) {
                    ws.send(MessagePack.encode({ type: "claim_task", taskId: taskId }));
                }
            });
        }

        tasksList.appendChild(card);
    }

    if (activeTasksInterval) clearInterval(activeTasksInterval);
    activeTasksInterval = setInterval(updateTaskTimers, 1000);
    updateTaskTimers();
}
window.renderTasksModal = renderTasksModal;

function updateTaskTimers() {
    const timers = document.querySelectorAll(".task-timer");
    const now = Date.now();

    timers.forEach(timerEl => {
        const expireTime = Number(timerEl.getAttribute("data-expire"));
        const diffMs = expireTime - now;

        if (diffMs <= 0) {
            renderTasksModal();
            if (typeof checkTaskBadge === "function") checkTaskBadge();
        } else {
            const totalSeconds = Math.floor(diffMs / 1000);
            const hours = Math.floor(totalSeconds / 3600).toString().padStart(2, "0");
            const minutes = Math.floor((totalSeconds % 3600) / 60).toString().padStart(2, "0");
            const seconds = (totalSeconds % 60).toString().padStart(2, "0");
            timerEl.innerText = `${(typeof t === 'function') ? t('island.availableIn') : 'Disponible en'} ${hours}:${minutes}:${seconds}`;
        }
    });
}
window.updateTaskTimers = updateTaskTimers;

// Re-render open achievements modal when language changes.
if (typeof window.setLang === 'function' && !window.setLang.__tasksI18nHooked) {
    const previousTasksSetLang = window.setLang;
    window.setLang = function () {
        const result = previousTasksSetLang.apply(this, arguments);
        if (tasksModal && tasksModal.style.display === 'flex') renderTasksModal();
        return result;
    };
    window.setLang.__tasksI18nHooked = true;
}
