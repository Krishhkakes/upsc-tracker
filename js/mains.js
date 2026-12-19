// js/mains.js — Strict PDF-Vault Mains Answer & All-Subject Inter-Linkage Engine
import { safeJSONParse } from './state.js';
import { getLocalISODate, escapeHTML } from './utils.js';
import { registerPageCleanup } from './router.js';

const PDF_DB_NAME = 'UPSC_Permanent_PDF_Vault';
const PDF_STORE_NAME = 'pdfs';

let parsedQuestionQueue = [];
let stopBatchGenerationFlag = false;
let activeGeneratedAnswer = { question: '', subject: 'Auto-Detect', rawText: '', sources: [] };

const STOP_WORDS = new Set([
    'discuss', 'examine', 'critically', 'analyze', 'analyse', 'evaluate', 'explain', 'comment',
    'statement', 'elaborate', 'elucidate', 'illustrate', 'justify', 'substantiate', 'highlight',
    'highlights', 'account', 'write', 'about', 'what', 'which', 'where', 'when', 'while', 'with',
    'from', 'that', 'this', 'these', 'those', 'their', 'there', 'have', 'been', 'into', 'upon',
    'over', 'under', 'between', 'among', 'through', 'during', 'before', 'after', 'should', 'would',
    'could', 'does', 'india', 'indian', 'context', 'reference', 'following', 'question', 'marks',
    'words', 'give', 'reasons', 'your', 'answer', 'light', 'recent', 'briefly', 'suitable', 'examples'
]);

window.initMainsPage = async function() {
    registerPageCleanup(() => {
        stopBatchGenerationFlag = true;
    });

    const keyInp = document.getElementById('mains-gemini-key');
    if (keyInp) keyInp.value = localStorage.getItem('upsc_user_gemini_key') || '';

    await window.renderPermanentPDFList();
    window.renderSavedMainsAnswers();
};

window.togglePDFVaultDrawer = function() {
    const drawer = document.getElementById('pdf-vault-drawer');
    if (!drawer) return;
    drawer.style.display = drawer.style.display === 'none' ? 'block' : 'none';
};

// ================= SAFE MARKDOWN FORMATTER =================
function renderFormattedAnswerHTML(rawText = '') {
    const escaped = escapeHTML(rawText);
    return escaped
        .replace(/^###\s+(.+)$/gm, '<h4 style="margin:15px 0 6px 0; color:var(--color-purple); font-size:0.98rem;">$1</h4>')
        .replace(/^##\s+(.+)$/gm, '<h3 style="margin:18px 0 8px 0; color:var(--color-blue); font-size:1.1rem; border-bottom:1px solid var(--border-main); padding-bottom:4px;">$1</h3>')
        .replace(/^#\s+(.+)$/gm, '<h3 style="margin:18px 0 8px 0; color:var(--color-blue); font-size:1.15rem;">$1</h3>')
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/^[\*\-]\s+(.+)$/gm, '<div style="padding-left:14px; margin:4px 0;">• $1</div>')
        .replace(/\n{2,}/g, '<div style="height:10px;"></div>')
        .replace(/\n/g, '<br>');
}

// ================= INDEXEDDB PERMANENT PDF VAULT (ALL PAGES INDEXED) =================
function openPDFVaultDB() {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(PDF_DB_NAME, 1);
        req.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains(PDF_STORE_NAME)) {
                db.createObjectStore(PDF_STORE_NAME, { keyPath: 'id' });
            }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function getAllSavedPDFs() {
    const db = await openPDFVaultDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(PDF_STORE_NAME, 'readonly');
        const req = tx.objectStore(PDF_STORE_NAME).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
    });
}

