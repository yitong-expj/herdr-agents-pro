// agents-pro/helper/helper.js: the macOS side of Agents Pro's notifications and global shortcuts.
// Runs under macOS's own JavaScript for Automation: /usr/bin/osascript -l JavaScript helper.js --dir <data dir> --template <card.html> [--herdr-pid <pid>]
// Draws a card over every app when the mod drops one in <dir>/inbox, and listens for the system-wide
// shortcut that brings Herdr forward on the top agent, and fetches the agents' plan limits for the Usage
// block. Started only when the person turns on notifications, that shortcut or Usage. Nothing to build or
// install. It writes only <dir> and runs Herdr's own CLI; with Usage on it also reads the agents' own
// logins (read only, never renewed) and asks their services, runs /usr/bin/security for Claude's, and
// runs `agy usage --json` for Antigravity's. When Claude Code goes through a relay, it reads passive state
// from the local relay tap (relay-tap.mjs) or sub2api's read-only /v1/usage, never sending /v1/messages.
// Updated: 2026-12-24 09:22
// Version: 6.4
// 6.4: attach before loading and shorten the idle clock delay during first-card setup.
// 6.3: split cold panel, WebView and document setup across turns of the shared clock.
// 6.2: suppress duplicate reported transitions across drains and acknowledge live card probes.
// 6.1: reuse a native WebKit completion, file reader and main-queue URLSession delegate.
// 5.4: disable duplicate AppKit animations and avoid capturing a WebView in its own callback.
// 5.3: measure shortcut queue time, clear dismissed content and tear down observers on exit.
// 5.2: update the card body in place instead of repeatedly navigating a reused WebView.
// 5.1: bound card resources and inbox work, keep valid settings, retire stale usage jobs.
// 4.4: prefer specific message/detail fields over generic string error in apiError.
// 4.3: per-agent Usage switches (usageAgents): skip disabled agents completely in usageTick, stop in-flight
//      captures on toggle-off, and report usageAgents in status.json.
// 4.2: avoid inheriting stale pre-tap 900s interval on startup and allow zero-gap refresh for passive relay tap.
// 4.1: passive relay tap + 401/403 circuit breaker. Removes the 15-minute /v1/messages probe completely;
//      reads passive rate-limit headers and error details from relay-tap-state.json via relay-tap.mjs,
//      extracts real API error messages on failures, and halts auto-polling on 401/403 until token change
//      or manual refresh.
// 3.5: usage.json is a cache. It stays when Usage goes off or the helper exits, and turning Usage on picks
//      it up: each agent waits out its own pace from the cached check instead of being asked again at once
//      (a relay is not sent a message on every switch), and the list can show the cached limits at once.
// 3.4: model limits. A plan login's Claude also shows its per-model weekly limits (limits[] weekly_scoped,
//      named by the service, such as Fable; seven_day_opus / seven_day_sonnet); through a relay, the one
//      per-model scope is named Fable (the headers give only an id). Kimi reads its ratio pools (usages:
//      limit_5h, limit_7d, limit_month_total) before the older counts, so new plans show 5h and Month, not Week.
// 3.3: relays. Claude Code set to a relay (ANTHROPIC_BASE_URL in ~/.claude/settings.json) gets its limits
//      from the headers of a 1-token message sent to that relay every 15 minutes with the same key; CRS and
//      sub2api are named (sub2api's /v1/usage when no headers come back). Codex set to a relay shows a note
//      instead of the limits of a ChatGPT login it doesn't use. usage.json gives each agent's pace (every).
// 3.2: Antigravity instead of Gemini (Gemini CLI sign-in ended for personal accounts); a command run for
//      Usage gets empty stdin, its own environment and working folder, and a time limit.
// 3.1: Usage. With "usage": true in config.json, it asks Claude Code, Codex, Antigravity, Grok and Kimi for
//      the plan limits of the login each one keeps on this Mac (about once a minute; Claude and Antigravity
//      every 2 minutes) and writes them to usage.json; a usage-refresh file asks for them now. Antigravity's
//      come from its own CLI (agy usage --json), the interface Google supports; the others from their services.
// 2.7: follows one Herdr, the one whose pid the mod passes (--herdr-pid): with two Herdr apps open, the
//      first one macOS listed came forward, and either one quitting stopped the helper.
// 2.6: Herdr comes forward with NSRunningApplication.activateWithOptions (`open -b` returned 0 but left
//      the other app in front); a card file that doesn't parse yet is retried for 2s (the mod may still
//      be writing it) before it's dropped as bad.
// 2.5: clicks work: a click finds its card by window number (isEqual never matched), and the event
//      type is compared as a number (it arrives as the string "2", so === 2 never held).
// 2.4: only "top" is a system-wide shortcut; previous and next became Herdr's own in-app keys
//      (keys.json), so they no longer take ⌃⌥↑/↓ away from other apps.
// 2.3: a pressed shortcut is matched with Number(data1): data1 is a bridged NSInteger, and === against a
//      JS number never matched.
// 2.2: three shortcuts instead of one: "top" (agent.select 1), "prev" (agent.prev), "next" (agent.next),
//      each bringing Herdr forward; a pressed one is told apart by its EventHotKeyRef address.
// 2.1: rewritten from Swift (helper/main.swift 1.2) to JXA, so no compiler is needed; the capsule card
//      (card.html, 360×54) slides in from the right; the brand color comes from the icon's own fill.
//
// config.json: { "cards": true, "hotkeys": { "top": "ctrl-alt-o" } | null, "usage": true, "usageAgents": { ... } }
//              (polled twice a second; retain the last valid settings on read or parse failure)
// inbox/*.json: { "state": "wait"|"done", "project", "meta", "summary", "icon": "/abs/file.svg"|null,
//                 "action": { "name": "agent.focus", "args": { "terminal": ... } } | null }
// status.json (written here): { pid, version, herdrPid, cards, usage, usageAgents, hotkeys: { top: { keys, state: "ok"|"taken"|"unsupported" } } }
// usage.json (written here): { updated, providers: { <id>: { found, plan, windows: [{ label, used, resetsAt, group? }],
//              at, checked, note, error, every, passive? } } }: id is claude, codex, antigravity, grok or kimi; used is 0..100;
//              times are ms since 1970; at is the last answer that carried limits; every is the seconds between
//              checks; passive is true when limits come passively from relay-tap. Kept while Usage is off, as the cache the next turn-on starts from.
// usage-refresh (written by the mod): fetch every agent's limits now, within each one's shortest gap.
// card.html: {{state}} {{label}} {{brand}} {{icon}} {{project}} {{meta}} {{summary}} {{duration}};
//            <meta name="pm-size" content="360x54"> sets the card size. Re-read for every card.
//
// JXA traps (each one cost a test round): a callback that throws fails silently, so callbacks log their
// own errors; inline C functions (NSPointInRect, NSMouseInRect) aren't bridged; $.exit needs
// ObjC.import('stdlib'); WKScriptMessageHandler can't be named as a protocol but works without it;
// a view subclass never gets mouseDown, so clicks come from an app-level event monitor, which must
// swallow them or the card takes focus; blocks that AppKit calls off the main thread (NSTask
// terminationHandler, openApplication's completion) must not be JS functions, so tasks are polled and
// Herdr is brought forward with NSRunningApplication's activateWithOptions (synchronous; `open -b` from
// here doesn't take the front any more); a completion handler given as null or $() crashes osascript
// when WebKit calls it, so evaluateJavaScript gets a real (empty) function; a Ref's pointer has no
// number in JS, so its address is read from NSValue's description to match the event's data1; nor do
// two wrappers of one window compare equal, so a click finds its card by windowNumber; and bridged
// numbers (an event's type, a window's number) may arrive as strings, so compare them with Number().
// NSURLSession uses the main delegate queue. Initiate NSFileHandle reads on the main run loop
// because readInBackgroundAndNotify posts back to the thread that initiated the read.

ObjC.import('Cocoa');
ObjC.import('WebKit');
ObjC.import('Carbon');
ObjC.import('stdlib');
ObjC.bindFunction('open', ['int', ['char *', 'int']]);
ObjC.bindFunction('flock', ['int', ['int', 'int']]);
ObjC.bindFunction('getpid', ['int', []]);

const VERSION = "6.4";
const HERDR_BUNDLE = 'dev.herdr.app';
const MAX_CARDS = 3, GAP = 8, MARGIN = 14, DURATION = 8;
const SLIDE_IN = 0.28, SLIDE_OUT = 0.22, SHIFT = 0.2, CLOSE_ZONE = 44;
const FALLBACK_BRAND = '201,168,90';

const fm = $.NSFileManager.defaultManager;
let dataDir = '', templatePath = '', logPath = '', herdrPid = 0;

