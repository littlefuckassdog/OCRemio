const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

const load = Module._load;
Module._load = function (name, ...rest) { return name === "electron" ? { ipcRenderer: {}, webFrame: {}, shell: {} } : load.call(this, name, ...rest); };
const store = new Map();
globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };

const data = require("../dist/preload/ui/hoverCards/cardData.js");
const settings = require("../dist/preload/ui/hoverCards/cardSettings.js");
const { asCode, findInCore } = require("../dist/preload/ui/hoverCards/titleInfo.js");
const movie = { type: "movie", id: "tt1" };

test("poster links: details, player and anything else", () => {
    assert.deepEqual(data.parsePosterLink("#/detail/movie/tt1/tt1"), movie);
    assert.deepEqual(data.parsePosterLink("#/detail/series/kitsu%3A7"), { type: "series", id: "kitsu:7" });
    assert.deepEqual(data.parsePosterLink("#/player/s/https%3A%2F%2Fa/https%3A%2F%2Fb/movie/tt1/tt1"), movie);
    for (const href of [null, "", "#/", "#/detail/movie", "#/library?sort=name", "#/detail/movie/%E0%A4%A"]) assert.equal(data.parsePosterLink(href), null, String(href));
});

test("movies open their streams, series their episodes", () => {
    assert.equal(data.detailHash(movie), "#/detail/movie/tt1/tt1");
    assert.equal(data.detailHash({ type: "series", id: "kitsu:7" }), "#/detail/series/kitsu%3A7");
});

test("runtime", () => {
    const cases = { "120 min": "2h", "136 min": "2h 16m", "2h 16min": "2h 16m", "45 min": "45 min", "1h": "1h", "": "", "about an hour": "about an hour" };
    for (const [from, to] of Object.entries(cases)) assert.equal(data.formatRuntime(from), to, from);
    assert.equal(data.formatRuntime(95), "1h 35m");
    assert.equal(data.formatRuntime(null), "");
});

test("reads what Stremio's core and Cinemeta send", () => {
    const core = data.readMeta(movie, {
        id: "tt1", name: "Ray Gunn", releaseInfo: "2026", runtime: "120 min", description: "Text", background: "https://x/b", poster: "https://x/p",
        links: [{ category: "imdb", name: "7.5" }, { category: "Genres", name: "Animation" }, { category: "Genres", name: "Action" }, { category: "Cast", name: "Tom Waits" }, { category: "Directors", name: "Brad Bird" }],
        trailerStreams: [{ ytId: "oAmCTknTA6I" }, { ytId: "x\"><script>" }], deepLinks: { player: null },
    });
    assert.deepEqual([core.year, core.runtime, core.genres, core.trailers, core.images, core.resume],
        ["2026", "2h", ["Animation", "Action"], ["oAmCTknTA6I"], ["https://x/b", "https://x/p"], null]);
    assert.deepEqual([core.rating, core.cast, core.directors], ["7.5", ["Tom Waits"], ["Brad Bird"]]);
    const cinemeta = data.readMeta(movie, { name: "A", genres: ["Drama"], trailers: [{ source: "oAmCTknTA6I", type: "Trailer" }], poster: "javascript:alert(1)" });
    assert.deepEqual([cinemeta.genres, cinemeta.trailers, cinemeta.images], [["Drama"], ["oAmCTknTA6I"], []]);
    assert.equal(data.readMeta(movie, null), null);
    assert.equal(data.readMeta(movie, { id: "tt1" }), null);
});

test("a library entry is filled in, and keeps its own name and its resume link", () => {
    const own = data.readMeta(movie, { _id: "tt1", name: "Mein Film", poster: "https://x/p", deepLinks: { player: "#/player/abc" } });
    const found = data.readMeta(movie, { id: "tt1", name: "My Film", description: "Text", background: "https://x/b", trailers: [{ source: "oAmCTknTA6I" }] });
    const info = data.mergeInfo(own, found);
    assert.deepEqual([info.name, info.resume, info.description, info.images], ["Mein Film", "#/player/abc", "Text", ["https://x/b", "https://x/p"]]);
    assert.equal(info.raw.id, "tt1");
    assert.equal(data.isComplete(own), false);
    assert.equal(data.isComplete(info), true);
    assert.equal(data.mergeInfo(own, null), own);
    assert.equal(data.mergeInfo(null, found), found);
});

test("a title that's also on the home page keeps its resume link", async () => {
    const entry = player => ({ _id: "tt1", type: "movie", name: "A", deepLinks: { player } });
    const models = {
        continue_watching_preview: { items: [entry("#/player/now")] },
        library: { catalog: [entry("#/player/old")] },
        board: { catalogs: [{ content: [{ id: "tt1", type: "movie", name: "A", description: "Text", deepLinks: {} }] }] },
    };
    const core = { getState: async model => models[model] };
    const find = () => new Function("core", `return ${findInCore(movie)}`)(core);
    const both = await find();
    assert.deepEqual([both.description, both.deepLinks.player], ["Text", "#/player/now"]);
    models.continue_watching_preview.items = models.library.catalog = [];
    assert.equal((await find()).deepLinks.player, null);
});

test("the card stays in the window and under the mouse", () => {
    const view = { width: 1480, height: 830 }, card = { width: 360, height: 400 };
    for (const poster of [[94, 126], [686, 126], [1302, 499], [1440, 700], [-100, -80]].map(([left, top]) => ({ left, top, width: 149, height: 217 }))) {
        for (const [fx, fy] of [[0.01, 0.01], [0.5, 0.5], [0.99, 0.99]]) {
            const mouse = { x: Math.max(1, Math.min(1479, poster.left + 149 * fx)), y: Math.max(1, Math.min(829, poster.top + 217 * fy)) };
            const { left, top } = data.placeCard(poster, card, view, mouse);
            assert.ok(left <= mouse.x && mouse.x <= left + 360 && top <= mouse.y && mouse.y <= top + 400, "under the mouse");
            assert.ok(left >= 0 && top >= 0 && left + 360 <= 1480 && top + 400 <= 830, `inside: ${left},${top}`);
        }
    }
});

test("settings: defaults, and broken values fall back", () => {
    assert.deepEqual([settings.isHoverCardsEnabled(), settings.isTrailerMuted(), settings.getTrailerVolume(), settings.getHoverDelay()], [true, true, 15, 2]);
    settings.setTrailerVolume(60);
    settings.setHoverDelay(3);
    assert.deepEqual([settings.getTrailerVolume(), settings.getHoverDelay()], [60, 3]);
    store.set("ocremio_hover_trailer_volume", "loud");
    store.set("ocremio_hover_delay", "-5");
    assert.deepEqual([settings.getTrailerVolume(), settings.getHoverDelay()], [15, 2]);
});

test("add-on text can't break out of the code it's put into", () => {
    const nasty = { name: "\"'`${1}\\ \n</script>\u2028" };
    assert.doesNotMatch(asCode(nasty), /[`$\\\n']|<\//);
    assert.deepEqual(eval(asCode(nasty)), nasty);
});
