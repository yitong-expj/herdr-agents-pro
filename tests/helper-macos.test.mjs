// Updated: 2026-12-24 09:37
// Version: 2.4
// 2.4: share the isolated heap and power counters with the accelerated run.
// 2.3: time cold setup and count independent clock turns before each first load.
// 2.2: interleave duplicate deliveries and verify main-loop acknowledgements.
// 2.1: check native block growth and concurrent data-URL deliveries without network access.
// 1.3: run two workloads and measure idle retention and synchronous card latency.
// 1.2: expose the ready counter to the top-level WebKit callback.
// 1.1: opt-in isolated JXA, WebKit and pipe stress test without real shortcuts or Usage.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { snapshot } from "./helper-snapshot.mjs";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";

const enabled = process.platform === "darwin" && process.env.AGENTS_PRO_STRESS === "1";
const helper = fileURLToPath(new URL("../mods/agents-pro/helper/", import.meta.url));
const config = { cards: true, hotkeys: null, usage: false };
const read = path => { try { return readFileSync(path, "utf8"); } catch { return ""; } };

test("macOS helper survives invalid config, 100 captures, 600 local responses and 600 WebKit notifications", {
  skip: !enabled, timeout: 230000,
}, async t => {
  const dir = mkdtempSync(join(tmpdir(), "agents-pro-isolated-"));
  const file = name => join(dir, name);
  const script = read(join(helper, "helper.js"))
    // A data: response has no HTTP status or headers. Exercise the real session and body delegate.
    .replace("Number(resp.statusCode)", "200")
    .replace("ObjC.deepUnwrap(resp.allHeaderFields)", "{}")
    .replace("panel.level =", "panel.alphaValue = 0.01; panel.ignoresMouseEvents = true; panel.level =")
    .replace("const inside = p.x", "const inside = false && p.x")
    .replace("let serial = 0", "let costs = [], stages = [], frame = 0, ready = 0, serial = 0")
    .replace("function drawFrame() {", "function drawFrame() { frame++;")
    .replace("card.page = page;", "card.page = page; stages.push({id, frame, at: Date.now()});")
    .replace("function prepareView(card) {", `function prepareView(card) {
      stages.push({id:card.id, frame, at:Date.now()});`)
    .replace("let tick = 0;", `let tick = 0, captures = 0, errors = 0, seq = 0;
      let replies = 0, rejected = false, previous = null;
      const providers = Object.keys(PROVIDERS);
      function send(n) {
        const id = providers[n % providers.length];
        usage[id] = { request: { task: null } };
        http(id, 'GET', 'data:application/json,' + n, {}, null, (status, json) => {
          if (status !== 200 || json !== n) errors++;
          if (++replies === 600) {
            http(id, 'GET', 'data:text/plain,' + 'a'.repeat(MAX_USAGE_BYTES + 1), {}, null, (code, body) => {
              rejected = code === 0 && body === null;
            });
          }
          if (n + providers.length <= 600) send(n + providers.length);
        });
      }
      function next() {
        capture('/usr/bin/printf', ['ok'], text => {
          if (text !== 'ok') errors++;
          if (++captures < 100) next();
        });
      }`)
    .replace("if (elapsed >= 100)", "costs.push(elapsed); if (elapsed >= 100)")
    .replace("card.ready = true;", "card.ready = true; ready++;")
    .replace("tick += 1;", `tick += 1;
      if (tick === 4) {
        next();
        for (let i = 1; i <= providers.length; i++) send(i);
        capture('/nonexistent/agents-pro', [], s => { if (s) errors++; });
        capture('/bin/sleep', ['3'], s => { if (s) errors++; }, {timeout: 0.2});
        capture('/bin/sleep', ['3'], () => {errors++;}, {id: 'cancel'});
        stopCaptures('cancel');
      }
      reapCaptures();
      if (tick % 2 === 0 && exists(dataDir+'/go') && seq < (exists(dataDir+'/second') ? 600 : 300)) {
        if (previous) writeText(dataDir+'/inbox/'+seq+'-copy.json', JSON.stringify(previous));
        const d = previous = {project:'QA', state:'done', since:seq+1, summary:String(seq), action:{name:'none', args:{terminal:'t'+(seq%4)}}};
        writeText(dataDir+'/inbox/'+ (++seq) +'.json', JSON.stringify(d));
      }
      if (tick % 5 === 0) writeText(dataDir+'/stats', JSON.stringify({seq, serial, ready, captures, replies, rejected, errors, costs, stages,
        pending:capturing.size, active:pool.filter(x => x.owner).length, sleeping}));`);
  writeFileSync(file("test.js"), script);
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
  async function until(predicate, ms = 10000) {
    const deadline = Date.now() + ms;
    while (Date.now() < deadline && proc.exitCode === null && !proc.signalCode) {
      const stats = JSON.parse(read(file("stats")) || "{}");
      if (predicate(stats)) return stats;
      await delay(200);
    }
    assert.fail([stderr, read(file("helper.log")), read(file("stats"))].join("\n").slice(-1500));
  }
  await until(s => s.seq === 0);
  writeFileSync(file("config.json"), '{"cards":');
  await until(() => read(file("helper.log")).includes("invalid"));
  writeFileSync(file("config.json"), JSON.stringify(config));
  const start = await until(s => s.captures === 100 && s.replies === 600 && s.rejected && !s.pending, 20000);
  assert.equal(start.errors, 0);
  await delay(3000);
  const before = snapshot(proc.pid);
  t.diagnostic(JSON.stringify({ before, captures: start.captures, replies: start.replies }));
  assert.ok((before.NSConcreteFileHandle ?? 0) < 50, "file handles accumulated across completed commands");
  assert.ok(before.__NSMallocBlock__ < 1000, "per-request callbacks accumulated before rendering");
  writeFileSync(file("inbox/.probe-1234-abc"), "probe");
  await until(() => !read(file("inbox/.probe-1234-abc")));
  writeFileSync(file("go"), "");
  const { stages } = await until(s => s.ready >= 3);
  assert.equal(stages.length, 9);
  for (const id of ["ready-1", "ready-2", "ready-3"]) {
    const steps = stages.filter(s => s.id === id);
    assert.equal(steps.length, 3);
    assert.ok(steps[0].frame < steps[1].frame && steps[1].frame < steps[2].frame);
    t.diagnostic(JSON.stringify({ id, stageOffsets: steps.map(s => s.at - steps[0].at) }));
  }
  const first = snapshot(proc.pid);
  t.diagnostic(JSON.stringify(first));
  let firstBatch;
  for (const count of [300, 600]) {
    if (count === 600) writeFileSync(file("second"), "");
    const end = await until(s => s.serial === count && !s.active && s.sleeping, 95000);
    const costs = end.costs.splice(-300).sort((a, b) => a - b);
    const final = snapshot(proc.pid);
    t.diagnostic(JSON.stringify({ ready: end.ready, count, ms: [costs[149], costs[284], costs[299]], final }));
    assert.equal(end.errors, 0);
    assert.equal(end.ready, count);
    assert.equal(end.stages.length, 9);
    if (count === 300) firstBatch = final;
    assert.equal(final.NSPanel, 3);
    assert.equal(final.WKWebView, 3);
    assert.ok(final.power <= first.power + 1);
  }
  await delay(20000);
  const idle = snapshot(proc.pid);
  t.diagnostic(JSON.stringify({ idle }));
  // Allow framework caches to fluctuate, but reject the former ~4 extra blocks per card.
  assert.ok(idle.__NSMallocBlock__ - firstBatch.__NSMallocBlock__ < 600);
  assert.ok(idle.__NSObserver <= firstBatch.__NSObserver + 5);
  assert.doesNotMatch(read(file("helper.log")), /(?:capture|message|animate|tick): |Z card (?:load|create): /);
  writeFileSync(file("config.json"), JSON.stringify({ ...config, cards: false }));
  assert.equal(await Promise.race([exit, delay(2500).then(() => -1)]), 0);
});