// The Herdr this helper works for: the one with herdrPid, else (no pid, or it isn't Herdr) the first one running.
function herdrApp() {
  if (herdrPid) {
    const a = $.NSRunningApplication.runningApplicationWithProcessIdentifier(herdrPid);
    if (!a.isNil() && ObjC.unwrap(a.bundleIdentifier) === HERDR_BUNDLE) return a;
  }
  const apps = $.NSRunningApplication.runningApplicationsWithBundleIdentifier($(HERDR_BUNDLE));
  return apps.count > 0 ? apps.objectAtIndex(0) : null;
}

// MARK: files and log

function readText(p) {
  const s = $.NSString.stringWithContentsOfFileEncodingError($(p), $.NSUTF8StringEncoding, null);
  return s.isNil() ? null : s.js;
}
function writeText(p, text) { $(text).writeToFileAtomicallyEncodingError($(p), true, $.NSUTF8StringEncoding, null); }
function remove(p) { fm.removeItemAtPathError($(p), null); }
// Seconds since the file was last written (0 when unknown).
function ageOf(p) {
  const a = fm.attributesOfItemAtPathError($(p), null);
  return a.isNil() ? 0 : -Number(a.objectForKey($.NSFileModificationDate).timeIntervalSinceNow);
}
function listDir(p) {
  const a = fm.contentsOfDirectoryAtPathError($(p), null);
  return a.isNil() ? [] : ObjC.deepUnwrap(a);
}

const stamp = $.NSISO8601DateFormatter.alloc.init;
stamp.formatOptions = $.NSISO8601DateFormatWithInternetDateTime | $.NSISO8601DateFormatWithFractionalSeconds;
function log(s) {
  try {
    const attrs = fm.attributesOfItemAtPathError($(logPath), null);
    if (!attrs.isNil() && ObjC.unwrap(attrs.objectForKey($.NSFileSize)) > 256000) remove(logPath);
    const data = $(`${stamp.stringFromDate($.NSDate.date).js} ${s}\n`).dataUsingEncoding($.NSUTF8StringEncoding);
    const h = $.NSFileHandle.fileHandleForWritingAtPath($(logPath));
    if (h.isNil()) fm.createFileAtPathContentsAttributes($(logPath), data, $());
    else { h.seekToEndOfFile; h.writeData(data); h.closeFile; }
  } catch (e) {}
}
// Wraps a callback that AppKit calls, so an error lands in the log instead of vanishing.
const guarded = (name, f) => (...a) => { try { return f(...a); } catch (e) { log(`${name}: ${e}`); } };

function quit(why) {
  log(why);
  for (const id of Object.keys(usage)) cancelUsage(id);
  for (const { panel, web } of pool) {
    if (web) {
      web.configuration.userContentController.removeScriptMessageHandlerForName('pm');
      web.stopLoading;
    }
    panel.contentView = $();
    panel.close;
  }
  remove(`${dataDir}/status.json`);
  $.exit(0);
}

// MARK: config and status

let cardsOn = false, lastConfig, badConfig = false;

function writeStatus() {
  const keys = {};
  for (const [name, h] of Object.entries(hotkeys)) keys[name] = { keys: h.spec, state: h.state };
  writeText(`${dataDir}/status.json`, JSON.stringify({ pid: $.getpid(), version: VERSION, herdrPid, cards: cardsOn, usage: usageOn, usageAgents: { ...usageAgents }, hotkeys: keys }));
}

function loadConfig() {
  const text = readText(`${dataDir}/config.json`);
  if (text === lastConfig) { badConfig = false; return; }
  let c;
  try { c = JSON.parse(text); } catch (e) {}
  const object = v => v && typeof v === 'object' && !Array.isArray(v);
  if (!object(c) || typeof c.cards !== 'boolean' || typeof c.usage !== 'boolean'
      || !(c.hotkeys === null || (object(c.hotkeys) && Object.values(c.hotkeys).every(v => typeof v === 'string')))
      || (c.usageAgents !== undefined && (!object(c.usageAgents) || Object.values(c.usageAgents).some(v => typeof v !== 'boolean')))) {
    if (!badConfig) log('config.json: unavailable or invalid, waiting for valid settings');
    badConfig = true;
    return;
  }
  badConfig = false;
  const cards = c.cards === true;
  const wanted = {};
  if (c.hotkeys && typeof c.hotkeys === 'object') {
    for (const name of Object.keys(ACTIONS)) if (typeof c.hotkeys[name] === 'string' && c.hotkeys[name]) wanted[name] = c.hotkeys[name];
  }
  const nextAgents = {};
  for (const id of Object.keys(PROVIDERS)) nextAgents[id] = c.usageAgents?.[id] !== false;
  const use = c.usage === true && Object.values(nextAgents).some(Boolean);
  if (!cards && !Object.keys(wanted).length && !use) quit('all features off, helper exits');
  if (cards !== cardsOn) log(`cards ${cards ? 'on' : 'off'}`);
  cardsOn = cards;
  if (!cardsOn) {
    pending.clear();
    for (const card of shown.slice()) dismiss(card);
  }
  setHotkeys(wanted);
  setUsage(use, nextAgents);
  writeStatus();
  lastConfig = text;
}

// MARK: Herdr

// goToHerdr brings Herdr to the front (synchronously, so no completion block is needed), then runs
// `Herdr do <command> <json>` (the app binary is its CLI).
const running = [];
function spawn(path, args, label, t0, why) {
  if (running.length >= 8) { log(`${why}: command limit reached`); return; }
  if (why.startsWith('shortcut ') && running.some(r => r.why === why && r.label === label && r.task.running)) return;
  const task = $.NSTask.alloc.init;
  task.executableURL = $.NSURL.fileURLWithPath($(path));
  task.arguments = $(args);
  task.standardOutput = $.NSFileHandle.fileHandleWithNullDevice;
  task.standardError = $.NSFileHandle.fileHandleWithNullDevice;
  if (!task.launchAndReturnError(null)) { log(`${why}: cannot run ${label}`); return; }
  running.push({ task, label, t0, why });
}
function goToHerdr(command, t0, why) {
  const url = $.NSWorkspace.sharedWorkspace.URLForApplicationWithBundleIdentifier($(HERDR_BUNDLE));
  if (url.isNil()) { log(`${why}: Herdr not found`); return; }
  // Activated directly: `open -b` from this background process returned 0 but left the other app in
  // front (macOS's cooperative activation); NSRunningApplication's activate works after a click or a hot key.
  const app = herdrApp();
  if (app) {
    if (!app.activateWithOptions($.NSApplicationActivateAllWindows)) log(`${why}: activation declined`);
  }
  else spawn('/usr/bin/open', ['-b', HERDR_BUNDLE], 'open', t0, why);
  if (command) spawn($.NSBundle.bundleWithURL(url).executablePath.js, ['do', ...command], command[0], t0, why);
}
// NSTask's terminationHandler runs off the main thread, so finished tasks are collected here.
function reapTasks() {
  for (let i = running.length - 1; i >= 0; i--) {
    const r = running[i];
    if (r.task.running) {
      if (!r.stopped && Date.now() - r.t0 > 10000) {
        r.stopped = true;
        r.task.terminate;
        log(`${r.why}: ${r.label} timed out`);
      }
      continue;
    }
    running.splice(i, 1);
    log(`${r.why}: ${r.label} code=${r.task.terminationStatus} +${Date.now() - r.t0}ms`);
  }
}

// MARK: cards

const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// An agent's icon from Herdr's own set, inlined: only .svg files, with any script and title stripped.
// Its first fill color becomes the card's brand color.
function icon(path) {
  if (typeof path !== 'string' || !path.endsWith('.svg')) return { svg: '', brand: FALLBACK_BRAND };
  const s = (readText(path) ?? '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<title>[\s\S]*?<\/title>/gi, '');
  const m = /fill="#([0-9a-f]{6})"/i.exec(s);
  const brand = m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)).join(',') : FALLBACK_BRAND;
  return { svg: s, brand };
}

function render(d) {
  let t = readText(templatePath) ?? "<body style='background:#222;color:#fff;font:13px -apple-system'>{{project}}: {{summary}}</body>";
  let size = { w: 360, h: 54 };
  const m = /name="pm-size" content="(\d+)x(\d+)"/.exec(t);
  if (m) size = { w: Number(m[1]), h: Number(m[2]) };
  const wait = d.state === 'wait';
  const ic = icon(d.icon);
  const fields = {
    state: wait ? 'wait' : 'done', label: wait ? 'WAITING' : 'DONE', brand: ic.brand, icon: ic.svg,
    project: esc(d.project), meta: esc(d.meta), summary: esc(d.summary), duration: String(DURATION),
  };
  const template = t;
  t = t.replace(/\{\{(\w+)\}\}/g, (all, k) => (k in fields ? fields[k] : all));
  const body = template.includes('window.__setCard') ? t.match(/<body>([\s\S]*?)<script>/)?.[1] : null;
  return { html: t, size, template, body };
}

