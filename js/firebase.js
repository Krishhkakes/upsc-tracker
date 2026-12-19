// js/firebase.js — Unlimited Sharded + Auto-Chunked Firestore Engine
import { State, hydrateStateFromLocalStorage, safeJSONParse } from './state.js';
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.4.0/firebase-app.js";
import {
    getFirestore, enableIndexedDbPersistence,
    doc, setDoc, getDoc, onSnapshot, collection, getDocs, deleteDoc, writeBatch
} from "https://www.gstatic.com/firebasejs/10.4.0/firebase-firestore.js";
import {
    getAuth, signInWithEmailAndPassword,
    createUserWithEmailAndPassword, onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/10.4.0/firebase-auth.js";

const firebaseConfig = {
    apiKey: "AIzaSyAMtBNNAWx5eYM-SifQ7voFOoQR9AfrFd8",
    authDomain: "upsc-tracker-e5bc2.firebaseapp.com",
    projectId: "upsc-tracker-e5bc2",
    storageBucket: "upsc-tracker-e5bc2.firebasestorage.app",
    messagingSenderId: "607067775079",
    appId: "1:607067775079:web:2ff3d49e70fcfb5f62f4c2"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

enableIndexedDbPersistence(db).catch((err) => {
    if (err.code === 'failed-precondition') console.log("Multiple tabs open; offline persistence active in one tab.");
    else if (err.code === 'unimplemented') console.log("Browser does not support offline persistence.");
});

// ================= MODULE SHARD MAP (UNLIMITED STORAGE) =================
const CHUNK_CHAR_LIMIT = 650000; // Safe margin well below Firestore's 1 MiB document cap

const MODULE_KEY_MAP = {
    tasks:    ['upsc_tasks_data', 'upsc_custom_topics', 'upsc_removed_topics'],
    timer:    ['upsc_pomodoro_stats', 'upsc_timer_durations'],
    wellness: ['upsc_habits_data', 'upsc_sleep_data', 'upsc_journal_data'],
    vault:    ['upsc_quotes_data', 'upsc_flashcards_data', 'upsc_map_pins_data'],
    mains:    ['upsc_mains_answers'],
    quiz:     ['upsc_mock_history', 'upsc_trajectory_targets', 'upsc_memory_heatmap', 'upsc_mistake_notebook']
};

const ALL_MODULE_NAMES = [...Object.keys(MODULE_KEY_MAP), 'checkboxes', 'notes'];
const KEY_TO_MODULE = {};
for (const [mod, keys] of Object.entries(MODULE_KEY_MAP)) {
    keys.forEach(k => { KEY_TO_MODULE[k] = mod; });
}

function resolveModuleForKey(key) {
    if (!key || key === 'upsc_cb_saved_quizzes' || key === 'upsc_attempted_tests') return null;
    if (KEY_TO_MODULE[key]) return KEY_TO_MODULE[key];
    if (key.startsWith('upsc_cb_note_') || key.startsWith('upsc_cb_link_')) return 'notes';
    if (key.startsWith('upsc_cb_')) return 'checkboxes';
    return null;
}

// One-time cleanup of deprecated keys
localStorage.removeItem('upsc_marksheet_data');
localStorage.removeItem('upsc_exercise_data');

// ================= LOCALSTORAGE INTERCEPTORS (DIRTY TRACKING) =================
const dirtyModules = new Set();
let autoSaveTimeout = null;
let lastLocalPushTime = 0;

const originalSetItem = localStorage.setItem;
const originalRemoveItem = localStorage.removeItem;

function scheduleSyncForKey(key) {
    if (!State.isAppReady) return;
    const mod = resolveModuleForKey(key);
    if (!mod) return;
    dirtyModules.add(mod);
    clearTimeout(autoSaveTimeout);
    autoSaveTimeout = setTimeout(() => {
        window.pushToCloud?.(true);
    }, 1500);
}

localStorage.setItem = function(key, value) {
    originalSetItem.apply(this, arguments);
    scheduleSyncForKey(key);
};

localStorage.removeItem = function(key) {
    originalRemoveItem.apply(this, arguments);
    scheduleSyncForKey(key);
};

// ================= AUTH HANDLERS =================
window.loginWithEmail = function() {
    const email = document.getElementById('email-input')?.value.trim();
    const password = document.getElementById('password-input')?.value;
    const errorMsg = document.getElementById('auth-error');
    if (!email || !password) return;

    signInWithEmailAndPassword(auth, email, password)
        .then(() => { if (errorMsg) errorMsg.style.display = 'none'; })
        .catch((error) => {
            if (errorMsg) { errorMsg.textContent = error.message; errorMsg.style.display = 'block'; }
        });
};

window.signUpWithEmail = function() {
    const email = document.getElementById('email-input')?.value.trim();
    const password = document.getElementById('password-input')?.value;
    const errorMsg = document.getElementById('auth-error');
    if (!email || !password) {
        if (errorMsg) { errorMsg.textContent = "Please enter both email and password."; errorMsg.style.display = 'block'; }
        return;
    }
    createUserWithEmailAndPassword(auth, email, password)
        .then(() => { if (errorMsg) errorMsg.style.display = 'none'; })
        .catch((error) => {
            if (errorMsg) { errorMsg.textContent = error.message; errorMsg.style.display = 'block'; }
        });
};

window.logoutUser = async () => {
    await window.pushToCloud?.(true);
    const keepDark = localStorage.getItem('upsc_dark_mode');
    const keepKey = localStorage.getItem('upsc_user_gemini_key');
    await signOut(auth);
    localStorage.clear();
    if (keepDark) originalSetItem.call(localStorage, 'upsc_dark_mode', keepDark);
    if (keepKey) originalSetItem.call(localStorage, 'upsc_user_gemini_key', keepKey);
    location.reload();
};

// ================= MODULE SERIALIZATION & AUTO-CHUNKING =================
function buildModulePayload(modName) {
    const payload = {};
    if (MODULE_KEY_MAP[modName]) {
        MODULE_KEY_MAP[modName].forEach(k => {
            payload[k] = localStorage.getItem(k) || null;
        });
    } else if (modName === 'notes') {
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k && (k.startsWith('upsc_cb_note_') || k.startsWith('upsc_cb_link_'))) {
                payload[k] = localStorage.getItem(k);
            }
        }
    } else if (modName === 'checkboxes') {
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k && k.startsWith('upsc_cb_') && !k.startsWith('upsc_cb_note_') && !k.startsWith('upsc_cb_link_') && k !== 'upsc_cb_saved_quizzes' && k !== 'upsc_cb_master_notes') {
                payload[k] = localStorage.getItem(k);
            }
        }
    }
    return payload;
}

