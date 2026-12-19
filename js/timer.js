// js/timer.js
import { State } from './state.js';
import { getLocalISODate, escapeHTML, getPaperForTopicId } from './utils.js';
import { registerPageCleanup } from './router.js';

let activeTimerType = 'pomodoro';
let timerInterval = null;
let timerTimeLeft = State.customDurations.focus || 1500;
let timerIsRunning = false;
let timerMode = 'focus';
let sessionInitialDuration = State.customDurations.focus || 1500;
let timerExpectedEndTime = 0;

let stopwatchInterval = null;
let stopwatchSecs = 0;
let stopwatchIsRunning = false;
let stopwatchStartTime = 0;
let timerActiveTaskId = "";

// Mains Enforcer state
let enforcerInterval = null;
let enforcerQ = 1;
let enforcerTimeLeft = 0;
let enforcerExpectedEndTime = 0;
window.enfTotal10 = 10;
window.enfTotal15 = 10;

window.initTimerPage = async function() {
    await window.loadSyllabusData();

    registerPageCleanup(() => {
        if (enforcerInterval) {
            clearInterval(enforcerInterval);
            enforcerInterval = null;
        }
    });

    window.renderTimerTasks();
    window.renderTimerStats();
    window.renderTimeTable();

    // Only load saved duration if timer isn't actively running in background
    if (!timerIsRunning) {
        timerTimeLeft = State.customDurations[timerMode] || (timerMode === 'break' ? 300 : 1500);
        sessionInitialDuration = timerTimeLeft;
    }

    // Restore active view & tab UI when returning to Timer page
    document.querySelectorAll('.type-btn').forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-type') === activeTimerType);
    });
    const pomoView = document.getElementById('view-pomodoro');
    const swView = document.getElementById('view-stopwatch');
    if (pomoView) pomoView.style.display = activeTimerType === 'pomodoro' ? 'block' : 'none';
    if (swView) swView.style.display = activeTimerType === 'stopwatch' ? 'block' : 'none';

    document.querySelectorAll('.timer-tab').forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-mode') === timerMode);
    });
    const labelEl = document.getElementById('timer-label');
    if (labelEl) labelEl.textContent = timerMode === 'break' ? 'Break' : 'Focus';

    updateTimerDisplayInputs();
    updateStopwatchDisplay();

    document.querySelectorAll('.type-btn').forEach(btn => {
        btn.onclick = () => {
            document.querySelectorAll('.type-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            activeTimerType = btn.getAttribute('data-type');
            if (pomoView) pomoView.style.display = activeTimerType === 'pomodoro' ? 'block' : 'none';
            if (swView) swView.style.display = activeTimerType === 'stopwatch' ? 'block' : 'none';
        };
    });

    document.querySelectorAll('.timer-tab').forEach(tab => {
        tab.onclick = () => {
            const mode = tab.getAttribute('data-mode');
            if (mode) window.setTimerMode(mode);
        };
    });

    const playBtn = document.getElementById('btn-play');
    const pauseBtn = document.getElementById('btn-pause');
    const resetBtn = document.getElementById('btn-reset');
    const skipBtn = document.getElementById('btn-skip');

    if (playBtn) playBtn.onclick = () => { if (!timerIsRunning) window.toggleTimer(); };
    if (pauseBtn) pauseBtn.onclick = () => { if (timerIsRunning) window.toggleTimer(); };
    if (resetBtn) resetBtn.onclick = window.resetTimer;
    if (skipBtn) skipBtn.onclick = () => window.setTimerMode(timerMode === 'focus' ? 'break' : 'focus');

    const hInp = document.getElementById('t-hours');
    const mInp = document.getElementById('t-mins');
    const sInp = document.getElementById('t-secs');

    const handleManualTimeChange = () => {
        if (timerIsRunning || !hInp || !mInp || !sInp) return;
        let h = Math.max(0, parseInt(hInp.value, 10) || 0);
        let m = Math.max(0, parseInt(mInp.value, 10) || 0);
        let s = Math.max(0, parseInt(sInp.value, 10) || 0);

        if (s > 59) { m += Math.floor(s / 60); s %= 60; }
        if (m > 59) { h += Math.floor(m / 60); m %= 60; }

        hInp.value = h.toString().padStart(2, '0');
        mInp.value = m.toString().padStart(2, '0');
        sInp.value = s.toString().padStart(2, '0');

        const totalSecs = Math.max(1, (h * 3600) + (m * 60) + s);
        State.customDurations[timerMode] = totalSecs;
        localStorage.setItem('upsc_timer_durations', JSON.stringify(State.customDurations));

        timerTimeLeft = totalSecs;
        sessionInitialDuration = totalSecs;
    };

    if (hInp && mInp && sInp) {
        hInp.onchange = handleManualTimeChange;
        mInp.onchange = handleManualTimeChange;
        sInp.onchange = handleManualTimeChange;

        const attachWheel = (inp, max) => {
            inp.addEventListener('wheel', (e) => {
                if (timerIsRunning) return;
                e.preventDefault();
                let val = parseInt(inp.value, 10) || 0;
                val = e.deltaY < 0 ? (val >= max ? 0 : val + 1) : (val <= 0 ? max : val - 1);
                inp.value = val.toString().padStart(2, '0');
                handleManualTimeChange();
            }, { passive: false });
        };

        attachWheel(hInp, 99);
        attachWheel(mInp, 59);
        attachWheel(sInp, 59);
    }

    window.adjTime = function(type, dir) {
        if (timerIsRunning) return;
        const inp = document.getElementById(`t-${type === 'h' ? 'hours' : (type === 'm' ? 'mins' : 'secs')}`);
        if (!inp) return;
        const max = type === 'h' ? 99 : 59;
        let val = (parseInt(inp.value, 10) || 0) + dir;
        if (val < 0) val = max;
        if (val > max) val = 0;
        inp.value = val.toString().padStart(2, '0');
        handleManualTimeChange();
    };

    const swPlay = document.getElementById('sw-btn-play');
    const swPause = document.getElementById('sw-btn-pause');
    const swReset = document.getElementById('sw-btn-reset');
    const swSave = document.getElementById('sw-btn-save');

    if (swPlay) swPlay.onclick = () => { if (!stopwatchIsRunning) window.toggleStopwatch(); };
    if (swPause) swPause.onclick = () => { if (stopwatchIsRunning) window.toggleStopwatch(); };
    if (swReset) swReset.onclick = window.resetStopwatch;
    if (swSave) {
        swSave.onclick = () => {
            if (stopwatchSecs > 0) {
                recordSession(stopwatchSecs);
                window.resetStopwatch();
                window.showToast?.("⏱️ Stopwatch time logged & graph updated!", "success");
            } else {
                alert("No stopwatch time recorded yet.");
            }
        };
    }

    const taskSelect = document.getElementById('timer-task-select');
    if (taskSelect) taskSelect.onchange = (e) => { timerActiveTaskId = e.target.value; };

    const mainFilterEl = document.getElementById('time-table-filter');
    const subFilterEl = document.getElementById('time-table-sub-filter');

    if (mainFilterEl && subFilterEl) {
        mainFilterEl.onchange = () => {
            const mainFilter = mainFilterEl.value;
            const subjects = new Set();

            for (const paper in State.syllabusTree) {
                if (mainFilter !== 'all') {
                    if (mainFilter === 'prelims' && !paper.includes('Prelims')) continue;
                    if (mainFilter === 'mains' && !paper.includes('Mains')) continue;
                    if (mainFilter === 'optional' && !paper.includes('Optional')) continue;
                    if (mainFilter === 'ca' && !paper.includes('Current Affairs')) continue;
                }
                for (const subject in State.syllabusTree[paper]) {
                    subjects.add(subject);
                }
            }

            subFilterEl.innerHTML = '<option value="all">All Subjects</option>' +
                Array.from(subjects).map(sub => `<option value="${escapeHTML(sub)}">${escapeHTML(sub)}</option>`).join('');

            window.renderTimeTable();
        };

        subFilterEl.onchange = window.renderTimeTable;
    }
};

