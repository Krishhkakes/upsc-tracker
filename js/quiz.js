// js/quiz.js — Lazy-Loading Engine with Level, Prelims Bytes & Subcollection Sync
import { State, safeJSONParse } from './state.js';
import { getLocalISODate, escapeHTML } from './utils.js';
import { registerPageCleanup } from './router.js';

let vsCodeQuizzesCatalog = [];
let activeQuizData = [];
let activeQuizTitle = "Mock Quiz";
let activeQuizId = null;
let activeQuizCategory = "Prelims";
let currentQuestionIndex = 0;
let userAnswers = {};
let userAnswerRound = {};      // 1, 2, or 3
let questionTagRound = {};     // '50-50' or 'blind'
let struckOptions = {};
let currentExamRound = 1;
let visitedQuestions = new Set();

let quizTimerInterval = null;
let quizSecondsLeft = 0;
let activeLibraryCategory = 'Prelims';
let activePrelimsSource = 'all';
let activeSarrthiSubject = 'all';
let activeMistakeDivision = 'Prelims';

const DEFAULT_TARGETS = {
    pre_gs: 105, pre_csat: 75, pre_ca: 110,
    m_essay: 135, m_gs1: 100, m_gs2: 115, m_gs3: 95, m_gs4: 110, m_op1: 140, m_op2: 140
};

const SUBJECT_KEYWORDS = {
    "Polity": ["constitution", "parliament", "president", "governor", "supreme court", "fundamental right", "dpsp", "directive principle", "article ", "amendment", "schedule", "panchayat", "speaker", "lok sabha", "rajya sabha", "writ", "bill", "election commission", "cag", "attorney general", "federalism", "citizen", "preamble", "ordinance", "judicial"],
    "Economics": ["rbi", "monetary policy", "repo rate", "inflation", "gdp", "gnp", "fiscal deficit", "budget", "gst", "tax", "balance of payment", "rupee", "sebi", "bond", "bank", "nbfc", "msme", "imf", "world bank", "wto", "fdi", "fpi", "subsidy", "msp", "capital market", "current account", "liquidity", "money multiplier"],
    "Environment": ["biodiversity", "national park", "wildlife sanctuary", "tiger reserve", "ramsar", "wetland", "iucn", "endangered", "biosphere", "climate change", "unfccc", "cop", "carbon", "greenhouse", "ozone", "pollution", "eia", "forest", "coral", "mangrove", "ecosystem", "species", "cites", "cms"],
    "Modern History": ["british", "east india company", "1857", "gandhi", "nehru", "congress", "swadeshi", "non-cooperation", "civil disobedience", "quit india", "viceroy", "governor-general", "act of 1909", "act of 1919", "act of 1935", "peasant", "satyagraha", "partition", "cabinet mission", "cripps", "round table", "bhagat singh", "subhas chandra"],
    "Ancient & Art/Culture": ["indus valley", "harappa", "vedic", "buddhism", "buddha", "bodhisattva", "jainism", "mahavira", "maurya", "ashoka", "gupta", "chola", "pallava", "vijayanagara", "rock-cut", "temple", "stupa", "cave", "ajanta", "ellora", "bhakti", "sufi", "sangam", "inscription", "classical dance", "unesco", "mughal", "delhi sultanate"],
    "Geography": ["monsoon", "cyclone", "ocean current", "el nino", "la nina", "plate tectonic", "volcano", "earthquake", "river", "tributary", "himalaya", "western ghats", "soil", "alluvial", "black soil", "mineral", "coal", "latitude", "longitude", "atmosphere", "troposphere", "jet stream", "glacier", "pass", "strait"],
    "Science & Tech": ["isro", "satellite", "launch vehicle", "pslv", "gslv", "orbit", "dna", "rna", "crispr", "gene", "vaccine", "virus", "bacteria", "stem cell", "artificial intelligence", "quantum", "blockchain", "5g", "nanotechnology", "nuclear", "reactor", "missile", "drdo", "telescope"],
    "International Relations": ["united nations", "unsc", "g20", "g7", "brics", "sco", "asean", "bimstec", "quad", "aukus", "nato", "treaty", "bilateral", "indo-pacific", "south china sea", "red sea", "west asia", "european union", "icj"],
    "CSAT Quant": ["average", "percentage", "ratio", "probability", "permutation", "combination", "speed", "distance", "time", "train", "work", "interest", "profit", "loss", "number", "digit", "remainder", "divisible", "integer"],
    "CSAT Reasoning": ["syllogism", "statement", "conclusion", "blood relation", "direction", "sequence", "series", "clock", "calendar", "coding", "arrangement", "cube", "dice"],
    "CSAT Comprehension": ["passage", "author", "implies", "inference", "assumption", "corollary", "central idea", "message of the passage", "according to the passage"]
};

function renderLevelBadgeHTML(level) {
    if (!level || !String(level).trim()) return '';
    const clean = String(level).trim();
    const low = clean.toLowerCase();
    let style = 'background:rgba(245,158,11,0.16); color:#d97706; border:1px solid #f59e0b;';
    if (low === 'easy') style = 'background:rgba(16,185,129,0.16); color:#059669; border:1px solid #10b981;';
    else if (low === 'hard') style = 'background:var(--color-red-light); color:var(--color-red); border:1px solid var(--color-red);';
    return `<span class="badge" style="margin-left:6px; ${style}">Level: ${escapeHTML(clean)}</span>`;
}

function renderPrelimsBytesHTML(bytesText) {
    if (!bytesText || !String(bytesText).trim()) return '';
    return `
        <div style="margin-top:10px; padding:10px 12px; border-radius:8px; background:var(--bg-card); border-left:4px solid var(--color-blue); font-size:0.82rem; color:var(--text-main); white-space:pre-line; line-height:1.55;">
            <strong style="color:var(--color-blue); display:block; margin-bottom:4px;">📌 Prelims Bytes</strong>${escapeHTML(bytesText)}
        </div>
    `;
}

export function autoDetectQuestionSubject(qObj, fallbackHeading = 'Prelims') {
    const stored = (qObj.topic || qObj.subject || '').trim();
    const junkTopics = ['general', 'prelims', 'mock', 'unknown', 'test', 'csat', ''];
    if (!junkTopics.includes(stored.toLowerCase())) {
        return stored;
    }
    const combinedText = `${qObj.question || ''} ${(qObj.options || []).join(' ')} ${qObj.explanation || ''}`.toLowerCase();
    if (fallbackHeading === 'CSAT' || qObj.categoryHeading === 'CSAT') {
        for (const kw of SUBJECT_KEYWORDS["CSAT Comprehension"]) {
            if (combinedText.includes(kw)) return "CSAT Comprehension";
        }
        for (const kw of SUBJECT_KEYWORDS["CSAT Reasoning"]) {
            if (combinedText.includes(kw)) return "CSAT Reasoning";
        }
        return "CSAT Quant";
    }
    let bestSubject = null;
    let bestScore = 0;
    for (const [subject, keywords] of Object.entries(SUBJECT_KEYWORDS)) {
        let score = 0;
        for (const kw of keywords) {
            if (combinedText.includes(kw)) score++;
        }
        if (score > bestScore) {
            bestScore = score;
            bestSubject = subject;
        }
    }
    if (bestSubject) return bestSubject;
    if (fallbackHeading === 'Current Affairs') return 'Current Affairs';
    return 'General Studies';
}

function normalizeQuestionList(rawArray, categoryHeading = 'Prelims') {
    return rawArray.map((item, idx) => {
        const rawOpts = item.options || item.choices || [];
        const formattedOpts = rawOpts.map((opt, i) => {
            const clean = String(opt).replace(/^[A-Da-d1-4][\)\.\:]\s*/, '');
            return `${String.fromCharCode(65 + i)}) ${clean}`;
        });
        let ans = String(item.answer || item.correct || item.correctAnswer || 'A').trim().toUpperCase();
        if (['1', '2', '3', '4'].includes(ans)) ans = String.fromCharCode(64 + parseInt(ans, 10));
        else ans = ans.charAt(0);
        const detectedSubject = autoDetectQuestionSubject(item, categoryHeading);
        return {
            id: idx + 1,
            categoryHeading,
            topic: detectedSubject,
            level: item.level ? String(item.level).trim() : null,
            prelims_bytes: item.prelims_bytes ? String(item.prelims_bytes).trim() : null,
            question: item.question || item.q || 'Question text missing',
            options: formattedOpts,
            answer: ['A', 'B', 'C', 'D'].includes(ans) ? ans : 'A',
            explanation: item.explanation || item.exp || item.solution || `Classified under ${detectedSubject}.`
        };
    });
}

