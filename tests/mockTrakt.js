// Fake auth.trakt.tv and api.trakt.tv on one 127.0.0.1 port, behaving as Trakt's openapi.json says.
// In tests: const mock = await startMock(options). By hand: node tests/mockTrakt.js [port]
"use strict";
const http = require("node:http");
const { randomBytes } = require("node:crypto");

const CLIENT_ID = "testclientid0123456789abcdef";
const REDIRECT_URI = "urn:ietf:wg:oauth:2.0:oob";
const random = prefix => `${prefix}-${randomBytes(16).toString("hex")}`;

function createState(options) {
    const state = {
        // null: any well formed Client ID is fine
        clientId: options.clientId === undefined ? CLIENT_ID : options.clientId,
        username: options.username ?? "mockuser",
        deviceExpiresIn: options.deviceExpiresIn ?? 600,
        interval: options.interval ?? 1,
        autoApproveMs: options.autoApproveMs ?? null,
        // statuses the next /oauth/device/token calls answer with, before the normal behaviour
        deviceReplies: [],
        devices: new Map(),
        accessTokens: new Map(),
        refreshTokens: new Set(),
        // every secret ever handed out, to search for leaks
        secrets: [],
        revoked: [],
        // { type: "movie" | "show", id, ids: { imdb, tmdb } }
        watchlist: [],
        limit: options.limit ?? 1000,
        // what /users/settings says, when it should differ from what is enforced
        reportedLimit: undefined,
        // how many of a refused batch get added before the 420
        takeBeforeFull: 0,
        // imdb or tmdb ids Trakt doesn't know
        unknownIds: new Set(),
        history: options.history ?? [],
        lastActivities: { movies: "2026-12-01T00:00:00.000Z", episodes: "2026-12-01T00:00:00.000Z" },
        noPaginationHeaders: false,
        // { path: string | RegExp, method?, skip?, times?, status?, body?, retryAfter?, drop?, delay? }
        faults: [],
        // called with each logged request before it is answered
        onRequest: null,
        requests: [],
        violations: [],
        issueTokens(expiresIn = 604800) {
            const accessToken = random("access");
            const refreshToken = random("refresh");
            state.accessTokens.set(accessToken, Date.now() + expiresIn * 1000);
            state.refreshTokens.add(refreshToken);
            state.secrets.push(accessToken, refreshToken);
            return { accessToken, refreshToken, expiresAt: Date.now() + expiresIn * 1000 };
        },
        approve() {
            for (const device of state.devices.values()) device.approved = true;
        },
        count(path, method) {
            return state.log(path, method).length;
        },
        log(path, method) {
            return state.requests.filter(r => matches(path, r.path) && (!method || r.method === method));
        },
        addToWatchlist(type, imdb, tmdb) {
            state.watchlist.push({ type, id: 5000 + state.watchlist.length, ids: { imdb, tmdb } });
        },
    };
    return state;
}

const matches = (pattern, path) => typeof pattern === "string" ? pattern === path : pattern.test(path);

function takeFault(state, method, path) {
    for (const fault of state.faults) {
        if (!matches(fault.path, path) || (fault.method && fault.method !== method)) continue;
        if (fault.skip > 0) { fault.skip--; continue; }
        if (fault.times !== undefined) {
            if (fault.times <= 0) continue;
            fault.times--;
        }
        return fault;
    }
    return null;
}

function reply(res, entry, status, body, headers = {}) {
    entry.status = status;
    const text = body === undefined ? "" : JSON.stringify(body);
    res.writeHead(status, { ...(text ? { "Content-Type": "application/json" } : {}), Connection: "close", ...headers });
    res.end(text);
}

function paginate(state, res, entry, list) {
    const page = Math.max(1, Number(entry.query.page) || 1);
    const limit = Math.min(250, Math.max(1, Number(entry.query.limit) || 10));
    const headers = state.noPaginationHeaders ? {} : {
        "X-Pagination-Page": String(page),
        "X-Pagination-Limit": String(limit),
        "X-Pagination-Page-Count": String(Math.ceil(list.length / limit)),
        "X-Pagination-Item-Count": String(list.length),
    };
    reply(res, entry, 200, list.slice((page - 1) * limit, page * limit), headers);
}

