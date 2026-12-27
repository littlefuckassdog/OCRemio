// Takes a movie out of the library once it was watched to the end. Never a series.
//
// Stremio only saves the final state after the player closed: it puts the position back to 0
// when you got past 90%. We wait for that, removing earlier can leave the movie in Continue
// Watching. Only when another title opens right on top of the player, Stremio never saves the one
// before. Then there's nothing to wait for, and nothing that could bring it back.
import { STORAGE_KEYS } from "../../../constants";
import { escapeHtml } from "../../../utils/escapeHtml";
import { readFlag, writeFlag } from "../../../utils/flags";
import Helpers from "../../../utils/Helpers";
import { getLogger } from "../../../utils/logger";
import { isInLibrary, readLibrary } from "../libraryItems";
import { evalWithin } from "../stremioCore";
import { createFeatureLoop } from "./featureLoop";
import { FinishedTracker, WatchedMovie } from "./finishedTracker";
import { getVideo, isPlayerRoute, routeIds } from "./playerPage";

const logger = getLogger("RemoveFinished");
const SAVE_TIMEOUT_MS = 20_000;
const REPLACED_TIMEOUT_MS = 3000;
const REMOVE_TIMEOUT_MS = 5000;
const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

const tracker = new FinishedTracker();
const removing = new Set<string>();
let sampling = false;

export const isRemoveFinishedEnabled = () => readFlag(STORAGE_KEYS.REMOVE_FINISHED, true);

export function setRemoveFinishedEnabled(on: boolean): void {
    writeFlag(STORAGE_KEYS.REMOVE_FINISHED, on);
    loop.sync();
}

async function until(done: () => boolean, timeoutMs: number): Promise<boolean> {
    for (const end = Date.now() + timeoutMs; Date.now() < end; await wait(250)) {
        if (done()) return true;
    }
    return done();
}

// Stremio saved it after we started watching, and put it back to the beginning
function isSaved(movie: WatchedMovie): boolean {
    const item = readLibrary().get(movie.id);
    return item?.state?.timeOffset === 0 && Date.parse(item._mtime ?? "") >= movie.startedAt;
}

export async function removeWhenSaved(movie: WatchedMovie, replaced = false): Promise<void> {
    if (removing.has(movie.id)) return;
    removing.add(movie.id);
    try {
        const playingAgain = () => tracker.playing === movie.id || (isPlayerRoute() && routeIds()?.id === movie.id);
        const saved = await until(() => playingAgain() || isSaved(movie), replaced ? REPLACED_TIMEOUT_MS : SAVE_TIMEOUT_MS);
        // the switch may have been turned off meanwhile
        if ((!saved && !replaced) || playingAgain() || !isRemoveFinishedEnabled()) return;

        const item = readLibrary().get(movie.id);
        if (item?.type !== "movie" || !isInLibrary(item)) return;

        // ids come from add-ons, and this ends up as code: encoded they can't contain quotes or backslashes
        const id = `decodeURIComponent("${encodeURIComponent(movie.id)}")`;
        await evalWithin(`core.dispatch({ action: "Ctx", args: { action: "RemoveFromLibrary", args: ${id} } })`);
        if (!await until(() => !isInLibrary(readLibrary().get(movie.id)), REMOVE_TIMEOUT_MS)) {
            logger.warn(`Stremio did not remove ${movie.id} from the library`);
            return;
        }
        logger.info(`Removed ${movie.id} from the library, it was watched to the end`);
        Helpers.createToast("removeFinished", "Removed from Library", `You finished ${escapeHtml(item.name || movie.name)}`, "success", 5000);
    } catch (err) {
        logger.error(`Could not remove ${movie.id} from the library: ${err}`);
    } finally {
        removing.delete(movie.id);
    }
}

function finish(movie: WatchedMovie | null, replaced = false): void {
    if (movie) void removeWhenSaved(movie, replaced);
}

interface CorePlayer {
    id: string;
    type: string;
    name: string;
    time: number;
}

async function tick(): Promise<void> {
    if (sampling) return;
    if (!isPlayerRoute()) {
        finish(tracker.close());
        return;
    }
    sampling = true;
    try {
        const hash = location.hash;
        // the libraryItem in here only has the id and the position
        const player = await evalWithin<CorePlayer>(`core.getState("player").then(p => p && p.libraryItem && p.metaItem && p.metaItem.content ? {
            id: p.libraryItem._id, type: p.metaItem.content.type, name: p.metaItem.content.name,
            time: p.libraryItem.state.timeOffset } : null)`);
        // moved on while we waited, or Stremio still has the one before
        if (location.hash !== hash || !loop.running || typeof player?.id !== "string" || player.id !== routeIds()?.id) return;
        const video = getVideo();
        finish(tracker.sample({ ...player, video: video ? { time: video.currentTime, duration: video.duration } : null }, Date.now()), true);
    } finally {
        sampling = false;
    }
}

const loop = createFeatureLoop({
    isEnabled: isRemoveFinishedEnabled,
    tick: () => void tick().catch(err => logger.warn(`Could not read the player: ${err}`)),
    intervalMs: 1000,
    onStop: () => { tracker.close(); },
});

export function setupRemoveFinished(): void {
    loop.setup();
}
