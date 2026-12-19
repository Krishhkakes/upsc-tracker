// js/quotes.js
import { State, safeJSONParse } from './state.js';
import { getLocalISODate, debounce, escapeHTML, autoMatchStaticSyllabusTopics } from './utils.js';
import { registerPageCleanup } from './router.js';
import './flashcards.js';

let activeMapType = 'india';
let blindMapMode = false;
let leafletMap = null;
let leafletMarkersLayer = null;
let targetPreviewMarker = null;
let currentTileLayer = null;
let mapResizeObserver = null;
let pendingPinCoords = { lat: 23.2599, lng: 77.4126 };

const PIN_COLORS = {
    'National Park / Biosphere': '#10b981',
    'River / Lake / Wetland': '#2563eb',
    'Mountain Pass / Peak': '#f59e0b',
    'Mineral / Industrial Site': '#9333ea',
    'Historical / Cultural Site': '#db2777',
    'Conflict Zone / Strait': '#dc2626'
};

const TILE_LAYERS = {
    political: {
        url: '[https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/](https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/){z}/{y}/{x}',
        attribution: '&copy; Esri &mdash; National Geographic & Political Atlas'
    },
    osm: {
        url: '[https://tile.openstreetmap.org/](https://tile.openstreetmap.org/){z}/{x}/{y}.png',
        attribution: '&copy; OpenStreetMap Political Contributors'
    },
    terrain: {
        url: '[https://server.arcgisonline.com/ArcGIS/rest/services/NatGeo_World_Map/MapServer/tile/](https://server.arcgisonline.com/ArcGIS/rest/services/NatGeo_World_Map/MapServer/tile/){z}/{y}/{x}',
        attribution: '&copy; National Geographic, Esri Political Atlas'
    }
};

function loadLeafletLibrary() {
    return new Promise((resolve, reject) => {
        if (window.L) return resolve(window.L);

        if (!document.getElementById('leaflet-css-cdn')) {
            const link = document.createElement('link');
            link.id = 'leaflet-css-cdn';
            link.rel = 'stylesheet';
            link.href = '[https://unpkg.com/leaflet@1.9.4/dist/leaflet.css](https://unpkg.com/leaflet@1.9.4/dist/leaflet.css)';
            document.head.appendChild(link);
        }

        const script = document.createElement('script');
        script.src = '[https://unpkg.com/leaflet@1.9.4/dist/leaflet.js](https://unpkg.com/leaflet@1.9.4/dist/leaflet.js)';
        script.onload = () => resolve(window.L);
        script.onerror = () => reject(new Error('Failed to load Leaflet map library'));
        document.head.appendChild(script);
    });
}

function destroyLeafletMap() {
    if (mapResizeObserver) {
        mapResizeObserver.disconnect();
        mapResizeObserver = null;
    }
    if (leafletMap) {
        leafletMap.remove();
        leafletMap = null;
        leafletMarkersLayer = null;
        targetPreviewMarker = null;
        currentTileLayer = null;
    }
}

async function initLeafletPoliticalMap() {
    const mapEl = document.getElementById('real-leaflet-map');
    if (!mapEl) return;

    try {
        await loadLeafletLibrary();
    } catch (err) {
        mapEl.innerHTML = `<div class="empty-state">Map requires an internet connection to load Leaflet tiles.</div>`;
        return;
    }

    const L = window.L;

    if (leafletMap && leafletMap.getContainer() !== mapEl) {
        destroyLeafletMap();
    }

    if (!leafletMap) {
        leafletMap = L.map(mapEl, { center: [22.8, 79.0], zoom: 5, minZoom: 2, maxZoom: 16 });
        const cfg = TILE_LAYERS.political;
        currentTileLayer = L.tileLayer(cfg.url, { attribution: cfg.attribution, maxZoom: 18 }).addTo(leafletMap);
        leafletMarkersLayer = L.layerGroup().addTo(leafletMap);

        leafletMap.on('click', (e) => {
            pendingPinCoords = { lat: +e.latlng.lat.toFixed(4), lng: +e.latlng.lng.toFixed(4) };
            const lbl = document.getElementById('pin-coords-label');
            if (lbl) lbl.textContent = `📍 Lat: ${pendingPinCoords.lat}°, Lng: ${pendingPinCoords.lng}°`;
            updateTargetPreviewMarker();
            document.getElementById('pin-name')?.focus();
        });
    }

    setTimeout(() => {
        if (leafletMap) {
            leafletMap.invalidateSize(true);
            window.renderMapPins();
        }
    }, 200);

    if (window.ResizeObserver && !mapResizeObserver) {
        mapResizeObserver = new ResizeObserver(() => {
            if (leafletMap) leafletMap.invalidateSize(true);
        });
        mapResizeObserver.observe(mapEl);
    }
}

