#!/usr/bin/env node
// agents-pro/helper/relay-tap.mjs: local passive reverse proxy for Claude Code relays.
// Listens only on 127.0.0.1, forwards Claude Code requests transparently to the configured relay,
// and records rate-limit headers (5h, Week, Opus, Fable) and error messages from real responses into
// relay-tap-state.json without ever issuing synthetic /v1/messages probes.
// Updated: 2026-12-18 17:14
// Version: 1.5
// 1.5: prefer specific message/detail fields over generic string error when decoding relay JSON errors.
// 1.4: clean up CONNECT tunnel tlsSocket/tunnelSocket after response completes and use agent: false on tunnelReq.
// 1.3: wait for async launchctl bootout teardown and retry bootstrap on macOS launchd race.
// 1.2: fix CLI keep-alive exit hang (agent: false + connection: close), harden stream error handling, and trigger usage-refresh on install/uninstall.
// 1.1: initial release: transparent HTTP/HTTPS/CONNECT proxy, passive header/error capture, LaunchAgent installer.

import http from "node:http";
import https from "node:https";
import tls from "node:tls";
import zlib from "node:zlib";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { PassThrough } from "node:stream";
import { execFileSync } from "node:child_process";

const VERSION = "1.5";
const DEFAULT_PORT = 47821;
const LAUNCHD_LABEL = "dev.herdr.agents-pro.relay-tap";
const DEFAULT_DATA_DIR = path.join(os.homedir(), ".config", "herdr-app", "data", "agents-pro");
const CLAUDE_SETTINGS_PATH = path.join(os.homedir(), ".claude", "settings.json");
const PLIST_PATH = path.join(os.homedir(), "Library", "LaunchAgents", `${LAUNCHD_LABEL}.plist`);
const HEALTH_PATH = "/__agents_pro_tap/health";
const MAX_ERROR_BYTES = 16384;

const num = v => (v === null || v === undefined || v === "" || isNaN(Number(v)) ? null : Number(v));

function toMs(v) {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "object") return toMs(v.seconds ?? null);
  if (typeof v === "number") return v > 1e12 ? v : v * 1000;
  if (/^\d+(\.\d+)?$/.test(String(v))) return toMs(Number(v));
  const t = Date.parse(String(v).replace(/(\.\d{3})\d+/, "$1"));
  return isNaN(t) ? null : t;
}

export function isLoopbackHost(hostname) {
  const h = String(hostname ?? "").trim().toLowerCase().replace(/^\[|\]$/g, "");
  return h === "localhost" || h === "::1" || /^127\./.test(h);
}