// ================= SUB-NAVIGATION SWITCHER =================
window.switchQuizHubSubtab = function(tabName, btnEl) {
    if (btnEl) {
        btnEl.parentElement.querySelectorAll('.rev-tab-btn').forEach(b => b.classList.remove('active'));
        btnEl.classList.add('active');
    }
    ['library', 'heatmap', 'mistakes', 'trajectory'].forEach(t => {
        const sec = document.getElementById(`qhub-tab-${t}`);
        if (sec) sec.style.display = (t === tabName) ? 'block' : 'none';
    });
    if (tabName === 'heatmap') window.updateActiveRecallUI();
    if (tabName === 'mistakes') window.renderMistakeVaultPage();
    if (tabName === 'trajectory') window.syncTrajectoryDropdown();
};

// ================= LAZY-LOAD VS CODE FOLDER (`data/quizzes/index.json`) =================
window.syncVSCodeQuizzes = async function() {
    vsCodeQuizzesCatalog = [];

    try {
        const res = await fetch('data/quizzes/index.json', { cache: 'no-store' });
        if (res.ok) {
            const manifest = await res.json();
            if (Array.isArray(manifest)) {
                vsCodeQuizzesCatalog = manifest.map(entry => ({
                    id: String(entry.id || ('vscode_' + (entry.name || entry.file).replace(/\W+/g, '_'))).trim(),
                    name: (entry.name || entry.file).trim(),
                    category: entry.category || 'Prelims',
                    source: entry.source || '',
                    subject: entry.subject || '',
                    file: entry.file,
                    count: entry.count || null,
                    isLazy: true
                }));
            }
        }
    } catch (e) {
        console.warn("data/quizzes/index.json not found or invalid:", e);
    }

    const catalogIds = new Set(vsCodeQuizzesCatalog.map(q => q.id));
    const localOnly = safeJSONParse('upsc_cb_saved_quizzes', [])
        .filter(q => q.id !== 100001 && q.id !== 'vs_starter_1' && q.date !== 'VS Code Folder' && !catalogIds.has(String(q.id).trim()));
    localStorage.setItem('upsc_cb_saved_quizzes', JSON.stringify(localOnly));

    window.updateQuizLibraryUI();
};

function getAllLibraryQuizzes() {
    const localOnly = safeJSONParse('upsc_cb_saved_quizzes', []);
    return [...localOnly, ...vsCodeQuizzesCatalog];
}

window.initQuizPage = async function() {
    registerPageCleanup(() => {
        if (quizTimerInterval) {
            clearInterval(quizTimerInterval);
            quizTimerInterval = null;
        }
    });

    await window.loadSyllabusData?.();

    const paperSel = document.getElementById('q-paper-select');
    if (paperSel && State.syllabusTree) {
        paperSel.innerHTML = Object.keys(State.syllabusTree).map(p => `<option value="${escapeHTML(p)}">${escapeHTML(p)}</option>`).join('');
        window.populateQuizSubjects();
    }

    const fcCatSel = document.getElementById('q-fc-category');
    if (fcCatSel) {
        const categories = [...new Set((State.flashcardData || []).map(fc => fc.category))];
        fcCatSel.innerHTML = `<option value="all">All Categories (${(State.flashcardData || []).length} cards)</option>` +
            categories.map(c => `<option value="${escapeHTML(c)}">${escapeHTML(c)}</option>`).join('');
    }

    await window.syncVSCodeQuizzes();
    window.updateActiveRecallUI();
    window.renderMistakeVaultPage();
    window.syncTrajectoryDropdown();
};

window.switchQuizGenMode = function(mode, btnEl) {
    if (btnEl) {
        btnEl.parentElement.querySelectorAll('.quiz-mode-tab').forEach(b => b.classList.remove('active'));
        btnEl.classList.add('active');
    }
    ['syllabus', 'flashcards', 'json'].forEach(m => {
        const panel = document.getElementById(`qmode-${m}`);
        if (panel) panel.style.display = (m === mode) ? 'block' : 'none';
    });
};

window.switchLibraryCategory = function(category, btnEl) {
    activeLibraryCategory = category;
    if (btnEl) {
        btnEl.parentElement.querySelectorAll('.quiz-mode-tab').forEach(b => b.classList.remove('active'));
        btnEl.classList.add('active');
    }
    const sourceBar = document.getElementById('prelims-source-bar');
    const sarrthiBar = document.getElementById('sarrthi-subject-bar');
    if (sourceBar) sourceBar.style.display = category === 'Prelims' ? 'flex' : 'none';
    if (sarrthiBar) sarrthiBar.style.display = (category === 'Prelims' && activePrelimsSource === 'Sarrthi IAS') ? 'flex' : 'none';
    window.updateQuizLibraryUI();
};

window.switchPrelimsSource = function(sourceName, btnEl) {
    activePrelimsSource = sourceName;
    activeSarrthiSubject = 'all';
    if (btnEl) {
        btnEl.parentElement.querySelectorAll('.cal-tab-btn').forEach(b => b.classList.remove('active'));
        btnEl.classList.add('active');
    }
    const sarrthiBar = document.getElementById('sarrthi-subject-bar');
    if (sarrthiBar) {
        sarrthiBar.style.display = sourceName === 'Sarrthi IAS' ? 'flex' : 'none';
        sarrthiBar.querySelectorAll('.task-filter-btn').forEach((b, idx) => b.classList.toggle('active', idx === 0));
    }
    window.updateQuizLibraryUI();
};

window.switchSarrthiSubject = function(subName, btnEl) {
    activeSarrthiSubject = subName;
    if (btnEl) {
        btnEl.parentElement.querySelectorAll('.task-filter-btn').forEach(b => b.classList.remove('active'));
        btnEl.classList.add('active');
    }
    window.updateQuizLibraryUI();
};

window.toggleSyllabusQuizDropdowns = function() {
    const src = document.getElementById('q-gen-source')?.value;
    const pickers = document.getElementById('q-syllabus-pickers');
    if (pickers) pickers.style.display = src === 'custom_topic' ? 'grid' : 'none';
};

window.populateQuizSubjects = function() {
    const paper = document.getElementById('q-paper-select')?.value;
    const subSel = document.getElementById('q-subject-select');
    if (!paper || !subSel || !State.syllabusTree[paper]) return;
    subSel.innerHTML = Object.keys(State.syllabusTree[paper]).map(s => `<option value="${escapeHTML(s)}">${escapeHTML(s)}</option>`).join('');
    window.populateQuizTopics();
};

window.populateQuizTopics = function() {
    const paper = document.getElementById('q-paper-select')?.value;
    const sub = document.getElementById('q-subject-select')?.value;
    const topSel = document.getElementById('q-topic-select');
    if (!paper || !sub || !topSel || !State.syllabusTree[paper]?.[sub]) return;
    const topics = State.syllabusTree[paper][sub].topics || [];
    topSel.innerHTML = `<option value="ALL">All Topics in ${escapeHTML(sub)}</option>` +
        topics.map(t => `<option value="${escapeHTML(t.text)}">${escapeHTML(t.text)}</option>`).join('');
};

function saveLocalQuizAndLaunch(quizData, defaultTitle, categoryHeading = 'Prelims', launchImmediately = true) {
    const normalized = normalizeQuestionList(quizData, categoryHeading);
    const quizObj = {
        id: 'local_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
        name: defaultTitle,
        category: categoryHeading,
        source: '',
        subject: '',
        date: new Date().toLocaleDateString(),
        questions: normalized
    };

    const savedQuizzes = safeJSONParse('upsc_cb_saved_quizzes', []);
    savedQuizzes.push(quizObj);
    localStorage.setItem('upsc_cb_saved_quizzes', JSON.stringify(savedQuizzes));

    activeLibraryCategory = categoryHeading;
    window.updateQuizLibraryUI();

    if (launchImmediately) {
        activeQuizId = String(quizObj.id);
        activeQuizData = normalized;
        activeQuizTitle = defaultTitle;
        activeQuizCategory = categoryHeading;
        startQuizEngine();
    }
}

window.uploadJSONQuizFiles = async function(event) {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;
    const categoryHeading = document.getElementById('json-quiz-category')?.value || 'Prelims';
    const limitVal = document.getElementById('json-quiz-limit')?.value || 'ALL';

    for (const file of files) {
        try {
            const text = await file.text();
            const parsed = JSON.parse(text);
            const rawQuestions = Array.isArray(parsed) ? parsed : (parsed.questions || []);
            if (!Array.isArray(rawQuestions) || rawQuestions.length === 0) continue;
            const sliced = limitVal === 'ALL' ? rawQuestions : rawQuestions.slice(0, parseInt(limitVal, 10));
            const cleanName = file.name.replace(/\.json$/i, '') + ` (${sliced.length} Qs)`;
            saveLocalQuizAndLaunch(sliced, cleanName, categoryHeading, files.length === 1);
        } catch (err) {
            alert(`Error in file ${file.name}: ${err.message}`);
        }
    }
    event.target.value = '';
};

