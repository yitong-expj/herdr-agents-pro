// Updated: 2026-12-24 09:24
// Version: 1.1
// 1.1: time a fresh notification process through its first two WebKit frame callbacks.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const enabled = process.platform === "darwin" && process.env.AGENTS_PRO_COLD === "1";
const helper = fileURLToPath(new URL("../mods/agents-pro/helper/", import.meta.url));

function instrument() {
  return readFileSync(join(helper, "helper.js"), "utf8")
    .replace("panel.level =", "panel.alphaValue = 0.01; panel.ignoresMouseEvents = true; panel.level =")
    .replace("function show(d) {", `let start, times;
      function mark(key) { times[key] = Date.now() - start; }
      function show(d) { start = Date.now(); times = { gap: 0 };`)
    .replace("const elapsed = Date.now() - t;", 'mark("sync"); const elapsed = Date.now() - t;')
    .replace("const cfg = $.WK", 'mark("create"); const cfg = $.WK')
    .replace("card.web.loadHTMLStringBaseURL($(page), $());", `mark("load");
      card.web.loadHTMLStringBaseURL($(page + '<script>requestAnimationFrame(()=>{window.webkit.messageHandlers.pm.postMessage("raf1");requestAnimationFrame(()=>window.webkit.messageHandlers.pm.postMessage("raf2"))})</script>'), $());
      mark("submitted");`)
    .replace("const id = ObjC.unwrap(m.body);", `const id = ObjC.unwrap(m.body);
      if (id === "raf1" || id === "raf2") { mark(id); return; }`)
    .replace("card.ready = true;", 'mark("ready"); card.ready = true;')
    .replace("animate(card, to, SLIDE_IN);", 'animate(card, to, SLIDE_IN); mark("order");')
    .replace("tick += 1;", `tick += 1;
      if (tick === 1) writeText(dataDir + '/inbox/1.json', JSON.stringify({state:'done',project:'QA',summary:'Cold load'}));
      if (times?.raf2 && times.order) { writeText(dataDir + '/result', JSON.stringify(times)); quit('finished'); }`)
    .replace("  app.run;", `  let last = Date.now();
      $.NSTimer.scheduledTimerWithTimeIntervalRepeatsBlock(0.005, true, () => {
        const now = Date.now();
        if (times && !times.raf2) times.gap = Math.max(times.gap, now - last);
        last = now;
      });
      app.run;`);
}

test("measure cold main-loop gaps separately from page readiness and frame callbacks", {
  skip: !enabled, timeout: 90000,
}, t => {
  const script = instrument(), rows = [];
  for (let n = 0; n < 12; n++) {
    const dir = mkdtempSync(join(tmpdir(), "agents-pro-cold-"));
    const file = name => join(dir, name);
    try {
      writeFileSync(file("config.json"), JSON.stringify({ cards: true, hotkeys: null, usage: false }));
      writeFileSync(file("test.js"), script);
      execFileSync("/usr/bin/osascript", ["-l", "JavaScript", file("test.js"), "--dir", dir,
        "--template", join(helper, "card.html")], { timeout: 6000, killSignal: "SIGKILL" });
      const row = JSON.parse(readFileSync(file("result"), "utf8"));
      assert.ok(row.sync <= row.create && row.create < row.load && row.load <= row.submitted);
      assert.ok(row.submitted <= row.ready && row.ready <= row.order);
      assert.ok(row.raf2 >= row.raf1 && row.gap > 0);
      rows.push(row);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  // Real timings depend on load and displays. Never use a machine-specific time as a pass threshold.
  const stats = {};
  for (const key of Object.keys(rows[0])) {
    const sorted = rows.map(row => row[key]).sort((a, b) => a - b);
    stats[key] = { median: (sorted[5] + sorted[6]) / 2, max: sorted[11] };
  }
  t.diagnostic(JSON.stringify(stats));
});
