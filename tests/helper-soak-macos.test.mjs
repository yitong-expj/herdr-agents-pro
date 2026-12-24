// Updated: 2026-12-24 09:40
// Version: 1.2
// 1.2: optionally exercise the shortcut task queue with local no-op commands.
// 1.1: accelerate real card deliveries in one isolated helper across multiple idle checkpoints.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { snapshot } from "./helper-snapshot.mjs";

const enabled = process.platform === "darwin" && process.env.AGENTS_PRO_SOAK === "1";
const helper = fileURLToPath(new URL("../mods/agents-pro/helper/", import.meta.url));
const read = path => { try { return readFileSync(path, "utf8"); } catch { return ""; } };
const ps = (pid, fields) => execFileSync("ps", ["-p", String(pid), "-o", fields], { encoding: "utf8" }).trim();
const cpuSeconds = pid => ps(pid, "time=").split(":").reduce((sum, n) => sum * 60 + Number(n), 0);
const commands = process.env.AGENTS_PRO_SOAK_COMMANDS === "1";
const steps = [100, 1000, 3000, 5000];

function instrument() {
  // Exercise the real inbox, pool, animation, WebKit page and timeout.
  // Send one new card only after the last ready receipt, so overload cannot hide dropped work.
  return read(join(helper, "helper.js"))
    .replace("running.splice(i, 1);", `running.splice(i, 1);
      if (r.why === 'shortcut top') {
        if (Number(r.task.terminationStatus) !== 0) throw new Error('test command failed');
        collected.push(Date.now() - r.t0);
      }`)
    .replace("const running = [];", "const running = [], collected = [];")
    .replace("panel.level =", "panel.alphaValue = 0.01; panel.ignoresMouseEvents = true; panel.level =")
    .replace("const inside = p.x", "const inside = false && p.x")
    .replace("let serial = 0", "let ready = 0, delivered = 0, goal = 0, peak = 0, serial = 0")
    .replace("card.ready = true;", `card.ready = true;
      if (card.id !== 'ready-' + (++ready)) throw new Error('out-of-order receipt');`)
    .replace("pool.push(entry);", "pool.push(entry); peak = Math.max(peak, pool.length);")
    .replace("let tick = 0;", `let tick = 0, previous = null, last = 0, gaps = [];
      const driver = $.NSTimer.scheduledTimerWithTimeIntervalRepeatsBlock(0.020, true, guarded('driver', () => {
        const now = Date.now();
        if (last) gaps.push(now - last);
        last = now;
        if (ready !== delivered) return;
        if (delivered >= goal) {
          driver.fireDate = $.NSDate.distantFuture;
          gaps.sort((a,b) => a-b);
          writeText(dataDir+'/result', JSON.stringify({goal, p95:gaps[Math.ceil(gaps.length*.95)-1], max:gaps[gaps.length-1]}));
          return;
        }
        if (previous) writeText(dataDir+'/inbox/copy.json', JSON.stringify(previous));
        const n = ++delivered;
        if (${commands} && n % 15 === 0) spawn('/usr/bin/true', [], 'agent.select', now, 'shortcut top');
        const terminal = n > 1000 && n <= 3000 ? 't1' : 't'+(n%4);
        previous = {project:'QA', state:n%2 ? 'done' : 'wait', since:n, summary:String(n),
          action:{name:'none', args:{terminal}}};
        writeText(dataDir+'/inbox/new.json', JSON.stringify(previous));
        drainInbox();
      }));
      driver.fireDate = $.NSDate.distantFuture;`)
    .replace("tick += 1;", `tick += 1;
      if (tick % 5 === 0) {
        if (ready === goal && !pool.some(x => x.owner)) {
          const next = Number(readText(dataDir+'/target'));
          if (next > goal) {
            goal = next; gaps = []; last = 0;
            driver.fireDate = $.NSDate.date;
          }
        }
        writeText(dataDir+'/stats', JSON.stringify({ready, serial, delivered, peak, sleeping,
          active:pool.filter(x => x.owner).length, pending:pending.size, recent:recent.size, collected, running:running.length}));
      }`);
}