async function savePDFRecordToDB(record) {
    const db = await openPDFVaultDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(PDF_STORE_NAME, 'readwrite');
        tx.objectStore(PDF_STORE_NAME).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

async function extractAllPagesFromBuffer(arrayBuffer, onProgress) {
    const extractedPages = [];
    let totalPages = 0;
    if (!window.pdfjsLib) return { extractedPages, totalPages };

    const pdf = await window.pdfjsLib.getDocument({ data: arrayBuffer.slice(0) }).promise;
    totalPages = pdf.numPages;

    for (let i = 1; i <= totalPages; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        const pageStr = content.items.map(item => item.str).join(' ').replace(/\s+/g, ' ').trim();
        if (pageStr) extractedPages.push(`[Page ${i}] ${pageStr}`);

        // Yield to UI every 10 pages so large 400+ page PDFs never freeze the browser
        if (i % 10 === 0 || i === totalPages) {
            onProgress?.(i, totalPages);
            await new Promise(r => setTimeout(r, 0));
        }
    }
    return { extractedPages, totalPages };
}

window.uploadPermanentPDFs = async function() {
    const fileInput = document.getElementById('perm-pdf-upload');
    const category = document.getElementById('pdf-note-category')?.value || 'Polity & Constitution';
    const btn = document.getElementById('btn-save-perm-pdf');
    const statusEl = document.getElementById('vault-index-status');

    if (!fileInput || !fileInput.files.length) return alert("Please select at least one PDF file to upload.");

    btn.disabled = true;
    btn.textContent = "⏳ Indexing PDFs...";

    try {
        const files = Array.from(fileInput.files);
        for (let fIdx = 0; fIdx < files.length; fIdx++) {
            const file = files[fIdx];
            const arrayBuffer = await file.arrayBuffer();
            let extractedPages = [];
            let totalPages = 0;

            try {
                const res = await extractAllPagesFromBuffer(arrayBuffer, (done, total) => {
                    if (statusEl) statusEl.textContent = `⏳ Indexing ${file.name}: ${done}/${total} pages`;
                });
                extractedPages = res.extractedPages;
                totalPages = res.totalPages;
            } catch (err) {
                console.warn("Text extraction skipped for PDF:", err);
            }

            await savePDFRecordToDB({
                id: 'pdf_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
                name: file.name,
                category,
                sizeMB: (file.size / (1024 * 1024)).toFixed(2),
                date: new Date().toLocaleDateString('en-IN'),
                blob: new Blob([arrayBuffer], { type: 'application/pdf' }),
                totalPages,
                pagesText: extractedPages,
                activeForAI: true
            });
        }

        fileInput.value = '';
        if (statusEl) statusEl.textContent = "⚡ Ready";
        await window.renderPermanentPDFList();
        window.showToast?.(`📚 Indexed & Saved ${files.length} PDF(s) (All Pages)!`, "success");
    } catch (e) {
        alert("Failed to save PDF: " + e.message);
        if (statusEl) statusEl.textContent = "⚠️ Indexing Error";
    } finally {
        btn.disabled = false;
        btn.textContent = "📥 Upload & Index All Pages";
    }
};

// Upgrade any previously uploaded PDF that was capped at 60 or 125 pages to full-page indexing
window.reindexSavedPDF = async function(id) {
    const statusEl = document.getElementById('vault-index-status');
    const pdfs = await getAllSavedPDFs();
    const found = pdfs.find(p => p.id === id);
    if (!found || !found.blob) return alert("PDF binary not found in vault.");

    try {
        const buf = await found.blob.arrayBuffer();
        const { extractedPages, totalPages } = await extractAllPagesFromBuffer(buf, (done, total) => {
            if (statusEl) statusEl.textContent = `🔄 Re-indexing ${found.name}: ${done}/${total} pages`;
        });
        found.pagesText = extractedPages;
        found.totalPages = totalPages;
        await savePDFRecordToDB(found);
        if (statusEl) statusEl.textContent = "⚡ Ready";
        await window.renderPermanentPDFList();
        window.showToast?.(`✅ Indexed all ${extractedPages.length}/${totalPages} pages of ${found.name}!`, "success");
    } catch (e) {
        alert("Re-index failed: " + e.message);
    }
};

window.renderPermanentPDFList = async function() {
    const listEl = document.getElementById('perm-pdf-list');
    const countEl = document.getElementById('vault-pdf-count');
    const pdfs = await getAllSavedPDFs();

    if (countEl) countEl.textContent = pdfs.length;
    if (!listEl) return;

    if (pdfs.length === 0) {
        listEl.innerHTML = `<div class="empty-state" style="grid-column:1/-1; padding:18px;">Your PDF Vault is empty. Upload your subject PDFs above so answers & all-subject inter-linkages can be built strictly from them.</div>`;
        return;
    }

    listEl.innerHTML = pdfs.map(p => {
        const indexedCount = p.pagesText?.length || 0;
        const pageInfo = p.totalPages ? `${indexedCount}/${p.totalPages} pages` : `${indexedCount} pages indexed`;
        const needsReindex = !p.totalPages || (p.totalPages > indexedCount && indexedCount <= 125);
        const safeId = escapeHTML(p.id);

        return `
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; background:var(--bg-alt); padding:10px 12px; border-radius:8px; border:1px solid var(--border-main);">
                <div style="display:flex; align-items:center; gap:9px; overflow:hidden;">
                    <input type="checkbox" ${p.activeForAI !== false ? 'checked' : ''} onchange="window.togglePDFActiveForAI('${safeId}', this.checked)" style="width:17px; height:17px; cursor:pointer; flex-shrink:0;" title="Include in Answers & Inter-Linkages">
                    <div style="overflow:hidden;">
                        <div style="font-size:0.86rem; font-weight:700; color:var(--text-main); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${escapeHTML(p.name)}">📄 ${escapeHTML(p.name)}</div>
                        <div style="font-size:0.73rem; color:var(--text-light);">${escapeHTML(p.category)} • ${p.sizeMB} MB • ${pageInfo}</div>
                    </div>
                </div>
                <div style="display:flex; gap:5px; flex-shrink:0;">
                    ${needsReindex ? `<button onclick="window.reindexSavedPDF('${safeId}')" style="background:var(--bg-card); border:1px solid var(--color-amber); color:var(--color-amber); padding:4px 7px; border-radius:6px; font-size:0.72rem; font-weight:700; cursor:pointer;" title="Index all remaining pages">🔄</button>` : ''}
                    <button onclick="window.openSavedPDF('${safeId}')" style="background:var(--bg-card); border:1px solid var(--border-main); color:var(--color-blue); padding:4px 8px; border-radius:6px; font-size:0.74rem; font-weight:600; cursor:pointer;">View</button>
                    <button onclick="window.deleteSavedPDF('${safeId}')" style="background:none; border:1px solid var(--border-main); color:var(--color-red); padding:4px 7px; border-radius:6px; cursor:pointer; font-size:0.75rem;">🗑️</button>
                </div>
            </div>
        `;
    }).join('');
};

window.togglePDFActiveForAI = async function(id, isChecked) {
    const db = await openPDFVaultDB();
    const tx = db.transaction(PDF_STORE_NAME, 'readwrite');
    const store = tx.objectStore(PDF_STORE_NAME);
    const req = store.get(id);
    req.onsuccess = () => {
        if (req.result) {
            req.result.activeForAI = isChecked;
            store.put(req.result);
        }
    };
};

window.openSavedPDF = async function(id) {
    const pdfs = await getAllSavedPDFs();
    const found = pdfs.find(p => p.id === id);
    if (!found || !found.blob) return alert("PDF binary not found.");
    const url = URL.createObjectURL(found.blob);
    window.openInAppViewer(url, found.name || 'PDF Note', true);
};


window.deleteSavedPDF = async function(id) {
    if (!confirm("Remove this PDF from your permanent vault?")) return;
    const db = await openPDFVaultDB();
    await new Promise((res, rej) => {
        const tx = db.transaction(PDF_STORE_NAME, 'readwrite');
        tx.objectStore(PDF_STORE_NAME).delete(id);
        tx.oncomplete = () => res();
        tx.onerror = () => rej(tx.error);
    });
    await window.renderPermanentPDFList();
};

// ================= STRICT PDF-ONLY CROSS-SUBJECT SEARCH ENGINE =================
function extractQueryTerms(questionText) {
    const words = questionText
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, ' ')
        .split(/\s+/)
        .filter(w => w.length > 2 && !STOP_WORDS.has(w));

    const uniqueWords = [...new Set(words)];
    const bigrams = [];
    for (let i = 0; i < words.length - 1; i++) {
        bigrams.push(`${words[i]} ${words[i + 1]}`);
    }
    return { uniqueWords, bigrams: [...new Set(bigrams)] };
}