// Only the document currently assigned to this slot may reveal its panel.
// The helper owns expiration, including the fallback page with no ring.
ObjC.registerSubclass({
  name: 'AgentsProMessages', superclass: 'NSObject',
  methods: {
    'userContentController:didReceiveScriptMessage:': { types: ['void', ['id', 'id']], implementation: guarded('message', (c, m) => {
      const id = ObjC.unwrap(m.body);
      const card = shown.find(x => x.id === id && x.web?.isEqual(m.webView));
      if (!card || card.ready) return;
      card.entry.template = card.template;
      card.retry = null;
      card.ready = true;
      card.left = DURATION * 1000;
      card.last = Date.now();
      const to = slot(shown.indexOf(card));
      card.panel.setFrameOrigin($.NSMakePoint(screen.origin.x + screen.size.width + 4, to.y));
      card.panel.orderFrontRegardless;
      animate(card, to, SLIDE_IN);
    }) },
  },
});
const messages = $.AgentsProMessages.alloc.init;

// A JS function passed directly to WebKit is wrapped in new blocks on every call.
// Keep one native block alive and pass it through a void NSInvocation. getObjects:range:
// initializes a typed Ref; indices 0 and 1 belong to the receiver and selector.
const ignoreResult = $.NSArray.arrayWithObject(ObjC.block(['void', ['id', 'id']], (result, error) => {}));
function evaluate(web, script) {
  const selector = $.NSSelectorFromString('evaluateJavaScript:completionHandler:');
  const call = $.NSInvocation.invocationWithMethodSignature(web.methodSignatureForSelector(selector));
  call.selector = selector;
  const text = $.NSArray.arrayWithObject(script);
  const arg = Ref();
  text.getObjectsRange(arg, $.NSMakeRange(0, 1));
  call.setArgumentAtIndex(arg, 2);
  ignoreResult.getObjectsRange(arg, $.NSMakeRange(0, 1));
  call.setArgumentAtIndex(arg, 3);
  call.invokeWithTarget(web);
}
const shown = []; // newest first, including pending loads
const pool = []; // a slot is free, showing or leaving, never duplicated
let serial = 0, screen = null;

// The screen under the pointer: where the person is looking.
function pointerScreen() {
  const p = $.NSEvent.mouseLocation, all = $.NSScreen.screens;
  for (let i = 0; i < all.count; i++) {
    const f = all.objectAtIndex(i).frame;
    if (p.x >= f.origin.x && p.x < f.origin.x + f.size.width && p.y >= f.origin.y && p.y < f.origin.y + f.size.height) return all.objectAtIndex(i).visibleFrame;
  }
  return $.NSScreen.mainScreen.visibleFrame;
}
function slot(i) {
  let y = screen.origin.y + screen.size.height - MARGIN;
  for (const c of shown.slice(0, i)) y -= c.size.h + GAP;
  const c = shown[i];
  return { x: screen.origin.x + screen.size.width - MARGIN - c.size.w, y: y - c.size.h };
}
const ease = t => 1 - Math.pow(1 - t, 3);
// One timer for all transitions. Replacing a slot's owner cancels its old animation.
let clock = null;
function animate(c, to, dur, done) {
  if (!c.ready) return;
  const f = c.panel.frame;
  c.anim = { from: { x: f.origin.x, y: f.origin.y }, to, start: Date.now(), dur, done };
  wakeClock();
}
function wakeClock() {
  if (!clock) {
    clock = $.NSTimer.scheduledTimerWithTimeIntervalRepeatsBlock(1 / 60, true, guarded('animate', drawFrame));
  } else if (sleeping) {
    clock.fireDate = $.NSDate.date;
  }
  sleeping = false;
}
let sleeping = false;
function drawFrame() {
  const now = Date.now();
  let cold = null;
  for (const entry of pool) {
    const card = entry.owner, a = card?.anim;
    if (card?.page && !cold) cold = card;
    if (!a) continue;
    const p = Math.max(0, Math.min(1, (now - a.start) / (1000 * a.dur))), e = ease(p);
    card.panel.setFrameOrigin($.NSMakePoint(a.from.x + (a.to.x - a.from.x) * e, a.from.y + (a.to.y - a.from.y) * e));
    if (p >= 1) {
      card.anim = null;
      if (a.done) a.done();
    }
  }
  if (cold) prepareView(cold);
  if (!pool.some(entry => entry.owner?.anim || entry.owner?.page)) {
    sleeping = true;
    clock.fireDate = $.NSDate.distantFuture;
  }
}
function relayout() { shown.forEach((c, i) => animate(c, slot(i), SHIFT)); }

function acquire(size) {
  const free = pool.find(entry => !entry.owner);
  if (free) return free;
  if (pool.length >= MAX_CARDS) {
    const leaving = pool.filter(entry => entry.owner.leaving).sort((a, b) => a.owner.leaving - b.owner.leaving)[0];
    release(leaving.owner);
    return leaving;
  }
  const panel = $.NSPanel.alloc.initWithContentRectStyleMaskBackingDefer($.NSMakeRect(0, 0, size.w, size.h),
    $.NSWindowStyleMaskBorderless | $.NSWindowStyleMaskNonactivatingPanel, $.NSBackingStoreBuffered, true);
  panel.level = $.NSStatusWindowLevel;
  panel.animationBehavior = $.NSWindowAnimationBehaviorNone;
  panel.opaque = false;
  panel.backgroundColor = $.NSColor.clearColor;
  panel.hasShadow = true;
  panel.hidesOnDeactivate = false;
  panel.collectionBehavior = $.NSWindowCollectionBehaviorCanJoinAllSpaces | $.NSWindowCollectionBehaviorFullScreenAuxiliary
    | $.NSWindowCollectionBehaviorStationary | $.NSWindowCollectionBehaviorIgnoresCycle;
  const entry = { panel, web: null, size, owner: null };
  pool.push(entry);
  return entry;
}

// Never capture a card in a delayed callback. The next frame looks up the slot's
// current owner, so replacing or releasing a partially built card cancels its work.
function prepareView(card) {
  const start = Date.now();
  const stage = card.web ? 'load' : 'create';
  try {
    if (!card.web) {
      const cfg = $.WKWebViewConfiguration.alloc.init;
      cfg.userContentController.addScriptMessageHandlerName(messages, 'pm');
      const size = card.size;
      const web = $.WKWebView.alloc.initWithFrameConfiguration($.NSMakeRect(0, 0, size.w, size.h), cfg);
      web.setValueForKey(false, 'drawsBackground');
      card.panel.contentView = web;
      card.entry.web = card.web = web;
      if (pool.length === 1) clock.fireDate = $.NSDate.dateWithTimeIntervalSinceNow(0.004);
    } else {
      const page = card.page;
      card.page = null;
      loadPage(card, page);
    }
  } catch (e) {
    card.page = null;
    dismiss(card);
    log(`card ${stage}: ${e}`);
  }
  const ms = Date.now() - start;
  if (ms >= 100) log(`slow card ${stage}: ${ms}ms`);
}

function show(d) {
  const { html, size, template, body } = render(d);
  const terminal = d.action?.args?.terminal ?? null;
  const action = d.action && typeof d.action.name === 'string' ? [d.action.name, JSON.stringify(d.action.args ?? {})] : null;
  if (terminal) for (const c of shown.filter(c => c.terminal === terminal)) dismiss(c);
  while (shown.length >= MAX_CARDS) dismiss(shown[shown.length - 1]);
  screen = pointerScreen();
  const entry = acquire(size);
  const { panel, web } = entry;
  if (entry.size.w !== size.w || entry.size.h !== size.h) {
    panel.setContentSize($.NSMakeSize(size.w, size.h));
    entry.size = size;
  }
  const id = 'ready-' + (++serial);
  const card = { entry, panel, web, id, size, template, action, terminal, hovering: false,
    ready: false, anim: null, last: Date.now(), left: DURATION * 1000 };
  entry.owner = card;
  shown.unshift(card);
  relayout();
  const page = html + '<script>window.webkit.messageHandlers.pm.postMessage("' + id + '")</script>';
  if (!web) {
    card.page = page;
    wakeClock();
    if (pool.length === 1) clock.fireDate = $.NSDate.dateWithTimeIntervalSinceNow(0.004);
    return;
  }
  if (!body || template !== entry.template) return loadPage(card, page);
  card.retry = { page, after: card.last + 1000 };
  // Pass escaped markup as data, never as source. Reload after a WebKit process reset.
  const js = 'window.__setCard(' + JSON.stringify(body) + ',' + JSON.stringify(id) + ')';
  evaluate(web, $(js));
}

function loadPage(card, page) {
  card.entry.template = null;
  card.retry = null;
  card.web.loadHTMLStringBaseURL($(page), $());
}

function release(card) {
  if (card.entry.owner !== card) return;
  card.anim = null;
  card.panel.orderOut($());
  if (!card.ready) card.web?.stopLoading;
  else evaluate(card.web, $('window.__stop && window.__stop(); document.body.textContent=""'));
  card.entry.owner = null;
}
function dismiss(card) {
  const i = shown.indexOf(card);
  if (i < 0) return;
  shown.splice(i, 1);
  card.leaving = Date.now();
  if (!card.ready) release(card);
  else {
    const f = card.panel.frame;
    animate(card, { x: screen.origin.x + screen.size.width + 4, y: f.origin.y }, SLIDE_OUT, () => release(card));
  }
  relayout();
}

