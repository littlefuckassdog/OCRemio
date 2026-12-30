const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

const load = Module._load;
Module._load = function (name, ...rest) { return name === "electron" ? { ipcRenderer: {}, webFrame: {}, shell: {} } : load.call(this, name, ...rest); };
const store = new Map();
globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };

const { getTimeMode, readTimeMode, setTimeMode } = require("../dist/preload/ui/player/timeLabel.js");

test("reads what the label shows", () => {
    assert.equal(readTimeMode("label-QFbsS", "01:52:07"), "duration");
    assert.equal(readTimeMode("label-QFbsS", "00:00:09-"), "remaining");
    assert.equal(readTimeMode("label-QFbsS end-time-FlYy9", "Ends at 10:42 PM"), "end");
});

test("can't tell while the video is loading", () => {
    for (const text of ["", "--:--:--", "00:00:00", "00:00:00-"]) assert.equal(readTimeMode("label-QFbsS", text), null, text);
});

test("time remaining is the default, and the choice is kept", () => {
    assert.equal(getTimeMode(), "remaining");
    setTimeMode("end");
    assert.equal(getTimeMode(), "end");
    store.set("ocremio_timeline_time", "nonsense");
    assert.equal(getTimeMode(), "remaining");
});