window.generateSyllabusAIQuiz = function() {
    const source = document.getElementById('q-gen-source')?.value || 'custom_topic';
    const count = parseInt(document.getElementById('q-count-select')?.value, 10) || 10;
    const paper = document.getElementById('q-paper-select')?.value || 'Prelims GS1';
    const subject = document.getElementById('q-subject-select')?.value || 'Polity';

    const pool = [];

    (State.flashcardData || []).forEach(fc => {
        if (source === 'today_tasks' || fc.category === subject || fc.category === 'General') {
            pool.push({ topic: fc.category || subject, prompt: fc.front, answerText: fc.back, exp: `Flashcard: ${fc.back}` });
        }
    });

    (State.quoteBank || []).forEach(q => {
        pool.push({
            topic: subject,
            prompt: `Which source, thinker, judgment, or concept is associated with:\n"${q.text}"?`,
            answerText: q.author || q.linkedTopicLabel || q.type,
            exp: `${q.type}: ${q.text} (${q.author || ''})`
        });
    });

    for (const p in State.syllabusTree) {
        for (const s in State.syllabusTree[p]) {
            State.syllabusTree[p][s].topics.forEach(t => {
                const savedNote = localStorage.getItem(`upsc_cb_note_${t.id}`);
                if (savedNote && savedNote.trim()) {
                    pool.push({
                        topic: s,
                        prompt: `Identify the correct revision note / key fact associated with "${t.text}" (${s}):`,
                        answerText: savedNote.trim().substring(0, 140),
                        exp: `Micro-Note (${t.text}): ${savedNote.trim()}`
                    });
                }
            });
        }
    }

    if (pool.length < 4) {
        return alert("Add at least 4 Flashcards, Quotes/CA entries, or Syllabus Micro-Notes (📝), or add a .json file inside data/quizzes/!");
    }

    const selected = [...pool].sort(() => 0.5 - Math.random()).slice(0, count);
    const allAnswers = pool.map(item => item.answerText);

    const generatedQuestions = selected.map((item, idx) => {
        const distractors = allAnswers.filter(a => a !== item.answerText).sort(() => 0.5 - Math.random()).slice(0, 3);
        while (distractors.length < 3) {
            distractors.push(`None of the above statements (${distractors.length + 1})`);
        }
        const rawOpts = [item.answerText, ...distractors].sort(() => 0.5 - Math.random());
        const ansLetter = String.fromCharCode(65 + rawOpts.indexOf(item.answerText));

        return {
            id: idx + 1,
            topic: item.topic || subject,
            question: item.prompt,
            options: rawOpts.map((o, i) => `${String.fromCharCode(65 + i)}) ${o}`),
            answer: ansLetter,
            explanation: item.exp
        };
    });

    saveLocalQuizAndLaunch(generatedQuestions, `${subject} Offline Drill (${generatedQuestions.length} Qs)`, paper.includes('CSAT') ? 'CSAT' : 'Prelims', true);
};

window.generateQuizFromFlashcards = function() {
    const cat = document.getElementById('q-fc-category')?.value || 'all';
    const pool = (State.flashcardData || []).filter(fc => cat === 'all' || fc.category === cat);
    if (pool.length < 4) return alert("You need at least 4 flashcards in this category!");

    const shuffled = [...pool].sort(() => 0.5 - Math.random()).slice(0, 25);
    const questions = shuffled.map((card, idx) => {
        const distractors = pool.filter(c => c.id !== card.id).sort(() => 0.5 - Math.random()).slice(0, 3).map(c => c.back);
        const rawOpts = [card.back, ...distractors].sort(() => 0.5 - Math.random());
        const ansLetter = String.fromCharCode(65 + rawOpts.indexOf(card.back));
        return {
            id: idx + 1,
            topic: card.category || autoDetectQuestionSubject({ question: card.front, options: rawOpts }),
            level: null,
            prelims_bytes: null,
            question: card.front,
            options: rawOpts.map((opt, i) => `${String.fromCharCode(65 + i)}) ${opt}`),
            answer: ansLetter,
            explanation: `Flashcard Back: ${card.back}`
        };
    });

    activeQuizId = `fc_${cat}`;
    activeQuizData = questions;
    activeQuizTitle = `Flashcard Drill (${cat})`;
    activeQuizCategory = 'Prelims';
    startQuizEngine();
};

// ================= D-DAY 4-ROUND EXAM ENGINE & OPTION STRIKE-OUT =================
function startQuizEngine() {
    document.getElementById('quiz-dashboard-view').style.display = 'none';
    document.getElementById('quiz-results-ui').style.display = 'none';
    document.getElementById('active-quiz-ui').style.display = 'block';

    currentQuestionIndex = 0;
    currentExamRound = 1;
    userAnswers = {};
    userAnswerRound = {};
    questionTagRound = {};
    struckOptions = {};
    visitedQuestions = new Set([0]);
    quizSecondsLeft = activeQuizData.length * 72;

    clearInterval(quizTimerInterval);
    quizTimerInterval = setInterval(() => {
        quizSecondsLeft--;
        const mins = Math.floor(Math.max(0, quizSecondsLeft) / 60).toString().padStart(2, '0');
        const secs = (Math.max(0, quizSecondsLeft) % 60).toString().padStart(2, '0');
        const timerEl = document.getElementById('quiz-timer');
        if (timerEl) timerEl.textContent = `${mins}:${secs}`;
        if (quizSecondsLeft <= 0) window.submitQuiz();
    }, 1000);

    updateRoundButtonsUI();
    renderCurrentQuestion();
}

function getEligibleIndicesForRound(roundNum) {
    const allIndices = activeQuizData.map((_, i) => i);
    if (roundNum === 1 || roundNum === 4) return allIndices;
    if (roundNum === 2) {
        return allIndices.filter(i => questionTagRound[i] === '50-50' || (struckOptions[i] && struckOptions[i].size > 0 && !userAnswers[i]));
    }
    if (roundNum === 3) {
        return allIndices.filter(i => questionTagRound[i] === 'blind' || !userAnswers[i]);
    }
    return allIndices;
}

window.switchExamRound = function(roundNum) {
    const eligible = getEligibleIndicesForRound(roundNum);
    if (eligible.length === 0) {
        window.showToast?.(`🎉 No questions queued for Round ${roundNum}!`, "info");
        return;
    }
    currentExamRound = roundNum;
    if (!eligible.includes(currentQuestionIndex)) currentQuestionIndex = eligible[0];
    updateRoundButtonsUI();
    renderCurrentQuestion();
};

function updateRoundButtonsUI() {
    [1, 2, 3, 4].forEach(r => {
        const btn = document.getElementById(`rbtn-${r}`);
        if (btn) btn.classList.toggle('active', r === currentExamRound);
    });
    const badge = document.getElementById('quiz-round-badge');
    if (badge) {
        const labels = {
            1: { text: "Round 1: 100% Sure Shot", bg: "var(--color-green)" },
            2: { text: "Round 2: 50-50 Elimination", bg: "var(--color-amber)" },
            3: { text: "Round 3: Blind / Smart Guess", bg: "var(--color-purple)" },
            4: { text: "Round 4: Full Paper Review", bg: "var(--color-blue)" }
        };
        badge.textContent = labels[currentExamRound].text;
        badge.style.background = labels[currentExamRound].bg;
    }
}

window.toggleStrikeOption = function(optLetter, event) {
    if (event) event.stopPropagation();
    if (!struckOptions[currentQuestionIndex]) struckOptions[currentQuestionIndex] = new Set();
    const set = struckOptions[currentQuestionIndex];

    if (set.has(optLetter)) {
        set.delete(optLetter);
    } else {
        set.add(optLetter);
        if (userAnswers[currentQuestionIndex] === optLetter) {
            delete userAnswers[currentQuestionIndex];
            delete userAnswerRound[currentQuestionIndex];
        }
        if (set.size === 2 && !userAnswers[currentQuestionIndex] && !questionTagRound[currentQuestionIndex]) {
            questionTagRound[currentQuestionIndex] = '50-50';
            window.showToast?.("✂️ 2 options eliminated! Auto-queued for Round 2 (50-50).", "info");
        }
    }
    renderCurrentQuestion();
};

window.tagQuestionForRound = function(tagType) {
    if (questionTagRound[currentQuestionIndex] === tagType) delete questionTagRound[currentQuestionIndex];
    else questionTagRound[currentQuestionIndex] = tagType;
    renderCurrentQuestion();
};

