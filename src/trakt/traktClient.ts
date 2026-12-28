// Everything we say to Trakt. No Electron in here, so it can be tested against a fake server.
// API reference: https://developer.trakt.tv (openapi.json has the exact fields)
import type {
    TraktErrorCode, TraktHistoryEntry, TraktImportItem, TraktImportProgress, TraktImportResult, TraktSignIn,
} from "../interfaces/TraktTypes";

export class TraktError extends Error {
    constructor(readonly code: TraktErrorCode, message: string) {
        super(message);
    }
}

export interface TraktTokens {
    accessToken: string;
    refreshToken: string;
    // ms since epoch
    expiresAt: number;
}

// what's kept between starts
export interface TraktAccount {
    clientId: string | null;
    username: string | null;
    tokens: TraktTokens | null;
}

export interface TraktClientOptions {
    apiUrl: string;
    authUrl: string;
    userAgent: string;
    load: () => TraktAccount;
    // has to be on disk when it returns, a refresh token only works once
    save: (account: TraktAccount) => void;
    // the connection was lost, or made
    onChange?: () => void;
    // shorter in tests
    writeGapMs?: number;
    fetch?: typeof fetch;
}

// Trakt only checks that it's there. has to match the redirect URI of the Trakt app
const REDIRECT_URI = "urn:ietf:wg:oauth:2.0:oob";
const REQUEST_TIMEOUT_MS = 30_000;
const PAGE_SIZE = 250;
const MAX_PAGES = 2000;
const IMPORT_BATCH = 100;
// refresh a bit early so a token can't run out halfway through
const REFRESH_EARLY_MS = 60 * 60 * 1000;
const MAX_WAIT_MS = 60_000;
const MAX_TRIES = 4;

const EXPIRED = "Your Trakt sign-in has expired. Connect again in Settings > Features.";
const NETWORK = "Couldn't reach Trakt. Check your internet connection and try again.";

export function wait(ms: number, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        const cancelled = () => reject(new TraktError("cancelled", "Cancelled."));
        if (signal?.aborted) return cancelled();
        const onAbort = () => { clearTimeout(timer); cancelled(); };
        const timer = setTimeout(() => { signal?.removeEventListener("abort", onAbort); resolve(); }, ms);
        signal?.addEventListener("abort", onAbort, { once: true });
    });
}

function humanWait(ms: number): string {
    const seconds = Math.ceil(ms / 1000);
    return seconds < 90 ? `${seconds} seconds` : `${Math.ceil(seconds / 60)} minutes`;
}

// Stremio's ids: tt123 or tmdb:123. anything else (kitsu:, mal:, addon ids) Trakt can't look up
export function toTraktIds(id: string): { imdb: string } | { tmdb: number } | null {
    if (/^tt\d+$/.test(id)) return { imdb: id };
    const tmdb = id.match(/^tmdb:(\d+)$/);
    const number = tmdb ? Number(tmdb[1]) : 0;
    return Number.isSafeInteger(number) && number > 0 ? { tmdb: number } : null;
}

// Trakt's image paths come without the https://
function imageUrl(images: any): string | null {
    const raw = images?.poster?.[0];
    if (typeof raw !== "string" || !raw) return null;
    try {
        const url = new URL(/^https?:\/\//.test(raw) ? raw : `https://${raw}`);
        return url.protocol === "https:" && /(^|\.)trakt\.tv$/.test(url.hostname) ? url.href : null;
    } catch {
        return null;
    }
}

const numberOr = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) ? value : null;
const textOr = (value: unknown): string | null => typeof value === "string" && value ? value : null;

function toHistoryEntry(raw: any): TraktHistoryEntry | null {
    const type = raw?.type;
    const item = type === "movie" ? raw.movie : type === "episode" ? raw.show : null;
    if (!item || typeof raw.id !== "number" || Number.isNaN(Date.parse(raw.watched_at))) return null;
    const imdb = textOr(item.ids?.imdb);
    return {
        id: raw.id,
        watchedAt: raw.watched_at,
        type,
        title: textOr(item.title) ?? "Unknown title",
        year: numberOr(item.year),
        imdb: imdb && /^tt\d+$/.test(imdb) ? imdb : null,
        poster: imageUrl(item.images),
        season: type === "episode" ? numberOr(raw.episode?.season) : null,
        episode: type === "episode" ? numberOr(raw.episode?.number) : null,
        episodeTitle: type === "episode" ? textOr(raw.episode?.title) : null,
    };
}

