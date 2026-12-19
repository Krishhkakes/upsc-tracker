// js/utils.js
import { State, hydrateStateFromLocalStorage, safeJSONParse } from './state.js';

export function getLocalISODate(d = new Date()) {
    const tz = d.getTimezoneOffset() * 60000;
    return new Date(d.getTime() - tz).toISOString().split('T')[0];
}

export function escapeHTML(str = '') {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// ================= GLOBAL SYLLABUS DATA LOADER =================
window.loadSyllabusData = async function() {
    if (!State.isTreeLoaded || Object.keys(State.syllabusTree).length === 0) {
        try {
            const response = await fetch('data/syllabus.json');
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            State.syllabusTree = await response.json();

            const removed = safeJSONParse('upsc_removed_topics', []);
            for (const paper in State.syllabusTree) {
                for (const sub in State.syllabusTree[paper]) {
                    State.syllabusTree[paper][sub].topics =
                        State.syllabusTree[paper][sub].topics.filter(t => !removed.includes(t.id));
                }
            }
            State.isTreeLoaded = true;
        } catch (e) {
            console.error("Failed to load syllabus.json:", e);
        }
    }

    (State.customTopics || []).forEach(topic => {
        const subjectNode = State.syllabusTree[topic.paper]?.[topic.subject];
        if (subjectNode && !subjectNode.topics.some(t => t.id === topic.id)) {
            subjectNode.topics.push({ id: topic.id, text: topic.text });
        }
    });

    for (const paper in State.syllabusTree) {
        if (paper === 'Current Affairs') continue;
        for (const sub in State.syllabusTree[paper]) {
            State.syllabusTree[paper][sub].topics.sort((a, b) => {
                const cleanA = a.text.replace(/^(Chapter\s*\d+\.?|\d+\.)\s*/i, '').trim();
                const cleanB = b.text.replace(/^(Chapter\s*\d+\.?|\d+\.)\s*/i, '').trim();
                return cleanA.localeCompare(cleanB, undefined, { numeric: true, sensitivity: 'base' });
            });
        }
    }
};

window.ensureSyllabusLoaded = window.loadSyllabusData;

// ================= TOPIC TIME & SYLLABUS LOOKUP HELPERS =================
export function getTopicTotalSeconds(topicId) {
    const t = topicId && State.pomodoroStats?.syllabusTimes?.[topicId];
    if (!t) return 0;
    const sumStages = (t.FR || 0) + (t.R1 || 0) + (t.R2 || 0) + (t.R3 || 0);
    const sumModes = (t.active || 0) + (t.passive || 0);
    return Math.max(sumStages, sumModes);
}

export function formatTopicTotalTime(secs) {
    if (!secs || secs <= 0) return '0m';
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m`;
    return `${secs}s`;
}

export function getPaperForTopicId(topicId) {
    if (!topicId) return 'General';
    for (const paper in State.syllabusTree) {
        for (const sub in State.syllabusTree[paper]) {
            if (State.syllabusTree[paper][sub].topics.some(t => t.id === topicId)) {
                return paper;
            }
        }
    }
    return 'General';
}

export function autoMatchStaticSyllabusTopics(textInput = '') {
    const rawWords = textInput.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length > 3);
    if (rawWords.length === 0) return [];

    const scoredMatches = [];
    for (const paper in State.syllabusTree) {
        if (paper === 'Current Affairs') continue;
        for (const subject in State.syllabusTree[paper]) {
            State.syllabusTree[paper][subject].topics.forEach(t => {
                let score = 0;
                const lowerTopic = t.text.toLowerCase();
                const lowerSub = subject.toLowerCase();
                rawWords.forEach(w => {
                    if (lowerTopic.includes(w)) score += 3;
                    else if (lowerSub.includes(w)) score += 1;
                });
                if (score > 0) {
                    scoredMatches.push({ topicId: t.id, paper, subject, topicText: t.text, score });
                }
            });
        }
    }
    scoredMatches.sort((a, b) => b.score - a.score);
    return scoredMatches.slice(0, 3);
}

export function getTaskPart(task) {
    const paperName = task.paper || getPaperForTopicId(task.topicId);
    if (paperName.includes('Prelims')) return 'prelims';
    if (paperName.includes('Mains')) return 'mains';
    if (paperName.includes('Optional')) return 'optional';
    if (paperName.includes('Current Affairs')) return 'ca';
    return 'other';
}

// ================= REAL-TIME AUTO-LOGGING INLINE TIMER ENGINE =================
const taskSelectedModes = {};

export const InlineTimerState = {
    activeKey: null,
    topicId: null,
    tag: 'FR',
    title: '',
    studyMode: 'active',
    isRunning: false,
    sessionSecs: 0,
    lastTickTime: 0,
    intervalId: null
};

export function getInlineTaskMode(key) {
    if (InlineTimerState.activeKey === key) return InlineTimerState.studyMode;
    return taskSelectedModes[key] || 'active';
}

export function formatInlineClock(secs) {
    const h = Math.floor(secs / 3600).toString().padStart(2, '0');
    const m = Math.floor((secs % 3600) / 60).toString().padStart(2, '0');
    const s = (secs % 60).toString().padStart(2, '0');
    return `${h}:${m}:${s}`;
}

export function recordAutoLoggedSeconds(topicId, tag, title, secondsDelta, studyType = 'active') {
    if (!secondsDelta || secondsDelta <= 0) return;
    const todayStr = getLocalISODate(new Date());

    if (!State.pomodoroStats.history) State.pomodoroStats.history = {};
    if (!State.pomodoroStats.history[todayStr]) {
        State.pomodoroStats.history[todayStr] = { focusSeconds: 0, sessions: 0, paperSeconds: {} };
    }
    if (!State.pomodoroStats.history[todayStr].paperSeconds) {
        State.pomodoroStats.history[todayStr].paperSeconds = {};
    }
    if (!State.pomodoroStats.taskTimes) State.pomodoroStats.taskTimes = {};
    if (!State.pomodoroStats.syllabusTimes) State.pomodoroStats.syllabusTimes = {};
    if (!State.pomodoroStats.ratio) State.pomodoroStats.ratio = {};
    if (!State.pomodoroStats.ratio[todayStr]) State.pomodoroStats.ratio[todayStr] = { active: 0, passive: 0 };

    State.pomodoroStats.history[todayStr].focusSeconds += secondsDelta;
    State.pomodoroStats.ratio[todayStr][studyType] = (State.pomodoroStats.ratio[todayStr][studyType] || 0) + secondsDelta;

    const paperName = getPaperForTopicId(topicId);
    State.pomodoroStats.history[todayStr].paperSeconds[paperName] =
        (State.pomodoroStats.history[todayStr].paperSeconds[paperName] || 0) + secondsDelta;

    const taskLabel = title || "Focused Study";
    State.pomodoroStats.taskTimes[taskLabel] = (State.pomodoroStats.taskTimes[taskLabel] || 0) + secondsDelta;

    if (topicId) {
        if (!State.pomodoroStats.syllabusTimes[topicId]) {
            State.pomodoroStats.syllabusTimes[topicId] = { FR: 0, R1: 0, R2: 0, R3: 0, active: 0, passive: 0 };
        }
        const stageKey = ['FR', 'R1', 'R2', 'R3'].includes(tag) ? tag : 'FR';
        State.pomodoroStats.syllabusTimes[topicId][stageKey] = (State.pomodoroStats.syllabusTimes[topicId][stageKey] || 0) + secondsDelta;
        State.pomodoroStats.syllabusTimes[topicId][studyType] = (State.pomodoroStats.syllabusTimes[topicId][studyType] || 0) + secondsDelta;
    }

    localStorage.setItem('upsc_pomodoro_stats', JSON.stringify(State.pomodoroStats));
}

function updateLiveTimerDOMBadges() {
    const key = InlineTimerState.activeKey;
    const topicId = InlineTimerState.topicId;
    const clockStr = formatInlineClock(InlineTimerState.sessionSecs);

    document.querySelectorAll(`[data-timer-clock="${key}"]`).forEach(el => {
        el.textContent = clockStr;
    });

    if (topicId) {
        const totalFormatted = `⏱️ ${formatTopicTotalTime(getTopicTotalSeconds(topicId))}`;
        document.querySelectorAll(`[data-topic-total="${topicId}"]`).forEach(el => {
            el.textContent = totalFormatted;
        });
    }
}

function refreshActivePageTimerButtons() {
    if (document.getElementById('tasks') && typeof window.renderTasks === 'function') window.renderTasks();
    if (document.getElementById('dashboard-page-wrapper') && typeof window.renderDashboardTasks === 'function') window.renderDashboardTasks();
}

window.setInlineStudyMode = function(key, mode) {
    taskSelectedModes[key] = mode;
    if (InlineTimerState.activeKey === key) {
        InlineTimerState.studyMode = mode;
    }

    document.querySelectorAll(`[data-mode-active="${key}"]`).forEach(btn => {
        btn.style.background = mode === 'active' ? 'var(--color-green)' : 'transparent';
        btn.style.color = mode === 'active' ? '#fff' : 'var(--text-light)';
    });
    document.querySelectorAll(`[data-mode-passive="${key}"]`).forEach(btn => {
        btn.style.background = mode === 'passive' ? 'var(--color-purple)' : 'transparent';
        btn.style.color = mode === 'passive' ? '#fff' : 'var(--text-light)';
    });
};

window.toggleInlineTaskTimer = function(key, explicitTopicId = null, explicitTitle = '') {
    if (InlineTimerState.activeKey && InlineTimerState.activeKey !== key) {
        clearInterval(InlineTimerState.intervalId);
        const prevBtn = document.querySelector(`[data-syl-btn="${InlineTimerState.activeKey}"]`);
        if (prevBtn) {
            prevBtn.textContent = '▶ Timer';
            prevBtn.style.background = 'var(--bg-alt)';
            prevBtn.style.color = 'var(--color-blue)';
        }
        InlineTimerState.isRunning = false;
        InlineTimerState.sessionSecs = 0;
    }

    if (InlineTimerState.activeKey !== key) {
        InlineTimerState.activeKey = key;
        InlineTimerState.studyMode = taskSelectedModes[key] || 'active';
        const foundTask = State.globalTasks.find(x => x.id === key);
        if (foundTask) {
            InlineTimerState.topicId = foundTask.topicId;
            InlineTimerState.tag = foundTask.tag || 'FR';
            InlineTimerState.title = foundTask.title;
        } else {
            InlineTimerState.topicId = explicitTopicId || key;
            InlineTimerState.tag = 'FR';
            InlineTimerState.title = explicitTitle || key;
        }
    }

    if (InlineTimerState.isRunning) {
        InlineTimerState.isRunning = false;
        clearInterval(InlineTimerState.intervalId);
        document.title = "UPSC Study Tracker";
        window.showToast?.(`⏸️ Timer Paused (Auto-logged ${formatTopicTotalTime(InlineTimerState.sessionSecs)})`, "info");
        refreshActivePageTimerButtons();
    } else {
        InlineTimerState.isRunning = true;
        InlineTimerState.lastTickTime = Date.now();
        const todayStr = getLocalISODate(new Date());
        if (!State.pomodoroStats.history) State.pomodoroStats.history = {};
        if (!State.pomodoroStats.history[todayStr]) {
            State.pomodoroStats.history[todayStr] = { focusSeconds: 0, sessions: 0, paperSeconds: {} };
        }
        if (InlineTimerState.sessionSecs === 0) {
            State.pomodoroStats.history[todayStr].sessions = (State.pomodoroStats.history[todayStr].sessions || 0) + 1;
        }

        refreshActivePageTimerButtons();

        clearInterval(InlineTimerState.intervalId);
        InlineTimerState.intervalId = setInterval(() => {
            const now = Date.now();
            const delta = Math.floor((now - InlineTimerState.lastTickTime) / 1000);
            if (delta >= 1) {
                InlineTimerState.lastTickTime += delta * 1000;
                InlineTimerState.sessionSecs += delta;
                recordAutoLoggedSeconds(
                    InlineTimerState.topicId,
                    InlineTimerState.tag,
                    InlineTimerState.title,
                    delta,
                    InlineTimerState.studyMode
                );
                document.title = `⏱️ ${formatInlineClock(InlineTimerState.sessionSecs)} — Auto-Logging...`;
                updateLiveTimerDOMBadges();
            }
        }, 500);
    }

    const sylBtn = document.querySelector(`[data-syl-btn="${key}"]`);
    if (sylBtn) {
        sylBtn.textContent = InlineTimerState.isRunning ? '⏸ Pause' : '▶ Resume';
        sylBtn.style.background = InlineTimerState.isRunning ? 'var(--color-amber)' : 'var(--color-blue)';
        sylBtn.style.color = '#fff';
    }
};

window.completeTaskAndFlushInlineTimer = function(taskId) {
    if (InlineTimerState.activeKey === taskId && InlineTimerState.isRunning) {
        clearInterval(InlineTimerState.intervalId);
        InlineTimerState.isRunning = false;
        InlineTimerState.sessionSecs = 0;
        InlineTimerState.activeKey = null;
        document.title = "UPSC Study Tracker";
    }
    window.toggleMainTask(taskId);
};

export function generateTaskCardHTML(t, todayStr) {
    const isBacklog = (!t.completed && t.date < todayStr);
    const priorityClass = ['R1', 'R2', 'R3'].includes(t.tag) ? 'High' : 'Medium';
    const isThisTaskActive = InlineTimerState.activeKey === t.id;
    const isRunning = isThisTaskActive && InlineTimerState.isRunning;
    const mode = getInlineTaskMode(t.id);
    const clockStr = isThisTaskActive ? formatInlineClock(InlineTimerState.sessionSecs) : '00:00:00';
    const totalTopicSecs = getTopicTotalSeconds(t.topicId);
    const safeId = escapeHTML(t.id);

    return `
        <div class="task-card priority-${priorityClass} ${t.completed ? 'completed' : ''}" id="task-card-${safeId}" style="${isThisTaskActive ? 'border: 2px solid var(--color-blue); background: var(--bg-hover);' : ''}">
            <div class="task-left">
                <input type="checkbox" ${t.completed ? 'checked' : ''} onchange="window.completeTaskAndFlushInlineTimer('${safeId}')">
                <div class="task-info">
                    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                        <span class="task-card-title">${escapeHTML(t.title)}</span>
                        <span class="topic-time-pill" data-topic-total="${escapeHTML(t.topicId)}" title="Total Cumulative Study Time for this Topic">⏱️ ${formatTopicTotalTime(totalTopicSecs)}</span>
                    </div>
                    <div class="task-badges">
                        <span class="badge badge-cat">${escapeHTML(t.category)} • ${escapeHTML(t.tag)}</span>
                        <span class="badge-date ${isBacklog ? 'badge-overdue' : ''}">${isBacklog ? '⚠️ Backlog: ' : '📅 '} ${escapeHTML(t.date)}</span>
                    </div>
                </div>
            </div>

            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; justify-content:flex-end;">
                ${!t.completed ? `
                    <div class="inline-timer-bar" style="display:flex; align-items:center; gap:6px; background:var(--bg-alt); padding:5px 10px; border-radius:20px; border:1px solid ${isThisTaskActive ? 'var(--color-blue)' : 'var(--border-main)'};">
                        <button type="button" data-mode-active="${safeId}" onclick="window.setInlineStudyMode('${safeId}', 'active')"
                            style="border:none; padding:3px 8px; border-radius:12px; font-size:0.72rem; font-weight:800; cursor:pointer; background:${mode === 'active' ? 'var(--color-green)' : 'transparent'}; color:${mode === 'active' ? '#fff' : 'var(--text-light)'};">
                            🔥 Active
                        </button>
                        <button type="button" data-mode-passive="${safeId}" onclick="window.setInlineStudyMode('${safeId}', 'passive')"
                            style="border:none; padding:3px 8px; border-radius:12px; font-size:0.72rem; font-weight:800; cursor:pointer; background:${mode === 'passive' ? 'var(--color-purple)' : 'transparent'}; color:${mode === 'passive' ? '#fff' : 'var(--text-light)'};">
                            📖 Passive
                        </button>
                        <span data-timer-clock="${safeId}" style="font-family:monospace; font-size:0.9rem; font-weight:800; color:${isRunning ? 'var(--color-blue)' : 'var(--text-main)'}; min-width:66px; text-align:center;">
                            ${clockStr}
                        </span>
                        <button type="button" onclick="window.toggleInlineTaskTimer('${safeId}')"
                            style="background:${isRunning ? 'var(--color-amber)' : 'var(--color-blue)'}; color:#fff; border:none; padding:4px 10px; border-radius:14px; font-size:0.75rem; font-weight:700; cursor:pointer;">
                            ${isRunning ? '⏸ Pause' : (isThisTaskActive && InlineTimerState.sessionSecs > 0 ? '▶ Resume' : '▶ Start')}
                        </button>
                    </div>
                ` : ''}
                <button class="task-delete-btn" onclick="window.deleteTask('${safeId}')" title="Delete Task">✕</button>
            </div>
        </div>
    `;
}

// ================= TOAST NOTIFICATIONS =================
window.showToast = function(message, type = 'info') {
    let container = document.getElementById('toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toast-container';
        document.body.appendChild(container);
    }
    const colors = { info: 'var(--color-blue)', success: 'var(--color-green)', error: 'var(--color-red)' };
    const toast = document.createElement('div');
    toast.className = 'upsc-toast';
    toast.style.borderLeftColor = colors[type] || colors.info;
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transition = 'opacity 0.3s ease';
        setTimeout(() => toast.remove(), 300);
    }, 2800);
};

// ================= GRANULAR RESET CONTROL CENTER MODAL =================
window.openResetCenterModal = function() {
    let modal = document.getElementById('reset-center-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'reset-center-modal';
        modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.72); z-index:9999; display:flex; align-items:center; justify-content:center; padding:20px; backdrop-filter:blur(4px);';
        document.body.appendChild(modal);
    }

    modal.innerHTML = `
        <div style="background:var(--bg-card); border:1px solid var(--border-main); width:100%; max-width:520px; border-radius:16px; padding:26px; box-shadow:0 20px 50px rgba(0,0,0,0.4);">
            <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid var(--border-light); padding-bottom:12px; margin-bottom:16px;">
                <h3 style="margin:0; color:var(--text-main);">🔄 Granular Reset Control Center</h3>
                <button onclick="document.getElementById('reset-center-modal').style.display='none'" style="background:none; border:none; font-size:1.3rem; color:var(--text-light); cursor:pointer;">✕</button>
            </div>
            <div style="display:flex; flex-direction:column; gap:12px; margin-bottom:22px;">
                <label style="display:flex; align-items:center; gap:12px; padding:12px; border-radius:10px; background:var(--bg-alt); border:1px solid var(--border-main); cursor:pointer;">
                    <input type="checkbox" id="rst-tasks" style="width:18px; height:18px;">
                    <div style="font-weight:700; color:var(--text-main);">1. Reset All Tasks & Revisions Schedule</div>
                </label>
                <label style="display:flex; align-items:center; gap:12px; padding:12px; border-radius:10px; background:var(--bg-alt); border:1px solid var(--border-main); cursor:pointer;">
                    <input type="checkbox" id="rst-timer" style="width:18px; height:18px;">
                    <div style="font-weight:700; color:var(--text-main);">2. Reset Timer & Study Hours History</div>
                </label>
                <label style="display:flex; align-items:center; gap:12px; padding:12px; border-radius:10px; background:var(--bg-alt); border:1px solid var(--border-main); cursor:pointer;">
                    <input type="checkbox" id="rst-syllabus" style="width:18px; height:18px;">
                    <div style="font-weight:700; color:var(--text-main);">3. Reset Syllabus Progress Checkboxes (FR/R1/R2/R3/N)</div>
                </label>
                <label style="display:flex; align-items:center; gap:12px; padding:12px; border-radius:10px; background:var(--bg-alt); border:1px solid var(--border-main); cursor:pointer;">
                    <input type="checkbox" id="rst-quiz" style="width:18px; height:18px;">
                    <div style="font-weight:700; color:var(--text-main);">4. Reset Mock Quiz Data (Mistakes, Heatmap & Trajectory)</div>
                </label>
            </div>
            <div style="display:flex; justify-content:space-between; gap:10px;">
                <button onclick="document.querySelectorAll('#reset-center-modal input[type=checkbox]').forEach(c => c.checked = true)" style="padding:10px 14px; border-radius:8px; border:1px solid var(--border-main); background:var(--bg-alt); color:var(--text-main); cursor:pointer; font-weight:600; font-size:0.85rem;">Select All 4</button>
                <div style="display:flex; gap:10px;">
                    <button onclick="document.getElementById('reset-center-modal').style.display='none'" style="padding:10px 16px; border-radius:8px; border:1px solid var(--border-main); background:var(--bg-alt); color:var(--text-main); cursor:pointer; font-weight:600;">Cancel</button>
                    <button class="btn-primary" style="background:var(--color-red);" onclick="window.executeGranularReset()">🗑️ Reset Selected</button>
                </div>
            </div>
        </div>
    `;
    modal.style.display = 'flex';
};

window.executeGranularReset = async function() {
    const rTasks = document.getElementById('rst-tasks')?.checked;
    const rTimer = document.getElementById('rst-timer')?.checked;
    const rSyllabus = document.getElementById('rst-syllabus')?.checked;
    const rQuiz = document.getElementById('rst-quiz')?.checked;

    if (!rTasks && !rTimer && !rSyllabus && !rQuiz) return alert("Select at least one module to reset.");
    if (!confirm("Permanently reset the selected modules?")) return;

    if (rTasks) localStorage.setItem('upsc_tasks_data', JSON.stringify([]));
    if (rTimer) {
        localStorage.setItem('upsc_pomodoro_stats', JSON.stringify({ history: {}, taskTimes: {}, syllabusTimes: {}, ratio: {} }));
        localStorage.setItem('upsc_timer_durations', JSON.stringify({ focus: 25 * 60, break: 5 * 60 }));
    }
    if (rSyllabus) {
        const keysToRemove = [];
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k && k.startsWith('upsc_cb_') && !k.startsWith('upsc_cb_note_') && !k.startsWith('upsc_cb_link_') && k !== 'upsc_cb_saved_quizzes' && k !== 'upsc_cb_master_notes') {
                keysToRemove.push(k);
            }
        }
        keysToRemove.forEach(k => localStorage.removeItem(k));
    }
    if (rQuiz) {
        localStorage.setItem('upsc_mistake_notebook', JSON.stringify([]));
        localStorage.setItem('upsc_memory_heatmap', JSON.stringify({}));
        localStorage.setItem('upsc_mock_history', JSON.stringify({}));
        localStorage.setItem('upsc_attempted_tests', JSON.stringify([]));
    }

    hydrateStateFromLocalStorage();
    if (typeof window.pushToCloud === 'function') await window.pushToCloud(true);
    document.getElementById('reset-center-modal').style.display = 'none';
    setTimeout(() => location.reload(), 400);
};

window.resetAppStats = window.openResetCenterModal;

window.toggleOptionalFocus = function() {
    const body = document.body;
    const btn = document.getElementById('fab-optional-focus');
    const btnText = document.getElementById('fab-text');
    const isActive = body.classList.toggle('optional-focus');
    if (btnText) btnText.textContent = isActive ? "Exit Optional Mode" : "Enter Optional Mode";
    if (btn) btn.classList.toggle('active', isActive);
    window.showToast(isActive ? "🎯 Optional Focus Mode Enabled" : "All Subjects Restored", "info");
    if (document.getElementById('task-list-container') && typeof window.renderTasks === 'function') window.renderTasks();
};

export function debounce(func, delay) {
    let timeout;
    return function(...args) {
        clearTimeout(timeout);
        timeout = setTimeout(() => func.apply(this, args), delay);
    };
}

window.toggleDarkMode = function() {
    const isDark = document.body.classList.toggle('dark-mode');
    localStorage.setItem('upsc_dark_mode', isDark);
    window.showToast(isDark ? "🌙 Dark Mode On" : "☀️ Light Mode On", "info");
};

window.exportBackupData = function() {
    const backup = {};
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('upsc_')) backup[key] = localStorage.getItem(key);
    }
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `upsc-tracker-backup-${getLocalISODate(new Date())}.json`;
    a.click();
    URL.revokeObjectURL(url);
    window.showToast("📥 Full Backup Downloaded!", "success");
};

window.importBackupData = function(event) {
    const file = event.target.files[0];
    if (!file) return;
    if (!confirm("Restore from this backup file? Current data will be overwritten.")) {
        event.target.value = '';
        return;
    }
    const reader = new FileReader();
    reader.onload = async (e) => {
        try {
            const data = JSON.parse(e.target.result);
            Object.keys(data).forEach(k => {
                if (k.startsWith('upsc_')) localStorage.setItem(k, data[k]);
            });
            hydrateStateFromLocalStorage();
            if (typeof window.pushToCloud === 'function') await window.pushToCloud(true);
            setTimeout(() => location.reload(), 500);
        } catch (err) {
            alert("Invalid backup JSON file.");
        }
    };
    reader.readAsText(file);
};