test("5,000 receipt-paced notifications with idle resource checks in one macOS helper", {
  skip: !enabled, timeout: 600000,
}, async t => {
  const dir = mkdtempSync(join(tmpdir(), "agents-pro-soak-"));
  const file = name => join(dir, name);
  const config = { cards: true, hotkeys: null, usage: false };
  writeFileSync(file("test.js"), instrument());
  writeFileSync(file("config.json"), JSON.stringify(config));
  const proc = spawn("/usr/bin/osascript", ["-l", "JavaScript", file("test.js"), "--dir", dir,
    "--template", join(helper, "card.html")], { stdio: ["ignore", "ignore", "pipe"] });
  let stderr = "";
  proc.stderr.on("data", bytes => { stderr += bytes; });
  const exit = new Promise(resolve => proc.once("exit", resolve));
  t.after(async () => {
    if (proc.exitCode === null && !proc.signalCode) proc.kill("SIGKILL");
    await exit;
    rmSync(dir, { recursive: true, force: true });
  });
  let baseline;
  for (const count of steps) {
    const start = Date.now();
    writeFileSync(file("target"), String(count));
    let stats, last = -1, progress = start;
    for (;;) {
      await delay(250);
      stats = JSON.parse(read(file("stats")) || "{}");
      if (stats.ready > last) { last = stats.ready; progress = Date.now(); }
      if (proc.exitCode !== null || proc.signalCode || Date.now() - progress > 20000)
        assert.fail([stderr, read(file("helper.log")), JSON.stringify(stats)].join("\n").slice(-1600));
      assert.ok((stats.peak ?? 0) <= 3 && (stats.recent ?? 0) <= 256);
      if (stats.ready === count && stats.sleeping && !stats.active) break;
    }
    assert.equal(stats.delivered, count);
    assert.equal(stats.serial, count);
    assert.equal(stats.pending, 0);
    assert.equal(stats.peak, 3);
    assert.equal(stats.running, 0);
    assert.equal(stats.collected.length, commands ? Math.floor(count/15) : 0);
    const timing = JSON.parse(read(file("result")));
    assert.equal(timing.goal, count);
    if (commands) {
      const sorted = stats.collected.sort((a, b) => a - b);
      timing.tasks = sorted.length;
      timing.reapP95 = sorted[Math.ceil(sorted.length*.95)-1];
      timing.reapMax = sorted.at(-1);
    }
    const t0 = Date.now(), cpu = cpuSeconds(proc.pid);
    await delay(5000);
    const idleCPU = (cpuSeconds(proc.pid) - cpu) * 100000 / (Date.now() - t0);
    const rssKiB = Number(ps(proc.pid, "rss="));
    const threads = execFileSync("ps", ["-M", "-p", String(proc.pid)], { encoding:"utf8" }).trim().split("\n").length - 1;
    const counts = snapshot(proc.pid);
    const result = { ready: count, seconds: (Date.now()-start)/1000, timing, idleCPU: +idleCPU.toFixed(2), rssKiB, threads, counts };
    console.log(JSON.stringify(result));
    baseline ??= counts;
    assert.equal(counts.NSPanel, 3);
    assert.equal(counts.WKWebView, 3);
    assert.ok(counts.power <= 5);
    assert.ok(counts.__NSObserver <= baseline.__NSObserver + 5);
    assert.ok(counts.__NSMallocBlock__ < baseline.__NSMallocBlock__ + 600);
    assert.ok(counts.CVDisplayLink <= baseline.CVDisplayLink + 3);
    assert.doesNotMatch(read(file("helper.log")), /(?:driver|message|animate|tick): |Z card (?:load|create): /);
  }
  writeFileSync(file("config.json"), JSON.stringify({ ...config, cards: false }));
  assert.equal(await Promise.race([exit, delay(2500).then(() => -1)]), 0);
});