function updateTargetPreviewMarker() {
    if (!leafletMap || !window.L) return;
    const L = window.L;
    if (targetPreviewMarker) leafletMap.removeLayer(targetPreviewMarker);

    const previewIcon = L.divIcon({
        className: 'custom-target-preview',
        html: `<div style="width:22px; height:22px; border:3px dashed #ef4444; background:rgba(239,68,68,0.22); border-radius:50%; transform:translate(-5px, -5px);"></div>`,
        iconSize: [22, 22]
    });
    targetPreviewMarker = L.marker([pendingPinCoords.lat, pendingPinCoords.lng], { icon: previewIcon, interactive: false }).addTo(leafletMap);
}

window.changeMapTileStyle = function(styleKey) {
    if (!leafletMap || !window.L) return;
    const cfg = TILE_LAYERS[styleKey] || TILE_LAYERS.political;
    if (currentTileLayer) leafletMap.removeLayer(currentTileLayer);
    currentTileLayer = window.L.tileLayer(cfg.url, { attribution: cfg.attribution, maxZoom: 18 }).addTo(leafletMap);
};

window.resetMapView = function() {
    if (!leafletMap) return;
    leafletMap.setView(activeMapType === 'india' ? [22.8, 79.0] : [20.0, 15.0], activeMapType === 'india' ? 5 : 2);
};

window.switchMapCanvas = function(type) {
    activeMapType = type;
    document.getElementById('map-btn-india')?.classList.toggle('active', type === 'india');
    document.getElementById('map-btn-world')?.classList.toggle('active', type === 'world');
    window.resetMapView();
    window.renderMapPins();
};

window.toggleBlindMapMode = function() {
    blindMapMode = !blindMapMode;
    const btn = document.getElementById('btn-blind-map');
    if (btn) {
        btn.textContent = blindMapMode ? "🙈 Blind Recall: ON (Click Pin to Test)" : "👁️ Blind Recall: OFF";
        btn.style.background = blindMapMode ? "var(--color-amber)" : "";
        btn.style.color = blindMapMode ? "#fff" : "";
    }
    window.renderMapPins();
};

window.saveMapPin = function() {
    const name = document.getElementById('pin-name')?.value.trim();
    const category = document.getElementById('pin-category')?.value || 'National Park / Biosphere';
    const region = document.getElementById('pin-region')?.value.trim() || '';
    const notes = document.getElementById('pin-notes')?.value.trim() || '';

    if (!name) return alert("Please enter a Location Name for the pin.");

    const pins = safeJSONParse('upsc_map_pins_data', []);
    pins.unshift({
        id: 'pin_' + Date.now(),
        mapType: activeMapType,
        name,
        category,
        region,
        notes,
        lat: pendingPinCoords.lat,
        lng: pendingPinCoords.lng,
        date: getLocalISODate(new Date())
    });

    localStorage.setItem('upsc_map_pins_data', JSON.stringify(pins));
    window.pushToCloud?.(true);

    document.getElementById('pin-name').value = '';
    document.getElementById('pin-region').value = '';
    document.getElementById('pin-notes').value = '';

    window.renderMapPins();
    window.showToast?.(`📍 Pinned "${name}" to ${activeMapType.toUpperCase()} Political Map!`, "success");
};

window.deleteMapPin = function(id) {
    if (!confirm("Remove this pin from the map?")) return;
    const pins = safeJSONParse('upsc_map_pins_data', []).filter(p => p.id !== id);
    localStorage.setItem('upsc_map_pins_data', JSON.stringify(pins));
    window.pushToCloud?.(true);
    window.renderMapPins();
};

window.flyToSavedPin = function(lat, lng) {
    if (leafletMap && !isNaN(lat) && !isNaN(lng)) {
        leafletMap.flyTo([lat, lng], Math.max(leafletMap.getZoom(), 7), { duration: 0.8 });
    }
};

