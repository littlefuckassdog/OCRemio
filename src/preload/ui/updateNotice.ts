// "New version" button at the top right of the home page. Opens the release page in the normal browser.
import { ipcRenderer } from "electron";
import { IPC_CHANNELS } from "../../constants";
import { createFeatureLoop } from "./player/featureLoop";

const BUTTON_ID = "enhanced-update-notice";
const STYLE_ID = "enhanced-update-notice-style";
const HOME = /^(#\/?)?(\?.*)?$/;
// controllers/updateController.ts decides when GitHub is really asked
const ASK_MS = 15 * 60_000;

// Next to the bar's buttons without taking up room, so the search bar stays in the middle
const STYLES = `
:has(> #${BUTTON_ID}) { position: relative; }
#${BUTTON_ID} {
    position: absolute;
    top: 50%;
    right: 100%;
    transform: translateY(-50%);
    display: flex;
    align-items: center;
    gap: 0.5rem;
    height: 2.5rem;
    margin-right: 0.5rem;
    padding: 0 1.1rem;
    border-radius: 2rem;
    background: var(--surface-background-color, var(--overlay-color, rgba(255, 255, 255, 0.08)));
    color: var(--foreground-color-primary, var(--primary-foreground-color, #fff));
    font-size: 0.95rem;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
}
#${BUTTON_ID}::before {
    content: "";
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 50%;
    background: var(--accent-color, var(--primary-accent-color, #7b5bf5));
}
#${BUTTON_ID}:hover { background: var(--accent-color, var(--primary-accent-color, #7b5bf5)); }
#${BUTTON_ID}:hover::before { background: currentColor; }
#${BUTTON_ID}:focus-visible { outline: 2px solid var(--accent-color, var(--primary-accent-color, #7b5bf5)); outline-offset: 2px; }
/* no room next to the search bar */
@media (max-width: 1100px) {
    #${BUTTON_ID} { padding: 0 0.8rem; }
    #${BUTTON_ID} .version { display: none; }
}
@media (max-width: 900px) {
    #${BUTTON_ID} { padding: 0 0.8rem; }
    #${BUTTON_ID} > span { display: none; }
}
`;

let version: string | null = null;
let askedAt = 0;

function createButton(): HTMLElement {
    const button = document.createElement("div");
    button.id = BUTTON_ID;
    button.tabIndex = 0;
    button.setAttribute("role", "button");
    const open = () => void ipcRenderer.invoke(IPC_CHANNELS.UPDATE_OPEN);
    button.addEventListener("click", open);
    button.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            open();
        }
    });
    button.innerHTML = `<span>New version<span class="version"></span></span>`;
    return button;
}

function findBar(): Element | null {
    const routes = document.querySelectorAll(".route-container");
    const route = routes[routes.length - 1];
    return route?.querySelector('[class*="board-container"] [class*="horizontal-nav-bar-container"] > [class*="buttons-container"]') ?? null;
}

// React can throw the button away at any time, so this keeps putting it back
function sync(): void {
    if (Date.now() - askedAt > ASK_MS) {
        askedAt = Date.now();
        ipcRenderer.invoke(IPC_CHANNELS.UPDATE_GET).then((found: string | null) => {
            version = found;
            sync();
        }).catch(err => console.error("[Update] no answer:", err));
    }

    const existing = document.getElementById(BUTTON_ID);
    const bar = version && HOME.test(location.hash) ? findBar() : null;
    if (!bar) {
        existing?.remove();
        return;
    }
    if (!document.getElementById(STYLE_ID)) {
        const style = document.createElement("style");
        style.id = STYLE_ID;
        style.textContent = STYLES;
        document.head.appendChild(style);
    }
    const button = existing ?? createButton();
    const label = ` ${version}`;
    const number = button.querySelector(".version")!;
    if (number.textContent !== label) {
        number.textContent = label;
        button.title = `OCRemio ${version} is out. Opens the release page.`;
    }
    if (button.parentElement !== bar) bar.prepend(button);
}

const loop = createFeatureLoop({ isEnabled: () => true, tick: sync, intervalMs: 500 });

export function setupUpdateNotice(): void {
    if (loop.running) return;
    loop.setup();
    window.addEventListener("hashchange", () => setTimeout(sync));
    sync();
}
