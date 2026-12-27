// What the main process and the page tell each other about Trakt. Tokens are never part of it.

export interface TraktSignIn {
    userCode: string;
    // when the code stops working, ms since epoch
    expiresAt: number;
}

export interface TraktStatus {
    clientId: string | null;
    connected: boolean;
    username: string | null;
    // set while waiting for the code to be entered on Trakt
    signIn: TraktSignIn | null;
    // why the last sign-in ended or the connection was lost, ready to show
    message: string | null;
}

export type TraktErrorCode =
    | "not_connected"   // never signed in, or signed out
    | "expired"         // Trakt no longer accepts the sign-in
    | "bad_client_id"
    | "list_full"
    | "rate_limited"
    | "network"
    | "cancelled"
    | "busy"
    | "failed";

export interface TraktFailure {
    code: TraktErrorCode;
    message: string;
}

export interface TraktImportItem {
    // Stremio's id: tt123, tmdb:123, or something else that Trakt can't use
    id: string;
    name: string;
    // when it was added to the library, ms since epoch
    addedAt: number;
}

export interface TraktImportResult {
    added: number;
    existing: number;
    // Trakt doesn't know the id, or it's an id Trakt can't use
    notMatched: string[];
    // didn't fit in the watchlist, or not reached because of `error`
    leftOut: string[];
    error: TraktFailure | null;
}

export interface TraktImportProgress {
    done: number;
    total: number;
}

export interface TraktHistoryEntry {
    // Trakt's id of this play. the same title watched twice has two
    id: number;
    // ISO date, UTC
    watchedAt: string;
    type: "movie" | "episode";
    // movie or show title
    title: string;
    year: number | null;
    // imdb id of the movie or show
    imdb: string | null;
    poster: string | null;
    // episodes only
    season: number | null;
    episode: number | null;
    episodeTitle: string | null;
}

// sent while the history loads, newest first
export interface TraktHistoryPage {
    loadId: number;
    entries: TraktHistoryEntry[];
    loaded: number;
    // null while Trakt hasn't said
    total: number | null;
}

export type TraktHistoryResult =
    | { ok: true; entries: TraktHistoryEntry[] }
    | { ok: false; error: TraktFailure };
