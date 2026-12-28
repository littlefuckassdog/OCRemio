// The History tab: a button in Stremio's sidebar and a dashboard of the Trakt history.
//
// Stremio has no route we could add, so the tab is the Addons page with a marker in the address.
// That keeps the nav bars, and the Addons content is hidden by CSS while the marker is there.
import { STORAGE_KEYS } from "../../../constants";
import type { TraktHistoryEntry, TraktHistoryPage, TraktStatus } from "../../../interfaces/TraktTypes";
import { traktAPI } from "../../api/trakt";
import { createFeatureLoop } from "../player/featureLoop";
import type { HistoryFilter } from "./historyData";
import { HISTORY_STYLE_ID, HISTORY_STYLES } from "./historyStyles";
import { CLOCK_ICON, createHistoryView } from "./historyView";
import type { HistoryView, HistoryViewState } from "./historyView";

const ROUTE = "#/addons?enhanced=history";
const PAGE = '[class*="addons-container"]';
const TAB = "data-eh-history-tab";
const UNSELECTED = "data-eh-unselected";
const ROUTE_CLASS = "eh-history-route";
const OUTLINE = "data-eh-outline";
// coming back within this time doesn't ask Trakt again
const RECHECK_MS = 15_000;
const DRAW_MS = 250;
// how long after opening the tab Stremio may still put the focus on Addons
const ARRIVE_MS = 400;

const state: HistoryViewState = { connected: null, message: null, entries: [], complete: false, loading: false, progress: null, error: null };

let view: HistoryView | null = null;
let username: string | null = null;
// answers that belong to an earlier account are dropped
let account = 0;
let loadId = 0;
let oldestLoadId = 0;
let partial: TraktHistoryEntry[] = [];
let checkedAt = 0;
let drawTimer: ReturnType<typeof setTimeout> | null = null;
let selectedClass = "selected";
let active = false;
// still on screen: Stremio takes a moment to draw the next page after the address changed
let shown = false;
let arrivedAt = 0;
// Stremio's Addons icon as it looks when the page isn't open
let addonsOutline: SVGElement | null = null;

const onRoute = () => location.hash === ROUTE;

function draw(): void {
    if (drawTimer) clearTimeout(drawTimer);
    drawTimer = null;
    if (active) view?.update(state);
}

// pages come in fast, one redraw for several of them is enough
function drawSoon(): void {
    drawTimer ??= setTimeout(draw, DRAW_MS);
}

function forget(): void {
    account++;
    oldestLoadId = loadId + 1;
    partial = [];
    checkedAt = 0;
    Object.assign(state, { entries: [], complete: false, loading: false, progress: null, error: null });
    view?.reset();
}

function applyStatus(status: TraktStatus): void {
    const otherAccount = !!username && !!status.username && status.username !== username;
    if ((state.connected && !status.connected) || otherAccount) forget();
    const connectedNow = status.connected && state.connected !== true;
    state.connected = status.connected;
    state.message = status.message;
    username = status.connected ? status.username ?? username : null;
    draw();
    if (active && (connectedNow || otherAccount) && status.connected) void load(false);
}

async function load(refresh: boolean): Promise<void> {
    if (state.loading || !state.connected) return;
    const mine = account;
    state.loading = true;
    state.progress = null;
    state.error = null;
    partial = [];
    draw();
    try {
        const result = await traktAPI.loadHistory(refresh);
        if (mine !== account) return;
        if (result.ok) {
            state.entries = result.entries;
            state.complete = true;
            checkedAt = Date.now();
        } else if (result.error.code !== "cancelled") {
            state.error = result.error;
        }
    } catch (err) {
        if (mine !== account) return;
        console.error("[History] loading failed:", err);
        state.error = { code: "failed", message: "Couldn't load your history." };
    }
    state.loading = false;
    state.progress = null;
    partial = [];
    draw();
}

function onPage(page: TraktHistoryPage): void {
    if (!state.loading || page.loadId < oldestLoadId || page.loadId < loadId) return;
    if (page.loadId > loadId) {
        loadId = page.loadId;
        partial = [];
    }
    partial = partial.concat(page.entries);
    state.progress = { loaded: page.loaded, total: page.total };
    // during an update the old complete list stays until the new one is whole
    if (!state.complete) state.entries = partial;
    drawSoon();
}

function open(): void {
    if (state.connected === null) {
        traktAPI.getStatus().then(applyStatus).catch(err => {
            console.error("[History] no Trakt status:", err);
            state.connected = false;
            draw();
        });
    } else if (Date.now() - checkedAt > RECHECK_MS) {
        void load(false);
    }
}

// --- sidebar ---

function createTab(library: HTMLAnchorElement): HTMLAnchorElement {
    const tab = library.cloneNode(true) as HTMLAnchorElement;
    tab.setAttribute(TAB, "");
    tab.setAttribute("href", ROUTE);
    tab.setAttribute("title", "History");
    tab.removeAttribute("id");
    tab.removeAttribute("aria-current");
    for (const name of [...tab.classList]) if (name === "selected" || name.startsWith("selected-")) tab.classList.remove(name);

    const label = tab.querySelector('[class*="label"]');
    if (label) label.textContent = "History";
    const svg = tab.querySelector("svg");
    if (svg) {
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", CLOCK_ICON);
        path.setAttribute("fill", "currentColor");
        svg.setAttribute("viewBox", "0 0 512 512");
        svg.replaceChildren(path);
    }
    return tab;
}

