// Trakt account, watchlist import and history. All of it runs here, so the page (and the plugins
// in it) never gets to see a token.
import { app, BrowserWindow, dialog, ipcMain, safeStorage, shell } from "electron";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { IPC_CHANNELS, URLS } from "../constants";
import Updater from "../core/Updater";
import { getLogger } from "../utils/logger";
import { TraktAccount, TraktClient, TraktError, toFailure } from "../trakt/traktClient";
import type { TraktHistoryEntry, TraktHistoryPage, TraktHistoryResult, TraktImportItem, TraktImportResult, TraktSignIn, TraktStatus } from "../interfaces/TraktTypes";

const logger = getLogger("TraktController");
const EMPTY: TraktAccount = { clientId: null, username: null, tokens: null };
const MAX_IMPORT = 50_000;

let file = "";
let client: TraktClient;
let signIn: { abort: AbortController; shown: TraktSignIn | null; url: string | null } | null = null;
let message: string | null = null;
let importing = false;
// stops what's running when the account goes away
let session = new AbortController();
let history: { version: string | null; entries: TraktHistoryEntry[] } | null = null;
let historyLoad: Promise<TraktHistoryResult> | null = null;
let historyLoadId = 0;

// The tokens are encrypted for this Windows user, the rest is plain.
function load(): TraktAccount {
    try {
        const saved = JSON.parse(readFileSync(file, "utf-8"));
        const account: TraktAccount = { ...EMPTY, clientId: saved.clientId ?? null, username: saved.username ?? null };
        if (saved.tokens) {
            try {
                account.tokens = JSON.parse(safeStorage.decryptString(Buffer.from(saved.tokens, "base64")));
            } catch (err) {
                logger.warn(`Could not read the saved Trakt sign-in: ${err}`);
                message = "The saved Trakt sign-in couldn't be read. Connect again.";
            }
        }
        return account;
    } catch {
        return { ...EMPTY };
    }
}

function save({ clientId, username, tokens }: TraktAccount): void {
    const encrypted = tokens ? safeStorage.encryptString(JSON.stringify(tokens)).toString("base64") : null;
    // write next to it and swap, a half written file would lose the sign-in
    writeFileSync(`${file}.tmp`, JSON.stringify({ clientId, username, tokens: encrypted }), { mode: 0o600 });
    renameSync(`${file}.tmp`, file);
}

function status(): TraktStatus {
    return {
        clientId: client.clientId,
        connected: client.connected,
        username: client.username,
        signIn: signIn?.shown ?? null,
        message,
    };
}

function send(channel: string, payload: unknown): void {
    for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) win.webContents.send(channel, payload);
    }
}

let wasConnected = false;
// the person is signing out themselves, that needs no explanation
let leaving = false;
function changed(): void {
    // the sign-in ran out or was removed: nothing of that account stays around
    if (wasConnected && !client.connected) {
        endSession();
        if (!leaving) message = "Your Trakt sign-in has ended. Connect again.";
    }
    wasConnected = client.connected;
    send(IPC_CHANNELS.TRAKT_STATUS_CHANGED, status());
}

function endSession(): void {
    session.abort();
    session = new AbortController();
    history = null;
    historyLoad = null;
}

function setClientId(value: unknown): TraktStatus {
    const clientId = typeof value === "string" ? value.trim() : "";
    if (clientId && !/^[\w-]{16,128}$/.test(clientId)) {
        message = "That doesn't look like a Trakt Client ID. Copy the whole Client ID from your Trakt app.";
    } else if (clientId !== (client.clientId ?? "")) {
        signIn?.abort.abort();
        message = null;
        leaving = true;
        try {
            client.setClientId(clientId || null);
        } finally {
            leaving = false;
        }
    }
    changed();
    return status();
}

// answers once the code is there (or it failed), the rest comes as status changes
function connect(): Promise<TraktStatus> {
    if (signIn || client.connected) return Promise.resolve(status());
    if (!safeStorage.isEncryptionAvailable()) {
        message = "This computer can't store the sign-in safely, so Trakt can't be connected.";
        changed();
        return Promise.resolve(status());
    }
    const current = { abort: new AbortController(), shown: null as TraktSignIn | null, url: null as string | null };
    signIn = current;
    message = null;
    return new Promise(resolve => {
        const report = () => { changed(); resolve(status()); };
        client.signIn((shown, url) => {
            current.shown = shown;
            current.url = url;
            report();
        }, current.abort.signal).then(
            () => { message = null; logger.info("Trakt connected"); },
            err => {
                // cancelled here needs no explanation, declined on Trakt does
                message = current.abort.signal.aborted ? null : toFailure(err).message;
                if (!(err instanceof TraktError)) logger.error(`Trakt sign-in failed: ${err}`);
            },
        ).finally(() => {
            if (signIn === current) signIn = null;
            report();
        });
    });
}

function openPage(page: unknown): void {
    const url = page === "verify" ? signIn?.url : page === "new-app" ? URLS.TRAKT_NEW_APP : null;
    // the address comes from Trakt's answer
    if (url && /^https:\/\/([\w-]+\.)*trakt\.tv(\/|$)/.test(url)) void shell.openExternal(url);
}

async function disconnect(): Promise<TraktStatus> {
    message = null;
    leaving = true;
    try {
        await client.signOut();
    } finally {
        leaving = false;
    }
    return status();
}

