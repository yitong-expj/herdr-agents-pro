// agents-pro/alerts.js: notification cards over every app and a global shortcut, on macOS; and the two
// in-app shortcuts for moving through the list, which live in Herdr's keys.json.
// Both are off until the person turns them on in Settings; Usage is on until turned off. They need the helper,
// helper/helper.js, a script for macOS's own JavaScript for Automation: this module starts it with
// /usr/bin/osascript in the background and talks to it through files in data/agents-pro/.
// Nothing to build or install. The mod itself never goes online; the helper does only for Usage.
// Updated: 2026-12-26 13:28
// Version: 6.4
// 6.4: isolate hook folder lookups and retain active providers on first probe errors.
// 6.2: sample local launch paths and pass the latest probe state to Settings.
// 6.1: sync effective Usage settings and run one-shot local setup on inventory changes.
// 5.1: skip idle preference reads, identify reported transitions and check card responsiveness on demand.
// 4.1: share concurrent liveness checks and confirm startup after replacing an older helper.
// 3.6: use the same bounded Codex footer fallback in notification cards.
// 3.5: include the matching terminal's current status message in notification summaries.
// 3.4: use the same session title for cards and sidebar rows.
// 3.3: harden detectUsageAgents against host/fs errors with safe fallbacks.
// 3.2: detect which Usage agents exist on this Mac (detectUsageAgents) so Settings and Usage only surface
//      and count locally installed agents.
// 3.1: per-agent Usage switches (usageAgents) in settings.json and config.json; usageEnabled helper.
// 2.4: no servers setting: the web-server badge is always on (an old "servers" key in settings.json is dropped).
// 2.3: a fourth setting, servers (the badge for agents' web servers, servers.js; on by default, "servers": false
//      turns it off). It needs no helper; settings.json is saved on every platform, before the macOS check.
// 2.2: Usage is on by default: only an explicit "usage": false in settings.json turns it off, so on macOS
//      the list's first poll starts the helper for it.
// 2.1: a third switch, usage (off by default): config.json carries "usage": true, the helper starts for
//      it too, and stays running while any of the three is on. UsagePanel (usage.js) shows what it fetches.
// 1.10: passes this Herdr's pid to the helper (--herdr-pid "$PPID"), so it follows the right one when two are open.
// 1.9: setAppKey refuses a chord any keys.json line has, even one for the same command (it used to take
//      that line over, and a later Reset would have rewritten it); its own line is rewritten in place.
// 1.8: chords are compared in one spelling (canonKeys: ctrl-alt-shift-cmd order), so "cmd-alt-h" in keys.json
//      and a recorded "alt-cmd-h" are the same key; boundChords() lists every chord keys.json binds.
// 1.7: one global shortcut again (globalKey, ⌃⌥O); previous and next are in-app shortcuts: they are
//      Herdr's own keys.json bindings for agent.prev and agent.next, which this module reads and
//      rewrites (only those two lines; the old file is kept as data/agents-pro/keys.json.bak).
// 1.6: three shortcuts (keys.top, keys.prev, keys.next; ⌃⌥O, ⌃⌥↑, ⌃⌥↓ by default) instead of one
//      (hotkey, ⌃⌥J); a saved hotkey other than the old default becomes keys.top.
// 1.5: the helper is helper/helper.js run by osascript (was helper/main.swift built with swiftc, which
//      needed the Xcode Command Line Tools); a helper of another version, the old Swift one included,
//      is stopped and replaced, and the old build is deleted.
// 1.4: the Watcher starts the helper itself, on its first poll that knows the platform: at Herdr's
//      start the list's init runs before window() can tell, so starting it from init did nothing.
// 1.3: settings and the "seen" claims move from localStorage to files in data/agents-pro: Herdr gives
//      each instance (the list, every opening of the dialog) its own localStorage, so the dialog
//      always read "off" and the list never saw the cards setting.
// 1.2: also restarts a running helper whose version differs from helper/main.swift's VERSION (Herdr
//      doesn't re-run the list's init when the mod's files change, so an update could leave the old one).
// 1.1: first version: settings, helper build/start/stop, status, and a watcher that turns an agent's
//      change to "needs you" or "done" (unread) into a card.