function renderCurrentQuestion() {
    if (!activeQuizData || activeQuizData.length === 0) return;
    visitedQuestions.add(currentQuestionIndex);

    const q = activeQuizData[currentQuestionIndex];
    if (!q) return;

    const detectedTopic = autoDetectQuestionSubject(q, q.categoryHeading || activeQuizCategory);
    q.topic = detectedTopic;

    const progressLabel = document.getElementById('quiz-progress-label');
    const topicBadge = document.getElementById('quiz-topic-badge');
    const questionText = document.getElementById('quiz-question-text');
    const optionsContainer = document.getElementById('quiz-options-container');

    if (progressLabel) progressLabel.textContent = `Question ${currentQuestionIndex + 1} of ${activeQuizData.length}`;
    if (topicBadge) {
        topicBadge.textContent = `Subject: ${detectedTopic}`;
        let levelWrap = document.getElementById('quiz-level-slot');
        if (!levelWrap) {
            levelWrap = document.createElement('span');
            levelWrap.id = 'quiz-level-slot';
            topicBadge.insertAdjacentElement('afterend', levelWrap);
        }
        levelWrap.innerHTML = renderLevelBadgeHTML(q.level);
    }
    if (questionText) questionText.textContent = q.question;

    const curTag = questionTagRound[currentQuestionIndex];
    const btn5050 = document.getElementById('btn-tag-5050');
    const btnBlind = document.getElementById('btn-tag-blind');
    if (btn5050) {
        btn5050.style.background = curTag === '50-50' ? 'var(--color-amber)' : 'var(--bg-card)';
        btn5050.style.color = curTag === '50-50' ? '#fff' : 'var(--color-amber)';
    }
    if (btnBlind) {
        btnBlind.style.background = curTag === 'blind' ? 'var(--color-purple)' : 'var(--bg-card)';
        btnBlind.style.color = curTag === 'blind' ? '#fff' : 'var(--color-purple)';
    }

    const struckSet = struckOptions[currentQuestionIndex] || new Set();

    if (optionsContainer) {
        optionsContainer.innerHTML = (q.options || []).map((opt, i) => {
            const optLetter = String.fromCharCode(65 + i);
            const isSelected = userAnswers[currentQuestionIndex] === optLetter;
            const isStruck = struckSet.has(optLetter);
            const cleanOpt = String(opt).replace(/^[A-Da-d][\)\.]\s*/, '');
            return `
                <div class="quiz-opt-row">
                    <div class="quiz-opt-box ${isSelected ? 'selected' : ''} ${isStruck ? 'struck-out' : ''}" onclick="window.selectQuizOption('${optLetter}')">
                        <span><strong>${optLetter})</strong> ${escapeHTML(cleanOpt)}</span>
                        ${isSelected ? `<span style="font-size:0.72rem; font-weight:800; color:var(--color-blue);">✓ R${userAnswerRound[currentQuestionIndex] || 1}</span>` : ''}
                    </div>
                    <button type="button" class="btn-strike-opt ${isStruck ? 'active' : ''}" onclick="window.toggleStrikeOption('${optLetter}', event)">
                        ✂️ ${isStruck ? 'Struck' : 'Strike'}
                    </button>
                </div>
            `;
        }).join('');
    }

    renderQuestionPalette();
}

function renderQuestionPalette() {
    const gridEl = document.getElementById('quiz-palette-grid');
    if (!gridEl) return;

    let ansCount = 0, skipCount = 0, r5050Count = 0, blindCount = 0;

    gridEl.innerHTML = activeQuizData.map((_, idx) => {
        const isCurrent = idx === currentQuestionIndex;
        const isAnswered = Boolean(userAnswers[idx]);
        const tag = questionTagRound[idx];
        const isVisited = visitedQuestions.has(idx);

        let bg = 'var(--bg-card)', color = 'var(--text-main)', border = '1px solid var(--border-main)';

        if (isAnswered) {
            ansCount++; bg = '#10b981'; color = '#ffffff'; border = '1px solid #10b981';
        } else if (tag === '50-50') {
            r5050Count++; bg = '#f59e0b'; color = '#ffffff'; border = '1px solid #f59e0b';
        } else if (tag === 'blind') {
            blindCount++; bg = '#8b5cf6'; color = '#ffffff'; border = '1px solid #8b5cf6';
        } else if (isVisited) {
            skipCount++; bg = '#ef4444'; color = '#ffffff'; border = '1px solid #ef4444';
        }

        const activeOutline = isCurrent ? 'box-shadow: 0 0 0 3px var(--color-blue); transform: scale(1.07);' : '';
        return `
            <button type="button" onclick="window.jumpToQuizQuestion(${idx})"
                style="height:36px; border-radius:7px; font-weight:800; font-size:0.82rem; cursor:pointer; background:${bg}; color:${color}; border:${border}; ${activeOutline} transition:0.15s;">
                ${idx + 1}
            </button>
        `;
    }).join('');

    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setTxt('pal-cnt-ans', ansCount);
    setTxt('pal-cnt-5050', r5050Count);
    setTxt('pal-cnt-rev', blindCount);
    setTxt('pal-cnt-skip', skipCount);
    setTxt('rcnt-1', Object.values(userAnswerRound).filter(r => r === 1).length);
    setTxt('rcnt-2', getEligibleIndicesForRound(2).length);
    setTxt('rcnt-3', getEligibleIndicesForRound(3).length);
}

window.jumpToQuizQuestion = function(idx) {
    if (idx >= 0 && idx < activeQuizData.length) {
        currentQuestionIndex = idx;
        renderCurrentQuestion();
        const modal = document.getElementById('full-paper-modal');
        if (modal) modal.style.display = 'none';
    }
};

window.selectQuizOption = function(letter) {
    if (userAnswers[currentQuestionIndex] === letter) {
        delete userAnswers[currentQuestionIndex];
        delete userAnswerRound[currentQuestionIndex];
    } else {
        userAnswers[currentQuestionIndex] = letter;
        if (currentExamRound === 2 || questionTagRound[currentQuestionIndex] === '50-50') {
            userAnswerRound[currentQuestionIndex] = 2;
        } else if (currentExamRound === 3 || questionTagRound[currentQuestionIndex] === 'blind') {
            userAnswerRound[currentQuestionIndex] = 3;
        } else {
            userAnswerRound[currentQuestionIndex] = 1;
        }
        struckOptions[currentQuestionIndex]?.delete(letter);
    }
    renderCurrentQuestion();
};

window.nextQuizQuestion = function() {
    const eligible = getEligibleIndicesForRound(currentExamRound);
    const pos = eligible.indexOf(currentQuestionIndex);
    if (pos !== -1 && pos < eligible.length - 1) {
        currentQuestionIndex = eligible[pos + 1];
        renderCurrentQuestion();
    } else if (currentQuestionIndex < activeQuizData.length - 1 && currentExamRound === 1) {
        currentQuestionIndex++;
        renderCurrentQuestion();
    } else {
        window.showToast?.(`End of Round ${currentExamRound}! Switch to Round ${Math.min(4, currentExamRound + 1)} above.`, "info");
    }
};

window.prevQuizQuestion = function() {
    const eligible = getEligibleIndicesForRound(currentExamRound);
    const pos = eligible.indexOf(currentQuestionIndex);
    if (pos > 0) {
        currentQuestionIndex = eligible[pos - 1];
        renderCurrentQuestion();
    } else if (currentQuestionIndex > 0 && currentExamRound === 1) {
        currentQuestionIndex--;
        renderCurrentQuestion();
    }
};

window.openFullQuestionPaperModal = function() {
    let modal = document.getElementById('full-paper-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'full-paper-modal';
        modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.75); z-index:9999; display:flex; align-items:center; justify-content:center; padding:20px; backdrop-filter:blur(4px);';
        document.body.appendChild(modal);
    }

    const paperHtml = activeQuizData.map((q, idx) => {
        const userAns = userAnswers[idx];
        const tag = questionTagRound[idx];
        let statusTag = `<span class="badge" style="background:var(--bg-hover); color:var(--text-light);">Unattempted</span>`;
        if (userAns) statusTag = `<span class="badge" style="background:#10b981; color:white;">Answered: ${userAns} (R${userAnswerRound[idx] || 1})</span>`;
        else if (tag === '50-50') statusTag = `<span class="badge" style="background:#f59e0b; color:white;">Round 2 (50-50)</span>`;
        else if (tag === 'blind') statusTag = `<span class="badge" style="background:#8b5cf6; color:white;">Round 3 (Blind)</span>`;

        const struckSet = struckOptions[idx] || new Set();
        const optsHtml = (q.options || []).map((opt, i) => {
            const letter = String.fromCharCode(65 + i);
            const cleanOpt = String(opt).replace(/^[A-Da-d][\)\.]\s*/, '');
            const isSel = userAns === letter;
            const isStruck = struckSet.has(letter);
            return `<div style="padding:6px 10px; border-radius:6px; text-decoration:${isStruck ? 'line-through' : 'none'}; opacity:${isStruck ? '0.45' : '1'}; background:${isSel ? 'rgba(59,130,246,0.15)' : 'var(--bg-card)'}; border:1px solid ${isSel ? 'var(--color-blue)' : 'var(--border-light)'}; font-size:0.85rem; color:var(--text-main);"><strong>${letter})</strong> ${escapeHTML(cleanOpt)}</div>`;
        }).join('');

        return `
            <div style="padding:16px; border-radius:10px; background:var(--bg-alt); border:1px solid var(--border-main); margin-bottom:14px;">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
                    <div>
                        <strong style="color:var(--color-blue); font-size:0.95rem;">Question ${idx + 1}</strong>
                        <span class="badge badge-cat" style="margin-left:8px;">${escapeHTML(q.topic || 'General')}</span>
                        ${renderLevelBadgeHTML(q.level)}
                    </div>
                    <div style="display:flex; align-items:center; gap:8px;">
                        ${statusTag}
                        <button onclick="window.jumpToQuizQuestion(${idx})" style="padding:4px 10px; border-radius:6px; border:1px solid var(--color-blue); background:var(--color-blue); color:white; font-size:0.78rem; font-weight:700; cursor:pointer;">Go to Q${idx + 1} →</button>
                    </div>
                </div>
                <div style="font-size:0.95rem; font-weight:600; color:var(--text-main); white-space:pre-line; margin-bottom:10px;">${escapeHTML(q.question)}</div>
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:8px;">${optsHtml}</div>
            </div>
        `;
    }).join('');

    modal.innerHTML = `
        <div style="background:var(--bg-card); border:1px solid var(--border-main); width:100%; max-width:860px; max-height:86vh; border-radius:16px; padding:24px; display:flex; flex-direction:column; box-shadow:0 20px 50px rgba(0,0,0,0.45);">
            <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid var(--border-light); padding-bottom:14px; margin-bottom:16px;">
                <h3 style="margin:0; color:var(--text-main);">📄 Complete Question Paper View (${activeQuizData.length} Questions)</h3>
                <button onclick="document.getElementById('full-paper-modal').style.display='none'" style="background:none; border:none; font-size:1.4rem; color:var(--text-light); cursor:pointer;">✕</button>
            </div>
            <div style="overflow-y:auto; flex:1; padding-right:6px;">${paperHtml}</div>
        </div>
    `;
    modal.style.display = 'flex';
};

