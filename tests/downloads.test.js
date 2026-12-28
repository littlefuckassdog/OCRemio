// Downloads: which sources count as debrid, and the download itself against a small local server.
// Needs `npm run dist` first.
"use strict";
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const { isFromDebrid, isDebridHost, debridNotice } = require("../dist/utils/debridSource");

const root = fs.mkdtempSync(path.join(os.tmpdir(), "ocremio-downloads-"));
const handlers = new Map();
const progress = [];
const win = { isDestroyed: () => false, webContents: { send: (_channel, p) => progress.push(structuredClone(p)) } };
const electron = {
    app: { getPath: name => path.join(root, name), isPackaged: false },
    ipcMain: { handle: (channel, handler) => handlers.set(channel, handler) },
    BrowserWindow: { getAllWindows: () => [win] },
    dialog: {}, shell: {},
};
const realLoad = Module._load;
Module._load = function (request, ...rest) { return request === "electron" ? electron : realLoad.call(this, request, ...rest); };

const VIDEO = crypto.randomBytes(6_000_000);
let server, base, cutAt = 0, current = VIDEO, ranges = [];
const invoke = (channel, ...args) => handlers.get(channel)({}, ...args);

function answer(req, res) {
    if (req.url.startsWith("/videos/")) { res.writeHead(200, { "content-length": 1000 }); return res.end(Buffer.alloc(1000)); }
    if (req.url.startsWith("/notready")) { res.writeHead(302, { location: "/videos/downloading_v3.mp4" }); return res.end(); }
    const from = Number(/bytes=(\d+)-/.exec(req.headers.range ?? "")?.[1] ?? 0);
    ranges.push(from);
    if (from >= current.length) { res.writeHead(416); return res.end(); }
    const headers = { "content-type": "video/x-matroska", "content-length": current.length - from };
    if (from) headers["content-range"] = `bytes ${from}-${current.length - 1}/${current.length}`;
    res.writeHead(from ? 206 : 200, headers);
    if (!cutAt) return res.end(current.subarray(from));
    const end = cutAt;
    cutAt = 0;
    res.write(current.subarray(from, end), () => setTimeout(() => res.destroy(), 50));
}

async function finished(id, states = ["completed", "failed", "cancelled", "paused"]) {
    for (let i = 0; i < 1500; i++) {
        const last = progress.findLast(p => p.id === id);
        if (last && states.includes(last.state)) return last;
        await new Promise(done => setTimeout(done, 10));
    }
    throw new Error(`${id} didn't finish`);
}

const start = (id, url, extra = {}) => invoke("enqueue-downloads", [{
    id, name: id, relativePath: `${id}/${id}`, source: { url: base + url, debrid: "yes", ...extra },
    meta: { videoId: id, metaId: id, type: "movie", name: id, streamId: id },
}]);

before(async () => {
    fs.mkdirSync(path.join(root, "userData"));
    server = http.createServer(answer);
    await new Promise(done => server.listen(0, "127.0.0.1", done));
    base = `http://127.0.0.1:${server.address().port}`;
    require("../dist/controllers/downloadController").downloadController.initIPC();
});
after(() => { setTimeout(() => process.exit(), 50).unref(); server.close(); fs.rmSync(root, { recursive: true, force: true }); });

test("debrid sources are told apart from torrents and other links", () => {
    const link = "https://addon.example/abc/file.mkv";
    const cases = [
        ["no", { name: "Torrentio\n1080p", infoHash: "a".repeat(40) }],
        ["no", { name: "[RD+] odd one", infoHash: "a".repeat(40), url: link }],
        ["no", { name: "YouTube" }],
        ["no", { name: "[RD+] live", url: "https://addon.example/live.m3u8" }],
        ["no", { name: "NAS", url: "http://192.168.1.5/movie.mkv" }],
        ["yes", { name: "[RD+] Torrentio\n4k", url: link }],
        ["yes", { name: "[RD download] Torrentio", url: link }],
        ["yes", { name: "[TB⚡] Comet 1080p", url: link }],
        ["yes", { name: "Torrentio (Instant RD)", url: link }],
        ["yes", { name: "✨ ⚡️ [PM] 🔑\nAddon", url: link }],
        ["yes", { name: "MediaFusion 🧲 AD ⚡️ 1080p", url: link }],
        ["yes", { name: "x", url: "https://torrentio.strem.fun/resolve/realdebrid/KEY/hash/null/0/a.mkv" }],
        ["yes", { name: "x", url: "https://aio.example/api/v1/debrid/playback/a/b/c.mkv" }],
        ["yes", { name: "x", url: "https://45-4.download.real-debrid.com/d/a.mkv" }],
        ["yes", { name: "x", url: link, bingeGroup: "comet|torbox|abc" }],
        ["check", { name: "Movie 1080p [WEB-DL]", url: link }],
        ["check", { name: "4K ✨", url: link }],
    ];
    for (const [expected, stream] of cases) assert.equal(isFromDebrid(stream), expected, JSON.stringify(stream));
});

