const test = require("node:test");
const assert = require("node:assert");
const { START, STOP, LENGTH, buildStrip, casePool, detailHref, filterFromHash, pickWinner, posterSources } = require("../dist/preload/ui/randomPick/caseData.js");

const item = (id, type = "movie", extra = {}) => ({ _id: `tt${id}`, name: `Title ${id}`, type, removed: false, temp: false, ...extra });
const movies = n => Array.from({ length: n }, (_, i) => item(i + 1));
const ids = items => items.map(i => i._id);

test("the case only holds what's really in the library", () => {
    const library = [
        item(1), item(2, "series"), item(3, "anime"), item(4, "channel"), item(5, "tv"),
        item(6, "movie", { removed: true }), item(7, "series", { temp: true }),
    ];
    assert.deepStrictEqual(ids(casePool(library, "movies")), ["tt1"]);
    assert.deepStrictEqual(ids(casePool(library, "shows")), ["tt2", "tt3"]);
    assert.deepStrictEqual(ids(casePool(library, "both")), ["tt1", "tt2", "tt3"]);
});

test("starts on what the library page shows", () => {
    assert.strictEqual(filterFromHash("#/library"), "both");
    assert.strictEqual(filterFromHash("#/library?sort=name"), "both");
    assert.strictEqual(filterFromHash("#/library/movie?sort=lastwatched"), "movies");
    assert.strictEqual(filterFromHash("#/library/series"), "shows");
    assert.strictEqual(filterFromHash("#/library/channel"), "both");
    assert.strictEqual(filterFromHash("#/discover/movie"), null);
    assert.strictEqual(filterFromHash("#/"), null);
});

test("every title can win and the odds are even", () => {
    const pool = movies(5);
    const wins = new Map();
    for (let i = 0; i < 5000; i++) {
        const id = pickWinner(pool, null, () => (i % 5000) / 5000)._id;
        wins.set(id, (wins.get(id) ?? 0) + 1);
    }
    assert.deepStrictEqual([...wins.values()], [1000, 1000, 1000, 1000, 1000]);
    assert.strictEqual(pickWinner([]), null);
});

test("spinning again gives another title, unless there's only one", () => {
    const pool = movies(2);
    for (let i = 0; i < 50; i++) assert.strictEqual(pickWinner(pool, pool[0])._id, "tt2");
    assert.strictEqual(pickWinner(movies(1), pool[0])._id, "tt1");
});

test("the strip is full and stops at the winner, for any library size", () => {
    for (const size of [1, 2, 3, 5, 12, 13, 14, 300]) {
        const pool = movies(size);
        for (let run = 0; run < 20; run++) {
            const winner = pickWinner(pool);
            const strip = buildStrip(pool, winner);
            assert.strictEqual(strip.length, LENGTH);
            assert.ok(strip.every(Boolean));
            assert.strictEqual(strip[STOP], winner);
            if (size > 2) strip.forEach((s, i) => assert.notStrictEqual(s, strip[i - 1], `size ${size}, repeated at ${i}`));
        }
    }
});

test("in a big library nothing repeats within a screen", () => {
    const pool = movies(300);
    const strip = buildStrip(pool, pool[7]);
    strip.forEach((s, i) => assert.ok(!strip.slice(Math.max(0, i - 12), i).includes(s)));
});

test("spinning again continues from the posters on screen", () => {
    const pool = movies(50);
    const first = buildStrip(pool, pool[0]);
    const visible = first.slice(STOP - START, STOP + START + 1);
    const second = buildStrip(pool, pool[1], visible);
    assert.deepStrictEqual(second.slice(0, visible.length), visible);
    assert.strictEqual(second[START], pool[0]);
    assert.strictEqual(second[STOP], pool[1]);
});

test("opens the page the library would", () => {
    assert.strictEqual(detailHref(item(1, "movie", { behaviorHints: { defaultVideoId: "tt1" } })), "#/detail/movie/tt1/tt1");
    assert.strictEqual(detailHref(item(2, "series", { behaviorHints: { defaultVideoId: null } })), "#/detail/series/tt2");
    assert.strictEqual(detailHref({ ...item(3, "series"), _id: "kitsu:12" }), "#/detail/series/kitsu%3A12");
});

test("posters come from the library first and only over http", () => {
    assert.deepStrictEqual(posterSources(item(1, "movie", { poster: "https://a.example/p.jpg" })),
        ["https://a.example/p.jpg", "https://images.metahub.space/poster/medium/tt1/img"]);
    assert.deepStrictEqual(posterSources({ ...item(1), _id: "kitsu:12", poster: "file:///c:/x.png" }), []);
});