import { exists, mkdir, readFile, unlink, writeFile } from "fs/promises";
import { agents, appHome, exec, home, knownAgents, machines, panes, spaces, terminals, terminalRows, window } from "herdr";
import { Inventory, runningClients, USAGE_AGENTS } from "./inventory.js";
import { readFooter } from "./codex-status.js";
import { titleResolver } from "./titles.js";

// The global shortcut: from any app, bring Herdr forward on the agent at the top of the list.
export const GLOBAL_DEFAULT = "ctrl-alt-o";
export { USAGE_AGENTS };
const OLD_DEFAULT_HOTKEY = "ctrl-alt-j";
// The in-app shortcuts, in the order Settings shows them, and the keys.json action each one binds.
export const APP_SHORTCUTS = ["prev", "next"];
export const APP_DEFAULTS = { prev: "ctrl-alt-up", next: "ctrl-alt-down" };
const APP_ACTIONS = { prev: "agent.prev", next: "agent.next" };

// One spelling per chord: modifiers in ctrl-alt-shift-cmd order, aliases folded ("cmd-alt-h" -> "alt-cmd-h").
const MOD_ORDER = ["ctrl", "alt", "shift", "cmd"];
const MOD_ALIAS = { control: "ctrl", option: "alt", super: "cmd", platform: "cmd", command: "cmd" };
export function canonKeys(s) {
  const parts = String(s).toLowerCase().split("-");
  let key = parts.pop();
  if (key === "" && parts.at(-1) === "") { parts.pop(); key = "-"; }
  const mods = new Set(parts.map(m => MOD_ALIAS[m] ?? m));
  return [...MOD_ORDER.filter(m => mods.has(m)), ...[...mods].filter(m => !MOD_ORDER.includes(m)), key].join("-");
}
const sameKeys = (a, b) => canonKeys(a) === canonKeys(b);
export const supported = () => window()?.platform === "macos";