function auth(state, res, entry) {
    const body = entry.body ?? {};
    const clientOk = typeof body.client_id === "string" && (state.clientId === null ? /^[\w-]{16,128}$/.test(body.client_id) : body.client_id === state.clientId);
    const badClient = () => reply(res, entry, 401, { error: "invalid_client" });
    const tokens = () => {
        const issued = state.issueTokens();
        reply(res, entry, 200, {
            access_token: issued.accessToken, token_type: "bearer", expires_in: 604800,
            refresh_token: issued.refreshToken, scope: "public", created_at: Math.floor(Date.now() / 1000),
        });
    };
    if (!clientOk) return badClient();

    if (entry.path === "/oauth/device/code") {
        const deviceCode = random("device");
        state.secrets.push(deviceCode);
        const device = { approved: false, used: false, expiresAt: Date.now() + state.deviceExpiresIn * 1000 };
        state.devices.set(deviceCode, device);
        if (state.autoApproveMs !== null) setTimeout(() => { device.approved = true; }, state.autoApproveMs).unref();
        return reply(res, entry, 200, {
            device_code: deviceCode, user_code: "5055CC52", verification_url: "https://auth.trakt.tv/activate",
            expires_in: state.deviceExpiresIn, interval: state.interval,
        });
    }
    if (entry.path === "/oauth/device/token") {
        const forced = state.deviceReplies.shift();
        if (forced) return reply(res, entry, forced);
        const device = state.devices.get(body.code);
        if (!device) return reply(res, entry, 404);
        if (device.used) return reply(res, entry, 409);
        if (Date.now() >= device.expiresAt) return reply(res, entry, 410);
        if (!device.approved) return reply(res, entry, 400);
        device.used = true;
        return tokens();
    }
    if (entry.path === "/oauth/token") {
        if (body.grant_type !== "refresh_token" || !body.refresh_token || body.redirect_uri !== REDIRECT_URI) {
            return reply(res, entry, 400, { error: "invalid_request" });
        }
        if (!state.refreshTokens.delete(body.refresh_token)) {
            return reply(res, entry, 400, { error: "invalid_grant", error_description: "session not found" });
        }
        return tokens();
    }
    if (entry.path === "/oauth/revoke") {
        if (!body.token) return reply(res, entry, 400, { error: "invalid_request" });
        state.revoked.push(body.token);
        state.accessTokens.delete(body.token);
        return reply(res, entry, 200, {});
    }
    reply(res, entry, 404);
}

function api(state, res, entry) {
    const h = entry.headers;
    if (!h["trakt-api-key"] || (state.clientId !== null && h["trakt-api-key"] !== state.clientId)) return reply(res, entry, 403);
    if (h["trakt-api-version"] !== "2" || !h["user-agent"]) return reply(res, entry, 412);
    const token = /^Bearer (.+)$/.exec(h.authorization ?? "")?.[1];
    if (!token || !(state.accessTokens.get(token) > Date.now())) return reply(res, entry, 401);

    const { method, path } = entry;
    if (method === "GET" && path === "/users/settings") {
        const limit = state.reportedLimit === undefined ? state.limit : state.reportedLimit;
        return reply(res, entry, 200, { user: { username: state.username }, limits: { watchlist: { item_count: limit } } });
    }
    if (method === "GET" && path === "/sync/last_activities") {
        const { movies, episodes } = state.lastActivities;
        return reply(res, entry, 200, { movies: { watched_at: movies }, episodes: { watched_at: episodes } });
    }
    if (method === "GET" && path === "/users/me/watchlist/movie,show/rank") {
        return paginate(state, res, entry, state.watchlist.map((item, i) => ({ rank: i + 1, id: item.id, type: item.type, [item.type]: { ids: item.ids } })));
    }
    if (method === "GET" && /^\/users\/me\/history\/?$/.test(path)) return paginate(state, res, entry, state.history);
    if (method === "POST" && path === "/sync/watchlist") {
        const movies = entry.body?.movies ?? [];
        const same = ids => item => item.type === "movie" && (ids.imdb ? item.ids.imdb === ids.imdb : item.ids.tmdb === ids.tmdb);
        const notFound = movies.filter(m => state.unknownIds.has(m.ids.imdb ?? m.ids.tmdb));
        const known = movies.filter(m => !notFound.includes(m));
        const fresh = known.filter(m => !state.watchlist.some(same(m.ids)));
        if (state.watchlist.length + fresh.length > state.limit) {
            for (const m of fresh.slice(0, state.takeBeforeFull)) state.addToWatchlist("movie", m.ids.imdb, m.ids.tmdb);
            return reply(res, entry, 420);
        }
        for (const m of fresh) state.addToWatchlist("movie", m.ids.imdb, m.ids.tmdb);
        const counts = movies_ => ({ movies: movies_, shows: 0, seasons: 0, episodes: 0 });
        return reply(res, entry, 201, {
            added: counts(fresh.length), existing: counts(known.length - fresh.length),
            not_found: { movies: notFound, shows: [], seasons: [], episodes: [] },
        });
    }
    reply(res, entry, 404);
}