function updateTimerDisplayInputs() {
    const hInp = document.getElementById('t-hours');
    const mInp = document.getElementById('t-mins');
    const sInp = document.getElementById('t-secs');

    const h = Math.floor(timerTimeLeft / 3600);
    const m = Math.floor((timerTimeLeft % 3600) / 60);
    const s = timerTimeLeft % 60;

    if (timerIsRunning) {
        const timeStr = `${h > 0 ? h + ':' : ''}${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
        document.title = `⏳ ${timeStr} — UPSC Tracker`;
    } else {
        document.title = `UPSC Study Tracker`;
    }

    if (!hInp || !mInp || !sInp) return;

    if (document.activeElement !== hInp) hInp.value = h.toString().padStart(2, '0');
    if (document.activeElement !== mInp) mInp.value = m.toString().padStart(2, '0');
    if (document.activeElement !== sInp) sInp.value = s.toString().padStart(2, '0');

    hInp.disabled = timerIsRunning;
    mInp.disabled = timerIsRunning;
    sInp.disabled = timerIsRunning;
}

window.setTimerMode = function(mode) {
    timerMode = mode;
    timerIsRunning = false;
    clearInterval(timerInterval);

    const defaultTime = mode === 'break' ? 300 : 1500;
    timerTimeLeft = State.customDurations[mode] || defaultTime;
    sessionInitialDuration = timerTimeLeft;

    const labelEl = document.getElementById('timer-label');
    if (labelEl) labelEl.textContent = mode === 'break' ? 'Break' : 'Focus';

    document.querySelectorAll('.timer-tab').forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-mode') === mode);
    });
    updateTimerDisplayInputs();
};

window.resetTimer = function() { window.setTimerMode(timerMode); };

window.toggleTimer = function() {
    timerIsRunning = !timerIsRunning;
    if (timerIsRunning) {
        timerExpectedEndTime = Date.now() + (timerTimeLeft * 1000);
        updateTimerDisplayInputs();

        timerInterval = setInterval(() => {
            const remaining = Math.round((timerExpectedEndTime - Date.now()) / 1000);

            if (remaining > 0) {
                if (timerTimeLeft !== remaining) {
                    timerTimeLeft = remaining;
                    updateTimerDisplayInputs();
                }
            } else {
                clearInterval(timerInterval);
                timerIsRunning = false;
                timerTimeLeft = 0;
                updateTimerDisplayInputs();

                const audio = document.getElementById('enforcer-alarm');
                if (audio) audio.play().catch(() => {});

                if (timerMode === 'focus') {
                    recordSession(sessionInitialDuration);
                    window.showToast?.("🎉 Focus session complete! Time for a break.", "success");
                    window.setTimerMode('break');
                } else {
                    window.showToast?.("⚡ Break over! Ready for next focus block.", "info");
                    window.setTimerMode('focus');
                }
            }
        }, 250);
    } else {
        updateTimerDisplayInputs();
        clearInterval(timerInterval);
    }
};

function updateStopwatchDisplay() {
    const swEl = document.getElementById('sw-display');
    if (!swEl) return;
    const h = Math.floor(stopwatchSecs / 3600);
    const m = Math.floor((stopwatchSecs % 3600) / 60);
    const s = stopwatchSecs % 60;
    swEl.textContent = `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

window.toggleStopwatch = function() {
    stopwatchIsRunning = !stopwatchIsRunning;
    if (stopwatchIsRunning) {
        stopwatchStartTime = Date.now() - (stopwatchSecs * 1000);
        stopwatchInterval = setInterval(() => {
            const newSecs = Math.floor((Date.now() - stopwatchStartTime) / 1000);
            if (newSecs !== stopwatchSecs) {
                stopwatchSecs = newSecs;
                updateStopwatchDisplay();
            }
        }, 250);
    } else {
        clearInterval(stopwatchInterval);
    }
};

window.resetStopwatch = function() {
    stopwatchIsRunning = false;
    clearInterval(stopwatchInterval);
    stopwatchSecs = 0;
    updateStopwatchDisplay();
};

function recordSession(secondsLogged) {
    const todayStr = getLocalISODate(new Date());
    const studyType = document.querySelector('input[name="study_type"]:checked')?.value || 'active';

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

    State.pomodoroStats.history[todayStr].focusSeconds += secondsLogged;
    State.pomodoroStats.history[todayStr].sessions += 1;
    State.pomodoroStats.ratio[todayStr][studyType] = (State.pomodoroStats.ratio[todayStr][studyType] || 0) + secondsLogged;

    const selEl = document.getElementById('timer-task-select');
    if (selEl && selEl.value) timerActiveTaskId = selEl.value;

    let activeTaskTitle = "Uncategorized Session";
    let topicId = null;
    let tag = 'FR';
    let paperName = 'General';

    if (timerActiveTaskId) {
        const t = State.globalTasks.find(x => x.id === timerActiveTaskId);
        if (t) {
            activeTaskTitle = t.title;
            topicId = t.topicId;
            tag = t.tag || 'FR';
            paperName = t.paper || getPaperForTopicId(t.topicId);
        }
    }

    State.pomodoroStats.history[todayStr].paperSeconds[paperName] =
        (State.pomodoroStats.history[todayStr].paperSeconds[paperName] || 0) + secondsLogged;

    State.pomodoroStats.taskTimes[activeTaskTitle] = (State.pomodoroStats.taskTimes[activeTaskTitle] || 0) + secondsLogged;

    if (topicId) {
        if (!State.pomodoroStats.syllabusTimes[topicId]) {
            State.pomodoroStats.syllabusTimes[topicId] = { FR: 0, R1: 0, R2: 0, R3: 0, active: 0, passive: 0 };
        }
        const st = State.pomodoroStats.syllabusTimes[topicId];
        if (st.active === undefined) st.active = 0;
        if (st.passive === undefined) st.passive = 0;
        if (st[tag] !== undefined) st[tag] += secondsLogged;
        st[studyType] += secondsLogged;
    }

    localStorage.setItem('upsc_pomodoro_stats', JSON.stringify(State.pomodoroStats));

    window.updateRatioDisplay?.();
    window.pushToCloud?.(true);
    window.renderTimerStats();
    window.renderTimeTable();
}

window.renderTimerStats = function() {
    if (!document.getElementById('stat-focus-time')) return;

    let totalSecs7D = 0, totalSessions = 0, daysActive7D = 0, currentStreak = 0;

    for (const date in State.pomodoroStats.history) {
        totalSessions += State.pomodoroStats.history[date].sessions || 0;
    }

    const d = new Date();
    let countingStreak = true;
    const last7DaysData = [];

    for (let i = 0; i < 7; i++) {
        const cellDate = new Date(d);
        cellDate.setDate(cellDate.getDate() - i);
        const dateStr = getLocalISODate(cellDate);

        const daySecs = Number(State.pomodoroStats.history?.[dateStr]?.focusSeconds) || 0;
        totalSecs7D += daySecs;
        if (daySecs > 0) daysActive7D++;

        last7DaysData.unshift({
            label: cellDate.toLocaleDateString('en-US', { weekday: 'short' }),
            seconds: daySecs,
            isToday: i === 0
        });

        if (daySecs > 0) {
            if (countingStreak) currentStreak++;
        } else if (i !== 0) {
            countingStreak = false;
        }
    }

    if (countingStreak && currentStreak >= 7) {
        for (let i = 7; i < 365; i++) {
            const cellDate = new Date(d);
            cellDate.setDate(cellDate.getDate() - i);
            const dateStr = getLocalISODate(cellDate);
            if ((State.pomodoroStats.history?.[dateStr]?.focusSeconds || 0) > 0) currentStreak++;
            else break;
        }
    }

    const formatHrsMins = (secs) => `${Math.floor(secs / 3600)}h ${Math.floor((secs % 3600) / 60)}m`;
    const formatShort = (secs) => {
        if (secs <= 0) return '';
        const h = Math.floor(secs / 3600);
        const m = Math.floor((secs % 3600) / 60);
        if (h > 0) return `${h}h${m > 0 ? m + 'm' : ''}`;
        return m > 0 ? `${m}m` : `${secs}s`;
    };

    const avgSecs = daysActive7D === 0 ? 0 : Math.floor(totalSecs7D / daysActive7D);
    const todayStr = getLocalISODate(new Date());
    const todaySecs = Number(State.pomodoroStats.history?.[todayStr]?.focusSeconds) || 0;

    const todayEl = document.getElementById('stat-focus-today');
    if (todayEl) todayEl.textContent = formatHrsMins(todaySecs);

    document.getElementById('stat-focus-time').textContent = formatHrsMins(totalSecs7D);
    document.getElementById('stat-sessions').textContent = totalSessions;
    document.getElementById('stat-avg-focus').textContent = formatHrsMins(avgSecs);
    document.getElementById('stat-streak').textContent = currentStreak;

    const barChart = document.getElementById('timer-bar-chart');
    if (barChart) {
        const maxSecs = Math.max(...last7DaysData.map(item => item.seconds), 1);
        barChart.innerHTML = last7DaysData.map(data => {
            const barPx = data.seconds > 0 ? Math.max(Math.round((data.seconds / maxSecs) * 110), 10) : 4;
            const barColor = data.isToday ? 'var(--color-blue)' : (data.seconds > 0 ? 'var(--color-red)' : 'var(--border-main)');
            return `
                <div class="timer-bar-wrap" style="height: 100%; justify-content: flex-end;" title="${data.label}: ${formatHrsMins(data.seconds)}">
                    <span style="font-size: 0.65rem; font-weight: 700; color: var(--text-muted); margin-bottom: 2px;">${formatShort(data.seconds)}</span>
                    <div class="timer-bar" style="height: ${barPx}px; background: ${barColor}; width: 26px; border-radius: 5px 5px 0 0;"></div>
                    <div class="timer-bar-label" style="font-weight: ${data.isToday ? '800' : '500'}; color: ${data.isToday ? 'var(--color-blue)' : 'var(--text-light)'};">${data.label}</div>
                </div>
            `;
        }).join('');
    }

    if (!State.pomodoroStats.taskTimes) State.pomodoroStats.taskTimes = {};
    const sortedTasks = Object.entries(State.pomodoroStats.taskTimes).sort((a, b) => b[1] - a[1]);
    const totalTaskSecs = sortedTasks.reduce((sum, item) => sum + item[1], 0);

    document.getElementById('task-ring-total').textContent = formatHrsMins(totalTaskSecs);

    const ringChart = document.getElementById('task-ring-chart');
    const legendList = document.getElementById('task-legend-list');
    const colors = ['#ef4444', '#3b82f6', '#f59e0b', '#10b981', '#8b5cf6', '#ec4899', '#64748b'];

    if (totalTaskSecs === 0) {
        ringChart.style.background = 'var(--bg-hover)';
        legendList.innerHTML = '<div class="empty-state" style="padding:10px;">No task focus recorded.</div>';
    } else {
        const gradientStr = [];
        let currentAngle = 0;
        let legendHtml = '';
        sortedTasks.forEach((item, index) => {
            const color = colors[index % colors.length];
            const pct = (item[1] / totalTaskSecs) * 100;
            gradientStr.push(`${color} ${currentAngle}% ${currentAngle + pct}%`);
            currentAngle += pct;
            legendHtml += `
                <div class="task-legend-item">
                    <div class="task-legend-color" style="background:${color};"></div>
                    <span style="flex:1; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${escapeHTML(item[0])}">${escapeHTML(item[0])}</span>
                    <span style="font-weight:bold; color:var(--text-main);">${Math.round(pct)}%</span>
                </div>
            `;
        });
        ringChart.style.background = `conic-gradient(${gradientStr.join(', ')})`;
        legendList.innerHTML = legendHtml;
    }
};

window.renderTimeTable = function() {
    const tbody = document.getElementById('study-time-tbody');
    const filterEl = document.getElementById('time-table-filter');
    if (!tbody || !filterEl) return;

    const filter = filterEl.value;
    const subFilter = document.getElementById('time-table-sub-filter')?.value || 'all';
    let html = '';

    const formatHM = (secs) => {
        if (!secs || secs === 0) return `<span class="td-zero">0h 0m</span>`;
        return `${Math.floor(secs / 3600)}h ${Math.floor((secs % 3600) / 60)}m`;
    };

    for (const paper in State.syllabusTree) {
        if (filter !== 'all') {
            if (filter === 'prelims' && !paper.includes('Prelims')) continue;
            if (filter === 'mains' && !paper.includes('Mains')) continue;
            if (filter === 'optional' && !paper.includes('Optional')) continue;
            if (filter === 'ca' && !paper.includes('Current Affairs')) continue;
        }

        for (const subject in State.syllabusTree[paper]) {
            if (subFilter !== 'all' && subject !== subFilter) continue;

            State.syllabusTree[paper][subject].topics.forEach(t => {
                const times = State.pomodoroStats.syllabusTimes?.[t.id] || { FR: 0, R1: 0, R2: 0, R3: 0, active: 0, passive: 0 };
                const activeT = times.active || 0;
                const passiveT = times.passive || 0;
                const total = (times.FR || 0) + (times.R1 || 0) + (times.R2 || 0) + (times.R3 || 0);

                if (filter === 'all' && subFilter === 'all' && total === 0 && activeT === 0 && passiveT === 0) return;

                html += `<tr>
                    <td>${escapeHTML(t.text)} <span style="font-size:0.7em;color:var(--text-faded);">(${escapeHTML(subject)})</span></td>
                    <td style="text-align: center;">${formatHM(times.FR)}</td>
                    <td style="text-align: center;">${formatHM(times.R1)}</td>
                    <td style="text-align: center;">${formatHM(times.R2)}</td>
                    <td style="text-align: center;">${formatHM(times.R3)}</td>
                    <td style="text-align: center; color: var(--color-green);">${formatHM(activeT)}</td>
                    <td style="text-align: center; color: var(--text-light);">${formatHM(passiveT)}</td>
                    <td style="text-align: center; font-weight:bold; color: var(--text-main);">${formatHM(total)}</td>
                </tr>`;
            });
        }
    }
    tbody.innerHTML = html || `<tr><td colspan="8" style="text-align:center; padding: 20px; color: var(--text-faded);">No study sessions logged yet for this filter. Select a subject above to view all topics.</td></tr>`;
};

window.renderTimerTasks = function() {
    const select = document.getElementById('timer-task-select');
    const sidebar = document.getElementById('timer-today-list');
    if (!select || !sidebar) return;

    const pendingTaskFromRedirect = localStorage.getItem('upsc_pending_timer_task');
    if (pendingTaskFromRedirect) {
        timerActiveTaskId = pendingTaskFromRedirect;
        localStorage.removeItem('upsc_pending_timer_task');
    }

    const todayStr = getLocalISODate(new Date());
    const pendingTasks = State.globalTasks.filter(t => t.date <= todayStr && !t.completed);

    select.innerHTML = '<option value="">No task selected ⌄</option>' +
        pendingTasks.map(t => `<option value="${escapeHTML(t.id)}" ${t.id === timerActiveTaskId ? 'selected' : ''}>${escapeHTML(t.title)} [${escapeHTML(t.tag)}]</option>`).join('');

    sidebar.innerHTML = pendingTasks.map(t => `
        <div class="timer-task-item">
            <div class="timer-task-left">
                <input type="checkbox" onchange="window.toggleMainTask('${escapeHTML(t.id)}')">
                <div class="timer-task-info">
                    <div class="timer-task-title" title="${escapeHTML(t.title)}">${escapeHTML(t.title)}</div>
                    <div class="timer-task-sub">${escapeHTML(t.category)} • ${escapeHTML(t.tag)}</div>
                </div>
            </div>
            <button class="timer-task-play" onclick="window.promptStartTaskTimer('${escapeHTML(t.id)}')" title="Choose Active/Passive & Start">▶</button>
        </div>
    `).join('') || '<div class="empty-state">All caught up for today!</div>';
};

window.promptStartTaskTimer = function(taskId) {
    const task = State.globalTasks.find(t => t.id === taskId);
    const taskTitle = task ? task.title : 'Selected Task';

    let modal = document.getElementById('timer-mode-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'timer-mode-modal';
        modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.72); z-index:9999; display:flex; align-items:center; justify-content:center; padding:20px; backdrop-filter:blur(4px);';
        document.body.appendChild(modal);
    }

    const safeId = escapeHTML(taskId);
    modal.innerHTML = `
        <div style="background:var(--bg-card); border:1px solid var(--border-main); width:100%; max-width:400px; border-radius:14px; padding:22px; text-align:center; box-shadow:0 20px 45px rgba(0,0,0,0.35);">
            <h3 style="margin:0 0 8px 0; color:var(--text-main);">Start Focus Session</h3>
            <p style="font-size:0.86rem; color:var(--text-muted); margin-bottom:18px;">${escapeHTML(taskTitle)}</p>
            <div style="display:flex; gap:10px; margin-bottom:12px;">
                <button class="btn-primary" style="flex:1; background:var(--color-green);" onclick="document.getElementById('timer-mode-modal').style.display='none'; window.setTimerActiveTask('${safeId}', 'active');">🔥 Active (Notes)</button>
                <button class="btn-primary" style="flex:1; background:var(--color-purple);" onclick="document.getElementById('timer-mode-modal').style.display='none'; window.setTimerActiveTask('${safeId}', 'passive');">📖 Passive (Video)</button>
            </div>
            <button onclick="document.getElementById('timer-mode-modal').style.display='none'" style="background:none; border:none; color:var(--text-light); cursor:pointer; font-size:0.82rem; font-weight:600;">Cancel</button>
        </div>
    `;
    modal.style.display = 'flex';
};

window.setTimerActiveTask = function(id, studyMode = null) {
    timerActiveTaskId = id;
    const sel = document.getElementById('timer-task-select');
    if (sel) sel.value = id;

    if (studyMode) {
        const radio = document.querySelector(`input[name="study_type"][value="${studyMode}"]`);
        if (radio) radio.checked = true;
    }

    document.querySelector('.type-btn[data-type="pomodoro"]')?.click();
    if (timerMode !== 'focus') window.setTimerMode('focus');
    if (!timerIsRunning) window.toggleTimer();
    window.showToast?.(`⏳ Timer started (${(studyMode || 'active').toUpperCase()} mode)!`, "info");
};

window.updateRatioDisplay = function() {
    const activeBar = document.getElementById('ratio-active-bar');
    const passiveBar = document.getElementById('ratio-passive-bar');
    const ratioText = document.getElementById('ratio-text');
    if (!activeBar || !passiveBar || !ratioText) return;

    const todayStr = getLocalISODate(new Date());
    const stats = State.pomodoroStats.ratio?.[todayStr] || { active: 0, passive: 0 };
    const total = stats.active + stats.passive;

    if (total === 0) {
        activeBar.style.width = '0%';
        passiveBar.style.width = '0%';
        ratioText.textContent = "No data yet today";
        ratioText.style.color = "var(--text-light)";
        return;
    }

    const activePercent = Math.round((stats.active / total) * 100);
    activeBar.style.width = `${activePercent}%`;
    passiveBar.style.width = `${100 - activePercent}%`;
    ratioText.textContent = `${activePercent}% Active`;

    if (activePercent < 35) {
        ratioText.style.color = "var(--color-red)";
        ratioText.textContent += " ⚠️ Too much passive reading!";
    } else {
        ratioText.style.color = "var(--color-green)";
    }
};

// ================= CLOCK-SYNC MAINS ENFORCER ENGINE =================
window.startMainsEnforcer = function() {
    window.enfTotal10 = parseInt(document.getElementById('enf-10m')?.value, 10) || 0;
    window.enfTotal15 = parseInt(document.getElementById('enf-15m')?.value, 10) || 0;
    const totalQ = window.enfTotal10 + window.enfTotal15;

    if (totalQ === 0) return alert("Please set at least 1 question.");
    if (!confirm(`Launch Simulator for ${totalQ} questions? Auto-advance is ON. No pausing allowed.`)) return;

    document.getElementById('btn-start-enforcer').style.display = 'none';
    document.getElementById('btn-stop-enforcer').style.display = 'block';

    enforcerQ = 1;
    setEnforcerTimeForCurrentQ();

    clearInterval(enforcerInterval);
    enforcerInterval = setInterval(enforcerTick, 250);
};

window.stopMainsEnforcer = function() {
    clearInterval(enforcerInterval);
    enforcerInterval = null;
    const labelEl = document.getElementById('enforcer-q-label');
    const clockEl = document.getElementById('enforcer-clock');
    const startBtn = document.getElementById('btn-start-enforcer');
    const stopBtn = document.getElementById('btn-stop-enforcer');
    const uiCard = document.getElementById('mains-enforcer-ui');

    if (labelEl) labelEl.textContent = "Aborted";
    if (clockEl) clockEl.textContent = "00:00";
    if (startBtn) startBtn.style.display = 'block';
    if (stopBtn) stopBtn.style.display = 'none';
    if (uiCard) uiCard.classList.remove('enforcer-flash');
};

function setEnforcerTimeForCurrentQ() {
    const is10Marker = enforcerQ <= window.enfTotal10;
    enforcerTimeLeft = is10Marker ? 420 : 660;
    enforcerExpectedEndTime = Date.now() + (enforcerTimeLeft * 1000);
    const totalQ = window.enfTotal10 + window.enfTotal15;

    const labelEl = document.getElementById('enforcer-q-label');
    if (labelEl) labelEl.textContent = `Q${enforcerQ} of ${totalQ} (${is10Marker ? '10-Marker' : '15-Marker'})`;
    updateEnforcerDisplay();
}

function enforcerTick() {
    const remaining = Math.round((enforcerExpectedEndTime - Date.now()) / 1000);

    if (remaining > 0) {
        if (enforcerTimeLeft !== remaining) {
            enforcerTimeLeft = remaining;
            updateEnforcerDisplay();
        }
    } else {
        enforcerTimeLeft = 0;
        updateEnforcerDisplay();

        const audio = document.getElementById('enforcer-alarm');
        if (audio) audio.play().catch(() => {});

        const uiCard = document.getElementById('mains-enforcer-ui');
        if (uiCard) {
            uiCard.classList.remove('enforcer-flash');
            void uiCard.offsetWidth;
            uiCard.classList.add('enforcer-flash');
        }

        enforcerQ++;
        const totalQ = window.enfTotal10 + window.enfTotal15;

        if (enforcerQ > totalQ) {
            clearInterval(enforcerInterval);
            enforcerInterval = null;
            const labelEl = document.getElementById('enforcer-q-label');
            const startBtn = document.getElementById('btn-start-enforcer');
            const stopBtn = document.getElementById('btn-stop-enforcer');
            if (labelEl) labelEl.textContent = "Exam Complete!";
            if (startBtn) {
                startBtn.style.display = 'block';
                startBtn.textContent = "Start New Exam";
            }
            if (stopBtn) stopBtn.style.display = 'none';
        } else {
            setEnforcerTimeForCurrentQ();
        }
    }
}

function updateEnforcerDisplay() {
    const mins = Math.floor(enforcerTimeLeft / 60).toString().padStart(2, '0');
    const secs = (enforcerTimeLeft % 60).toString().padStart(2, '0');
    const clockEl = document.getElementById('enforcer-clock');
    if (clockEl) clockEl.textContent = `${mins}:${secs}`;
}

window.toggleDefConMode = function() {
    const isDefcon = document.body.classList.toggle('defcon-active');
    localStorage.setItem('upsc_defcon_mode', isDefcon);

    const btn = document.getElementById('btn-defcon');
    const iconSpan = btn?.querySelector('.u-icon');
    const textSpan = btn?.querySelector('.u-text');

    if (isDefcon) {
        if (iconSpan) iconSpan.textContent = "🛡️";
        if (textSpan) textSpan.textContent = "DEFCON ACTIVE";
        window.showToast?.("🚨 DEFCON Engaged: Prelims 120m Lockdown Active", "error");

        State.customDurations.focus = 120 * 60;
        localStorage.setItem('upsc_timer_durations', JSON.stringify(State.customDurations));
        if (!timerIsRunning) {
            timerTimeLeft = 120 * 60;
            sessionInitialDuration = 120 * 60;
            updateTimerDisplayInputs();
        }
    } else {
        if (iconSpan) iconSpan.textContent = "🚨";
        if (textSpan) textSpan.textContent = "DEFCON LOCKDOWN";
        window.showToast?.("🛡️ DEFCON Disabled: Mains & Optional Restored", "info");
    }
};