const selectedName = (element: Element) => [...element.classList].find(name => name === "selected" || name.startsWith("selected-"));

// Stremio draws an open page's tab with a filled icon. On History that would leave Addons looking half open.
// Its own icon is only hidden, not changed: Stremio keeps drawing into it.
function syncAddonsIcon(addons: Element, onHistory: boolean): void {
    const icon = addons.querySelector<SVGElement>(`svg:not([${OUTLINE}])`);
    const stand = addons.querySelector(`[${OUTLINE}]`);
    if (!icon) return;
    if (!onHistory) {
        stand?.remove();
        icon.style.display = "";
        if (!selectedName(addons)) addonsOutline = icon.cloneNode(true) as SVGElement;
    } else if (addonsOutline && !stand) {
        const copy = addonsOutline.cloneNode(true) as SVGElement;
        copy.setAttribute(OUTLINE, "");
        icon.before(copy);
        icon.style.display = "none";
    }
}

function syncTabs(): void {
    for (const nav of document.querySelectorAll('nav[class*="vertical-nav-bar"]')) {
        const library = nav.querySelector<HTMLAnchorElement>(`a[href^="#/library"]:not([${TAB}])`);
        if (!library) continue;
        let tab = nav.querySelector(`[${TAB}]`);
        if (!tab) {
            tab = createTab(library);
            library.after(tab);
        }

        const addons = nav.querySelector(`a[href^="#/addons"]:not([${TAB}])`);
        // every page has a sidebar of its own, only the one of this page has History open
        const selected = shown && !!nav.closest(PAGE);
        if (selected) {
            const name = addons && selectedName(addons);
            if (addons && name) {
                selectedClass = name;
                addons.classList.remove(name);
                addons.setAttribute(UNSELECTED, name);
            }
            // Stremio focuses the tab of a page it opens, for the keyboard that has to be ours
            if (addons && document.activeElement === addons && Date.now() - arrivedAt < ARRIVE_MS) {
                (tab as HTMLElement).focus({ preventScroll: true });
            }
        } else if (addons?.hasAttribute(UNSELECTED)) {
            addons.classList.add(addons.getAttribute(UNSELECTED)!);
            addons.removeAttribute(UNSELECTED);
        }
        if (addons) syncAddonsIcon(addons, selected);
        tab.classList.toggle(selectedClass, selected);
        if (selected) tab.setAttribute("aria-current", "page");
        else tab.removeAttribute("aria-current");
    }
}

// --- route ---

function findContainer(): Element | null {
    const found = document.querySelectorAll(`${PAGE} [class*="nav-content-container"]`);
    return found[found.length - 1] ?? null;
}

function sync(): void {
    const wasActive = active;
    active = onRoute();
    if (active && !wasActive) arrivedAt = Date.now();
    // Leaving: until the next page replaces it, this one stays as it was. Otherwise Addons lights up for a moment.
    shown = active || (shown && !location.hash.startsWith("#/addons") && !!document.querySelector(PAGE));
    document.documentElement.classList.toggle(ROUTE_CLASS, shown);
    syncTabs();

    if (!active) {
        view?.hideTooltip();
        if (!shown) view?.element.remove();
        return;
    }

    view ??= createHistoryView({
        filter: readFilter(),
        onFilter: filter => localStorage.setItem(STORAGE_KEYS.HISTORY_FILTER, filter),
        onRefresh: () => void load(true),
        onRetry: () => void load(false),
    });
    const container = findContainer();
    // not rendered yet, the next tick gets it
    if (container && view.element.parentElement !== container) {
        container.append(view.element);
        view.update(state);
        view.restoreScroll();
    }
    if (!wasActive) {
        draw();
        open();
    }
}

function readFilter(): HistoryFilter {
    const saved = localStorage.getItem(STORAGE_KEYS.HISTORY_FILTER);
    return saved === "movies" || saved === "shows" ? saved : "both";
}

export function setupHistoryPage(): void {
    if (document.getElementById(HISTORY_STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = HISTORY_STYLE_ID;
    style.textContent = HISTORY_STYLES;
    document.head.append(style);

    traktAPI.onStatus(applyStatus);
    traktAPI.onHistoryPage(onPage);

    const onChange = () => {
        sync();
        // Stremio renders the new page a moment after the address changes
        requestAnimationFrame(sync);
        setTimeout(sync, 100);
    };
    window.addEventListener("hashchange", onChange);
    // Every page has its own sidebar, drawn when it first opens. Adding the tab as it appears, before the
    // screen is painted, keeps the icons below from jumping.
    new MutationObserver(() => {
        if (!location.hash.startsWith("#/player")) sync();
    }).observe(document.body, { childList: true, subtree: true });
    createFeatureLoop({
        isEnabled: () => true,
        intervalMs: 500,
        tick: () => {
            if (!location.hash.startsWith("#/player")) sync();
        },
    }).setup();
    sync();
}