// ================= SCORING, SUBCOLLECTION ATTEMPT STORAGE & SOLUTIONS VIEWER =================
window.submitQuiz = function() {
    clearInterval(quizTimerInterval);
    quizTimerInterval = null;

    let correct = 0, wrong = 0, skipped = 0;
    const roundStats = {
        1: { name: "Round 1 (100% Sure Shot)", c: 0, w: 0 },
        2: { name: "Round 2 (50-50 Elimination)", c: 0, w: 0 },
        3: { name: "Round 3 (Blind / Smart Guess)", c: 0, w: 0 }
    };

    let mistakeNotebook = safeJSONParse('upsc_mistake_notebook', []);
    const heatmapData = safeJSONParse('upsc_memory_heatmap', {});
    const detailedQuestions = [];

    activeQuizData.forEach((q, index) => {
        const userAns = userAnswers[index] || null;
        const rNum = userAnswerRound[index] || 1;
        const correctAns = (q.answer || 'A').trim().charAt(0).toUpperCase();
        const topic = autoDetectQuestionSubject(q, q.categoryHeading || activeQuizCategory);
        q.topic = topic;
        q.division = (activeQuizCategory === 'CSAT' || topic.startsWith('CSAT')) ? 'CSAT' : 'Prelims';

        if (!heatmapData[topic]) {
            heatmapData[topic] = {
                correct: 0, wrong: 0, skipped: 0, total: 0,
                r1c: 0, r1w: 0, r2c: 0, r2w: 0, r3c: 0, r3w: 0
            };
        }
        const hStat = heatmapData[topic];
        hStat.total = (hStat.total || 0) + 1;

        let status = 'skipped';
        if (!userAns) {
            skipped++;
            hStat.skipped = (hStat.skipped || 0) + 1;
        } else if (userAns === correctAns) {
            status = 'correct';
            correct++;
            roundStats[rNum].c++;
            hStat.correct = (hStat.correct || 0) + 1;
            hStat[`r${rNum}c`] = (hStat[`r${rNum}c`] || 0) + 1;
            mistakeNotebook = mistakeNotebook.filter(m => m.question !== q.question);
        } else {
            status = 'wrong';
            wrong++;
            roundStats[rNum].w++;
            hStat.wrong = (hStat.wrong || 0) + 1;
            hStat[`r${rNum}w`] = (hStat[`r${rNum}w`] || 0) + 1;
            const mistakeEntry = { ...q, userWrongAns: userAns, failedRound: rNum };
            const existingIdx = mistakeNotebook.findIndex(m => m.question === q.question);
            if (existingIdx >= 0) mistakeNotebook[existingIdx] = mistakeEntry;
            else mistakeNotebook.push(mistakeEntry);
        }

        detailedQuestions.push({
            topic,
            level: q.level || null,
            prelims_bytes: q.prelims_bytes || null,
            question: q.question,
            options: q.options || [],
            correctAns,
            userAns,
            rNum,
            status,
            explanation: q.explanation || 'No explanation provided.'
        });
    });

    localStorage.setItem('upsc_mistake_notebook', JSON.stringify(mistakeNotebook));
    localStorage.setItem('upsc_memory_heatmap', JSON.stringify(heatmapData));

    const totalQs = Math.max(1, activeQuizData.length);
    const maxMarks = totalQs * 2;
    const finalScore = +((correct * 2) - (wrong * 0.66)).toFixed(2);
    const scaled200Score = Math.max(0, Math.round((finalScore / maxMarks) * 200));
    const accuracy = (correct + wrong) > 0 ? Math.round((correct / (correct + wrong)) * 100) : 0;

    const attemptRecord = {
        id: 'att_' + Date.now(),
        quizId: activeQuizId || activeQuizTitle,
        title: activeQuizTitle,
        category: activeQuizCategory,
        date: getLocalISODate(new Date()),
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        totalQs,
        maxMarks,
        finalScore,
        scaled200Score,
        accuracy,
        correct,
        wrong,
        skipped,
        roundStats,
        questions: detailedQuestions
    };

    const attempts = safeJSONParse('upsc_attempted_tests', []);
    attempts.unshift(attemptRecord);
    localStorage.setItem('upsc_attempted_tests', JSON.stringify(attempts));
    window.syncAttemptToSubcollection?.(attemptRecord);

    const historyData = safeJSONParse('upsc_mock_history', {});
    let targetHistoryKey = 'pre_gs';
    if (activeQuizCategory === 'CSAT') targetHistoryKey = 'pre_csat';
    else if (activeQuizCategory === 'Current Affairs') targetHistoryKey = 'pre_ca';

    if (!historyData[targetHistoryKey]) historyData[targetHistoryKey] = [];
    historyData[targetHistoryKey].push({
        score: scaled200Score,
        rawScore: finalScore,
        maxMarks,
        title: activeQuizTitle,
        date: attemptRecord.date
    });
    localStorage.setItem('upsc_mock_history', JSON.stringify(historyData));
    window.pushToCloud?.(true);

    renderQuizResultsScreen(attemptRecord);
};

