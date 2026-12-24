/**
 * Suggests a business category from the owner's own words (pure, no AI, no network).
 * Categories and keywords live in business-categories.json so they can be added without a code change.
 *
 * The result is a suggestion. The owner confirms it, and the confirmed id is what the app keeps.
 */
const CATALOG = require('./business-categories.json');

const FALLBACK = 'general_small_business';
const ids = () => CATALOG.categories.map((c) => c.id);

/** Lower-case words with punctuation removed, padded so phrases match whole words only */
function normalize(text) {
    return ` ${String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
}

/**
 * Scores each category by the keywords found in the description. A longer phrase is a stronger signal than a single word.
 * Returns { suggestions: [{ id, label, matched, score }], fallback, needsReview }, best first, at most three.
 */
function suggestCategories(description) {
    const text = normalize(description);
    if (text.trim() === '') return { suggestions: [], fallback: FALLBACK, needsReview: true };
    const scored = [];
    for (const c of CATALOG.categories) {
        if (c.id === FALLBACK) continue;
        const matched = [];
        let score = 0;
        for (const kw of c.keywords) {
            const k = normalize(kw);
            if (text.includes(k)) { matched.push(kw); score += kw.trim().split(/\s+/).length + 1; }
        }
        if (matched.length) scored.push({ id: c.id, label: c.label, matched, score });
    }
    scored.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
    const top = scored.slice(0, 3);
    return { suggestions: top, fallback: FALLBACK, needsReview: top.length === 0 || top.length > 1 && top[0].score === top[1].score };
}

/** Is this id a category the app knows? Used to check the owner's confirmed choice. */
const isKnownCategory = (id) => ids().includes(id);

const labelFor = (id) => (CATALOG.categories.find((c) => c.id === id) || {}).label || null;

module.exports = { suggestCategories, isKnownCategory, labelFor, FALLBACK, categoryIds: ids };