function extractRelevantSnippet(pageText, uniqueWords, bigrams, maxChars = 1500) {
    const cleanText = pageText.replace(/^\[Page\s*\d+\]\s*/i, '');
    if (cleanText.length <= maxChars) return cleanText;

    const sentences = cleanText.split(/(?<=[\.\?\!])\s+/);
    const scored = sentences.map((s, idx) => {
        const low = s.toLowerCase();
        let score = 0;
        bigrams.forEach(bg => { if (low.includes(bg)) score += 6; });
        uniqueWords.forEach(kw => { if (low.includes(kw)) score += 2; });
        return { idx, s, score };
    });

    const hitIndices = new Set();
    scored.filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 10).forEach(x => {
        hitIndices.add(x.idx);
        if (x.idx > 0) hitIndices.add(x.idx - 1);
        if (x.idx < sentences.length - 1) hitIndices.add(x.idx + 1);
    });

    const ordered = Array.from(hitIndices).sort((a, b) => a - b).map(i => sentences[i]).join(' ');
    return (ordered || cleanText).substring(0, maxChars).trim();
}

async function retrieveStrictPDFEvidence(questionText, preferredSubject = 'Auto-Detect') {
    const allPDFs = await getAllSavedPDFs();
    const activePDFs = allPDFs.filter(p => p.activeForAI !== false && Array.isArray(p.pagesText) && p.pagesText.length > 0);

    if (activePDFs.length === 0) {
        return { error: "No active indexed PDFs found in your PDF Vault. Upload and check at least one PDF first." };
    }

    const { uniqueWords, bigrams } = extractQueryTerms(questionText);
    if (uniqueWords.length === 0) {
        return { error: "Please enter a clearer question with specific subject keywords." };
    }

    // Score every page across every active PDF, grouped by subject category
    const bySubject = {};
    const allCategories = [...new Set(activePDFs.map(p => p.category || 'Uncategorized'))];

    activePDFs.forEach(pdf => {
        const subject = pdf.category || 'Uncategorized';
        if (!bySubject[subject]) bySubject[subject] = [];

        pdf.pagesText.forEach(pageStr => {
            const pageMatch = pageStr.match(/^\[Page\s*(\d+)\]/i);
            const pageNum = pageMatch ? pageMatch[1] : '?';
            const lower = pageStr.toLowerCase();

            let score = 0;
            let matchedTerms = 0;

            bigrams.forEach(bg => {
                if (lower.includes(bg)) score += 7;
            });
            uniqueWords.forEach(kw => {
                if (lower.includes(kw)) {
                    matchedTerms++;
                    score += kw.length >= 6 ? 3 : 2;
                }
            });

            // Bonus for hitting multiple distinct keywords from the question (ensures high relevance)
            if (matchedTerms >= 2) score += matchedTerms * 2;

            if (score >= 4) {
                bySubject[subject].push({
                    score,
                    matchedTerms,
                    pdfName: pdf.name,
                    subject,
                    pageNum,
                    snippet: extractRelevantSnippet(pageStr, uniqueWords, bigrams, 1600)
                });
            }
        });
    });

    // Sort matches inside each subject and filter empty subjects
    const subjectSummaries = [];
    for (const [subject, hits] of Object.entries(bySubject)) {
        hits.sort((a, b) => b.score - a.score);
        if (hits.length > 0) {
            subjectSummaries.push({
                subject,
                topScore: hits[0].score,
                hits
            });
        }
    }

    if (subjectSummaries.length === 0) {
        return {
            error: `No relevant content matched this question in your ${activePDFs.length} active PDF(s). Try uploading a PDF covering these keywords (${uniqueWords.slice(0, 6).join(', ')}).`
        };
    }

    // Determine primary subject (user override if matches exist, else highest scoring subject)
    subjectSummaries.sort((a, b) => b.topScore - a.topScore);
    let primarySubject = subjectSummaries[0].subject;
    if (preferredSubject !== 'Auto-Detect' && bySubject[preferredSubject]?.length > 0) {
        primarySubject = preferredSubject;
    }

    // Balanced selection: up to 6 top pages from primary subject + up to 3 top pages from EVERY other matching subject
    const primaryHits = bySubject[primarySubject].slice(0, 6);
    const interLinkageBySubject = {};

    subjectSummaries.forEach(entry => {
        if (entry.subject === primarySubject) return;
        interLinkageBySubject[entry.subject] = entry.hits.slice(0, 3);
    });

    const missingSubjects = allCategories.filter(cat => !bySubject[cat] || bySubject[cat].length === 0);

    return {
        primarySubject,
        primaryHits,
        interLinkageBySubject,
        missingSubjects,
        activePDFCount: activePDFs.length,
        totalSubjectsMatched: 1 + Object.keys(interLinkageBySubject).length
    };
}

