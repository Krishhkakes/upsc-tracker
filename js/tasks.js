// js/tasks.js
import { State } from './state.js';
import { getLocalISODate, getTaskPart, generateTaskCardHTML, escapeHTML, InlineTimerState } from './utils.js';

window.initTaskManager = async function() {
    await window.loadSyllabusData();

    const pSelect = document.getElementById('task-paper');
    const sSelect = document.getElementById('task-subject');
    const tSelect = document.getElementById('task-topic');
    const cTopicCont = document.getElementById('custom-topic-container');
    const cTopicInput = document.getElementById('task-custom-topic');
    const dateInput = document.getElementById('task-date');
    const taskForm = document.getElementById('task-form');

    if (!pSelect || !sSelect || !tSelect || !taskForm) return;
    if (dateInput) dateInput.value = getLocalISODate(new Date());

    pSelect.innerHTML = '<option value="">Select Paper / Category</option>' +
        Object.keys(State.syllabusTree).map(paper => `<option value="${escapeHTML(paper)}">${escapeHTML(paper)}</option>`).join('');

    pSelect.onchange = () => {
        sSelect.innerHTML = '<option value="">Select Subject</option>';
        tSelect.innerHTML = '<option value="">Select Topic</option>';
        if (cTopicCont) cTopicCont.style.display = 'none';
        if (cTopicInput) cTopicInput.required = false;

        if (pSelect.value && State.syllabusTree[pSelect.value]) {
            sSelect.innerHTML += Object.keys(State.syllabusTree[pSelect.value])
                .map(sub => `<option value="${escapeHTML(sub)}">${escapeHTML(sub)}</option>`).join('');
        }
    };

    sSelect.onchange = () => {
        tSelect.innerHTML = '<option value="">Select Topic</option>';
        if (cTopicCont) cTopicCont.style.display = 'none';
        if (cTopicInput) cTopicInput.required = false;

        const topics = State.syllabusTree[pSelect.value]?.[sSelect.value]?.topics;
        if (sSelect.value && topics) {
            tSelect.innerHTML += topics.map(t => `<option value="${escapeHTML(t.id)}">${escapeHTML(t.text)}</option>`).join('') +
                `<option value="NEW" style="font-weight:bold; color:var(--color-red);">** + Create Custom Topic **</option>`;
        }
    };

    tSelect.onchange = () => {
        const isNew = tSelect.value === 'NEW';
        if (cTopicCont) cTopicCont.style.display = isNew ? 'block' : 'none';
        if (cTopicInput) cTopicInput.required = isNew;
    };

    taskForm.onsubmit = (e) => {
        e.preventDefault();
        const p = pSelect.value;
        const s = sSelect.value;
        const detail = document.getElementById('task-details')?.value.trim() || '';
        const baseDateStr = dateInput?.value || getLocalISODate(new Date());
        let titleStr = "", tId = "";

        if (tSelect.value === 'NEW') {
            titleStr = cTopicInput?.value.trim() || '';
            if (!titleStr) return alert("Please enter a custom topic name.");
            const isDuplicate = State.customTopics.some(t => t.text.toLowerCase() === titleStr.toLowerCase() && t.subject === s);
            if (isDuplicate) return alert("This custom topic already exists in this subject!");

            const groupId = State.syllabusTree[p][s].groupId;
            tId = `custom-${Date.now()}`;
            State.customTopics.push({ id: tId, groupId, paper: p, subject: s, text: titleStr });
            localStorage.setItem('upsc_custom_topics', JSON.stringify(State.customTopics));
            State.syllabusTree[p][s].topics.push({ id: tId, text: titleStr });
        } else {
            tId = tSelect.value;
            titleStr = tSelect.options[tSelect.selectedIndex]?.text || '';
        }

        const fullTitle = detail ? `${titleStr} (${detail})` : titleStr;
        const bd = new Date(baseDateStr + 'T00:00:00');
        const isOptionalPaper = p.toLowerCase().includes('optional');

        // Optional: 3d, 7d, 14d | Others: 3d, 7d, 15d
        const r1 = new Date(bd); r1.setDate(r1.getDate() + 3);
        const r2 = new Date(bd); r2.setDate(r2.getDate() + 7);
        const r3 = new Date(bd); r3.setDate(r3.getDate() + (isOptionalPaper ? 14 : 15));

        const nowId = Date.now();
        State.globalTasks.unshift(
            { id: `t_${nowId}_3`, paper: p, topicId: tId, title: fullTitle, tag: 'R3', category: s, date: getLocalISODate(r3), completed: false },
            { id: `t_${nowId}_2`, paper: p, topicId: tId, title: fullTitle, tag: 'R2', category: s, date: getLocalISODate(r2), completed: false },
            { id: `t_${nowId}_1`, paper: p, topicId: tId, title: fullTitle, tag: 'R1', category: s, date: getLocalISODate(r1), completed: false },
            { id: `t_${nowId}_0`, paper: p, topicId: tId, title: fullTitle, tag: 'FR', category: s, date: baseDateStr, completed: false }
        );

        localStorage.setItem('upsc_tasks_data', JSON.stringify(State.globalTasks));
        window.renderTasks();
        window.showToast?.("✅ Task + 3 Spaced Revisions Scheduled!", "success");

        pSelect.value = "";
        sSelect.innerHTML = '<option value="">Select Subject</option>';
        tSelect.innerHTML = '<option value="">Select Topic</option>';
        if (cTopicCont) cTopicCont.style.display = 'none';
        if (cTopicInput) cTopicInput.value = "";
        const detailsEl = document.getElementById('task-details');
        if (detailsEl) detailsEl.value = "";
    };

    document.querySelectorAll('.task-filter-btn[data-filter]').forEach(btn => {
        btn.onclick = () => {
            document.querySelectorAll('.task-filter-btn[data-filter]').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            window.renderTasks();
        };
    });

    const catFilter = document.getElementById('task-filter-cat');
    const stageFilter = document.getElementById('task-filter-stage');
    if (catFilter) catFilter.onchange = window.renderTasks;
    if (stageFilter) stageFilter.onchange = window.renderTasks;
    window.renderTasks();
};

