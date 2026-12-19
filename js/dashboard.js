// js/dashboard.js
import { State, safeJSONParse } from './state.js';
import {
    getLocalISODate,
    escapeHTML,
    InlineTimerState,
    getInlineTaskMode,
    formatInlineClock,
    getTopicTotalSeconds,
    formatTopicTotalTime
} from './utils.js';

window.initDashboard = function() {
    renderCountdowns();
    renderSundayReviewCard();
    renderVelocity();
    renderHeatmap();
    window.renderDashboardTasks();
    renderDecayAlerts();
    populateDashboardPaperFilter();
    window.renderDashboardDailyBarChart();
};

function computeWeeklyReportMetrics() {
    const today = new Date();
    const todayStr = getLocalISODate(today);
    const last7Dates = [];
    for (let i = 0; i < 7; i++) {
        const d = new Date(today);
        d.setDate(d.getDate() - i);
        last7Dates.push(getLocalISODate(d));
    }

    let focusSecs = 0, activeSecs = 0, passiveSecs = 0, sleepMins = 0, sleepDays = 0;
    last7Dates.forEach(dStr => {
        focusSecs += Number(State.pomodoroStats.history?.[dStr]?.focusSeconds || 0);
        activeSecs += Number(State.pomodoroStats.ratio?.[dStr]?.active || 0);
        passiveSecs += Number(State.pomodoroStats.ratio?.[dStr]?.passive || 0);
        if (State.sleepData?.[dStr]) {
            sleepMins += Number(State.sleepData[dStr]);
            sleepDays++;
        }
    });

    const studyHrs = +(focusSecs / 3600).toFixed(1);
    const activeRatio = (activeSecs + passiveSecs) > 0 ? Math.round((activeSecs / (activeSecs + passiveSecs)) * 100) : 0;
    const avgSleepHrs = sleepDays > 0 ? +((sleepMins / sleepDays) / 60).toFixed(1) : 0;

    const weekTasks = State.globalTasks.filter(t => last7Dates.includes(t.date));
    const completedTasks = weekTasks.filter(t => t.completed).length;
    const totalWeekTasks = weekTasks.length;
    const taskCompRate = totalWeekTasks > 0 ? Math.round((completedTasks / totalWeekTasks) * 100) : 0;

    const revCompleted = weekTasks.filter(t => ['R1', 'R2', 'R3'].includes(t.tag) && t.completed).length;
    const backlogCount = State.globalTasks.filter(t => !t.completed && t.date < todayStr).length;

    let habitChecks = 0;
    const habitPossible = (State.globalHabits?.length || 0) * 7;
    (State.globalHabits || []).forEach(h => {
        last7Dates.forEach(dStr => { if (h.history?.[dStr]) habitChecks++; });
    });
    const habitRate = habitPossible > 0 ? Math.round((habitChecks / habitPossible) * 100) : 0;

    const studyScore = Math.min(40, (studyHrs / 42) * 40);
    const taskScore = (taskCompRate / 100) * 25;
    const activeScore = activeRatio >= 50 ? 20 : (activeRatio / 50) * 20;
    const habitScore = (habitRate / 100) * 15;
    const composite = Math.round(studyScore + taskScore + activeScore + habitScore);

    let grade = 'C', gradeColor = 'var(--color-red)', verdict = 'Recovery needed! Pull overdue backlog to Today and aim for at least 5h focused study daily.';
    if (composite >= 85) { grade = 'A+'; gradeColor = 'var(--color-green)'; verdict = 'Championship week! Elite consistency across Active Recall, Hours, and Revisions.'; }
    else if (composite >= 72) { grade = 'A'; gradeColor = 'var(--color-blue)'; verdict = 'Strong momentum. Tighten your backlog and maintain >60% Active study ratio.'; }
    else if (composite >= 55) { grade = 'B'; gradeColor = 'var(--color-amber)'; verdict = 'Decent week. Increase Pomodoro sessions and convert passive reading into active notes.'; }

    return {
        dateRange: `${last7Dates[6]} → ${last7Dates[0]}`,
        studyHrs, activeRatio, avgSleepHrs,
        completedTasks, totalWeekTasks, taskCompRate,
        revCompleted, backlogCount, habitRate,
        composite, grade, gradeColor, verdict
    };
}

