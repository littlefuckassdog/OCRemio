const test = require("node:test");
const assert = require("node:assert");
const { isNewer, publicRelease } = require("../dist/utils/releases.js");

test("only public releases are announced", () => {
    assert.deepEqual(publicRelease({ tag_name: "ocremio-1.0.5" }), { version: "1.0.5", tag: "ocremio-1.0.5" });
    for (const release of [
        { tag_name: "ocremio-1.0.5", prerelease: true },
        { tag_name: "ocremio-1.0.5", draft: true },
        { tag_name: "ocremio-1.0.5-beta.1" },
        { tag_name: "v3.0.0" },
        { tag_name: "ocremio-1.0.5/../../evil" },
        { message: "Not Found" },
        null,
    ]) assert.equal(publicRelease(release), null);
});

test("newer compares numbers, and a test version is older than its release", () => {
    for (const [latest, current] of [["1.0.5", "1.0.4"], ["1.0.10", "1.0.9"], ["1.1.0", "1.0.9"], ["2.0.0", "1.9.9"], ["1.0.5", "1.0.5-beta.2"]])
        assert.equal(isNewer(latest, current), true, `${latest} > ${current}`);
    for (const [latest, current] of [["1.0.4", "1.0.4"], ["1.0.4", "1.0.5"], ["1.0.4", "1.0.5-beta.1"], ["1.0.9", "1.0.10"]])
        assert.equal(isNewer(latest, current), false, `${latest} <= ${current}`);
});