// Matched by window number: isEqual between the event's window and the panel never holds in JXA.
const cardAt = ev => {
  if (ev.window.isNil()) return null;
  const n = Number(ev.window.windowNumber);
  return shown.find(c => c.ready && Number(c.panel.windowNumber) === n) ?? null;
};

// Hover: the cards' windows never become key, so WebKit gets no mouse moves; poll the pointer instead.
function hoverTick() {
  const p = $.NSEvent.mouseLocation;
  const now = Date.now();
  for (const c of shown.slice()) {
    if (!c.hovering) c.left -= Math.max(0, now - c.last);
    c.last = now;
    if (c.left <= 0) { dismiss(c); continue; }
    if (!c.ready) {
      if (c.retry && now >= c.retry.after) loadPage(c, c.retry.page);
      continue;
    }
    const f = c.panel.frame;
    const inside = p.x >= f.origin.x && p.x <= f.origin.x + f.size.width && p.y >= f.origin.y && p.y <= f.origin.y + f.size.height;
    if (inside === c.hovering) continue;
    c.hovering = inside;
    // WebKit calls this completion on the main thread; it must be a real function (null and $() crash).
    evaluate(c.web, $(`window.__hover && window.__hover(${inside})`));
  }
}

// MARK: folders

// Retain only the newest candidates that can fit. Yield between WebKit loads.
const pending = new Map();
// The same transition can arrive in separate batches from independent windows.
// Retain no card text. Test cards and older cores may lack a state timestamp.
const recent = new Map();
function duplicateCard(d, now) {
  const terminal = d.action?.args?.terminal;
  if (!terminal || !Number.isSafeInteger(d.since) || d.since <= 0) return false;
  const id = JSON.stringify([terminal, d.state, d.since]);
  const age = now - recent.get(id);
  if (age >= 0 && age < 30000) return true;
  recent.delete(id);
  recent.set(id, now);
  if (recent.size > 256) recent.delete(recent.keys().next().value);
  return false;
}
function drainInbox() {
  const inbox = `${dataDir}/inbox`;
  const names = listDir(inbox).filter(n => n.startsWith('.')
    ? /^\.probe-\d+-[a-z0-9]+$/.test(n) : n.endsWith('.json')).sort();
  const start = Date.now();
  for (const n of names.slice(0, 24)) {
    if (Date.now() - start > 12) break;
    const path = `${inbox}/${n}`;
    if (n.startsWith('.')) {
      if (cardsOn || ageOf(path) > 3) remove(path);
      continue;
    }
    const text = readText(path);
    let d = null;
    if (text !== null) try { d = JSON.parse(text); } catch (e) {}
    // Keep file order while the mod finishes an in-place write.
    if (d === null && ageOf(path) < 2) break;
    remove(path);
    if (!cardsOn) continue;
    if (!d || typeof d !== 'object') { log(`bad card: ${n}`); continue; }
    if (duplicateCard(d, start)) continue;
    const key = d.action?.args?.terminal || n;
    pending.delete(key);
    pending.set(key, d);
    if (pending.size > MAX_CARDS) pending.delete(pending.keys().next().value);
  }
  if (!cardsOn) pending.clear();
  if (!pending.size) return;
  const [key, d] = pending.entries().next().value;
  pending.delete(key);
  const t = Date.now();
  show(d);
  const elapsed = Date.now() - t;
  if (elapsed >= 100) log(`slow card: ${elapsed}ms`);
}

// MARK: shortcut (Carbon: no Accessibility permission needed)

// macOS virtual key codes (ANSI layout), by the key names GPUI keystrokes use.
const KEYS = {
  a: 0, s: 1, d: 2, f: 3, h: 4, g: 5, z: 6, x: 7, c: 8, v: 9, b: 11, q: 12, w: 13, e: 14, r: 15, y: 16, t: 17,
  1: 18, 2: 19, 3: 20, 4: 21, 6: 22, 5: 23, '=': 24, 9: 25, 7: 26, '-': 27, 8: 28, 0: 29, ']': 30, o: 31, u: 32,
  '[': 33, i: 34, p: 35, l: 37, j: 38, "'": 39, k: 40, ';': 41, '\\': 42, ',': 43, '/': 44, n: 45, m: 46, '.': 47,
  '`': 50, space: 49, enter: 36, tab: 48, escape: 53, backspace: 51,
  left: 123, right: 124, down: 125, up: 126,
  f1: 122, f2: 120, f3: 99, f4: 118, f5: 96, f6: 97, f7: 98, f8: 100, f9: 101, f10: 109, f11: 103, f12: 111,
};
const MODS = { ctrl: 4096, control: 4096, alt: 2048, option: 2048, shift: 512, cmd: 256, platform: 256, super: 256 };

// "ctrl-alt-j" -> { code, mods }. The key is the last part, so "ctrl--" is Ctrl+Minus.
function parseKeystroke(s) {
  const parts = s.toLowerCase().split('-');
  let key = parts.pop();
  if (key === '' && parts[parts.length - 1] === '') { parts.pop(); key = '-'; }
  if (!(key in KEYS)) return null;
  let mods = 0;
  for (const p of parts) {
    if (!(p in MODS)) return null;
    mods |= MODS[p];
  }
  return mods ? { code: KEYS[key], mods } : null;
}

// What each shortcut does once Herdr is in front. Kept as a table: a shortcut is told apart by its
// EventHotKeyRef, so adding one is a line here.
const ACTIONS = {
  top: ['agent.select', '{"index":1}'],
};

// name -> { spec, state, ref, addr }. addr is the EventHotKeyRef as a number, the same value the
// shortcut's system-defined event carries in data1.
const hotkeys = {};
// NSValue prints a pointer as {length = 8, bytes = 0xa083c5660a000000}: little-endian bytes.
function address(ref) {
  const m = /bytes = 0x([0-9a-f]{16})/.exec($.NSValue.valueWithPointer(ref).description.js);
  return m ? parseInt(m[1].match(/../g).reverse().join(''), 16) : null;
}
function setHotkeys(wanted) {
  for (const name of Object.keys(ACTIONS)) {
    const h = hotkeys[name], spec = wanted[name] ?? null;
    if (h && h.spec === spec) continue;
    if (h?.ref) $.UnregisterEventHotKey(h.ref);
    delete hotkeys[name];
    if (!spec) continue;
    const k = parseKeystroke(spec);
    if (!k) { hotkeys[name] = { spec, state: 'unsupported' }; log(`shortcut ${name} ${spec}: unsupported`); continue; }
    const ref = Ref();
    const id = Object.keys(ACTIONS).indexOf(name) + 1;
    const st = $.RegisterEventHotKey(k.code, k.mods, { signature: 0x4150524F, id }, $.GetApplicationEventTarget(), 0, ref); // "APRO"
    hotkeys[name] = st === 0 ? { spec, state: 'ok', ref: ref[0], addr: address(ref[0]) } : { spec, state: 'taken' };
    log(`shortcut ${name} ${spec}: ${hotkeys[name].state} (${st})`);
  }
}

// MARK: usage (plan limits; only while Usage is on)

// Each agent's login is read where its own CLI keeps it, every time, and never written or renewed: renewing
// would rotate tokens the CLI still holds. An expired login waits until the CLI renews it.
// $HOME, as the agents' CLIs use it (NSHomeDirectory ignores it), else the account's home folder.
const HOME = (() => {
  const h = $.NSProcessInfo.processInfo.environment.objectForKey('HOME');
  return h.isNil() || !h.js ? ObjC.unwrap($.NSHomeDirectory()) : h.js;
})();
// Seconds between fetches, and the shortest gap a "refresh now" may leave. Claude's endpoint rate-limits.
// agy takes about 9 s a run, so Antigravity is asked every 2 minutes too.
const USAGE_EVERY = { claude: 120, codex: 60, antigravity: 120, grok: 60, kimi: 60 };
const USAGE_GAP = { claude: 60, codex: 15, antigravity: 30, grok: 15, kimi: 15 };
const CLI = { claude: 'Claude Code', codex: 'codex', antigravity: 'agy', grok: 'grok', kimi: 'kimi' };
let usageOn = false, usageSession = null, lastUsage = null;
let usageAgents = { claude: true, codex: true, antigravity: true, grok: true, kimi: true };
const usage = {}; // id -> { found, plan, windows, at, checked, note, error, busy, started, next, last, backoff }

