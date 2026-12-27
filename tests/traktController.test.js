// The main process side of Trakt, with a fake electron and the mock server. Needs `npm run dist` first.
"use strict";
const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { startMock, CLIENT_ID } = require("./mockTrakt");

const DIST = path.join(__dirname, "..", "dist") + path.sep;
const ENV = ["STREMIO_REIMAGINED_TRAKT_API", "STREMIO_REIMAGINED_TRAKT_AUTH"];

let fake;
const realLoad = Module._load;
Module._load = function (request, ...rest) {
    return request === "electron" ? fake.electron : realLoad.call(this, request, ...rest);
};

// reversible, and the result doesn't contain the text
const scramble = buffer => Buffer.from(buffer.map(byte => byte ^ 0x5a));

function createElectron() {
    const f = { handlers: new Map(), sent: [], returned: [], dialogs: [], opened: [], answer: 0, encryption: true, onDialog: null };
    const win = { isDestroyed: () => false, webContents: { send: (channel, payload) => f.sent.push([channel, structuredClone(payload)]) } };
    f.electron = {
        app: { isPackaged: false, getPath: () => os.tmpdir() },
        ipcMain: { handle: (channel, handler) => f.handlers.set(channel, handler) },
        BrowserWindow: { getAllWindows: () => [win] },
        dialog: {
            showMessageBox: async (...args) => {
                f.dialogs.push(args.at(-1));
                await f.onDialog?.();
                return { response: f.answer };
            },
        },
        shell: { openExternal: async url => { f.opened.push(url); } },
        safeStorage: {
            isEncryptionAvailable: () => f.encryption,
            encryptString: text => {
                if (!f.encryption) throw new Error("no encryption");
                return scramble(Buffer.from(text, "utf-8"));
            },
            decryptString: buffer => scramble(buffer).toString("utf-8"),
        },
    };
    return f;
}

let mock, state, dir, IPC;

beforeEach(async () => {
    mock = await startMock();
    state = mock.state;
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "trakt-test-"));
    fake = createElectron();
    for (const name of ENV) process.env[name] = mock.url;
});

afterEach(async () => {
    // whatever a test did: no token or device code crossed IPC or is readable on disk
    const crossed = JSON.stringify([fake.sent, fake.returned, fake.dialogs, fake.opened]);
    const file = path.join(dir, "trakt.json");
    const disk = fs.existsSync(file) ? fs.readFileSync(file, "utf-8") : "";
    for (const secret of state.secrets) {
        assert.ok(!crossed.includes(secret), "a secret went over IPC");
        assert.ok(!disk.includes(secret), "a secret is in plain text on disk");
    }
    assert.ok(!/accessToken|refreshToken/i.test(crossed + disk));
    await invoke("TRAKT_CANCEL_CONNECT").catch(() => {});
    await mock.close();
    fs.rmSync(dir, { recursive: true, force: true });
    for (const name of ENV) delete process.env[name];
    assert.deepEqual(state.violations, []);
});

// a fresh copy of the controller, as after starting the app
function start() {
    for (const key of Object.keys(require.cache)) if (key.startsWith(DIST)) delete require.cache[key];
    const { traktController } = require("../dist/controllers/traktController");
    IPC = require("../dist/constants").IPC_CHANNELS;
    fake.handlers.clear();
    traktController.initIPC(dir);
}

async function invoke(name, ...args) {
    const value = await fake.handlers.get(IPC[name])({}, ...args);
    fake.returned.push(value);
    return value;
}

function seed({ clientId = CLIENT_ID, tokens = state.issueTokens(), blob } = {}) {
    blob ??= scramble(Buffer.from(JSON.stringify(tokens))).toString("base64");
    fs.writeFileSync(path.join(dir, "trakt.json"), JSON.stringify({ clientId, username: "mockuser", tokens: blob }));
    return tokens;
}
const saved = () => JSON.parse(fs.readFileSync(path.join(dir, "trakt.json"), "utf-8"));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(condition) {
    for (let i = 0; i < 500; i++) {
        if (await condition()) return;
        await sleep(10);
    }
    assert.fail("timed out");
}
const items = n => Array.from({ length: n }, (_, i) => ({ id: `tt${1000000 + i}`, name: `Movie ${i}`, addedAt: i }));
const history = n => Array.from({ length: n }, (_, i) => ({
    id: i + 1, watched_at: new Date(Date.UTC(2026, 11, 1) - i * 60000).toISOString(), type: "movie", movie: { title: `Film ${i}`, ids: {} },
}));
const historyRequests = () => state.count("/users/me/history/");