function renderQuizResultsScreen(att) {
    document.getElementById('quiz-dashboard-view').style.display = 'none';
    document.getElementById('active-quiz-ui').style.display = 'none';
    document.getElementById('quiz-results-ui').style.display = 'block';

    document.getElementById('result-score').textContent = `${att.finalScore.toFixed(2)} / ${att.maxMarks}`;
    const scaledEl = document.getElementById('result-scaled-score');
    if (scaledEl) scaledEl.textContent = `${att.scaled200Score} / 200`;
    document.getElementById('result-accuracy').textContent = `${att.accuracy}%`;
    document.getElementById('res-correct').textContent = att.correct;
    document.getElementById('res-wrong').textContent = att.wrong;
    document.getElementById('res-skipped').textContent = att.skipped;

    const auditBox = document.getElementById('dday-round-analytics-box');
    if (auditBox && att.roundStats) {
        const buildRow = (r) => {
            const st = att.roundStats[r] || { name: `Round ${r}`, c: 0, w: 0 };
            const attCount = st.c + st.w;
            const acc = attCount > 0 ? Math.round((st.c / attCount) * 100) : 0;
            const net = +((st.c * 2) - (st.w * 0.66)).toFixed(2);
            const netCol = net >= 0 ? 'var(--color-green)' : 'var(--color-red)';
            return `<tr>
                <td style="padding:8px; font-weight:700;">${escapeHTML(st.name)}</td>
                <td style="padding:8px; text-align:center;">${attCount}</td>
                <td style="padding:8px; text-align:center; color:var(--color-green); font-weight:700;">${st.c}</td>
                <td style="padding:8px; text-align:center; color:var(--color-red); font-weight:700;">${st.w}</td>
                <td style="padding:8px; text-align:center; font-weight:700;">${acc}%</td>
                <td style="padding:8px; text-align:right; font-weight:800; color:${netCol};">${net >= 0 ? '+' + net : net}</td>
            </tr>`;
        };

        auditBox.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; flex-wrap:wrap; gap:6px;">
                <h4 style="margin:0; color:var(--text-main);">🎯 ${escapeHTML(att.title)} — Round-by-Round Audit</h4>
                <span style="font-size:0.78rem; color:var(--text-light); font-weight:700;">${escapeHTML(att.date)} ${att.time ? '• ' + escapeHTML(att.time) : ''}</span>
            </div>
            <table style="width:100%; border-collapse:collapse; font-size:0.85rem;">
                <thead>
                    <tr style="border-bottom:2px solid var(--border-main); color:var(--text-light);">
                        <th style="text-align:left; padding:6px;">Round</th>
                        <th style="text-align:center; padding:6px;">Attempted</th>
                        <th style="text-align:center; padding:6px;">Correct</th>
                        <th style="text-align:center; padding:6px;">Wrong</th>
                        <th style="text-align:center; padding:6px;">Accuracy</th>
                        <th style="text-align:right; padding:6px;">Net Marks</th>
                    </tr>
                </thead>
                <tbody>${buildRow(1)}${buildRow(2)}${buildRow(3)}</tbody>
            </table>
        `;
    }

    const solListEl = document.getElementById('quiz-solutions-list');
    if (!solListEl) return;

    if (!att.questions || att.questions.length === 0) {
        solListEl.innerHTML = `<div class="empty-state">Question-by-question breakdown for this attempt is stored on the original device or subcollection.</div>`;
        return;
    }

    solListEl.innerHTML = att.questions.map((q, index) => {
        let statusBadge = `<span class="badge" style="background:var(--color-amber-light); color:var(--color-amber);">Skipped (Ans: ${escapeHTML(q.correctAns)})</span>`;
        if (q.status === 'correct') {
            statusBadge = `<span class="badge" style="background:#dcfce7; color:#166534;">✅ R${q.rNum} Correct (${escapeHTML(q.userAns)})</span>`;
        } else if (q.status === 'wrong') {
            statusBadge = `<span class="badge" style="background:var(--color-red-light); color:var(--color-red);">❌ R${q.rNum} Wrong (Your: ${escapeHTML(q.userAns)} | Ans: ${escapeHTML(q.correctAns)})</span>`;
        }

        const optsHtml = (q.options || []).map((opt, i) => {
            const letter = String.fromCharCode(65 + i);
            const isCorrect = letter === q.correctAns;
            const isUserWrong = letter === q.userAns && q.status === 'wrong';
            let style = 'background:var(--bg-card); border:1px solid var(--border-light);';
            if (isCorrect) style = 'background:rgba(16,185,129,0.14); border:1px solid #10b981; font-weight:700;';
            else if (isUserWrong) style = 'background:var(--color-red-light); border:1px solid var(--color-red); font-weight:700;';
            return `<div style="padding:6px 10px; border-radius:6px; font-size:0.84rem; ${style}">${escapeHTML(opt)}</div>`;
        }).join('');

        return `
            <div style="padding: 15px; border: 1px solid var(--border-light); border-radius: 10px; background: var(--bg-alt);">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:8px;">
                    <div>
                        <strong>Q${index + 1} [${escapeHTML(q.topic)}]</strong>
                        ${renderLevelBadgeHTML(q.level)}
                    </div>
                    ${statusBadge}
                </div>
                <div style="font-size:0.95rem; margin-bottom:10px; color:var(--text-main); white-space:pre-line;">${escapeHTML(q.question)}</div>
                ${optsHtml ? `<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(210px, 1fr)); gap:6px; margin-bottom:10px;">${optsHtml}</div>` : ''}
                <div style="font-size:0.85rem; color:var(--text-muted); border-top:1px dashed var(--border-main); padding-top:8px; white-space:pre-line;">
                    💡 <strong>Solution:</strong> ${escapeHTML(q.explanation)}
                </div>
                ${renderPrelimsBytesHTML(q.prelims_bytes)}
            </div>
        `;
    }).join('');
}

window.resetQuizUI = function() {
    clearInterval(quizTimerInterval);
    quizTimerInterval = null;
    document.getElementById('active-quiz-ui').style.display = 'none';
    document.getElementById('quiz-results-ui').style.display = 'none';
    document.getElementById('quiz-dashboard-view').style.display = 'block';
    const loadEl = document.getElementById('quiz-loading-state');
    if (loadEl) loadEl.style.display = 'none';

    window.updateActiveRecallUI();
    window.renderMistakeVaultPage();
    window.updateQuizLibraryUI();
    window.syncTrajectoryDropdown();
};

// ================= SUBJECT ACCURACY HEATMAP =================
window.updateActiveRecallUI = function() {
    const notebook = safeJSONParse('upsc_mistake_notebook', []);
    const countEl = document.getElementById('mistake-count');
    if (countEl) countEl.textContent = notebook.length;

    const heatmapData = safeJSONParse('upsc_memory_heatmap', {});
    const container = document.getElementById('heatmap-container');
    if (!container) return;

    const topics = Object.keys(heatmapData).sort();
    if (topics.length === 0) {
        container.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">Complete a test to populate your Accuracy Heatmap.</div>';
        return;
    }

    container.innerHTML = topics.map(topic => {
        const st = heatmapData[topic];
        const corr = st.correct || 0;
        const wrg = st.wrong !== undefined ? st.wrong : Math.max(0, (st.total || 0) - corr - (st.skipped || 0));
        const skp = st.skipped || 0;
        const attempted = corr + wrg;
        const accuracy = attempted > 0 ? Math.round((corr / attempted) * 100) : 0;

        let accentColor = '#ef4444';
        let badgeBg = 'var(--color-red-light)';
        if (accuracy >= 75) { accentColor = '#10b981'; badgeBg = 'rgba(16,185,129,0.15)'; }
        else if (accuracy >= 50) { accentColor = '#f59e0b'; badgeBg = 'rgba(245,158,11,0.15)'; }

        return `
            <div class="heatmap-block-card" style="border-top-color: ${accentColor};">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                    <strong style="font-size:1rem; color:var(--text-main);">${escapeHTML(topic)}</strong>
                    <span style="font-size:0.88rem; font-weight:900; padding:3px 10px; border-radius:12px; background:${badgeBg}; color:${accentColor};">${accuracy}%</span>
                </div>
                <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:6px; text-align:center; font-size:0.76rem; font-weight:700; background:var(--bg-card); padding:8px; border-radius:8px; border:1px solid var(--border-light);">
                    <div style="color:#10b981;">✅ Correct<br><span style="font-size:1.05rem; font-weight:900;">${corr}</span></div>
                    <div style="color:#ef4444;">❌ Wrong<br><span style="font-size:1.05rem; font-weight:900;">${wrg}</span></div>
                    <div style="color:var(--text-light);">⏭️ Skipped<br><span style="font-size:1.05rem; font-weight:900;">${skp}</span></div>
                </div>
                <div style="font-size:0.74rem; color:var(--text-muted); display:flex; flex-direction:column; gap:4px; padding-top:4px; border-top:1px dashed var(--border-main);">
                    <div style="display:flex; justify-content:space-between;"><span>🟢 <strong>Round 1:</strong></span><span><strong style="color:#10b981;">${st.r1c || 0} ✓</strong> &nbsp;|&nbsp; <strong style="color:#ef4444;">${st.r1w || 0} ✗</strong></span></div>
                    <div style="display:flex; justify-content:space-between;"><span>🟡 <strong>Round 2:</strong></span><span><strong style="color:#10b981;">${st.r2c || 0} ✓</strong> &nbsp;|&nbsp; <strong style="color:#ef4444;">${st.r2w || 0} ✗</strong></span></div>
                    <div style="display:flex; justify-content:space-between;"><span>🟣 <strong>Round 3:</strong></span><span><strong style="color:#10b981;">${st.r3c || 0} ✓</strong> &nbsp;|&nbsp; <strong style="color:#ef4444;">${st.r3w || 0} ✗</strong></span></div>
                </div>
            </div>
        `;
    }).join('');
};

// ================= SUBJECT-ORGANIZED MISTAKE VAULT =================
function isCSATMistake(q) {
    const topic = autoDetectQuestionSubject(q, q.categoryHeading || 'Prelims');
    return q.division === 'CSAT' || q.categoryHeading === 'CSAT' || topic.startsWith('CSAT');
}

window.switchMistakeDivision = function(div) {
    activeMistakeDivision = div;
    document.getElementById('mistake-tab-Prelims')?.classList.toggle('active', div === 'Prelims');
    document.getElementById('mistake-tab-CSAT')?.classList.toggle('active', div === 'CSAT');
    const subSel = document.getElementById('mistake-subject-filter');
    if (subSel) subSel.value = 'all';
    window.renderMistakeVaultPage();
};

window.renderMistakeVaultPage = function() {
    const notebook = safeJSONParse('upsc_mistake_notebook', []);
    const listEl = document.getElementById('mistake-vault-list');
    const subSel = document.getElementById('mistake-subject-filter');
    if (!listEl) return;

    const preList = notebook.filter(q => !isCSATMistake(q));
    const csatList = notebook.filter(q => isCSATMistake(q));

    const preCnt = document.getElementById('m-cnt-pre');
    const csatCnt = document.getElementById('m-cnt-csat');
    if (preCnt) preCnt.textContent = preList.length;
    if (csatCnt) csatCnt.textContent = csatList.length;

    const activePool = activeMistakeDivision === 'CSAT' ? csatList : preList;
    const subjects = [...new Set(activePool.map(q => autoDetectQuestionSubject(q, activeMistakeDivision)))].sort();

    if (subSel) {
        const currentVal = subSel.value || 'all';
        subSel.innerHTML = `<option value="all">All ${activeMistakeDivision} Subjects (${activePool.length})</option>` +
            subjects.map(s => `<option value="${escapeHTML(s)}" ${s === currentVal ? 'selected' : ''}>${escapeHTML(s)}</option>`).join('');
    }

    const selectedSub = subSel?.value || 'all';
    const filtered = activePool.filter(q => selectedSub === 'all' || autoDetectQuestionSubject(q, activeMistakeDivision) === selectedSub);

    if (filtered.length === 0) {
        listEl.innerHTML = `<div class="empty-state">🎉 Zero mistakes in ${activeMistakeDivision} (${escapeHTML(selectedSub)}).</div>`;
        return;
    }

    const grouped = {};
    filtered.forEach(q => {
        const sub = autoDetectQuestionSubject(q, activeMistakeDivision);
        if (!grouped[sub]) grouped[sub] = [];
        grouped[sub].push(q);
    });

    listEl.innerHTML = Object.entries(grouped).map(([subName, qArr]) => `
        <div style="background:var(--bg-alt); border:1px solid var(--border-main); border-radius:12px; padding:16px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; border-bottom:2px solid var(--border-light); padding-bottom:8px;">
                <h4 style="margin:0; color:var(--color-blue); font-size:1rem;">📂 ${escapeHTML(subName)} (${qArr.length})</h4>
                <button class="cal-nav-btn" style="padding:4px 12px; font-size:0.76rem;" onclick="window.retestSubjectMistakes('${escapeHTML(subName).replace(/'/g, "\\'")}')">🎯 Retest ${escapeHTML(subName)}</button>
            </div>
            <div style="display:flex; flex-direction:column; gap:10px;">
                ${qArr.map((q) => `
                    <div style="background:var(--bg-card); padding:12px 14px; border-radius:8px; border-left:4px solid var(--color-red);">
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; font-size:0.78rem; margin-bottom:6px;">
                            <div>
                                <span style="font-weight:700; color:var(--color-red);">Round ${q.failedRound || 1} ${q.userWrongAns ? `(Marked: ${escapeHTML(q.userWrongAns)})` : ''}</span>
                                ${renderLevelBadgeHTML(q.level)}
                            </div>
                            <span style="font-weight:800; color:var(--color-green);">Ans: ${escapeHTML(q.answer)}</span>
                        </div>
                        <div style="font-size:0.9rem; font-weight:600; color:var(--text-main); white-space:pre-line; margin-bottom:6px;">${escapeHTML(q.question)}</div>
                        <div style="font-size:0.8rem; color:var(--text-muted); white-space:pre-line;">💡 ${escapeHTML(q.explanation || '')}</div>
                        ${renderPrelimsBytesHTML(q.prelims_bytes)}
                    </div>
                `).join('')}
            </div>
        </div>
    `).join('');
};

window.retestSubjectMistakes = function(subjectName) {
    const notebook = safeJSONParse('upsc_mistake_notebook', []);
    const filtered = notebook.filter(q => autoDetectQuestionSubject(q) === subjectName);
    if (!filtered.length) return;
    activeQuizId = `mistake_${subjectName}`;
    activeQuizData = [...filtered];
    activeQuizTitle = `Mistake Retest: ${subjectName}`;
    activeQuizCategory = activeMistakeDivision;
    startQuizEngine();
};

window.startMistakeQuiz = function() {
    const notebook = safeJSONParse('upsc_mistake_notebook', []);
    const subSel = document.getElementById('mistake-subject-filter')?.value || 'all';
    const pool = notebook.filter(q => {
        const matchDiv = activeMistakeDivision === 'CSAT' ? isCSATMistake(q) : !isCSATMistake(q);
        const matchSub = subSel === 'all' || autoDetectQuestionSubject(q, activeMistakeDivision) === subSel;
        return matchDiv && matchSub;
    });
    if (pool.length === 0) return alert("No mistakes in this filter to retest!");
    activeQuizId = `mistake_${activeMistakeDivision}`;
    activeQuizData = [...pool];
    activeQuizTitle = `Mistake Retest (${activeMistakeDivision})`;
    activeQuizCategory = activeMistakeDivision;
    startQuizEngine();
};

// ================= TRAJECTORY & LAZY-LOADED LIBRARY LIST =================
window.syncTrajectoryDropdown = function() {
    const paper = document.getElementById('trend-paper-select')?.value || 'pre_gs';
    const savedTargets = safeJSONParse('upsc_trajectory_targets', {});
    const cutoffInp = document.getElementById('trend-target-cutoff');
    if (cutoffInp) cutoffInp.value = savedTargets[paper] || DEFAULT_TARGETS[paper] || 105;
    window.renderTrendGraph();
};

window.updateTrajectoryTarget = function() {
    const paper = document.getElementById('trend-paper-select')?.value || 'pre_gs';
    const val = parseInt(document.getElementById('trend-target-cutoff')?.value, 10) || 105;
    const savedTargets = safeJSONParse('upsc_trajectory_targets', {});
    savedTargets[paper] = val;
    localStorage.setItem('upsc_trajectory_targets', JSON.stringify(savedTargets));
    window.renderTrendGraph();
};

window.logMockScore = function() {
    const paper = document.getElementById('trend-paper-select')?.value;
    const scoreInput = document.getElementById('trend-score-input');
    const score = parseInt(scoreInput?.value, 10);
    if (!paper || isNaN(score)) return alert("Please enter a valid mock score.");

    const historyData = safeJSONParse('upsc_mock_history', {});
    if (!historyData[paper]) historyData[paper] = [];
    historyData[paper].push({
        score, rawScore: score, maxMarks: paper.startsWith('m_') ? 250 : 200,
        title: "Manual Mock Entry", date: getLocalISODate(new Date())
    });
    localStorage.setItem('upsc_mock_history', JSON.stringify(historyData));
    scoreInput.value = '';
    window.pushToCloud?.(true);
    window.renderTrendGraph();
};

window.clearTrendHistory = function() {
    const paper = document.getElementById('trend-paper-select')?.value;
    if (!paper || !confirm("Clear all historical mock scores for this paper?")) return;
    const historyData = safeJSONParse('upsc_mock_history', {});
    historyData[paper] = [];
    localStorage.setItem('upsc_mock_history', JSON.stringify(historyData));
    window.renderTrendGraph();
};

window.renderTrendGraph = function() {
    const container = document.getElementById('trend-graph-container');
    const paper = document.getElementById('trend-paper-select')?.value;
    if (!container || !paper) return;

    const historyData = safeJSONParse('upsc_mock_history', {});
    const entries = historyData[paper] || [];
    if (entries.length === 0) {
        container.innerHTML = '<div class="trend-empty">No mock tests logged yet.</div>';
        return;
    }

    const targetInput = document.getElementById('trend-target-cutoff');
    const targetScore = (targetInput && parseInt(targetInput.value, 10) > 0) ? parseInt(targetInput.value, 10) : (DEFAULT_TARGETS[paper] || 105);
    const numericScores = entries.map(e => typeof e === 'object' ? Number(e.score) : Number(e));
    const maxScore = Math.max(targetScore, ...numericScores, 200);

    container.innerHTML = entries.map((entry, index) => {
        const isObj = typeof entry === 'object' && entry !== null;
        const score = isObj ? Number(entry.score) : Number(entry);
        const tooltip = isObj
            ? `${entry.title || 'Mock'} (${entry.date || ''}) — Scaled: ${score}/200 (Raw: ${entry.rawScore}/${entry.maxMarks})`
            : `Test ${index + 1}: ${score}`;
        const heightPercent = Math.max((score / maxScore) * 100, 6);
        const targetHitClass = score >= targetScore ? 'target-hit' : '';

        return `
            <div class="trend-bar-container" title="${escapeHTML(tooltip)}">
                <div class="trend-bar ${targetHitClass}" style="height: ${heightPercent}%;">
                    <div class="trend-value">${score}</div>
                </div>
                <div class="trend-label">T${index + 1}</div>
            </div>
        `;
    }).join('');
};

window.updateQuizLibraryUI = function() {
    const allQuizzes = getAllLibraryQuizzes();
    const allAttempts = safeJSONParse('upsc_attempted_tests', []);
    const listEl = document.getElementById('saved-quizzes-list');
    if (!listEl) return;

    const getCat = (q) => q.category || 'Prelims';
    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setTxt('lib-count-Prelims', allQuizzes.filter(q => getCat(q) === 'Prelims').length);
    setTxt('lib-count-CSAT', allQuizzes.filter(q => getCat(q) === 'CSAT').length);
    setTxt('lib-count-CA', allQuizzes.filter(q => getCat(q) === 'Current Affairs').length);

    const filtered = allQuizzes.filter(q => {
        if (getCat(q) !== activeLibraryCategory) return false;
        if (activeLibraryCategory === 'Prelims') {
            if (activePrelimsSource !== 'all' && q.source !== activePrelimsSource) return false;
            if (activePrelimsSource === 'Sarrthi IAS' && activeSarrthiSubject !== 'all' && q.subject !== activeSarrthiSubject) return false;
        }
        return true;
    });

    if (filtered.length === 0) {
        listEl.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">No tests found in this folder.</div>`;
        return;
    }

    listEl.innerHTML = [...filtered].reverse().map(quiz => {
        const pathBadge = [quiz.source, quiz.subject].filter(Boolean).join(' • ');
        const qCountText = quiz.questions ? `${quiz.questions.length} Qs` : (quiz.count ? `${quiz.count} Qs` : 'On-Demand');
        const quizAttempts = allAttempts.filter(a => String(a.quizId).trim() === String(quiz.id).trim() || a.title === quiz.name);

        const attemptsHtml = quizAttempts.length > 0 ? `
            <details style="margin-top: 10px; padding-top: 8px; border-top: 1px dashed var(--border-main);">
                <summary style="cursor: pointer; font-size: 0.78rem; font-weight: 700; color: var(--color-purple); user-select: none;">
                    📜 ${quizAttempts.length} Attempt${quizAttempts.length > 1 ? 's' : ''} (Latest: ${quizAttempts[0].finalScore}/${quizAttempts[0].maxMarks} • ${quizAttempts[0].accuracy}%)
                </summary>
                <div style="display: flex; flex-direction: column; gap: 6px; margin-top: 8px; max-height: 150px; overflow-y: auto;">
                    ${quizAttempts.map((att, idx) => `
                        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; background: var(--bg-card); padding: 7px 10px; border-radius: 6px; border: 1px solid var(--border-light); font-size: 0.75rem;">
                            <div style="overflow: hidden;">
                                <strong style="color: var(--text-main);">#${quizAttempts.length - idx}</strong>
                                <span style="color: var(--text-light);"> • ${escapeHTML(att.date)}</span><br>
                                <span style="color: var(--color-blue); font-weight: 700;">${att.finalScore}/${att.maxMarks}</span>
                                <span style="color: var(--text-muted);"> (${att.accuracy}% | ✅${att.correct} ❌${att.wrong} ⏭️${att.skipped})</span>
                            </div>
                            <div style="display: flex; gap: 4px; flex-shrink: 0;">
                                <button onclick="window.viewPastAttempt('${escapeHTML(att.id)}')" style="background: var(--color-purple); color: #fff; border: none; padding: 4px 8px; border-radius: 5px; font-size: 0.72rem; font-weight: 700; cursor: pointer;">Solutions</button>
                                <button onclick="window.deletePastAttempt('${escapeHTML(att.id)}')" style="background: none; border: 1px solid var(--border-main); color: var(--color-red); padding: 3px 6px; border-radius: 5px; font-size: 0.72rem; cursor: pointer;" title="Delete Attempt">✕</button>
                            </div>
                        </div>
                    `).join('')}
                </div>
            </details>
        ` : '';

        return `
            <div style="display: flex; flex-direction: column; background: var(--bg-alt); padding: 14px 16px; border-radius: 10px; border: 1px solid var(--border-light);">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <div style="overflow: hidden; padding-right: 10px;">
                        <h4 style="margin: 0; color: var(--text-main); font-size: 0.95rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHTML(quiz.name)}</h4>
                        <span style="font-size: 0.76rem; color: var(--text-light);">${pathBadge ? `📁 ${escapeHTML(pathBadge)} • ` : ''}${qCountText}</span>
                    </div>
                    <div style="display: flex; gap: 6px; flex-shrink: 0;">
                        <button onclick="window.startSavedQuiz('${escapeHTML(String(quiz.id))}')" style="background: var(--color-blue); color: white; border: none; padding: 7px 14px; border-radius: 6px; font-weight: 700; cursor: pointer;">Start</button>
                        ${!quiz.isLazy ? `<button onclick="window.deleteSavedQuiz('${escapeHTML(String(quiz.id))}')" style="background: none; border: 1px solid var(--border-main); color: var(--color-red); padding: 6px 10px; border-radius: 6px; cursor: pointer;">✕</button>` : ''}
                    </div>
                </div>
                ${attemptsHtml}
            </div>
        `;
    }).join('');
};

