// "Import to Trakt" button in the library toolbar: copies the library's movies to the watchlist
import type { TraktImportItem, TraktImportProgress, TraktImportResult } from "../../../interfaces/TraktTypes";
import { showRichAlert } from "../../../components/alert-modal/alertModal";
import { escapeHtml } from "../../../utils/escapeHtml";
import Helpers from "../../../utils/Helpers";
import { traktAPI } from "../../api/trakt";
import { isInLibrary, readLibrary } from "../libraryItems";
import { createFeatureLoop } from "../player/featureLoop";

const BUTTON_ID = "enhanced-trakt-import";
const STYLE_ID = "enhanced-trakt-import-style";
// all types or movies, Stremio adds ?sort=
const ROUTE = /^#\/library(\/movie)?(\?.*)?$/;
const SETTINGS_HASH = "#/settings/enhanced/features";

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
#${BUTTON_ID}[aria-disabled="true"] { opacity: 0.6; cursor: wait; background: var(--surface-background-color, var(--overlay-color, rgba(255, 255, 255, 0.08))); }
`;

let running = false;
let progress: TraktImportProgress | null = null;

function render(button = document.getElementById(BUTTON_ID)): void {
    if (!button) return;
    let label = "Import to Trakt";
    if (running) label = progress?.total ? `Importing ${progress.done} / ${progress.total}` : "Importing...";
    if (button.textContent !== label) button.textContent = label;
    button.setAttribute("aria-disabled", String(running));
}

function libraryMovies(): TraktImportItem[] {
    return [...readLibrary().values()]
        .filter(item => isInLibrary(item) && item.type === "movie")
        .map(item => ({
            id: item._id,
            name: item.name,
            addedAt: Date.parse(item._ctime || item._mtime || "") || 0,
        }));
}

function nameList(title: string, names: string[]): string {
    if (!names.length) return "";
    const items = names.map(name => `<li>${escapeHtml(String(name))}</li>`).join("");
    return `<details style="margin-top: 0.75rem;">
        <summary style="cursor: pointer;">${title} (${names.length})</summary>
        <ul style="max-height: 12rem; overflow-y: auto; margin: 0.5rem 0 0; padding-left: 1.5rem;">${items}</ul>
    </details>`;
}

function showResult(result: TraktImportResult): void {
    const counts: [string, number][] = [
        ["Added", result.added],
        ["Already there", result.existing],
        ["Not matched", result.notMatched.length],
        ["Left out", result.leftOut.length],
    ];
    const error = result.error ? `<div style="margin-bottom: 0.75rem; color: #ffd166;">${escapeHtml(result.error.message)}</div>` : "";
    const rows = counts.map(([label, count]) => `<div>${label}: <b>${count}</b></div>`).join("");
    void showRichAlert(result.error ? "warning" : "info", "Import to Trakt",
        error + rows + nameList("Not matched", result.notMatched) + nameList("Left out", result.leftOut));
}

async function runImport(): Promise<void> {
    if (running) return;
    running = true;
    progress = null;
    render();
    let stopListening: (() => void) | null = null;
    try {
        if (!(await traktAPI.getStatus()).connected) {
            Helpers.createToast("trakt-connect-first", "Import to Trakt", "Connect your Trakt account first.", "info", 5000);
            location.hash = SETTINGS_HASH;
            return;
        }
        stopListening = traktAPI.onImportProgress(next => {
            progress = next;
            render();
        });
        // asks for confirmation first, null when that was cancelled
        const result = await traktAPI.importMovies(libraryMovies());
        if (result) showResult(result);
    } catch (err) {
        console.error("Trakt import failed", err);
        Helpers.createToast("trakt-import-failed", "Import to Trakt", "The import didn't work. Try again.", "fail", 5000);
    } finally {
        stopListening?.();
        running = false;
        render();
    }
}

function createButton(): HTMLElement {
    const button = document.createElement("div");
    button.id = BUTTON_ID;
    button.tabIndex = 0;
    button.setAttribute("role", "button");
    button.title = "Copy the movies in your library to your Trakt watchlist";
    button.addEventListener("click", () => void runImport());
    button.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            void runImport();
        }
    });
    render(button);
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
    const toolbar = ROUTE.test(location.hash) ? findToolbar() : null;
    if (existing && existing.parentElement === toolbar) return;
    existing?.remove();
    if (!toolbar) return;

    if (!document.getElementById(STYLE_ID)) {
        const style = document.createElement("style");
        style.id = STYLE_ID;
        style.textContent = STYLES;
        document.head.appendChild(style);
    }
    toolbar.appendChild(createButton());
}

const loop = createFeatureLoop({ isEnabled: () => true, tick: sync, intervalMs: 500 });

export function setupTraktImport(): void {
    if (loop.running) return;
    loop.setup();
    window.addEventListener("hashchange", () => setTimeout(sync));
    sync();
}