window.renderMapPins = function() {
    if (!leafletMap || !leafletMarkersLayer || !window.L) return;
    const L = window.L;
    leafletMarkersLayer.clearLayers();

    const listEl = document.getElementById('map-pins-list');
    const countEl = document.getElementById('map-pin-count');
    if (!listEl) return;

    const catFilter = document.getElementById('map-filter-cat')?.value || 'all';
    const allPins = safeJSONParse('upsc_map_pins_data', []);
    const filtered = allPins.filter(p => p.mapType === activeMapType && (catFilter === 'all' || p.category === catFilter));

    if (countEl) countEl.textContent = filtered.length;

    filtered.forEach(p => {
        const lat = p.lat !== undefined ? Number(p.lat) : +(36 - (Number(p.y || 50) * 0.28)).toFixed(4);
        const lng = p.lng !== undefined ? Number(p.lng) : +(68 + (Number(p.x || 50) * 0.30)).toFixed(4);
        const color = PIN_COLORS[p.category] || '#2563eb';
        const label = blindMapMode ? '❓ Click to Recall' : escapeHTML(p.name);

        const pinIcon = L.divIcon({
            className: 'upsc-leaflet-pin',
            html: `
                <div style="display:flex; flex-direction:column; align-items:center; transform:translate(-50%, -100%);">
                    <span style="background:rgba(15,23,42,0.92); color:#fff; font-size:0.72rem; font-weight:700; padding:2px 7px; border-radius:4px; margin-bottom:2px; white-space:nowrap; border:1.5px solid ${color}; box-shadow:0 2px 6px rgba(0,0,0,0.35);">${label}</span>
                    <div style="width:14px; height:14px; border-radius:50% 50% 50% 0; background:${color}; transform:rotate(-45deg); border:2px solid #fff; box-shadow:0 2px 6px rgba(0,0,0,0.45);"></div>
                </div>
            `,
            iconSize: [20, 20]
        });

        const marker = L.marker([lat, lng], { icon: pinIcon });
        marker.bindPopup(`
            <div style="min-width:190px; font-family:'Segoe UI', sans-serif;">
                <div style="font-size:0.7rem; font-weight:800; color:${color}; text-transform:uppercase;">${escapeHTML(p.category)}</div>
                <div style="font-size:0.98rem; font-weight:800; color:#0f172a; margin:2px 0;">📍 ${escapeHTML(p.name)}</div>
                ${p.region ? `<div style="font-size:0.78rem; font-weight:600; color:#475569;">🗺️ ${escapeHTML(p.region)}</div>` : ''}
                ${p.notes ? `<div style="font-size:0.82rem; color:#1e293b; margin-top:6px; border-top:1px dashed #cbd5e1; padding-top:6px;">💡 ${escapeHTML(p.notes)}</div>` : ''}
            </div>
        `);
        leafletMarkersLayer.addLayer(marker);
    });

    listEl.innerHTML = filtered.length ? filtered.map(p => {
        const lat = p.lat !== undefined ? Number(p.lat) : +(36 - (Number(p.y || 50) * 0.28)).toFixed(4);
        const lng = p.lng !== undefined ? Number(p.lng) : +(68 + (Number(p.x || 50) * 0.30)).toFixed(4);
        const color = PIN_COLORS[p.category] || '#2563eb';
        return `
            <div onclick="window.flyToSavedPin(${lat}, ${lng})" style="cursor:pointer; padding:10px 12px; border-radius:8px; background:var(--bg-alt); border-left:4px solid ${color}; display:flex; justify-content:space-between; align-items:flex-start; gap:10px;">
                <div style="overflow:hidden;">
                    <div style="font-weight:700; font-size:0.9rem; color:var(--text-main);">${blindMapMode ? '🔒 [Click to Zoom & Recall]' : escapeHTML(p.name)} <span style="font-size:0.75rem; color:var(--text-light);">(${escapeHTML(p.region)})</span></div>
                    <div style="font-size:0.78rem; color:var(--text-muted); margin-top:3px;">${blindMapMode ? 'Notes hidden in Blind Recall Mode' : escapeHTML(p.notes)}</div>
                </div>
                <button onclick="event.stopPropagation(); window.deleteMapPin('${escapeHTML(p.id)}')" style="background:none; border:none; color:var(--color-red); cursor:pointer; font-weight:bold;">✕</button>
            </div>
        `;
    }).join('') : `<div class="empty-state" style="padding:15px;">No pins on this map yet. Click anywhere on the Political Map to drop your first pin!</div>`;
};

