// js/journal.js
import { safeJSONParse } from './state.js';
import { getLocalISODate, escapeHTML } from './utils.js';

window.editingJournalIndex = null;

const dailyAffirmations = [
    "I am capable of mastering this syllabus, one topic at a time.",
    "Consistency is my greatest weapon.",
    "I forgive myself for bad study days and keep moving forward.",
    "I embrace the struggle, for it is forging my resilience.",
    "I am not behind; I am exactly where I need to be right now.",
    "Every hour of focus brings me closer to my goal.",
    "I have the strength to tackle my unwanted experiences and grow from them."
];

window.setMood = function(btn, mood) {
    document.querySelectorAll('.j-mood-btn').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');
    const moodVal = document.getElementById('j-mood-val');
    if (moodVal) moodVal.value = mood;
};

window.saveStructuredJournal = function() {
    const intent = document.getElementById('j-intent')?.value.trim() || '';
    const did1 = document.getElementById('j-did1')?.value.trim() || '';
    const unwanted1 = document.getElementById('j-unwanted1')?.value.trim() || '';

    if (!intent && !did1 && !unwanted1) {
        return alert("Please write something before saving!");
    }

    const rawDate = document.getElementById('j-date')?.value || getLocalISODate(new Date());
    const dateObj = new Date(rawDate + 'T00:00:00');
    const formattedDate = dateObj.toLocaleDateString('en-US', {
        weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
    });

    const newPage = {
        rawDate,
        date: formattedDate,
        intent,
        did1,
        did2: document.getElementById('j-did2')?.value.trim() || '',
        unwanted1,
        unwanted2: document.getElementById('j-unwanted2')?.value.trim() || '',
        mood: document.getElementById('j-mood-val')?.value || 'Neutral',
        well: document.getElementById('j-well')?.value.trim() || '',
        letgo: document.getElementById('j-letgo')?.value.trim() || ''
    };

    const entries = safeJSONParse('upsc_journal_data', []);

    if (window.editingJournalIndex !== null && entries[window.editingJournalIndex]) {
        entries[window.editingJournalIndex] = newPage;
        window.editingJournalIndex = null;
        const saveBtn = document.getElementById('save-journal-btn');
        if (saveBtn) saveBtn.innerText = "📖 Add Page to My Book";
    } else {
        entries.unshift(newPage);
    }

    localStorage.setItem('upsc_journal_data', JSON.stringify(entries));
    window.pushToCloud?.(true);

    document.querySelectorAll('.j-input').forEach(input => { input.value = ''; });
    const dateEl = document.getElementById('j-date');
    if (dateEl) dateEl.value = getLocalISODate(new Date());
    window.renderJournalHistory();
    window.showToast?.("📖 Journal Page Saved!", "success");
};

window.editJournalEntry = function(index) {
    const entries = safeJSONParse('upsc_journal_data', []);
    const entry = entries[index];
    if (!entry) return;

    const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
    if (entry.rawDate) setVal('j-date', entry.rawDate);
    setVal('j-intent', entry.intent || '');
    setVal('j-did1', entry.did1 || entry.care1 || '');
    setVal('j-did2', entry.did2 || entry.care2 || '');
    setVal('j-unwanted1', entry.unwanted1 || entry.grat1 || '');
    setVal('j-unwanted2', entry.unwanted2 || entry.grat2 || '');
    setVal('j-well', entry.well || '');
    setVal('j-letgo', entry.letgo || '');

    const mood = entry.mood || 'Neutral';
    setVal('j-mood-val', mood);
    const moodBtns = document.querySelectorAll('.j-mood-btn');
    moodBtns.forEach(b => b.classList.remove('active'));
    if (mood === 'Happy' && moodBtns[0]) moodBtns[0].classList.add('active');
    else if (mood === 'Neutral' && moodBtns[1]) moodBtns[1].classList.add('active');
    else if (mood === 'Sad' && moodBtns[2]) moodBtns[2].classList.add('active');

    window.editingJournalIndex = index;

    const saveBtn = document.getElementById('save-journal-btn');
    if (saveBtn) saveBtn.innerText = "💾 Update Entry";
    document.getElementById('journal-form')?.scrollIntoView({ behavior: 'smooth' });
};

window.deleteJournalEntry = function(index) {
    if (!confirm("Are you sure you want to permanently delete this page?")) return;
    const entries = safeJSONParse('upsc_journal_data', []);
    entries.splice(index, 1);

    if (window.editingJournalIndex === index) {
        window.editingJournalIndex = null;
        const saveBtn = document.getElementById('save-journal-btn');
        if (saveBtn) saveBtn.innerText = "📖 Add Page to My Book";
    } else if (window.editingJournalIndex !== null && window.editingJournalIndex > index) {
        window.editingJournalIndex--;
    }

    localStorage.setItem('upsc_journal_data', JSON.stringify(entries));
    window.pushToCloud?.(true);
    window.renderJournalHistory();
};