interface Reply {
    status: number;
    headers: Headers;
    body: any;
}

interface RequestOptions {
    method?: "GET" | "POST";
    body?: unknown;
    signal?: AbortSignal;
}

export class TraktClient {
    private account: TraktAccount;
    private refreshing: Promise<void> | null = null;
    private lastWrite = 0;
    private readonly fetch: typeof fetch;

    constructor(private readonly options: TraktClientOptions) {
        this.account = options.load();
        this.fetch = options.fetch ?? fetch;
    }

    get clientId(): string | null { return this.account.clientId; }
    get username(): string | null { return this.account.username; }
    get connected(): boolean { return this.account.tokens !== null; }

    private update(change: Partial<TraktAccount>): void {
        const next = { ...this.account, ...change };
        // in memory first: if the disk is full the new token still works until the app closes
        this.account = next;
        this.options.save(next);
        this.options.onChange?.();
    }

    setClientId(clientId: string | null): void {
        this.update({ clientId, username: null, tokens: null });
    }

    // --- requests ---

    private async send(url: string, { method = "GET", body, signal }: RequestOptions, headers: Record<string, string>): Promise<Reply> {
        const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
        try {
            const res = await this.fetch(url, {
                method,
                headers: { "Content-Type": "application/json", "User-Agent": this.options.userAgent, ...headers },
                body: body === undefined ? undefined : JSON.stringify(body),
                signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
            });
            // errors often have an empty or non-JSON body
            const text = await res.text();
            let parsed: any = null;
            try { parsed = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
            return { status: res.status, headers: res.headers, body: parsed };
        } catch {
            if (signal?.aborted) throw new TraktError("cancelled", "Cancelled.");
            throw new TraktError("network", NETWORK);
        }
    }

    private auth(path: string, body: Record<string, string>, signal?: AbortSignal): Promise<Reply> {
        return this.send(`${this.options.authUrl}${path}`, { method: "POST", body, signal }, {});
    }

    // signed request to the API. renews the token and waits out rate limits when needed
    private async api(path: string, options: RequestOptions = {}): Promise<Reply> {
        let renewed = false;
        for (let attempt = 1; ; attempt++) {
            const token = await this.accessToken();
            if (options.method === "POST") await this.waitForWrite(options.signal);
            const reply = await this.send(`${this.options.apiUrl}${path}`, options, {
                "trakt-api-key": this.account.clientId ?? "",
                "trakt-api-version": "2",
                Authorization: `Bearer ${token}`,
            });
            if (reply.status >= 200 && reply.status < 300) return reply;

            if (reply.status === 401) {
                if (renewed) {
                    this.loseConnection(token);
                    throw new TraktError("expired", EXPIRED);
                }
                renewed = true;
                // someone else may have renewed it while we waited
                if (this.account.tokens?.accessToken === token) await this.renew();
                continue;
            }
            if (reply.status === 429 || reply.status >= 500) {
                const header = Number(reply.headers.get("Retry-After"));
                const pause = Number.isFinite(header) && header > 0 ? header * 1000 : 1000 * 2 ** attempt;
                if (attempt < MAX_TRIES && pause <= MAX_WAIT_MS) {
                    await wait(pause, options.signal);
                    continue;
                }
                if (reply.status === 429) {
                    throw new TraktError("rate_limited", `Trakt is asking for a break. Try again in ${humanWait(pause)}.`);
                }
                throw new TraktError("network", `Trakt is having problems right now (error ${reply.status}). Try again later.`);
            }
            if (reply.status === 420) throw new TraktError("list_full", "Your Trakt watchlist is full.");
            if (reply.status === 403) throw new TraktError("bad_client_id", "Trakt didn't accept your Client ID. Check it in Settings > Features.");
            if (reply.status === 423) throw new TraktError("failed", "Your Trakt account is locked. Contact Trakt support.");
            throw new TraktError("failed", `Trakt answered with an error (${reply.status}).`);
        }
    }

    // Trakt allows one write per second
    private async waitForWrite(signal?: AbortSignal): Promise<void> {
        const gap = this.options.writeGapMs ?? 1100;
        const pause = this.lastWrite + gap - Date.now();
        if (pause > 0) await wait(pause, signal);
        this.lastWrite = Date.now();
    }

    // --- sign-in ---

    private async accessToken(): Promise<string> {
        if (!this.account.tokens) throw new TraktError("not_connected", "Connect your Trakt account in Settings > Features first.");
        if (this.account.tokens.expiresAt - REFRESH_EARLY_MS < Date.now()) {
            try {
                await this.renew();
            } catch (err) {
                // renewing early failed, the old one may still be good
                const stillValid = (this.account.tokens?.expiresAt ?? 0) > Date.now();
                if (!stillValid) throw err;
            }
        }
        if (!this.account.tokens) throw new TraktError("not_connected", "Trakt was disconnected.");
        return this.account.tokens.accessToken;
    }

    // Refresh tokens only work once, so only ever one of these at a time.
    private renew(): Promise<void> {
        this.refreshing ??= this.doRenew().finally(() => { this.refreshing = null; });
        return this.refreshing;
    }

    private async doRenew(): Promise<void> {
        const { tokens, clientId } = this.account;
        if (!tokens || !clientId) throw new TraktError("not_connected", "Trakt was disconnected.");
        const reply = await this.auth("/oauth/token", {
            refresh_token: tokens.refreshToken,
            client_id: clientId,
            redirect_uri: REDIRECT_URI,
            grant_type: "refresh_token",
        });
        // disconnected or signed in again meanwhile
        if (this.account.tokens !== tokens) return;
        if (reply.status === 200) {
            this.update({ tokens: this.readTokens(reply.body) });
            return;
        }
        if (reply.status === 429 || reply.status >= 500) throw new TraktError("network", "Trakt is having problems right now. Try again later.");
        // only when Trakt itself says no. a firewall page can answer 403 too, the token is still good then
        if ((reply.status !== 400 && reply.status !== 401) || typeof reply.body?.error !== "string") {
            throw new TraktError("network", "Trakt couldn't renew your sign-in right now. Try again later.");
        }
        this.loseConnection(tokens.accessToken);
        throw new TraktError("expired", EXPIRED);
    }

    private loseConnection(accessToken: string): void {
        if (this.account.tokens?.accessToken === accessToken) this.update({ tokens: null, username: null });
    }

    private readTokens(body: any): TraktTokens {
        const { access_token, refresh_token, expires_in } = body ?? {};
        if (typeof access_token !== "string" || typeof refresh_token !== "string") {
            throw new TraktError("failed", "Trakt sent an answer we don't understand.");
        }
        const seconds = typeof expires_in === "number" && expires_in > 0 ? expires_in : 7 * 24 * 3600;
        return { accessToken: access_token, refreshToken: refresh_token, expiresAt: Date.now() + seconds * 1000 };
    }

    // Device code sign-in. onCode gets the code to show, resolves once it was entered.
    async signIn(onCode: (signIn: TraktSignIn, verificationUrl: string) => void, signal: AbortSignal): Promise<void> {
        const clientId = this.account.clientId;
        if (!clientId) throw new TraktError("bad_client_id", "Enter your Trakt Client ID first.");

        const start = await this.auth("/oauth/device/code", { client_id: clientId }, signal);
        if (start.status === 429) throw new TraktError("rate_limited", "Trakt is asking for a break. Try again in a minute.");
        if (start.status >= 500) throw new TraktError("network", `Trakt is having problems right now (error ${start.status}). Try again later.`);
        if (start.status !== 200) throw new TraktError("bad_client_id", "Trakt didn't accept this Client ID. Copy it again from your Trakt app.");
        const { device_code, user_code, verification_url, expires_in, interval } = start.body ?? {};
        if (typeof device_code !== "string" || typeof user_code !== "string" || typeof verification_url !== "string") {
            throw new TraktError("failed", "Trakt sent an answer we don't understand.");
        }

        const expiresAt = Date.now() + (numberOr(expires_in) ?? 600) * 1000;
        let pause = Math.max(1, numberOr(interval) ?? 5) * 1000;
        onCode({ userCode: user_code, expiresAt }, verification_url);

        for (;;) {
            await wait(pause, signal);
            if (Date.now() >= expiresAt) throw new TraktError("expired", "The code expired before it was used. Connect again to get a new one.");
            let reply: Reply;
            try {
                reply = await this.auth("/oauth/device/token", { code: device_code, client_id: clientId }, signal);
            } catch (err) {
                // a short outage shouldn't end the sign-in
                if (err instanceof TraktError && err.code === "network") continue;
                throw err;
            }
            switch (reply.status) {
                case 200:
                    // cancelled while the answer was on its way
                    if (signal.aborted) throw new TraktError("cancelled", "Cancelled.");
                    this.update({ tokens: this.readTokens(reply.body) });
                    await this.readUsername();
                    return;
                case 400: break; // not entered yet
                case 429: pause += 5000; break;
                case 404: throw new TraktError("failed", "Trakt doesn't know this code. Connect again to get a new one.");
                case 409: throw new TraktError("failed", "This code was already used. Connect again to get a new one.");
                case 410: throw new TraktError("expired", "The code expired before it was used. Connect again to get a new one.");
                case 418: throw new TraktError("cancelled", "The sign-in was declined on Trakt.");
                case 401:
                case 403: throw new TraktError("bad_client_id", "Trakt didn't accept this Client ID. Copy it again from your Trakt app.");
                default:
                    if (reply.status < 500) throw new TraktError("failed", `Trakt answered with an error (${reply.status}).`);
            }
        }
    }

    // only for show, signing in works without it
    private async readUsername(): Promise<void> {
        try {
            const username = textOr((await this.api("/users/settings")).body?.user?.username);
            if (this.account.tokens) this.update({ username });
        } catch { /* not worth failing for */ }
    }

    async signOut(): Promise<void> {
        const { tokens, clientId } = this.account;
        this.update({ tokens: null, username: null });
        if (!tokens || !clientId) return;
        // tells Trakt to forget the token. it's gone here either way
        await this.auth("/oauth/revoke", { token: tokens.accessToken, client_id: clientId }).catch(() => {});
    }

    // --- watchlist ---

    // every page of a list, in order. calls onPage as they come in
    private async pages(path: string, signal: AbortSignal | undefined, onPage: (items: any[], total: number | null) => void): Promise<void> {
        const separator = path.includes("?") ? "&" : "?";
        for (let page = 1; page <= MAX_PAGES; page++) {
            const reply = await this.api(`${path}${separator}page=${page}&limit=${PAGE_SIZE}`, { signal });
            const items: any[] = Array.isArray(reply.body) ? reply.body : [];
            const header = (name: string) => reply.headers.has(name) ? numberOr(Number(reply.headers.get(name))) : null;
            onPage(items, header("X-Pagination-Item-Count"));
            // without a page count, go on until a page is empty
            const pageCount = header("X-Pagination-Page-Count");
            if (!items.length || (pageCount !== null && page >= pageCount)) return;
        }
    }

    // movies that are on the watchlist, and how many places are taken (shows count too)
    private async readWatchlist(signal: AbortSignal): Promise<{ imdb: Set<string>; tmdb: Set<number>; size: number }> {
        const imdb = new Set<string>();
        const tmdb = new Set<number>();
        const seen = new Set<unknown>();
        await this.pages("/users/me/watchlist/movie,show/rank", signal, items => {
            for (const item of items) {
                seen.add(item?.id ?? item);
                if (item?.type !== "movie") continue;
                if (typeof item.movie?.ids?.imdb === "string") imdb.add(item.movie.ids.imdb);
                if (typeof item.movie?.ids?.tmdb === "number") tmdb.add(item.movie.ids.tmdb);
            }
        });
        return { imdb, tmdb, size: seen.size };
    }

    async importMovies(items: TraktImportItem[], signal: AbortSignal, onProgress: (progress: TraktImportProgress) => void): Promise<TraktImportResult> {
        const result: TraktImportResult = { added: 0, existing: 0, notMatched: [], leftOut: [], error: null };
        const movies: { name: string; ids: { imdb: string } | { tmdb: number } }[] = [];
        // newest first, those get the free places
        for (const item of [...items].sort((a, b) => b.addedAt - a.addedAt)) {
            const ids = toTraktIds(item.id);
            if (ids) movies.push({ name: item.name, ids });
            else result.notMatched.push(item.name);
        }

        let queue = movies;
        try {
            const settings = await this.api("/users/settings", { signal });
            const limit = numberOr(settings.body?.limits?.watchlist?.item_count);
            const list = await this.readWatchlist(signal);
            const isOn = (on: typeof list, ids: { imdb: string } | { tmdb: number }) => "imdb" in ids ? on.imdb.has(ids.imdb) : on.tmdb.has(ids.tmdb);

            queue = movies.filter(movie => !isOn(list, movie.ids));
            result.existing = movies.length - queue.length;
            let room = limit === null ? Infinity : Math.max(0, limit - list.size);

            const total = Math.min(queue.length, room);
            let done = 0;
            onProgress({ done, total });
            while (queue.length && room > 0) {
                const batch = queue.slice(0, Math.min(IMPORT_BATCH, room));
                let reply: Reply;
                try {
                    reply = await this.api("/sync/watchlist", { method: "POST", body: { movies: batch.map(({ ids }) => ({ ids })) }, signal });
                } catch (err) {
                    if (!(err instanceof TraktError) || err.code !== "list_full") throw err;
                    // Full earlier than we thought. Trakt may have taken part of the batch, so look.
                    const now = await this.readWatchlist(signal);
                    const taken = batch.filter(movie => isOn(now, movie.ids));
                    result.added += taken.length;
                    queue = queue.filter(movie => !taken.includes(movie));
                    result.error = { code: "list_full", message: err.message };
                    break;
                }
                queue = queue.slice(batch.length);
                const added = numberOr(reply.body?.added?.movies) ?? 0;
                result.added += added;
                result.existing += numberOr(reply.body?.existing?.movies) ?? 0;
                room -= added;
                for (const missing of Array.isArray(reply.body?.not_found?.movies) ? reply.body.not_found.movies : []) {
                    const { imdb, tmdb } = missing?.ids ?? {};
                    const movie = batch.find(({ ids }) => "imdb" in ids ? ids.imdb === imdb : ids.tmdb === tmdb);
                    result.notMatched.push(movie?.name ?? String(imdb ?? tmdb ?? "Unknown"));
                }
                done += batch.length;
                onProgress({ done: Math.min(done, total), total });
            }
        } catch (err) {
            result.error = toFailure(err);
        }
        result.leftOut = queue.map(movie => movie.name);
        return result;
    }

    // --- history ---

    // changes when something is added to the history. null when Trakt doesn't say
    async historyVersion(signal: AbortSignal): Promise<string | null> {
        const { movies, episodes } = (await this.api("/sync/last_activities", { signal })).body ?? {};
        return movies?.watched_at && episodes?.watched_at ? `${movies.watched_at}|${episodes.watched_at}` : null;
    }

    // The whole history, newest first.
    async history(signal: AbortSignal, onPage: (entries: TraktHistoryEntry[], loaded: number, total: number | null) => void): Promise<TraktHistoryEntry[]> {
        const byId = new Map<number, TraktHistoryEntry>();
        await this.pages("/users/me/history/?extended=images", signal, (items, total) => {
            const fresh: TraktHistoryEntry[] = [];
            for (const item of items) {
                const entry = toHistoryEntry(item);
                // something watched while we load moves everything down a place, so pages can overlap
                if (!entry || byId.has(entry.id)) continue;
                byId.set(entry.id, entry);
                fresh.push(entry);
            }
            onPage(fresh, byId.size, total);
        });
        return [...byId.values()].sort((a, b) => Date.parse(b.watchedAt) - Date.parse(a.watchedAt));
    }
}

export function toFailure(err: unknown): { code: TraktErrorCode; message: string } {
    if (err instanceof TraktError) return { code: err.code, message: err.message };
    return { code: "failed", message: "Something went wrong while talking to Trakt." };
}
