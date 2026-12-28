// What the app agrees to run or open for the page. Needs `npm run dist` first.
"use strict";
const { test, beforeEach, after } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const childProcess = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { EventEmitter } = require("node:events");

const DIST = path.join(__dirname, "..", "dist");
const userData = fs.mkdtempSync(path.join(os.tmpdir(), "launch-test-"));
const handlers = new Map(), dialogs = [], opened = [], spawned = [];
let answer = 0;

const electron = {
    app: { getPath: () => userData },
    ipcMain: { handle: (channel, handler) => handlers.set(channel, handler) },
    BrowserWindow: { getAllWindows: () => [] },
    dialog: { showMessageBox: async options => { dialogs.push(options); return { response: answer }; } },
    shell: { openExternal: async url => { opened.push(url); }, openPath: async file => { opened.push(file); return ""; } },
};
const fakeChildProcess = {
    ...childProcess,
    spawn: (program, args) => { spawned.push({ program, args }); return Object.assign(new EventEmitter(), { kill() {} }); },
};
const realLoad = Module._load;
Module._load = function (request, ...rest) {
    if (request === "electron") return electron;
    if (request === "child_process") return fakeChildProcess;
    return realLoad.call(this, request, ...rest);
};

const { externalPlayerController, openExternalUrlOrPlaylist } = require(path.join(DIST, "controllers", "externalPlayerController.js"));
const { mediaUrl, cleanPlaylist, localProgramPath, MEDIA_FILE_EXT } = require(path.join(DIST, "utils", "launchSecurity.js"));
const { IPC_CHANNELS } = require(path.join(DIST, "constants"));
externalPlayerController.initIPC();
const launch = (...args) => handlers.get(IPC_CHANNELS.LAUNCH_EXTERNAL_PLAYER)({}, ...args);

const custom = path.join(userData, "players", "vlc");
const stream = "http://127.0.0.1:11470/abc/0";
const realTimeout = global.setTimeout;
global.setTimeout = (fn, ms, ...rest) => (ms === 2000 ? null : realTimeout(fn, ms, ...rest)); // no player polling

beforeEach(() => { dialogs.length = opened.length = spawned.length = 0; answer = 0; });
after(() => fs.rmSync(userData, { recursive: true, force: true }));

test("only web video addresses become player arguments", async () => {
    for (const bad of ["--some-option=1", "/some/file", "C:\\some\\file", "file:///some/file", undefined])
        assert.equal(mediaUrl(bad), null);
    assert.equal(mediaUrl('https://host/a "b".mkv'), "https://host/a%20%22b%22.mkv");
    const refused = await launch("vlc", "--some-option=1", custom);
    assert.equal(refused.success, false);
    assert.equal(spawned.length + dialogs.length, 0);
});

const program = name => path.join(userData, "players", process.platform === "win32" ? `${name}.exe` : name);

test("a custom player runs only after a yes, asked once", async () => {
    assert.equal((await launch("mpv", stream, program("other"))).success, false);
    assert.equal((await launch("mpv", stream, program("another"))).success, false);
    assert.equal(dialogs.length, 1);
    assert.equal(spawned.length, 0);

    answer = 1;
    const subs = [{ url: "https://host/s.srt" }, { url: "/some/file" }];
    assert.equal((await launch("vlc", stream, program("vlc"), subs)).success, true);
    assert.equal((await launch("vlc", stream, program("vlc"))).success, true);
    assert.equal(dialogs.length, 2);
    assert.equal(spawned[0].program, program("vlc"));
    assert.deepEqual(spawned[0].args.filter(a => a.startsWith("--sub-file")), ["--sub-file=https://host/s.srt"]);
    const passwords = spawned.map(s => s.args.find(a => a.startsWith("--http-password=")));
    assert.notEqual(passwords[0], passwords[1]);
});

test("only full local paths are asked about", () => {
    assert.equal(localProgramPath("D:\\Players\\x\\..\\vlc.exe", "win32"), "D:\\Players\\vlc.exe");
    for (const bad of ["vlc.exe", "\\\\server\\share\\vlc.exe", "//server/share/vlc.exe", "\\vlc.exe", "C:\\a\\film.mp4", "C:\\a\\f.mp4:x.exe"])
        assert.equal(localProgramPath(bad, "win32"), null);
});

test("only links are opened", () => {
    for (const bad of ["file:///some/file", "C:\\some\\file", "\\\\server\\share\\file", "some-app:thing"])
        openExternalUrlOrPlaylist(bad);
    assert.deepEqual(opened, []);
    openExternalUrlOrPlaylist("https://example.com/");
    assert.deepEqual(opened, ["https://example.com/"]);
});

test("a playlist keeps only its web entries", () => {
    assert.equal(cleanPlaylist("#EXTM3U\n#EXTVLCOPT:x\n#EXTINF:0\nhttps://host/v.mkv\n"), "#EXTM3U\n#EXTINF:0\nhttps://host/v.mkv\n");
    assert.equal(cleanPlaylist("#EXTM3U\n/some/file\n"), null);
});

test("downloads are saved as video or subtitle files", () => {
    for (const ok of [".mkv", ".MP4", ".srt"]) assert.ok(MEDIA_FILE_EXT.test(ok));
    for (const bad of [".exe", ".bat", ".lnk", ".mp4.exe", ""]) assert.ok(!MEDIA_FILE_EXT.test(bad));
});
