// js/syllabus.js
import { State, safeJSONParse } from './state.js';
import { escapeHTML, getTopicTotalSeconds, formatTopicTotalTime, InlineTimerState, formatInlineClock } from './utils.js';

window.renderSyllabusDOM = function() {
    const containers = {
        'Prelims': document.getElementById('container-prelims'),
        'Mains': document.getElementById('container-mains'),
        'Optional': document.getElementById('container-optional'),
        'Current Affairs': document.getElementById('container-ca')
    };

    const htmlBuckets = { 'Prelims': '', 'Mains': '', 'Optional': '', 'Current Affairs': '' };

    for (const paper in State.syllabusTree) {
        let targetId = 'Current Affairs';
        if (paper.includes('Prelims')) targetId = 'Prelims';
        else if (paper.includes('Mains')) targetId = 'Mains';
        else if (paper.includes('Optional')) targetId = 'Optional';

        let accordionHtml = `
            <div class="accordion-item" data-paper="${escapeHTML(paper)}">
                <button class="accordion-header">${escapeHTML(paper)} <span class="icon">+</span></button>
                <div class="accordion-content">
        `;

        for (const subject in State.syllabusTree[paper]) {
            const group = State.syllabusTree[paper][subject];
            accordionHtml += `
                <div class="topic-group" data-group-id="${escapeHTML(group.groupId)}" data-subject="${escapeHTML(subject)}">
                    <button class="sub-accordion-header subject-heading">${escapeHTML(subject)}</button>
                    <div class="sub-accordion-content">
                        <div class="topic-list">
                            ${group.topics.map(t => `<div class="topic-item" data-id="${escapeHTML(t.id)}">${escapeHTML(t.text)}</div>`).join('')}
                        </div>
                    </div>
                </div>
            `;
        }

        accordionHtml += `</div></div>`;
        htmlBuckets[targetId] += accordionHtml;
    }

    for (const key in containers) {
        if (containers[key]) containers[key].innerHTML = htmlBuckets[key];
    }
};

window.removeTopic = function(topicId, paper, subject) {
    if (!confirm("Permanently delete this topic? This will erase ALL associated Tasks and Pomodoro study times across the tracker.")) return;

    if (InlineTimerState.topicId === topicId && InlineTimerState.isRunning) {
        clearInterval(InlineTimerState.intervalId);
        InlineTimerState.isRunning = false;
        InlineTimerState.sessionSecs = 0;
        InlineTimerState.activeKey = null;
        document.title = "UPSC Study Tracker";
    }

    State.customTopics = State.customTopics.filter(t => t.id !== topicId);
    localStorage.setItem('upsc_custom_topics', JSON.stringify(State.customTopics));

    const removed = safeJSONParse('upsc_removed_topics', []);
    if (!removed.includes(topicId)) removed.push(topicId);
    localStorage.setItem('upsc_removed_topics', JSON.stringify(removed));

    if (State.syllabusTree[paper]?.[subject]) {
        State.syllabusTree[paper][subject].topics = State.syllabusTree[paper][subject].topics.filter(t => t.id !== topicId);
    }

    State.globalTasks = State.globalTasks.filter(t => t.topicId !== topicId);
    localStorage.setItem('upsc_tasks_data', JSON.stringify(State.globalTasks));

    if (State.pomodoroStats?.syllabusTimes) {
        delete State.pomodoroStats.syllabusTimes[topicId];
        localStorage.setItem('upsc_pomodoro_stats', JSON.stringify(State.pomodoroStats));
    }

    window.pushToCloud?.(true);

    document.querySelector(`.topic-item[data-id="${topicId}"]`)?.remove();
    window.calculateSyllabusProgress();

    if (document.getElementById('tasks')) window.renderTasks?.();
    if (document.getElementById('timer-page-wrapper')) {
        window.renderTimerTasks?.();
        window.renderTimeTable?.();
    }
};

window.syncTaskToSyllabus = function(cbId, isChecked) {
    localStorage.setItem('upsc_cb_' + cbId, isChecked);
    const cb = document.getElementById(cbId);
    if (cb) {
        cb.checked = isChecked;
        window.updateMasterCheckboxState(cb.getAttribute('data-group'), cb.getAttribute('data-col'));
        window.calculateSyllabusProgress();
    }
};