// ================= QUOTES & CURRENT AFFAIRS VAULT ENGINE =================
window.switchQuotesFlashcardsTab = function(mode, btnEl) {
    if (btnEl) {
        btnEl.parentElement.querySelectorAll('.rev-tab-btn').forEach(b => b.classList.remove('active'));
        btnEl.classList.add('active');
    }
    const quotesSec = document.getElementById('qf-section-quotes');
    const fcSec = document.getElementById('qf-section-flashcards');
    const mapSec = document.getElementById('qf-section-mapping');
    const titleEl = document.getElementById('qf-main-title');
    const subEl = document.getElementById('qf-main-sub');

    if (quotesSec) quotesSec.style.display = (mode === 'quotes') ? 'block' : 'none';
    if (fcSec) fcSec.style.display = (mode === 'flashcards') ? 'block' : 'none';
    if (mapSec) mapSec.style.display = (mode === 'mapping') ? 'block' : 'none';

    if (mode === 'flashcards') {
        if (titleEl) titleEl.textContent = 'Active Recall Flashcards';
        if (subEl) subEl.textContent = 'Memorize Constitutional Articles, Amendments, Cases, and Prelims Traps';
    } else if (mode === 'mapping') {
        if (titleEl) titleEl.textContent = 'Interactive India & World Political Map Pin-Board';
        if (subEl) subEl.textContent = 'Zoom into States, Rivers, Mountain Passes, Minerals & Straits on a Live Political Atlas';
        initLeafletPoliticalMap();
    } else {
        if (titleEl) titleEl.textContent = 'Quotes, Current Affairs & Data Vault';
        if (subEl) subEl.textContent = 'Auto-links Current Affairs, Judgments, Committees & Thinkers directly to your Static Syllabus';
    }
};

window.initQuotesPage = async function() {
    registerPageCleanup(destroyLeafletMap);
    await window.loadSyllabusData?.();
    populateStaticSyllabusLinkDropdown();
    window.renderQuotes();
    window.initFlashcardsPage?.();
};

function populateStaticSyllabusLinkDropdown() {
    const sel = document.getElementById('quote-linked-topic');
    if (!sel) return;
    let html = `<option value="AUTO">⚡ Auto-Detect Best Static Syllabus Topic</option><option value="">None (Do Not Link)</option>`;
    for (const paper in State.syllabusTree) {
        if (paper === 'Current Affairs') continue;
        html += `<optgroup label="${escapeHTML(paper)}">`;
        for (const sub in State.syllabusTree[paper]) {
            State.syllabusTree[paper][sub].topics.forEach(t => {
                html += `<option value="${escapeHTML(t.id)}" data-label="${escapeHTML(`${paper} • ${sub}: ${t.text}`)}">${escapeHTML(sub)} → ${escapeHTML(t.text)}</option>`;
            });
        }
        html += `</optgroup>`;
    }
    sel.innerHTML = html;
}

window.previewAutoLinkedTopics = function() {
    const text = document.getElementById('quote-text')?.value || '';
    const author = document.getElementById('quote-author')?.value || '';
    const hintEl = document.getElementById('ca-autolink-suggestion');
    const sel = document.getElementById('quote-linked-topic');
    if (!hintEl || !sel || sel.value !== 'AUTO') return;

    const matches = autoMatchStaticSyllabusTopics(`${text} ${author}`);
    hintEl.textContent = matches.length > 0 ? `🎯 Detected: ${matches[0].paper} → ${matches[0].topicText}` : '';
};

window.debouncedRenderQuotes = debounce(() => {
    window.renderQuotes();
}, 250);