function handle(state, req, res) {
    const chunks = [];
    req.on("data", chunk => chunks.push(chunk));
    req.on("end", () => {
        const url = new URL(req.url, "http://127.0.0.1");
        const raw = Buffer.concat(chunks).toString("utf-8");
        let body = null;
        try { body = raw ? JSON.parse(raw) : null; } catch { body = raw; }
        const entry = { time: Date.now(), method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers, body, status: null };
        state.requests.push(entry);

        // no client secret may ever be sent
        if (/client_secret/i.test(req.url + raw + JSON.stringify(req.headers)) || /^Basic /i.test(req.headers.authorization ?? "")) {
            state.violations.push(`${req.method} ${url.pathname} sent a client secret`);
            return reply(res, entry, 500, { error: "client_secret sent" });
        }
        state.onRequest?.(entry);

        const answer = () => (url.pathname.startsWith("/oauth/") ? auth : api)(state, res, entry);
        const fault = takeFault(state, req.method, url.pathname);
        if (!fault) return answer();
        const act = () => {
            if (fault.drop) { entry.status = "dropped"; return req.socket.destroy(); }
            if (fault.status) return reply(res, entry, fault.status, fault.body, fault.retryAfter !== undefined ? { "Retry-After": String(fault.retryAfter) } : {});
            answer();
        };
        if (fault.delay) setTimeout(act, fault.delay);
        else act();
    });
}

async function startMock(options = {}) {
    const state = createState(options);
    const server = http.createServer((req, res) => handle(state, req, res));
    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(options.port ?? 0, "127.0.0.1", resolve);
    });
    return {
        url: `http://127.0.0.1:${server.address().port}`,
        state,
        close: () => new Promise(resolve => {
            server.close(() => resolve());
            server.closeAllConnections();
        }),
    };
}

// a few months of watching, the same on every run apart from the dates being relative to today
function seedHistory(days = 210) {
    let seed = 42;
    const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const movies = [
        ["The Shawshank Redemption", 1994, "tt0111161"], ["The Matrix", 1999, "tt0133093"], ["The Dark Knight", 2008, "tt0468569"],
        ["Inception", 2010, "tt1375666"], ["Interstellar", 2014, "tt0816692"], ["Parasite", 2019, "tt6751668"],
        ["Dune", 2021, "tt1160419"], ["Dune: Part Two", 2024, "tt15239678"],
    ];
    const shows = [["Breaking Bad", 2008, "tt0903747"], ["Game of Thrones", 2011, "tt0944947"], ["Severance", 2022, "tt11280740"], ["The Bear", 2022, "tt14452776"], ["The Last of Us", 2023, "tt3581920"]];
    const watched = shows.map(() => 0);
    const history = [];
    let id = 1000;
    for (let day = days; day >= 0; day--) {
        const plays = Math.floor(next() * 3.4);
        for (let i = 0; i < plays; i++) {
            const when = new Date(Date.now() - day * 86400000 - (3 - i) * 3600000).toISOString();
            if (next() < 0.3) {
                const [title, year, imdb] = movies[Math.floor(next() * movies.length)];
                history.unshift({ id: id++, watched_at: when, action: "watch", type: "movie", movie: { title, year, ids: { imdb } } });
            } else {
                const s = Math.floor(next() * shows.length);
                const [title, year, imdb] = shows[s];
                const n = watched[s]++;
                history.unshift({
                    id: id++, watched_at: when, action: "scrobble", type: "episode",
                    show: { title, year, ids: { imdb } },
                    episode: { season: 1 + Math.floor(n / 10), number: 1 + (n % 10), title: `Episode ${1 + (n % 10)}` },
                });
            }
        }
    }
    return history;
}

module.exports = { startMock, seedHistory, CLIENT_ID };

if (require.main === module) {
    startMock({ port: Number(process.argv[2]) || 8765, clientId: null, history: seedHistory(), autoApproveMs: 8000, interval: 2 }).then(mock => {
        mock.state.addToWatchlist("movie", "tt0133093", 603);
        mock.state.addToWatchlist("show", "tt0903747", 1396);
        mock.state.onRequest = r => console.log(`${new Date(r.time).toISOString()} ${r.method} ${r.path}`);
        console.log(`Mock Trakt on ${mock.url}, ${mock.state.history.length} plays. Any 16+ character Client ID works, sign-ins are approved after 8 seconds.`);
        console.log(`STREMIO_REIMAGINED_TRAKT_API=${mock.url}`);
        console.log(`STREMIO_REIMAGINED_TRAKT_AUTH=${mock.url}`);
    }, err => {
        console.error(err.message);
        process.exitCode = 1;
    });
}
