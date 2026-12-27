// The page's side of controllers/traktController.ts. Not part of StremioEnhancedAPI: plugins
// have no business with the Trakt account.
import { ipcRenderer } from "electron";
import { IPC_CHANNELS } from "../../constants";
import type { TraktHistoryPage, TraktHistoryResult, TraktImportItem, TraktImportProgress, TraktImportResult, TraktStatus } from "../../interfaces/TraktTypes";

// returns the function that stops listening
function listen<T>(channel: string, callback: (payload: T) => void): () => void {
    const handler = (_: Electron.IpcRendererEvent, payload: T) => callback(payload);
    ipcRenderer.on(channel, handler);
    return () => { ipcRenderer.removeListener(channel, handler); };
}

export const traktAPI = {
    getStatus: (): Promise<TraktStatus> => ipcRenderer.invoke(IPC_CHANNELS.TRAKT_GET_STATUS),
    onStatus: (callback: (status: TraktStatus) => void) => listen(IPC_CHANNELS.TRAKT_STATUS_CHANGED, callback),
    // "" removes it. changing it also signs out
    setClientId: (clientId: string): Promise<TraktStatus> => ipcRenderer.invoke(IPC_CHANNELS.TRAKT_SET_CLIENT_ID, clientId),
    // answers when the code is ready to show, or when it failed
    connect: (): Promise<TraktStatus> => ipcRenderer.invoke(IPC_CHANNELS.TRAKT_CONNECT),
    cancelConnect: (): Promise<void> => ipcRenderer.invoke(IPC_CHANNELS.TRAKT_CANCEL_CONNECT),
    // opens in the normal browser: where the code goes, or where a Trakt app is made
    openPage: (page: "verify" | "new-app"): Promise<void> => ipcRenderer.invoke(IPC_CHANNELS.TRAKT_OPEN_PAGE, page),
    disconnect: (): Promise<TraktStatus> => ipcRenderer.invoke(IPC_CHANNELS.TRAKT_DISCONNECT),
    // asks for confirmation first, null when that was cancelled
    importMovies: (items: TraktImportItem[]): Promise<TraktImportResult | null> => ipcRenderer.invoke(IPC_CHANNELS.TRAKT_IMPORT, items),
    onImportProgress: (callback: (progress: TraktImportProgress) => void) => listen(IPC_CHANNELS.TRAKT_IMPORT_PROGRESS, callback),
    // the full history, newest first. onHistoryPage gets the parts while it loads
    loadHistory: (refresh = false): Promise<TraktHistoryResult> => ipcRenderer.invoke(IPC_CHANNELS.TRAKT_LOAD_HISTORY, refresh),
    onHistoryPage: (callback: (page: TraktHistoryPage) => void) => listen(IPC_CHANNELS.TRAKT_HISTORY_PAGE, callback),
};