function readJsonSafe(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function writeJsonAtomic(filePath, obj, indent = 0) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}.tmp`;
  const text = indent ? `${JSON.stringify(obj, null, indent)}\n` : JSON.stringify(obj);
  fs.writeFileSync(tmp, text, "utf8");
  fs.renameSync(tmp, filePath);
}

function lowercaseHeaders(rawHeaders) {
  const out = {};
  for (const [k, v] of Object.entries(rawHeaders ?? {})) {
    out[k.toLowerCase()] = Array.isArray(v) ? v.join(", ") : String(v);
  }
  return out;
}

// Parse Anthropic rate-limit headers from a relay response.
export function unifiedWindows(h) {
  const names = { "5h": "5h", "7d": "Week", "7d_oi": "Opus" };
  const rank = { "5h": 0, "7d": 1, "7d_oi": 2 };
  const pre = "anthropic-ratelimit-unified-";
  const windows = Object.keys(h)
    .map(k => k.match(/^anthropic-ratelimit-unified-([^-]+)-utilization$/)?.[1])
    .filter(Boolean)
    .sort((a, b) => (rank[a] ?? 9) - (rank[b] ?? 9))
    .map(s => {
      const u = num(h[`${pre}${s}-utilization`]);
      if (u === null) return null;
      return { label: names[s] ?? s, used: u * 100, resetsAt: toMs(h[`${pre}${s}-reset`]) };
    })
    .filter(Boolean);
  let scopes = null;
  try {
    scopes = JSON.parse(h[`${pre}usage-scopes`] ?? "null");
  } catch {}
  const scoped = [];
  for (const group of Object.values(scopes ?? {})) {
    for (const x of Object.values(group ?? {})) {
      if (num(x?.utilization) !== null) {
        scoped.push({ label: "Model", used: num(x.utilization) * 100, resetsAt: toMs(x.resets_at) });
      }
    }
  }
  if (scoped.length === 1) scoped[0].label = "Fable";
  return windows.concat(scoped);
}

function ipv4ToInt(ip) {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return (((parts[0] << 24) >>> 0) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function matchCidr(host, cidr) {
  const [net, bitsStr] = cidr.split("/");
  const bits = Number(bitsStr);
  const ipInt = ipv4ToInt(host);
  const netInt = ipv4ToInt(net);
  if (ipInt === null || netInt === null || !Number.isInteger(bits) || bits < 0 || bits > 32) return false;
  const mask = bits === 0 ? 0 : ((0xffffffff << (32 - bits)) >>> 0);
  return (ipInt & mask) === (netInt & mask);
}

function matchBypassEntry(hostname, rawEntry) {
  const entry = String(rawEntry ?? "").trim().toLowerCase();
  if (!entry) return false;
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (entry === "*") return true;
  if (entry.includes("/")) return matchCidr(h, entry);
  const clean = entry.replace(/^\*\.?/, ".").replace(/:\d+$/, "");
  if (clean.startsWith(".")) return h === clean.slice(1) || h.endsWith(clean);
  return h === clean || h.endsWith(`.${clean}`);
}

let scutilCache = { at: 0, data: null };

function readMacProxy() {
  if (process.platform !== "darwin") return null;
  const now = Date.now();
  if (now - scutilCache.at < 5000) return scutilCache.data;
  try {
    const out = execFileSync("/usr/sbin/scutil", ["--proxy"], { encoding: "utf8", timeout: 2000 });
    const parsed = { exceptions: [] };
    let inExceptions = false;
    for (const line of out.split("\n")) {
      if (/^\s*ExceptionsList\s*:\s*<array>/.test(line)) { inExceptions = true; continue; }
      if (inExceptions) {
        if (/^\s*\}/.test(line)) { inExceptions = false; continue; }
        const m = line.match(/^\s*\d+\s*:\s*(.+?)\s*$/);
        if (m) parsed.exceptions.push(m[1]);
        continue;
      }
      const kv = line.match(/^\s*(\w+)\s*:\s*(.+?)\s*$/);
      if (kv) parsed[kv[1]] = kv[2];
    }
    scutilCache = { at: now, data: parsed };
    return parsed;
  } catch {
    scutilCache = { at: now, data: null };
    return null;
  }
}

function parseProxyUrl(raw) {
  if (!raw) return null;
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `http://${raw}`);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    const port = Number(u.port) || (u.protocol === "https:" ? 443 : 80);
    return {
      protocol: u.protocol,
      host: u.hostname,
      port,
      auth: u.username ? `${decodeURIComponent(u.username)}:${decodeURIComponent(u.password)}` : null,
    };
  } catch {
    return null;
  }
}

