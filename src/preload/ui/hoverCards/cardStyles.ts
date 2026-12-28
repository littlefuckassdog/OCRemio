export const CARD_ID = "ocremio-hover-card";

const icon = (paths: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const SPEAKER = '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/>';

export const ICONS = {
    play: icon('<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>'),
    plus: icon('<path d="M12 5v14M5 12h14"/>'),
    check: icon('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
    info: icon('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.3v.01"/>'),
    muted: icon(`${SPEAKER}<path d="m16 9.5 5 5M21 9.5l-5 5"/>`),
    sound: icon(`${SPEAKER}<path d="M15.5 9a4.2 4.2 0 0 1 0 6M18.3 6.5a7.8 7.8 0 0 1 0 11"/>`),
};

// Stremio's colors, so seasonal looks and themes carry over
const ACCENT = "var(--accent-color, var(--primary-accent-color, #7b5bf5))";
const TEXT = "var(--foreground-color-primary, var(--primary-foreground-color, #fff))";
const TEXT_2 = "var(--foreground-color-secondary, rgba(255, 255, 255, 0.65))";
const SURFACE = "var(--surface-background-color, var(--overlay-color, rgba(255, 255, 255, 0.1)))";

export const CARD_STYLES = `
#${CARD_ID} {
    position: fixed;
    /* over the page, under Stremio's own dialogs and messages */
    z-index: 5;
    overflow: hidden;
    border-radius: 14px;
    color: ${TEXT};
    background: var(--modal-background-color, #1b1838);
    box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.11), 0 22px 60px 8px rgba(0, 0, 0, 0.7);
    animation: ohc-open 0.16s ease-out;
}
@keyframes ohc-open { from { opacity: 0; transform: scale(0.94); } }
@media (prefers-reduced-motion: reduce) { #${CARD_ID} { animation: none; } }
#${CARD_ID} svg { display: block; width: 18px; height: 18px; }
#${CARD_ID} button {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 0;
    font: inherit;
    color: inherit;
    cursor: pointer;
}
#${CARD_ID} button:focus-visible { outline: 2px solid ${TEXT}; outline-offset: 2px; }
#${CARD_ID} .ohc-media { position: relative; aspect-ratio: 16 / 9; overflow: hidden; background: #000; cursor: pointer; }
#${CARD_ID} .ohc-picture { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 50% 25%; }
#${CARD_ID} .ohc-video { position: absolute; inset: 0; opacity: 0; transition: opacity 0.35s; }
#${CARD_ID} .ohc-playing .ohc-video { opacity: 1; }
/* clicks go to the card, YouTube shows nothing of its own */
#${CARD_ID} iframe { display: block; width: 100%; height: 100%; border: 0; pointer-events: none; }
#${CARD_ID} .ohc-progress { position: absolute; inset: auto 0 0; height: 3px; background: rgba(255, 255, 255, 0.25); }
#${CARD_ID} .ohc-bar { height: 100%; background: ${ACCENT}; transform: scaleX(0); transform-origin: 0 50%; transition: transform 0.3s linear; }
#${CARD_ID} .ohc-sound { position: absolute; right: 12px; bottom: 14px; width: 32px; height: 32px; border-radius: 50%; color: #fff; background: rgba(12, 11, 17, 0.7); }
#${CARD_ID} .ohc-sound:hover { background: rgba(12, 11, 17, 0.95); }
#${CARD_ID} .ohc-media:not(.ohc-playing) :is(.ohc-sound, .ohc-progress) { display: none; }
#${CARD_ID} .ohc-body { padding: 14px 18px 17px; }
#${CARD_ID} .ohc-title { font-size: 17px; font-weight: 700; line-height: 1.3; }
#${CARD_ID} .ohc-facts { display: flex; flex-wrap: wrap; gap: 2px 14px; margin-top: 5px; font-size: 12.5px; font-weight: 500; color: ${TEXT_2}; }
#${CARD_ID} .ohc-description {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 4;
    overflow: hidden;
    margin-top: 9px;
    font-size: 13px;
    line-height: 1.5;
    opacity: 0.88;
}
#${CARD_ID} .ohc-more { display: none; gap: 3px; margin-top: 10px; font-size: 12.5px; line-height: 1.45; }
#${CARD_ID} .ohc-more b { margin-right: 8px; font-weight: 600; color: ${TEXT_2}; }
#${CARD_ID}.ohc-expanded .ohc-more { display: grid; }
#${CARD_ID}.ohc-expanded .ohc-description { -webkit-line-clamp: 12; }
#${CARD_ID} .ohc-buttons { display: flex; gap: 9px; margin-top: 14px; }
#${CARD_ID} .ohc-play { height: 36px; gap: 7px; padding: 0 20px 0 14px; border-radius: 18px; font-size: 13px; font-weight: 700; color: var(--accent-foreground-color, #fff); background: var(--accent-background-color, ${ACCENT}); }
#${CARD_ID} .ohc-play:hover { filter: brightness(1.12); }
#${CARD_ID} .ohc-play svg { width: 16px; height: 16px; }
#${CARD_ID} .ohc-round { width: 36px; height: 36px; border-radius: 50%; background: ${SURFACE}; }
#${CARD_ID} .ohc-round:hover { background: rgba(255, 255, 255, 0.22); }
`;