window.viewPastAttempt = function(attemptId) {
    const attempts = safeJSONParse('upsc_attempted_tests', []);
    const found = attempts.find(a => a.id === attemptId);
    if (!found) return alert("Attempt details not found.");
    renderQuizResultsScreen(found);
};

window.deletePastAttempt = function(attemptId) {
    if (!confirm("Delete this attempt?")) return;
    let attempts = safeJSONParse('upsc_attempted_tests', []);
    attempts = attempts.filter(a => a.id !== attemptId);
    localStorage.setItem('upsc_attempted_tests', JSON.stringify(attempts));
    window.deleteAttemptFromSubcollection?.(attemptId);
    window.pushToCloud?.(true);
    window.updateQuizLibraryUI();
};

window.startSavedQuiz = async function(quizId) {
    const allQuizzes = getAllLibraryQuizzes();
    const found = allQuizzes.find(q => String(q.id).trim() === String(quizId).trim());
    if (!found) return alert("Quiz not found!");

    let pool = [];

    if (found.isLazy && found.file) {
        window.showToast?.(`⏳ Loading ${found.name}...`, "info");
        try {
            const res = await fetch(found.file, { cache: 'no-store' });
            if (!res.ok) throw new Error(`HTTP ${res.status} — Could not find ${found.file}`);
            const raw = await res.json();
            const qArray = Array.isArray(raw) ? raw : (raw.questions || []);
            if (!qArray.length) throw new Error("JSON file has no questions.");
            pool = normalizeQuestionList(qArray, found.category || 'Prelims');
        } catch (err) {
            return alert(`Failed to load quiz file:\n${err.message}`);
        }
    } else {
        pool = [...(found.questions || [])];
    }

    const limitVal = document.getElementById('launch-question-count')?.value || 'ALL';
    if (limitVal !== 'ALL') {
        pool = pool.sort(() => 0.5 - Math.random()).slice(0, parseInt(limitVal, 10));
    }

    activeQuizId = String(found.id).trim();
    activeQuizData = pool;
    activeQuizTitle = found.name;
    activeQuizCategory = found.category || 'Prelims';
    startQuizEngine();
};

