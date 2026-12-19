// js/flashcards.js
import { State } from './state.js';
import { getLocalISODate, escapeHTML } from './utils.js';

let currentDeck = [];
let currentCardIndex = 0;

window.initFlashcardsPage = async function() {
    await window.loadSyllabusData?.();

    const createCat = document.getElementById('fc-create-cat');
    const filterCat = document.getElementById('fc-filter-cat');
    if (!createCat || !filterCat) return;

    let optionsHtml = '';
    for (const paper in State.syllabusTree) {
        optionsHtml += `<option disabled style="font-weight:bold; background:var(--bg-alt); color:var(--text-main);">== ${escapeHTML(paper)} ==</option>`;
        for (const sub in State.syllabusTree[paper]) {
            optionsHtml += `<option value="${escapeHTML(sub)}">&nbsp;&nbsp;↳ ${escapeHTML(sub)}</option>`;
        }
    }

    createCat.innerHTML = '<option value="General">General / Other</option>' + optionsHtml;
    filterCat.innerHTML = '<option value="all">All Subjects</option><option value="General">General / Other</option>' + optionsHtml;

    window.loadFlashcardDeck();
};

window.loadFlashcardDeck = function() {
    const catFilter = document.getElementById('fc-filter-cat')?.value || 'all';
    currentDeck = (State.flashcardData || []).filter(fc => catFilter === 'all' || fc.category === catFilter);
    currentCardIndex = 0;
    renderActive3DCard();
};

function renderActive3DCard() {
    const cardEl = document.getElementById('fc-active-card');
    const catBadge = document.getElementById('fc-current-cat');
    const frontEl = document.getElementById('fc-front-text');
    const backEl = document.getElementById('fc-back-text');
    const counterEl = document.getElementById('fc-counter');
    if (!cardEl || !frontEl || !backEl || !counterEl) return;

    cardEl.classList.remove('is-flipped');

    if (currentDeck.length === 0) {
        if (catBadge) catBadge.textContent = 'Empty Deck';
        frontEl.textContent = 'No cards in this deck yet!';
        backEl.textContent = 'Create a card on the left to begin studying.';
        counterEl.textContent = '0 / 0';
        return;
    }

    if (currentCardIndex >= currentDeck.length) currentCardIndex = 0;
    if (currentCardIndex < 0) currentCardIndex = currentDeck.length - 1;

    const currentCard = currentDeck[currentCardIndex];
    if (catBadge) catBadge.textContent = currentCard.category || 'General';
    frontEl.textContent = currentCard.front;
    backEl.innerHTML = escapeHTML(currentCard.back || '').replace(/\n/g, '<br>');
    counterEl.textContent = `${currentCardIndex + 1} / ${currentDeck.length}`;
}

window.flipFlashcard = function() {
    const cardEl = document.getElementById('fc-active-card');
    if (cardEl && currentDeck.length > 0) cardEl.classList.toggle('is-flipped');
};

window.nextFlashcard = function() {
    if (currentDeck.length === 0) return;
    currentCardIndex = (currentCardIndex + 1) % currentDeck.length;
    renderActive3DCard();
};

window.prevFlashcard = function() {
    if (currentDeck.length === 0) return;
    currentCardIndex = (currentCardIndex - 1 + currentDeck.length) % currentDeck.length;
    renderActive3DCard();
};

window.addFlashcard = function() {
    const frontInp = document.getElementById('fc-front-input');
    const backInp = document.getElementById('fc-back-input');
    const catSel = document.getElementById('fc-create-cat');

    const frontText = frontInp?.value.trim() || '';
    const backText = backInp?.value.trim() || '';
    const category = catSel?.value || 'General';

    if (!frontText || !backText) {
        return alert("Both Front and Back of the flashcard must be filled.");
    }

    State.flashcardData.unshift({
        id: 'fc_' + Date.now(),
        front: frontText,
        back: backText,
        category,
        date: getLocalISODate(new Date())
    });

    localStorage.setItem('upsc_flashcards_data', JSON.stringify(State.flashcardData));
    window.pushToCloud?.(true);

    if (frontInp) frontInp.value = '';
    if (backInp) backInp.value = '';

    window.loadFlashcardDeck();
    window.showToast?.("🗂️ Flashcard Added!", "success");
};

window.deleteCurrentFlashcard = function() {
    if (currentDeck.length === 0) return;
    if (!confirm("Delete this flashcard permanently?")) return;

    const targetId = currentDeck[currentCardIndex].id;
    State.flashcardData = State.flashcardData.filter(fc => fc.id !== targetId);
    localStorage.setItem('upsc_flashcards_data', JSON.stringify(State.flashcardData));
    window.pushToCloud?.(true);

    window.loadFlashcardDeck();
    window.showToast?.("🗑️ Flashcard Deleted", "info");
};