// Resolve HTTP(S) proxy from env vars or macOS scutil --proxy. Never silently falls back to direct if a proxy is set.
export function getProxyFor(targetUrl) {
  if (isLoopbackHost(targetUrl.hostname)) return null;
  const noProxy = process.env.NO_PROXY ?? process.env.no_proxy ?? "";
  if (noProxy) {
    for (const entry of noProxy.split(",")) {
      if (matchBypassEntry(targetUrl.hostname, entry)) return null;
    }
  }
  const envRaw = targetUrl.protocol === "https:"
    ? (process.env.HTTPS_PROXY ?? process.env.https_proxy ?? process.env.ALL_PROXY ?? process.env.all_proxy)
    : (process.env.HTTP_PROXY ?? process.env.http_proxy ?? process.env.ALL_PROXY ?? process.env.all_proxy);
  if (envRaw) {
    const parsed = parseProxyUrl(envRaw);
    if (parsed) return parsed;
  }
  const mac = readMacProxy();
  if (!mac) return null;
  for (const ex of mac.exceptions) {
    if (matchBypassEntry(targetUrl.hostname, ex)) return null;
  }
  if (targetUrl.protocol === "https:" && mac.HTTPSEnable === "1" && mac.HTTPSProxy && mac.HTTPSPort) {
    return { protocol: "http:", host: mac.HTTPSProxy, port: Number(mac.HTTPSPort), auth: null };
  }
  if (targetUrl.protocol === "http:" && mac.HTTPEnable === "1" && mac.HTTPProxy && mac.HTTPPort) {
    return { protocol: "http:", host: mac.HTTPProxy, port: Number(mac.HTTPPort), auth: null };
  }
  return null;
}

function openUpstreamRequest(targetUrl, method, headers, onResponse, onError, opts = {}) {
  const proxy = getProxyFor(targetUrl);
  const port = Number(targetUrl.port) || (targetUrl.protocol === "https:" ? 443 : 80);

  if (!proxy) {
    const mod = targetUrl.protocol === "https:" ? https : http;
    const req = mod.request({
      hostname: targetUrl.hostname,
      port,
      path: targetUrl.pathname + targetUrl.search,
      method,
      headers,
      timeout: 0,
      ...(opts.agent !== undefined ? { agent: opts.agent } : {}),
    }, onResponse);
    req.setTimeout(0);
    req.on("error", onError);
    return { stream: req, abort: () => req.destroy() };
  }

  if (targetUrl.protocol === "http:") {
    const proxyHeaders = { ...headers };
    if (proxy.auth) proxyHeaders["proxy-authorization"] = `Basic ${Buffer.from(proxy.auth).toString("base64")}`;
    const req = http.request({
      hostname: proxy.host,
      port: proxy.port,
      path: targetUrl.toString(),
      method,
      headers: proxyHeaders,
      timeout: 0,
      ...(opts.agent !== undefined ? { agent: opts.agent } : {}),
    }, onResponse);
    req.setTimeout(0);
    req.on("error", onError);
    return { stream: req, abort: () => req.destroy() };
  }

  // HTTPS through HTTP CONNECT tunnel: buffer request stream in PassThrough until CONNECT completes.
  const bodyStream = new PassThrough();
  const connectHeaders = { Host: `${targetUrl.hostname}:${port}` };
  if (proxy.auth) connectHeaders["Proxy-Authorization"] = `Basic ${Buffer.from(proxy.auth).toString("base64")}`;
  let innerReq = null;
  let tunnelSocket = null;
  let tlsSocket = null;
  let destroyed = false;

  const cleanupTunnel = () => {
    if (tlsSocket && !tlsSocket.destroyed) tlsSocket.destroy();
    if (tunnelSocket && !tunnelSocket.destroyed) tunnelSocket.destroy();
  };

  const fail = err => {
    if (destroyed) return;
    destroyed = true;
    bodyStream.destroy();
    cleanupTunnel();
    onError(err);
  };

  const tunnelReq = http.request({
    hostname: proxy.host,
    port: proxy.port,
    method: "CONNECT",
    path: `${targetUrl.hostname}:${port}`,
    headers: connectHeaders,
    agent: false,
  });

  tunnelReq.on("connect", (proxyRes, socket, head) => {
    if (destroyed) { socket.destroy(); return; }
    if (proxyRes.statusCode !== 200) {
      socket.destroy();
      fail(new Error(`Proxy CONNECT failed with status ${proxyRes.statusCode}`));
      return;
    }
    if (head && head.length) socket.unshift(head);
    tunnelSocket = socket;
    tlsSocket = tls.connect({ socket, servername: targetUrl.hostname });
    tlsSocket.on("error", fail);
    innerReq = https.request({
      hostname: targetUrl.hostname,
      port,
      path: targetUrl.pathname + targetUrl.search,
      method,
      headers,
      agent: false,
      createConnection: () => tlsSocket,
      timeout: 0,
    }, upRes => {
      upRes.once("end", () => setImmediate(cleanupTunnel));
      upRes.once("close", () => setImmediate(cleanupTunnel));
      onResponse(upRes);
    });
    innerReq.setTimeout(0);
    innerReq.on("error", fail);
    bodyStream.pipe(innerReq);
  });

  tunnelReq.on("error", fail);
  tunnelReq.end();

  return {
    stream: bodyStream,
    abort: () => {
      destroyed = true;
      bodyStream.destroy();
      tunnelReq.destroy();
      if (innerReq) innerReq.destroy();
      cleanupTunnel();
    },
  };
}