function readJSON(p) {
  const t = readText(p);
  if (t === null) return null;
  try { return JSON.parse(t); } catch (e) { return null; }
}
const exists = p => fm.fileExistsAtPath($(p));
const num = v => (v === null || v === undefined || v === '' || isNaN(Number(v)) ? null : Number(v));
// A time as ms since 1970, from ISO text (nanoseconds allowed), seconds, ms, or { seconds }.
function toMs(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'object') return toMs(v.seconds ?? null);
  if (typeof v === 'number') return v > 1e12 ? v : v * 1000;
  if (/^\d+(\.\d+)?$/.test(String(v))) return toMs(Number(v));
  const t = Date.parse(String(v).replace(/(\.\d{3})\d+/, '$1'));
  return isNaN(t) ? null : t;
}
// A window's length in seconds -> its label.
function span(sec) {
  const s = num(sec);
  if (!s) return 'Limit';
  const h = s / 3600;
  if (Math.abs(h - 24 * 7) < 12) return 'Week';
  if (Math.abs(h - 24) < 1) return 'Day';
  if (h >= 27 * 24 && h <= 32 * 24) return 'Month';
  return h >= 1 ? `${Math.round(h)}h` : `${Math.round(s / 60)}m`;
}

// URLSession delivers to the main queue. Match the task, not just its provider:
// a cancelled task may finish after a replacement has already started.
function currentTransfer(task) {
  const id = Number(task.taskIdentifier);
  for (const st of Object.values(usage)) {
    if (st.request?.task && Number(st.request.task.taskIdentifier) === id) return st.request;
  }
  return null;
}
ObjC.registerSubclass({
  name: 'AgentsProUsage', superclass: 'NSObject',
  methods: {
    'URLSession:dataTask:didReceiveData:': { types: ['void', ['id', 'id', 'id']], implementation: guarded('http data', (session, task, chunk) => {
      const request = currentTransfer(task);
      if (!request || !request.body) return;
      if (Number(request.body.length) + Number(chunk.length) > MAX_USAGE_BYTES) {
        request.body = null;
        task.cancel;
        return;
      }
      request.body.appendData(chunk);
    }) },
    'URLSession:task:didCompleteWithError:': { types: ['void', ['id', 'id', 'id']], implementation: guarded('http', (session, task, error) => {
      const request = currentTransfer(task);
      if (!request) return;
      const { body, complete } = request;
      request.task = request.body = request.complete = null;
      if (!error.isNil() || !body) return complete(0, null, {});
      const resp = task.response;
      const status = resp.isNil() ? 0 : Number(resp.statusCode);
      let json = null;
      if (Number(body.length) > 0) {
        const s = $.NSString.alloc.initWithDataEncoding(body, $.NSUTF8StringEncoding);
        if (!s.isNil()) try { json = JSON.parse(s.js); } catch (e) {}
      }
      const head = {};
      if (!resp.isNil()) {
        const all = ObjC.deepUnwrap(resp.allHeaderFields) ?? {};
        for (const [k, v] of Object.entries(all)) head[k.toLowerCase()] = String(v);
      }
      complete(status, json, head);
    }) },
  },
});

// One HTTPS request; done(status, json, headers) runs on the main thread (status 0: no answer; headers
// with lowercase names).
function http(id, method, url, headers, body, done) {
  const request = usage[id].request;
  if (!usageSession) {
    const cfg = $.NSURLSessionConfiguration.ephemeralSessionConfiguration;
    cfg.timeoutIntervalForRequest = 20;
    cfg.timeoutIntervalForResource = 40;
    usageSession = $.NSURLSession.sessionWithConfigurationDelegateDelegateQueue(cfg, $.AgentsProUsage.alloc.init, $.NSOperationQueue.mainQueue);
  }
  const req = $.NSMutableURLRequest.requestWithURL($.NSURL.URLWithString($(url)));
  req.HTTPMethod = $(method);
  for (const [k, v] of Object.entries(headers)) req.setValueForHTTPHeaderField($(String(v)), $(k));
  if (body !== null) req.HTTPBody = $(JSON.stringify(body)).dataUsingEncoding($.NSUTF8StringEncoding);
  request.body = $.NSMutableData.data;
  request.complete = done;
  request.task = usageSession.dataTaskWithRequest(req);
  request.task.resume;
}

// Runs a command and hands its output to done(text) on the main thread, without waiting for it here.
// opts: { env (added to this process's), cwd, timeout (s; usageTick stops it after that) }. stdin is empty.
const capturing = new Set();
// readInBackgroundAndNotify posts on the thread that initiated the read
// (our main run loop). Only still-active handles can consume a notification.
ObjC.registerSubclass({
  name: 'AgentsProReader', superclass: 'NSObject',
  methods: {
    'receivedChunk:': { types: ['void', ['id']], implementation: guarded('capture', n => {
      for (const job of capturing) {
        if (job.fh.isEqual(n.object)) return job.receive(n.userInfo.objectForKey($.NSFileHandleNotificationDataItem));
      }
    }) },
  },
});
const reader = $.AgentsProReader.alloc.init;
const MAX_USAGE_BYTES = 2 * 1024 * 1024;
function capture(path, args, done, opts = {}) {
  const task = $.NSTask.alloc.init;
  task.executableURL = $.NSURL.fileURLWithPath($(path));
  task.arguments = $(args);
  task.standardInput = $.NSFileHandle.fileHandleWithNullDevice;
  if (opts.cwd) task.currentDirectoryURL = $.NSURL.fileURLWithPath($(opts.cwd));
  if (opts.env) {
    const env = $.NSMutableDictionary.dictionaryWithDictionary($.NSProcessInfo.processInfo.environment);
    for (const [k, v] of Object.entries(opts.env)) env.setObjectForKey($(v), $(k));
    task.environment = env;
  }
  const pipe = $.NSPipe.pipe;
  task.standardOutput = pipe;
  task.standardError = $.NSFileHandle.fileHandleWithNullDevice;
  const fh = pipe.fileHandleForReading, center = $.NSNotificationCenter.defaultCenter;
  const data = $.NSMutableData.data;
  const job = { fh, receive, id: opts.id, until: Date.now() + (opts.timeout ?? 30) * 1000, finish };
  function finish(success, cancel = false) {
    if (!capturing.delete(job)) return;
    center.removeObserverNameObject(reader, $.NSFileHandleReadCompletionNotification, fh);
    fh.closeFile;
    if (!success && task.running) task.terminate;
    if (cancel) return;
    const s = success ? $.NSString.alloc.initWithDataEncoding(data, $.NSUTF8StringEncoding) : $();
    done(s.isNil() ? '' : s.js);
  }
  function receive(chunk) {
    if (chunk.isNil() || !Number(chunk.length)) return finish(!chunk.isNil());
    if (Number(data.length) + Number(chunk.length) > MAX_USAGE_BYTES) return finish(false);
    data.appendData(chunk);
    fh.readInBackgroundAndNotify;
  }
  center.addObserverSelectorNameObject(reader, $.NSSelectorFromString('receivedChunk:'), $.NSFileHandleReadCompletionNotification, fh);
  capturing.add(job);
  if (!task.launchAndReturnError(null)) { pipe.fileHandleForWriting.closeFile; finish(false); return; }
  fh.readInBackgroundAndNotify;
}
function reapCaptures() {
  for (const c of capturing) {
    if (Date.now() > c.until) { log('usage: a command ran too long, stopped'); c.finish(false); }
  }
}
function stopCaptures(onlyId = null) {
  for (const c of capturing) if (onlyId === null || c.id === onlyId) c.finish(false, true);
}
// The agy CLI (Antigravity): $ANTIGRAVITY_CLI_PATH, else where its installer and Homebrew put it.
function agyPath() {
  const env = $.NSProcessInfo.processInfo.environment.objectForKey('ANTIGRAVITY_CLI_PATH');
  const list = [env.isNil() ? null : env.js, `${HOME}/.local/bin/agy`, '/opt/homebrew/bin/agy', '/usr/local/bin/agy'];
  return list.find(p => p && fm.isExecutableFileAtPath($(p))) ?? null;
}

// MARK: relays (Claude Code set to a relay in ~/.claude/settings.json)
// Never send synthetic /v1/messages probes: if ANTHROPIC_BASE_URL points to the local relay tap, read
// relay-tap-state.json passively and ping its loopback health endpoint; otherwise only identify the relay
// (read-only /health) and use sub2api's read-only /v1/usage when available.
const TAP_DEFAULT_PORT = 47821;
const TAP_EVERY = 15;
const RELAY_INFO_EVERY = 300;
function localTapSelected() {
  const base = readJSON(`${HOME}/.claude/settings.json`)?.env?.ANTHROPIC_BASE_URL;
  return /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:\/|$)/i.test(String(base ?? '').trim());
}
const relayKinds = {}; // origin -> 'CRS' | 'sub2api' | null

// Which relay software answers at origin: CRS's /health names itself; sub2api's says only "ok" and has /setup/status.
function relayKind(origin, done) {
  if (origin in relayKinds) return done(relayKinds[origin]);
  const keep = k => { relayKinds[origin] = k; done(k); };
  http('claude', 'GET', `${origin}/health`, { Accept: 'application/json' }, null, (status, j) => {
    if (status === 200 && j?.service === 'claude-relay-service') return keep('CRS');
    if (status !== 200 || j?.status !== 'ok') return keep(null);
    http('claude', 'GET', `${origin}/setup/status`, { Accept: 'application/json' }, null, (s2, j2) => keep(s2 === 200 && j2?.data?.step ? 'sub2api' : null));
  });
}