export const DIR = () => `${appHome()}/data/agents-pro`;
const SRC = () => `${appHome()}/mods/agents-pro/helper`;
const HELPER = () => `${SRC()}/helper.js`;
const KEYS_FILE = () => `${appHome()}/keys.json`;
const q = s => `'${String(s).replace(/'/g, `'\\''`)}'`;
const run = (cmd, args, options) => exec(cmd, args, options).catch(e => ({ code: -1, stdout: "", stderr: String(e) }));

// Settings live in data/agents-pro/settings.json, not localStorage: Herdr gives each instance of
// this mod (the list, each opening of the dialog) a localStorage of its own.
const str = v => (typeof v === "string" && v ? v : null);
const legacy = v => (str(v) === OLD_DEFAULT_HOTKEY ? null : str(v));
// globalKey was keys.top in 1.6 and hotkey before that (where ⌃⌥J, the old default, means "default").
// appKeys are the keys.json bindings this mod made, so it knows which line to rewrite.
const tidy = v => ({
  cards: v?.cards === true,
  hotkeyOn: v?.hotkeyOn === true,
  usage: v?.usage !== false,
  usageAgents: Object.fromEntries(USAGE_AGENTS.map(id => [id, v?.usageAgents?.[id] !== false])),
  globalKey: str(v?.globalKey) ?? str(v?.keys?.top) ?? legacy(v?.hotkey) ?? GLOBAL_DEFAULT,
  appKeys: Object.fromEntries(APP_SHORTCUTS.map(n => [n, str(v?.appKeys?.[n]) ?? str(v?.keys?.[n]) ?? APP_DEFAULTS[n]])),
});
let current = tidy({});
export const prefs = () => current;
// Reads the saved settings into prefs(). Before settings.json existed, config.json held the same choices.
export async function loadPrefs() {
  try { current = tidy(JSON.parse(await readFile(`${DIR()}/settings.json`, "utf8"))); return current; } catch {}
  try {
    const c = JSON.parse(await readFile(`${DIR()}/config.json`, "utf8"));
    current = tidy({ cards: c.cards, hotkeyOn: typeof c.hotkey === "string" || !!c.hotkeys, hotkey: c.hotkey, keys: c.hotkeys });
  } catch { current = tidy({}); }
  return current;
}
// Changes prefs() now; ensure() saves it to settings.json.
export const setPref = (key, value) => { current = tidy({ ...current, [key]: value }); };
export const setUsageAgent = (id, value) => {
  current = tidy({ ...current, usageAgents: { ...current.usageAgents, [id]: value } });
};

export const inventory = new Inventory();
const probeClients = () => inventory.scan(() => knownAgents(), agents(), supported() ? home() : null, exists);
async function detectUsageAgents() {
  if (inventory.installed) return inventory.installed;
  try { return await probeClients(); } catch { return []; }
}

// Only clients missing at explicit default installation have a pending file.
// Never run the full installer, touch remote homes or retry a consumed request.
const folders = { claude: ".claude", codex: ".codex", antigravity: ".gemini/antigravity-cli" };
const launchSetup = 'for n in /opt/homebrew/bin/node /usr/local/bin/node /usr/bin/node; do '
  + '[ -x "$n" ] && exec "$n" "$@"; done; exit 1';
async function finishSetup(installed) {
  const h = home();
  if (!h || appHome() !== h + "/.config/herdr-app") return;
  const ready = [];
  for (const id of installed) {
    try {
      if (folders[id] && await exists(DIR() + "/pending-" + id) && await exists(h + "/" + folders[id])) ready.push(id);
    } catch { /* Inaccessible directories cannot authorize setup. */ }
  }
  if (ready.length) {
    const result = await run("/bin/sh", ["-c", launchSetup, "agents-pro", SRC() + "/first-run.mjs", ...ready], { timeout: 60000 });
    if (result.code !== 0) throw new Error("Deferred setup failed");
  }
}

// The list owns helper changes. An open Settings dialog only observes.
export function watchClients(cx, changed, manage = false) {
  let busy = false, lastKey, signal, next = 0, setupBusy = false, retry = 0;
  function poll(cx) {
    if (busy) return;
    const now = Date.now();
    const current = JSON.stringify([[...runningClients(agents())].sort(), machines().map(m => [m.name, m.layout]), supported()]);
    if (now < next && signal === current) return;
    signal = current;
    next = now + 5000;
    busy = true;
    cx.spawn(async cx => {
      try {
        const installed = await probeClients();
        const key = installed.join(",") + "/" + supported();
        if (key !== lastKey) {
          lastKey = key;
          changed(installed);
          cx.notify();
          if (manage && supported()) ensure(installed);
        }
        if (manage && supported() && !setupBusy && now >= retry) {
          setupBusy = true;
          finishSetup(installed).catch(() => { retry = Date.now() + 60000; }).finally(() => { setupBusy = false; });
        }
      } catch {
        // A shell failure is not an uninstall. Cards and shortcuts can start independently.
        if (manage && supported() && lastKey === undefined) {
          lastKey = "unknown";
          const live = [...runningClients(agents())];
          changed(live);
          cx.notify();
          ensure(live);
        }
      } finally { busy = false; }
    });
  }
  poll(cx);
  cx.timer.every(1000, poll);
}

export const usageEnabled = (p = current, installed = USAGE_AGENTS) => p.usage && installed.some(id => p.usageAgents[id]);
const savePrefs = async () => {
  await mkdir(DIR(), { recursive: true });
  await writeFile(`${DIR()}/settings.json`, JSON.stringify(current));
};

// keys.json, as text (to keep a copy) and parsed.
async function readKeys() {
  const text = await readFile(KEYS_FILE(), "utf8");
  return { text, json: JSON.parse(text) };
}

// What keys.json does with each in-app shortcut: { prev: { keys, bound }, next: ... }. bound is false
// when the line this mod wrote is gone or now runs something else.
export async function appKeyState() {
  let global = {};
  try { global = (await readKeys()).json.global ?? {}; } catch {}
  return Object.fromEntries(APP_SHORTCUTS.map(n => {
    const keys = current.appKeys[n];
    return [n, { keys, bound: Object.entries(global).some(([k, v]) => v === APP_ACTIONS[n] && sameKeys(k, keys)) }];
  }));
}

// Every single chord keys.json binds, in any section (sequences like "ctrl-k ctrl-s" left out).
export async function boundChords() {
  try {
    const { json } = await readKeys();
    const all = new Set();
    for (const map of Object.values(json)) for (const k of Object.keys(map ?? {})) if (!k.includes(" ")) all.add(k);
    return [...all];
  } catch { return []; }
}

// Binds an in-app shortcut in keys.json: the line this mod wrote before (if it still runs that action)
// becomes the new chord in the same place; every other line stays as it is. A chord Herdr already uses
// for something else is refused, not replaced. Resolves to { ok: true } or { ok: false, why }.
export async function setAppKey(name, keys) {
  const action = APP_ACTIONS[name];
  let text, json;
  try { ({ text, json } = await readKeys()); } catch (e) { return { ok: false, why: `couldn't read keys.json (${e})` }; }
  const old = current.appKeys[name];
  const own = (k, v) => sameKeys(k, old) && v === action; // this shortcut's own line in "global"
  // Any other line with this chord refuses it, even one that runs the same command: taking it over would
  // let a later change or Reset rewrite a binding the person made themselves.
  for (const [section, map] of Object.entries(json)) {
    for (const [k, used] of Object.entries(map ?? {})) {
      if (!sameKeys(k, keys) || (section === "global" && own(k, used))) continue;
      const what = typeof used === "string" ? used : used?.command ?? "something";
      return { ok: false, why: `Herdr already uses it for ${what}${section === "global" ? "" : ` (${section})`}` };
    }
  }
  const global = {};
  let placed = false;
  for (const [k, v] of Object.entries(json.global ?? {})) {
    if (own(k, v)) {
      if (!placed) global[keys] = action;
      placed = true;
      continue;
    }
    global[k] = v;
  }
  if (!placed) global[keys] = action;
  json.global = global;
  try {
    await mkdir(DIR(), { recursive: true });
    await writeFile(`${DIR()}/keys.json.bak`, text);
    await writeFile(KEYS_FILE(), JSON.stringify(json, null, 2) + (text.endsWith("\n") ? "\n" : ""));
  } catch (e) { return { ok: false, why: `couldn't write keys.json (${e})` }; }
  current = tidy({ ...current, appKeys: { ...current.appKeys, [name]: keys } });
  await savePrefs();
  return { ok: true };
}