// ================= STRICT PDF-ONLY PROMPT BUILDER =================
function buildStrictPDFOnlyPrompt(questionText, evidence) {
    const primaryBlock = evidence.primaryHits.map(h =>
        `\n${h.snippet}`
    ).join('\n\n');

    const linkageEntries = Object.entries(evidence.interLinkageBySubject);
    const interLinkageBlock = linkageEntries.length
        ? linkageEntries.map(([sub, hits]) =>
            `--- SUBJECT: ${sub} ---\n` + hits.map(h =>
                `[SOURCE: ${h.pdfName} | Subject: ${h.subject} | Page ${h.pageNum}]\n${h.snippet}`
            ).join('\n\n')
        ).join('\n\n')
        : 'No matching excerpts found in other uploaded subject PDFs.';

    return `You are a strict closed-book UPSC CSE Mains Synthesizer.

IRONCLAD RULES (DO NOT VIOLATE):
1. USE ONLY THE PDF EXCERPTS PROVIDED BELOW. Do NOT add outside facts, dates, articles, committees, thinkers, or examples that are not present in the excerpts below.
2. NO UPPER WORD LIMIT: Use every relevant detail from the provided PDF excerpts to construct a thorough, well-structured, comprehensive answer.
3. 100% RELEVANCE TO THE QUESTION: Ignore any stray/unrelated lines inside an excerpt. Include only what directly answers the question or genuinely links to it.
4. INLINE CITATIONS MANDATORY: Cite the exact source next to points using [PDF Name, p. X].
5. ALL-SUBJECT INTER-LINKAGES: Under the Inter-Linkages section, list linkages strictly from the other subject PDFs provided below. If a subject has no excerpts below, do NOT invent linkages for it.

UPSC MAINS QUESTION:
"${questionText}"

================ PRIMARY SUBJECT PDF EXCERPTS (${evidence.primarySubject}) ================
${primaryBlock}

================ OTHER SUBJECT PDF EXCERPTS (FOR ALL-SUBJECT INTER-LINKAGES) ================
${interLinkageBlock}

OUTPUT FORMAT:
## 1. Comprehensive Answer (Strictly from Your Uploaded PDFs — ${evidence.primarySubject})
(Introduction, structured analytical headings covering all relevant points from the PDF excerpts, counter-points/challenges if present in the PDFs, and conclusion — with inline [PDF Name, p. X] citations and NO word cap.)

## 2. All-Subject Inter-Linkages (Strictly from Your Other Uploaded PDFs)
(Create one clear subsection per matched subject showing how the exact facts/concepts/thinkers in those uploaded PDFs connect directly to this question, citing [PDF Name, p. X].)

## 3. Vault Coverage Check
(Briefly note any angle of the question that was NOT covered by the uploaded PDFs so the student knows what to add to their notes.)`;
}

// ================= 100% OFFLINE STRICT-PDF COMPILER (ZERO API, ZERO CRASH) =================
function buildOfflinePDFAnswer(questionText, evidence) {
    const lines = [];
    lines.push(`## 1. Core Answer Material — ${evidence.primarySubject} (Strictly from Your PDFs)`);
    evidence.primaryHits.forEach((h, i) => {
        lines.push(`### Point ${i + 1} — ${h.pdfName} (Page ${h.pageNum})`);
        lines.push(h.snippet);
        lines.push('');
    });

    lines.push(`## 2. All-Subject Inter-Linkages (Strictly from Your Other Uploaded PDFs)`);
    const linkageEntries = Object.entries(evidence.interLinkageBySubject);
    if (linkageEntries.length === 0) {
        lines.push(`* No cross-subject matches found in your other uploaded PDFs for this question.`);
    } else {
        linkageEntries.forEach(([sub, hits]) => {
            lines.push(`### 🔗 ${sub}`);
            hits.forEach(h => {
                lines.push(`* **[${h.pdfName}, p. ${h.pageNum}]** ${h.snippet}`);
            });
            lines.push('');
        });
    }

    if (evidence.missingSubjects.length > 0) {
        lines.push(`## 3. Uploaded Subject PDFs with No Direct Match`);
        lines.push(`* ${evidence.missingSubjects.join(', ')}`);
    }

    return lines.join('\n');
}

