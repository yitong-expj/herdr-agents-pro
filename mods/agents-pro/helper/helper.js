// agents-pro/helper/helper.js: the macOS side of Agents Pro's notifications and global shortcuts.
// Runs under macOS's own JavaScript for Automation: /usr/bin/osascript -l JavaScript helper.js --dir <data dir> --template <card.html> [--herdr-pid <pid>]
// Draws a card over every app when the mod drops one in <dir>/inbox, and listens for the system-wide
// shortcut that brings Herdr forward on the top agent. Started only when the person turns on
// notifications or that shortcut. Nothing to build or install. No network; it only reads and writes <dir> and runs Herdr's own CLI.
// Updated: 2026-12-12 23:14
// Version: 2.7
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
// config.json: { "cards": true, "hotkeys": { "top": "ctrl-alt-o" } | null }
//              (polled twice a second; a missing or empty one is off)
// inbox/*.json: { "state": "wait"|"done", "project", "meta", "summary", "icon": "/abs/file.svg"|null,
//                 "action": { "name": "agent.focus", "args": { "terminal": ... } } | null }
// status.json (written here): { pid, version, herdrPid, cards, hotkeys: { top: { keys, state: "ok"|"taken"|"unsupported" } } }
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

ObjC.import('Cocoa');
ObjC.import('WebKit');
ObjC.import('Carbon');
ObjC.import('stdlib');
ObjC.bindFunction('open', ['int', ['char *', 'int']]);
ObjC.bindFunction('flock', ['int', ['int', 'int']]);
ObjC.bindFunction('getpid', ['int', []]);

const VERSION = "2.7";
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
  remove(`${dataDir}/status.json`);
  $.exit(0);
}

// MARK: config and status

let cardsOn = false, lastConfig;

function writeStatus() {
  const keys = {};
  for (const [name, h] of Object.entries(hotkeys)) keys[name] = { keys: h.spec, state: h.state };
  writeText(`${dataDir}/status.json`, JSON.stringify({ pid: $.getpid(), version: VERSION, herdrPid, cards: cardsOn, hotkeys: keys }));
}

function loadConfig() {
  const text = readText(`${dataDir}/config.json`);
  if (text === lastConfig) return;
  lastConfig = text;
  let c = {};
  try { c = JSON.parse(text ?? '{}') ?? {}; } catch (e) { log('config.json: bad JSON'); }
  const cards = c.cards === true;
  const wanted = {};
  if (c.hotkeys && typeof c.hotkeys === 'object') {
    for (const name of Object.keys(ACTIONS)) if (typeof c.hotkeys[name] === 'string' && c.hotkeys[name]) wanted[name] = c.hotkeys[name];
  }
  if (!cards && !Object.keys(wanted).length) quit('both features off, helper exits');
  if (cards !== cardsOn) log(`cards ${cards ? 'on' : 'off'}`);
  cardsOn = cards;
  setHotkeys(wanted);
  writeStatus();
}

// MARK: Herdr