test("only the services' own hosts count", () => {
    assert.ok(isDebridHost("https://store-1.wnam.tb-cdn.st/a.mkv"));
    assert.ok(isDebridHost("https://real-debrid.com/a"));
    assert.ok(!isDebridHost("https://real-debrid.com.evil.example/a"));
    assert.ok(!isDebridHost("https://notreal-debrid.com/a"));
});

test("a clip that says something went wrong isn't the video", () => {
    assert.match(debridNotice("https://a.example/videos/downloading_v3.mp4", 400_000), /ready yet/);
    assert.match(debridNotice("https://a.example/static/download_failed.mp4", 400_000), /download failed/);
    assert.match(debridNotice("https://a.example/x/playback/1", 400_000), /ready yet/);
    assert.equal(debridNotice("https://a.example/d/movie.mkv", 2e9), null);
    assert.equal(debridNotice("https://a.example/d/movie.mkv", null), null);
});

test("saves the file in the OCRemio folder and plays it instead of the link", async () => {
    await start("one", "/one.mkv");
    const done = await finished("one");
    assert.equal(done.state, "completed");
    assert.equal(done.path, path.join(root, "videos", "OCRemio", "one", "one.mkv"));
    assert.ok(fs.readFileSync(done.path).equals(VIDEO));
    const local = require("../dist/utils/DownloadLibrary").default.localUrl(`${base}/one.mkv`);
    const played = Buffer.from(await (await fetch(local)).arrayBuffer());
    assert.ok(played.equals(VIDEO));
});

test("a file that isn't ready fails, leaves nothing behind and doesn't take the name", async () => {
    await start("two", "/notready");
    const failed = await finished("two");
    assert.equal(failed.state, "failed");
    assert.match(failed.error, /ready yet/);
    assert.ok(!fs.existsSync(path.join(root, "videos", "OCRemio", "two")));
});

test("torrents and links that don't end at a debrid service are refused", async () => {
    const [refused] = await start("three", "/three.mkv", { infoHash: "a".repeat(40) });
    assert.equal(refused.success, false);
    await start("four", "/four.mkv", { debrid: "check" });
    assert.match((await finished("four")).error, /isn't from a debrid service/);
});

test("continues by itself after the connection is lost", async () => {
    cutAt = 2_000_000;
    ranges = [];
    await start("five", "/five.mkv");
    const done = await finished("five");
    assert.equal(done.state, "completed");
    assert.ok(ranges.length === 2 && ranges[1] > 0, String(ranges));
    assert.ok(fs.readFileSync(done.path).equals(VIDEO));
});

test("starts over when the link leads to another file by now", async () => {
    cutAt = 2_000_000;
    await start("six", "/six.mkv");
    await finished("six", ["progressing"]);
    await invoke("pause-download", "six");
    const paused = await finished("six");
    assert.equal(paused.state, "paused");
    current = crypto.randomBytes(7_000_000);
    await invoke("retry-download", "six");
    const done = await finished("six", ["completed", "failed"]);
    assert.equal(done.state, "completed");
    assert.ok(fs.readFileSync(done.path).equals(current));
    current = VIDEO;
});

test("deleting removes the file", async () => {
    const file = path.join(root, "videos", "OCRemio", "one", "one.mkv");
    assert.equal(await invoke("delete-downloaded", "one", "one"), true);
    assert.ok(!fs.existsSync(file));
});
