// Movies and shows under the search bar while typing, a click goes straight to the title. Stremio has
// a menu there too: past searches, and below them up to five names that only fill in the search. That
// one stays for an empty search bar, and comes back if the lookup fails.
import { getLogger } from "../../../utils/logger";
import { readFlag, writeFlag } from "../../../utils/flags";
import { detailHash } from "../hoverCards/cardData";
import { Suggestion, isLink, rankSuggestions, readResults } from "./suggestData";
import { PANEL_ID, SUGGEST_STYLES, TAKEN_OVER } from "./suggestStyles";

const logger = getLogger("SearchSuggestions");
const KEY = "ocremio_search_suggestions";
const STYLE_ID = "ocremio-search-suggestions-style";
// the hash at the end changes with every Stremio update
const BAR = '[class*="search-bar-container-"]';
const CATALOG = "https://v3-cinemeta.strem.io/catalog";
const TYPES = ["movie", "series"];
const TYPE_LABELS: Record<string, string> = { movie: "Movie", series: "Series" };
const TYPING_PAUSE_MS = 120;
const LOOKUP_TIMEOUT_MS = 6000;
const CACHE_SIZE = 100;

const cache = new Map<string, Suggestion[]>();
let input: HTMLInputElement | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let lookup: AbortController | null = null;
let items: Suggestion[] = [];
let selected = -1;

export const isSearchSuggestionsEnabled = (): boolean => readFlag(KEY, true);
export const setSearchSuggestionsEnabled = (on: boolean): void => {
    writeFlag(KEY, on);
    if (!on) release();
};

const barOf = (element: EventTarget | null): HTMLElement | null => element instanceof Element ? element.closest<HTMLElement>(BAR) : null;
const panel = (): HTMLElement | null => document.getElementById(PANEL_ID);
const isOpen = (): boolean => Boolean(input?.isConnected && panel()?.hidden === false);