window.renderJournalHistory = function() {
    const bookContainer = document.getElementById('journal-book');
    const statsContainer = document.getElementById('journal-stats');
    const affContainer = document.getElementById('daily-affirmation');
    const dateInput = document.getElementById('j-date');
    if (!bookContainer) return;

    if (dateInput && !dateInput.value) dateInput.value = getLocalISODate(new Date());

    if (affContainer) {
        const dayOfYear = Math.floor((new Date() - new Date(new Date().getFullYear(), 0, 0)) / 86400000);
        affContainer.innerText = dailyAffirmations[dayOfYear % dailyAffirmations.length];
    }

    const entries = safeJSONParse('upsc_journal_data', []);

    let happyCount = 0, neutralCount = 0, sadCount = 0;
    entries.forEach(e => {
        if (e.mood === 'Happy') happyCount++;
        else if (e.mood === 'Sad') sadCount++;
        else neutralCount++;
    });

    if (statsContainer) {
        statsContainer.innerHTML = `Total Days: ${entries.length} | 🙂 ${happyCount} | 😐 ${neutralCount} | ☹️ ${sadCount}`;
    }

    if (entries.length === 0) {
        bookContainer.innerHTML = '<p style="color: var(--text-light); text-align: center; padding: 30px;">Your book is empty. Fill out the form above to create your first page.</p>';
        return;
    }

    bookContainer.innerHTML = entries.map((page, index) => `
        <div style="background: var(--bg-card); padding: 25px; border-radius: 15px; box-shadow: var(--shadow-md); border-left: 6px solid var(--color-amber); position: relative;">
            <div style="position: absolute; top: 15px; right: 15px;">
                <button onclick="window.editJournalEntry(${index})" style="background:none; border:none; color:var(--color-blue); cursor:pointer; font-size:16px;" title="Edit">✏️</button>
                <button onclick="window.deleteJournalEntry(${index})" style="background:none; border:none; color:var(--color-red); cursor:pointer; font-size:16px; margin-left:10px;" title="Delete">🗑️</button>
            </div>

            <div style="color: var(--color-amber); font-weight: bold; margin-bottom: 15px; font-size: 14px; text-transform: uppercase;">📅 ${escapeHTML(page.date)}</div>

            ${page.intent ? `<div style="margin-bottom: 10px; color: var(--text-main);"><strong>☀️ Intention:</strong> ${escapeHTML(page.intent)}</div>` : ''}

            ${(page.did1 || page.did2 || page.care1) ? `<div style="margin-bottom: 10px; color: var(--text-main);"><strong>📝 What I did:</strong> <ul style="margin: 5px 0 0 20px; padding: 0;">
                ${page.did1 || page.care1 ? `<li>${escapeHTML(page.did1 || page.care1)}</li>` : ''}
                ${page.did2 || page.care2 ? `<li>${escapeHTML(page.did2 || page.care2)}</li>` : ''}
            </ul></div>` : ''}

            ${(page.unwanted1 || page.unwanted2 || page.grat1) ? `<div style="margin-bottom: 10px; color: var(--text-main);"><strong>🌧️ Unwanted experiences:</strong> <ul style="margin: 5px 0 0 20px; padding: 0;">
                ${page.unwanted1 || page.grat1 ? `<li>${escapeHTML(page.unwanted1 || page.grat1)}</li>` : ''}
                ${page.unwanted2 || page.grat2 ? `<li>${escapeHTML(page.unwanted2 || page.grat2)}</li>` : ''}
            </ul></div>` : ''}

            <div style="margin-top: 15px; padding-top: 15px; border-top: 1px dashed var(--border-main); color: var(--text-main); display:flex; flex-wrap:wrap; gap:12px; align-items:center;">
                <span style="display: inline-block; background: var(--bg-hover); padding: 4px 10px; border-radius: 20px; font-size: 13px;">Mood: ${escapeHTML(page.mood)}</span>
                ${page.well ? `<span style="font-size: 13px; color: var(--text-light);"><strong>Went well:</strong> ${escapeHTML(page.well)}</span>` : ''}
                ${page.letgo ? `<span style="font-size: 13px; color: var(--text-light);"><strong>Let go of:</strong> ${escapeHTML(page.letgo)}</span>` : ''}
            </div>
        </div>
    `).join('');
};