test("connect, restart, disconnect", async () => {
    start();
    assert.deepEqual(await invoke("TRAKT_GET_STATUS"), { clientId: null, connected: false, username: null, signIn: null, message: null });
    await invoke("TRAKT_SET_CLIENT_ID", `  ${CLIENT_ID}  `);
    const waiting = await invoke("TRAKT_CONNECT");
    assert.equal(waiting.signIn.userCode, "5055CC52");
    await invoke("TRAKT_OPEN_PAGE", "verify");
    assert.deepEqual(fake.opened, ["https://auth.trakt.tv/activate"]);
    state.approve();
    await until(async () => { const s = await invoke("TRAKT_GET_STATUS"); return s.connected && !s.signIn && s.username; });
    assert.equal(typeof saved().tokens, "string");

    start();
    const status = await invoke("TRAKT_GET_STATUS");
    assert.equal(status.connected, true);
    assert.equal(status.username, "mockuser");

    const after = await invoke("TRAKT_DISCONNECT");
    assert.equal(after.connected, false);
    assert.equal(saved().tokens, null);
    assert.equal(state.revoked.length, 1);
});

test("wrong Client ID gives a message, a malformed one is not saved", async () => {
    start();
    const malformed = await invoke("TRAKT_SET_CLIENT_ID", "nope");
    assert.equal(malformed.clientId, null);
    assert.match(malformed.message, /doesn't look like/);
    await invoke("TRAKT_SET_CLIENT_ID", "wrongclientid000000000000");
    const status = await invoke("TRAKT_CONNECT");
    assert.equal(status.connected, false);
    assert.match(status.message, /Client ID/);
    await until(async () => !(await invoke("TRAKT_GET_STATUS")).signIn);
});

test("cancel ends the sign-in without a message", async () => {
    start();
    await invoke("TRAKT_SET_CLIENT_ID", CLIENT_ID);
    await invoke("TRAKT_CONNECT");
    await invoke("TRAKT_CANCEL_CONNECT");
    await until(async () => !(await invoke("TRAKT_GET_STATUS")).signIn);
    assert.equal((await invoke("TRAKT_GET_STATUS")).message, null);
});

test("the dialog has the count, cancel imports nothing", async () => {
    seed();
    start();
    fake.answer = 1;
    assert.equal(await invoke("TRAKT_IMPORT", items(3)), null);
    assert.match(fake.dialogs[0].message, /3 movies/);
    assert.equal(fake.dialogs[0].cancelId, 1);
    assert.equal(state.requests.length, 0);
});

test("import, with duplicates and junk from the page", async () => {
    seed();
    start();
    const result = await invoke("TRAKT_IMPORT", [...items(2), ...items(2), null, 7, { id: 5 }, { id: "" }]);
    assert.match(fake.dialogs[0].message, /2 movies/);
    assert.equal(result.added, 2);
    assert.ok(fake.sent.some(([channel]) => channel === IPC.TRAKT_IMPORT_PROGRESS));
});

test("a second import while one runs is busy", async () => {
    seed();
    start();
    let open;
    fake.onDialog = () => new Promise(resolve => { open = resolve; });
    const first = invoke("TRAKT_IMPORT", items(2));
    const second = await invoke("TRAKT_IMPORT", items(2));
    assert.equal(second.error.code, "busy");
    open();
    assert.equal((await first).added, 2);
    fake.onDialog = null;
    assert.equal((await invoke("TRAKT_IMPORT", items(2))).existing, 2);
});

test("import when not connected shows no dialog", async () => {
    start();
    assert.equal((await invoke("TRAKT_IMPORT", items(2))).error.code, "not_connected");
    assert.equal(fake.dialogs.length, 0);
});

test("disconnect during a history load stops it", async () => {
    seed();
    state.history = history(900);
    state.faults.push({ path: "/users/me/history/", delay: 150 });
    start();
    const load = invoke("TRAKT_LOAD_HISTORY", false);
    await until(() => fake.sent.some(([channel]) => channel === IPC.TRAKT_HISTORY_PAGE));
    await invoke("TRAKT_DISCONNECT");
    const result = await load;
    assert.equal(result.ok, false);
    assert.equal(result.error.code, "cancelled");
    const requests = historyRequests();
    await sleep(400);
    assert.equal(historyRequests(), requests);
    assert.equal((await invoke("TRAKT_LOAD_HISTORY", false)).error.code, "not_connected");
});

test("history is cached until it changes or a refresh is asked for", async () => {
    seed();
    state.history = history(3);
    start();
    assert.equal((await invoke("TRAKT_LOAD_HISTORY", false)).entries.length, 3);
    assert.equal(historyRequests(), 1);
    state.history = history(4);
    assert.equal((await invoke("TRAKT_LOAD_HISTORY", false)).entries.length, 3);
    assert.equal(historyRequests(), 1);
    state.lastActivities.episodes = "2026-12-02T00:00:00.000Z";
    assert.equal((await invoke("TRAKT_LOAD_HISTORY", false)).entries.length, 4);
    assert.equal(historyRequests(), 2);
    state.history = history(5);
    assert.equal((await invoke("TRAKT_LOAD_HISTORY", true)).entries.length, 5);
    assert.equal(historyRequests(), 3);
});

test("two history loads at once share one", async () => {
    seed();
    state.history = history(3);
    start();
    const [a, b] = await Promise.all([invoke("TRAKT_LOAD_HISTORY", false), invoke("TRAKT_LOAD_HISTORY", false)]);
    assert.equal(a.entries.length, 3);
    assert.equal(b.entries.length, 3);
    assert.equal(historyRequests(), 1);
});

test("changing the Client ID signs out and drops the cache", async () => {
    seed();
    state.history = history(3);
    start();
    await invoke("TRAKT_LOAD_HISTORY", false);
    const same = await invoke("TRAKT_SET_CLIENT_ID", CLIENT_ID);
    assert.equal(same.connected, true);
    const status = await invoke("TRAKT_SET_CLIENT_ID", "otherclientid00000000000000");
    assert.equal(status.connected, false);
    assert.equal(saved().tokens, null);
    assert.equal((await invoke("TRAKT_LOAD_HISTORY", false)).error.code, "not_connected");
});

test("openPage only opens https trakt.tv", async () => {
    start();
    for (const page of ["verify", "other", "https://evil.com", undefined]) await invoke("TRAKT_OPEN_PAGE", page);
    assert.deepEqual(fake.opened, []);
    await invoke("TRAKT_OPEN_PAGE", "new-app");
    assert.deepEqual(fake.opened, ["https://app.trakt.tv/settings/apps/api/new"]);

    // a verification_url that isn't Trakt's
    const real = global.fetch;
    await invoke("TRAKT_SET_CLIENT_ID", CLIENT_ID);
    try {
        for (const url of ["https://evil.com/activate", "http://trakt.tv/activate", "https://trakt.tv.evil.com/", "https://trakt.tv@evil.com/", "file:///c:/x", "https://trakt.tv/activate"]) {
            global.fetch = async () => new Response(JSON.stringify({ device_code: "d", user_code: "u", verification_url: url, expires_in: 600, interval: 5 }), { status: 200 });
            start();
            await invoke("TRAKT_CONNECT");
            await invoke("TRAKT_OPEN_PAGE", "verify");
            await invoke("TRAKT_CANCEL_CONNECT");
        }
    } finally {
        global.fetch = real;
    }
    // only the last one
    assert.deepEqual(fake.opened.slice(1), ["https://trakt.tv/activate"]);
});

test("unreadable encrypted tokens give a message, not a crash", async () => {
    seed({ blob: Buffer.from("garbage").toString("base64") });
    start();
    const status = await invoke("TRAKT_GET_STATUS");
    assert.equal(status.connected, false);
    assert.equal(status.clientId, CLIENT_ID);
    assert.match(status.message, /couldn't be read/);
});

test("a damaged trakt.json starts empty", async () => {
    fs.writeFileSync(path.join(dir, "trakt.json"), "{not json");
    start();
    assert.equal((await invoke("TRAKT_GET_STATUS")).connected, false);
});

test("a lost sign-in is reported to the page", async () => {
    seed({ tokens: { ...state.issueTokens(), expiresAt: 0 } });
    state.refreshTokens.clear();
    start();
    assert.equal((await invoke("TRAKT_LOAD_HISTORY", false)).error.code, "expired");
    assert.equal((await invoke("TRAKT_GET_STATUS")).connected, false);
    const [, told] = fake.sent.find(([channel, s]) => channel === IPC.TRAKT_STATUS_CHANGED && s.connected === false);
    assert.match(told.message, /sign-in has ended/i);
    assert.match((await invoke("TRAKT_GET_STATUS")).message, /sign-in has ended/i);
});

test("signing out yourself or changing the Client ID needs no explanation", async () => {
    seed({ tokens: state.issueTokens() });
    start();
    assert.equal((await invoke("TRAKT_DISCONNECT")).message, null);
    seed({ tokens: state.issueTokens() });
    start();
    const status = await invoke("TRAKT_SET_CLIENT_ID", "anotherclientid0123456789");
    assert.equal(status.connected, false);
    assert.equal(status.message, null);
});

test("the packaged app ignores the test server variables", async () => {
    seed();
    const real = global.fetch;
    const urls = [];
    global.fetch = async url => { urls.push(String(url)); throw new Error("offline"); };
    try {
        fake.electron.app.isPackaged = true;
        start();
        await invoke("TRAKT_LOAD_HISTORY", false);
        await invoke("TRAKT_DISCONNECT");
    } finally {
        global.fetch = real;
    }
    assert.deepEqual(urls, ["https://api.trakt.tv/sync/last_activities", "https://auth.trakt.tv/oauth/revoke"]);
    assert.equal(state.requests.length, 0);
});

test("without encryption it refuses to connect", async () => {
    fake.encryption = false;
    start();
    await invoke("TRAKT_SET_CLIENT_ID", CLIENT_ID);
    const status = await invoke("TRAKT_CONNECT");
    assert.equal(status.connected, false);
    assert.equal(status.signIn, null);
    assert.match(status.message, /can't store/);
    assert.equal(state.requests.length, 0);
});
