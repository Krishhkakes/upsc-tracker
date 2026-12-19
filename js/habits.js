// js/habits.js
import { State, safeJSONParse } from './state.js';
import { getLocalISODate, escapeHTML } from './utils.js';
import './journal.js';

window.switchHabitsJournalTab = function(mode, btnEl) {
    if (btnEl) {
        btnEl.parentElement.querySelectorAll('.rev-tab-btn').forEach(b => b.classList.remove('active'));
        btnEl.classList.add('active');
    }
    const habitsSec = document.getElementById('hj-section-habits');
    const journalSec = document.getElementById('hj-section-journal');
    const addHabitBtn = document.getElementById('btn-add-habit-top');

    if (habitsSec) habitsSec.style.display = (mode === 'journal') ? 'none' : 'block';
    if (journalSec) {
        journalSec.style.display = (mode === 'habits') ? 'none' : 'block';
        journalSec.style.marginTop = (mode === 'journal') ? '10px' : '40px';
    }
    if (addHabitBtn) addHabitBtn.style.display = (mode === 'journal') ? 'none' : 'inline-block';
};

window.initHabitTracker = function() {
    const saved = safeJSONParse('upsc_habits_data', []);
    if (saved.length === 0) {
        State.globalHabits = [
            { id: 'h1', title: 'Evening Exercise', color: 'purple', history: {}, view: '1Y' },
            { id: 'h2', title: 'English Speaking Practice', color: 'green', history: {}, view: '1Y' },
            { id: 'h3', title: 'Meditation', color: 'blue', history: {}, view: '1Y' }
        ];
        localStorage.setItem('upsc_habits_data', JSON.stringify(State.globalHabits));
    } else {
        State.globalHabits = saved;
    }

    window.renderHabitTracker();
    initSleepTracker();
    window.renderJournalHistory?.();
};

window.addNewHabit = function() {
    const title = prompt("Enter new habit title:");
    if (title && title.trim()) {
        const colors = ['purple', 'green', 'blue'];
        State.globalHabits.push({
            id: 'h' + Date.now(),
            title: title.trim(),
            color: colors[State.globalHabits.length % 3],
            history: {},
            view: '1Y'
        });
        localStorage.setItem('upsc_habits_data', JSON.stringify(State.globalHabits));
        window.renderHabitTracker();
    }
};

window.deleteHabit = function(id) {
    if (!confirm("Delete this habit tracker?")) return;
    State.globalHabits = State.globalHabits.filter(h => h.id !== id);
    localStorage.setItem('upsc_habits_data', JSON.stringify(State.globalHabits));
    window.renderHabitTracker();
};

window.toggleHabitView = function(id, view) {
    State.globalHabits = State.globalHabits.map(h => h.id === id ? { ...h, view } : h);
    localStorage.setItem('upsc_habits_data', JSON.stringify(State.globalHabits));
    window.renderHabitTracker();
};

window.toggleHabitCell = function(id, dateStr) {
    State.globalHabits = State.globalHabits.map(h => {
        if (h.id === id) {
            const hist = { ...h.history };
            hist[dateStr] = !hist[dateStr];
            return { ...h, history: hist };
        }
        return h;
    });
    localStorage.setItem('upsc_habits_data', JSON.stringify(State.globalHabits));
    window.renderHabitTracker();
};

// ================= SLEEP TRACKER ENGINE =================
function initSleepTracker() {
    const sleepDateEl = document.getElementById('sleep-date-input');
    if (sleepDateEl) sleepDateEl.value = getLocalISODate(new Date());
    window.renderSleepTracker();
}

window.logSleep = function() {
    const date = document.getElementById('sleep-date-input')?.value;
    const hrs = parseInt(document.getElementById('sleep-hours')?.value, 10) || 0;
    const mins = parseInt(document.getElementById('sleep-mins')?.value, 10) || 0;

    if (!date) return alert("Please select a date.");
    if (hrs === 0 && mins === 0) return alert("Please enter sleep hours or minutes.");

    State.sleepData[date] = Math.min(24 * 60, (hrs * 60) + mins);
    localStorage.setItem('upsc_sleep_data', JSON.stringify(State.sleepData));

    document.getElementById('sleep-hours').value = '';
    document.getElementById('sleep-mins').value = '';
    window.renderSleepTracker();
    window.showToast?.("😴 Sleep logged!", "success");
};