async function find(query: string, signal: AbortSignal): Promise<Suggestion[]> {
    const key = query.toLowerCase();
    const known = cache.get(key);
    if (known) return known;
    const lists = await Promise.all(TYPES.map(async (type) => {
        const response = await fetch(`${CATALOG}/${type}/top/search=${encodeURIComponent(query)}.json`, { signal, credentials: "omit" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return readResults(await response.json());
    }));
    const found = rankSuggestions(query, lists);
    if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value!);
    cache.set(key, found);
    return found;
}

function stopLookup(): void {
    if (timer) clearTimeout(timer);
    timer = null;
    lookup?.abort();
    lookup = null;
}

// Stremio's menu stays away, or it would show up in the place of ours
function close(): void {
    stopLookup();
    const element = panel();
    if (element) element.hidden = true;
    select(-1);
    input?.setAttribute("aria-expanded", "false");
}

function release(): void {
    close();
    panel()?.remove();
    items = [];
    for (const bar of document.querySelectorAll(`[${TAKEN_OVER}]`)) bar.removeAttribute(TAKEN_OVER);
}

function select(index: number): void {
    selected = index;
    const rows = panel()?.querySelectorAll<HTMLElement>(".oss-row") ?? [];
    rows.forEach((row, i) => row.setAttribute("aria-selected", String(i === index)));
    if (rows[index]) {
        rows[index].scrollIntoView({ block: "nearest" });
        input?.setAttribute("aria-activedescendant", rows[index].id);
    } else {
        input?.removeAttribute("aria-activedescendant");
    }
}

function make(tag: string, className: string, content = ""): HTMLElement {
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = content;
    return element;
}

function createRow(item: Suggestion, index: number): HTMLElement {
    const row = make("a", "oss-row") as HTMLAnchorElement;
    row.id = `${PANEL_ID}-${index}`;
    row.href = detailHash(item);
    row.tabIndex = 0;
    row.draggable = false;
    row.setAttribute("role", "option");
    const poster = make("div", "oss-poster");
    if (item.poster) {
        const image = document.createElement("img");
        image.alt = "";
        image.addEventListener("error", () => image.remove());
        image.src = item.poster;
        poster.appendChild(image);
    }
    const about = make("div", "oss-text");
    about.append(make("div", "oss-name", item.name), make("div", "oss-facts", [TYPE_LABELS[item.type], item.year].filter(Boolean).join(" · ")));
    row.append(poster, about);
    return row;
}

function render(bar: HTMLElement, found: Suggestion[]): void {
    if (!document.getElementById(STYLE_ID)) {
        const style = document.createElement("style");
        style.id = STYLE_ID;
        style.textContent = SUGGEST_STYLES;
        document.head.appendChild(style);
    }
    let element = panel();
    if (!element || element.parentElement !== bar) {
        element?.remove();
        element = make("div", "");
        element.id = PANEL_ID;
        element.setAttribute("role", "listbox");
        element.setAttribute("aria-label", "Search suggestions");
        // the text field keeps the focus, and Stremio's bar doesn't take the click for its own
        element.addEventListener("mousedown", (e) => e.preventDefault());
        bar.appendChild(element);
    }
    const kept = items[selected];
    items = found;
    element.replaceChildren(...found.length ? found.map(createRow) : [make("div", "oss-empty", "No titles found. Press Enter to search your add-ons.")]);
    element.hidden = false;
    element.scrollTop = 0;
    for (const [name, value] of [["role", "combobox"], ["aria-autocomplete", "list"], ["aria-controls", PANEL_ID], ["aria-expanded", "true"]]) input?.setAttribute(name, value);
    select(kept ? found.findIndex(({ type, id }) => type === kept.type && id === kept.id) : -1);
}

function suggest(field: HTMLInputElement, pause: number): void {
    const bar = barOf(field);
    const query = field.value.trim();
    stopLookup();
    input = field;
    if (!bar || !query || isLink(query) || !isSearchSuggestionsEnabled()) {
        release();
        return;
    }
    // the last results stay up until the new ones are here
    bar.setAttribute(TAKEN_OVER, "");
    const current = new AbortController();
    lookup = current;
    timer = setTimeout(async () => {
        const timeout = setTimeout(() => current.abort(new Error("timed out")), LOOKUP_TIMEOUT_MS);
        try {
            const found = await find(query, current.signal);
            if (lookup === current && field.isConnected) render(bar, found);
        } catch (err) {
            if (lookup !== current) return;
            logger.warn(`No suggestions: ${err}`);
            release();
        } finally {
            clearTimeout(timeout);
        }
    }, cache.has(query.toLowerCase()) ? 0 : pause);
}

const asSearchField = (target: EventTarget | null): HTMLInputElement | null => target instanceof HTMLInputElement && barOf(target) ? target : null;

function onInput(e: Event): void {
    const field = asSearchField(e.target);
    if (field) suggest(field, TYPING_PAUSE_MS);
}

function onClick(e: MouseEvent): void {
    const field = asSearchField(e.target);
    if (field) {
        if (!isOpen()) suggest(field, 0);
    } else if (e.target instanceof Element && e.target.closest(`#${PANEL_ID} .oss-row`)) {
        close();
    } else if (barOf(e.target) && !panel()?.contains(e.target as Node)) {
        // the X, which empties the search bar
        release();
    }
}

function onKeyDown(e: KeyboardEvent): void {
    if (!asSearchField(e.target) || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    const take = () => {
        e.preventDefault();
        e.stopImmediatePropagation();
    };
    if (e.key === "Enter") {
        const item = isOpen() ? items[selected] : undefined;
        close();
        if (!item) return;
        take();
        location.hash = detailHash(item);
    } else if (isOpen() && e.key === "Escape") {
        take();
        close();
    } else if (isOpen() && items.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
        take();
        // one step past either end is the text field again
        const places = items.length + 1;
        select((selected + 1 + (e.key === "ArrowDown" ? 1 : places - 1)) % places - 1);
    }
}

let started = false;

export function setupSearchSuggestions(): void {
    if (started) return;
    started = true;
    document.addEventListener("input", onInput, true);
    document.addEventListener("click", onClick, true);
    // before Stremio and the arrow key navigation
    window.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("mousedown", (e) => {
        if (barOf(e.target) !== barOf(input)) close();
    }, true);
    document.addEventListener("focusout", (e) => {
        // nothing gets the focus when the whole window loses it
        if (e.relatedTarget && barOf(e.target) && barOf(e.relatedTarget) !== barOf(e.target)) close();
    }, true);
    window.addEventListener("hashchange", close);
}