window.startCombinedCategoryMock = async function() {
    const allQuizzes = getAllLibraryQuizzes();
    const catQuizzes = allQuizzes.filter(q => (q.category || 'Prelims') === activeLibraryCategory);
    if (!catQuizzes.length) return alert(`No tests under ${activeLibraryCategory}!`);

    window.showToast?.("⏳ Building Combined Test...", "info");
    const allQuestions = [];

    const sampledQuizzes = [...catQuizzes].sort(() => 0.5 - Math.random()).slice(0, 5);
    for (const qz of sampledQuizzes) {
        if (qz.isLazy && qz.file) {
            try {
                const res = await fetch(qz.file, { cache: 'no-store' });
                if (res.ok) {
                    const raw = await res.json();
                    const qArr = Array.isArray(raw) ? raw : (raw.questions || []);
                    allQuestions.push(...normalizeQuestionList(qArr, qz.category || activeLibraryCategory));
                }
            } catch (e) {
                console.warn("Skipped in combined test:", qz.file);
            }
        } else if (qz.questions) {
            allQuestions.push(...qz.questions);
        }
    }

    if (!allQuestions.length) return alert("Could not load questions for Combined Test.");

    const mistakes = safeJSONParse('upsc_mistake_notebook', []);
    const limitVal = document.getElementById('launch-question-count')?.value || '25';
    const limitNum = limitVal === 'ALL' ? Math.min(100, allQuestions.length) : parseInt(limitVal, 10);

    const mistakeQuota = Math.min(mistakes.length, Math.floor(limitNum * 0.2));
    const mainQuota = limitNum - mistakeQuota;

    const pickedMistakes = [...mistakes].sort(() => 0.5 - Math.random()).slice(0, mistakeQuota);
    const pickedMain = [...allQuestions].sort(() => 0.5 - Math.random()).slice(0, mainQuota);

    activeQuizId = `combined_${activeLibraryCategory}`;
    activeQuizData = [...pickedMain, ...pickedMistakes].sort(() => 0.5 - Math.random());
    activeQuizTitle = `Combined ${activeLibraryCategory} Mock (${activeQuizData.length} Qs)`;
    activeQuizCategory = activeLibraryCategory;
    startQuizEngine();
};

window.deleteSavedQuiz = function(quizId) {
    if (!confirm("Remove this local test?")) return;
    let savedQuizzes = safeJSONParse('upsc_cb_saved_quizzes', []);
    savedQuizzes = savedQuizzes.filter(q => String(q.id) !== String(quizId));
    localStorage.setItem('upsc_cb_saved_quizzes', JSON.stringify(savedQuizzes));
    window.updateQuizLibraryUI();
};
