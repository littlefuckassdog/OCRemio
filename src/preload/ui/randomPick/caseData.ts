// What goes in the case and where it stops. No DOM in here, so it can be tested.
import { isInLibrary } from "../libraryItems";
import type { LibraryItem } from "../libraryItems";

export type CaseFilter = "movies" | "shows" | "both";

// the strip is counted in posters: it starts with START under the marker and stops at STOP.
// the posters before START and after STOP fill the sides of a wide window
export const START = 8;
export const STOP = 56;
export const LENGTH = STOP + START + 1;
// how far apart the same title stays when the library is big enough
const SPREAD = 12;

const isMovie = (item: LibraryItem) => item.type === "movie";
const isShow = (item: LibraryItem) => item.type === "series" || item.type === "anime";

// channels and live TV are never in the case, there's nothing to pick for an evening
export function casePool(library: Iterable<LibraryItem>, filter: CaseFilter): LibraryItem[] {
    return [...library].filter(item => isInLibrary(item)
        && ((filter !== "shows" && isMovie(item)) || (filter !== "movies" && isShow(item))));
}

// the filter that fits what the library page shows, null when it's another page
export function filterFromHash(hash: string): CaseFilter | null {
    const match = /^#\/library(?:\/([^/?]*))?(?:\?.*)?$/.exec(hash);
    if (!match) return null;
    if (match[1] === "movie") return "movies";
    if (match[1] === "series" || match[1] === "anime") return "shows";
    return "both";
}

// every title has the same chance. `last` only sits out when spinning again
export function pickWinner(pool: LibraryItem[], last: LibraryItem | null = null, random = Math.random): LibraryItem | null {
    const candidates = pool.length > 1 && last ? pool.filter(item => item._id !== last._id) : pool;
    return candidates[Math.floor(random() * candidates.length)] ?? null;
}

// the posters on the strip, with the winner at STOP. `visible` are the ones already on screen
export function buildStrip(pool: LibraryItem[], winner: LibraryItem, visible: LibraryItem[] = [], random = Math.random): LibraryItem[] {
    const strip = visible.slice(0, STOP);
    // half of a small library, so there's always another title left for the place before the winner
    const spread = pool.length > 1 ? Math.min(SPREAD, Math.max(1, Math.floor((pool.length - 1) / 2))) : 0;
    while (strip.length < LENGTH) {
        const at = strip.length;
        if (at === STOP) {
            strip.push(winner);
            continue;
        }
        const near = new Set(spread > 0 ? strip.slice(-spread).map(item => item._id) : []);
        const free = pool.filter(item => !near.has(item._id));
        // keeps the winner from showing up right before it's drawn
        const better = at < STOP && at >= STOP - spread ? free.filter(item => item._id !== winner._id) : free;
        const choices = better.length ? better : free;
        strip.push(choices[Math.floor(random() * choices.length)]);
    }
    return strip;
}

// the same page a click on the poster in the library opens
export function detailHref(item: LibraryItem): string {
    const parts = [item.type, item._id];
    if (item.behaviorHints?.defaultVideoId) parts.push(item.behaviorHints.defaultVideoId);
    return `#/detail/${parts.map(encodeURIComponent).join("/")}`;
}

export function posterSources(item: LibraryItem): string[] {
    const imdb = /^tt\d+$/.test(item._id) ? `https://images.metahub.space/poster/medium/${item._id}/img` : null;
    return [...new Set([item.poster, imdb])].filter((url): url is string => typeof url === "string" && /^https?:/.test(url));
}
