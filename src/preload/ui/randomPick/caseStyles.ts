// Styles for the case opening. Colours are Stremio's variables with fallbacks.
export const CASE_STYLE_ID = "enhanced-case-style";

export const CASE_STYLES = `
.erp-case {
    --erp-fg: var(--foreground-color-primary, var(--primary-foreground-color, #fff));
    --erp-dim: rgba(255, 255, 255, 0.62);
    --erp-surface: rgba(255, 255, 255, 0.08);
    --erp-accent: var(--accent-color, var(--primary-accent-color, #7b5bf5));
    /* one poster with its gap. everything on the strip is measured in these */
    --erp-step: clamp(7rem, calc(30vh / var(--interface-scale, 1)), 22rem);
    position: fixed;
    inset: 0;
    z-index: 999999;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: clamp(0.75rem, 3vh, 2rem);
    overflow: hidden;
    color: var(--erp-fg);
    background: rgba(8, 7, 18, 0.975);
    animation: erp-in 0.2s ease-out;
}
/* Stremio clips everything by default, that would cut off the glow and the arrows */
.erp-case, .erp-case * { box-sizing: border-box; }
.erp-case *, .erp-case *::before, .erp-case *::after { overflow: visible; }
.erp-case [hidden] { display: none !important; }
.erp-case :focus-visible { outline: 2px solid var(--erp-fg); outline-offset: 3px; }
@keyframes erp-in { from { opacity: 0; } }

.erp-head {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1rem;
}
.erp-heading { margin: 0; font-size: 1.75rem; font-weight: 700; }
.erp-filters {
    display: inline-flex;
    gap: 0.25rem;
    padding: 0.25rem;
    border-radius: 2rem;
    background: var(--erp-surface);
    transition: opacity 0.2s;
}
.erp-case button {
    border: 0;
    margin: 0;
    font: inherit;
    font-weight: 600;
    color: var(--erp-fg);
    cursor: pointer;
}
.erp-case button.erp-filter { padding: 0.5rem 1.2rem; border-radius: 2rem; background: transparent; color: var(--erp-dim); }
.erp-case button.erp-filter:hover { color: var(--erp-fg); }
.erp-case button.erp-filter[aria-checked="true"] { background: var(--erp-accent); color: #fff; }
.erp-count { margin-left: 0.45rem; font-weight: 400; opacity: 0.75; }
.erp-spinning .erp-filters { opacity: 0.4; pointer-events: none; }

.erp-corner { position: absolute; top: 2.75rem; right: 1.5rem; display: flex; gap: 0.5rem; }
.erp-case button.erp-round {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 2.75rem;
    height: 2.75rem;
    border-radius: 50%;
    background: var(--erp-surface);
}
.erp-case button.erp-round:hover { background: rgba(255, 255, 255, 0.18); }
.erp-round svg { width: 1.35rem; height: 1.35rem; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }

.erp-window {
    position: relative;
    flex: none;
    width: 100%;
    max-width: 130rem;
    /* a 2:3 poster, and room for the winner to grow */
    height: calc(var(--erp-step) * 1.72);
}
.erp-mask {
    position: absolute;
    /* taller than the window, so the winner's glow isn't cut off */
    inset: -5rem 0;
    pointer-events: none;
    overflow: hidden;
    -webkit-mask-image: linear-gradient(90deg, transparent, #000 18%, #000 82%, transparent);
    mask-image: linear-gradient(90deg, transparent, #000 18%, #000 82%, transparent);
}
.erp-strip {
    position: absolute;
    top: 5rem;
    bottom: 5rem;
    left: 50%;
    display: flex;
    align-items: center;
    will-change: transform;
}
.erp-cell {
    flex: none;
    width: var(--erp-step);
    padding: 0 calc(var(--erp-step) * 0.035);
    transition: opacity 0.35s, transform 0.45s cubic-bezier(0.3, 1.5, 0.5, 1);
}
.erp-poster {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    aspect-ratio: 2 / 3;
    overflow: hidden;
    padding: 0.75rem;
    border-radius: var(--border-radius, 0.75rem);
    background: #221f3b;
    text-align: center;
    font-weight: 600;
    line-height: 1.3;
    overflow-wrap: anywhere;
}
.erp-poster img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }

.erp-marker {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 50%;
    width: 3px;
    margin-left: -1.5px;
    background: var(--erp-accent);
    box-shadow: 0 0 1rem var(--erp-accent);
    transition: opacity 0.3s;
    pointer-events: none;
}
.erp-marker::before, .erp-marker::after {
    content: "";
    position: absolute;
    left: 50%;
    border: 0.7rem solid transparent;
    transform: translateX(-50%);
}
.erp-marker::before { top: 0; border-top-color: var(--erp-accent); border-bottom-width: 0; }
.erp-marker::after { bottom: 0; border-bottom-color: var(--erp-accent); border-top-width: 0; }

.erp-empty .erp-window { display: none; }
.erp-done .erp-marker { opacity: 0; }
.erp-done .erp-cell { opacity: 0.22; }
.erp-done .erp-cell.erp-winner { opacity: 1; transform: scale(1.12); cursor: pointer; pointer-events: auto; }
.erp-done .erp-winner .erp-poster { box-shadow: 0 0 0 3px var(--erp-accent), 0 0 4rem var(--erp-accent); }

.erp-foot {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1.25rem;
    padding: 0 1.5rem;
    text-align: center;
}
.erp-status { min-height: 2.6rem; max-width: 50rem; font-size: 1.1rem; line-height: 1.3; color: var(--erp-dim); }
.erp-done .erp-status { font-size: 1.9rem; font-weight: 700; color: var(--erp-fg); }
.erp-actions { display: flex; justify-content: center; flex-wrap: wrap; gap: 0.75rem; min-height: 3.1rem; }
.erp-case button.erp-action { min-width: 10rem; min-height: 3.1rem; padding: 0.6rem 1.75rem; border-radius: 2rem; background: var(--erp-surface); }
.erp-case button.erp-action:hover { background: rgba(255, 255, 255, 0.18); }
.erp-case button.erp-primary { background: var(--erp-accent); color: #fff; }
.erp-case button.erp-primary:hover { background: var(--erp-accent); filter: brightness(1.15); }
`;
