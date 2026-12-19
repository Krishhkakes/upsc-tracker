// js/calendar.js
import { State } from './state.js';
import { getLocalISODate, getTaskPart, escapeHTML } from './utils.js';

let calFilterPart = 'all';
let calViewMode = 'month';
let calCurrentDate = new Date();

const MONTHS = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
];
const DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

window.initCalendarPage = function() {
    document.querySelectorAll('.cal-tab-btn').forEach(btn => {
        btn.onclick = () => {
            document.querySelectorAll('.cal-tab-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            calFilterPart = btn.getAttribute('data-part');
            window.renderCalendar();
        };
    });

    document.querySelectorAll('.cal-view-btn').forEach(btn => {
        btn.onclick = () => {
            document.querySelectorAll('.cal-view-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            calViewMode = btn.getAttribute('data-view');
            window.renderCalendar();
        };
    });

    const shiftDate = (dir) => {
        if (calViewMode === 'month') {
            calCurrentDate.setDate(1); // Prevent 31st-of-month rollover skip
            calCurrentDate.setMonth(calCurrentDate.getMonth() + dir);
        } else if (calViewMode === 'week') {
            calCurrentDate.setDate(calCurrentDate.getDate() + dir * 7);
        } else {
            calCurrentDate.setDate(calCurrentDate.getDate() + dir);
        }
        window.renderCalendar();
    };

    const prevBtn = document.getElementById('cal-prev-btn');
    const nextBtn = document.getElementById('cal-next-btn');
    if (prevBtn) prevBtn.onclick = () => shiftDate(-1);
    if (nextBtn) nextBtn.onclick = () => shiftDate(1);

    window.renderCalendar();
};

function getDayCompletionMetrics(tasksArr, cellDateStr, todayStr) {
    if (!tasksArr || tasksArr.length === 0) return { badgeHtml: '', cellStyle: '' };

    const total = tasksArr.length;
    const comp = tasksArr.filter(t => t.completed).length;
    const pct = Math.round((comp / total) * 100);

    let badgeBg = '#ef4444';
    let cellBg = 'rgba(239, 68, 68, 0.06)';
    let borderTop = '3px solid #ef4444';

    if (pct === 100) {
        badgeBg = '#10b981';
        cellBg = 'rgba(16, 185, 129, 0.09)';
        borderTop = '3px solid #10b981';
    } else if (pct >= 50) {
        badgeBg = '#f59e0b';
        cellBg = 'rgba(245, 158, 11, 0.08)';
        borderTop = '3px solid #f59e0b';
    } else if (cellDateStr > todayStr && pct === 0) {
        badgeBg = '#64748b';
        cellBg = 'transparent';
        borderTop = '3px solid #94a3b8';
    }

    const badgeHtml = `<span title="${comp} of ${total} targets completed (${pct}%)" style="font-size:0.68rem; font-weight:800; background:${badgeBg}; color:#fff; padding:2px 6px; border-radius:10px; line-height:1;">${pct}%</span>`;
    return { badgeHtml, cellStyle: `background:${cellBg}; border-top:${borderTop};` };
}

function buildTaskPillsHtml(tasksArr) {
    return tasksArr.map(t => {
        let pClass = 'pill-prelims';
        if (['R1', 'R2', 'R3'].includes(t.tag)) pClass = 'pill-rev';
        else {
            const part = getTaskPart(t);
            if (part === 'mains') pClass = 'pill-mains';
            else if (part === 'optional') pClass = 'pill-optional';
            else if (part === 'ca') pClass = 'pill-ca';
        }
        const icon = t.tag.startsWith('R') ? '↻ ' : ':: ';
        return `<div class="cal-task-pill ${pClass} ${t.completed ? 'completed' : ''}" onclick="window.toggleMainTask('${escapeHTML(t.id)}')" title="${escapeHTML(t.title)}">${icon}${escapeHTML(t.title)}</div>`;
    }).join('');
}

window.renderCalendar = function() {
    const container = document.getElementById('calendar-container');
    const titleEl = document.getElementById('cal-month-year');
    if (!container || !titleEl) return;

    const getTasks = (dStr) => State.globalTasks.filter(t => t.date === dStr && (calFilterPart === 'all' || getTaskPart(t) === calFilterPart));
    const todayStr = getLocalISODate(new Date());

    if (calViewMode === 'month') {
        const y = calCurrentDate.getFullYear();
        const m = calCurrentDate.getMonth();
        titleEl.textContent = `${MONTHS[m]} ${y}`;
        const firstDay = new Date(y, m, 1).getDay();
        const daysInMonth = new Date(y, m + 1, 0).getDate();

        let html = `<div class="calendar-scroll-inner"><div class="calendar-header-grid">${DAYS.map(d => `<div class="cal-head">${d}</div>`).join('')}</div><div class="calendar-body-grid">`;
        for (let i = 0; i < firstDay; i++) html += `<div class="cal-cell empty"></div>`;

        for (let d = 1; d <= daysInMonth; d++) {
            const cellStr = getLocalISODate(new Date(y, m, d));
            const dayTasks = getTasks(cellStr);
            const { badgeHtml, cellStyle } = getDayCompletionMetrics(dayTasks, cellStr, todayStr);

            html += `
                <div class="cal-cell" style="${cellStyle}">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-shrink:0; margin-bottom:2px;">
                        <span class="cal-date ${cellStr === todayStr ? 'today' : ''}" style="margin:0;">${d}</span>
                        ${badgeHtml}
                    </div>
                    <div class="cal-cell-pills">${buildTaskPillsHtml(dayTasks)}</div>
                </div>
            `;
        }

        const rem = (firstDay + daysInMonth) % 7;
        if (rem !== 0) for (let i = 0; i < (7 - rem); i++) html += `<div class="cal-cell empty"></div>`;
        container.innerHTML = html + `</div></div>`;
    } else if (calViewMode === 'week') {
        const start = new Date(calCurrentDate);
        start.setDate(start.getDate() - start.getDay());
        const end = new Date(start);
        end.setDate(end.getDate() + 6);
        titleEl.textContent = `${start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} - ${end.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${start.getFullYear()}`;

        let headerHtml = `<div class="calendar-header-grid">`;
        let bodyHtml = `<div class="calendar-body-grid">`;

        for (let i = 0; i < 7; i++) {
            const curD = new Date(start);
            curD.setDate(curD.getDate() + i);
            const cellStr = getLocalISODate(curD);
            const dayTasks = getTasks(cellStr);
            const { badgeHtml, cellStyle } = getDayCompletionMetrics(dayTasks, cellStr, todayStr);

            headerHtml += `<div class="cal-head" style="display:flex; justify-content:center; align-items:center; gap:6px;"><span>${DAYS[i]} ${curD.getDate()}</span>${badgeHtml}</div>`;
            bodyHtml += `<div class="cal-cell cal-cell-week" style="${cellStyle}"><div class="cal-cell-pills">${buildTaskPillsHtml(dayTasks)}</div></div>`;
        }

        container.innerHTML = `<div class="calendar-scroll-inner">${headerHtml}</div>${bodyHtml}</div></div>`;
    } else {
        const cellStr = getLocalISODate(calCurrentDate);
        const dayTasks = getTasks(cellStr);
        const { badgeHtml } = getDayCompletionMetrics(dayTasks, cellStr, todayStr);
        titleEl.innerHTML = `${calCurrentDate.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })} &nbsp; ${badgeHtml}`;
        container.innerHTML = `<div class="cal-day-view"><div class="cal-day-task-list">${buildTaskPillsHtml(dayTasks) || '<div class="empty-state">No scheduled tasks for this day.</div>'}</div></div>`;
    }
};