export function decodeErrorPayload(buf, contentEncoding) {
  let raw = buf;
  const enc = String(contentEncoding ?? "").toLowerCase();
  try {
    if (enc.includes("gzip")) raw = zlib.gunzipSync(buf);
    else if (enc.includes("deflate")) raw = zlib.inflateSync(buf);
    else if (enc.includes("br")) raw = zlib.brotliDecompressSync(buf);
  } catch {}
  const text = raw.toString("utf8").trim();
  if (!text) return "";
  try {
    const j = JSON.parse(text);
    const candidates = [j?.error?.message, j?.message, j?.detail, typeof j?.error === "string" ? j.error : null, j?.error?.type];
    const msg = candidates.find(v => typeof v === "string" && v.trim());
    if (msg) return msg.trim();
  } catch {}
  return text.replace(/\s+/g, " ");
}

export function classifyRelayError(status, message) {
  const shortMsg = String(message ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
  if (/organization has been disabled|account (has been |is )?disabled|oauth authentication is currently not allowed|account.*(suspended|restricted)/i.test(shortMsg)) {
    return `Account restricted (${status}): ${shortMsg}`;
  }
  if (/no available.*account/i.test(shortMsg)) {
    return `No available relay account (${status}): ${shortMsg}`;
  }
  if (/extra usage is required/i.test(shortMsg)) {
    return `Extra usage required (${status}): ${shortMsg}`;
  }
  if (status === 429) return `Rate limited (429)${shortMsg ? `: ${shortMsg}` : ""}`;
  if (status === 401 || status === 403) return `Relay auth error (${status})${shortMsg ? `: ${shortMsg}` : ""}`;
  return `Relay error ${status}${shortMsg ? `: ${shortMsg}` : ""}`;
}

function fetchJsonSimple(urlString, timeoutMs = 5000) {
  return new Promise(resolve => {
    let target;
    try {
      target = new URL(urlString);
    } catch {
      resolve({ status: 0, json: null });
      return;
    }
    let settled = false;
    const finish = val => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(val);
    };
    const timer = setTimeout(() => {
      up?.abort();
      finish({ status: 0, json: null });
    }, timeoutMs);
    const up = openUpstreamRequest(
      target,
      "GET",
      { host: target.host, accept: "application/json", connection: "close" },
      res => {
        const chunks = [];
        let bytes = 0;
        res.on("data", c => {
          if (bytes < 65536) {
            chunks.push(c);
            bytes += c.length;
          }
        });
        res.on("end", () => {
          let json = null;
          try {
            json = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          } catch {}
          finish({ status: res.statusCode ?? 0, json });
        });
        res.on("error", () => finish({ status: 0, json: null }));
      },
      () => finish({ status: 0, json: null }),
      { agent: false },
    );
    up.stream.end();
  });
}

// Identify relay software via read-only public health endpoints (no API key sent, no /v1/messages).
async function detectRelayKind(upstreamBase) {
  let origin;
  try {
    origin = new URL(upstreamBase).origin;
  } catch {
    return null;
  }
  const h = await fetchJsonSimple(`${origin}/health`, 5000);
  if (h.status === 200 && h.json?.service === "claude-relay-service") return "CRS";
  if (h.status === 200 && h.json?.status === "ok") {
    const s = await fetchJsonSimple(`${origin}/setup/status`, 5000);
    if (s.status === 200 && s.json?.data?.step) return "sub2api";
  }
  return null;
}

