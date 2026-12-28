// Temporary: watches every painted frame while switching pages in the real app.
const fs = require("fs");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  let t;
  for (let i = 0; i < 150 && !t; i++) { await sleep(1000); t = await fetch("http://127.0.0.1:9222/json").then((r) => r.json()).then((l) => l.find((x) => x.type === "page" && x.url.includes("web.stremio.com"))).catch(() => null); }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const wait = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) wait.get(d.id)?.(d); };
  const send = (method, params = {}) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const run = async (expression) => { const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails.exception)); return r.result.result.value; };
  const shot = async (f) => fs.writeFileSync(f, Buffer.from((await send("Page.captureScreenshot", { format: "jpeg", quality: 85 })).result.data, "base64"));
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  for (let i = 0; i < 60; i++) { if (await run(`!!document.querySelector("[data-eh-history-tab]")`)) break; await sleep(1000); }
  await sleep(10000);
  fs.mkdirSync("out", { recursive: true });
  // what is on screen at the sidebar and the top bar, frame by frame
  await run(`(() => {
    const s = window.__seen = { frames: 0, noTab: 0, navs: 0, noButton: 0, bars: 0, tabs: new Set() };
    const frame = () => {
      const nav = document.elementFromPoint(40, 360)?.closest('nav[class*="vertical-nav-bar"]');
      if (nav) { s.navs++; if (!nav.querySelector("[data-eh-history-tab]")) s.noTab++; }
      const bar = document.elementFromPoint(640, 40)?.closest('[class*="horizontal-nav-bar-container"]');
      if (bar && document.getElementById("stremiosync-root")) { s.bars++; if (!bar.querySelector("#stremiosync-dock")) s.noButton++; }
      s.frames++; requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  })()`);
  const pages = ["discover", "library", "history", "calendar", "addons", "settings", "", "history", "library", "addons", "history", "discover", "calendar"];
  const click = (p) => run(`(() => { const nav = document.elementFromPoint(40, 360)?.closest('nav[class*="vertical-nav-bar"]') || document.querySelector('nav[class*="vertical-nav-bar"]');
    const links = [...nav.querySelectorAll("a[href]")];
    const a = ${JSON.stringify(p)} === "history" ? nav.querySelector("[data-eh-history-tab]") : ${JSON.stringify(p)} === "" ? links[0] : links.find((x) => !x.hasAttribute("data-eh-history-tab") && x.getAttribute("href").startsWith("#/" + ${JSON.stringify(p)}));
    if (a) a.click(); else location.hash = "#/" + (${JSON.stringify(p)} === "history" ? "addons?enhanced=history" : ${JSON.stringify(p)}); })()`);
  for (const gap of [1500, 500, 150]) for (const p of pages) { await click(p); await sleep(gap); }
  await sleep(1500);
  console.log("RESULT", await run(`JSON.stringify({ frames: __seen.frames, sidebarFrames: __seen.navs, framesWithoutHistory: __seen.noTab, topBarFrames: __seen.bars, framesWithoutWatchButton: __seen.noButton })`));
  for (const p of ["history", "library", "calendar", "addons", ""]) {
    await click(p); await sleep(2500);
    console.log("PAGE", p || "home", await run(`(() => { const nav = document.elementFromPoint(40, 360).closest('nav[class*="vertical-nav-bar"]');
      return JSON.stringify([...nav.querySelectorAll("a[href]")].map((a) => a.getAttribute("title") + ([...a.classList].some((c) => c.startsWith("selected")) ? "*" : ""))); })()`));
    await shot("out/" + (p || "home") + ".jpg");
  }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
