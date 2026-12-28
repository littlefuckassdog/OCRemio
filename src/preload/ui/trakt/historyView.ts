// Draws the History dashboard. All outside text goes in through textContent.
import type { TraktFailure, TraktHistoryEntry } from "../../../interfaces/TraktTypes";
import { countStats, dailyCounts, dayKey, filterEntries, groupByDay } from "./historyData";
import type { DayCount, DayGroup, DayItem, HistoryFilter, PlayCount } from "./historyData";

export interface HistoryViewState {
    // null until we know
    connected: boolean | null;
    // why the sign-in ended
    message: string | null;
    entries: TraktHistoryEntry[];
    // false while entries are only a part of the history
    complete: boolean;
    loading: boolean;
    progress: { loaded: number; total: number | null } | null;
    error: TraktFailure | null;
}

export interface HistoryView {
    element: HTMLElement;
    update(state: HistoryViewState): void;
    // call after the element is back in the page
    restoreScroll(): void;
    hideTooltip(): void;
    // forget scroll position and how far the list was drawn
    reset(): void;
}

const BATCH = 60;
const FOLDED = 5;
const FOLD_OVER = 8;
const EPISODE_STEP = 100;
const SETTINGS_ROUTE = "#/settings/enhanced/features";
const FILTERS: [HistoryFilter, string][] = [["both", "Both"], ["movies", "Movies"], ["shows", "Shows"]];
export const CLOCK_ICON = "M256 48C141.1 48 48 141.1 48 256s93.1 208 208 208 208-93.1 208-208S370.9 48 256 48zm0 376c-92.6 0-168-75.4-168-168S163.4 88 256 88s168 75.4 168 168-75.4 168-168 168zm20-288h-40v128.3l91.9 91.9 28.3-28.3-80.2-80.2z";
const FILM_ICON = "M64 96h384v320H64zm40 40v40h40v-40zm0 100v40h40v-40zm0 100v40h40v-40zm264-200v40h40v-40zm0 100v40h40v-40zm0 100v40h40v-40zM184 136v96h144v-96zm0 144v96h144v-96z";

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const dayFormat = new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const shortFormat = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });
const tipFormat = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short" });

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
}

function icon(path: string): SVGSVGElement {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 512 512");
    svg.setAttribute("aria-hidden", "true");
    const shape = document.createElementNS("http://www.w3.org/2000/svg", "path");
    shape.setAttribute("d", path);
    svg.append(shape);
    return svg;
}

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const breakdown = (value: PlayCount) => `${count(value.movies, "movie")}, ${count(value.episodes, "episode")}`;

// only writes when it changes, so selections and screen readers aren't disturbed
function setText(node: Element, text: string): void {
    if (node.textContent !== text) node.textContent = text;
}

// puts the nodes in this order without moving the ones that are already right
function sync(parent: Element, nodes: Element[]): void {
    nodes.forEach((node, i) => {
        if (parent.children[i] !== node) parent.insertBefore(node, parent.children[i] ?? null);
    });
    while (parent.children.length > nodes.length) parent.lastElementChild!.remove();
}

function episodeCode(entry: TraktHistoryEntry): string {
    if (entry.season === null || entry.episode === null) return "";
    return `S${entry.season} E${entry.episode}`;
}

function poster(entry: TraktHistoryEntry): HTMLElement {
    const box = make("span", "eh-poster");
    box.append(icon(FILM_ICON));
    const sources = [entry.poster, entry.imdb ? `https://images.metahub.space/poster/small/${entry.imdb}/img` : null]
        .filter((url): url is string => !!url);
    if (!sources.length) return box;
    const image = make("img");
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    let next = 0;
    image.addEventListener("error", () => {
        if (next < sources.length) image.src = sources[next++];
        else image.remove();
    });
    image.src = sources[next++];
    box.append(image);
    return box;
}

function detailHref(entry: TraktHistoryEntry): string | null {
    if (!entry.imdb) return null;
    const imdb = encodeURIComponent(entry.imdb);
    return entry.type === "movie" ? `#/detail/movie/${imdb}/${imdb}` : `#/detail/series/${imdb}`;
}