async function writeModuleWithChunking(uid, modName, payloadObj) {
    const serialized = JSON.stringify(payloadObj);
    const modRef = doc(db, "users", uid, "modules", modName);

    if (serialized.length <= CHUNK_CHAR_LIMIT) {
        await setDoc(modRef, { chunked: false, data: serialized, updatedAt: Date.now() });
        return;
    }

    // Automatically split oversized modules across unlimited chunk documents
    const totalChunks = Math.ceil(serialized.length / CHUNK_CHAR_LIMIT);
    const batch = writeBatch(db);
    for (let i = 0; i < totalChunks; i++) {
        const chunkText = serialized.slice(i * CHUNK_CHAR_LIMIT, (i + 1) * CHUNK_CHAR_LIMIT);
        batch.set(doc(db, "users", uid, "modules", `${modName}__chunk_${i}`), {
            isChunk: true,
            parent: modName,
            index: i,
            text: chunkText
        });
    }
    batch.set(modRef, { chunked: true, totalChunks, updatedAt: Date.now() });
    await batch.commit();
}

function applyModuleMapToLocal(docsMap) {
    ALL_MODULE_NAMES.forEach(modName => {
        const meta = docsMap[modName];
        if (!meta) return;

        let rawStr = '';
        if (meta.chunked && meta.totalChunks) {
            for (let i = 0; i < meta.totalChunks; i++) {
                const chunkDoc = docsMap[`${modName}__chunk_${i}`];
                if (!chunkDoc?.text) return; // Wait until all chunks arrive
                rawStr += chunkDoc.text;
            }
        } else if (typeof meta.data === 'string') {
            rawStr = meta.data;
        } else {
            return;
        }

        try {
            const parsed = JSON.parse(rawStr);
            Object.entries(parsed).forEach(([k, val]) => {
                if (val !== undefined && val !== null) {
                    if (k === 'upsc_mistake_notebook' && val === '[]' && (localStorage.getItem(k) || '').length > 2) return;
                    originalSetItem.call(localStorage, k, val);
                }
            });
        } catch (e) {
            console.warn(`Failed to parse module "${modName}":`, e);
        }
    });
    hydrateStateFromLocalStorage();
}

// ================= ATTEMPT SUBCOLLECTION (1 DOC PER ATTEMPT = UNLIMITED) =================
export async function syncAttemptToSubcollection(attemptObj) {
    if (!State.USER_ID || !attemptObj?.id) return false;
    try {
        await setDoc(doc(db, "users", State.USER_ID, "attempts", String(attemptObj.id)), attemptObj);
        return true;
    } catch (e) {
        console.warn("Attempt subcollection sync error:", e.message);
        return false;
    }
}

export async function deleteAttemptFromSubcollection(attemptId) {
    if (!State.USER_ID || !attemptId) return;
    try {
        await deleteDoc(doc(db, "users", State.USER_ID, "attempts", String(attemptId)));
    } catch (e) {
        console.warn("Attempt subcollection delete error:", e.message);
    }
}

async function pullAttemptsSubcollection(uid) {
    try {
        const snap = await getDocs(collection(db, "users", uid, "attempts"));
        if (snap.empty) return;
        const cloudAttempts = [];
        snap.forEach(d => cloudAttempts.push(d.data()));
        cloudAttempts.sort((a, b) => String(b.id).localeCompare(String(a.id)));
        originalSetItem.call(localStorage, 'upsc_attempted_tests', JSON.stringify(cloudAttempts));
    } catch (e) {
        console.warn("Attempts subcollection read skipped:", e.message);
    }
}

