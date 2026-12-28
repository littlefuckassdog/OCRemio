// The case opening: a strip of library posters runs past a marker and stops at the one to watch
import { readLibrary } from "../libraryItems";
import type { LibraryItem } from "../libraryItems";
import { START, STOP, buildStrip, casePool, detailHref, pickWinner, posterSources } from "./caseData";
import type { CaseFilter } from "./caseData";
import { createCaseSound } from "./caseSound";
import { CASE_STYLES, CASE_STYLE_ID } from "./caseStyles";

// keyboard and controller navigation treat alert-modal-* as a dialog
const CASE_ID = "alert-modal-random-pick";
const SPIN_MS = 6800;
const SPIN_EASING = "cubic-bezier(0.15, 0.55, 0.08, 1)";
const SETTLE_MS = 450;
const SETTLE_DELAY_MS = 250;
const DRIFT_MS_PER_POSTER = 7000;
const DRIFT_POSTERS = 5;
// how far from the middle of the poster the marker can stop, 0.5 is the edge
const MAX_OFFSET = 0.38;
const POSTER_WAIT_MS = 1200;
// a double click shouldn't press the button that takes its place
const CLICK_GUARD_MS = 400;

const FILTERS: [CaseFilter, string][] = [["movies", "Movies"], ["shows", "Shows"], ["both", "Both"]];
const NOUNS: Record<CaseFilter, [string, string]> = {
    movies: ["movie", "movies"],
    shows: ["show", "shows"],
    both: ["title", "titles"],
};
const CLOSE_ICON = "M6 6l12 12M18 6L6 18";
const SOUND_ON_ICON = "M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12";
const SOUND_OFF_ICON = "M4 9v6h4l5 4V5L8 9zM17 9.5l5 5M22 9.5l-5 5";

type Phase = "ready" | "loading" | "spinning" | "done" | "empty";

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
}

function makeButton(className: string, text: string, onClick: () => void): HTMLButtonElement {
    const button = make("button", className, text);
    button.type = "button";
    button.addEventListener("click", onClick);
    return button;
}

function setIcon(button: HTMLElement, path: string, label: string): void {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const shape = document.createElementNS("http://www.w3.org/2000/svg", "path");
    shape.setAttribute("d", path);
    svg.append(shape);
    button.replaceChildren(svg);
    button.title = label;
    button.setAttribute("aria-label", label);
}

// resolves when the poster is drawn, or when there's only the title to show
function posterCell(item: LibraryItem): { cell: HTMLElement; ready: Promise<void> } {
    const cell = make("div", "erp-cell");
    const box = make("div", "erp-poster", item.name);
    cell.append(box);
    const sources = posterSources(item);
    if (!sources.length) return { cell, ready: Promise.resolve() };
    const image = make("img");
    image.alt = "";
    image.decoding = "async";
    image.draggable = false;
    let next = 0;
    const ready = new Promise<void>(resolve => {
        image.addEventListener("load", () => resolve());
        image.addEventListener("error", () => {
            if (next < sources.length) {
                image.src = sources[next++];
                return;
            }
            image.remove();
            resolve();
        });
    });
    image.src = sources[next++];
    box.append(image);
    return { cell, ready };
}

const at = (position: number) => `translateX(calc(var(--erp-step) * ${-(position + 0.5)}))`;
const count = (n: number, [one, many]: [string, string]) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

