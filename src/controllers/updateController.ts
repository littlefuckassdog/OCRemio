// Looks on GitHub for a newer OCRemio. It only tells the page, nothing is downloaded or installed.
import { app, ipcMain, shell } from "electron";
import { IPC_CHANNELS, URLS } from "../constants";
import Updater from "../core/Updater";
import { getLogger } from "../utils/logger";
import { isNewer, publicRelease } from "../utils/releases";
import type { Release } from "../utils/releases";

const logger = getLogger("UpdateController");
const CHECK_MS = 6 * 60 * 60_000;
// after a failed check, for example without internet
const RETRY_MS = 15 * 60_000;
const TIMEOUT_MS = 15_000;

let update: Release | null = null;
let nextCheck = 0;
let checking: Promise<void> | null = null;

// tests use a server on this computer. never in the installed app
function releasesUrl(): string {
    const url = app.isPackaged ? undefined : process.env.OCREMIO_RELEASES_API;
    return url && /^http:\/\/127\.0\.0\.1:\d+$/.test(url) ? url : URLS.RELEASES_API;
}

async function check(): Promise<void> {
    const current = Updater.getCurrentVersion();
    try {
        const response = await fetch(releasesUrl(), {
            headers: { Accept: "application/vnd.github+json", "User-Agent": `OCRemio/${current}` },
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
        const latest = publicRelease(await response.json());
        update = latest && isNewer(latest.version, current) ? latest : null;
        nextCheck = Date.now() + CHECK_MS;
    } catch (error) {
        logger.warn("Could not check for a new version: " + (error as Error).message);
        nextCheck = Date.now() + RETRY_MS;
    }
}

// the new version's number, or null
async function getUpdate(): Promise<string | null> {
    if (Date.now() >= nextCheck) await (checking ??= check().finally(() => { checking = null; }));
    return update?.version ?? null;
}

export const updateController = {
    initIPC: () => {
        ipcMain.handle(IPC_CHANNELS.UPDATE_GET, getUpdate);
        ipcMain.handle(IPC_CHANNELS.UPDATE_OPEN, async () => {
            if (update) await shell.openExternal(URLS.RELEASE_PAGE + update.tag);
        });
    },
};
