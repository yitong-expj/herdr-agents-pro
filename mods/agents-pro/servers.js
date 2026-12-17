// agents-pro/servers.js: which agents have started a server (a preview or a check page), for the badge on
// their row. Every 10 s, on each machine that has agents (this one, and others through Herdr), it runs ps and
// lsof once and finds the TCP ports that programs running under the agent's terminal listen on.
// Always on; there is no switch for it.
// Updated: 2026-12-17 18:14
// Version: 1.3
// 1.3: no Settings switch: it always scans (still only while the window is on screen).
// 1.2: each server also carries the command that runs it (ps args of the listening processes only), for the
//      badge's tooltip.
// 1.1: first version.

import { agents, checking, exec, hc, window } from "herdr";

const EVERY = 10000;
// One run per machine: the process table, a marker, every listening TCP socket with its pid, a marker, then
// the command lines of only those listening processes.
const SCRIPT = "PATH=\"$PATH:/usr/sbin:/sbin\"; ps -axo pid=,ppid=,comm= 2>/dev/null; echo @@agents-pro@@; "
  + "L=$(lsof -nP -iTCP -sTCP:LISTEN -Fpn 2>/dev/null); printf '%s\\n' \"$L\"; echo @@agents-pro@@; "
  + "P=$(printf '%s\\n' \"$L\" | sed -n 's/^p//p' | sort -u | paste -sd, -); "
  + "[ -n \"$P\" ] && ps -ww -o pid=,args= -p \"$P\" 2>/dev/null; true";
// Browsers a tool drives keep a debugging port open; that's not a page the agent serves.
const BROWSER = /chrom|firefox|msedge|safari|headless_shell|webkit/i;

const base = path => String(path ?? "").split("/").pop().replace(/^-/, "");
const machineOf = address => (address.includes("/") ? address.split("/")[0] : null);
// "127.0.0.1:5173", "*:8080", "[::1]:3000" -> { host, port }
function endpoint(name) {
  const i = name.lastIndexOf(":");
  const port = Number(name.slice(i + 1));
  return i > 0 && port ? { host: name.slice(0, i).replace(/^\[|\]$/g, ""), port } : null;
}

export class ServerWatch {
  constructor(cx) {
    this.found = new Map(); // address -> [{ port, hosts, name }]
    this.shown = "";
    this.procs = new Map(); // address -> { pid, fg } from hc get (the terminal's process and its foreground one)
    this.busy = false;
    this.last = 0;
    if (checking()) return;
    this.poll(cx);
    // Looked at every 2 s, scanned at most every 10 s, and only while the window is on screen: a window
    // that comes back into view is up to date within 2 s.
    cx.timer.every(2000, cx => { if (Date.now() - this.last >= EVERY) this.poll(cx); });
  }

  // The ports of these terminals (an agent and its helpers), fewest first by port number.
  ports(addresses) {
    const all = new Map();
    for (const address of addresses) {
      for (const s of this.found.get(address) ?? []) if (!all.has(s.port)) all.set(s.port, s);
    }
    return [...all.values()].sort((a, b) => a.port - b.port);
  }

  poll(cx) {
    if (this.busy || window()?.visible === false) return;
    this.busy = true;
    this.last = Date.now();
    cx.spawn(async cx => {
      try {
        const found = await this.scan();
        const shown = JSON.stringify([...found]);
        if (shown === this.shown) return;
        this.shown = shown;
        this.found = found;
        cx.notify();
      } catch {} finally { this.busy = false; }
    });
  }

  async scan() {
    const list = agents().map(a => a.address);
    for (const address of this.procs.keys()) if (!list.includes(address)) this.procs.delete(address);
    // A terminal's processes, asked once and again when they're gone (the agent restarted).
    await Promise.all(list.filter(a => !this.procs.has(a)).map(async address => {
      try {
        const r = await hc(["get", address, "--json"]);
        const j = JSON.parse(r.stdout);
        if (Number(j.pid) > 0) this.procs.set(address, { pid: Number(j.pid), fg: Number(j.foreground?.pid) || Number(j.pid) });
      } catch {}
    }));
    const machines = [...new Set(list.map(machineOf))];
    const found = new Map();
    await Promise.all(machines.map(async machine => {
      let out = "";
      try { out = (await exec("/bin/sh", ["-c", SCRIPT], { on: machine, timeout: 15000 })).stdout ?? ""; } catch { return; }
      const [psText, lsofText = "", argsText = ""] = out.split("@@agents-pro@@");
      // pid -> its command line, the program without its folder, cut at 90 characters
      const args = new Map();
      for (const line of argsText.split("\n")) {
        const m = line.trim().match(/^(\d+)\s+(\S+)(.*)$/);
        if (m) { const c = `${base(m[2])}${m[3]}`.trim(); args.set(Number(m[1]), c.length > 90 ? `${c.slice(0, 89)}…` : c); }
      }
      const parent = new Map(), name = new Map();
      for (const line of psText.split("\n")) {
        const m = line.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/);
        if (m) { parent.set(Number(m[1]), Number(m[2])); name.set(Number(m[1]), base(m[3])); }
      }
      const listen = new Map();
      let pid = 0;
      for (const line of lsofText.split("\n")) {
        if (line.startsWith("p")) pid = Number(line.slice(1));
        else if (line.startsWith("n") && pid) {
          const e = endpoint(line.slice(1));
          if (e) (listen.get(pid) ?? listen.set(pid, []).get(pid)).push(e);
        }
      }
      for (const address of list.filter(a => machineOf(a) === machine)) {
        const p = this.procs.get(address);
        if (!p) continue;
        if (!name.has(p.pid) || !name.has(p.fg)) { this.procs.delete(address); continue; }
        const servers = new Map();
        for (const [lpid, ends] of listen) {
          if (!this.serves(lpid, p, parent, name)) continue;
          for (const e of ends) {
            const s = servers.get(e.port) ?? servers.set(e.port, { port: e.port, hosts: [], name: name.get(lpid), command: args.get(lpid) ?? name.get(lpid) }).get(e.port);
            if (!s.hosts.includes(e.host)) s.hosts.push(e.host);
          }
        }
        if (servers.size) found.set(address, [...servers.values()]);
      }
    }));
    return found;
  }

  // A listening process counts when it runs under this terminal and isn't the agent itself (or a copy of
  // it, like agy's own port) or a browser a tool drives. No shell is required on the way: `bash -c "cmd"`
  // runs a lone command in place of the shell, which is how Codex starts one.
  serves(lpid, { pid, fg }, parent, name) {
    const own = name.get(fg);
    if (lpid === fg || name.get(lpid) === own || BROWSER.test(name.get(lpid) ?? "")) return false;
    for (let x = parent.get(lpid), hops = 0; x && hops < 64; x = parent.get(x), hops++) {
      if (x === pid) return true;
    }
    return false;
  }
}