function renderSundayReviewCard() {
    const el = document.getElementById('sunday-review-card');
    if (!el) return;
    const m = computeWeeklyReportMetrics();
    const isSunday = new Date().getDay() === 0;

    el.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:15px;">
            <div style="flex:1; min-width:260px;">
                <div style="display:flex; align-items:center; gap:10px; margin-bottom:6px;">
                    <span class="badge" style="background:var(--color-purple); color:white; padding:4px 10px;">${isSunday ? '🔔 SUNDAY AUDIT DUE TODAY' : '📊 WEEKLY SUNDAY REPORT CARD'}</span>
                    <span style="font-size:0.8rem; color:var(--text-light); font-weight:700;">${m.dateRange}</span>
                </div>
                <h3 style="margin:0; font-size:1.15rem; color:var(--text-main);">7-Day Performance Audit & Tactical Prescription</h3>
                <p style="font-size:0.85rem; color:var(--text-muted); margin-top:4px;">${m.verdict}</p>
            </div>
            <div style="display:flex; align-items:center; gap:18px; flex-wrap:wrap;">
                <div style="text-align:center; background:var(--bg-alt); padding:8px 14px; border-radius:8px;">
                    <div style="font-size:0.7rem; color:var(--text-light); font-weight:700;">7D STUDY HRS</div>
                    <div style="font-size:1.25rem; font-weight:800; color:var(--color-blue);">${m.studyHrs}h <span style="font-size:0.75rem; color:var(--text-faded);">/ 42h</span></div>
                </div>
                <div style="text-align:center; background:var(--bg-alt); padding:8px 14px; border-radius:8px;">
                    <div style="font-size:0.7rem; color:var(--text-light); font-weight:700;">ACTIVE RATIO</div>
                    <div style="font-size:1.25rem; font-weight:800; color:var(--color-green);">${m.activeRatio}%</div>
                </div>
                <div style="text-align:center; background:var(--bg-alt); padding:8px 14px; border-radius:8px;">
                    <div style="font-size:0.7rem; color:var(--text-light); font-weight:700;">TASKS DONE</div>
                    <div style="font-size:1.25rem; font-weight:800; color:var(--text-main);">${m.completedTasks}/${m.totalWeekTasks}</div>
                </div>
                <div style="text-align:center; background:var(--bg-alt); padding:8px 14px; border-radius:8px;">
                    <div style="font-size:0.7rem; color:var(--text-light); font-weight:700;">REVISIONS</div>
                    <div style="font-size:1.25rem; font-weight:800; color:var(--color-amber);">${m.revCompleted}</div>
                </div>
                <div onclick="window.openSundayReportModal()" title="Click for Full Weekly Audit" style="cursor:pointer; width:62px; height:62px; border-radius:12px; background:var(--bg-alt); border:2px solid ${m.gradeColor}; display:flex; flex-direction:column; align-items:center; justify-content:center;">
                    <span style="font-size:1.4rem; font-weight:900; color:${m.gradeColor}; line-height:1;">${m.grade}</span>
                    <span style="font-size:0.65rem; color:var(--text-light); font-weight:700;">${m.composite}/100</span>
                </div>
            </div>
        </div>
    `;
}

window.openSundayReportModal = function() {
    const m = computeWeeklyReportMetrics();
    const mistakes = safeJSONParse('upsc_mistake_notebook', []).length;

    let modal = document.getElementById('sunday-report-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'sunday-report-modal';
        modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.72); z-index:9999; display:flex; align-items:center; justify-content:center; padding:20px; backdrop-filter:blur(4px);';
        document.body.appendChild(modal);
    }

    modal.innerHTML = `
        <div style="background:var(--bg-card); border:1px solid var(--border-main); width:100%; max-width:650px; border-radius:16px; padding:28px; box-shadow:0 20px 50px rgba(0,0,0,0.4);">
            <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid var(--border-light); padding-bottom:15px; margin-bottom:20px;">
                <div>
                    <span style="font-size:0.75rem; font-weight:800; color:var(--color-purple); text-transform:uppercase;">Automated Weekly Sunday Review</span>
                    <h2 style="margin:2px 0 0 0; color:var(--text-main);">UPSC Preparation Report Card (${m.dateRange})</h2>
                </div>
                <button onclick="document.getElementById('sunday-report-modal').style.display='none'" style="background:none; border:none; font-size:1.4rem; color:var(--text-light); cursor:pointer;">✕</button>
            </div>
            <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:12px; margin-bottom:20px;">
                <div class="stat-card" style="background:var(--bg-alt);"><span class="stat-label">Overall Grade</span><span class="stat-val" style="color:${m.gradeColor};">${m.grade} (${m.composite}%)</span></div>
                <div class="stat-card" style="background:var(--bg-alt);"><span class="stat-label">7D Focus Hours</span><span class="stat-val text-blue">${m.studyHrs} hrs</span></div>
                <div class="stat-card" style="background:var(--bg-alt);"><span class="stat-label">Active Recall Ratio</span><span class="stat-val text-green">${m.activeRatio}%</span></div>
                <div class="stat-card" style="background:var(--bg-alt);"><span class="stat-label">Task Execution</span><span class="stat-val">${m.taskCompRate}% (${m.completedTasks}/${m.totalWeekTasks})</span></div>
                <div class="stat-card" style="background:var(--bg-alt);"><span class="stat-label">Habit Consistency</span><span class="stat-val" style="color:var(--color-purple);">${m.habitRate}%</span></div>
                <div class="stat-card" style="background:var(--bg-alt);"><span class="stat-label">Avg Daily Sleep</span><span class="stat-val">${m.avgSleepHrs} hrs</span></div>
            </div>
            <div style="background:var(--bg-alt); padding:16px; border-radius:10px; border-left:4px solid ${m.gradeColor}; margin-bottom:20px;">
                <h4 style="margin:0 0 8px 0; color:var(--text-main);">🎯 Next Week's Tactical Prescription:</h4>
                <ul style="padding-left:20px; font-size:0.9rem; color:var(--text-muted); line-height:1.6; margin:0;">
                    <li><strong>Verdict:</strong> ${m.verdict}</li>
                    <li><strong>Backlog Check:</strong> You have <strong>${m.backlogCount} overdue tasks</strong>.</li>
                    <li><strong>Mistake Notebook:</strong> You have <strong>${mistakes} questions</strong> waiting in your Mistake Notebook.</li>
                </ul>
            </div>
            <div style="display:flex; justify-content:flex-end; gap:10px;">
                <button class="btn-primary" style="background:var(--color-blue);" onclick="window.print()">🖨️ Print / Save PDF Report</button>
                <button class="btn-primary" onclick="document.getElementById('sunday-report-modal').style.display='none'">Done</button>
            </div>
        </div>
    `;
    modal.style.display = 'flex';
};

function renderCountdowns() {
    const container = document.getElementById('dash-countdowns');
    if (!container) return;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const configs = [
        { title: "Prelims", target: "2027-05-23T00:00:00", start: "2026-09-24T00:00:00", color: "var(--color-blue)" },
        { title: "Mains", target: "2027-08-20T00:00:00", start: "2026-09-24T00:00:00", color: "var(--color-purple)" },
        { title: "Phase 1: Mains Ready", target: "2026-12-20T00:00:00", start: "2026-09-24T00:00:00", color: "var(--color-amber)" },
        { title: "Phase 2: Prelims Navigation", target: "2027-03-31T00:00:00", start: "2027-01-01T00:00:00", color: "var(--color-green)" }
    ];

    container.innerHTML = configs.map(cfg => {
        const targetDate = new Date(cfg.target);
        const startDate = new Date(cfg.start);
        const totalDays = Math.max(1, Math.ceil((targetDate - startDate) / 86400000));
        const daysLeft = Math.ceil((targetDate - today) / 86400000);

        let progressPct = 0;
        let daysText = `${daysLeft} Days`;
        let isFuturePhase = false;

        if (today < startDate) {
            daysText = `Starts in ${Math.ceil((startDate - today) / 86400000)}d`;
            isFuturePhase = true;
        } else if (today >= targetDate) {
            progressPct = 100;
            daysText = `Completed`;
        } else {
            const elapsedDays = Math.ceil((today - startDate) / 86400000);
            progressPct = Math.min(100, Math.max(0, Math.round((elapsedDays / totalDays) * 100)));
        }

        return `
            <div class="dash-countdown-card" style="opacity: ${isFuturePhase ? '0.7' : '1'};">
                <div class="dash-countdown-title">${cfg.title}</div>
                <div class="dash-countdown-days" style="color: ${isFuturePhase ? 'var(--text-faded)' : 'var(--text-main)'}">${daysText}</div>
                <div class="dash-countdown-date">Target: ${targetDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</div>
                <div class="dash-prog-bg">
                    <div class="dash-prog-fill" style="width: ${progressPct}%; background: ${isFuturePhase ? 'var(--border-main)' : cfg.color};"></div>
                </div>
            </div>
        `;
    }).join('');
}

function renderVelocity() {
    const breakdownEl = document.getElementById('velocity-breakdown');
    const svgWrap = document.getElementById('concentric-velocity-svg');
    if (!breakdownEl) return;

    let totalItems = 0, frCount = 0, r1Count = 0, r2Count = 0, r3Count = 0;

    for (const paper in State.syllabusTree) {
        for (const subject in State.syllabusTree[paper]) {
            State.syllabusTree[paper][subject].topics.forEach(t => {
                totalItems++;
                if (localStorage.getItem(`upsc_cb_${t.id}-fr`) === 'true') frCount++;
                if (localStorage.getItem(`upsc_cb_${t.id}-r1`) === 'true') r1Count++;
                if (localStorage.getItem(`upsc_cb_${t.id}-r2`) === 'true') r2Count++;
                if (localStorage.getItem(`upsc_cb_${t.id}-r3`) === 'true') r3Count++;
            });
        }
    }

    const getPct = (count) => totalItems === 0 ? 0 : Math.round((count / totalItems) * 100);
    const frPct = getPct(frCount);
    const r1Pct = getPct(r1Count);
    const r2Pct = getPct(r2Count);
    const r3Pct = getPct(r3Count);

    const currentScore = (frCount * 40) + (r1Count * 25) + (r2Count * 20) + (r3Count * 15);
    const totalVelocityPct = totalItems === 0 ? 0 : Math.round((currentScore / (totalItems * 100)) * 100);

    if (svgWrap) {
        const buildRing = (radius, pct, color) => {
            const circ = +(2 * Math.PI * radius).toFixed(2);
            const offset = +(circ - (pct / 100) * circ).toFixed(2);
            return `
                <circle cx="65" cy="65" r="${radius}" fill="none" stroke="var(--border-light)" stroke-width="6.5" opacity="0.45"></circle>
                <circle cx="65" cy="65" r="${radius}" fill="none" stroke="${color}" stroke-width="6.5" stroke-linecap="round"
                    stroke-dasharray="${circ}" stroke-dashoffset="${offset}" style="transition: stroke-dashoffset 0.9s ease-out;"></circle>
            `;
        };

        svgWrap.innerHTML = `
            <svg viewBox="0 0 130 130" style="width: 100%; height: 100%; transform: rotate(-90deg);">
                ${buildRing(54, frPct, '#3b82f6')}
                ${buildRing(43, r1Pct, '#06b6d4')}
                ${buildRing(32, r2Pct, '#f59e0b')}
                ${buildRing(21, r3Pct, '#10b981')}
            </svg>
            <div style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); text-align: center;">
                <div style="font-size: 0.95rem; font-weight: 900; color: var(--text-main); line-height: 1;">${totalVelocityPct}%</div>
                <div style="font-size: 0.52rem; font-weight: 800; color: var(--text-light); text-transform: uppercase;">Velocity</div>
            </div>
        `;
    }

    const rows = [
        { label: 'First Read', pct: frPct, color: '#3b82f6' },
        { label: 'Revision 1', pct: r1Pct, color: '#06b6d4' },
        { label: 'Revision 2', pct: r2Pct, color: '#f59e0b' },
        { label: 'Revision 3', pct: r3Pct, color: '#10b981' }
    ];

    breakdownEl.innerHTML = rows.map((r, i) => `
        <div style="display: flex; justify-content: space-between; align-items: center; font-size: 0.85rem; ${i < 3 ? 'margin-bottom: 9px;' : ''}">
            <span style="display:flex; align-items:center; gap:7px; color: var(--text-main); font-weight:600;">
                <span style="width:10px; height:10px; border-radius:50%; background:${r.color}; display:inline-block;"></span>${r.label}
            </span>
            <span style="font-weight:800; color: ${r.color};">${r.pct}%</span>
        </div>
    `).join('');
}

function renderHeatmap() {
    const container = document.getElementById('dash-heatmap');
    const totalHrsEl = document.getElementById('heatmap-total-hrs');
    if (!container) return;

    const DAYS = 84;
    let html = '';
    let totalSeconds12W = 0;
    const d = new Date();

    for (let i = DAYS - 1; i >= 0; i--) {
        const cellDate = new Date(d);
        cellDate.setDate(cellDate.getDate() - i);
        const dateStr = getLocalISODate(cellDate);

        const daySecs = Number(State.pomodoroStats.history?.[dateStr]?.focusSeconds) || 0;
        totalSeconds12W += daySecs;

        const hrs = daySecs / 3600;
        let intensity = 0;
        if (hrs > 8) intensity = 5;
        else if (hrs > 6) intensity = 4;
        else if (hrs > 4) intensity = 3;
        else if (hrs > 2) intensity = 2;
        else if (hrs > 0) intensity = 1;

        html += `<div class="heatmap-cell heatmap-${intensity}" title="${dateStr}: ${hrs.toFixed(1)} hrs"></div>`;
    }

    container.innerHTML = html;
    if (totalHrsEl) totalHrsEl.textContent = `${Math.round(totalSeconds12W / 3600)}h in 12 Weeks`;
}

window.renderDashboardTasks = function() {
    const container = document.getElementById('dash-today-tasks');
    if (!container) return;

    const todayStr = getLocalISODate(new Date());
    const activeTasks = State.globalTasks
        .filter(t => t.date <= todayStr && !t.completed)
        .sort((a, b) => new Date(a.date) - new Date(b.date));

    container.innerHTML = activeTasks.length ? activeTasks.map(t => {
        const isOverdue = t.date < todayStr;
        const isThisActive = InlineTimerState.activeKey === t.id;
        const isRunning = isThisActive && InlineTimerState.isRunning;
        const mode = getInlineTaskMode(t.id);
        const clockStr = isThisActive ? formatInlineClock(InlineTimerState.sessionSecs) : '00:00:00';
        const totalSecs = getTopicTotalSeconds(t.topicId);
        const safeId = escapeHTML(t.id);

        return `
            <div style="display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border: ${isThisActive ? '2px solid var(--color-blue)' : '1px solid var(--border-light)'}; border-radius: 8px; background: ${isOverdue ? 'var(--color-red-light)' : 'var(--bg-card)'};">
                <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px;">
                    <div style="display: flex; align-items: center; gap: 10px; overflow: hidden; flex: 1;">
                        <input type="checkbox" onchange="window.completeTaskAndFlushInlineTimer('${safeId}');" style="width: 16px; height: 16px; cursor: pointer; flex-shrink: 0;">
                        <div style="display: flex; flex-direction: column; overflow: hidden;">
                            <div style="display:flex; align-items:center; gap:6px;">
                                <span style="font-size: 0.9rem; font-weight: 600; color: var(--text-main); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${escapeHTML(t.title)}">${escapeHTML(t.title)}</span>
                                <span class="topic-time-pill" data-topic-total="${escapeHTML(t.topicId)}">⏱️ ${formatTopicTotalTime(totalSecs)}</span>
                            </div>
                            <span style="font-size: 0.74rem; color: var(--text-light);">${escapeHTML(t.category)} • ${escapeHTML(t.tag)} ${isOverdue ? '• <strong style="color:var(--color-red);">Overdue</strong>' : ''}</span>
                        </div>
                    </div>
                </div>
                <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; background:var(--bg-alt); padding:4px 8px; border-radius:14px;">
                    <div style="display:flex; gap:4px;">
                        <button type="button" data-mode-active="${safeId}" onclick="window.setInlineStudyMode('${safeId}', 'active')" style="border:none; padding:2px 7px; border-radius:10px; font-size:0.68rem; font-weight:800; cursor:pointer; background:${mode === 'active' ? 'var(--color-green)' : 'transparent'}; color:${mode === 'active' ? '#fff' : 'var(--text-light)'};">🔥 Active</button>
                        <button type="button" data-mode-passive="${safeId}" onclick="window.setInlineStudyMode('${safeId}', 'passive')" style="border:none; padding:2px 7px; border-radius:10px; font-size:0.68rem; font-weight:800; cursor:pointer; background:${mode === 'passive' ? 'var(--color-purple)' : 'transparent'}; color:${mode === 'passive' ? '#fff' : 'var(--text-light)'};">📖 Passive</button>
                    </div>
                    <span data-timer-clock="${safeId}" style="font-family:monospace; font-size:0.85rem; font-weight:800; color:${isRunning ? 'var(--color-blue)' : 'var(--text-main)'};">${clockStr}</span>
                    <button type="button" onclick="window.toggleInlineTaskTimer('${safeId}')" style="background:${isRunning ? 'var(--color-amber)' : 'var(--color-blue)'}; color:#fff; border:none; padding:3px 10px; border-radius:12px; font-size:0.72rem; font-weight:700; cursor:pointer;">
                        ${isRunning ? '⏸ Pause' : (isThisActive && InlineTimerState.sessionSecs > 0 ? '▶ Resume' : '▶ Start')}
                    </button>
                </div>
            </div>
        `;
    }).join('') : `<div class="empty-state" style="color: var(--text-faded);">All caught up for today!</div>`;
};

function renderDecayAlerts() {
    const container = document.getElementById('dash-decay-alerts');
    const countBadge = document.getElementById('decay-count-badge');
    if (!container) return;

    const now = Date.now();
    const alerts = [];

    for (const paper in State.syllabusTree) {
        for (const subject in State.syllabusTree[paper]) {
            State.syllabusTree[paper][subject].topics.forEach(t => {
                const frChecked = localStorage.getItem(`upsc_cb_${t.id}-fr`) === 'true';
                const r1Checked = localStorage.getItem(`upsc_cb_${t.id}-r1`) === 'true';

                if (frChecked && !r1Checked) {
                    const frTimeStr = localStorage.getItem(`upsc_cb_time_${t.id}-fr`);
                    if (frTimeStr) {
                        const daysSinceFR = Math.floor((now - parseInt(frTimeStr, 10)) / 86400000);
                        const daysLate = daysSinceFR - 3;
                        if (daysLate >= 1) {
                            alerts.push({ id: t.id, text: t.text, subject, paper, daysSinceFR, daysLate });
                        }
                    }
                }
            });
        }
    }

    alerts.sort((a, b) => b.daysLate - a.daysLate);
    if (countBadge) countBadge.textContent = alerts.length;

    container.innerHTML = alerts.length ? alerts.map(a => {
        let bg = 'rgba(245, 158, 11, 0.14)', border = '#f59e0b', textCol = '#d97706', badgeLabel = `⚠️ R1 Late by ${a.daysLate}d`;
        if (a.daysLate >= 7) {
            bg = 'var(--color-red-light)'; border = '#ef4444'; textCol = 'var(--color-red-hover)'; badgeLabel = `🚨 Critical: +${a.daysLate}d Late`;
        } else if (a.daysLate >= 4) {
            bg = 'rgba(249, 115, 22, 0.16)'; border = '#f97316'; textCol = '#ea580c'; badgeLabel = `🔥 Urgent: +${a.daysLate}d Late`;
        }

        return `
            <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; padding:10px 12px; border-radius:8px; background:${bg}; border-left:4px solid ${border};">
                <div style="display: flex; flex-direction: column; overflow: hidden;">
                    <span style="font-size:0.88rem; font-weight:700; color:${textCol}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHTML(a.text)}</span>
                    <span style="font-size: 0.73rem; color: var(--text-muted);">${escapeHTML(a.paper)} • ${escapeHTML(a.subject)} (Read ${a.daysSinceFR}d ago)</span>
                </div>
                <span style="font-size:0.72rem; font-weight:800; background:var(--bg-card); color:${textCol}; border:1px solid ${border}; padding:3px 8px; border-radius:12px; white-space:nowrap;">${badgeLabel}</span>
            </div>
        `;
    }).join('') : `<div style="text-align: center; color: var(--color-green); font-weight: 600; padding: 20px;">✅ Zero R1 decay! All topics read ≥4 days ago have completed Revision 1.</div>`;
}

function populateDashboardPaperFilter() {
    const sel = document.getElementById('dash-bar-paper');
    if (!sel) return;
    sel.innerHTML = `<option value="all">All Papers Combined</option>` +
        Object.keys(State.syllabusTree || {}).map(p => `<option value="${escapeHTML(p)}">${escapeHTML(p)}</option>`).join('');
}

window.renderDashboardDailyBarChart = function() {
    const container = document.getElementById('dash-daily-bars-container');
    if (!container) return;

    const range = document.getElementById('dash-bar-range')?.value || '30d';
    const paperFilter = document.getElementById('dash-bar-paper')?.value || 'all';
    const history = State.pomodoroStats?.history || {};

    const getSecondsForDate = (dStr) => {
        const rec = history[dStr];
        if (!rec) return 0;
        if (paperFilter === 'all') return Number(rec.focusSeconds || 0);
        return Number(rec.paperSeconds?.[paperFilter] || 0);
    };

    const today = new Date();
    const dataPoints = [];

    if (range === '7d' || range === '30d') {
        const count = range === '7d' ? 7 : 30;
        for (let i = count - 1; i >= 0; i--) {
            const d = new Date(today);
            d.setDate(d.getDate() - i);
            const dStr = getLocalISODate(d);
            dataPoints.push({ label: dStr.slice(5), fullLabel: dStr, hrs: +(getSecondsForDate(dStr) / 3600).toFixed(1) });
        }
    } else if (range === 'all') {
        const allDates = Object.keys(history).sort();
        const startStr = allDates.length > 0 ? allDates[0] : getLocalISODate(today);
        const startD = new Date(startStr + 'T00:00:00');
        const diffDays = Math.min(365, Math.max(1, Math.ceil((today - startD) / 86400000)));
        for (let i = diffDays; i >= 0; i--) {
            const d = new Date(today);
            d.setDate(d.getDate() - i);
            const dStr = getLocalISODate(d);
            dataPoints.push({ label: dStr.slice(5), fullLabel: dStr, hrs: +(getSecondsForDate(dStr) / 3600).toFixed(1) });
        }
    } else if (range === 'monthly') {
        const monthBuckets = {};
        Object.keys(history).sort().forEach(dStr => {
            const ym = dStr.substring(0, 7);
            monthBuckets[ym] = (monthBuckets[ym] || 0) + (getSecondsForDate(dStr) / 3600);
        });
        const months = Object.keys(monthBuckets);
        if (months.length === 0) {
            const curYM = getLocalISODate(today).substring(0, 7);
            dataPoints.push({ label: curYM, fullLabel: curYM, hrs: 0 });
        } else {
            months.forEach(ym => {
                dataPoints.push({ label: ym, fullLabel: ym, hrs: +monthBuckets[ym].toFixed(1) });
            });
        }
    }

    const maxHrs = Math.max(...dataPoints.map(d => d.hrs), range === 'monthly' ? 50 : 8);

    container.innerHTML = dataPoints.map(pt => {
        const heightPct = pt.hrs > 0 ? Math.max(Math.round((pt.hrs / maxHrs) * 100), 6) : 2;
        let barColor = 'var(--border-main)';
        if (range === 'monthly') barColor = 'var(--color-blue)';
        else if (pt.hrs > 8) barColor = '#ef4444';
        else if (pt.hrs > 6) barColor = '#f59e0b';
        else if (pt.hrs > 4) barColor = '#10b981';
        else if (pt.hrs > 2) barColor = '#38bdf8';
        else if (pt.hrs > 0) barColor = '#93c5fd';

        return `
            <div class="trend-bar-container" style="width: ${range === '7d' ? '55px' : '34px'};" title="${escapeHTML(pt.fullLabel)}: ${pt.hrs} hrs (${escapeHTML(paperFilter)})">
                <div class="trend-bar" style="height: ${heightPct}%; background: ${barColor};">
                    <div class="trend-value" style="font-size:0.68rem;">${pt.hrs > 0 ? pt.hrs + 'h' : ''}</div>
                </div>
                <div class="trend-label" style="font-size:0.65rem;">${escapeHTML(pt.label)}</div>
            </div>
        `;
    }).join('');
};
