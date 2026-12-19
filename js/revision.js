// js/revision.js
import { State } from './state.js';
import { getLocalISODate, getTaskPart, escapeHTML } from './utils.js';

let currentRevPart = 'all';

window.initRevisionPage = function() {
    const pickerEl = document.getElementById('rev-date-picker');
    if (pickerEl) {
        pickerEl.value = getLocalISODate(new Date());
        pickerEl.onchange = window.renderRevisionTracker;
    }

    document.querySelectorAll('.rev-tab-btn').forEach(btn => {
        btn.onclick = () => {
            document.querySelectorAll('.rev-tab-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentRevPart = btn.getAttribute('data-part');
            window.renderRevisionTracker();
        };
    });

    window.renderRevisionTracker();
};

window.renderRevisionTracker = function() {
    const pickerEl = document.getElementById('rev-date-picker');
    if (!pickerEl) return;

    const selectedDateStr = pickerEl.value || getLocalISODate(new Date());
    const todayStr = getLocalISODate(new Date());

    const dateDisp = document.getElementById('rev-display-date');
    if (dateDisp) {
        dateDisp.textContent = new Date(selectedDateStr + 'T00:00:00').toLocaleDateString('en-US', {
            weekday: 'long', year: 'numeric', month: 'short', day: 'numeric'
        });
    }

    let totalItems = 0, r1Comp = 0, r2Comp = 0, r3Comp = 0;

    for (const paper in State.syllabusTree) {
        const matchesPart = currentRevPart === 'all' ||
            (currentRevPart === 'prelims' && paper.includes('Prelims')) ||
            (currentRevPart === 'mains' && paper.includes('Mains')) ||
            (currentRevPart === 'optional' && paper.includes('Optional')) ||
            (currentRevPart === 'ca' && paper.includes('Current Affairs'));

        if (matchesPart) {
            for (const subject in State.syllabusTree[paper]) {
                State.syllabusTree[paper][subject].topics.forEach(t => {
                    totalItems++;
                    if (localStorage.getItem(`upsc_cb_${t.id}-r1`) === 'true') r1Comp++;
                    if (localStorage.getItem(`upsc_cb_${t.id}-r2`) === 'true') r2Comp++;
                    if (localStorage.getItem(`upsc_cb_${t.id}-r3`) === 'true') r3Comp++;
                });
            }
        }
    }

    const renderCircle = (id, title, comp, total, color) => {
        const pct = total === 0 ? 0 : Math.round((comp / total) * 100);
        const el = document.getElementById(id);
        if (!el) return;
        el.innerHTML = `
            <div class="rev-circle" style="background: conic-gradient(${color} ${pct}%, var(--border-light) 0);">
                <div class="rev-circle-inner"><span style="color:${color}; font-weight:bold; font-size:1.2rem;">${pct}%</span></div>
            </div>
            <div class="rev-circle-title">${title}</div>
            <div class="rev-circle-sub">${comp}/${total}</div>
        `;
    };

    renderCircle('circle-total', 'TOTAL REVISE', r1Comp + r2Comp + r3Comp, totalItems * 3, '#ef4444');
    renderCircle('circle-r1', 'R1 REVISE', r1Comp, totalItems, '#38bdf8');
    renderCircle('circle-r2', 'R2 REVISE', r2Comp, totalItems, '#f59e0b');
    renderCircle('circle-r3', 'R3 REVISE', r3Comp, totalItems, '#10b981');

    const revTasks = State.globalTasks.filter(t =>
        ['R1', 'R2', 'R3'].includes(t.tag) && (currentRevPart === 'all' || getTaskPart(t) === currentRevPart)
    );

    const todayList = document.getElementById('rev-today-list');
    if (todayList) {
        todayList.innerHTML = revTasks.filter(t => t.date <= todayStr && !t.completed).map(t => {
            const isOverdue = t.date < todayStr;
            return `
                <div class="rev-item ${isOverdue ? 'overdue-item' : ''}">
                    <div class="rev-item-left">
                        <input type="checkbox" onchange="window.toggleMainTask('${escapeHTML(t.id)}')">
                        <div>
                            <div class="rev-item-title">${escapeHTML(t.title)}</div>
                            <div class="rev-item-sub">${escapeHTML(t.category)} • ${escapeHTML(t.tag)}</div>
                        </div>
                    </div>
                    ${isOverdue ? `<span class="rev-badge-red">Overdue</span>` : `<span class="rev-badge-orange">Today</span>`}
                </div>
            `;
        }).join('') || '<div class="empty-state">No revisions due today!</div>';
    }

    const upcomingList = document.getElementById('rev-upcoming-list');
    if (upcomingList) {
        upcomingList.innerHTML = revTasks
            .filter(t => t.date > todayStr && !t.completed)
            .sort((a, b) => new Date(a.date) - new Date(b.date))
            .slice(0, 10)
            .map(t => {
                const diffDays = Math.ceil(Math.abs(new Date(t.date) - new Date(todayStr)) / 86400000);
                return `
                    <div class="rev-item">
                        <div class="rev-item-left">
                            <span class="rev-dot"></span>
                            <div>
                                <div class="rev-item-title">${escapeHTML(t.title)}</div>
                                <div class="rev-item-sub">${escapeHTML(t.category)} • ${escapeHTML(t.tag)}</div>
                            </div>
                        </div>
                        <span class="rev-badge-gray">${diffDays === 1 ? 'Tomorrow' : diffDays + 'd'}</span>
                    </div>
                `;
            }).join('') || '<div class="empty-state">No upcoming revisions scheduled.</div>';
    }

    ['R1', 'R2', 'R3'].forEach(tag => {
        const list = revTasks.filter(t => t.tag === tag && t.date === selectedDateStr);
        const cntEl = document.getElementById(`${tag.toLowerCase()}-count`);
        const listEl = document.getElementById(`rev-${tag.toLowerCase()}-list`);
        if (cntEl) cntEl.textContent = list.length;
        if (listEl) {
            listEl.innerHTML = list.map(t => `
                <div class="rev-item">
                    <div class="rev-item-left">
                        <input type="checkbox" ${t.completed ? 'checked' : ''} onchange="window.toggleMainTask('${escapeHTML(t.id)}')">
                        <div>
                            <div class="rev-item-title ${t.completed ? 'strike' : ''}">${escapeHTML(t.title)}</div>
                            <div class="rev-item-sub">${escapeHTML(t.category)}</div>
                        </div>
                    </div>
                </div>
            `).join('') || '<div class="empty-state">No tasks</div>';
        }
    });
};

window.checkRevisionDecay = function() {
    const THREE_DAYS = 259200000;
    const now = Date.now();

    document.querySelectorAll('.topic-item').forEach(item => {
        const frCb = item.querySelector('.cb-fr');
        const r1Cb = item.querySelector('.cb-r1');
        const topicText = item.querySelector('.topic-text');

        if (frCb && r1Cb && topicText) {
            topicText.classList.remove('decay-warning');
            item.querySelector('.decay-badge')?.remove();

            if (frCb.checked && !r1Cb.checked) {
                const frTime = localStorage.getItem('upsc_cb_time_' + frCb.id);
                if (frTime && (now - parseInt(frTime, 10) > THREE_DAYS)) {
                    topicText.classList.add('decay-warning');
                    topicText.insertAdjacentHTML('beforeend', `<span class="decay-badge" title="Memory decaying! Over 3 days since First Read without Revision 1.">⚠️ R1 Overdue</span>`);
                }
            }
        }
    });
};