window.saveQuote = function() {
    const textEl = document.getElementById('quote-text');
    const authorEl = document.getElementById('quote-author');
    const typeEl = document.getElementById('quote-type');
    const tagsEl = document.getElementById('quote-tags');
    const linkSel = document.getElementById('quote-linked-topic');

    const text = textEl?.value.trim() || '';
    const author = authorEl?.value.trim() || '';
    const type = typeEl?.value || 'Quote';
    const tagsRaw = tagsEl?.value.trim() || '';

    if (!text) return alert("Please enter the quote, current affair, thinker concept, or data text.");

    let linkedTopicId = linkSel ? linkSel.value : 'AUTO';
    let linkedTopicLabel = '';

    if (linkedTopicId === 'AUTO') {
        const matches = autoMatchStaticSyllabusTopics(`${text} ${author} ${tagsRaw}`);
        if (matches.length > 0) {
            linkedTopicId = matches[0].topicId;
            linkedTopicLabel = `${matches[0].paper} • ${matches[0].subject}: ${matches[0].topicText}`;
        } else {
            linkedTopicId = '';
        }
    } else if (linkedTopicId && linkSel) {
        const opt = linkSel.options[linkSel.selectedIndex];
        linkedTopicLabel = opt?.getAttribute('data-label') || opt?.textContent || '';
    }

    const tags = tagsRaw ? tagsRaw.split(',').map(t => t.trim()).filter(Boolean) : [];
    const newQuote = {
        id: 'q_' + Date.now(),
        text,
        author,
        type,
        tags,
        linkedTopicId,
        linkedTopicLabel,
        date: getLocalISODate(new Date())
    };

    State.quoteBank.unshift(newQuote);
    localStorage.setItem('upsc_quotes_data', JSON.stringify(State.quoteBank));
    window.pushToCloud?.(true);

    if (textEl) textEl.value = '';
    if (authorEl) authorEl.value = '';
    if (tagsEl) tagsEl.value = '';
    const hintEl = document.getElementById('ca-autolink-suggestion');
    if (hintEl) hintEl.textContent = '';

    window.renderQuotes();
    window.showToast?.(linkedTopicLabel ? `🔗 Saved & Linked to ${linkedTopicLabel}!` : "💬 Saved to Vault!", "success");
};

window.addQuote = window.saveQuote;

window.deleteQuote = function(id) {
    if (!confirm("Delete this entry?")) return;
    State.quoteBank = State.quoteBank.filter(q => q.id !== id);
    localStorage.setItem('upsc_quotes_data', JSON.stringify(State.quoteBank));
    window.pushToCloud?.(true);
    window.renderQuotes();
};

const QUOTE_TYPE_COLORS = {
    'Current Affairs Link': '#f97316',
    'Sociology Thinker': '#ec4899',
    'SC Judgment / Article': '#06b6d4',
    'Committee / 2nd ARC Report': '#14b8a6',
    'Case Study': '#10b981',
    'Fact / Data': '#8b5cf6'
};

window.renderQuotes = function() {
    const container = document.getElementById('quotes-grid');
    if (!container) return;

    const query = (document.getElementById('quote-search')?.value || '').toLowerCase();
    const filtered = State.quoteBank.filter(q => {
        if (!query) return true;
        const searchable = `${q.text} ${q.author || ''} ${(q.tags || []).join(' ')} ${q.type || ''} ${q.linkedTopicLabel || ''}`.toLowerCase();
        return searchable.includes(query);
    });

    container.innerHTML = filtered.length ? filtered.map(q => {
        const tagsHtml = (q.tags || []).map(t => `<span class="quote-tag">${escapeHTML(t)}</span>`).join('');
        const color = QUOTE_TYPE_COLORS[q.type] || '#3b82f6';

        return `
            <div class="quote-card" style="border-left-color: ${color}; margin-bottom: 0;">
                <div class="quote-type-badge" style="background: ${color};">${escapeHTML(q.type)}</div>
                <div class="quote-card-text">"${escapeHTML(q.text)}"</div>
                ${q.author ? `<div class="quote-card-author">- ${escapeHTML(q.author)}</div>` : ''}
                ${q.linkedTopicLabel ? `<div style="margin-top:10px; padding:6px 10px; border-radius:6px; background:var(--bg-alt); border-left:3px solid var(--color-blue); font-size:0.75rem; font-weight:700; color:var(--color-blue);">🔗 Linked Static Topic: ${escapeHTML(q.linkedTopicLabel)}</div>` : ''}
                ${tagsHtml ? `<div class="quote-card-tags">${tagsHtml}</div>` : ''}
                <button class="quote-delete-btn" onclick="window.deleteQuote('${escapeHTML(q.id)}')">Delete</button>
            </div>
        `;
    }).join('') : `<div class="empty-state" style="grid-column: 1 / -1;">No entries found. Add your first quote, current affair, or statistic above!</div>`;
};