export function startTapServer({ dataDir, upstream, port, kind = null, allowTestLoopback = false }) {
  const upstreamUrl = new URL(upstream);
  if (isLoopbackHost(upstreamUrl.hostname) && !allowTestLoopback) {
    throw new Error(`Refusing loopback upstream: ${upstream}`);
  }
  if (isLoopbackHost(upstreamUrl.hostname) && Number(upstreamUrl.port) === Number(port)) {
    throw new Error(`Refusing self-referential upstream on port ${port}`);
  }

  const upstreamBasePath = upstreamUrl.pathname.replace(/\/+$/, "");
  const statePath = path.join(dataDir, "relay-tap-state.json");
  const configPath = path.join(dataDir, "relay-tap.json");
  let currentKind = kind;
  let state = readJsonSafe(statePath) ?? {
    kind: currentKind,
    windows: [],
    at: null,
    checked: null,
    error: false,
    errorStatus: null,
    note: null,
    seenLimits: false,
  };

  const persistState = patch => {
    state = { ...state, ...patch, kind: currentKind ?? state.kind ?? null };
    try {
      writeJsonAtomic(statePath, state);
    } catch (err) {
      console.error(`relay-tap: failed to write state: ${err.message}`);
    }
  };

  if (!currentKind && !allowTestLoopback) {
    detectRelayKind(upstream).then(detected => {
      if (!detected) return;
      currentKind = detected;
      const cfg = readJsonSafe(configPath);
      if (cfg && !cfg.kind) {
        try { writeJsonAtomic(configPath, { ...cfg, kind: detected }, 2); } catch {}
      }
      persistState({});
    }).catch(() => {});
  }

  const server = http.createServer((req, res) => {
    const reqPath = String(req.url ?? "/");
    const cleanPath = reqPath.split("?")[0];

    if (cleanPath === HEALTH_PATH && req.method === "GET") {
      const body = JSON.stringify({
        ok: true,
        version: VERSION,
        pid: process.pid,
        upstream,
        port: Number(server.address()?.port ?? port),
        kind: currentKind,
      });
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store", connection: "close" });
      res.end(body);
      return;
    }

    const targetUrl = new URL(`${upstreamUrl.origin}${upstreamBasePath}${reqPath.startsWith("/") ? reqPath : `/${reqPath}`}`);
    const outHeaders = { ...req.headers, host: upstreamUrl.host };
    delete outHeaders["proxy-connection"];
    delete outHeaders["connection"];
    delete outHeaders["keep-alive"];

    let aborted = false;
    let settled = false;
    const up = openUpstreamRequest(
      targetUrl,
      req.method,
      outHeaders,
      upRes => {
        if (aborted) { upRes.destroy(); return; }
        const status = upRes.statusCode ?? 502;
        const lower = lowercaseHeaders(upRes.headers);
        const windows = unifiedWindows(lower);
        const now = Date.now();

        res.writeHead(status, upRes.headers);
        if (typeof res.flushHeaders === "function") res.flushHeaders();
        upRes.on("end", () => { settled = true; });
        upRes.on("error", err => {
          if (aborted) return;
          const now = Date.now();
          persistState({ checked: now, error: true, errorStatus: 502, note: `Relay stream error: ${err.message}` });
          res.destroy();
        });
        upRes.pipe(res);

        if (status >= 200 && status < 300) {
          if (windows.length > 0) {
            persistState({ windows, at: now, checked: now, error: false, errorStatus: null, note: null, seenLimits: true });
          } else if (/\/messages$/i.test(cleanPath)) {
            persistState({
              checked: now,
              error: false,
              errorStatus: null,
              note: state.windows?.length ? null : "The relay passes on no plan limits",
            });
          }
          return;
        }

        if (status >= 400) {
          const chunks = [];
          let collected = 0;
          upRes.on("data", chunk => {
            if (collected >= MAX_ERROR_BYTES) return;
            const take = chunk.subarray(0, MAX_ERROR_BYTES - collected);
            chunks.push(take);
            collected += take.length;
          });
          upRes.on("end", () => {
            const msg = decodeErrorPayload(Buffer.concat(chunks), lower["content-encoding"]);
            const note = classifyRelayError(status, msg);
            const patch = { checked: now, error: true, errorStatus: status, note };
            if (windows.length > 0) {
              patch.windows = windows;
              patch.at = now;
              patch.seenLimits = true;
            }
            persistState(patch);
          });
        }
      },
      err => {
        if (aborted) return;
        const now = Date.now();
        persistState({ checked: now, error: true, errorStatus: 502, note: `Relay connection failed: ${err.message}` });
        if (!res.headersSent) {
          res.writeHead(502, { "content-type": "application/json" });
          res.end(JSON.stringify({ type: "error", error: { type: "relay_tap_error", message: err.message } }));
        } else {
          res.destroy();
        }
      },
    );

    res.on("close", () => {
      if (!settled && !res.writableEnded) {
        aborted = true;
        up.abort();
      }
    });

    req.on("error", () => { aborted = true; up.abort(); });
    up.stream.on("error", () => {});
    req.pipe(up.stream);
  });

  server.requestTimeout = 0;
  server.headersTimeout = 0;
  server.keepAliveTimeout = 65000;

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve(server);
    });
  });
}