window.syncSyllabusToTask = function(cbId, isChecked) {
    const parts = cbId.split('-');
    const tag = parts.pop().toUpperCase();
    const topicId = parts.join('-');

    let updated = false;
    State.globalTasks = State.globalTasks.map(t => {
        if (t.topicId === topicId && t.tag === tag) {
            updated = true;
            return { ...t, completed: isChecked };
        }
        return t;
    });

    if (updated) {
        localStorage.setItem('upsc_tasks_data', JSON.stringify(State.globalTasks));
        window.renderDashboardTasks?.();
        window.renderTasks?.();
    }
};

window.updateMasterCheckboxState = function(groupId, col) {
    const boxes = document.querySelectorAll(`.syllabus-cb.group-${groupId}[data-col="${col}"]`);
    const master = document.querySelector(`.master-cb[data-group="${groupId}"][data-col="${col}"]`);
    if (!master || boxes.length === 0) return;

    let all = true;
    boxes.forEach(b => {
        if (!b.checked && !b.closest('.topic-item')?.classList.contains('hidden')) all = false;
    });
    master.checked = all;
};

window.calculateSyllabusProgress = function() {
    if (!document.getElementById('prog-prelims-fr')) return;

    const getR = (g, c) => {
        const bx = document.querySelectorAll(`.syllabus-cb.group-${g}[data-col="${c}"]`);
        return bx.length ? Array.from(bx).filter(b => b.checked).length / bx.length : 0;
    };

    const setBar = (id, pctVal) => {
        const el = document.getElementById(id);
        if (!el) return;
        const pct = Math.round(pctVal * 100) + '%';
        el.style.width = pct;
        el.textContent = pct;
    };

    ['fr', 'r1', 'r2', 'r3', 'n'].forEach(c => {
        const p_gs1 = getR('p1-pol', c) * 0.15 + getR('p1-eco', c) * 0.13 + getR('p1-geo', c) * 0.15 + getR('p1-agr', c) * 0.02 + getR('p1-mod', c) * 0.06 + getR('p1-env', c) * 0.15 + getR('p1-ir', c) * 0.05 + getR('p1-gov', c) * 0.03 + getR('p1-art', c) * 0.09 + getR('p1-sci', c) * 0.15 + getR('p1-misc', c) * 0.02;
        const p_csat = getR('p-csat-comp', c) * 0.32 + getR('p-csat-lr', c) * 0.32 + getR('p-csat-qa', c) * 0.32 + getR('p-csat-dm', c) * 0.04;
        setBar(`prog-prelims-${c}`, p_gs1 * 0.8 + p_csat * 0.2);

        const m_es = getR('m-essay-phil', c) * 0.5 + getR('m-essay-soc', c) * 0.5;
        const m_g1 = getR('m-gs1-art', c) * 0.15 + getR('m-gs1-mod', c) * 0.1 + getR('m-gs1-post', c) * 0.05 + getR('m-gs1-world', c) * 0.05 + getR('m-gs1-soc', c) * 0.35 + getR('m-gs1-geo', c) * 0.3;
        const m_g2 = getR('m-gs2-pol', c) * 0.5 + getR('m-gs2-gov', c) * 0.15 + getR('m-gs2-sj', c) * 0.15 + getR('m-gs2-ir', c) * 0.2;
        const m_g3 = (getR('m-gs3-eco', c) + getR('m-gs3-agr', c) + getR('m-gs3-sec', c) + getR('m-gs3-sci', c) + getR('m-gs3-env', c)) / 5;
        const m_g4 = (getR('m-gs4-t1', c) + getR('m-gs4-t2', c) + getR('m-gs4-t3', c) + getR('m-gs4-t4', c) + getR('m-gs4-t5', c) + getR('m-gs4-t6', c) + getR('m-gs4-t7', c) + getR('m-gs4-t8', c)) / 8;
        setBar(`prog-mains-${c}`, (m_es + m_g1 + m_g2 + m_g3 + m_g4) / 5);

        const optBoxes = document.querySelectorAll(`.cat-optional .syllabus-cb[data-col="${c}"]`);
        const optTotal = optBoxes.length ? Array.from(optBoxes).filter(b => b.checked).length / optBoxes.length : 0;
        setBar(`prog-optional-${c}`, optTotal);

        const caTot = (getR('ca-hist', c) + getR('ca-soc', c) + getR('ca-geo', c) + getR('ca-pol', c) + getR('ca-gov', c) + getR('ca-ir', c) + getR('ca-eco', c) + getR('ca-env', c) + getR('ca-sci', c) + getR('ca-sec', c) + getR('ca-map', c)) / 11;
        setBar(`prog-ca-${c}`, caTot);
    });
};