window.renderSleepTracker = function() {
    const graphEl = document.getElementById('sleep-graph');
    if (!graphEl) return;

    const daysToRender = 14;
    const dates = [];
    const d = new Date();

    for (let i = daysToRender - 1; i >= 0; i--) {
        const cellDate = new Date(d);
        cellDate.setDate(cellDate.getDate() - i);
        dates.push(getLocalISODate(cellDate));
    }

    let sumMins14d = 0, count14d = 0, cumulative30d = 0;

    for (let i = 0; i < 30; i++) {
        const td = new Date();
        td.setDate(td.getDate() - i);
        const dStr = getLocalISODate(td);
        if (State.sleepData[dStr]) cumulative30d += State.sleepData[dStr];
    }

    const formatHM = (totalM) => `${Math.floor(totalM / 60)}h ${totalM % 60}m`;

    const svgWidth = 800, svgHeight = 220;
    const padX = 40, padYTop = 30, padYBot = 30;
    const plotW = svgWidth - (padX * 2);
    const plotH = svgHeight - padYTop - padYBot;

    const maxMins = 12 * 60;
    const thresholdMins = (6 * 60) + 30;
    const xStep = plotW / (daysToRender - 1);

    const points = [];
    let hasData = false;

    dates.forEach((date, i) => {
        const mins = State.sleepData[date] || 0;
        if (mins > 0) { sumMins14d += mins; count14d++; hasData = true; }
        const yVal = Math.min(mins, maxMins);
        const x = padX + (i * xStep);
        const y = padYTop + plotH - ((yVal / maxMins) * plotH);
        points.push({ x, y, mins, date });
    });

    const avgEl = document.getElementById('sleep-avg');
    const cumEl = document.getElementById('sleep-cumulative');
    if (avgEl) avgEl.textContent = formatHM(count14d === 0 ? 0 : Math.round(sumMins14d / count14d));
    if (cumEl) cumEl.textContent = formatHM(cumulative30d);

    const thresholdY = padYTop + plotH - ((thresholdMins / maxMins) * plotH);

    let svgHtml = `<svg class="sleep-svg" viewBox="0 0 ${svgWidth} ${svgHeight}" preserveAspectRatio="none">`;
    svgHtml += `<line x1="${padX}" y1="${thresholdY}" x2="${svgWidth - padX}" y2="${thresholdY}" stroke="#94a3b8" stroke-width="2" stroke-dasharray="5,5"/>`;
    svgHtml += `<text x="${padX - 5}" y="${thresholdY + 4}" font-size="12" fill="#64748b" text-anchor="end">6.5h</text>`;
    svgHtml += `<text x="${padX - 5}" y="${padYTop + plotH}" font-size="12" fill="#64748b" text-anchor="end">0h</text>`;

    if (hasData) {
        const activePoints = points.filter(p => p.mins > 0);
        if (activePoints.length > 0) {
            let pathD = `M ${activePoints[0].x} ${activePoints[0].y}`;
            for (let i = 1; i < activePoints.length; i++) pathD += ` L ${activePoints[i].x} ${activePoints[i].y}`;
            svgHtml += `<path d="${pathD}" fill="none" stroke="#cbd5e1" stroke-width="3"/>`;
        }

        points.forEach(p => {
            const shortDate = p.date.split('-').slice(1).join('/');
            svgHtml += `<text x="${p.x}" y="${svgHeight - 10}" font-size="11" fill="#64748b" text-anchor="middle">${shortDate}</text>`;

            if (p.mins > 0) {
                const color = p.mins >= thresholdMins ? '#10b981' : '#ef4444';
                svgHtml += `<circle cx="${p.x}" cy="${p.y}" r="6" fill="${color}" stroke="white" stroke-width="2"/>`;
                svgHtml += `<text x="${p.x}" y="${p.y - 12}" font-size="12" font-weight="bold" fill="currentColor" text-anchor="middle">${formatHM(p.mins)}</text>`;
            }
        });
    } else {
        svgHtml += `<text x="${svgWidth / 2}" y="${svgHeight / 2}" font-size="14" fill="#94a3b8" text-anchor="middle">No sleep logged in the last 14 days.</text>`;
    }

    graphEl.innerHTML = svgHtml + `</svg>`;
};

