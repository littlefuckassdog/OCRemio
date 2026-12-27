// "Remove Finished Movies" against a small stand-in for Stremio: its core state, how it saves the
// library, and the player page. Time runs 20 times faster.
const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

const SPEED = 20;
const realSetTimeout = setTimeout, realSetInterval = setInterval;
globalThis.setTimeout = (fn, ms, ...a) => realSetTimeout(fn, (ms ?? 0) / SPEED, ...a);
globalThis.setInterval = (fn, ms, ...a) => realSetInterval(fn, (ms ?? 0) / SPEED, ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));

const listeners = {};
const electron = { ipcRenderer: { on: (c, f) => { listeners[c] = f; }, invoke: async () => ({ success: true }), send() {} }, webFrame: {}, shell: {} };
const load = Module._load;
Module._load = function (name, ...rest) { return name === "electron" ? electron : load.call(this, name, ...rest); };

const store = new Map();
globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
globalThis.location = { hash: "#/", get href() { return `https://web.stremio.com/${this.hash}`; } };
globalThis.history = { back() { stremio.leave(); } };
let video = null;
globalThis.document = { getElementById: () => null, querySelector: sel => sel.includes("video") ? video : null };

const MIN = 60_000;
const LENGTH = 120 * MIN;

// the parts of Stremio's core that matter here
const stremio = {
    library: {}, player: null, removals: [], playingAtRemoval: null,
    add(id, type = "movie", state = {}, extra = {}) {
        this.library[id] = { _id: id, type, name: `Name <b>${id}</b>`, removed: false, temp: false, _ctime: "2026-01-01T00:00:00Z", _mtime: "2026-01-01T00:00:00Z", state: { timeOffset: 0, duration: LENGTH, ...state }, ...extra };
        this.save();
    },
    save() {
        const ids = Object.keys(this.library);
        // the newest copy is in library_recent, an old one can be left in library
        store.set("library_recent", JSON.stringify({ uid: "me", items: this.library }));
        store.set("library", JSON.stringify({ uid: "me", items: Object.fromEntries(ids.map(id => [id, { ...this.library[id], _mtime: "2020-01-01T00:00:00Z", removed: false }])) }));
    },
    open(id, { html5 = false } = {}) {
        // from one player straight into another the first one is never saved
        this.player = null;
        const item = this.library[id];
        this.player = { libraryItem: { ...item, state: { ...item.state } }, moved: false, selected: { id } };
        location.hash = `#/player/stream/base/meta/${item.type}/${id}/${id}`;
        video = { currentTime: item.state.timeOffset / 1000, duration: html5 ? NaN : 0 };
    },
    play(at) { // both agree
        this.player.libraryItem.state = { timeOffset: at * LENGTH, duration: LENGTH };
        this.player.moved = true;
        video.currentTime = at * LENGTH / 1000; video.duration = LENGTH / 1000;
    },
    jumpUnseen(at) { video.currentTime = at * LENGTH / 1000; }, // a plugin seeks, core keeps its position
    ended() { video.currentTime = 0; video.duration = 0; },     // what the mpv bridge does at the end
    unload() {
        if (!this.player) return;
        const { libraryItem, moved } = this.player;
        this.player = null;
        if (!moved) return;
        if (libraryItem.state.timeOffset / libraryItem.state.duration > 0.9) libraryItem.state.timeOffset = 0;
        this.library[libraryItem._id] = { ...this.library[libraryItem._id], state: libraryItem.state, _mtime: new Date().toISOString() };
        const snapshot = this;
        setTimeout(() => snapshot.save(), 800); // saving takes a moment
    },
    leave() { this.unload(); video = null; location.hash = "#/"; },
    continueWatching() { return Object.values(this.library).filter(i => (!i.removed || i.temp) && i.state.timeOffset > 0).map(i => i._id); },
    core: {
        // like the real one: the libraryItem has nothing but the id and the position
        getState: async () => {
            const item = stremio.player?.libraryItem;
            if (!item) return { libraryItem: null, metaItem: null };
            return {
                selected: structuredClone(stremio.player.selected),
                libraryItem: { _id: item._id, state: { timeOffset: item.state.timeOffset, video_id: item._id } },
                metaItem: { type: "Ready", content: { id: item._id, type: item.type, name: item.name } },
            };
        },
        dispatch(action) {
            const { action: name, args } = action.args ?? {};
            if (action.action === "Ctx" && name === "RemoveFromLibrary") {
                stremio.playingAtRemoval = stremio.player?.libraryItem._id ?? null;
                stremio.removals.push(args);
                stremio.library[args] = { ...stremio.library[args], removed: true, _mtime: new Date().toISOString() };
                setTimeout(() => stremio.save(), 200);
            } else if (action.action === "Load") {
                const item = stremio.library[action.args.args.id];
                stremio.player = { libraryItem: { ...item, state: { ...item.state } }, moved: false };
            } else if (name === "TimeChanged") {
                stremio.player.libraryItem.state = { timeOffset: args.time, duration: args.duration };
                stremio.player.moved = true;
            } else if (action.action === "Unload") stremio.unload();
        },
    },
};

const Helpers = require("../dist/utils/Helpers.js").default;
Helpers._eval = js => new Function("core", `return (${js.trim()})`)(stremio.core);
const toasts = [];
Helpers.createToast = (id, title, message) => { if (id === "removeFinished") toasts.push(message); };
const feature = require("../dist/preload/ui/player/removeFinished.js");
feature.setupRemoveFinished();

