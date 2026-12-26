// Updated: 2026-12-26 15:01
// Version: 1.7
// 1.7: default to automatic setup only when the desktop has no saved preference.
// 1.6: opt in to automatic enrollment and respect exclusions and replaced Cores.
// 1.5: name the hooks and keep the scope and actions visible without an expansion step.
// 1.4: check connected machines and surface actionable setup states in the list.
// 1.3: distinguish missing Node from a changed connection and label receipts clearly.
// 1.2: let a user refresh a managed machine and keep the selected Core explicit.
// 1.1: review, authorize and remove native tracking per connected Core.
import { div } from "gpui-kit";
import { h_flex as h, v_flex as v } from "gpui-base";
import { appHome, exec, hc, machines } from "herdr";
import { exists, mkdir, readFile, readdir, unlink, writeFile } from "fs/promises";

const dir = () => appHome() + "/data/agents-pro";
const prefix = "remote-pending-";
const launcher = 'for p in /opt/homebrew/bin/python3 /usr/local/bin/python3 /usr/bin/python3 "$HOME/.local/bin/python3" "$HOME"/.local/bin/python3.[1-9][0-9]; do '
  + '[ -x "$p" ] || continue; "$p" -ISB -c "import tomllib" 2>/dev/null && exec "$p" -ISB -c "$@"; done; exit 78';
const names = { codex: "Codex", "claude-code": "Claude Code", antigravity: "Antigravity" };
const format = clients => (clients ?? []).filter(id => Object.hasOwn(names, id)).map(id => names[id]).join(", ");
const targets = () => machines().filter(m => m.name);

async function cores() {
  const result = await hc(["machine", "ls", "--json"]);
  if (result.code !== 0) throw new Error("Machine list unavailable");
  return JSON.parse(result.stdout).machines.filter(m => m.state === "connected" && /^[0-9a-f]{32}$/.test(m.id));
}

// All three inputs come from this local installation. Nothing received from
// the target becomes a command or a filename. The target checks its own ID.
export async function deploy(name, action, expected, snapshot) {
  const core = (snapshot ?? await cores()).find(m => m.name === name);
  if (!core || (action !== "review" && core.id !== expected)) return { state: "identity" };
  const source = file => readFile(appHome() + "/mods/agents-pro/helper/" + file, "utf8");
  const program = await source("trust-codex.py") + "\n" + await source("remote.py");
  const handler = action === "install" ? await source("native-event.mjs") : "";
  const result = await exec("/bin/sh", ["-c", launcher, "agents-pro", program, "--remote", action, core.id, handler],
    { on: name, timeout: 25000 });
  if (result.code === 78) return { state: "python", id: core.id };
  if (result.code !== 0) throw new Error("Remote command failed");
  const report = JSON.parse(result.stdout);
  const path = dir() + "/" + prefix + core.id;
  if (report.state === "managed" && report.pending && action !== "review") {
    await mkdir(dir(), { recursive: true });
    if (!await exists(path)) await writeFile(path, "");
  } else if (report.state === "removed" || (action !== "review" && !report.pending && report.state === "managed")) {
    await unlink(path).catch(() => {});
  }
  return { ...report, id: core.id };
}

const muted = id => "remote-muted-" + id;
const signal = () => dir() + "/remote-change";
const policy = () => dir() + "/remote-auto";
const known = () => dir() + "/remote-cores.json";
const consent = "install-hooks-and-codex-trust-on-current-and-future-cores-v1";
async function allowed() {
  try {
    if (!await exists(policy())) return true;
    return await readFile(policy(), "utf8") === consent;
  } catch { return false; }
}

// Pin names across restarts. A new Core reusing a name always needs individual approval.
// Keep the switch separate so a background snapshot can never turn it on.
async function bindNames(snapshot) {
  const names = new Map(await exists(known()) ? JSON.parse(await readFile(known(), "utf8")) : []);
  const size = names.size;
  for (const { name, id } of snapshot) if (!names.has(name)) names.set(name, id);
  if (names.size !== size) {
    await mkdir(dir(), { recursive: true });
    await writeFile(known(), JSON.stringify([...names]));
  }
  return names;
}