window.syncAttemptToSubcollection = syncAttemptToSubcollection;
window.deleteAttemptFromSubcollection = deleteAttemptFromSubcollection;

// ================= LEGACY SINGLE-DOC MIGRATION (ZERO DATA LOSS) =================
async function migrateLegacyDocIfNeeded(uid) {
    const legacySnap = await getDoc(doc(db, "users", uid));
    if (!legacySnap.exists()) return;
    const data = legacySnap.data();

    Object.keys(KEY_TO_MODULE).forEach(k => {
        if (data[k] !== undefined && data[k] !== null) {
            originalSetItem.call(localStorage, k, data[k]);
        }
    });
    if (data.checkboxes) {
        for (const [k, v] of Object.entries(data.checkboxes)) {
            if (k !== 'upsc_cb_saved_quizzes') originalSetItem.call(localStorage, k, v);
        }
    }
    if (data.upsc_attempted_tests) {
        try {
            const legacyAttempts = JSON.parse(data.upsc_attempted_tests);
            if (Array.isArray(legacyAttempts) && legacyAttempts.length > 0) {
                originalSetItem.call(localStorage, 'upsc_attempted_tests', data.upsc_attempted_tests);
                for (const att of legacyAttempts) {
                    if (att?.id) await syncAttemptToSubcollection(att);
                }
            }
        } catch (e) { /* skip malformed legacy attempts */ }
    }

    hydrateStateFromLocalStorage();
    await window.pushToCloud(true, true); // Write all shards into users/{uid}/modules/*
}

// ================= PUSH & REAL-TIME LISTENER =================
window.pushToCloud = async function(isSilent = false, forceAll = false) {
    if (!State.USER_ID) return;
    const targets = forceAll
        ? ALL_MODULE_NAMES
        : (dirtyModules.size > 0 ? Array.from(dirtyModules) : ALL_MODULE_NAMES);

    dirtyModules.clear();
    lastLocalPushTime = Date.now();

    try {
        await Promise.all(
            targets.map(modName => writeModuleWithChunking(State.USER_ID, modName, buildModulePayload(modName)))
        );
    } catch (e) {
        targets.forEach(m => dirtyModules.add(m));
        if (!isSilent) console.error("Cloud Sync Error:", e);
    }
};

let unsubscribeCloud = null;

window.startCloudListener = function() {
    if (unsubscribeCloud) unsubscribeCloud();

    unsubscribeCloud = onSnapshot(collection(db, "users", State.USER_ID, "modules"), (snap) => {
        if (snap.metadata.hasPendingWrites || snap.metadata.fromCache) return;
        if (Date.now() - lastLocalPushTime < 4500) return;

        const docsMap = {};
        snap.forEach(d => { docsMap[d.id] = d.data(); });
        if (Object.keys(docsMap).length === 0) return;

        applyModuleMapToLocal(docsMap);
        const activePage = localStorage.getItem('upsc_last_page') || 'dashboard';
        const isTyping = ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName);
        const isTakingQuiz = document.getElementById('active-quiz-ui')?.style.display === 'block';
        if (!isTyping && !isTakingQuiz) {
            window.loadPage?.(activePage);
        }
    });
};

function toggleAppVisibility(isLoggedIn) {
    const show = (id, displayVal) => {
        const el = document.getElementById(id);
        if (el) el.style.display = displayVal;
    };
    show('login-screen', isLoggedIn ? 'none' : 'flex');
    show('main-nav', isLoggedIn ? 'flex' : 'none');
    show('fab-optional-focus', isLoggedIn ? 'flex' : 'none');
    show('utility-dock', isLoggedIn ? 'flex' : 'none');
    show('app-content', isLoggedIn ? 'block' : 'none');
    const bBar = document.getElementById('bottom-app-bar');
    if (bBar) bBar.style.display = isLoggedIn ? '' : 'none';
    window.hideAppSplash?.();
}


onAuthStateChanged(auth, async (user) => {
    if (user) {
        State.USER_ID = user.uid;
        State.isAppReady = false;
        try {
            const modSnap = await getDocs(collection(db, "users", State.USER_ID, "modules"));
            if (!modSnap.empty) {
                const docsMap = {};
                modSnap.forEach(d => { docsMap[d.id] = d.data(); });
                applyModuleMapToLocal(docsMap);
                await pullAttemptsSubcollection(State.USER_ID);
            } else {
                await migrateLegacyDocIfNeeded(State.USER_ID);
            }
        } catch (err) {
            console.warn("Offline or initial cloud fetch skipped:", err);
        }
        State.isAppReady = true;
        toggleAppVisibility(true);
        window.startCloudListener();
        window.loadPage?.(localStorage.getItem('upsc_last_page') || 'dashboard');
    } else {
        State.USER_ID = null;
        State.isAppReady = false;
        toggleAppVisibility(false);
    }
});

window.addEventListener('beforeunload', () => {
    if (dirtyModules.size > 0) window.pushToCloud(true);
});