async function scenario(run) {
    stremio.leave(); stremio.library = {}; stremio.removals = []; toasts.length = 0; store.clear(); stremio.save();
    feature.setRemoveFinishedEnabled(true);
    await sleep(1500);
    await run();
    await sleep(6000);
}
const watch = async (...points) => { for (const at of points) { stremio.play(at); await sleep(2500); } };

for (const html5 of [false, true]) {
    const player = html5 ? "HTML5" : "mpv";
    test(`${player}: left past 95% is removed, with an escaped toast, and not in Continue Watching`, () => scenario(async () => {
        stremio.add("tt1"); stremio.open("tt1", { html5 }); await watch(0.5, 0.96); stremio.leave();
    }).then(() => {
        assert.deepEqual(stremio.removals, ["tt1"]);
        assert.deepEqual(stremio.continueWatching(), []);
        assert.equal(stremio.playingAtRemoval, null);
        assert.equal(toasts.length, 1);
        assert.match(toasts[0], /&lt;b&gt;tt1/);
    }));
    test(`${player}: played to the end is removed`, () => scenario(async () => {
        stremio.add("tt1"); stremio.open("tt1", { html5 }); await watch(0.97, 0.999);
        if (!html5) stremio.ended();
        await sleep(1500); stremio.leave();
    }).then(() => assert.deepEqual(stremio.removals, ["tt1"])));
}
const kept = (name, run) => test(name, () => scenario(run).then(() => assert.deepEqual(stremio.removals, [])));

kept("left at 50% is kept", async () => { stremio.add("tt1"); stremio.open("tt1"); await watch(0.5); stremio.leave(); });
kept("left at 92% is kept, although Stremio resets it", async () => { stremio.add("tt1"); stremio.open("tt1"); await watch(0.92); stremio.leave(); });
kept("a finished series is kept", async () => { stremio.add("tt2", "series"); stremio.open("tt2"); await watch(0.98); stremio.leave(); });
kept("a movie watched before, opened and closed", async () => { stremio.add("tt1", "movie", { timesWatched: 1 }); stremio.open("tt1"); await sleep(2500); stremio.leave(); });
kept("jumped to the end, back to 20%, closed", async () => { stremio.add("tt1"); stremio.open("tt1"); await watch(0.97, 0.2); stremio.leave(); });
kept("jumped back by a plugin that Stremio doesn't notice", async () => {
    stremio.add("tt1"); stremio.open("tt1"); await watch(0.97); stremio.jumpUnseen(0.2); await sleep(2500); stremio.leave();
});
kept("switched off", async () => { feature.setRemoveFinishedEnabled(false); stremio.add("tt1"); stremio.open("tt1"); await watch(0.98); stremio.leave(); });
kept("switched off right after closing", async () => { stremio.add("tt1"); stremio.open("tt1"); await watch(0.98); stremio.leave(); await sleep(300); feature.setRemoveFinishedEnabled(false); });
kept("not in the library, only watched", async () => { stremio.add("tt1", "movie", {}, { removed: true, temp: true }); stremio.open("tt1"); await watch(0.98); stremio.leave(); });
kept("left at 50% straight into another movie", async () => { stremio.add("tt1"); stremio.add("tt3"); stremio.open("tt1"); await watch(0.5); stremio.open("tt3"); await watch(0.1); await sleep(3500 * SPEED); stremio.leave(); });
kept("opened again before it was saved", async () => { stremio.add("tt1"); stremio.open("tt1"); await watch(0.98); stremio.leave(); await sleep(300); stremio.open("tt1"); await sleep(3000); stremio.leave(); });

test("one finished movie straight into another: only the first goes", () => scenario(async () => {
    stremio.add("tt1"); stremio.add("tt3"); stremio.open("tt1"); await watch(0.5); stremio.leave(); await sleep(1500);
    stremio.open("tt1"); await watch(0.98); stremio.open("tt3"); await watch(0.1, 0.2);
    await sleep(3500 * SPEED); // waiting for a save that never comes uses the real clock
    await watch(0.3); stremio.leave();
}).then(() => { assert.deepEqual(stremio.removals, ["tt1"]); assert.deepEqual(stremio.continueWatching(), ["tt3"]); }));

// external players
const { IPC_CHANNELS } = require("../dist/constants/index.js");
const PlaybackState = require("../dist/utils/PlaybackState.js").default;
const external = require("../dist/preload/ui/externalPlayerInterceptor.js");
PlaybackState.getPlayerState = async () => ({ metaDetails: { runtime: "60 min", type: stremio.player.libraryItem.type, name: stremio.player.libraryItem.name }, stream: { content: { url: "http://x/video" } } });
async function outside(state, position, duration, type = "movie") {
    await scenario(async () => {
        await sleep(3500 * SPEED); // the launch cooldown uses the real clock
        stremio.add("tt9", type, state);
        store.set("externalPlayer", "vlc");
        stremio.open("tt9");
        external.checkExternalPlayer();
        await sleep(2000);
        assert.equal(location.hash, "#/");
        await listeners[IPC_CHANNELS.EXTERNAL_PLAYER_CLOSED]({}, { position, duration });
    });
    return stremio.removals;
}
test("external: closed past 95% is removed", async () => assert.deepEqual(await outside({}, 6900, 7200), ["tt9"]));
test("external: closed at 92% is kept", async () => assert.deepEqual(await outside({}, 6624, 7200), []));
test("external: length from Stremio's saved data counts", async () => assert.deepEqual(await outside({ duration: LENGTH }, 6900, null), ["tt9"]));
test("external: a guessed length never removes", async () => assert.deepEqual(await outside({ duration: 0 }, 6900, null), []));
test("external: series are kept", async () => assert.deepEqual(await outside({}, 6900, 7200, "series"), []));

test.after(() => { feature.setRemoveFinishedEnabled(false); });
