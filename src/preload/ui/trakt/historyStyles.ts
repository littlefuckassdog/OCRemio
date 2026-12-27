// Styles for the History tab. Colours are Stremio's variables with fallbacks.
export const HISTORY_STYLE_ID = "eh-history-style";

export const HISTORY_STYLES = `
/* the Addons page lends us its nav bars, its own content is only hidden */
html.eh-history-route [class*="addons-container"] [class*="nav-content-container"] > :not(.eh-history) {
    display: none !important;
}

.eh-history {
    --eh-fg: var(--foreground-color-primary, var(--primary-foreground-color, #fff));
    --eh-dim: var(--foreground-color-secondary, rgba(255, 255, 255, 0.6));
    --eh-surface: var(--surface-background-color, var(--overlay-color, rgba(255, 255, 255, 0.05)));
    --eh-accent: var(--accent-color, var(--primary-accent-color, #7b5bf5));
    --eh-radius: var(--border-radius, 0.75rem);
    --eh-line: rgba(255, 255, 255, 0.09);
    position: absolute;
    inset: 0;
    overflow-y: auto;
    overflow-x: hidden;
    color: var(--eh-fg);
    overflow-anchor: none;
}
.eh-history * { box-sizing: border-box; }
.eh-history [hidden] { display: none !important; }
.eh-history :focus-visible { outline: 2px solid var(--eh-accent); outline-offset: 2px; }

.eh-page {
    width: 100%;
    max-width: 64rem;
    margin: 0 auto;
    padding: 1.5rem 1.5rem 4rem;
    container-type: inline-size;
}
.eh-head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.75rem;
    margin-bottom: 1.25rem;
}
.eh-title { margin: 0 auto 0 0; font-size: 1.75rem; font-weight: 700; }

.eh-segments {
    display: inline-flex;
    gap: 0.25rem;
    padding: 0.25rem;
    border-radius: 2rem;
    background: var(--eh-surface);
}
.eh-segment, .eh-button {
    border: 0;
    margin: 0;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
    color: var(--eh-fg);
    border-radius: 2rem;
    text-decoration: none;
    transition: background-color 0.15s, color 0.15s;
}
.eh-segment { padding: 0.45rem 1.1rem; background: transparent; color: var(--eh-dim); }
.eh-segment:hover { color: var(--eh-fg); background: var(--eh-surface); }
.eh-segment[aria-checked="true"] { background: var(--eh-accent); color: #fff; }
.eh-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 2.6rem;
    padding: 0.55rem 1.25rem;
    background: var(--eh-surface);
}
.eh-button:hover:not(:disabled) { background: var(--eh-accent); color: #fff; }
.eh-button:disabled { opacity: 0.5; cursor: default; }

.eh-progress {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    margin: 0 0 1rem;
    font-size: 0.9rem;
    color: var(--eh-dim);
}
.eh-spinner {
    width: 0.9rem;
    height: 0.9rem;
    flex: none;
    border-radius: 50%;
    border: 2px solid var(--eh-line);
    border-top-color: var(--eh-accent);
    animation: eh-spin 0.8s linear infinite;
}
@keyframes eh-spin { to { transform: rotate(360deg); } }

.eh-error {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.75rem;
    margin-bottom: 1rem;
    padding: 0.75rem 0.75rem 0.75rem 1.1rem;
    border-radius: var(--eh-radius);
    border: 1px solid rgba(240, 120, 110, 0.45);
    background: rgba(240, 120, 110, 0.08);
}

.eh-summary {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 2.3fr);
    gap: 0.75rem;
    margin-bottom: 0.5rem;
}
.eh-card { border-radius: var(--eh-radius); background: var(--eh-surface); }
.eh-tile {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 0.4rem;
    padding: 1.1rem 1.25rem;
}
.eh-label { font-size: 0.9rem; color: var(--eh-dim); }
.eh-value { font-size: 2.5rem; line-height: 1.1; font-weight: 600; }
.eh-detail { font-size: 0.85rem; color: var(--eh-dim); line-height: 1.4; min-height: 1.2em; }
.eh-counting .eh-value { color: var(--eh-dim); }
.eh-badge {
    align-self: flex-start;
    padding: 0.1rem 0.55rem;
    border-radius: 1rem;
    border: 1px dashed var(--eh-dim);
    font-size: 0.75rem;
    color: var(--eh-dim);
}

.eh-chart { position: relative; padding: 1rem 1.25rem 0.75rem; min-width: 0; }
.eh-chart-head { display: flex; justify-content: space-between; gap: 0.5rem; margin-bottom: 1.35rem; }
.eh-plot {
    position: relative;
    display: flex;
    align-items: stretch;
    height: 6rem;
    border-bottom: 1px solid rgba(255, 255, 255, 0.18);
    border-radius: 2px;
}
.eh-grid {
    position: absolute;
    left: 0;
    right: 0;
    top: 0;
    border-top: 1px solid var(--eh-line);
    pointer-events: none;
}
.eh-grid-label {
    position: absolute;
    right: 0;
    bottom: 100%;
    padding-bottom: 1px;
    font-size: 0.7rem;
    color: var(--eh-dim);
    font-variant-numeric: tabular-nums;
}
.eh-column {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: flex-end;
    justify-content: center;
    padding: 0 1px;
}
.eh-bar { width: 100%; max-width: 24px; border-radius: 4px 4px 0 0; background: var(--eh-accent); }
.eh-column.eh-active { background: rgba(255, 255, 255, 0.07); }
.eh-column.eh-active .eh-bar { filter: brightness(1.3); }
.eh-axis {
    display: flex;
    justify-content: space-between;
    margin-top: 0.35rem;
    font-size: 0.72rem;
    color: var(--eh-dim);
}
.eh-tooltip {
    position: absolute;
    z-index: 2;
    padding: 0.45rem 0.7rem;
    border-radius: 0.5rem;
    background: #24222e;
    border: 1px solid var(--eh-line);
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
    white-space: nowrap;
    pointer-events: none;
    font-size: 0.8rem;
    line-height: 1.45;
}
.eh-tooltip strong { display: block; font-size: 0.95rem; }
.eh-tooltip span { display: block; color: var(--eh-dim); }
.eh-sr {
    position: absolute !important;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
}

.eh-day { margin-top: 1.75rem; }
.eh-day-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 1rem;
    margin: 0 0 0.65rem;
    padding: 0 0.2rem;
}
.eh-day-title { margin: 0; font-size: 1.05rem; font-weight: 700; }
.eh-day-count { font-size: 0.85rem; color: var(--eh-dim); white-space: nowrap; }
.eh-items { display: flex; flex-direction: column; gap: 0.5rem; }

.eh-item { border-radius: var(--eh-radius); background: var(--eh-surface); overflow: hidden; }
.eh-link {
    display: flex;
    align-items: flex-start;
    gap: 1rem;
    padding: 0.65rem 1rem 0.65rem 0.65rem;
    color: inherit;
    text-decoration: none;
    transition: background-color 0.15s;
}
a.eh-link:hover { background: rgba(255, 255, 255, 0.06); }
a.eh-link:focus-visible { outline-offset: -2px; border-radius: var(--eh-radius); }
.eh-poster {
    position: relative;
    flex: none;
    width: 3.25rem;
    height: 4.875rem;
    border-radius: 0.4rem;
    overflow: hidden;
    background: rgba(255, 255, 255, 0.07);
    display: flex;
    align-items: center;
    justify-content: center;
}
.eh-poster svg { width: 1.3rem; height: 1.3rem; opacity: 0.3; fill: currentColor; }
.eh-poster img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.eh-body { flex: 1; min-width: 0; align-self: center; }
.eh-line { display: flex; align-items: baseline; gap: 1rem; }
.eh-name {
    flex: 1;
    min-width: 0;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.eh-sub {
    margin-top: 0.2rem;
    font-size: 0.88rem;
    color: var(--eh-dim);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.eh-time { flex: none; font-size: 0.82rem; color: var(--eh-dim); font-variant-numeric: tabular-nums; }
.eh-episodes { margin: 0.5rem 0 0; padding: 0; list-style: none; }
.eh-episode {
    display: flex;
    align-items: baseline;
    gap: 0.75rem;
    padding: 0.35rem 0;
    border-top: 1px solid var(--eh-line);
    font-size: 0.88rem;
}
.eh-code { flex: none; min-width: 4.25rem; color: var(--eh-dim); font-variant-numeric: tabular-nums; }
.eh-episode .eh-name { font-weight: 400; }
.eh-more {
    display: block;
    width: 100%;
    padding: 0.55rem;
    border: 0;
    border-top: 1px solid var(--eh-line);
    background: transparent;
    color: var(--eh-dim);
    font: inherit;
    font-size: 0.85rem;
    font-weight: 600;
    cursor: pointer;
}
.eh-more:hover { color: var(--eh-fg); background: rgba(255, 255, 255, 0.06); }
.eh-more:focus-visible { outline-offset: -2px; }

.eh-message {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.75rem;
    margin: 0 auto;
    padding: 4rem 1rem;
    max-width: 30rem;
    text-align: center;
    color: var(--eh-dim);
    line-height: 1.5;
}
.eh-message svg { width: 2.75rem; height: 2.75rem; fill: currentColor; opacity: 0.5; }
.eh-message h2 { margin: 0; font-size: 1.25rem; color: var(--eh-fg); }
.eh-message p { margin: 0; }
.eh-message .eh-button { margin-top: 0.5rem; }

.eh-skeleton { height: 6.2rem; margin-top: 0.5rem; animation: eh-pulse 1.4s ease-in-out infinite alternate; }
@keyframes eh-pulse { from { opacity: 0.45; } to { opacity: 1; } }
.eh-sentinel { height: 1px; }

@container (max-width: 46rem) {
    .eh-summary { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
    .eh-chart { grid-column: 1 / -1; }
}
@container (max-width: 30rem) {
    .eh-title { width: 100%; }
    .eh-segment { padding: 0.45rem 0.8rem; }
    .eh-head .eh-button { padding: 0.55rem 1rem; }
    .eh-segments { margin-right: auto; }
    .eh-value { font-size: 2rem; }
}
@media (prefers-reduced-motion: reduce) {
    .eh-spinner, .eh-skeleton { animation: none; }
}
`;