// The helper's own report, or null when it isn't running.
let checking = null;
export function status() {
  if (!checking) checking = checkStatus().finally(() => { checking = null; });
  return checking;
}
async function checkStatus() {
  try {
    const s = JSON.parse(await readFile(`${DIR()}/status.json`, "utf8"));
    if (!Number.isSafeInteger(s?.pid) || s.pid <= 1) return null;
    return (await run("/bin/kill", ["-0", String(s.pid)])).code === 0 ? s : null;
  } catch { return null; }
}

async function sourceVersion() {
  try { return /const VERSION = "([^"]+)"/.exec(await readFile(HELPER(), "utf8"))?.[1] ?? null; } catch { return null; }
}

async function stop(pid) {
  if ((await checkStatus())?.pid !== pid) return;
  await run("/bin/kill", [String(pid)]);
  // The old helper can be blocked in WebKit. Do not lose the replacement to its file lock.
  const deadline = Date.now() + 20000;
  while ((await run("/bin/kill", ["-0", String(pid)])).code === 0) {
    if (Date.now() >= deadline) throw new Error("The previous helper is still shutting down.");
    await run("/bin/sleep", ["0.2"]);
  }
}

// Makes the helper match the settings: writes config.json (a running helper follows it, and exits
// when all three features are off), stops a helper of another version, and starts it.
// Resolves to { ok, state: "off" | "on" } or { ok: false, reason: "macos" | "error", detail }.
async function apply(snapshot) {
  // A background scan must never save an old copy of the user's switches.
  if (snapshot) await loadPrefs();
  else await savePrefs();
  if (!supported()) return { ok: false, reason: "macos" };
  const p = prefs();
  const installed = snapshot ?? await detectUsageAgents();
  const usageOn = usageEnabled(p, installed);
  const usageAgents = Object.fromEntries(Object.entries(p.usageAgents ?? {}).map(([id, on]) => [id, on && installed.includes(id)]));
  const config = JSON.stringify({ cards: p.cards, hotkeys: p.hotkeyOn ? { top: p.globalKey } : null, usage: usageOn, usageAgents });
  await mkdir(`${DIR()}/inbox`, { recursive: true });
  let old = null;
  try { old = await readFile(`${DIR()}/config.json`, "utf8"); } catch {}
  if (old !== config) await writeFile(`${DIR()}/config.json`, config);
  if (!p.cards && !p.hotkeyOn && !usageOn) return { ok: true, state: "off" };

  // The Swift helper of 1.4 and before left its build here; the script needs none.
  for (const old of ["agents-pro-helper", "agents-pro-helper.new"]) await unlink(`${DIR()}/${old}`).catch(() => {});
  // A helper of another version (an older script, or the Swift one) is stopped, so the start below runs this one.
  const version = await sourceVersion();
  if (!version) throw new Error("Cannot read the helper version.");
  const running = await checkStatus();
  if (running?.version === version) return { ok: true, state: "on" };
  if (running) await stop(running.pid);
  // A concurrent launch in another window is serialized by the helper's file lock.
  // $PPID is the process that ran /bin/sh: this Herdr. The helper follows that one when several are open.
  await run("/bin/sh", ["-c", `/usr/bin/osascript -l JavaScript ${q(HELPER())} --dir ${q(DIR())} --template ${q(`${SRC()}/card.html`)} --herdr-pid "$PPID" >/dev/null 2>&1 &`]);
  for (let i = 0; i < 25; i++) {
    await run("/bin/sleep", ["0.2"]);
    if ((await checkStatus())?.version === version) return { ok: true, state: "on" };
  }
  throw new Error("The helper did not report a successful start.");
}