window.renderTasks = function() {
    const list = document.getElementById('task-list-container');
    if (!list) return;

    const activeFilterBtn = document.querySelector('.task-filter-btn[data-filter].active');
    const fStat = activeFilterBtn ? activeFilterBtn.getAttribute('data-filter') : 'all';
    const fCat = document.getElementById('task-filter-cat')?.value || 'all';
    const fStage = document.getElementById('task-filter-stage')?.value || 'all';
    const tod = getLocalISODate(new Date());
    const tomD = new Date();
    tomD.setDate(tomD.getDate() + 1);
    const tom = getLocalISODate(tomD);

    const filtered = State.globalTasks.filter(t => {
        if (document.body.classList.contains('optional-focus') && getTaskPart(t) !== 'optional') return false;
        if (fStat === 'today' && t.date !== tod) return false;
        if (fStat === 'backlog' && (t.completed || t.date >= tod)) return false;
        if (fStat === 'tomorrow' && t.date !== tom) return false;
        if (fStage !== 'all' && t.tag !== fStage) return false;


        let pName = t.paper || "";
        if (!pName) {
            for (const p in State.syllabusTree) {
                if (State.syllabusTree[p][t.category]) { pName = p; break; }
            }
        }
        if (fCat !== 'all' && pName !== fCat) return false;
        return true;
    }).sort((a, b) => new Date(a.date) - new Date(b.date));

    list.innerHTML = filtered.length ? filtered.map(t => generateTaskCardHTML(t, tod)).join('') : `<div class="empty-state">No tasks found.</div>`;

    let tTot = 0, tDue = 0, bLog = 0, tmrw = 0;
    State.globalTasks.forEach(t => {
        tTot++;
        if (t.date === tod && !t.completed) tDue++;
        if (t.date < tod && !t.completed) bLog++;
        if (t.date === tom) tmrw++;
    });

    const setStat = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setStat('stat-today-total', tTot);
    setStat('stat-today-due', tDue);
    setStat('stat-backlog', bLog);
    setStat('stat-tomorrow', tmrw);
};