function parseArgs(argv) {
  const cmd = argv[0] && !argv[0].startsWith("-") ? argv[0] : "status";
  const opts = { dataDir: DEFAULT_DATA_DIR, port: DEFAULT_PORT, upstream: null };
  for (let i = cmd === argv[0] ? 1 : 0; i < argv.length; i++) {
    if (argv[i] === "--dir") opts.dataDir = argv[++i] ?? opts.dataDir;
    else if (argv[i] === "--port") opts.port = Number(argv[++i]) || DEFAULT_PORT;
    else if (argv[i] === "--upstream") opts.upstream = argv[++i] ?? null;
  }
  return { cmd, opts };
}

function buildPlist(nodePath, scriptPath, dataDir, logPath) {
  const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${esc(LAUNCHD_LABEL)}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${esc(nodePath)}</string>
    <string>${esc(scriptPath)}</string>
    <string>serve</string>
    <string>--dir</string>
    <string>${esc(dataDir)}</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${esc(logPath)}</string>
  <key>StandardErrorPath</key>
  <string>${esc(logPath)}</string>
</dict>
</plist>
`;
}

async function launchctlBootout() {
  const uid = process.getuid();
  const target = `gui/${uid}/${LAUNCHD_LABEL}`;
  try { execFileSync("/bin/launchctl", ["bootout", target], { stdio: "ignore" }); } catch {}
  for (let i = 0; i < 20; i++) {
    try {
      execFileSync("/bin/launchctl", ["print", target], { stdio: "ignore" });
      await new Promise(r => setTimeout(r, 100));
    } catch {
      break;
    }
  }
}

async function launchctlBootstrap(plistPath) {
  const uid = process.getuid();
  let lastErr;
  for (let i = 0; i < 10; i++) {
    try {
      execFileSync("/bin/launchctl", ["bootstrap", `gui/${uid}`, plistPath], { stdio: "pipe" });
      return;
    } catch (err) {
      lastErr = err;
      await new Promise(r => setTimeout(r, 150));
    }
  }
  throw lastErr;
}

function appendNoProxyLoopback(val) {
  const list = String(val ?? "").split(",").map(s => s.trim()).filter(Boolean);
  if (!list.includes("127.0.0.1")) list.push("127.0.0.1");
  if (!list.includes("localhost")) list.push("localhost");
  return list.join(",");
}

async function cmdInstall(opts) {
  const settings = readJsonSafe(CLAUDE_SETTINGS_PATH);
  if (!settings || typeof settings !== "object") {
    throw new Error(`Cannot read ${CLAUDE_SETTINGS_PATH}`);
  }
  const env = settings.env && typeof settings.env === "object" ? settings.env : {};
  const currentBase = String(env.ANTHROPIC_BASE_URL ?? "").trim().replace(/\/+$/, "");
  const existingCfg = readJsonSafe(path.join(opts.dataDir, "relay-tap.json"));
  const port = opts.port || existingCfg?.port || DEFAULT_PORT;

  let upstream = opts.upstream ? String(opts.upstream).trim().replace(/\/+$/, "") : "";
  if (!upstream) {
    if (currentBase && !isLoopbackHost(new URL(currentBase).hostname)) upstream = currentBase;
    else if (existingCfg?.upstream) upstream = String(existingCfg.upstream).trim().replace(/\/+$/, "");
  }
  if (!upstream) {
    throw new Error("No relay ANTHROPIC_BASE_URL found in ~/.claude/settings.json; pass --upstream <url>");
  }

  let parsed;
  try {
    parsed = new URL(upstream);
  } catch {
    throw new Error(`Invalid upstream URL: ${upstream}`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Unsupported upstream protocol: ${parsed.protocol}`);
  }
  if (/^https:\/\/api\.anthropic\.com$/i.test(upstream)) {
    throw new Error("Refusing to proxy official https://api.anthropic.com");
  }
  if (isLoopbackHost(parsed.hostname)) {
    throw new Error(`Refusing loopback upstream: ${upstream}`);
  }

  fs.mkdirSync(opts.dataDir, { recursive: true });
  const backupPath = path.join(opts.dataDir, "claude-settings.json.bak");
  if (!fs.existsSync(backupPath) || (currentBase && !isLoopbackHost(new URL(currentBase).hostname))) {
    fs.writeFileSync(backupPath, fs.readFileSync(CLAUDE_SETTINGS_PATH, "utf8"), "utf8");
  }

  const kind = (await detectRelayKind(upstream)) ?? existingCfg?.kind ?? null;
  writeJsonAtomic(path.join(opts.dataDir, "relay-tap.json"), { upstream, port, kind }, 2);

  const scriptPath = fs.realpathSync(new URL(import.meta.url).pathname);
  const logPath = path.join(opts.dataDir, "relay-tap.log");
  fs.mkdirSync(path.dirname(PLIST_PATH), { recursive: true });
  fs.writeFileSync(PLIST_PATH, buildPlist(process.execPath, scriptPath, opts.dataDir, logPath), "utf8");

  await launchctlBootout();
  await launchctlBootstrap(PLIST_PATH);

  const healthUrl = `http://127.0.0.1:${port}${HEALTH_PATH}`;
  let health = null;
  for (let i = 0; i < 25; i++) {
    const r = await fetchJsonSimple(healthUrl, 500);
    if (r.status === 200 && r.json?.ok) { health = r.json; break; }
    await new Promise(r2 => setTimeout(r2, 200));
  }
  if (!health) {
    await launchctlBootout();
    try { fs.unlinkSync(PLIST_PATH); } catch {}
    throw new Error(`relay-tap failed health check at ${healthUrl}`);
  }

  const updatedSettings = structuredClone(settings);
  if (!updatedSettings.env || typeof updatedSettings.env !== "object") updatedSettings.env = {};
  updatedSettings.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${port}`;
  if ("NO_PROXY" in updatedSettings.env) updatedSettings.env.NO_PROXY = appendNoProxyLoopback(updatedSettings.env.NO_PROXY);
  if ("no_proxy" in updatedSettings.env) updatedSettings.env.no_proxy = appendNoProxyLoopback(updatedSettings.env.no_proxy);
  writeJsonAtomic(CLAUDE_SETTINGS_PATH, updatedSettings, 2);
  try { fs.writeFileSync(path.join(opts.dataDir, "usage-refresh"), String(Date.now()), "utf8"); } catch {}

  console.log(JSON.stringify({ installed: true, port, upstream, kind: health.kind ?? kind, pid: health.pid, plist: PLIST_PATH }, null, 2));
}

async function cmdUninstall(opts) {
  const cfgPath = path.join(opts.dataDir, "relay-tap.json");
  const statePath = path.join(opts.dataDir, "relay-tap-state.json");
  const cfg = readJsonSafe(cfgPath);
  const settings = readJsonSafe(CLAUDE_SETTINGS_PATH);
  let restored = false;
  if (settings?.env?.ANTHROPIC_BASE_URL && cfg?.upstream) {
    try {
      const cur = new URL(settings.env.ANTHROPIC_BASE_URL);
      if (isLoopbackHost(cur.hostname) && Number(cur.port || 80) === Number(cfg.port || DEFAULT_PORT)) {
        const updated = structuredClone(settings);
        updated.env.ANTHROPIC_BASE_URL = cfg.upstream;
        writeJsonAtomic(CLAUDE_SETTINGS_PATH, updated, 2);
        restored = true;
      }
    } catch {}
  }
  await launchctlBootout();
  try { fs.unlinkSync(PLIST_PATH); } catch {}
  try { fs.unlinkSync(cfgPath); } catch {}
  try { fs.unlinkSync(statePath); } catch {}
  try { fs.writeFileSync(path.join(opts.dataDir, "usage-refresh"), String(Date.now()), "utf8"); } catch {}
  console.log(JSON.stringify({ uninstalled: true, restoredSettings: restored, upstream: cfg?.upstream ?? null }, null, 2));
}

async function cmdStatus(opts) {
  const cfg = readJsonSafe(path.join(opts.dataDir, "relay-tap.json"));
  const state = readJsonSafe(path.join(opts.dataDir, "relay-tap-state.json"));
  const settings = readJsonSafe(CLAUDE_SETTINGS_PATH);
  const port = cfg?.port ?? opts.port ?? DEFAULT_PORT;
  const health = await fetchJsonSimple(`http://127.0.0.1:${port}${HEALTH_PATH}`, 1000);
  console.log(JSON.stringify({
    version: VERSION,
    dataDir: opts.dataDir,
    plistExists: fs.existsSync(PLIST_PATH),
    settingsBaseUrl: settings?.env?.ANTHROPIC_BASE_URL ?? null,
    config: cfg,
    health: health.status === 200 ? health.json : null,
    state,
  }, null, 2));
}

