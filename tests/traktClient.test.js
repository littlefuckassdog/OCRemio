// TraktClient against the mock, over real HTTP. Needs `npm run dist` first.
"use strict";
const { test, describe, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { startMock, CLIENT_ID } = require("./mockTrakt");
const { TraktClient } = require("../dist/trakt/traktClient");

let mock;
let state;

beforeEach(async () => {
    mock = await startMock();
    state = mock.state;
});
afterEach(async () => {
    await mock.close();
    assert.deepEqual(state.violations, []);
});

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const signal = () => new AbortController().signal;

// a client with its saved account in memory
function make({ tokens = null, clientId = CLIENT_ID, username = null, writeGapMs = 5, store } = {}) {
    store ??= { account: { clientId, username, tokens }, saves: [], changes: 0 };
    const client = new TraktClient({
        apiUrl: mock.url, authUrl: mock.url, userAgent: "test/1",
        // null keeps the client's own default
        writeGapMs: writeGapMs ?? undefined,
        load: () => structuredClone(store.account),
        save: account => { store.account = structuredClone(account); store.saves.push(store.account); },
        onChange: () => { store.changes++; },
    });
    return { client, store };
}
const signedIn = (options = {}) => make({ tokens: state.issueTokens(), ...options });
const expired = () => ({ ...state.issueTokens(), expiresAt: Date.now() - 1000 });

const movie = (i, addedAt = i) => ({ id: `tt${String(1000000 + i)}`, name: `Movie ${i}`, addedAt });
const movies = n => Array.from({ length: n }, (_, i) => movie(i));
const doImport = (client, items, onProgress = () => {}) => client.importMovies(items, signal(), onProgress);
const posts = () => state.log("/sync/watchlist", "POST");

describe("sign-in", () => {
    test("first sign-in saves the tokens and the username", async () => {
        const { client, store } = make();
        let shown;
        await client.signIn((signIn, url) => { shown = { ...signIn, url }; setTimeout(() => state.approve(), 1100); }, signal());
        assert.equal(shown.userCode, "5055CC52");
        assert.equal(shown.url, "https://auth.trakt.tv/activate");
        assert.ok(shown.expiresAt > Date.now());
        assert.equal(client.connected, true);
        assert.equal(client.username, "mockuser");
        assert.ok(state.accessTokens.has(store.account.tokens.accessToken));
        assert.ok(state.refreshTokens.has(store.account.tokens.refreshToken));
        assert.ok(store.account.tokens.expiresAt > Date.now() + 6 * 86400000);
        const polls = state.log("/oauth/device/token");
        assert.equal(polls.length, 2);
        assert.ok(polls[1].time - polls[0].time >= 990, "polls no faster than the interval");
    });

    test("no Client ID, and a wrong Client ID", async () => {
        const none = make({ clientId: null }).client;
        await assert.rejects(none.signIn(() => {}, signal()), { code: "bad_client_id" });
        assert.equal(state.requests.length, 0);
        const wrong = make({ clientId: "wrongclientid000000000000" }).client;
        await assert.rejects(wrong.signIn(() => assert.fail("no code expected"), signal()), { code: "bad_client_id" });
        assert.equal(wrong.connected, false);
        assert.equal(state.count("/oauth/device/token"), 0);
    });

    test("cancel stops the polling", async () => {
        const { client } = make();
        const abort = new AbortController();
        await assert.rejects(client.signIn(() => setTimeout(() => abort.abort(), 1200), abort.signal), { code: "cancelled" });
        const polled = state.count("/oauth/device/token");
        state.approve();
        await sleep(1300);
        assert.equal(state.count("/oauth/device/token"), polled);
        assert.equal(client.connected, false);
    });

    test("expiry: Trakt says 410", async () => {
        state.deviceReplies.push(410);
        await assert.rejects(make().client.signIn(() => {}, signal()), { code: "expired" });
        assert.equal(state.count("/oauth/device/token"), 1);
    });

    test("expiry: the code's time runs out here", async () => {
        state.deviceExpiresIn = 1;
        await assert.rejects(make().client.signIn(() => {}, signal()), { code: "expired" });
        assert.equal(state.count("/oauth/device/token"), 0);
    });

    test("declined on Trakt", async () => {
        state.deviceReplies.push(418);
        const { client } = make();
        await assert.rejects(client.signIn(() => {}, signal()), { code: "cancelled", message: /declined/ });
        assert.equal(client.connected, false);
    });

    test("429 while polling slows down", async () => {
        state.deviceReplies.push(429);
        await make().client.signIn(() => state.approve(), signal());
        const [first, second] = state.log("/oauth/device/token");
        assert.ok(second.time - first.time >= 5900, `waited ${second.time - first.time} ms`);
    });

    test("dropped connections and a 5xx while polling are ridden out", async () => {
        state.faults.push({ path: "/oauth/device/token", drop: true, times: 1 });
        state.faults.push({ path: "/oauth/device/token", status: 502, times: 1 });
        const { client } = make();
        await client.signIn(() => state.approve(), signal());
        assert.equal(client.connected, true);
        assert.equal(state.count("/oauth/device/token"), 3);
    });

    test("restart while connected uses the saved account", async () => {
        const first = make();
        await first.client.signIn(() => state.approve(), signal());
        const again = make({ store: first.store }).client;
        assert.equal(again.connected, true);
        assert.equal(again.username, "mockuser");
        assert.ok(await again.historyVersion(signal()));
        assert.equal(state.count("/oauth/token"), 0);
    });
});

describe("tokens", () => {
    test("nearly expired: refreshes first and saves the new refresh token", async () => {
        const old = { ...state.issueTokens(), expiresAt: Date.now() + 10 * 60000 };
        const { client, store } = make({ tokens: old });
        await client.historyVersion(signal());
        assert.equal(state.count("/oauth/token"), 1);
        assert.notEqual(store.account.tokens.refreshToken, old.refreshToken);
        assert.ok(state.refreshTokens.has(store.account.tokens.refreshToken));
        assert.equal(state.log("/sync/last_activities")[0].headers.authorization, `Bearer ${store.account.tokens.accessToken}`);
    });

    test("several requests with an expired token cause exactly one refresh", async () => {
        state.faults.push({ path: "/oauth/token", delay: 100 });
        const { client } = make({ tokens: expired() });
        await Promise.all(Array.from({ length: 6 }, () => client.historyVersion(signal())));
        assert.equal(state.count("/oauth/token"), 1);
        assert.equal(client.connected, true);
    });

    test("several requests answered 401 cause exactly one refresh", async () => {
        const { client } = signedIn();
        state.accessTokens.clear();
        await Promise.all(Array.from({ length: 6 }, () => client.historyVersion(signal())));
        assert.equal(state.count("/oauth/token"), 1);
    });

    test("401 half way through renews once and carries on", async () => {
        state.history = entries(600);
        const { client } = signedIn();
        state.onRequest = r => {
            if (r.query.page === "2" && state.count("/oauth/token") === 0) state.accessTokens.clear();
        };
        assert.equal((await client.history(signal(), () => {})).length, 600);
        assert.equal(state.count("/oauth/token"), 1);
    });

    test("401 even after renewing disconnects", async () => {
        state.faults.push({ path: "/sync/last_activities", status: 401 });
        const { client, store } = signedIn();
        await assert.rejects(client.historyVersion(signal()), { code: "expired" });
        assert.equal(state.count("/oauth/token"), 1);
        assert.equal(store.account.tokens, null);
    });

    test("invalid_grant disconnects with code expired", async () => {
        const tokens = expired();
        state.refreshTokens.clear();
        const { client, store } = make({ tokens });
        await assert.rejects(client.historyVersion(signal()), { code: "expired" });
        assert.equal(client.connected, false);
        assert.equal(store.account.tokens, null);
        assert.equal(store.account.clientId, CLIENT_ID);
    });

    test("a 5xx or a dropped connection during refresh keeps the tokens", async () => {
        const tokens = expired();
        const { client, store } = make({ tokens });
        for (const fault of [{ status: 503 }, { drop: true }, { status: 429 }]) {
            state.faults = [{ path: "/oauth/token", ...fault }];
            await assert.rejects(client.historyVersion(signal()), { code: "network" });
            assert.deepEqual(client.connected && store.account.tokens, tokens);
        }
        state.faults = [];
        await client.historyVersion(signal());
    });

    test("a failed early refresh goes on with the still valid token", async () => {
        state.faults.push({ path: "/oauth/token", status: 503 });
        const { client } = make({ tokens: { ...state.issueTokens(), expiresAt: Date.now() + 10 * 60000 } });
        assert.ok(await client.historyVersion(signal()));
    });

    // a firewall or proxy page in front of Trakt says nothing about the refresh token
    test("a 403 during refresh that isn't invalid_grant keeps the tokens", async () => {
        state.faults.push({ path: "/oauth/token", status: 403 });
        const tokens = expired();
        const { client, store } = make({ tokens });
        await assert.rejects(client.historyVersion(signal()));
        assert.deepEqual(store.account.tokens, tokens);
    });

    test("sign-out revokes and clears", async () => {
        const { client, store } = signedIn({ username: "x" });
        const { accessToken } = store.account.tokens;
        await client.signOut();
        assert.deepEqual(state.revoked, [accessToken]);
        assert.deepEqual(store.account, { clientId: CLIENT_ID, username: null, tokens: null });
    });

    test("sign-out clears even when Trakt is down", async () => {
        const dropped = signedIn();
        state.faults.push({ path: "/oauth/revoke", drop: true });
        await dropped.client.signOut();
        assert.equal(dropped.store.account.tokens, null);
        const gone = signedIn();
        await mock.close();
        await gone.client.signOut();
        assert.equal(gone.store.account.tokens, null);
    });
});

describe("import", () => {
    test("added, existing, not matched, unsupported and tmdb ids", async () => {
        state.addToWatchlist("movie", "tt1000000", 1);
        state.addToWatchlist("movie", undefined, 77);
        state.unknownIds.add("tt1000002").add(999);
        const { client } = signedIn();
        const result = await doImport(client, [
            movie(0), movie(1), movie(2),
            { id: "kitsu:1", name: "Anime", addedAt: 1 },
            { id: "tmdb:123", name: "By tmdb", addedAt: 1 },
            { id: "tmdb:77", name: "Already by tmdb", addedAt: 1 },
            { id: "tmdb:999", name: "Unknown tmdb", addedAt: 1 },
        ]);
        assert.equal(result.added, 2);
        assert.equal(result.existing, 2);
        assert.deepEqual(result.notMatched.sort(), ["Anime", "Movie 2", "Unknown tmdb"]);
        assert.deepEqual(result.leftOut, []);
        assert.equal(result.error, null);
        const sent = posts()[0].body.movies;
        assert.ok(sent.some(m => m.ids.tmdb === 123));
        assert.ok(!JSON.stringify(sent).includes("kitsu"));
    });

    test("batches of 100, with progress", async () => {
        const progress = [];
        const result = await doImport(signedIn().client, movies(250), p => progress.push(p));
        assert.equal(result.added, 250);
        assert.deepEqual(posts().map(p => p.body.movies.length), [100, 100, 50]);
        assert.deepEqual(progress, [{ done: 0, total: 250 }, { done: 100, total: 250 }, { done: 200, total: 250 }, { done: 250, total: 250 }]);
    });

    test("at most one write per second", async () => {
        const { client } = signedIn({ writeGapMs: null });
        await doImport(client, movies(250));
        const times = posts().map(p => p.time);
        assert.equal(times.length, 3);
        for (let i = 1; i < times.length; i++) assert.ok(times[i] - times[i - 1] >= 1000, `gap ${times[i] - times[i - 1]} ms`);
    });

    test("shows count towards the limit, newest go first", async () => {
        state.limit = 5;
        state.addToWatchlist("show", "tt9000001");
        state.addToWatchlist("show", "tt9000002");
        const items = [movie(0, 50), movie(1, 10), movie(2, 40), movie(3, 20), movie(4, 30)];
        const result = await doImport(signedIn().client, items);
        assert.equal(result.added, 3);
        assert.deepEqual(posts()[0].body.movies.map(m => m.ids.imdb), ["tt1000000", "tt1000002", "tt1000004"]);
        assert.deepEqual(result.leftOut, ["Movie 3", "Movie 1"]);
        assert.equal(result.error, null);
    });

    test("a watchlist of several pages is read in full", async () => {
        state.limit = 603;
        for (let i = 0; i < 600; i++) state.addToWatchlist("movie", `tt${1000000 + i}`);
        const result = await doImport(signedIn().client, movies(610));
        assert.equal(result.existing, 600);
        assert.equal(result.added, 3);
        assert.equal(result.leftOut.length, 7);
    });

    test("already full: nothing is written", async () => {
        state.limit = 2;
        state.addToWatchlist("movie", "tt9000001");
        state.addToWatchlist("show", "tt9000002");
        const result = await doImport(signedIn().client, movies(3));
        assert.equal(posts().length, 0);
        assert.equal(result.added, 0);
        assert.deepEqual(result.leftOut, ["Movie 2", "Movie 1", "Movie 0"]);
    });

    test("420 in the middle, part of the batch taken", async () => {
        state.limit = 130;
        state.reportedLimit = 1000;
        state.takeBeforeFull = 30;
        const result = await doImport(signedIn().client, movies(250));
        assert.equal(result.added, 130);
        assert.equal(result.error.code, "list_full");
        assert.equal(result.leftOut.length, 120);
        assert.equal(result.leftOut[0], "Movie 119");
        assert.equal(posts().length, 2);
    });

    test("429 waits for Retry-After and goes on", async () => {
        state.faults.push({ path: "/sync/watchlist", method: "POST", status: 429, retryAfter: 2, times: 1 });
        const result = await doImport(signedIn().client, movies(3));
        assert.equal(result.added, 3);
        const [first, second] = posts();
        assert.ok(second.time - first.time >= 1900, `waited ${second.time - first.time} ms`);
    });

    test("429 asking for a long break gives up with the counts", async () => {
        state.faults.push({ path: "/sync/watchlist", method: "POST", status: 429, retryAfter: 3600, skip: 1 });
        const result = await doImport(signedIn().client, movies(150));
        assert.equal(result.added, 100);
        assert.equal(result.error.code, "rate_limited");
        assert.match(result.error.message, /60 minutes/);
        assert.equal(result.leftOut.length, 50);
    });

    test("network failure half way returns partial counts", async () => {
        state.faults.push({ path: "/sync/watchlist", method: "POST", drop: true, skip: 1 });
        const result = await doImport(signedIn().client, [...movies(250), { id: "kitsu:1", name: "Anime", addedAt: 0 }]);
        assert.equal(result.added, 100);
        assert.equal(result.error.code, "network");
        assert.equal(result.leftOut.length, 150);
        assert.deepEqual(result.notMatched, ["Anime"]);
    });

    test("not connected", async () => {
        const result = await doImport(make().client, movies(2));
        assert.equal(result.error.code, "not_connected");
        assert.equal(result.leftOut.length, 2);
        assert.equal(state.requests.length, 0);
    });
});

// newest first, one a minute
function entries(n) {
    return Array.from({ length: n }, (_, i) => ({
        id: 100000 - i,
        watched_at: new Date(Date.UTC(2026, 11, 1) - i * 60000).toISOString(),
        type: "movie",
        movie: { title: `Film ${i}`, year: 2000, ids: { imdb: `tt${2000000 + i}` } },
    }));
}

describe("history", () => {
    test("several pages, with totals for onPage", async () => {
        state.history = entries(620);
        const seen = [];
        const all = await signedIn().client.history(signal(), (page, loaded, total) => seen.push([page.length, loaded, total]));
        assert.equal(all.length, 620);
        assert.deepEqual(seen, [[250, 250, 620], [250, 500, 620], [120, 620, 620]]);
        assert.equal(state.log("/users/me/history/")[0].query.extended, "images");
    });

    test("no duplicates when items shift between pages", async () => {
        state.history = entries(600);
        state.onRequest = r => {
            if (r.query.page === "2") state.history.unshift({ ...entries(1)[0], id: 200000, watched_at: "2026-12-20T00:00:00.000Z" });
        };
        let sent = 0;
        const all = await signedIn().client.history(signal(), page => { sent += page.length; });
        assert.equal(new Set(all.map(e => e.id)).size, all.length);
        assert.equal(all.length, 600);
        assert.equal(sent, 600);
    });

    test("without count headers it goes on until an empty page", async () => {
        state.history = entries(520);
        state.noPaginationHeaders = true;
        const totals = [];
        const all = await signedIn().client.history(signal(), (_, __, total) => totals.push(total));
        assert.equal(all.length, 520);
        assert.equal(state.count("/users/me/history/"), 4);
        assert.deepEqual(totals, [null, null, null, null]);
    });

    test("empty", async () => {
        assert.deepEqual(await signedIn().client.history(signal(), () => {}), []);
        assert.equal(state.count("/users/me/history/"), 1);
    });

    test("malformed entries are skipped", async () => {
        const good = entries(1)[0];
        state.history = [
            null, 5, "x", {}, { ...good, id: "1" }, { ...good, id: 2, watched_at: "nonsense" }, { ...good, id: 3, watched_at: undefined },
            { ...good, id: 4, type: "season" }, { ...good, id: 5, movie: undefined }, { ...good, id: 6, type: "episode" },
            { id: 7, watched_at: good.watched_at, type: "movie", movie: {} },
            { id: 8, watched_at: good.watched_at, type: "episode", show: { title: "Show", ids: { imdb: "<img>" } } },
        ];
        const all = await signedIn().client.history(signal(), () => {});
        assert.deepEqual(all.map(e => e.id).sort(), [7, 8]);
        assert.equal(all.find(e => e.id === 7).title, "Unknown title");
        assert.equal(all.find(e => e.id === 8).imdb, null);
        assert.equal(all.find(e => e.id === 8).season, null);
    });

    test("posters only from trakt.tv over https", async () => {
        const posters = [
            "media.trakt.tv/a.jpg", "https://walter.trakt.tv/b.jpg", "evil.com/a.jpg", "https://nottrakt.tv/a.jpg",
            "trakt.tv.evil.com/a.jpg", "https://media.trakt.tv@evil.com/a.jpg", "http://media.trakt.tv/a.jpg", "javascript:alert(1)", "",
        ];
        state.history = entries(posters.length).map((e, i) => ({ ...e, movie: { ...e.movie, images: { poster: [posters[i]] } } }));
        const all = await signedIn().client.history(signal(), () => {});
        assert.deepEqual(all.map(e => e.poster), ["https://media.trakt.tv/a.jpg", "https://walter.trakt.tv/b.jpg", null, null, null, null, null, null, null]);
    });

    test("newest first whatever order Trakt sends, with episode fields", async () => {
        state.history = [
            ...entries(3).reverse(),
            {
                id: 1, watched_at: "2026-12-25T10:00:00.000Z", type: "episode",
                show: { title: "Show", year: 2020, ids: { imdb: "tt5" } }, episode: { season: 2, number: 3, title: "Three" },
            },
        ];
        const all = await signedIn().client.history(signal(), () => {});
        assert.deepEqual(all.map(e => e.id), [1, 100000, 99999, 99998]);
        assert.deepEqual([all[0].season, all[0].episode, all[0].episodeTitle, all[0].title], [2, 3, "Three", "Show"]);
    });

    test("cancel stops the loading", async () => {
        state.history = entries(900);
        const abort = new AbortController();
        await assert.rejects(signedIn().client.history(abort.signal, () => abort.abort()), { code: "cancelled" });
        assert.equal(state.count("/users/me/history/"), 1);
    });
});
