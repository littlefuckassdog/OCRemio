const test = require("node:test");
const assert = require("node:assert/strict");

const { MAX_SUGGESTIONS, isLink, rankSuggestions, readResults } = require("../dist/preload/ui/search/suggestData.js");

const list = (type, ...names) => names.map((name, i) => ({ id: `${type}${i}-${name}`, type, name, year: "", poster: "" }));
const names = (query, movies, shows) => rankSuggestions(query, [list("movie", ...movies), list("series", ...shows)]).map(item => item.name);

test("reads titles and skips broken ones", () => {
    const poster = "https://images.metahub.space/poster/small/tt0903747/img";
    assert.deepEqual(readResults({ metas: [
        { id: "tt0903747", type: "series", name: "Breaking Bad", releaseInfo: "2008–2013", poster },
        { id: "tt2", type: "movie", name: "Untitled", poster: "javascript:alert(1)" },
        { id: "tt3", type: "movie" },
        null,
    ] }), [
        { id: "tt0903747", type: "series", name: "Breaking Bad", year: "2008", poster },
        { id: "tt2", type: "movie", name: "Untitled", year: "", poster: "" },
    ]);
    for (const broken of [null, {}, { metas: "no" }]) assert.deepEqual(readResults(broken), []);
});

test("mixes movies and shows, best known first", () => {
    assert.deepEqual(names("du", ["Dune", "Dune: Part Three", "Dunkirk"], ["Dune: Prophecy", "Dutton Ranch"]),
        ["Dune", "Dune: Prophecy", "Dune: Part Three", "Dutton Ranch", "Dunkirk"]);
});

test("the exact title goes first", () => {
    assert.equal(names("the office", ["The Office Wife", "The Office Party"], ["The Office"])[0], "The Office");
});

test("accents, dashes and a leading The don't matter", () => {
    assert.deepEqual(names("shogun", ["Shogun Assassin"], ["Shōgun"]), ["Shōgun", "Shogun Assassin"]);
    assert.deepEqual(names("spiderman", ["Marvel One", "Spider-Man"], []), ["Spider-Man", "Marvel One"]);
    assert.deepEqual(names("wall-e", ["WALL·E", "The Wolf of Wall Street"], []), ["WALL·E"]);
    assert.equal(names("lord of the r", ["Lord of War", "The Lord of the Rings"], [])[0], "The Lord of the Rings");
});

test("typos and other names of a title still find it", () => {
    assert.deepEqual(names("matrx", ["The Matrix", "The Matrix Reloaded"], ["Threat Matrix"]), ["The Matrix", "Threat Matrix", "The Matrix Reloaded"]);
    assert.deepEqual(names("casa de papel", ["La Casa de Papel: O Jogo"], ["Money Heist", "Berlin"]), ["La Casa de Papel: O Jogo", "Money Heist"]);
    const many = Array.from({ length: 12 }, (_, i) => `Casa de Papel ${i}`);
    const full = names("casa de papel", many, ["Money Heist"]);
    assert.equal(full.length, MAX_SUGGESTIONS);
    assert.ok(full.includes("Money Heist"));
});

test("no title twice", () => {
    const [dune] = list("movie", "Dune");
    assert.equal(rankSuggestions("dune", [[dune, dune], [dune]]).length, 1);
});

test("links aren't searched", () => {
    for (const link of ["magnet:?xt=urn:btih:abc", "https://example.com/a.mkv", " stremio://addon/manifest.json"]) assert.ok(isLink(link), link);
    for (const title of ["Mission: Impossible", "dune", "http"]) assert.ok(!isLink(title), title);
});