// sub2api's own read-only /v1/usage: the key's limits (5h, 1d, 7d, total), else the subscription's, else the balance.
function sub2apiUsage(origin, key, done) {
  http('claude', 'GET', `${origin}/v1/usage`, { Authorization: `Bearer ${key}`, Accept: 'application/json' }, null, (status, j) => {
    if (status !== 200 || !j) return done({ status, detail: apiError(j) });
    const share = (label, used, limit, resetsAt) => (num(limit) > 0 && num(used) !== null ? { label, used: (num(used) / num(limit)) * 100, resetsAt: toMs(resetsAt) } : null);
    const names = { '5h': '5h', '1d': 'Day', '7d': 'Week' };
    const windows = (j.rate_limits ?? []).map(r => share(names[r.window] ?? r.window, r.used, r.limit, r.reset_at));
    if (j.quota) windows.push(share('Total', j.quota.used, j.quota.limit, null));
    const s = j.subscription;
    if (s) windows.push(share('Day', s.daily_usage_usd, s.daily_limit_usd, null), share('Week', s.weekly_usage_usd, s.weekly_limit_usd, null),
      share('Month', s.monthly_usage_usd, s.monthly_limit_usd, null));
    const list = windows.filter(Boolean);
    const balance = num(j.balance);
    done({ status: 200, plan: 'sub2api relay', windows: list,
      note: list.length ? null : balance !== null ? `$${balance.toFixed(2)} left on the relay` : 'The relay shows no limits for this key' });
  });
}

function tapUsage(c, done) {
  const state = readJSON(`${dataDir}/relay-tap-state.json`);
  http('claude', 'GET', `http://127.0.0.1:${c.tap.port}/__agents_pro_tap/health`, { Accept: 'application/json' }, null, (status, j) => {
    const kind = j?.kind ?? state?.kind ?? c.tap.kind ?? null;
    const plan = kind ? `${kind} relay` : 'Relay';
    const windows = Array.isArray(state?.windows) ? state.windows : [];
    const at = num(state?.at);
    if (status !== 200 || !j?.ok) {
      return done({ status: -1, passive: true, plan, windows, at, error: true, note: 'Local relay tap is not running' });
    }
    const note = state?.note ?? (windows.length ? null : 'Waiting for a Claude Code message');
    done({ status: 200, passive: true, plan, windows, at, error: Boolean(state?.error), note });
  });
}

function relayPassiveInfo(c, done) {
  const origin = c.relay.base.match(/^https?:\/\/[^/]+/i)?.[0];
  if (!origin) return done({ status: -1, passive: true, windows: [], at: null, error: true, note: 'ANTHROPIC_BASE_URL is not a web address' });
  relayKind(origin, kind => {
    if (kind === 'sub2api' && c.relay.hasKey) return sub2apiUsage(origin, c.token, done);
    const plan = kind ? `${kind} relay` : 'Relay';
    done({ status: 200, passive: true, plan, windows: [], at: null, error: false, note: 'Set up local relay tap to read limits safely' });
  });
}

function apiError(j) {
  const list = [j?.error?.message, j?.message, j?.detail, typeof j?.error === 'string' ? j.error : null, j?.error?.type];
  const m = list.find(v => typeof v === 'string' && v.trim());
  return m ? m.trim().replace(/\s+/g, ' ').slice(0, 120) : null;
}

