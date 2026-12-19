// js/router.js
const appContent = document.getElementById('app-content');
const hamburgerBtn = document.getElementById('hamburger-btn');
const navMenu = document.getElementById('nav-menu');

const pageCache = {};
const loadedScripts = new Set();
const activeCleanupFns = new Set();

export function registerPageCleanup(fn) {
    if (typeof fn === 'function') activeCleanupFns.add(fn);
}

function runPageCleanups() {
    activeCleanupFns.forEach(fn => {
        try { fn(); } catch (e) { console.warn("Cleanup error:", e); }
    });
    activeCleanupFns.clear();
}

const PAGE_REDIRECTS = {
    journal: 'habits',
    flashcards: 'quotes',
    marksheet: 'dashboard',
    exercise: 'dashboard'
};

const MORE_SHEET_PAGES = new Set(['syllabus', 'calendar', 'revision', 'mains', 'quotes', 'habits']);

const PAGE_INITIALIZERS = {
    dashboard: () => window.initDashboard?.(),
    syllabus: () => {
        window.renderSyllabusDOM?.();
        window.initSyllabus?.();
    },
    tasks: () => window.initTaskManager?.(),
    revision: () => window.initRevisionPage?.(),
    calendar: () => window.initCalendarPage?.(),
    habits: () => window.initHabitTracker?.(),
    timer: async () => {
        await window.initTimerPage?.();
        window.updateRatioDisplay?.();
    },
    quotes: () => window.initQuotesPage?.(),
    quiz: () => window.initQuizPage?.(),
    mains: () => window.initMainsPage?.()
};

if (hamburgerBtn && navMenu) {
    hamburgerBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        navMenu.classList.toggle('open');
    });
    document.addEventListener('click', (e) => {
        if (!navMenu.contains(e.target) && e.target !== hamburgerBtn) {
            navMenu.classList.remove('open');
        }
    });
}

document.querySelectorAll('.nav-item').forEach(link => {
    link.addEventListener('click', (e) => {
        e.preventDefault();
        const target = link.getAttribute('data-target');
        navMenu?.classList.remove('open');
        window.loadPage(target);
    });
});

// Bottom "More" Sheet Controls
window.toggleAppMoreSheet = function(forceState) {
    const sheet = document.getElementById('app-more-sheet');
    const backdrop = document.getElementById('app-more-backdrop');
    if (!sheet || !backdrop) return;
    const shouldOpen = typeof forceState === 'boolean' ? forceState : !sheet.classList.contains('open');
    sheet.classList.toggle('open', shouldOpen);
    backdrop.classList.toggle('open', shouldOpen);
};

window.selectMoreSheetPage = function(pageId) {
    window.toggleAppMoreSheet(false);
    window.loadPage(pageId);
};

// Hardware / Gesture Back-Button Support Inside the App
window.addEventListener('popstate', (e) => {
    const viewer = document.getElementById('in-app-viewer-modal');
    if (viewer && viewer.style.display === 'flex') {
        window.closeInAppViewer?.();
        return;
    }
    const target = e.state?.page || location.hash.replace('#', '') || 'dashboard';
    window.loadPage(target, { pushHistory: false });
});

function syncActiveNavIndicators(targetPage) {
    document.querySelectorAll('.nav-item').forEach(el => {
        el.classList.toggle('active', el.getAttribute('data-target') === targetPage);
    });
    document.querySelectorAll('.bnav-btn[data-target]').forEach(el => {
        el.classList.toggle('active', el.getAttribute('data-target') === targetPage);
    });
    document.querySelectorAll('.sheet-tile[data-target]').forEach(el => {
        el.classList.toggle('active', el.getAttribute('data-target') === targetPage);
    });
    const moreBtn = document.getElementById('bnav-more-btn');
    if (moreBtn) moreBtn.classList.toggle('active', MORE_SHEET_PAGES.has(targetPage));
}

window.loadPage = async function(pageId, options = { pushHistory: true }) {
    runPageCleanups();
    window.toggleAppMoreSheet?.(false);

    const hashPage = location.hash ? location.hash.replace('#', '') : '';
    let targetPage = pageId || hashPage || localStorage.getItem('upsc_last_page') || 'dashboard';
    targetPage = PAGE_REDIRECTS[targetPage] || targetPage;
    if (!PAGE_INITIALIZERS[targetPage]) targetPage = 'dashboard';

    localStorage.setItem('upsc_last_page', targetPage);
    syncActiveNavIndicators(targetPage);

    if (options.pushHistory !== false && location.hash !== `#${targetPage}`) {
        history.pushState({ page: targetPage }, '', `#${targetPage}`);
    }

    try {
        if (!pageCache[targetPage]) {
            const response = await fetch(`pages/${targetPage}.html`);
            if (!response.ok) throw new Error(`File pages/${targetPage}.html not found`);
            pageCache[targetPage] = await response.text();
        }

        // Smooth Page Transition Animation
        appContent.classList.remove('page-enter');
        appContent.innerHTML = pageCache[targetPage];
        void appContent.offsetWidth;
        appContent.classList.add('page-enter');
        window.scrollTo({ top: 0, behavior: 'instant' });

        if (!loadedScripts.has(targetPage)) {
            await import(`./${targetPage}.js`);
            loadedScripts.add(targetPage);
        }

        await window.loadSyllabusData?.();
        await PAGE_INITIALIZERS[targetPage]?.();
    } catch (error) {
        console.error("Router error:", error);
        appContent.innerHTML = `<div style="padding:50px;text-align:center;"><h2>Error loading ${targetPage}</h2><p>${error.message}</p></div>`;
    }
};