let queue = Promise.resolve();
export function ensure(snapshot) {
  const next = queue.then(() => apply(snapshot)).catch(e => ({ ok: false, reason: "error", detail: String(e) }));
  queue = next;
  return next;
}

let starting = null;
export async function sendCard(card) {
  await mkdir(`${DIR()}/inbox`, { recursive: true });
  await writeFile(`${DIR()}/inbox/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`, JSON.stringify(card));
  if (!(await status())) {
    if (!starting) starting = ensure().finally(() => { starting = null; });
    await starting;
  }
}

export function cardFor(a) {
  const name = a.program?.name || a.app || "Agent";
  const machine = a.address.includes("/") ? a.address.split("/")[0] : null;
  const icon = a.program?.icon;
  return {
    state: a.status === "blocked" ? "wait" : "done",
    project: a.space_name || name,
    meta: machine ? `${name} · ${machine}` : name,
    summary: titleResolver(agents(), panes(), spaces(), terminals(), address => readFooter(terminalRows, address))(a),
    icon: icon ? (icon.startsWith("/") ? icon : `${appHome()}/${icon}`) : null,
    action: { name: "agent.focus", args: { terminal: a.address } },
  };
}

// A running PID doesn't mean the main loop can service cards. Use the existing inbox
// scan as an on-demand acknowledgement. Leave the native notice visible on failure.
export async function cardsResponding(cx) {
  const path = `${DIR()}/inbox/.probe-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  try {
    await writeFile(path, "");
    for (let i = 0; i < 3; i++) {
      await cx.sleep(200);
      if (!(await exists(path))) return true;
    }
  } catch {}
  await unlink(path).catch(() => {});
  return false;
}

// Address -> last transition. This avoids most duplicate submissions. Concurrent
// reads can still see the same previous state, so the helper checks the event too.
async function claimed() {
  try {
    const v = JSON.parse(await readFile(`${DIR()}/seen.json`, "utf8"));
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch { return {}; }
}

// Polled once a second by each shown Agents list. The first poll only learns the current states, so opening Herdr never replays old ones.
export class Watcher {
  constructor() { this.last = null; }

  async poll() {
    if (this.busy || !supported()) return;
    this.busy = true;
    try {
      await this.check();
    } finally { this.busy = false; }
  }

  async check() {
    const list = agents();
    const last = this.last;
    this.last = new Map(list.map(a => [a.address, a.status]));
    if (!last) return;
    const changed = list.filter(a => last.get(a.address) !== undefined && last.get(a.address) !== a.status);
    if (!changed.length || !(await loadPrefs()).cards) return;
    const seen = await claimed();
    const w = window();
    let dirty = false;
    for (const a of changed) {
      const since = Number.isSafeInteger(a.since) && a.since > 0 ? a.since : null;
      const transition = since ? a.status + "@" + since : a.status;
      if (seen[a.address] === transition) continue;
      seen[a.address] = transition;
      dirty = true;
      // "done" is Herdr's unread state: it already means "finished while you weren't looking".
      // "blocked" is skipped only when you are looking at that very agent.
      const looking = w?.active && w?.visible && a.focused;
      if (a.status === "done" || (a.status === "blocked" && !looking)) sendCard({ ...cardFor(a), since });
    }
    if (!dirty) return;
    for (const address of Object.keys(seen)) if (!this.last.has(address)) delete seen[address];
    await writeFile(`${DIR()}/seen.json`, JSON.stringify(seen));
  }
}