export function createHistoryView(options: {
    filter: HistoryFilter;
    onFilter: (filter: HistoryFilter) => void;
    onRefresh: () => void;
    onRetry: () => void;
}): HistoryView {
    let filter = options.filter;
    let state: HistoryViewState = { connected: null, message: null, entries: [], complete: false, loading: false, progress: null, error: null };
    let limit = BATCH;
    let scrollTop = 0;
    let groups: DayGroup[] = [];
    let days: DayCount[] = [];
    let activeDay = -1;
    // grouping 20,000 entries isn't free, so only when they or the filter change
    let grouped: { entries: TraktHistoryEntry[]; filter: HistoryFilter; day: string } | null = null;
    let shownEntries: TraktHistoryEntry[] = [];
    const sections = new Map<string, { node: HTMLElement; title: HTMLElement; total: HTMLElement; items: HTMLElement }>();
    let cards = new Map<string, HTMLElement>();
    // how many episodes of a long group are showing
    const unfolded = new Map<string, number>();

    const element = make("div", "eh-history");
    const page = make("div", "eh-page");
    element.append(page);
    element.addEventListener("scroll", () => {
        // a detached element reports 0
        if (element.isConnected && element.clientHeight) scrollTop = element.scrollTop;
    });

    // --- header ---
    const head = make("header", "eh-head");
    const segments = make("div", "eh-segments");
    segments.setAttribute("role", "radiogroup");
    segments.setAttribute("aria-label", "Show");
    const radios = FILTERS.map(([value, label], index) => {
        const radio = make("button", "eh-segment", label);
        radio.type = "button";
        radio.setAttribute("role", "radio");
        radio.setAttribute("aria-checked", String(value === filter));
        radio.addEventListener("click", () => choose(index));
        radio.addEventListener("keydown", event => {
            const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
            if (!step) return;
            event.preventDefault();
            event.stopPropagation();
            const next = (index + step + FILTERS.length) % FILTERS.length;
            radios[next].focus();
            choose(next);
        });
        return radio;
    });
    segments.append(...radios);
    const refresh = make("button", "eh-button", "Refresh");
    refresh.type = "button";
    refresh.addEventListener("click", () => options.onRefresh());
    head.append(make("h1", "eh-title", "History"), segments, refresh);

    function choose(index: number): void {
        const value = FILTERS[index][0];
        if (value === filter) return;
        filter = value;
        radios.forEach((radio, i) => radio.setAttribute("aria-checked", String(i === index)));
        limit = BATCH;
        options.onFilter(value);
        render();
        element.scrollTop = scrollTop = 0;
    }

    // --- progress and errors ---
    const progress = make("div", "eh-progress");
    const progressText = make("span");
    progress.append(make("span", "eh-spinner"), progressText);
    const announce = make("div", "eh-sr");
    announce.setAttribute("role", "status");
    const errorBox = make("div", "eh-error");
    errorBox.setAttribute("role", "alert");
    const errorText = make("span");
    const retry = make("button", "eh-button", "Retry");
    retry.type = "button";
    retry.addEventListener("click", () => options.onRetry());
    errorBox.append(errorText, retry);

    // --- stat tiles ---
    function tile(label: string) {
        const node = make("div", "eh-card eh-tile");
        const value = make("div", "eh-value");
        const detail = make("div", "eh-detail");
        const badge = make("div", "eh-badge");
        node.append(make("div", "eh-label", label), value, detail, badge);
        return { node, value, detail, badge };
    }
    const totalTile = tile("Total watched");
    const recentTile = tile("Past 30 days");

    // --- chart ---
    const chart = make("div", "eh-card eh-chart");
    const chartHead = make("div", "eh-chart-head");
    const chartNote = make("span", "eh-label");
    chartHead.append(make("span", "eh-label", "Plays per day"), chartNote);
    const plot = make("div", "eh-plot");
    plot.tabIndex = 0;
    plot.setAttribute("role", "group");
    const gridLine = make("div", "eh-grid");
    const gridLabel = make("span", "eh-grid-label");
    gridLine.append(gridLabel);
    const columns = Array.from({ length: 30 }, () => {
        const column = make("div", "eh-column");
        column.append(make("div", "eh-bar"));
        return column;
    });
    plot.append(gridLine, ...columns);
    const axis = make("div", "eh-axis");
    const axisStart = make("span");
    const axisMiddle = make("span");
    axis.append(axisStart, axisMiddle, make("span", "", "Today"));
    const tooltip = make("div", "eh-tooltip");
    tooltip.hidden = true;
    const spoken = make("div", "eh-sr");
    spoken.setAttribute("aria-live", "polite");
    const table = make("table", "eh-sr");
    chart.append(chartHead, plot, axis, tooltip, spoken, table);

    columns.forEach((column, i) => column.addEventListener("pointerenter", () => showDay(i)));
    plot.addEventListener("pointerleave", () => hideTooltip());
    plot.addEventListener("focus", () => showDay(activeDay < 0 ? days.length - 1 : activeDay, true));
    plot.addEventListener("blur", () => hideTooltip());
    plot.addEventListener("keydown", event => {
        const from = activeDay < 0 ? days.length - 1 : activeDay;
        const to = event.key === "ArrowLeft" ? from - 1 : event.key === "ArrowRight" ? from + 1
            : event.key === "Home" ? 0 : event.key === "End" ? days.length - 1 : null;
        if (to === null) return;
        event.preventDefault();
        event.stopPropagation();
        showDay(Math.max(0, Math.min(days.length - 1, to)), true);
    });

    function dayText(day: DayCount): string {
        const parts = filter === "both" && day.plays ? ` (${breakdown(day)})` : "";
        return `${tipFormat.format(day.date)}: ${count(day.plays, "play")}${parts}`;
    }

    function showDay(index: number, speak = false): void {
        const day = days[index];
        if (!day) return;
        activeDay = index;
        columns.forEach((column, i) => column.classList.toggle("eh-active", i === index));
        const lines = [make("strong", "", count(day.plays, "play")), make("span", "", tipFormat.format(day.date))];
        if (filter === "both" && day.plays) lines.push(make("span", "", breakdown(day)));
        tooltip.replaceChildren(...lines);
        tooltip.hidden = false;
        // beside the column, so it covers neither that bar nor the header
        const column = columns[index];
        const start = plot.offsetLeft + column.offsetLeft;
        const after = start + column.offsetWidth + 6;
        const fits = after + tooltip.offsetWidth <= chart.clientWidth - 4;
        tooltip.style.left = `${fits ? after : Math.max(4, start - tooltip.offsetWidth - 6)}px`;
        tooltip.style.top = `${plot.offsetTop + 4}px`;
        if (speak) spoken.textContent = dayText(day);
    }

    function hideTooltip(): void {
        tooltip.hidden = true;
        activeDay = -1;
        columns.forEach(column => column.classList.remove("eh-active"));
    }

    function drawChart(): void {
        const max = Math.max(0, ...days.map(day => day.plays));
        days.forEach((day, i) => {
            const bar = columns[i].firstElementChild as HTMLElement;
            bar.style.height = day.plays ? `max(3px, ${(day.plays / max) * 100}%)` : "0";
        });
        gridLine.hidden = !max;
        setText(gridLabel, max.toLocaleString());
        setText(axisStart, shortFormat.format(days[0].date));
        setText(axisMiddle, shortFormat.format(days[15].date));
        setText(chartNote, !state.complete ? (state.loading ? "Still loading" : "Incomplete") : max ? "Last 30 days" : "Nothing in the last 30 days");
        const busiest = days.find(day => day.plays === max);
        plot.setAttribute("aria-label", `Plays per day, last 30 days.${max && busiest ? ` Busiest ${dayText(busiest)}.` : " No plays."} Use the arrow keys to read each day.`);
        const signature = `${filter}|${days[0].key}|${days.map(day => day.plays).join(",")}`;
        if (table.dataset.signature !== signature) {
            table.dataset.signature = signature;
            const rows = days.map(day => {
                const row = make("tr");
                row.append(make("th", "", tipFormat.format(day.date)), make("td", "", count(day.plays, "play")));
                return row;
            });
            table.replaceChildren(make("caption", "", "Plays per day, last 30 days"), ...rows);
        }
        if (activeDay >= 0) showDay(activeDay);
    }

    function drawTile(target: ReturnType<typeof tile>, value: PlayCount): void {
        setText(target.value, value.plays.toLocaleString());
        const detail = filter === "both" ? breakdown(value)
            : filter === "movies" ? (value.plays === 1 ? "movie play" : "movie plays")
            : (value.plays === 1 ? "episode play" : "episode plays");
        setText(target.detail, detail);
        target.node.classList.toggle("eh-counting", !state.complete);
        target.badge.hidden = state.complete;
        setText(target.badge, state.loading ? "Still counting" : "Incomplete");
    }

    // --- list ---
    const summary = make("div", "eh-summary");
    summary.append(totalTile.node, recentTile.node, chart);
    const list = make("div", "eh-list");
    const sentinel = make("div", "eh-sentinel");
    const message = make("div", "eh-message");
    const skeleton = make("div");
    for (let i = 0; i < 4; i++) skeleton.append(make("div", "eh-card eh-skeleton"));
    page.append(head, progress, announce, errorBox, summary, list, sentinel, message, skeleton);

    const observer = new IntersectionObserver(found => {
        if (!found.some(entry => entry.isIntersecting)) return;
        const items = groups.reduce((sum, group) => sum + group.items.length, 0);
        if (limit >= items) return;
        limit += BATCH;
        drawList();
        // observing again reports it again if it's still in view
        observer.unobserve(sentinel);
        observer.observe(sentinel);
    }, { root: element, rootMargin: "0px 0px 800px 0px" });
    observer.observe(sentinel);

    function episodeRow(entry: TraktHistoryEntry, known: boolean): HTMLElement {
        const row = make("li", "eh-episode");
        row.append(make("span", "eh-code", episodeCode(entry)), make("span", "eh-name", entry.episodeTitle ?? "Episode"));
        if (known) row.append(make("span", "eh-time", timeFormat.format(new Date(entry.watchedAt))));
        return row;
    }

    function card(item: DayItem, known: boolean): HTMLElement {
        const entries = item.kind === "movie" ? [item.entry] : item.entries;
        const first = entries[0];
        const node = make("article", "eh-item");
        const href = detailHref(first);
        const link = make(href ? "a" : "div", "eh-link");
        if (href) link.setAttribute("href", href);
        const body = make("span", "eh-body");
        const line = make("span", "eh-line");
        line.append(make("span", "eh-name", first.title));
        body.append(line);
        link.append(poster(first), body);
        node.append(link);

        if (entries.length === 1) {
            if (known) line.append(make("span", "eh-time", timeFormat.format(new Date(first.watchedAt))));
            const sub = first.type === "movie"
                ? (first.year ? String(first.year) : "Movie")
                : [episodeCode(first), first.episodeTitle].filter(Boolean).join(" · ");
            const subNode = make("span", "eh-sub", sub);
            subNode.style.display = "block";
            body.append(subNode);
            return node;
        }

        line.append(make("span", "eh-time", count(entries.length, "episode")));
        const rows = make("ul", "eh-episodes");
        body.append(rows);
        const folds = entries.length > FOLD_OVER;
        const more = make("button", "eh-more");
        more.type = "button";
        const fill = () => {
            const shown = folds ? Math.min(entries.length, unfolded.get(item.key) ?? FOLDED) : entries.length;
            for (let i = rows.children.length; i < shown; i++) rows.append(episodeRow(entries[i], known));
            while (rows.children.length > shown) rows.lastElementChild!.remove();
            if (!folds) return;
            const left = entries.length - shown;
            more.textContent = !left ? "Show fewer"
                : shown === FOLDED && left <= EPISODE_STEP ? `Show all ${entries.length.toLocaleString()} episodes`
                : `Show ${Math.min(left, EPISODE_STEP).toLocaleString()} more (${left.toLocaleString()} left)`;
            more.setAttribute("aria-expanded", String(shown > FOLDED));
        };
        more.addEventListener("click", () => {
            const shown = rows.children.length;
            if (shown >= entries.length) unfolded.delete(item.key);
            else unfolded.set(item.key, shown + EPISODE_STEP);
            fill();
        });
        fill();
        if (folds) node.append(more);
        return node;
    }

    function drawList(): void {
        const now = new Date();
        const today = dayKey(now);
        const yesterday = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
        const nodes: HTMLElement[] = [];
        const kept = new Map<string, HTMLElement>();
        let room = limit;
        for (const group of groups) {
            if (room <= 0) break;
            let section = sections.get(group.key);
            if (!section) {
                const node = make("section", "eh-day");
                const header = make("div", "eh-day-head");
                const title = make("h2", "eh-day-title");
                const total = make("span", "eh-day-count");
                const items = make("div", "eh-items");
                header.append(title, total);
                node.append(header, items);
                section = { node, title, total, items };
                sections.set(group.key, section);
            }
            setText(section.title, !group.date ? "Unknown date" : group.key === today ? "Today"
                : group.key === yesterday ? "Yesterday" : dayFormat.format(group.date));
            setText(section.total, count(group.plays, "play"));
            const children = group.items.slice(0, room).map(item => {
                // the same card stays on screen as long as its plays don't change
                const plays = item.kind === "movie" ? [item.entry] : item.entries;
                const signature = `${item.key}|${plays.length}|${plays[0].id}|${plays[plays.length - 1].id}`;
                const node = cards.get(signature) ?? card(item, !!group.date);
                kept.set(signature, node);
                return node;
            });
            room -= children.length;
            sync(section.items, children);
            nodes.push(section.node);
        }
        sync(list, nodes);
        cards = kept;
    }

    // --- states ---
    function showMessage(title: string, text: string, link?: { label: string; href: string }): void {
        const signature = `${title}|${text}|${link?.href}`;
        message.hidden = false;
        if (message.dataset.signature === signature) return;
        message.dataset.signature = signature;
        message.replaceChildren(icon(CLOCK_ICON), make("h2", "", title), make("p", "", text));
        if (link) {
            const button = make("a", "eh-button", link.label);
            button.href = link.href;
            message.append(button);
        }
    }

    function render(): void {
        const { connected, entries, loading, complete, error } = state;
        const signedOut = connected === false;
        const hasData = entries.length > 0;
        const waiting = connected === null || (loading && !hasData && !complete);
        const dashboard = !signedOut && !waiting && (hasData || complete);

        segments.hidden = signedOut;
        refresh.hidden = signedOut;
        refresh.disabled = loading;
        progress.hidden = signedOut || !loading;
        const loaded = state.progress;
        const what = complete ? "Updating" : "Loading";
        setText(progressText, !loaded ? (complete ? "Checking for new plays" : "Loading your history")
            : loaded.total === null ? `${what} ${loaded.loaded.toLocaleString()}`
            : `${what} ${loaded.loaded.toLocaleString()} of ${Math.max(loaded.loaded, loaded.total).toLocaleString()}`);
        setText(announce, signedOut ? "" : loading && !complete ? "Loading your history" : complete ? "History loaded" : "");
        errorBox.hidden = signedOut || !error;
        setText(errorText, error?.message ?? "");

        summary.hidden = !dashboard;
        list.hidden = !dashboard;
        skeleton.hidden = !waiting;
        message.hidden = true;

        if (signedOut) {
            showMessage(
                "Connect Trakt to see your history",
                state.message ?? "Everything you've watched, day by day, comes from your Trakt account.",
                { label: "Open settings", href: SETTINGS_ROUTE },
            );
        }
        if (!dashboard) {
            hideTooltip();
            groups = [];
            grouped = null;
            drawList();
            return;
        }

        const today = dayKey(new Date());
        if (!grouped || grouped.entries !== entries || grouped.filter !== filter || grouped.day !== today) {
            grouped = { entries, filter, day: today };
            shownEntries = filterEntries(entries, filter);
            groups = groupByDay(shownEntries);
        }
        const now = Date.now();
        const stats = countStats(shownEntries, now);
        drawTile(totalTile, stats.total);
        drawTile(recentTile, stats.recent);
        days = dailyCounts(shownEntries, now, 30);
        drawChart();
        drawList();

        if (!shownEntries.length && !loading && !error) {
            if (!hasData) showMessage("Nothing watched yet", "Movies and episodes show up here once they're in your Trakt history.");
            else if (filter === "movies") showMessage("No movies yet", "Your history only has episodes so far.");
            else showMessage("No shows yet", "Your history only has movies so far.");
        }
    }

    render();

    return {
        element,
        update(next) {
            state = next;
            render();
        },
        restoreScroll() {
            element.scrollTop = scrollTop;
        },
        hideTooltip,
        reset() {
            limit = BATCH;
            scrollTop = 0;
            element.scrollTop = 0;
            unfolded.clear();
            sections.clear();
            cards.clear();
            list.replaceChildren();
            grouped = null;
            shownEntries = [];
            groups = [];
        },
    };
}