window.toggleMainTask = function(id) {
    State.globalTasks = State.globalTasks.map(t => {
        if (t.id === id) {
            const nextCompleted = !t.completed;
            const cbId = `${t.topicId}-${t.tag.toLowerCase()}`;
            localStorage.setItem('upsc_cb_' + cbId, nextCompleted);
            if (t.tag === 'FR') {
                if (nextCompleted) localStorage.setItem('upsc_cb_time_' + cbId, Date.now());
                else localStorage.removeItem('upsc_cb_time_' + cbId);
            }
            window.syncTaskToSyllabus?.(cbId, nextCompleted);
            return { ...t, completed: nextCompleted };
        }
        return t;
    });
    localStorage.setItem('upsc_tasks_data', JSON.stringify(State.globalTasks));

    if (document.getElementById('tasks')) window.renderTasks();
    if (document.getElementById('dashboard-page-wrapper')) window.renderDashboardTasks?.();
    if (document.getElementById('revision-page-wrapper')) window.renderRevisionTracker?.();
    if (document.getElementById('calendar-page-wrapper')) window.renderCalendar?.();
    if (document.getElementById('timer-page-wrapper')) window.renderTimerTasks?.();
};

window.deleteTask = function(id) {
    if (InlineTimerState.activeKey === id && InlineTimerState.isRunning) {
        clearInterval(InlineTimerState.intervalId);
        InlineTimerState.isRunning = false;
        InlineTimerState.sessionSecs = 0;
        InlineTimerState.activeKey = null;
        document.title = "UPSC Study Tracker";
    }
    State.globalTasks = State.globalTasks.filter(t => t.id !== id);
    localStorage.setItem('upsc_tasks_data', JSON.stringify(State.globalTasks));
    if (document.getElementById('tasks')) window.renderTasks();
    if (document.getElementById('dashboard-page-wrapper')) window.renderDashboardTasks?.();
};

window.shiftBacklogToToday = function() {
    const tod = getLocalISODate(new Date());
    const backlogCount = State.globalTasks.filter(t => !t.completed && t.date < tod).length;
    if (backlogCount === 0) return window.showToast?.("🎉 Zero backlog tasks to move!", "success");
    if (!confirm(`Move all ${backlogCount} overdue backlog tasks to Today (${tod})?`)) return;

    State.globalTasks = State.globalTasks.map(t => (!t.completed && t.date < tod) ? { ...t, date: tod } : t);
    localStorage.setItem('upsc_tasks_data', JSON.stringify(State.globalTasks));
    window.renderTasks();
    window.showToast?.(`⚡ Moved ${backlogCount} tasks to Today!`, "success");
};

window.distributeBacklogEvenly = function() {
    const tod = getLocalISODate(new Date());
    const overdueIds = new Set(State.globalTasks.filter(t => !t.completed && t.date < tod).map(t => t.id));
    if (overdueIds.size === 0) return window.showToast?.("🎉 No overdue backlog found!", "success");
    if (!confirm(`Spread ${overdueIds.size} overdue tasks evenly across the next 5 days?`)) return;

    let dayOffset = 0;
    State.globalTasks = State.globalTasks.map(t => {
        if (overdueIds.has(t.id)) {
            const targetD = new Date();
            targetD.setDate(targetD.getDate() + (dayOffset % 5));
            dayOffset++;
            return { ...t, date: getLocalISODate(targetD) };
        }
        return t;
    });

    localStorage.setItem('upsc_tasks_data', JSON.stringify(State.globalTasks));
    window.renderTasks();
    window.showToast?.(`🌊 Distributed ${overdueIds.size} tasks across 5 days!`, "info");
};
