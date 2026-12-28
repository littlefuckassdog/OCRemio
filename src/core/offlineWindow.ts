// Shown when Stremio's page can't be loaded, so downloads can still be watched. The page is Stremio's
// website. It keeps a copy of itself after the first visit and then opens without internet too, this is
// for when that copy is missing. Videos open in the computer's own player here.
import { app, BrowserWindow, shell } from "electron";
import { existsSync } from "fs";
import { URLS } from "../constants";
import DownloadLibrary, { type LibraryItem } from "../utils/DownloadLibrary";
import { escapeHtml } from "../utils/escapeHtml";
import { MEDIA_FILE_EXT } from "../utils/launchSecurity";
import { getLogger } from "../utils/logger";

const logger = getLogger("OfflineWindow");
const ERR_ABORTED = -3; // another page was opened instead
const ACTION = "ocremio-offline:"; // what the links in the page start with

function row({ name, season, episode, title, size, token }: LibraryItem): string {
    const detail = [episode == null ? "" : `S${season ?? 1}E${episode}`, title === name ? "" : title, `${(size / 1e9).toFixed(1)} GB`].filter(Boolean).join(" · ");
    return `<a href="${ACTION}play/${token}"><b>${escapeHtml(name)}</b><span>${escapeHtml(detail)}</span></a>`;
}

const page = (videos: LibraryItem[]) => `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>OCRemio</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; padding: 48px 24px; background: #0c0b11; color: #f2f0f7; font: 15px "Segoe UI", system-ui, sans-serif; user-select: none; }
  main { max-width: 640px; margin: auto; }
  h1 { margin: 0 0 6px; font-size: 26px; }
  p { margin: 0 0 20px; color: #b5adc8; line-height: 1.5; }
  a { color: inherit; text-decoration: none; }
  .again { display: inline-block; margin-bottom: 32px; padding: 10px 20px; border-radius: 20px; background: #7b5bf5; font-weight: 600; }
  .list a { display: flex; justify-content: space-between; gap: 16px; padding: 14px 16px; background: rgba(255,255,255,.06); border-bottom: 1px solid rgba(255,255,255,.08); }
  .list a:first-child { border-radius: 12px 12px 0 0; } .list a:last-child { border-radius: 0 0 12px 12px; border: 0; } .list a:only-child { border-radius: 12px; }
  .list a:hover { background: rgba(255,255,255,.12); }
  .list span { color: #b5adc8; text-align: right; }
  a:focus-visible { outline: 2px solid #a98bff; outline-offset: 2px; }
</style></head><body><main>
  <h1>Stremio can't be reached</h1>
  <p>${videos.length ? "You can still watch what you downloaded. It opens in your computer's video player." : "There's nothing downloaded to watch without internet."}</p>
  <a class="again" href="${ACTION}again">Try again</a>
  <div class="list">${videos.map(row).join("")}</div>
</main></body></html>`;

let open: BrowserWindow | null = null;
let failed = false; // the main window has nothing to show

async function show(main: BrowserWindow): Promise<void> {
    if (open) return;
    const win = open = new BrowserWindow({
        ...main.getBounds(),
        backgroundColor: "#0c0b11",
        title: "OCRemio",
        webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    win.setMenu(null);
    win.on("closed", () => {
        open = null;
        if (failed && !main.isDestroyed()) app.quit();
    });

    const videos = await DownloadLibrary.listAll().catch(() => []);
    if (win.isDestroyed()) return;
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (event) => {
        event.preventDefault();
        if (!event.url.startsWith(ACTION)) return;
        const [action, token] = event.url.slice(ACTION.length).split("/");
        if (action === "again") {
            failed = false;
            main.show();
            void main.loadURL(URLS.STREMIO_WEB).catch(() => {}); // did-fail-load says so
            win.close();
            return;
        }
        const path = videos.find(video => video.token === token)?.path;
        if (!path || !existsSync(path) || !MEDIA_FILE_EXT.test(path)) return;
        void shell.openPath(path).then(error => { if (error) logger.error(`Could not open a download: ${error}`); });
    });
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(page(videos))}`);
    if (!main.isDestroyed()) main.hide();
}

export function watchForOffline(main: BrowserWindow): void {
    const openInstead = () => void show(main).catch(err => logger.error(`Could not show the offline page: ${err}`));
    main.webContents.on("did-fail-load", (_event, code, description, _url, isMainFrame) => {
        if (!isMainFrame || code === ERR_ABORTED) return;
        logger.warn(`Stremio's page didn't load: ${description}`);
        failed = true;
        openInstead();
    });
    // from the tray, or by starting the app again
    main.on("show", () => {
        if (!failed) return;
        main.hide();
        if (open) open.focus();
        else openInstead();
    });
}
