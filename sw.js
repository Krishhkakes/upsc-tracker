// sw.js
const CACHE_NAME = 'upsc-tracker-v12';
const ASSETS = [
    './',
    './index.html',
    './style.css',
    './script.js',
    './manifest.json',
    './data/syllabus.json',
    './pages/dashboard.html',
    './pages/tasks.html',
    './pages/syllabus.html',
    './pages/calendar.html',
    './pages/revision.html',
    './pages/habits.html',
    './pages/timer.html',
    './pages/quotes.html',
    './pages/quiz.html',
    './pages/mains.html',
    './js/state.js',
    './js/firebase.js',
    './js/router.js',
    './js/utils.js',
    './js/dashboard.js',
    './js/tasks.js',
    './js/syllabus.js',
    './js/calendar.js',
    './js/revision.js',
    './js/habits.js',
    './js/timer.js',
    './js/journal.js',
    './js/quotes.js',
    './js/flashcards.js',
    './js/quiz.js',
    './js/mains.js'
];

self.addEventListener('install', (e) => {
    self.skipWaiting();
    e.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
});

self.addEventListener('activate', (e) => {
    e.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (e) => {
    if (e.request.method !== 'GET' || !e.request.url.startsWith(self.location.origin)) return;

    e.respondWith(
        fetch(e.request).then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
                const clone = networkResponse.clone();
                caches.open(CACHE_NAME).then((cache) => cache.put(e.request, clone));
            }
            return networkResponse;
        }).catch(() => caches.match(e.request))
    );
});