async function cmdServe(opts) {
  const cfg = readJsonSafe(path.join(opts.dataDir, "relay-tap.json"));
  const upstream = opts.upstream ?? cfg?.upstream;
  const port = opts.port || cfg?.port || DEFAULT_PORT;
  if (!upstream) throw new Error(`Missing upstream in ${path.join(opts.dataDir, "relay-tap.json")}`);
  const allowTestLoopback = process.env.AGENTS_PRO_TAP_TEST_LOOPBACK === "1";
  const server = await startTapServer({ dataDir: opts.dataDir, upstream, port, kind: cfg?.kind ?? null, allowTestLoopback });
  console.log(`relay-tap ${VERSION} listening on 127.0.0.1:${server.address().port} -> ${upstream}`);
  const shutdown = () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 1000).unref(); };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

const isMain = import.meta.url === `file://${process.argv[1]}` || (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(new URL(import.meta.url).pathname));
if (isMain) {
  const { cmd, opts } = parseArgs(process.argv.slice(2));
  const handlers = { serve: cmdServe, install: cmdInstall, uninstall: cmdUninstall, status: cmdStatus };
  const fn = handlers[cmd];
  if (!fn) {
    console.error("usage: relay-tap.mjs <serve|install|uninstall|status> [--dir <dataDir>] [--port <n>] [--upstream <url>]");
    process.exit(2);
  }
  fn(opts).catch(err => {
    console.error(`relay-tap ${cmd}: ${err.message}`);
    process.exit(1);
  });
}