const notices = {
  local: "Managed on this machine",
  identity: "Connection changed. Checking again automatically.",
  node: "Requires Node.js 22.12 or later",
  python: "Requires Python 3.11 or later",
  conflict: "Check the hook configuration on this machine",
  error: "Check failed. Retrying automatically.",
  removed: "Removed · Start new sessions to apply",
  offline: "Offline",
  checking: "Checking…",
};

// The count is per machine, never per client or per failed check.
export function describe(info) {
  const { state, clients = [], skipped = [], changed = [] } = info;
  const issues = [...skipped, ...changed];
  let text = notices[state], needs = ["node", "python", "conflict"].includes(state);
  if (state === "ready") {
    needs = clients.length > 0;
    text = needs ? "Subagent hooks missing" : "Waiting for a supported client";
  } else if (state === "managed") {
    needs = issues.length > 0;
    text = needs ? "Check " + format(issues) + " hooks" : clients.length ? "Hooks installed" : "Waiting for a supported client";
  }
  return { text: text || "Checking…", attention: needs && !info.muted,
    enabled: state === "managed" && !issues.length && clients.length > 0 };
}

export class RemoteHooks {
  constructor(cx, seed) {
    this.rows = new Map(seed ?? []);
    this.primary = !seed;
    this.due = 0;
    this.auto = null;
    this.poll(cx);
    cx.timer.every(3000, cx => this.poll(cx));
  }

  list() {
    return targets().map(({ name, layout }) => {
      const last = this.rows.get(name);
      const info = layout === "ready" && last ? last : {
        state: layout === "unavailable" ? "offline" : "checking",
        clients: layout === "unavailable" ? last?.clients : [],
      };
      return { name, ...info, ...describe(info) };
    });
  }

  poll(cx) {
    const live = targets();
    const online = live.filter(m => m.layout === "ready").map(m => m.name);
    const shape = JSON.stringify(live.map(m => [m.name, m.layout]));
    const changed = shape !== this.shape;
    if (changed) {
      this.shape = shape;
      this.due = 0;
      this.confirm = null;
      for (const name of this.rows.keys()) if (!live.some(m => m.name === name)) this.rows.delete(name);
      if (this.online) for (const name of online) if (!this.online.includes(name)) this.rows.delete(name);
      this.online = online;
      cx.notify();
    }
    if (!live.length || this.scanning) return;
    this.scanning = true;
    cx.spawn(async cx => {
      try {
        const stamp = await readFile(signal(), "utf8").catch(() => "");
        if (stamp === this.stamp && Date.now() < this.due) return;
        this.stamp = stamp;
        this.due = Date.now() + 60000;
        const auto = await allowed();
        if (!this.saving && this.auto !== auto) { this.auto = auto; cx.notify(); }
        if (!online.length) return;
        const flags = await readdir(dir()).catch(() => []);
        const snapshot = await cores();
        const bindings = auto && this.primary ? await bindNames(snapshot).catch(() => null) : null;
        // Keep independent machines responsive without an unbounded burst.
        const scan = async name => {
          const previous = this.rows.get(name);
          if (previous?.busy || this.shape !== shape) return;
          const id = snapshot.find(m => m.name === name)?.id;
          let report;
          try {
            const sync = this.primary && id && flags.includes(prefix + id);
            report = await deploy(name, sync ? "sync" : "review", id, snapshot);
            if (id && bindings?.get(name) === id && report.state === "ready" && report.clients?.length
                && this.shape === shape && !await exists(dir() + "/" + muted(id))
                && !await exists(dir() + "/remote-removed-" + id) && await allowed()) {
              report = await deploy(name, "install", id);
              if (report.state === "managed") {
                await writeFile(signal(), String(Date.now()));
                report = await deploy(name, "review", id);
              }
            }
          } catch { report = { state: "error", id }; }
          if (this.shape !== shape || this.rows.get(name) !== previous) return;
          const row = { ...report, muted: flags.includes(muted(id)) };
          if (JSON.stringify(row) === JSON.stringify(previous)) return;
          if (this.confirm?.name === name && this.confirm.id !== row.id) this.confirm = null;
          this.rows.set(name, row);
          cx.notify();
        };
        const queue = [...online];
        const worker = async () => { while (queue.length) await scan(queue.shift()); };
        await Promise.all(Array.from({ length: Math.min(3, online.length) }, worker));
      } catch {
        this.due = Date.now() + 10000;
      } finally { this.scanning = false; }
    });
  }

