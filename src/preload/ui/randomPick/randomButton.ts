// "Choose Random" button in the library toolbar, left of "Import to Trakt"
import { createFeatureLoop } from "../player/featureLoop";
import { filterFromHash } from "./caseData";
import { openCase } from "./caseView";

const BUTTON_ID = "enhanced-random-pick";
const IMPORT_ID = "enhanced-trakt-import";
const STYLE_ID = "enhanced-random-pick-style";

const STYLES = `
#${BUTTON_ID} {
    flex: none;
    display: flex;
    align-items: center;
    height: 2.75rem;
    margin-left: auto;
    padding: 0 1.5rem;
    border-radius: 2rem;
    background: var(--surface-background-color, var(--overlay-color, rgba(255, 255, 255, 0.08)));
    color: var(--foreground-color-primary, var(--primary-foreground-color, #fff));
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
}
#${BUTTON_ID}:hover { background: var(--accent-color, var(--primary-accent-color, #7b5bf5)); }
#${BUTTON_ID}:focus-visible { outline: 2px solid var(--accent-color, var(--primary-accent-color, #7b5bf5)); outline-offset: 2px; }
#${BUTTON_ID} + #${IMPORT_ID} { margin-left: 0.75rem; }
`;

function open(button: HTMLElement): void {
    openCase(filterFromHash(location.hash) ?? "both", button);
}

function createButton(): HTMLElement {
    const button = document.createElement("div");
    button.id = BUTTON_ID;
    button.tabIndex = 0;
    button.setAttribute("role", "button");
    button.title = "Let a case opening choose what to watch from your library";
    button.textContent = "Choose Random";
    button.addEventListener("click", () => open(button));
    button.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            open(button);
        }
    });
    return button;
}

// the toolbar of the visible library page, not there when logged out
function findToolbar(): Element | null {
    const routes = document.querySelectorAll(".route-container");
    const route = routes[routes.length - 1];
    return route?.querySelector('[class*="library-content-"] > [class*="selectable-inputs-container-"]') ?? null;
}

// React can throw the button away at any time, so this keeps putting it back
function sync(): void {
    const existing = document.getElementById(BUTTON_ID);
    const toolbar = filterFromHash(location.hash) ? findToolbar() : null;
    const importButton = document.getElementById(IMPORT_ID);
    const before = importButton?.parentElement === toolbar ? importButton : null;
    if (existing && existing.parentElement === toolbar && (!before || existing.nextElementSibling === before)) return;
    if (!toolbar) {
        existing?.remove();
        return;
    }

    if (!document.getElementById(STYLE_ID)) {
        const style = document.createElement("style");
        style.id = STYLE_ID;
        style.textContent = STYLES;
        document.head.appendChild(style);
    }
    toolbar.insertBefore(existing ?? createButton(), before);
}

const loop = createFeatureLoop({ isEnabled: () => true, tick: sync, intervalMs: 500 });

export function setupRandomPick(): void {
    if (loop.running) return;
    loop.setup();
    window.addEventListener("hashchange", () => setTimeout(sync));
    sync();
}