// goToHerdr brings Herdr to the front (synchronously, so no completion block is needed), then runs
// `Herdr do <command> <json>` (the app binary is its CLI).
const running = [];
function spawn(path, args, label, t0, why) {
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
  if (app) app.activateWithOptions($.NSApplicationActivateAllWindows);
  else spawn('/usr/bin/open', ['-b', HERDR_BUNDLE], 'open', t0, why);
  if (command) spawn($.NSBundle.bundleWithURL(url).executablePath.js, ['do', ...command], command[0], t0, why);
}
// NSTask's terminationHandler runs off the main thread, so finished tasks are collected here.
function reapTasks() {
  for (let i = running.length - 1; i >= 0; i--) {
    const r = running[i];
    if (r.task.running) continue;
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
  t = t.replace(/\{\{(\w+)\}\}/g, (all, k) => (k in fields ? fields[k] : all));
  return { html: t, size };
}

ObjC.registerSubclass({
  name: 'AgentsProMessages', superclass: 'NSObject',
  methods: {
    'userContentController:didReceiveScriptMessage:': { types: ['void', ['id', 'id']], implementation: guarded('message', (c, m) => {
      if (ObjC.unwrap(m.body) !== 'expire') return;
      const card = shown.find(x => x.web.isEqual(m.webView));
      if (card) dismiss(card);
    }) },
  },
});
const messages = $.AgentsProMessages.alloc.init;

const shown = []; // newest first
let screen = null; // visibleFrame of the screen the newest card picked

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
// Moves a card to x,y over dur seconds (easeOutCubic), then calls done.
function animate(c, to, dur, done) {
  if (c.anim) { c.anim.invalidate; c.anim = null; }
  const f = c.panel.frame, from = { x: f.origin.x, y: f.origin.y }, start = Date.now();
  c.anim = $.NSTimer.scheduledTimerWithTimeIntervalRepeatsBlock(1 / 60, true, guarded('animate', () => {
    const p = Math.min(1, (Date.now() - start) / 1000 / dur), e = ease(p);
    c.panel.setFrameOrigin($.NSMakePoint(from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e));
    if (p < 1) return;
    c.anim.invalidate; c.anim = null;
    if (done) done();
  }));
}
function relayout(skip) { shown.forEach((c, i) => { if (c !== skip) animate(c, slot(i), SHIFT); }); }

function show(d) {
  const { html, size } = render(d);
  const terminal = d.action?.args?.terminal ?? null;
  // One card per agent: a newer change replaces the older card.
  if (terminal) for (const c of shown.filter(c => c.terminal === terminal)) dismiss(c);
  while (shown.length >= MAX_CARDS) dismiss(shown[shown.length - 1]);

  const panel = $.NSPanel.alloc.initWithContentRectStyleMaskBackingDefer($.NSMakeRect(0, 0, size.w, size.h),
    $.NSWindowStyleMaskBorderless | $.NSWindowStyleMaskNonactivatingPanel, $.NSBackingStoreBuffered, false);
  panel.level = $.NSStatusWindowLevel;
  panel.opaque = false;
  panel.backgroundColor = $.NSColor.clearColor;
  panel.hasShadow = true;
  panel.hidesOnDeactivate = false;
  panel.collectionBehavior = $.NSWindowCollectionBehaviorCanJoinAllSpaces | $.NSWindowCollectionBehaviorFullScreenAuxiliary
    | $.NSWindowCollectionBehaviorStationary | $.NSWindowCollectionBehaviorIgnoresCycle;
  const cfg = $.WKWebViewConfiguration.alloc.init;
  cfg.userContentController.addScriptMessageHandlerName(messages, 'pm');
  const web = $.WKWebView.alloc.initWithFrameConfiguration($.NSMakeRect(0, 0, size.w, size.h), cfg);
  web.setValueForKey(false, 'drawsBackground');
  web.loadHTMLStringBaseURL($(html), $());
  panel.contentView = web;

  const action = d.action && typeof d.action.name === 'string' ? [d.action.name, JSON.stringify(d.action.args ?? {})] : null;
  const card = { panel, web, size, action, terminal, hovering: false, anim: null };
  shown.unshift(card);
  screen = pointerScreen();
  const to = slot(0);
  panel.setFrameOrigin($.NSMakePoint(screen.origin.x + screen.size.width + 4, to.y));
  panel.orderFrontRegardless;
  animate(card, to, SLIDE_IN);
  relayout(card);
}

function dismiss(card) {
  const i = shown.indexOf(card);
  if (i < 0) return;
  shown.splice(i, 1);
  const f = card.panel.frame;
  animate(card, { x: screen.origin.x + screen.size.width + 4, y: f.origin.y }, SLIDE_OUT, () => {
    card.panel.orderOut($());
    card.web.configuration.userContentController.removeScriptMessageHandlerForName('pm');
  });
  relayout();
}

// Matched by window number: isEqual between the event's window and the panel never holds in JXA.
const cardAt = ev => {
  if (ev.window.isNil()) return null;
  const n = Number(ev.window.windowNumber);
  return shown.find(c => Number(c.panel.windowNumber) === n) ?? null;
};

// Hover: the cards' windows never become key, so WebKit gets no mouse moves; poll the pointer instead.
function hoverTick() {
  const p = $.NSEvent.mouseLocation;
  for (const c of shown) {
    const f = c.panel.frame;
    const inside = p.x >= f.origin.x && p.x <= f.origin.x + f.size.width && p.y >= f.origin.y && p.y <= f.origin.y + f.size.height;
    if (inside === c.hovering) continue;
    c.hovering = inside;
    // WebKit calls this completion on the main thread; it must be a real function (null and $() crash).
    c.web.evaluateJavaScriptCompletionHandler($(`window.__hover && window.__hover(${inside})`), (r, e) => {});
  }
}

// MARK: folders

function drainInbox() {
  const inbox = `${dataDir}/inbox`;
  const names = listDir(inbox).filter(n => n.endsWith('.json') && !n.startsWith('.')).sort();
  for (const n of names) {
    const path = `${inbox}/${n}`;
    const text = readText(path);
    let d = null;
    if (text !== null) try { d = JSON.parse(text); } catch (e) {}
    // The mod writes cards in place, so one may be caught half written: give it a moment.
    if (text !== null && d === null && ageOf(path) < 2) continue;
    remove(path);
    if (!cardsOn || text === null) continue;
    if (d === null) { log(`bad card: ${n}`); continue; }
    log(`card ${d.state ?? '?'}: ${d.project ?? ''}`);
    show(d);
  }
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
    if (name) goToHerdr(ACTIONS[name], Date.now(), `shortcut ${name}`);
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
    if (tick % 2 === 0) drainInbox();
    if (tick % 5 === 0) loadConfig();
  }));
  app.run;
}
