// script.js
import './js/state.js';
import './js/utils.js';
import './js/router.js';
import './js/firebase.js';

// Configure PDF.js Worker Globally
if (window.pdfjsLib) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js';
}

// ================= APP MODE vs WEB MODE DETECTION =================
window.isRunningAsApp = function() {
    return (
        window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: fullscreen)').matches ||
        window.navigator.standalone === true ||
        Boolean(window.Capacitor?.isNativePlatform?.())
    );
};

function applyRuntimeEnvironmentClass() {
    const isApp = window.isRunningAsApp();
    document.body.classList.toggle('is-app-mode', isApp);
    document.body.classList.toggle('is-web-mode', !isApp);
}
applyRuntimeEnvironmentClass();
window.matchMedia('(display-mode: standalone)').addEventListener?.('change', applyRuntimeEnvironmentClass);

// ================= IN-APP DOCUMENT & LINK VIEWER =================
let activeViewerBlobUrl = null;

window.openInAppViewer = function(url, title = 'Viewer', isBlob = false) {
    // In Web Mode -> open normally in browser tab
    if (!window.isRunningAsApp()) {
        window.open(url, '_blank', 'noopener,noreferrer');
        if (isBlob) setTimeout(() => URL.revokeObjectURL(url), 60000);
        return;
    }

    // In App Mode -> keep strictly inside the app
    const modal = document.getElementById('in-app-viewer-modal');
    const frame = document.getElementById('in-app-viewer-frame');
    const titleEl = document.getElementById('in-app-viewer-title');
    if (!modal || !frame) return;

    if (activeViewerBlobUrl) {
        URL.revokeObjectURL(activeViewerBlobUrl);
        activeViewerBlobUrl = null;
    }
    if (isBlob) activeViewerBlobUrl = url;

    if (titleEl) titleEl.textContent = title;
    frame.src = url;
    modal.style.display = 'flex';
    document.body.style.overflow = 'hidden';
};

window.closeInAppViewer = function() {
    const modal = document.getElementById('in-app-viewer-modal');
    const frame = document.getElementById('in-app-viewer-frame');
    if (modal) modal.style.display = 'none';
    if (frame) frame.src = 'about:blank';
    document.body.style.overflow = '';
    if (activeViewerBlobUrl) {
        URL.revokeObjectURL(activeViewerBlobUrl);
        activeViewerBlobUrl = null;
    }
};

// Intercept external/new-tab links ONLY when running inside the installed App
document.addEventListener('click', (e) => {
    const anchor = e.target.closest('a[href]');
    if (!anchor) return;
    const href = anchor.getAttribute('href');
    if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;

    if (window.isRunningAsApp()) {
        e.preventDefault();
        window.openInAppViewer(anchor.href, anchor.textContent.trim() || anchor.hostname, false);
    }
});

// ================= SPLASH SCREEN HELPER =================
window.hideAppSplash = function() {
    const splash = document.getElementById('app-splash');
    if (!splash || splash.classList.contains('splash-hidden')) return;
    splash.classList.add('splash-hidden');
    setTimeout(() => { splash.style.display = 'none'; }, 420);
};
// Safety fallback in case offline/auth takes long
setTimeout(() => window.hideAppSplash?.(), 3500);

// ================= PWA ONE-TAP INSTALLER (SHOWN ONLY IN WEB MODE) =================
let deferredInstallPrompt = null;

window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    const btn = document.getElementById('btn-install-pwa');
    if (btn && !window.isRunningAsApp()) btn.style.display = 'flex';
});

window.triggerPWAInstall = async function() {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    if (outcome === 'accepted') {
        window.showToast?.("📲 Installing UPSC Study Tracker App...", "success");
    }
    deferredInstallPrompt = null;
    const btn = document.getElementById('btn-install-pwa');
    if (btn) btn.style.display = 'none';
};

window.addEventListener('appinstalled', () => {
    const btn = document.getElementById('btn-install-pwa');
    if (btn) btn.style.display = 'none';
    window.showToast?.("🎉 App Installed! Open it from your home screen.", "success");
});

// ================= RESTORE THEME & DEFCON =================
if (localStorage.getItem('upsc_dark_mode') === 'true') {
    document.body.classList.add('dark-mode');
}

if (localStorage.getItem('upsc_defcon_mode') === 'true') {
    document.body.classList.add('defcon-active');
    const btn = document.getElementById('btn-defcon');
    if (btn) {
        const iconSpan = btn.querySelector('.u-icon');
        const textSpan = btn.querySelector('.u-text');
        if (iconSpan) iconSpan.textContent = "🛡️";
        if (textSpan) textSpan.textContent = "DEFCON ACTIVE";
    }
}

document.addEventListener('keydown', (e) => {
    if (e.altKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        window.toggleDarkMode?.();
    }
    if (e.key === 'Escape') {
        window.closeInAppViewer?.();
        window.toggleAppMoreSheet?.(false);
    }
});

window.onerror = (msg, url, line) => console.error(`JS Error: ${msg} at ${url}:${line}`);

if ('serviceWorker' in navigator) {
    window.addEventListener('load', async () => {
        const hadController = Boolean(navigator.serviceWorker.controller);
        let refreshing = false;

        // Auto-reload once when a newly pushed sw.js takes over
        navigator.serviceWorker.addEventListener('controllerchange', () => {
            if (!hadController || refreshing) return;
            const isTakingQuiz = document.getElementById('active-quiz-ui')?.style.display === 'block';
            if (isTakingQuiz) {
                window.showToast?.("✨ Update ready! Reload after submitting your quiz.", "info");
                return;
            }
            refreshing = true;
            window.location.reload();
        });

        try {
            const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });

            // Check for fresh GitHub updates every time you return to the tab/app
            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'visible') reg.update().catch(() => {});
            });
        } catch (err) {
            console.warn('SW setup skipped:', err);
        }
    });
}