  async setAuto(value, cx) {
    if (this.saving || this.auto === null) return;
    this.saving = true;
    this.saveError = false;
    cx.notify();
    try {
      await mkdir(dir(), { recursive: true });
      if (value) await bindNames(await cores());
      await writeFile(policy(), value ? consent : "off");
      this.auto = value;
      await writeFile(signal(), String(Date.now()));
    } catch { this.saveError = true; }
    finally { this.saving = false; cx.notify(); }
  }

  async run(name, action, id, cx) {
    const old = this.rows.get(name);
    if (!id || old?.id !== id || old.busy) return;
    this.confirm = null;
    this.rows.set(name, { ...old, busy: true });
    cx.notify();
    try {
      await mkdir(dir(), { recursive: true });
      const preference = action === "mute" || action === "unmute";
      // Exclude a removed machine before contacting it, even if the dialog closes mid-request.
      if (action === "remove") await writeFile(dir() + "/remote-removed-" + id, "");
      let result = preference ? old : await deploy(name, action, id);
      const path = dir() + "/" + muted(id);
      const silent = action === "mute" || result.state === "removed";
      if (silent) await writeFile(path, "");
      else if (action === "unmute" || result.state === "managed") {
        if (await exists(path)) await unlink(path);
      }
      if (result.state === "removed") result = { ...result, state: "ready", clients: old.clients };
      if (result.state === "managed" && !preference) result = await deploy(name, "review", id);
      this.rows.set(name, { ...result, muted: silent });
      await writeFile(signal(), String(Date.now()));
    } catch { this.rows.set(name, { state: "error", id }); }
    cx.notify();
  }

  card(ui, t, row) {
    const { name, state, id, busy, attention, enabled } = row;
    const managed = state === "managed", ready = state === "ready";
    const operate = action => (_e, cx) => cx.spawn(cx => this.run(name, action, id, cx));
    const ask = (_e, cx) => { this.confirm = { name, id, state }; cx.notify(); };
    const confirming = managed && this.confirm?.name === name && this.confirm.id === id;
    const cancel = (_e, cx) => { this.confirm = null; cx.notify(); };
    const caption = format((row.clients ?? []).filter(app => !row.changed?.includes(app)));
    return v().flex_none().gap(7).p(12).rounded(10).bg(t.surface)
      .child(h().items_center().gap(8)
        .child(div().min_w(0).flex_1().truncate().font_medium().tooltip(name).child(name))
        .when(!busy && managed && !confirming, el => el.child(ui.link(t, "remove-" + name, "Remove hooks", ask)))
        .when(confirming, el => el.child(ui.link(t, "cancel-" + name, "Cancel", cancel))
          .child(ui.button(t, "confirm-" + name, "Confirm removal", operate("remove")))))
      .child(h().items_center().gap(8)
        .child(div().flex_1().min_w(0).text_size(12).line_height("17px")
          .text_color(attention ? t.foreground : enabled ? t.accent : t.dim)
          .child(busy ? "Updating…" : confirming ? "Remove hooks and matching Codex trust entries?" : row.text))
        .when(!busy && !confirming && (attention || row.muted) && !!id, el =>
          el.child(ui.link(t, "mute-" + name, row.muted ? "Restore" : "Dismiss", operate(row.muted ? "unmute" : "mute")))))
      .when(!!caption, el => el.child(div().text_size(12).line_height("17px").text_color(t.dim)
        .child((state === "offline" ? "Last seen · " : "") + caption)))
      .when(ready, el => el.child(div().text_size(12).line_height("17px").text_color(t.dim)
        .child("Install for current and future Codex, Claude Code and Antigravity clients. Includes two Codex trust entries. Start new sessions afterward."))
        .child(h().justify_end().child(ui.button(t, "install-" + name, "Install hooks", operate("install"), !busy))));
  }
}
