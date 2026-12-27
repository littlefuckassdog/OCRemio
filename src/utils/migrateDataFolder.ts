// This build keeps its data in its own folder, <appData>/ocremio, so neither the original app
// nor its uninstaller can touch it. On the first start the data of this app under its earlier name,
// of the original, or of Stremio Enhanced (which that came from) is copied over so people keep
// their login/settings/themes. The first one that exists wins, and it stays as it is.
// Has to be imported first in main.ts, before anything opens the folder.
import { app } from "electron";
import { cpSync, existsSync } from "fs";
import { basename, join } from "path";

export const DATA_FOLDER = "ocremio";
const OLD_DATA_FOLDERS = ["stremio-reimagined", "stremio-premium", "stremio-enhanced"];
// Chromium rebuilds these anyway, and the lock belongs to an app that may be running
const SKIP = new Set(["Cache", "Code Cache", "GPUCache", "DawnGraphiteCache", "DawnWebGPUCache", "Crashpad", "logs", "lockfile"]);

// tests run on their own data
if (!app.isPackaged && process.env.OCREMIO_APPDATA) {
    app.setPath("appData", process.env.OCREMIO_APPDATA);
}

try {
    const base = app.getPath("appData");
    const to = join(base, DATA_FOLDER);
    const from = OLD_DATA_FOLDERS.map(name => join(base, name)).find(dir => existsSync(dir));
    if (from && !existsSync(to)) {
        cpSync(from, to, {
            recursive: true,
            filter: src => src === from || !SKIP.has(basename(src)),
        });
    }
} catch (err) {
    // better to start fresh than not start at all
    console.warn(`Could not copy the old data folder: ${err}`);
}