function readItems(value: unknown): TraktImportItem[] {
    const items = new Map<string, TraktImportItem>();
    for (const item of Array.isArray(value) ? value.slice(0, MAX_IMPORT) : []) {
        if (typeof item?.id !== "string" || !item.id) continue;
        items.set(item.id, {
            id: item.id,
            name: typeof item.name === "string" && item.name ? item.name : item.id,
            addedAt: Number.isFinite(item.addedAt) ? item.addedAt : 0,
        });
    }
    return [...items.values()];
}

// null when the person said no
async function importMovies(value: unknown): Promise<TraktImportResult | null> {
    const items = readItems(value);
    const failed = (code: "busy" | "not_connected" | "failed", text: string): TraktImportResult =>
        ({ added: 0, existing: 0, notMatched: [], leftOut: [], error: { code, message: text } });
    if (importing) return failed("busy", "An import is already running.");
    if (!client.connected) return failed("not_connected", "Connect your Trakt account in Settings > Player first.");
    if (!items.length) return failed("failed", "There are no movies in your library.");

    importing = true;
    try {
        // a real dialog, a plugin can't click it
        const options: Electron.MessageBoxOptions = {
            type: "question",
            title: "Import to Trakt",
            message: `Add ${items.length === 1 ? "1 movie" : `${items.length.toLocaleString()} movies`} from your Stremio library to your Trakt watchlist${client.username ? ` (${client.username})` : ""}?`,
            detail: "Movies that are already there are skipped. If they don't all fit, the ones you added last go first. Your Stremio library doesn't change.",
            buttons: ["Import", "Cancel"],
            defaultId: 0,
            cancelId: 1,
            noLink: true,
        };
        const win = BrowserWindow.getAllWindows()[0];
        const { response } = win ? await dialog.showMessageBox(win, options) : await dialog.showMessageBox(options);
        if (response !== 0) return null;
        const result = await client.importMovies(items, session.signal, progress => send(IPC_CHANNELS.TRAKT_IMPORT_PROGRESS, progress));
        logger.info(`Trakt import: ${result.added} added, ${result.existing} there, ${result.notMatched.length} not matched, ${result.leftOut.length} left out${result.error ? ` (${result.error.code})` : ""}`);
        return result;
    } finally {
        importing = false;
    }
}

async function readHistory(refresh: boolean, loadId: number, signal: AbortSignal): Promise<TraktHistoryResult> {
    try {
        const version = await client.historyVersion(signal);
        if (!refresh && history && version && history.version === version) return { ok: true, entries: history.entries };
        const entries = await client.history(signal, (page, loaded, total) => {
            const payload: TraktHistoryPage = { loadId, entries: page, loaded, total };
            send(IPC_CHANNELS.TRAKT_HISTORY_PAGE, payload);
        });
        if (signal.aborted) throw new TraktError("cancelled", "Cancelled.");
        history = { version, entries };
        return { ok: true, entries };
    } catch (err) {
        if (!(err instanceof TraktError)) logger.error(`Could not load the Trakt history: ${err}`);
        return { ok: false, error: toFailure(err) };
    }
}

// one at a time, whoever asks meanwhile gets the same answer
function loadHistory(refresh: boolean): Promise<TraktHistoryResult> {
    if (historyLoad) return historyLoad;
    const load = readHistory(refresh, ++historyLoadId, session.signal).finally(() => {
        if (historyLoad === load) historyLoad = null;
    });
    historyLoad = load;
    return load;
}

// tests use a server on this computer. never in the installed app
function baseUrl(name: string, fallback: string): string {
    const url = app.isPackaged ? undefined : process.env[name];
    return url && /^http:\/\/127\.0\.0\.1:\d+$/.test(url) ? url : fallback;
}

export const traktController = {
    initIPC: (userDataPath: string) => {
        file = join(userDataPath, "trakt.json");
        client = new TraktClient({
            apiUrl: baseUrl("STREMIO_REIMAGINED_TRAKT_API", URLS.TRAKT_API),
            authUrl: baseUrl("STREMIO_REIMAGINED_TRAKT_AUTH", URLS.TRAKT_AUTH),
            userAgent: `Stremio-Reimagined/${Updater.getCurrentVersion()}`,
            load,
            save,
            onChange: changed,
        });
        wasConnected = client.connected;

        ipcMain.handle(IPC_CHANNELS.TRAKT_GET_STATUS, status);
        ipcMain.handle(IPC_CHANNELS.TRAKT_SET_CLIENT_ID, (_, clientId: unknown) => setClientId(clientId));
        ipcMain.handle(IPC_CHANNELS.TRAKT_CONNECT, connect);
        ipcMain.handle(IPC_CHANNELS.TRAKT_CANCEL_CONNECT, () => signIn?.abort.abort());
        ipcMain.handle(IPC_CHANNELS.TRAKT_OPEN_PAGE, (_, page: unknown) => openPage(page));
        ipcMain.handle(IPC_CHANNELS.TRAKT_DISCONNECT, disconnect);
        ipcMain.handle(IPC_CHANNELS.TRAKT_IMPORT, (_, items: unknown) => importMovies(items));
        ipcMain.handle(IPC_CHANNELS.TRAKT_LOAD_HISTORY, (_, refresh: unknown) => loadHistory(refresh === true));
    },
};
