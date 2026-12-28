// The Downloads button at the bottom left, in Stremio's sidebar. The page is one of our settings
// pages, shown without the settings menu around it.
import { ENHANCED_ROUTE, SELECTORS } from "../../../constants";
import { DOWNLOADS_PAGE_STYLES } from "./downloadsPage";

const ROUTE = `${ENHANCED_ROUTE}/downloads`;
const OPEN = "data-enhanced-downloads-page"; // on the html element
const MARK = "data-enhanced-downloads-nav";
const OUTLINE = "data-enhanced-settings-outline";
const NAV = 'nav[class*="vertical-nav-bar"]';
const SETTINGS = 'a[href="#/settings"]';
const PAGE = '[class*="settings-container"]';
const LABEL = "Downloads";

const ICON = '<path d="M256 64v256m0 0 96-96m-96 96-96-96M80 320v80a48 48 0 0 0 48 48h256a48 48 0 0 0 48-48v-80" style="stroke: currentcolor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 32; fill: none;"></path>';

// To Stremio the page is its settings page, so it marks that button. Which one looks selected is all
// done here: these rules apply before anything is painted, so nothing flashes or moves.
const STYLES = `
[${OPEN}] ${SELECTORS.NAV_MENU}, [${OPEN}] ${SELECTORS.SETTINGS_PANE} > :not(.enhanced-page-container),
[${OPEN}] #enhanced > :is(.enhanced-head, .enhanced-back-link) { display: none !important; }
[${OPEN}] :is(.enhanced-page-container, #enhanced, #enhanced > .enhanced-category) { width: 100%; max-width: 80rem !important; }
[${MARK}] { display: flex !important; margin-top: auto; } /* Stremio hides the last button when there is little room */
[${MARK}] [class*="label"] { padding: 0 !important; }  /* the word just fits */
[${OPEN}] [${MARK}] :is(svg, [class*="label"]) { opacity: 1 !important; color: var(--accent-background-color) !important; }
[${OPEN}] ${NAV} ${SETTINGS} svg { opacity: 0.35 !important; color: var(--foreground-color-primary) !important; }
[${OPEN}] ${NAV} ${SETTINGS}:not(:hover, :focus-visible) [class*="label"] { opacity: 0 !important; }
[${OPEN}] ${NAV} ${SETTINGS} [class*="label"] { color: var(--foreground-color-primary) !important; }
[${OUTLINE}], [${OPEN}] ${NAV} ${SETTINGS}:has([${OUTLINE}]) svg:not([${OUTLINE}]) { display: none; }
[${OPEN}] [${OUTLINE}] { display: block; }
@media only screen and (max-width: 640px) { [${MARK}] { margin: 0; } }
`;

// Stremio fills the icon of the open page. This is how the settings one looks when it isn't.
let outline: SVGElement | null = null;

function addTo(nav: Element): void {
    const settings = nav.querySelector<HTMLElement>(`:scope > ${SETTINGS}`);
    if (!settings) return;
    if (!outline && !settings.classList.contains("selected")) {
        outline = settings.querySelector("svg")?.cloneNode(true) as SVGElement ?? null;
        outline?.setAttribute(OUTLINE, "");
    }
    if (outline && !settings.querySelector(`[${OUTLINE}]`)) settings.querySelector("svg")?.before(outline.cloneNode(true));
    if (nav.querySelector(`[${MARK}]`)) return;

    const link = settings.cloneNode(true) as HTMLAnchorElement;
    link.setAttribute(MARK, "");
    link.classList.remove("selected");
    link.querySelector(`[${OUTLINE}]`)?.remove();
    link.title = LABEL;
    link.href = ROUTE;
    const icon = link.querySelector("svg");
    if (icon) {
        icon.setAttribute("viewBox", "0 0 512 512");
        icon.innerHTML = ICON;
    }
    const label = link.querySelector('[class*="label"]');
    if (label) label.textContent = LABEL;
    nav.append(link);
    // Stremio does nothing when it's on its settings page already
    settings.addEventListener("click", (e) => {
        if (location.hash !== ROUTE) return;
        e.preventDefault();
        e.stopPropagation();
        location.hash = "#/settings";
    });
}

function update(): void {
    // Stremio takes a picture of the old page for its fade after the address changed. So this starts when
    // the settings page is there, and lasts until the next page has replaced it.
    const root = document.documentElement;
    const open = !!document.querySelector(PAGE) && (location.hash === ROUTE || (root.hasAttribute(OPEN) && !location.hash.startsWith("#/settings")));
    if (root.hasAttribute(OPEN) !== open) root.toggleAttribute(OPEN, open);
    for (const nav of document.querySelectorAll(NAV)) {
        addTo(nav);
        const link = nav.querySelector(`[${MARK}]`);
        if (open) link?.setAttribute("aria-current", "page");
        else link?.removeAttribute("aria-current");
    }
}

export function setupDownloadsNav(): void {
    const style = document.createElement("style");
    style.textContent = STYLES + DOWNLOADS_PAGE_STYLES;
    document.head.append(style);
    window.addEventListener("hashchange", update);
    // Every page has its own sidebar, drawn when it first opens. The button is added before the screen is painted.
    new MutationObserver(() => {
        if (!location.hash.startsWith("#/player")) update();
    }).observe(document.body, { childList: true, subtree: true });
    update();
}