window.renderHabitTracker = function() {
    const container = document.getElementById('habits-container');
    if (!container) return;

    const todayStr = getLocalISODate(new Date());
    const START_DATE = '2026-09-21';

    let bestStreakAll = 0, bestStreakName = "None", totalAvgSum = 0, avgCount = 0;

    container.innerHTML = State.globalHabits.map(habit => {
        const daysToRender = habit.view === '1Y' ? 364 : (habit.view === '30D' ? 29 : 6);
        let streak = 0, compCount = 0, countingStreak = true, gridHtml = '';
        const d = new Date();
        const datesArray = [];

        for (let i = daysToRender; i >= 0; i--) {
            const cellDate = new Date(d);
            cellDate.setDate(cellDate.getDate() - i);
            datesArray.push(getLocalISODate(cellDate));
        }

        for (let i = 0; i <= daysToRender; i++) {
            const cellDate = new Date(d);
            cellDate.setDate(cellDate.getDate() - i);
            if (habit.history[getLocalISODate(cellDate)]) {
                if (countingStreak) streak++;
            } else if (i !== 0) {
                countingStreak = false;
            }
        }

        if (streak > bestStreakAll) {
            bestStreakAll = streak;
            bestStreakName = habit.title;
        }

        let renderedDaysCount = 0;
        const safeId = escapeHTML(habit.id);

        datesArray.forEach(dateStr => {
            if (dateStr < START_DATE) return;
            renderedDaysCount++;
            if (habit.history[dateStr]) compCount++;
            const bgClass = habit.history[dateStr] ? `bg-${habit.color}-active` : 'bg-empty';
            gridHtml += `<div class="habit-cell ${bgClass} ${dateStr === todayStr ? 'cell-today' : ''}" onclick="window.toggleHabitCell('${safeId}', '${dateStr}')" title="${dateStr}"></div>`;
        });

        const avg = renderedDaysCount === 0 ? 0 : Math.round((compCount / renderedDaysCount) * 100);
        totalAvgSum += avg;
        avgCount++;

        return `
            <div class="habit-card">
                <div class="habit-header">
                    <div style="display:flex; align-items:center; gap:10px;">
                        <h3>${escapeHTML(habit.title)}</h3>
                        <button onclick="window.deleteHabit('${safeId}')" style="background:none; border:none; color:var(--text-faded); cursor:pointer; font-size:0.85rem;" title="Delete Habit">✕</button>
                    </div>
                    <div class="habit-toggles">
                        <button class="habit-toggle ${habit.view === '7D' ? 'active' : ''}" onclick="window.toggleHabitView('${safeId}', '7D')">7D</button>
                        <button class="habit-toggle ${habit.view === '30D' ? 'active' : ''}" onclick="window.toggleHabitView('${safeId}', '30D')">30D</button>
                        <button class="habit-toggle ${habit.view === '1Y' ? 'active' : ''}" onclick="window.toggleHabitView('${safeId}', '1Y')">1Y</button>
                    </div>
                </div>
                <div class="habit-graph-container">
                    <div class="habit-y-axis"><span>Mon</span><span>Wed</span><span>Fri</span></div>
                    <div class="habit-grid-wrapper"><div class="habit-grid">${gridHtml || '<div class="empty-state" style="padding-top:10px;">Tracking starts Sept 21.</div>'}</div></div>
                </div>
                <div class="habit-footer">
                    <span>Streak: <span class="highlight">${streak} days</span></span>
                    <span>Avg: <span style="font-weight:bold; color:var(--text-main);">${avg}%</span></span>
                </div>
            </div>
        `;
    }).join('');

    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setTxt('habit-avg-comp', avgCount ? Math.round(totalAvgSum / avgCount) + '%' : '0%');
    setTxt('habit-best-streak', bestStreakAll + 'd');
    setTxt('habit-best-streak-name', bestStreakName);
};