export function openCase(initialFilter: CaseFilter, returnFocus: HTMLElement | null = null): void {
    if (document.getElementById(CASE_ID)) return;
    if (!document.getElementById(CASE_STYLE_ID)) {
        const style = make("style");
        style.id = CASE_STYLE_ID;
        style.textContent = CASE_STYLES;
        document.head.append(style);
    }

    const library = [...readLibrary().values()];
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const sound = createCaseSound();
    let filter = initialFilter;
    let pool: LibraryItem[] = [];
    let strip: LibraryItem[] = [];
    let cells: HTMLElement[] = [];
    let postersReady: Promise<unknown> = Promise.resolve();
    let phase: Phase = "ready";
    let phaseSince = 0;
    let closed = false;

    // where the strip is, in posters. the browser animates it, this only follows
    let motion: Animation | null = null;
    let from = START;
    let to = START;

    const root = make("div", "erp-case");
    root.id = CASE_ID;
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "Choose Random");

    const filters = make("div", "erp-filters");
    filters.setAttribute("role", "radiogroup");
    filters.setAttribute("aria-label", "What to choose from");
    const filterButtons = FILTERS.map(([value, label]) => {
        const button = makeButton("erp-filter", label, () => {
            if (value === filter || phase === "loading" || phase === "spinning") return;
            filter = value;
            fill();
        });
        button.setAttribute("role", "radio");
        button.append(make("span", "erp-count", casePool(library, value).length.toLocaleString()));
        filters.append(button);
        return { value, button };
    });
    const head = make("div", "erp-head");
    head.append(make("h2", "erp-heading", "Choose Random"), filters);

    const soundButton = makeButton("erp-round", "", () => {
        sound.toggle();
        sound.tick();
        renderSound();
    });
    const closeButton = makeButton("erp-round", "", close);
    setIcon(closeButton, CLOSE_ICON, "Close");
    const corner = make("div", "erp-corner");
    corner.append(soundButton, closeButton);

    const stripNode = make("div", "erp-strip");
    stripNode.setAttribute("aria-hidden", "true");
    const mask = make("div", "erp-mask");
    mask.append(stripNode);
    const marker = make("div", "erp-marker");
    const windowNode = make("div", "erp-window");
    windowNode.append(mask, marker);

    const status = make("div", "erp-status");
    status.setAttribute("role", "status");
    const again = makeButton("erp-action", "Spin again", () => guarded(() => {
        rebuild(strip.slice(STOP - START, STOP + START + 1), strip[STOP]);
        void spin();
    }));
    const primary = makeButton("erp-action erp-primary", "", () => guarded(() => {
        if (phase === "ready") void spin();
        else if (phase === "spinning") motion?.finish();
        else if (phase === "done") openWinner();
        else if (phase === "empty") close();
    }));
    const actions = make("div", "erp-actions");
    actions.append(again, primary);
    const foot = make("div", "erp-foot");
    foot.append(status, actions);
    root.append(head, windowNode, foot, corner);

    function guarded(action: () => void): void {
        if (performance.now() - phaseSince >= CLICK_GUARD_MS) action();
    }

    function renderSound(): void {
        setIcon(soundButton, sound.on ? SOUND_ON_ICON : SOUND_OFF_ICON, sound.on ? "Turn sound off" : "Turn sound on");
        soundButton.setAttribute("aria-pressed", String(sound.on));
    }

    function setPhase(next: Phase): void {
        phase = next;
        phaseSince = performance.now();
        const winner = strip[STOP];
        const busy = next === "loading" || next === "spinning";
        root.classList.toggle("erp-spinning", busy);
        root.classList.toggle("erp-done", next === "done");
        root.classList.toggle("erp-empty", next === "empty");
        again.hidden = next !== "done" || pool.length < 2;
        for (const { value, button } of filterButtons) button.setAttribute("aria-checked", String(value === filter));

        if (next === "ready") status.textContent = `${count(pool.length, NOUNS[filter])} from your library`;
        else if (next === "done") status.textContent = winner.name;
        else if (next === "empty") status.textContent = `There are no ${filter === "both" ? "movies or shows" : NOUNS[filter][1]} in your library yet.`;
        else status.textContent = "";

        if (next === "ready") primary.textContent = "Open case";
        else if (next === "done") primary.textContent = winner.type === "movie" ? "Go to movie" : "Go to show";
        else if (next === "empty") primary.textContent = "Close";
        else primary.textContent = "Skip";
    }

    function position(): number {
        const progress = motion?.effect?.getComputedTiming().progress;
        return typeof progress === "number" ? from + (to - from) * progress : to;
    }

    function move(start: number, end: number, timing: KeyframeAnimationOptions): Animation {
        motion?.cancel();
        from = start;
        to = end;
        stripNode.style.transform = at(end);
        motion = stripNode.animate([{ transform: at(start) }, { transform: at(end) }], timing);
        return motion;
    }

    // draws the winner and lays out the strip, so the posters load while the menu is open
    function rebuild(visible: LibraryItem[] = [], last: LibraryItem | null = null): void {
        const winner = pickWinner(pool, last);
        strip = winner ? buildStrip(pool, winner, visible) : [];
        const drawn = strip.map(posterCell);
        cells = drawn.map(({ cell }) => cell);
        postersReady = Promise.all(drawn.map(({ ready }) => ready));
        motion?.cancel();
        motion = null;
        from = to = START;
        stripNode.style.transform = at(START);
        stripNode.replaceChildren(...cells);
    }

    function fill(): void {
        pool = casePool(library, filter);
        rebuild();
        setPhase(strip.length ? "ready" : "empty");
        if (strip.length && !calm) {
            move(START, START + DRIFT_POSTERS, {
                duration: DRIFT_POSTERS * DRIFT_MS_PER_POSTER, iterations: Infinity, direction: "alternate", easing: "ease-in-out",
            });
        }
    }

    function followTicks(run: Animation): void {
        let last = Math.round(position());
        const step = () => {
            if (closed || motion !== run || run.playState !== "running") return;
            const now = Math.round(position());
            if (now !== last) {
                last = now;
                sound.tick();
                if (!calm) marker.animate([{ transform: "scaleX(2.2)" }, { transform: "none" }], { duration: 120 });
            }
            requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
    }

    async function spin(): Promise<void> {
        setPhase("loading");
        await Promise.race([postersReady, new Promise(resolve => setTimeout(resolve, POSTER_WAIT_MS))]);
        if (closed) return;
        setPhase("spinning");
        // nothing to roll through with a single title
        if (pool.length > 1) {
            const stop = STOP + (Math.random() * 2 - 1) * MAX_OFFSET;
            const run = move(position(), stop, { duration: SPIN_MS, easing: SPIN_EASING, fill: "both" });
            followTicks(run);
            // rejects when closing cancels it
            if (!await run.finished.then(() => true, () => false)) return;
            const settle = move(stop, STOP, { duration: SETTLE_MS, delay: SETTLE_DELAY_MS, easing: "ease-in-out", fill: "both" });
            if (!await settle.finished.then(() => true, () => false)) return;
        } else {
            move(STOP, STOP, { duration: 0 });
        }
        cells[STOP].classList.add("erp-winner");
        cells[STOP].addEventListener("click", openWinner);
        sound.win();
        setPhase("done");
        primary.focus({ preventScroll: true });
    }

    function openWinner(): void {
        const href = detailHref(strip[STOP]);
        close();
        location.hash = href;
    }

    function onKeyDown(e: KeyboardEvent): void {
        if (e.key === "Escape") {
            // Stremio shouldn't also go back a page
            e.preventDefault();
            e.stopImmediatePropagation();
            close();
        } else if (e.key === "Tab") {
            const buttons = [...root.querySelectorAll<HTMLElement>("button")].filter(button => button.offsetParent !== null);
            const index = buttons.indexOf(document.activeElement as HTMLElement);
            const next = index < 0 ? 0 : (index + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length;
            e.preventDefault();
            e.stopImmediatePropagation();
            buttons[next]?.focus();
        }
    }

    function close(): void {
        if (closed) return;
        closed = true;
        window.removeEventListener("keydown", onKeyDown, true);
        window.removeEventListener("hashchange", close);
        motion?.cancel();
        sound.close();
        root.remove();
        if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
    }

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("hashchange", close);
    renderSound();
    fill();
    document.body.append(root);
    primary.focus({ preventScroll: true });
}