// ================= GEMINI API CALLER =================
window.saveMainsApiKey = function(val) {
    const clean = (val || '').trim();
    if (clean) {
        localStorage.setItem('upsc_user_gemini_key', clean);
        window.showToast?.("🔑 Gemini API Key Saved!", "success");
    }
};

function getValidMainsApiKey() {
    const inp = document.getElementById('mains-gemini-key');
    let key = (inp?.value || localStorage.getItem('upsc_user_gemini_key') || '').trim();
    if (!key) {
        key = (prompt("🔑 Paste your Gemini API Key (or Cancel and use '⚡ Offline PDF Extract' or '📋 Copy Strict-PDF Prompt'):") || '').trim();
        if (key) {
            localStorage.setItem('upsc_user_gemini_key', key);
            if (inp) inp.value = key;
        }
    }
    return key;
}

const GEMINI_FALLBACK_MODELS = [
    "gemini-2.5-flash",
    "gemini-2.5-flash-lite",
    "gemini-2.0-flash"
];

async function callGeminiStrictPDF(promptText) {
    const apiKey = getValidMainsApiKey();
    if (!apiKey) throw new Error("No API Key entered. Use '⚡ Offline PDF Extract' or '📋 Copy Strict-PDF Prompt' instead.");

    const payload = {
        contents: [{ parts: [{ text: promptText }] }],
        generationConfig: {
            maxOutputTokens: 8192,
            temperature: 0.2 // Low temperature for strict adherence to uploaded PDFs only
        }
    };

    let lastError = "Gemini API busy. Use '⚡ Offline PDF Extract' or '📋 Copy Strict-PDF Prompt'.";

    for (const modelName of GEMINI_FALLBACK_MODELS) {
        try {
            const res = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(apiKey)}`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                }
            );
            const data = await res.json();

            if (!res.ok || data?.error) {
                const msg = data?.error?.message || `HTTP ${res.status}`;
                lastError = msg;
                if (msg.toLowerCase().includes('api key not valid') || msg.toLowerCase().includes('invalid api key')) {
                    localStorage.removeItem('upsc_user_gemini_key');
                    const inp = document.getElementById('mains-gemini-key');
                    if (inp) inp.value = '';
                    throw new Error("Invalid Gemini API Key.");
                }
                await new Promise(r => setTimeout(r, 700));
                continue;
            }

            const parts = data?.candidates?.[0]?.content?.parts;
            const rawText = Array.isArray(parts) ? parts.map(p => p.text || '').join('\n').trim() : '';
            if (rawText) return rawText;
        } catch (err) {
            lastError = err.message;
            if (err.message.includes('Invalid Gemini API Key')) throw err;
        }
    }
    throw new Error(lastError);
}

// ================= CORE GENERATION CONTROLLER =================
function renderSourcePills(evidence) {
    const pillsEl = document.getElementById('mains-source-pills');
    if (!pillsEl || !evidence) return;

    const pills = [
        `<span class="badge" style="background:var(--color-blue); color:#fff; padding:4px 10px;">📘 Primary: ${escapeHTML(evidence.primarySubject)} (${evidence.primaryHits.length} pages)</span>`
    ];
    Object.entries(evidence.interLinkageBySubject).forEach(([sub, hits]) => {
        pills.push(`<span class="badge" style="background:var(--color-purple); color:#fff; padding:4px 10px;">🔗 ${escapeHTML(sub)} (${hits.length} pages)</span>`);
    });
    pillsEl.innerHTML = pills.join('');
}

async function runStrictPDFGeneration(questionText, preferredSubject, mode = 'ai', autoSave = false) {
    const wrap = document.getElementById('mains-answer-output-wrap');
    const outEl = document.getElementById('mains-answer-output');
    const titleEl = document.getElementById('mains-active-ans-title');
    const pillsEl = document.getElementById('mains-source-pills');

    if (wrap) wrap.style.display = 'block';
    if (titleEl) titleEl.textContent = `Q: ${questionText.substring(0, 95)}${questionText.length > 95 ? '...' : ''}`;
    if (pillsEl) pillsEl.innerHTML = '';
    if (outEl) outEl.innerHTML = `<div style="padding:16px; color:var(--color-blue); font-weight:700;">⏳ Scanning all pages across your uploaded PDFs for core content & cross-subject inter-linkages...</div>`;

    const evidence = await retrieveStrictPDFEvidence(questionText, preferredSubject);
    if (evidence.error) {
        if (outEl) outEl.innerHTML = `<div style="color:var(--color-red); font-weight:700; padding:10px;">⚠️ ${escapeHTML(evidence.error)}</div>`;
        throw new Error(evidence.error);
    }

    renderSourcePills(evidence);

    let finalAnswer = '';
    if (mode === 'offline') {
        finalAnswer = buildOfflinePDFAnswer(questionText, evidence);
    } else {
        if (outEl) outEl.innerHTML = `<div style="padding:16px; color:var(--color-purple); font-weight:700;">✨ Matched ${evidence.totalSubjectsMatched} subject(s) in your PDF Vault! Synthesizing unlimited PDF-only answer...</div>`;
        const strictPrompt = buildStrictPDFOnlyPrompt(questionText, evidence);
        finalAnswer = await callGeminiStrictPDF(strictPrompt);
    }

    const sourceList = [
        `${evidence.primarySubject} (${evidence.primaryHits.length}p)`,
        ...Object.entries(evidence.interLinkageBySubject).map(([s, h]) => `${s} (${h.length}p)`)
    ];

    activeGeneratedAnswer = {
        question: questionText,
        subject: evidence.primarySubject,
        rawText: finalAnswer,
        sources: sourceList
    };

    if (outEl) outEl.innerHTML = renderFormattedAnswerHTML(finalAnswer);
    if (autoSave) persistMainsAnswerRecord(questionText, evidence.primarySubject, finalAnswer, sourceList);
    return finalAnswer;
}

window.generateSingleMainsAnswer = async function(mode = 'ai') {
    const qText = document.getElementById('mains-q-input')?.value.trim() || '';
    if (!qText) return alert("Please enter a question first.");

    const subjectHint = document.getElementById('mains-q-subject')?.value || 'Auto-Detect';
    const btn = document.getElementById(mode === 'offline' ? 'btn-gen-offline' : 'btn-gen-ai');
    const origText = btn?.textContent || '';
    if (btn) { btn.disabled = true; btn.textContent = "⏳ Working..."; }

    try {
        await runStrictPDFGeneration(qText, subjectHint, mode, false);
        window.showToast?.(mode === 'offline' ? "⚡ Extracted Strict PDF Answer + Inter-Linkages!" : "✨ AI Answer Built Strictly from Your PDFs!", "success");
    } catch (e) {
        const outEl = document.getElementById('mains-answer-output');
        if (outEl) outEl.innerHTML = `<div style="color:var(--color-red); font-weight:700;">❌ ${escapeHTML(e.message)}</div>`;
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = origText; }
    }
};

// ================= QUESTION PAPER PARSER & BATCH ENGINE =================
function parseQuestionsFromRawText(rawText) {
    const cleaned = rawText.replace(/\r/g, '').trim();
    if (!cleaned) return [];

    const blocks = cleaned
        .split(/\n(?=(?:Q\.?\s*\d+[\.\)\:]|\d{1,2}[\.\)]\s+|\(\d{1,2}\)\s+))/i)
        .map(b => b.replace(/^(?:Q\.?\s*\d+[\.\)\:]|\d{1,2}[\.\)]|\(\d{1,2}\))\s*/i, '').trim())
        .filter(b => b.length > 15);

    if (blocks.length > 1) return blocks;

    const paraBlocks = cleaned.split(/\n\s*---+\s*\n|\n{2,}/).map(b => b.trim()).filter(b => b.length > 15);
    return paraBlocks.length > 1 ? paraBlocks : [cleaned];
}

window.extractQuestionPaperPDF = async function(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!window.pdfjsLib) {
        alert("PDF reader not loaded.");
        event.target.value = '';
        return;
    }

    window.showToast?.("⏳ Reading Question Paper PDF...", "info");
    try {
        const buf = await file.arrayBuffer();
        const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
        let fullText = '';
        const maxPages = Math.min(pdf.numPages, 30);

        for (let i = 1; i <= maxPages; i++) {
            const page = await pdf.getPage(i);
            const content = await page.getTextContent();
            let lastY = null;
            let pageLines = '';
            content.items.forEach(item => {
                const y = Math.round(item.transform[5]);
                if (lastY !== null && Math.abs(lastY - y) > 6) pageLines += '\n';
                pageLines += item.str + ' ';
                lastY = y;
            });
            fullText += pageLines.trim() + '\n\n';
        }

        const trimmed = fullText.trim();
        if (!trimmed) return alert("No selectable text found in this PDF. Paste the questions manually.");

        const inp = document.getElementById('mains-q-input');
        if (inp) inp.value = trimmed;
        window.parseQuestionPaperIntoQueue();
    } catch (err) {
        alert("Failed to read Question Paper PDF: " + err.message);
    } finally {
        event.target.value = '';
    }
};

window.parseQuestionPaperIntoQueue = function() {
    const raw = document.getElementById('mains-q-input')?.value.trim() || '';
    if (!raw) return alert("Paste a question paper or upload a Question Paper PDF first.");

    const questions = parseQuestionsFromRawText(raw);
    parsedQuestionQueue = questions.map((q, idx) => ({
        index: idx,
        text: q,
        status: 'pending',
        answerText: ''
    }));
    renderQuestionPaperQueue();
    window.showToast?.(`📑 Parsed ${parsedQuestionQueue.length} question(s) into Queue!`, "success");
};

window.clearQuestionQueue = function() {
    stopBatchGenerationFlag = true;
    parsedQuestionQueue = [];
    const box = document.getElementById('mains-qp-queue-box');
    if (box) box.style.display = 'none';
};

function renderQuestionPaperQueue() {
    const box = document.getElementById('mains-qp-queue-box');
    const listEl = document.getElementById('mains-qp-queue-list');
    const countEl = document.getElementById('mains-qp-count');
    if (!box || !listEl) return;

    if (parsedQuestionQueue.length === 0) {
        box.style.display = 'none';
        return;
    }

    box.style.display = 'block';
    if (countEl) countEl.textContent = parsedQuestionQueue.length;

    listEl.innerHTML = parsedQuestionQueue.map((item, idx) => {
        let badge = `<span class="badge" style="background:var(--bg-card); color:var(--text-light); border:1px solid var(--border-main);">Pending</span>`;
        if (item.status === 'running') badge = `<span class="badge" style="background:var(--color-amber); color:#fff;">⏳ Solving...</span>`;
        else if (item.status === 'done') badge = `<span class="badge" style="background:var(--color-green); color:#fff;">✅ Solved & Saved</span>`;
        else if (item.status === 'error') badge = `<span class="badge" style="background:var(--color-red); color:#fff;">❌ Error</span>`;

        return `
            <div style="background:var(--bg-card); padding:12px 14px; border-radius:8px; border:1px solid var(--border-light); display:flex; justify-content:space-between; align-items:flex-start; gap:12px; flex-wrap:wrap;">
                <div style="flex:1; min-width:240px;">
                    <div style="display:flex; align-items:center; gap:8px; margin-bottom:4px;">
                        <strong style="color:var(--color-blue); font-size:0.86rem;">Q${idx + 1}</strong>
                        ${badge}
                    </div>
                    <div style="font-size:0.88rem; color:var(--text-main); line-height:1.45;">${escapeHTML(item.text)}</div>
                </div>
                <div style="display:flex; gap:6px; flex-shrink:0; flex-wrap:wrap;">
                    <button class="btn-primary" style="background:var(--color-blue); padding:6px 10px; font-size:0.74rem;" onclick="window.generateQueuedQuestion(${idx}, 'offline')">⚡ Offline</button>
                    <button class="btn-primary" style="background:var(--color-purple); padding:6px 10px; font-size:0.74rem;" onclick="window.generateQueuedQuestion(${idx}, 'ai')">✨ AI</button>
                    <button class="cal-nav-btn" style="padding:5px 9px; font-size:0.74rem;" onclick="window.copyStrictPDFPrompt(${idx})">📋 Prompt</button>
                </div>
            </div>
        `;
    }).join('');
}

window.generateQueuedQuestion = async function(idx, mode = 'offline') {
    const item = parsedQuestionQueue[idx];
    if (!item) return;

    const subjectHint = document.getElementById('mains-q-subject')?.value || 'Auto-Detect';
    item.status = 'running';
    renderQuestionPaperQueue();

    try {
        const ans = await runStrictPDFGeneration(item.text, subjectHint, mode, true);
        item.answerText = ans;
        item.status = 'done';
        renderQuestionPaperQueue();
        document.getElementById('mains-answer-output-wrap')?.scrollIntoView({ behavior: 'smooth' });
        window.showToast?.(`✅ Q${idx + 1} Solved from Your PDFs & Saved!`, "success");
    } catch (e) {
        item.status = 'error';
        renderQuestionPaperQueue();
    }
};

window.generateAllQueuedQuestions = async function(mode = 'offline') {
    if (!parsedQuestionQueue.length) return;
    stopBatchGenerationFlag = false;

    const offBtn = document.getElementById('btn-run-qp-offline');
    const aiBtn = document.getElementById('btn-run-qp-ai');
    const stopBtn = document.getElementById('btn-stop-qp-batch');
    if (offBtn) offBtn.style.display = 'none';
    if (aiBtn) aiBtn.style.display = 'none';
    if (stopBtn) stopBtn.style.display = 'inline-block';

    const subjectHint = document.getElementById('mains-q-subject')?.value || 'Auto-Detect';

    for (let i = 0; i < parsedQuestionQueue.length; i++) {
        if (stopBatchGenerationFlag) break;
        const item = parsedQuestionQueue[i];
        if (item.status === 'done') continue;

        item.status = 'running';
        renderQuestionPaperQueue();

        try {
            const ans = await runStrictPDFGeneration(item.text, subjectHint, mode, true);
            item.answerText = ans;
            item.status = 'done';
            renderQuestionPaperQueue();
            if (mode === 'ai' && i < parsedQuestionQueue.length - 1 && !stopBatchGenerationFlag) {
                await new Promise(r => setTimeout(r, 1500));
            }
        } catch (e) {
            item.status = 'error';
            renderQuestionPaperQueue();
            if (mode === 'ai') {
                window.showToast?.(`⚠️ Stopped at Q${i + 1}: ${e.message}`, "error");
                break;
            }
        }
    }

    if (offBtn) offBtn.style.display = 'inline-block';
    if (aiBtn) aiBtn.style.display = 'inline-block';
    if (stopBtn) stopBtn.style.display = 'none';
    if (!stopBatchGenerationFlag) window.showToast?.("🎉 Question Paper Batch Complete!", "success");
};

window.stopQueuedGeneration = function() {
    stopBatchGenerationFlag = true;
    window.showToast?.("⏹ Stopping after current question...", "info");
};

// ================= COPY STRICT-PDF PROMPT & ANSWER =================
window.copyStrictPDFPrompt = async function(queueIdx = null) {
    const qText = (queueIdx !== null && parsedQuestionQueue[queueIdx])
        ? parsedQuestionQueue[queueIdx].text
        : (document.getElementById('mains-q-input')?.value.trim() || '');

    if (!qText) return alert("Enter a question or parse a question paper first.");

    const subjectHint = document.getElementById('mains-q-subject')?.value || 'Auto-Detect';
    const evidence = await retrieveStrictPDFEvidence(qText, subjectHint);
    if (evidence.error) return alert(evidence.error);

    const strictPrompt = buildStrictPDFOnlyPrompt(qText, evidence);
    try {
        await navigator.clipboard.writeText(strictPrompt);
        window.showToast?.(`📋 Strict-PDF Prompt Copied (${evidence.totalSubjectsMatched} subjects matched)!`, "success");
    } catch (e) {
        prompt("Copy this Strict-PDF Prompt:", strictPrompt);
    }
};

window.copyActiveGeneratedAnswer = async function() {
    if (!activeGeneratedAnswer.rawText) return;
    try {
        await navigator.clipboard.writeText(`QUESTION:\n${activeGeneratedAnswer.question}\n\n${activeGeneratedAnswer.rawText}`);
        window.showToast?.("📋 Answer Copied!", "success");
    } catch (e) {
        alert("Copy failed. Highlight and copy manually.");
    }
};

// ================= SAVED PDF-GROUNDED ANSWERS VAULT =================
function persistMainsAnswerRecord(question, subject, answerText, sources = []) {
    const list = safeJSONParse('upsc_mains_answers', []);
    const existingIdx = list.findIndex(x => x.question.trim().toLowerCase() === question.trim().toLowerCase());
    const record = {
        id: existingIdx >= 0 ? list[existingIdx].id : ('mans_' + Date.now() + '_' + Math.floor(Math.random() * 1000)),
        question: question.trim(),
        subject: subject || 'Auto-Detect',
        sources,
        answer: answerText.trim(),
        date: getLocalISODate(new Date())
    };
    if (existingIdx >= 0) list[existingIdx] = record;
    else list.unshift(record);

    localStorage.setItem('upsc_mains_answers', JSON.stringify(list));
    window.pushToCloud?.(true);
    window.renderSavedMainsAnswers();
}

window.saveActiveMainsAnswer = function() {
    if (!activeGeneratedAnswer.question || !activeGeneratedAnswer.rawText) {
        return alert("No generated answer to save yet.");
    }
    persistMainsAnswerRecord(
        activeGeneratedAnswer.question,
        activeGeneratedAnswer.subject,
        activeGeneratedAnswer.rawText,
        activeGeneratedAnswer.sources
    );
    window.showToast?.("💾 Saved to Mains Answers Vault!", "success");
};

window.saveManualMainsAnswer = function() {
    const qText = document.getElementById('mains-q-input')?.value.trim() || '';
    const ansText = document.getElementById('mains-manual-ans-input')?.value.trim() || '';
    const subjectHint = document.getElementById('mains-q-subject')?.value || 'Auto-Detect';
    if (!qText || !ansText) return alert("Fill both the Question box above and the Pasted Answer box.");

    persistMainsAnswerRecord(qText, subjectHint, ansText, ['External Strict-PDF Synthesis']);
    document.getElementById('mains-manual-ans-input').value = '';
    window.showToast?.("💾 Pasted Answer Saved!", "success");
};

window.deleteSavedMainsAnswer = function(id) {
    if (!confirm("Delete this saved Mains answer?")) return;
    const list = safeJSONParse('upsc_mains_answers', []).filter(x => x.id !== id);
    localStorage.setItem('upsc_mains_answers', JSON.stringify(list));
    window.pushToCloud?.(true);
    window.renderSavedMainsAnswers();
};

window.renderSavedMainsAnswers = function() {
    const container = document.getElementById('saved-mains-answers-list');
    const countEl = document.getElementById('saved-mains-ans-count');
    if (!container) return;

    const all = safeJSONParse('upsc_mains_answers', []);
    const q = (document.getElementById('mains-ans-search')?.value || '').trim().toLowerCase();
    const filtered = q
        ? all.filter(item => `${item.question} ${item.subject || item.paper || ''} ${item.answer}`.toLowerCase().includes(q))
        : all;

    if (countEl) countEl.textContent = all.length;

    container.innerHTML = filtered.length ? filtered.map(item => {
        const srcBadges = (item.sources || []).map(s => `<span class="badge badge-cat" style="margin-right:4px;">${escapeHTML(s)}</span>`).join('');
        return `
            <details style="padding:14px 16px; border-radius:10px; background:var(--bg-alt); border-left:4px solid var(--color-purple);">
                <summary style="cursor:pointer; display:flex; justify-content:space-between; align-items:center; gap:10px; list-style:none;">
                    <div style="flex:1;">
                        <div style="display:flex; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:4px;">
                            <span class="badge" style="background:var(--color-blue); color:#fff;">${escapeHTML(item.subject || item.paper || 'Mains')}</span>
                            ${srcBadges}
                            <span style="font-size:0.75rem; color:var(--text-light);">${escapeHTML(item.date)}</span>
                        </div>
                        <div style="font-weight:700; color:var(--text-main); font-size:0.95rem;">Q: ${escapeHTML(item.question)}</div>
                    </div>
                    <button onclick="event.stopPropagation(); window.deleteSavedMainsAnswer('${escapeHTML(item.id)}')" style="background:none; border:none; color:var(--color-red); cursor:pointer; font-size:0.9rem;" title="Delete Answer">🗑️</button>
                </summary>
                <div style="margin-top:14px; padding-top:12px; border-top:1px dashed var(--border-main); font-size:0.9rem; line-height:1.68; color:var(--text-main);">
                    ${renderFormattedAnswerHTML(item.answer)}
                </div>
            </details>
        `;
    }).join('') : `<div class="empty-state">No saved PDF-grounded answers yet. Generate an answer above and save it here.</div>`;
};