// Per agent: where it lives (found when one of these folders exists), how to read its login
// (creds(done) -> { token, expires?, ... } or { note }), and how to ask for its limits
// (fetch(creds, done) -> { status, plan?, windows?, note?, detail?, passive?, at?, error? }).
const PROVIDERS = {
  claude: {
    dirs: ['.claude'],
    // A local relay tap or remote relay in ~/.claude/settings.json takes priority over Keychain/.credentials.json.
    creds(done) {
      const env = readJSON(`${HOME}/.claude/settings.json`)?.env ?? {};
      const base = String(env.ANTHROPIC_BASE_URL ?? '').trim().replace(/\/+$/, '');
      if (base && !/^https:\/\/api\.anthropic\.com$/i.test(base)) {
        const loop = base.match(/^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(?::(\d+))?/i);
        const tapCfg = readJSON(`${dataDir}/relay-tap.json`);
        if (loop) {
          const port = Number(loop[2]) || num(tapCfg?.port) || TAP_DEFAULT_PORT;
          return done({ token: 'tap', tap: { port, upstream: tapCfg?.upstream ?? null, kind: tapCfg?.kind ?? null }, every: TAP_EVERY, passive: true });
        }
        const key = env.ANTHROPIC_AUTH_TOKEN || env.ANTHROPIC_API_KEY;
        return done({ token: key || 'relay', relay: { base, hasKey: Boolean(key) }, every: RELAY_INFO_EVERY });
      }
      capture('/usr/bin/security', ['find-generic-password', '-s', 'Claude Code-credentials', '-w'], text => {
        let o = null;
        try { o = JSON.parse(text.trim()).claudeAiOauth ?? null; } catch (e) {}
        if (!o?.accessToken) o = readJSON(`${HOME}/.claude/.credentials.json`)?.claudeAiOauth ?? null;
        done(o?.accessToken ? { token: o.accessToken, expires: toMs(o.expiresAt), plan: o.subscriptionType ?? null }
          : { note: 'No Claude plan login (API key)' });
      }, { id: 'claude' });
    },
    fetch(c, done) {
      if (c.tap) return tapUsage(c, done);
      if (c.relay) return relayPassiveInfo(c, done);
      http('claude', 'GET', 'https://api.anthropic.com/api/oauth/usage', {
        Authorization: `Bearer ${c.token}`, 'anthropic-beta': 'oauth-2025-04-20', Accept: 'application/json', 'User-Agent': 'claude-code/2.1',
      }, null, (status, j) => {
        if (status !== 200 || !j) return done({ status, detail: apiError(j) });
        const w = (label, x) => (x && num(x.utilization) !== null ? { label, used: num(x.utilization), resetsAt: toMs(x.resets_at) } : null);
        // A plan without a 5-hour limit (a verified Ultra) has five_hour null. Per-model weekly limits come in
        // limits[] ({ kind: "weekly_scoped", percent, resets_at, scope: { model: { display_name } } }); the
        // older seven_day_opus / seven_day_sonnet, when set.
        const scoped = (Array.isArray(j.limits) ? j.limits : [])
          .filter(l => l?.kind === 'weekly_scoped' && num(l.percent) !== null)
          .map(l => ({ label: String(l.scope?.model?.display_name ?? 'Model'), used: num(l.percent), resetsAt: toMs(l.resets_at) }));
        done({ status, plan: c.plan, windows: [w('5h', j.five_hour), w('Week', j.seven_day),
          w('Opus', j.seven_day_opus), w('Sonnet', j.seven_day_sonnet), ...scoped].filter(Boolean) });
      });
    },
  },
  codex: {
    dirs: ['.codex'],
    // A model_provider other than OpenAI's (top of ~/.codex/config.toml) means a relay: the ChatGPT login
    // still in auth.json is then not the one in use, so its limits would mislead.
    creds(done) {
      const toml = (readText(`${HOME}/.codex/config.toml`) ?? '').split(/^\s*\[/m)[0];
      const provider = toml.match(/^\s*model_provider\s*=\s*["']([^"']+)["']/m)?.[1];
      if (provider && provider !== 'openai') return done({ note: 'Uses a relay (model_provider): limits not shown yet' });
      const a = readJSON(`${HOME}/.codex/auth.json`);
      const t = a?.tokens;
      done(t?.access_token ? { token: t.access_token, account: t.account_id ?? null }
        : { note: a?.OPENAI_API_KEY ? 'API key login: no plan limits' : 'Not signed in. Run codex to sign in.' });
    },
    fetch(c, done) {
      const h = { Authorization: `Bearer ${c.token}`, Accept: 'application/json' };
      if (c.account) h['ChatGPT-Account-Id'] = c.account;
      http('codex', 'GET', 'https://chatgpt.com/backend-api/wham/usage', h, null, (status, j) => {
        if (status !== 200 || !j) return done({ status, detail: apiError(j) });
        const rl = j.rate_limit ?? {};
        const w = x => (x && num(x.used_percent) !== null ? {
          label: span(x.limit_window_seconds), used: num(x.used_percent),
          resetsAt: toMs(x.reset_at) ?? (num(x.reset_after_seconds) !== null ? Date.now() + num(x.reset_after_seconds) * 1000 : null),
        } : null);
        done({ status, plan: j.plan_type ?? null, windows: [w(rl.primary_window), w(rl.secondary_window)].filter(Boolean) });
      });
    },
  },
  antigravity: {
    // Found when the agy CLI is. Google's terms allow its supported interfaces, not third-party use of its
    // login, so the limits come from `agy usage --json` (agy 1.5.22 or later), run with agy's own sign-in.
    found: () => agyPath() !== null,
    creds(done) { done({ token: 'agy', path: agyPath() }); },
    fetch(c, done) {
      capture(c.path, ['usage', '--json'], text => {
        let j = null;
        try { j = JSON.parse(text); } catch (e) {}
        const groups = j?.command?.data?.groups ?? j?.groups;
        if (!Array.isArray(groups)) {
          return done({ status: -1, note: text.trim() ? 'agy gave no usage. Update agy, or run it to sign in.' : 'agy gave no answer. Run agy to sign in.' });
        }
        // Per group ("Gemini Models", "Claude and GPT models"): its 5h and weekly buckets.
        const windows = [];
        for (const g of groups) {
          const group = String(g.name ?? '').replace(/\s+models?$/i, '') || null;
          for (const b of g.buckets ?? []) {
            const left = num(b.remaining_fraction ?? b.remainingFraction);
            if (left === null) continue;
            const w = String(b.window ?? '').toLowerCase();
            const label = w === 'weekly' ? 'Week' : w === 'daily' ? 'Day' : w === 'monthly' ? 'Month' : w || 'Limit';
            windows.push({ group, label, used: Math.max(0, Math.min(100, (1 - left) * 100)), resetsAt: toMs(b.reset_time ?? b.resetTime) });
          }
        }
        // Shortest window first inside each group, as the other agents show them.
        const rank = { '5h': 0, Day: 1, Week: 2, Month: 3 };
        windows.sort((a, b) => (a.group === b.group ? (rank[a.label] ?? 9) - (rank[b.label] ?? 9) : 0));
        done({ status: 200, plan: null, windows });
      }, { id: 'antigravity', env: { AGY_CLI_DISABLE_AUTO_UPDATE: 'true' }, cwd: dataDir, timeout: 90 });
    },
  },
  grok: {
    dirs: ['.grok'],
    // auth.json: one entry per sign-in, keyed by its issuer; the SuperGrok one first.
    creds(done) {
      const a = readJSON(`${HOME}/.grok/auth.json`) ?? {};
      const keys = Object.keys(a);
      const k = keys.find(x => x.startsWith('https://auth.x.ai')) ?? keys.find(x => x.startsWith('https://accounts.x.ai'));
      const e = k ? a[k] : null;
      done(e?.key ? { token: e.key, expires: toMs(e.expires_at) } : { note: 'Not signed in. Run grok login.' });
    },
    fetch(c, done) {
      http('grok', 'GET', 'https://cli-chat-proxy.grok.com/v1/billing?format=credits', {
        Authorization: `Bearer ${c.token}`, 'x-xai-token-auth': 'xai-grok-cli', Accept: 'application/json',
      }, null, (status, j) => {
        if (status !== 200 || !j) return done({ status, detail: apiError(j) });
        const cfg = j.config ?? j;
        let used = num(cfg.creditUsagePercent);
        const spent = num(cfg.onDemandUsed?.val ?? cfg.onDemandUsed), cap = num(cfg.onDemandCap?.val ?? cfg.onDemandCap);
        if (used === null && spent !== null && cap) used = (spent / cap) * 100;
        const end = toMs(cfg.currentPeriod?.end ?? cfg.billingPeriodEnd), start = toMs(cfg.currentPeriod?.start ?? cfg.billingPeriodStart);
        const label = start && end && end > start ? span((end - start) / 1000) : 'Credits';
        done({ status, plan: j.subscription_tier ?? cfg.subscriptionTier ?? null,
          windows: used === null ? [] : [{ label, used, resetsAt: end }], note: used === null ? 'Grok reports no usage yet' : null });
      });
    },
  },
  kimi: {
    dirs: ['.kimi', '.kimi-code'],
    // The Kimi Code CLI's login; its access token is short-lived and the CLI renews it.
    creds(done) {
      const o = [`${HOME}/.kimi-code/credentials/kimi-code.json`, `${HOME}/.kimi/credentials/kimi-code.json`].map(readJSON).find(x => x?.access_token);
      done(o ? { token: o.access_token, expires: toMs(o.expires_at) } : { note: 'Not signed in. Run kimi, then /login.' });
    },
    fetch(c, done) {
      http('kimi', 'GET', 'https://api.kimi.com/coding/v1/usages', { Authorization: `Bearer ${c.token}`, Accept: 'application/json' }, null, (status, j) => {
        if (status !== 200 || !j) return done({ status, detail: apiError(j) });
        const unit = { TIME_UNIT_MINUTE: 60, TIME_UNIT_HOUR: 3600, TIME_UNIT_DAY: 86400 };
        const row = (label, d) => {
          const limit = num(d?.limit), left = num(d?.remaining);
          const used = num(d?.used) ?? (limit !== null && left !== null ? limit - left : null);
          return limit && used !== null ? { label, used: (used / limit) * 100, resetsAt: toMs(d.resetTime ?? d.reset_at) } : null;
        };
        // Ratio pools first (usages: limit_5h, limit_7d, limit_month_total, each { used_ratio, reset_time }):
        // new plans have 5h and the monthly pool, no week; older plans add the week. Then the older counts
        // (limits[] windows, and usage = the week) for any window the pools don't give.
        const pools = j.usages && !Array.isArray(j.usages) ? j.usages : {};
        const ratio = (label, x) => (num(x?.used_ratio) !== null ? { label, used: num(x.used_ratio) * 100, resetsAt: toMs(x.reset_time ?? x.resetTime) } : null);
        const windows = [ratio('5h', pools.limit_5h), ratio('Week', pools.limit_7d), ratio('Month', pools.limit_month_total)].filter(Boolean);
        const older = (j.limits ?? []).map(l => {
          const w = l.window ?? l;
          return row(span(num(w.duration) * (unit[w.timeUnit] ?? 1)), l.detail ?? l);
        });
        older.push(row('Week', j.usage));
        for (const w of older) if (w && !windows.some(x => x.label === w.label)) windows.push(w);
        const rank = { '5h': 0, Day: 1, Week: 2, Month: 3 };
        windows.sort((a, b) => (rank[a.label] ?? 9) - (rank[b.label] ?? 9));
        const level = String(j.user?.membership?.level ?? '').replace(/^LEVEL_/i, '').replace(/_/g, ' ').toLowerCase();
        done({ status, plan: level || null, windows });
      });
    },
  },
};

function setUsage(on, agents = usageAgents) {
  const prevAgents = usageAgents;
  usageAgents = { ...agents };
  if (!on) {
    if (!usageOn) return;
    usageOn = false;
    log('usage off');
    for (const id of Object.keys(usage)) cancelUsage(id);
    for (const id of Object.keys(usage)) delete usage[id]; // usage.json stays, as the cache
    return;
  }
  const enabledList = Object.keys(PROVIDERS).filter(id => usageAgents[id]).join(', ');
  if (!usageOn) {
    usageOn = true;
    log(`usage on (${enabledList})`);
    for (const id of Object.keys(PROVIDERS)) usage[id] = fromCache(id);
    lastUsage = null;
    usageTick();
    return;
  }
  const changed = Object.keys(PROVIDERS).filter(id => prevAgents[id] !== usageAgents[id]);
  if (!changed.length) return;
  log(`usage agents: ${enabledList}`);
  for (const id of changed) {
    if (!usageAgents[id]) {
      cancelUsage(id);
    } else {
      usage[id] = fromCache(id);
    }
  }
  lastUsage = null;
  usageTick();
}

// An agent's state from the last usage.json: its limits, and its next check one pace after the cached one,
// so switching Usage off and on (or restarting Herdr) doesn't ask every service again at once.
function fromCache(id) {
  const c = (readJSON(`${dataDir}/usage.json`)?.providers ?? {})[id];
  if (!c || typeof c !== 'object') return { next: 0 };
  const checked = num(c.checked);
  let every = num(c.every) ?? USAGE_EVERY[id];
  const tapInstalled = id === 'claude' && usageAgents[id] && localTapSelected();
  let next = checked && checked <= Date.now() ? checked + every * 1000 : 0;
  if (tapInstalled || (id === 'claude' && every > RELAY_INFO_EVERY)) {
    every = tapInstalled ? TAP_EVERY : Math.min(every, RELAY_INFO_EVERY);
    next = 0;
  }
  return { found: !!c.found, plan: c.plan ?? null, windows: Array.isArray(c.windows) ? c.windows : [], at: num(c.at),
    checked, note: c.note ?? null, error: !!c.error, passive: !!c.passive, every, last: checked ?? 0,
    next };
}

// What an answer without limits means, in the person's terms.
function failure(id, status, detail) {
  if (status === 401 || status === 403) return detail ? `Auth error (${status}): ${detail}` : `Login rejected. Run ${CLI[id]} to sign in again.`;
  if (status === 429) return detail ? `Rate limited (429): ${detail}` : 'Rate limited, trying again later';
  if (status === 0) return 'No answer (offline?)';
  return detail ? `Error ${status}: ${detail}` : `The service answered ${status}`;
}

function cancelUsage(id) {
  const st = usage[id];
  if (!st) return;
  const request = st.request;
  st.request = null;
  st.busy = false;
  if (request?.task) {
    request.task.cancel;
    request.task = request.complete = request.body = null;
  }
  stopCaptures(id);
}

function fetchUsage(id, manualRefresh = false) {
  const p = PROVIDERS[id], st = usage[id], now = Date.now();
  const request = st.request = { task: null };
  const current = () => usage[id] === st && st.request === request && usageAgents[id];
  st.busy = true; st.started = now; st.last = now;
  const finish = (fields, wait) => {
    if (!current()) return; // Usage went off or agent was disabled meanwhile
    st.request = null;
    Object.assign(st, fields, { busy: false, checked: Date.now() });
    st.next = Date.now() + wait * 1000;
    writeUsage();
  };
  p.creds(guarded(`usage ${id} login`, c => {
    if (!current()) return;
    // A login may set its own pace (passive tap: 15s); the UI reads it to judge staleness.
    const every = c.every ?? USAGE_EVERY[id];
    st.every = every;
    if (!c.token) {
      st.halted = false; st.haltedToken = null;
      return finish({ note: c.note, error: false, passive: !!c.passive, windows: [], at: null, plan: null }, every);
    }
    if (!c.passive && st.halted && c.token === st.haltedToken && !manualRefresh) {
      return finish({ busy: false }, 60);
    }
    if (c.expires && c.expires < Date.now() + 30000) {
      return finish({ passive: false, note: `Login expired. Open ${CLI[id]} to renew it.`, error: true }, every);
    }
    p.fetch(c, guarded(`usage ${id}`, r => {
      if (!current()) return;
      if (r.passive) {
        st.halted = false; st.haltedToken = null; st.backoff = 0;
        return finish({
          passive: true,
          windows: r.windows ?? st.windows ?? [],
          plan: r.plan ?? st.plan ?? null,
          at: r.at !== undefined ? r.at : st.at ?? null,
          note: r.note ?? null,
          error: Boolean(r.error),
        }, every);
      }
      if (r.status === 200 && r.windows) {
        st.backoff = 0; st.halted = false; st.haltedToken = null;
        return finish({ passive: false, windows: r.windows, plan: r.plan ?? st.plan ?? null, at: Date.now(), note: r.note ?? null, error: false }, every);
      }
      log(`usage ${id}: ${r.status}`);
      if (r.status === 401 || r.status === 403) {
        st.halted = true; st.haltedToken = c.token; st.backoff = 0;
        return finish({ passive: false, note: r.note ?? failure(id, r.status, r.detail), error: true }, 60);
      }
      st.halted = false; st.haltedToken = null;
      if (r.note) return finish({ passive: false, note: r.note, error: true }, every);
      // A 429 waits longer each time (5, 10, 20, 30 minutes); other failures retry at the usual pace.
      if (r.status === 429) st.backoff = Math.min(Math.max((st.backoff || 150) * 2, 300), 1800);
      finish({ passive: false, note: failure(id, r.status, r.detail), error: true }, r.status === 429 ? Math.max(st.backoff, every) : every);
    }));
  }));
}

function writeUsage() {
  const providers = {};
  for (const [id, st] of Object.entries(usage)) {
    providers[id] = { found: !!st.found, plan: st.plan ?? null, windows: st.windows ?? [], at: st.at ?? null,
      checked: st.checked ?? null, note: st.note ?? null, error: !!st.error, passive: !!st.passive, every: st.every ?? USAGE_EVERY[id] };
  }
  const text = JSON.stringify({ providers });
  if (text === lastUsage) return;
  lastUsage = text;
  writeText(`${dataDir}/usage.json`, JSON.stringify({ updated: Date.now(), providers }));
}

// Once a second while Usage is on: starts each agent's fetch when it is due.
function usageTick() {
  const now = Date.now();
  reapCaptures();
  const asked = exists(`${dataDir}/usage-refresh`);
  if (asked) remove(`${dataDir}/usage-refresh`);
  let changed = false;
  for (const [id, p] of Object.entries(PROVIDERS)) {
    if (!usageAgents[id]) continue;
    const st = usage[id] ?? (usage[id] = { next: 0 });
    const found = p.found ? p.found() : p.dirs.some(d => exists(`${HOME}/${d}`));
    if (found !== !!st.found) { st.found = found; changed = true; }
    if (!found) continue;
    if (st.busy && now - st.started > 120000) cancelUsage(id); // an answer that never came
    if (asked && (!st.backoff || st.halted)) {
      const gap = id === 'claude' && localTapSelected() ? 0 : USAGE_GAP[id] * 1000;
      st.next = Math.min(st.next, (st.last ?? 0) + gap);
    }
    if (!st.busy && now >= st.next) fetchUsage(id, asked);
  }
  if (changed || lastUsage === null) writeUsage();
}

// MARK: life

function run(argv) {
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dir') dataDir = argv[++i] ?? '';
    else if (argv[i] === '--template') templatePath = argv[++i] ?? '';
    else if (argv[i] === '--herdr-pid') herdrPid = Number(argv[++i]) || 0;
  }
  if (!dataDir || !templatePath) {
    $.NSFileHandle.fileHandleWithStandardError.writeData($('usage: osascript -l JavaScript helper.js --dir <data dir> --template <card.html>\n').dataUsingEncoding($.NSUTF8StringEncoding));
    $.exit(2);
  }
  logPath = `${dataDir}/helper.log`;
  fm.createDirectoryAtPathWithIntermediateDirectoriesAttributesError($(`${dataDir}/inbox`), true, $(), null);

  // One helper per data folder: a second start exits at once, so the mod may start it whenever it likes.
  const lock = `${dataDir}/helper.lock`;
  if (!fm.fileExistsAtPath($(lock))) fm.createFileAtPathContentsAttributes($(lock), $(), $());
  const fd = $.open(lock, 2 /* O_RDWR */);
  if (fd < 0 || $.flock(fd, 2 | 4 /* LOCK_EX | LOCK_NB */) !== 0) $.exit(0);

  const app = $.NSApplication.sharedApplication;
  app.setActivationPolicy($.NSApplicationActivationPolicyAccessory);

  // Clicks: an app-level monitor (no view subclass gets them), swallowed so a card never takes focus.
  // The right CLOSE_ZONE px close the card; anywhere else also runs its action.
  $.NSEvent.addLocalMonitorForEventsMatchingMaskHandler((1 << 1) | (1 << 2), guarded('click', ev => {
    const card = cardAt(ev);
    if (!card) return ev;
    if (Number(ev.type) === 2) { // bridged enum values arrive as strings
      const t0 = Date.now();
      const close = ev.locationInWindow.x > card.size.w - CLOSE_ZONE;
      dismiss(card);
      if (!close) goToHerdr(card.action, t0, 'card');
    }
    return $();
  }));
  // A shortcut arrives as a system-defined event, subtype 6 (kEventHotKeyPressedSubtype), with its
  // EventHotKeyRef in data1.
  $.NSEvent.addLocalMonitorForEventsMatchingMaskHandler(1 << 14, guarded('shortcut', ev => {
    if (Number(ev.subtype) !== 6) return ev;
    const addr = Number(ev.data1); // a bridged NSInteger, not a JS number
    const name = Object.keys(hotkeys).find(n => hotkeys[n].addr === addr);
    if (name) {
      const received = Date.now();
      const stamp = Number(ev.timestamp);
      const age = Math.round((Number($.NSProcessInfo.processInfo.systemUptime) - stamp) * 1000);
      goToHerdr(ACTIONS[name], received, `shortcut ${name}`);
      if (stamp > 0 && age >= 0) log(`shortcut ${name} queue estimate=${age}ms`);
    }
    else log(`shortcut: unknown hot key ${addr}`);
    return ev;
  }));
  $.NSWorkspace.sharedWorkspace.notificationCenter.addObserverForNameObjectQueueUsingBlock(
    $.NSWorkspaceDidTerminateApplicationNotification, $(), $.NSOperationQueue.mainQueue, guarded('quit', n => {
      const a = n.userInfo.objectForKey($.NSWorkspaceApplicationKey);
      if (a.isNil() || ObjC.unwrap(a.bundleIdentifier) !== HERDR_BUNDLE) return;
      // Another Herdr (a second copy of the app) quitting leaves ours running.
      if (herdrPid && Number(a.processIdentifier) !== herdrPid) return;
      quit('Herdr quit, helper exits');
    }));

  log(`started ${VERSION}`);
  loadConfig();
  drainInbox();
  let tick = 0;
  $.NSTimer.scheduledTimerWithTimeIntervalRepeatsBlock(0.1, true, guarded('tick', () => {
    tick += 1;
    if (shown.length) hoverTick();
    if (running.length) reapTasks();
    if (tick % 5 === 0) loadConfig();
    if (tick % 2 === 0 && (cardsOn || tick % 20 === 0)) drainInbox();
    if (tick % 10 === 0 && usageOn) usageTick();
  }));
  app.run;
}
