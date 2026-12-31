export const PANEL_ID = "ocremio-search-suggestions";
// set on Stremio's search bar while its own menu has to stay away
export const TAKEN_OVER = "data-ocremio-suggest";

const TEXT = "var(--foreground-color-primary, var(--primary-foreground-color, #fff))";

export const SUGGEST_STYLES = `
[${TAKEN_OVER}] > [class*="menu-container-"] { display: none !important; }
#${PANEL_ID} {
    position: absolute;
    top: calc(100% + 0.4rem);
    left: 0;
    z-index: 10;
    box-sizing: border-box;
    width: 100%;
    max-height: calc(100vh - 6rem);
    padding: 0.5rem;
    overflow-y: auto;
    border-radius: var(--border-radius, 0.75rem);
    color: ${TEXT};
    background: var(--modal-background-color, #1b1838);
    box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.08), 0 1.2rem 3rem rgba(0, 0, 0, 0.55);
}
#${PANEL_ID}[hidden] { display: none; }
#${PANEL_ID} .oss-row {
    display: flex;
    align-items: center;
    gap: 0.9rem;
    padding: 0.4rem 0.6rem;
    border-radius: calc(var(--border-radius, 0.75rem) - 0.2rem);
    color: inherit;
    text-decoration: none;
    cursor: pointer;
}
#${PANEL_ID} .oss-row:hover { background: rgba(255, 255, 255, 0.06); }
#${PANEL_ID} .oss-row[aria-selected="true"], #${PANEL_ID} .oss-row:focus-visible { background: rgba(255, 255, 255, 0.13); outline: none; }
#${PANEL_ID} .oss-poster {
    flex: none;
    width: 2.2rem;
    height: 3.3rem;
    overflow: hidden;
    border-radius: 0.3rem;
    background: rgba(255, 255, 255, 0.08);
}
#${PANEL_ID} .oss-poster img { display: block; width: 100%; height: 100%; object-fit: cover; }
#${PANEL_ID} .oss-text { min-width: 0; }
#${PANEL_ID} .oss-name { overflow: hidden; font-size: 1.05rem; font-weight: 500; white-space: nowrap; text-overflow: ellipsis; }
#${PANEL_ID} .oss-facts { margin-top: 0.2rem; font-size: 0.9rem; opacity: 0.6; }
#${PANEL_ID} .oss-empty { padding: 0.7rem; font-size: 1rem; opacity: 0.7; }
`;
