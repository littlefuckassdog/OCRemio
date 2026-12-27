// This build keeps its data in its own folder, <appData>/stremio-reimagined, so neither the
// original app nor its uninstaller can touch it. On the first start the data of the original
// (or of Stremio Enhanced, which it came from) is copied over so people keep their
// login/settings/themes. Has to be imported first in main.ts, before anything opens the folder.
import { app } from "electron";
import { cpSync, existsSync } from "fs";
import { basename, join } from "path";

export const DATA_FOLDER = "stremio-reimagined";
const OLD_DATA_FOLDERS = ["stremio-premium", "stremio-enhanced"];
// Chromium rebuilds these anyway, and the lock belongs to an app that may be running
const SKIP = new Set(["Cache", "Code Cache", "GPUCache", "DawnGraphiteCache", "DawnWebGPUCache", "Crashpad", "logs", "lockfile"]);

// tests run on their own data
if (!app.isPackaged && process.env.STREMIO_REIMAGINED_APPDATA) {
    app.setPath("appData", process.env.STREMIO_REIMAGINED_APPDATA);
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
