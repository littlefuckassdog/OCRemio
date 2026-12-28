// Puts a download button on the sources of a movie or episode that come from a debrid service.
// Stremio's own rows stay as they are, we only add to them.
import { type DebridAnswer, isFromDebrid } from "../../../utils/debridSource";
import { evalWithin } from "../stremioCore";
import { DOWNLOAD_STYLES, rowText, setupDownloads, showDownloadButton, streamKey } from "./downloadButton";

const PANEL = '[class*="streams-"]';
const HEADER = ':scope > [class*="header-"]';
const STREAM = '[class*="groups-"] > section[class*="group-"] > [class*="stream-"]';
const LOOK_MS = 300;
const ASK_AGAIN_MS = 500;

interface CoreStream {
    name: string;
    description: string;
    url: string | null;
    infoHash: string | null;
    bingeGroup: string | null;
}

let panel: HTMLElement | null = null;
let lookTimer: ReturnType<typeof setInterval> | null = null;
let askTimer: ReturnType<typeof setTimeout> | null = null;
let queued = false;
let asking = false;
const observer = new MutationObserver(queue);
// what the add-ons said about the streams on this page, by the text on the row. A row can't tell where
// its stream comes from, Stremio's core can.
const answers = new Map<string, DebridAnswer>();

const textKey = ({ name, description }: { name: string; description: string }) => `${name}\n${description}`;

async function ask(): Promise<void> {
    if (asking) return;
    asking = true;
    try {
        const streams = await evalWithin<CoreStream[] | { error: string }>(`core.getState("meta_details").then(s => (s.streams || []).flatMap(g => g.content?.type === "Ready"
            ? g.content.content.map(x => ({ name: x.name || g.addon?.manifest?.name || "", description: x.description || "", url: x.url || null, infoHash: x.infoHash || null, bingeGroup: x.behaviorHints?.bingeGroup || null }))
            : []))`);
        if (!Array.isArray(streams)) return;
        for (const stream of streams) {
            const key = textKey(stream);
            const answer = isFromDebrid(stream);
            // the same text on a torrent and on a debrid link: only the row that's pressed can tell
            answers.set(key, answers.has(key) && answers.get(key) !== answer ? "check" : answer);
        }
    } finally {
        asking = false;
    }
    apply(false);
}

function apply(mayAsk = true): void {
    if (!panel) return;
    let unknown = false;
    for (const row of panel.querySelectorAll(STREAM)) {
        const text = textKey(rowText(row));
        const answer = answers.get(text);
        if (!answer) unknown = true;
        showDownloadButton(row, streamKey(text), !!answer && answer !== "no");
    }
    observer.takeRecords(); // those were ours
    if (!unknown) return;
    if (mayAsk) void ask();
    else askTimer ??= setTimeout(() => { askTimer = null; if (panel) void ask(); }, ASK_AGAIN_MS);
}

// add-ons answer one by one, once per frame is enough
function queue(): void {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
        queued = false;
        apply();
    });
}

function look(): void {
    if (panel?.isConnected) return;
    observer.disconnect();
    answers.clear();
    panel = [...document.querySelectorAll<HTMLElement>(PANEL)].find(p => p.querySelector(HEADER)) ?? null;
    if (!panel) return;
    observer.observe(panel, { childList: true, subtree: true, characterData: true });
    apply();
}

// only looks for the list on the page that has one
function checkRoute(): void {
    const onDetails = /^#\/(?:meta)?details?\//.test(location.hash);
    if (onDetails && !lookTimer) {
        lookTimer = setInterval(look, LOOK_MS);
        look();
    } else if (!onDetails && lookTimer) {
        clearInterval(lookTimer);
        lookTimer = null;
        observer.disconnect();
        panel = null;
    }
}

export function setupDownloadButtons(): void {
    const style = document.createElement("style");
    style.textContent = DOWNLOAD_STYLES;
    document.head.append(style);
    window.addEventListener("hashchange", checkRoute);
    checkRoute();
    void setupDownloads();
}