window.initSyllabus = function() {
    State.customTopics.forEach(topic => {
        const groupEl = document.querySelector(`.topic-group[data-group-id="${topic.groupId}"] .topic-list`);
        if (groupEl && !groupEl.querySelector(`[data-id="${topic.id}"]`)) {
            const div = document.createElement('div');
            div.className = 'topic-item';
            div.setAttribute('data-id', topic.id);
            div.textContent = topic.text;
            groupEl.appendChild(div);
        }
    });

    document.querySelectorAll('.topic-group').forEach(group => {
        const groupId = group.getAttribute('data-group-id');
        const headingBtn = group.querySelector('.sub-accordion-header');
        const headingText = headingBtn.querySelector('.heading-text')
            ? headingBtn.querySelector('.heading-text').textContent.trim()
            : headingBtn.textContent.replace(/\(\d+\%\)/g, '').trim();
        const content = group.querySelector('.sub-accordion-content');
        const paper = group.closest('.accordion-item').getAttribute('data-paper');
        const subject = group.getAttribute('data-subject');

        headingBtn.innerHTML = `
            <span class="heading-text">${escapeHTML(headingText)}</span>
            <div class="master-cb-group" onclick="event.stopPropagation()">
                <input type="checkbox" class="master-cb" data-col="fr" data-group="${escapeHTML(groupId)}">
                <input type="checkbox" class="master-cb" data-col="r1" data-group="${escapeHTML(groupId)}">
                <input type="checkbox" class="master-cb" data-col="r2" data-group="${escapeHTML(groupId)}">
                <input type="checkbox" class="master-cb" data-col="r3" data-group="${escapeHTML(groupId)}">
                <input type="checkbox" class="master-cb" data-col="n"  data-group="${escapeHTML(groupId)}">
            </div>
            <span class="sub-icon">+</span>
        `;

        if (!content.querySelector('.cb-header-row')) {
            const hr = document.createElement('div');
            hr.className = 'cb-header-row';
            hr.innerHTML = `<span>FR</span><span>R1</span><span>R2</span><span>R3</span><span>N</span>`;
            content.insertBefore(hr, content.firstChild);
        }

        group.querySelectorAll('.topic-item').forEach(item => {
            if (item.querySelector('.cb-group')) return;

            const id = item.getAttribute('data-id');
            const text = item.textContent.trim();
            const hasSavedNote = Boolean(localStorage.getItem(`upsc_cb_note_${id}`) || localStorage.getItem(`upsc_cb_link_${id}`));
            const safeId = escapeHTML(id);
            const safeTitleAttr = escapeHTML(text).replace(/'/g, "\\'");
            const safePaperAttr = escapeHTML(paper).replace(/'/g, "\\'");
            const safeSubAttr = escapeHTML(subject).replace(/'/g, "\\'");
            const totalSecs = getTopicTotalSeconds(id);
            const isThisActive = InlineTimerState.activeKey === id;
            const isRunning = isThisActive && InlineTimerState.isRunning;

            item.innerHTML = `
                <div style="display:flex; justify-content:space-between; align-items:center; flex:1; padding-right:15px; overflow:hidden; gap:10px; flex-wrap:wrap;">
                    <div style="display:flex; align-items:center; gap:8px; flex:1; min-width:180px;">
                        <span class="topic-time-pill" data-topic-total="${safeId}" title="Total Study Time Logged">⏱️ ${formatTopicTotalTime(totalSecs)}</span>
                        <span class="topic-text" style="padding-right:0;">${escapeHTML(text)}</span>
                    </div>
                    <div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
                        <span data-timer-clock="${safeId}" style="font-family:monospace; font-size:0.78rem; font-weight:800; color:var(--color-blue);">${isThisActive ? formatInlineClock(InlineTimerState.sessionSecs) : ''}</span>
                        <button type="button" data-syl-btn="${safeId}" onclick="window.toggleInlineTaskTimer('${safeId}', '${safeId}', '${safeTitleAttr}')"
                            style="background:${isRunning ? 'var(--color-amber)' : 'var(--bg-alt)'}; color:${isRunning ? '#fff' : 'var(--color-blue)'}; border:1px solid var(--border-main); padding:3px 8px; border-radius:12px; font-size:0.72rem; font-weight:700; cursor:pointer;" title="Auto-Log Study Time to Topic">
                            ${isRunning ? '⏸ Pause' : '▶ Timer'}
                        </button>
                        <button class="btn-remove-minimal note-btn-${safeId}" onclick="window.openTopicNoteModal('${safeId}', '${safeTitleAttr}')" title="Open Micro-Notes Vault" style="color:${hasSavedNote ? 'var(--color-blue)' : 'var(--text-faded)'}; font-size:0.95rem; margin-left:2px;">📝</button>
                        <button class="btn-remove-minimal" onclick="window.removeTopic('${safeId}', '${safePaperAttr}', '${safeSubAttr}')" title="Remove Topic" style="margin-left:0;">✕</button>
                    </div>
                </div>
                <div class="cb-group">
                    <input type="checkbox" class="syllabus-cb cb-fr group-${escapeHTML(groupId)}" id="${safeId}-fr" data-col="fr" data-group="${escapeHTML(groupId)}">
                    <input type="checkbox" class="syllabus-cb cb-r1 group-${escapeHTML(groupId)}" id="${safeId}-r1" data-col="r1" data-group="${escapeHTML(groupId)}">
                    <input type="checkbox" class="syllabus-cb cb-r2 group-${escapeHTML(groupId)}" id="${safeId}-r2" data-col="r2" data-group="${escapeHTML(groupId)}">
                    <input type="checkbox" class="syllabus-cb cb-r3 group-${escapeHTML(groupId)}" id="${safeId}-r3" data-col="r3" data-group="${escapeHTML(groupId)}">
                    <input type="checkbox" class="syllabus-cb cb-n  group-${escapeHTML(groupId)}" id="${safeId}-n"  data-col="n"  data-group="${escapeHTML(groupId)}">
                </div>
            `;
        });

        if (!content.querySelector('.add-topic-btn')) {
            const addBtn = document.createElement('button');
            addBtn.className = 'add-topic-btn';
            addBtn.textContent = '+ Add Custom Topic';
            addBtn.onclick = () => {
                const name = prompt("New topic name:");
                if (name && name.trim()) {
                    const cleanName = name.trim();
                    const nId = `custom-${Date.now()}`;
                    State.customTopics.push({ id: nId, groupId, paper, subject, text: cleanName });
                    localStorage.setItem('upsc_custom_topics', JSON.stringify(State.customTopics));
                    State.syllabusTree[paper][subject].topics.push({ id: nId, text: cleanName });
                    window.initSyllabus();
                }
            };
            content.appendChild(addBtn);
        }
    });

    document.querySelectorAll('.accordion-header').forEach(acc => {
        acc.onclick = function() {
            const panel = this.nextElementSibling;
            if (panel.style.maxHeight) {
                panel.style.maxHeight = null;
                panel.style.padding = "0 20px";
            } else {
                panel.style.maxHeight = panel.scrollHeight + 5000 + "px";
                panel.style.padding = "20px";
            }
        };
    });

    document.querySelectorAll('.sub-accordion-header').forEach(acc => {
        acc.onclick = function(e) {
            if (e.target.tagName === 'INPUT') return;
            const panel = this.nextElementSibling;
            if (panel.style.maxHeight) {
                panel.style.maxHeight = null;
                panel.style.paddingTop = "0";
                panel.style.paddingBottom = "0";
            } else {
                panel.style.maxHeight = panel.scrollHeight + 1000 + "px";
                panel.style.paddingTop = "10px";
                panel.style.paddingBottom = "10px";
            }
            const parent = this.closest('.accordion-content');
            if (parent && parent.style.maxHeight) {
                parent.style.maxHeight = parent.scrollHeight + panel.scrollHeight + 5000 + "px";
            }
        };
    });

    document.querySelectorAll('.master-cb').forEach(m => {
        m.onchange = function() {
            const col = this.getAttribute('data-col');
            document.querySelectorAll(`.syllabus-cb.group-${this.getAttribute('data-group')}[data-col="${col}"]`).forEach(cb => {
                if (!cb.closest('.topic-item')?.classList.contains('hidden')) {
                    cb.checked = this.checked;
                    localStorage.setItem('upsc_cb_' + cb.id, cb.checked);
                    if (col === 'fr') {
                        if (cb.checked) localStorage.setItem('upsc_cb_time_' + cb.id, Date.now());
                        else localStorage.removeItem('upsc_cb_time_' + cb.id);
                    }
                    window.syncSyllabusToTask(cb.id, this.checked);
                }
            });
            window.calculateSyllabusProgress();
        };
    });

    document.querySelectorAll('.syllabus-cb').forEach(cb => {
        cb.onchange = function() {
            localStorage.setItem('upsc_cb_' + this.id, this.checked);
            if (this.getAttribute('data-col') === 'fr') {
                if (this.checked) localStorage.setItem('upsc_cb_time_' + this.id, Date.now());
                else localStorage.removeItem('upsc_cb_time_' + this.id);
            }
            window.updateMasterCheckboxState(this.getAttribute('data-group'), this.getAttribute('data-col'));
            window.syncSyllabusToTask(this.id, this.checked);
            window.calculateSyllabusProgress();
            window.checkRevisionDecay?.();
        };
    });

    document.querySelectorAll('.cat-btn').forEach(btn => {
        btn.onclick = () => {
            document.querySelectorAll('.cat-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            const cat = btn.getAttribute('data-cat');
            document.querySelectorAll('.syllabus-group').forEach(g => {
                g.style.display = (cat === 'all' || g.classList.contains(cat)) ? 'block' : 'none';
            });
        };
    });

    const statusFilter = document.getElementById('status-filter');
    if (statusFilter) {
        statusFilter.onchange = () => {
            const val = statusFilter.value;
            document.querySelectorAll('.topic-item').forEach(item => {
                const cbs = item.querySelectorAll('.syllabus-cb');
                let c = 0;
                const obj = {};
                cbs.forEach(cb => { if (cb.checked) c++; obj[cb.getAttribute('data-col')] = cb.checked; });
                let show = true;
                if (val === 'complete') show = (c === 5);
                else if (val === 'incomplete') show = (c < 5);
                else if (val.includes('-pending')) show = !obj[val.split('-')[0]];
                item.classList.toggle('hidden', !show);
            });
        };
    }

    document.querySelectorAll('.syllabus-cb').forEach(cb => {
        cb.checked = (localStorage.getItem('upsc_cb_' + cb.id) === 'true');
    });

    document.querySelectorAll('.topic-group').forEach(group => {
        ['fr', 'r1', 'r2', 'r3', 'n'].forEach(col => window.updateMasterCheckboxState(group.getAttribute('data-group-id'), col));
    });

    window.calculateSyllabusProgress();
    window.checkRevisionDecay?.();
};

window.openTopicNoteModal = function(topicId, topicTitle) {
    let modal = document.getElementById('syllabus-note-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'syllabus-note-modal';
        modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.65); z-index:9999; display:flex; align-items:center; justify-content:center; padding:20px; backdrop-filter:blur(4px);';
        document.body.appendChild(modal);
    }

    const savedNote = localStorage.getItem(`upsc_cb_note_${topicId}`) || '';
    const savedLink = localStorage.getItem(`upsc_cb_link_${topicId}`) || '';
    const linkedVaultItems = (State.quoteBank || []).filter(q => q.linkedTopicId === topicId);

    const linkedHtml = linkedVaultItems.length ? `
        <div style="margin-bottom:14px; padding:12px; border-radius:10px; background:var(--bg-alt); border:1px solid var(--border-main); max-height:160px; overflow-y:auto;">
            <div style="font-size:0.78rem; font-weight:800; color:var(--color-blue); text-transform:uppercase; margin-bottom:8px;">
                🔗 Auto-Linked Current Affairs, Judgments & Data (${linkedVaultItems.length})
            </div>
            ${linkedVaultItems.map(item => `
                <div style="font-size:0.83rem; color:var(--text-main); padding:6px 0; border-bottom:1px dashed var(--border-light);">
                    <span class="badge badge-cat" style="margin-right:6px;">${escapeHTML(item.type)}</span>
                    ${escapeHTML(item.text)} ${item.author ? `<strong style="color:var(--text-muted);">(${escapeHTML(item.author)})</strong>` : ''}
                </div>
            `).join('')}
        </div>
    ` : '';

    modal.innerHTML = `
        <div style="background:var(--bg-card); border:1px solid var(--border-main); width:100%; max-width:600px; border-radius:14px; padding:24px; box-shadow:0 20px 40px rgba(0,0,0,0.3);">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:15px;">
                <h3 style="margin:0; font-size:1.1rem; color:var(--text-main);">📝 Micro-Notes: ${escapeHTML(topicTitle)}</h3>
                <button onclick="document.getElementById('syllabus-note-modal').style.display='none'" style="background:none; border:none; font-size:1.3rem; color:var(--text-light); cursor:pointer;">✕</button>
            </div>
            ${linkedHtml}
            <input type="url" id="modal-topic-link" placeholder="🔗 Paste Google Doc / Notion / PDF Link (Optional)" value="${escapeHTML(savedLink)}" style="width:100%; padding:10px; border-radius:8px; border:1px solid var(--border-main); background:var(--bg-alt); color:var(--text-main); margin-bottom:10px;">
            ${savedLink ? `<a href="${escapeHTML(savedLink)}" target="_blank" rel="noopener noreferrer" style="display:inline-block; font-size:0.82rem; color:var(--color-blue); margin-bottom:12px; font-weight:bold;">↗ Open Attached Note Link</a>` : ''}
            <textarea id="modal-topic-note" rows="7" placeholder="Write 5-bullet Last Minute Revision triggers, Articles, Data, or Thinkers here..." style="width:100%; padding:12px; border-radius:8px; border:1px solid var(--border-main); background:var(--bg-alt); color:var(--text-main); font-family:inherit; resize:vertical; margin-bottom:15px;">${escapeHTML(savedNote)}</textarea>
            <div style="display:flex; justify-content:flex-end; gap:10px;">
                <button onclick="document.getElementById('syllabus-note-modal').style.display='none'" style="padding:10px 18px; border-radius:8px; border:1px solid var(--border-main); background:var(--bg-alt); color:var(--text-main); cursor:pointer; font-weight:600;">Cancel</button>
                <button class="btn-primary" onclick="window.saveTopicNote('${escapeHTML(topicId)}')">💾 Save & Mark Notes Done</button>
            </div>
        </div>
    `;
    modal.style.display = 'flex';
};

window.saveTopicNote = function(topicId) {
    const noteText = document.getElementById('modal-topic-note')?.value.trim() || '';
    const linkText = document.getElementById('modal-topic-link')?.value.trim() || '';

    if (noteText) localStorage.setItem(`upsc_cb_note_${topicId}`, noteText);
    else localStorage.removeItem(`upsc_cb_note_${topicId}`);

    if (linkText) localStorage.setItem(`upsc_cb_link_${topicId}`, linkText);
    else localStorage.removeItem(`upsc_cb_link_${topicId}`);

    const nCb = document.getElementById(`${topicId}-n`);
    if (nCb && (noteText || linkText)) {
        nCb.checked = true;
        localStorage.setItem(`upsc_cb_${topicId}-n`, 'true');
        window.updateMasterCheckboxState(nCb.getAttribute('data-group'), 'n');
        window.calculateSyllabusProgress();
    }

    const noteBtn = document.querySelector(`.note-btn-${topicId}`);
    if (noteBtn) noteBtn.style.color = (noteText || linkText) ? 'var(--color-blue)' : 'var(--text-faded)';

    document.getElementById('syllabus-note-modal').style.display = 'none';
    window.showToast?.("📝 Topic Micro-Note Saved!", "success");
};
