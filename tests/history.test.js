const test = require("node:test");
const assert = require("node:assert");
const { filterEntries, countStats, groupByDay, dailyCounts } = require("../dist/preload/ui/trakt/historyData.js");

let id = 0;
// local time, so the tests mean the same in every time zone
const at = (...parts) => new Date(...parts).toISOString();
const play = (watchedAt, type = "movie", extra = {}) => ({
    id: ++id, watchedAt, type, title: type === "movie" ? "A movie" : "A show", year: 2020, imdb: type === "movie" ? "tt1" : "tt2",
    poster: null, season: type === "movie" ? null : 1, episode: type === "movie" ? null : id, episodeTitle: null, ...extra,
});
const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 11, 27, 15, 0).getTime();

test("past 30 days includes exactly 30 days ago and nothing older", () => {
    const entries = [
        play(new Date(NOW - 30 * DAY).toISOString()),
        play(new Date(NOW - 30 * DAY - 1).toISOString()),
        play(new Date(NOW).toISOString(), "episode"),
    ];
    const { total, recent } = countStats(entries, NOW);
    assert.deepStrictEqual(total, { plays: 3, movies: 2, episodes: 1 });
    assert.deepStrictEqual(recent, { plays: 2, movies: 1, episodes: 1 });
});

test("days are local, split at midnight, newest first", () => {
    const groups = groupByDay([
        play(at(2026, 11, 24, 23, 59, 59)),
        play(at(2026, 11, 25, 0, 0, 0)),
        play(at(2026, 11, 25, 23, 30)),
    ]);
    assert.deepStrictEqual(groups.map(g => [g.key, g.plays]), [["2026-12-25", 2], ["2026-12-24", 1]]);
    assert.ok(groups[0].items[0].entry.watchedAt > groups[0].items[1].entry.watchedAt);
});

test("1970 dates go last as unknown and never count as recent", () => {
    const entries = [play("1970-01-01T00:00:00.000Z"), play(at(2001, 0, 1))];
    const groups = groupByDay(entries);
    assert.deepStrictEqual(groups.map(g => g.key), ["2001-01-01", "unknown"]);
    assert.strictEqual(groups[1].date, null);
    // even when "now" is close to 1970
    assert.strictEqual(countStats([entries[0]], 0).recent.plays, 0);
    assert.strictEqual(dailyCounts([entries[0]], 0).reduce((sum, d) => sum + d.plays, 0), 0);
});

test("one show's episodes of one day share a card", () => {
    const groups = groupByDay([
        play(at(2026, 11, 20, 20), "episode"),
        play(at(2026, 11, 20, 21), "movie"),
        play(at(2026, 11, 20, 22), "episode"),
        play(at(2026, 11, 20, 23), "episode", { imdb: "tt3", title: "Other" }),
        play(at(2026, 11, 19, 22), "episode"),
    ]);
    assert.strictEqual(groups[0].plays, 4);
    assert.deepStrictEqual(groups[0].items.map(i => i.kind), ["show", "show", "movie"]);
    assert.strictEqual(groups[0].items[1].entries.length, 2);
    assert.strictEqual(groups[1].items[0].entries.length, 1);
});

test("shows without an imdb id group by title and year", () => {
    const [day] = groupByDay([
        play(at(2026, 11, 20, 20), "episode", { imdb: null }),
        play(at(2026, 11, 20, 21), "episode", { imdb: null }),
        play(at(2026, 11, 20, 22), "episode", { imdb: null, year: 1999 }),
    ]);
    assert.strictEqual(day.items.length, 2);
});

test("filters", () => {
    const entries = [play(at(2026, 0, 1)), play(at(2026, 0, 2), "episode")];
    assert.strictEqual(filterEntries(entries, "both").length, 2);
    assert.deepStrictEqual(filterEntries(entries, "movies").map(e => e.type), ["movie"]);
    assert.deepStrictEqual(filterEntries(entries, "shows").map(e => e.type), ["episode"]);
});

test("daily counts cover 30 calendar days ending today", () => {
    const days = dailyCounts([
        play(at(2026, 11, 27, 0, 0)),
        play(at(2026, 10, 28, 0, 0), "episode"),
        play(at(2026, 10, 27, 23, 59)),
    ], NOW, 30);
    assert.strictEqual(days.length, 30);
    assert.strictEqual(days[0].key, "2026-11-28");
    assert.strictEqual(days[29].key, "2026-12-27");
    assert.deepStrictEqual([days[0].episodes, days[29].movies], [1, 1]);
    assert.strictEqual(days.reduce((sum, d) => sum + d.plays, 0), 2);
});
