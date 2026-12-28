// Temporary: screenshots the watch party in the real app, with a second person in a headless browser.
const fs = require("fs"), { spawn } = require("child_process");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function page(port, match) {
  for (let i = 0; i < 150; i++) {
    const list = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).catch(() => []);
    const t = list.find((x) => x.type === "page" && match(x.url));
    if (t) {
      const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
      let id = 0; const wait = new Map();
      ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) wait.get(d.id)?.(d); };
      const send = (method, params = {}) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
      const run = async (expression) => { const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails.exception)); return r.result.result.value; };
      const ui = (js) => run(`(()=>{const root=document.getElementById("stremiosync-root").shadowRoot; ${js}})()`);
      const click = (sel) => ui(`const b=root.querySelector('${sel}'); if(!b) return false; b.click(); return true;`);
      const until = async (js, what) => { for (let i = 0; i < 90; i++) { if (await run(js).catch(() => false)) return; await sleep(1000); } throw new Error("timed out: " + what); };
      const shot = async (file) => fs.writeFileSync(file, Buffer.from((await send("Page.captureScreenshot", { format: "jpeg", quality: 88 })).result.data, "base64"));
      return { send, run, ui, click, until, shot };
    }
    await sleep(1000);
  }
  throw new Error("no page on " + port);
}
const open = `(()=>{const d=document.getElementById("stremiosync-dock"); if(d){d.click(); return;} const p=document.getElementById("stremiosync-root").shadowRoot.getElementById("pill"); for (const t of ["pointerdown","pointerup"]) p.dispatchEvent(new PointerEvent(t,{bubbles:true,button:0,pointerId:1}));})()`;
const setName = (n) => `const el=root.getElementById("name"); el.value="${n}"; el.dispatchEvent(new Event("change")); return true;`;
(async () => {
  fs.mkdirSync("out", { recursive: true });
  const host = await page(9222, (u) => u.includes("web.stremio.com"));
  await host.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await host.until(`!!document.getElementById("stremiosync-root")`, "watch party script");
  await sleep(15000);
  await host.run(open); await sleep(1500);
  await host.ui(setName("Alex"));
  await host.click('[data-tab="create"]'); await sleep(500); await host.click('[data-a="create"]');
  await host.until(`!!document.getElementById("stremiosync-root").shadowRoot.querySelector("[data-copy]")`, "room on public relays");
  const code = await host.ui(`return root.querySelector("[data-copy]").dataset.copy`);
  const edge = spawn("C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", ["--headless=new", "--remote-debugging-port=9333", `--user-data-dir=${process.env.RUNNER_TEMP}\\guest`, "https://web.stremio.com/#/"], { stdio: "ignore" });
  try {
    const guest = await page(9333, (u) => u.includes("web.stremio.com"));
    await sleep(10000);
    await guest.run(fs.readFileSync("dist-watchparty.js", "utf8") + ";1"); await sleep(2000);
    await guest.run(open); await sleep(1500);
    await guest.ui(setName("Sam"));
    await guest.ui(`const i=root.getElementById("invite"); i.value=${JSON.stringify(code)}; return true;`);
    await guest.click('[data-a="joininvite"]');
    await host.until(`document.getElementById("stremiosync-root").shadowRoot.getElementById("mems").innerText.includes("Sam")`, "friend joining");
    console.log("joined over public relays with the copied code");
    await sleep(3000);
    if (!(await host.ui(`return !root.getElementById("panel").hidden`))) { await host.run(open); await sleep(1500); }
    // never publish a real code
    await host.ui(`root.querySelector(".code.token").textContent="4gil5yEXAMPLEonly"; return true;`);
    await host.shot("out/watch-together.jpg");
    console.log((await host.ui(`return root.getElementById("panel").innerText`)));
    await host.click('[data-a="prefs"]'); await sleep(1500);
    await host.ui(`root.getElementById("panel").scrollTop=500; return true;`); await sleep(500);
    await host.shot("out/settings.jpg");
    await host.click('[data-a="prefsdone"]'); await sleep(500); await host.click('[data-a="leave"]');
    await guest.click('[data-a="leave"]').catch(() => {});
    await sleep(2000);
  } catch (e) { await host.shot("out/failed.jpg"); throw e; }
  finally { edge.kill(); }
})().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
