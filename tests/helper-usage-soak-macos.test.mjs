// Updated: 2026-12-24 09:41
// Version: 1.3
// 1.3: measure both early and settled retention and assess all checkpoints after the full run.
// 1.2: include the final 59 seconds and write checkpoint statistics only once.
// 1.1: advance the isolated scheduler five days with real local delegate and pipe callbacks.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { snapshot } from "./helper-snapshot.mjs";

const enabled = process.platform === "darwin" && process.env.AGENTS_PRO_USAGE_SOAK === "1";
const helper = fileURLToPath(new URL("../mods/agents-pro/helper/", import.meta.url));
const read = path => { try { return readFileSync(path, "utf8"); } catch { return ""; } };

function fixture() {
  const src = read(join(helper, "helper.js"));
  const providers = src.indexOf("const PROVIDERS = {");
  const settings = src.indexOf("function setUsage(");
  const scheduler = src.indexOf("function fetchUsage(");
  const life = src.indexOf("// MARK: life");
  assert.ok(providers > 0 && providers < settings && settings < scheduler && scheduler < life);
  // Remove all live providers before starting the process. The driver advances only
  // scheduler time. The run loop, URLSession and command timeouts use the real clock.
  const local = `
    const totals = {codex:0, claude:0, antigravity:0};
    let simulated = 1700000000000, errors = 0, rounds = 0, limit = 0;
    const PROVIDERS = {};
    for (const id of Object.keys(totals)) PROVIDERS[id] = {
      found: () => true, creds: done => done({token:'fixture'}),
      fetch: (_, done) => {
        const n = ++totals[id];
        function finish(ok) {
          if (!ok) errors++;
          done({status:200, windows:[{label:'fixture', used:n%100}]});
        }
        if (id === 'antigravity') capture('/usr/bin/printf', [String(n)], text => finish(text === String(n)), {id});
        else http(id, 'GET', 'data:application/json,' + n, {}, null, (code, value) => finish(code === 200 && value === n));
      }
    };
  `;
  const driver = `
    let ticks = 0, reported = -1;
    $.NSTimer.scheduledTimerWithTimeIntervalRepeatsBlock(0.010, true, guarded('simulation', () => {
      if (Object.values(usage).some(st => st.busy)) return;
      // Let each minute's callbacks settle before simulating the rest of that minute.
      while (ticks < rounds * 60) {
        simulated += 1000; usageTick(); ticks++;
      }
      if (rounds >= limit) {
        if (reported !== rounds) {
          reported = rounds;
          writeText(dataDir+'/stats', JSON.stringify({rounds, totals, ticks, errors, pending:capturing.size,
            requests:Object.values(usage).filter(st=>st.request).length}));
        }
        limit = Number(readText(dataDir+'/limit')) || 0;
        return;
      }
      if (rounds % 100 === 0) writeText(dataDir+'/progress', String(rounds));
      if (rounds) simulated += 1000;
      usageTick(); ticks++; rounds++;
    }));
    app.run;`;
  return (src.slice(0, providers) + local + src.slice(settings, scheduler) +
    src.slice(scheduler, life).replaceAll("Date.now()", "simulated") + src.slice(life))
    .replace("Number(resp.statusCode)", "200")
    .replace("ObjC.deepUnwrap(resp.allHeaderFields)", "{}")
    .replace("  app.run;", driver);
}

test("five days of scheduled local responses, without remote providers or user logins", {
  skip: !enabled, timeout: 360000,
}, async t => {
  const dir = mkdtempSync(join(tmpdir(), "agents-pro-usage-soak-"));
  const file = name => join(dir, name);
  const config = { cards: true, hotkeys: null, usage: false };
  writeFileSync(file("test.js"), fixture());
  writeFileSync(file("config.json"), JSON.stringify(config));
  const proc = spawn("/usr/bin/osascript", ["-l", "JavaScript", file("test.js"), "--dir", dir,
    "--template", join(helper, "card.html")], { stdio: ["ignore", "ignore", "pipe"], env: { HOME: dir } });
  let stderr = "";
  proc.stderr.on("data", bytes => { stderr += bytes; });
  const exit = new Promise(resolve => proc.once("exit", resolve));
  t.after(async () => {
    if (proc.exitCode === null && !proc.signalCode) proc.kill("SIGKILL");
    await exit;
    rmSync(dir, { recursive: true, force: true });
  });
  const samples = [];
  for (const days of [1, 3, 5]) {
    const rounds = days * 1440;
    writeFileSync(file("limit"), String(rounds));
    const deadline = Date.now() + 110000;
    let stats;
    do {
      await delay(250);
      stats = JSON.parse(read(file("stats")) || "{}");
      if (proc.exitCode !== null || proc.signalCode || Date.now() > deadline)
        assert.fail([stderr, read(file("helper.log")), JSON.stringify(stats), read(file("progress"))].join("\n").slice(-1500));
    } while (stats.rounds !== rounds);
    assert.equal(stats.ticks, rounds * 60);
    assert.deepEqual(stats.totals, {codex:rounds, claude:rounds/2, antigravity:rounds/2});
    assert.equal(stats.errors + stats.pending + stats.requests, 0);
    const cache = JSON.parse(read(file("usage.json"))).providers;
    for (const [id, count] of Object.entries(stats.totals)) {
      assert.equal(cache[id].error, false);
      assert.equal(cache[id].windows[0].used, count%100);
    }
    const idle = Date.now();
    await delay(2000);
    const early = snapshot(proc.pid);
    console.log(JSON.stringify({days, stats, early}));
    await delay(Math.max(0, 20000 - (Date.now() - idle)));
    const settled = snapshot(proc.pid);
    console.log(JSON.stringify({days, settled}));
    samples.push({ early, settled });
  }
  const first = samples[0].settled;
  for (const {early, settled} of samples) {
    for (const counts of [early, settled]) {
      assert.ok((counts.NSConcreteFileHandle ?? 0) < 50);
      assert.ok(counts.__NSObserver <= first.__NSObserver + 5);
    }
    assert.ok(settled.__NSMallocBlock__ < first.__NSMallocBlock__ + 300);
  }
  assert.doesNotMatch(read(file("helper.log")), /(?:simulation|http|capture|tick): /);
  writeFileSync(file("config.json"), JSON.stringify({ ...config, cards: false }));
  assert.equal(await Promise.race([exit, delay(2500).then(() => -1)]), 0);
});
