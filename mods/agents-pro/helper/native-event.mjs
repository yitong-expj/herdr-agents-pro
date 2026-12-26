// Updated: 2026-12-25 23:17
// Version: 2.1
// 2.1: publish immutable lifecycle labels through the owning Core, with a local file fallback.
// 1.3: normalize Antigravity child conversations without saving root IDs or prompts.
// 1.2: use immutable event filenames so cleanup cannot remove a newer turn.
// 1.1: forward local subagent lifecycle metadata without retaining hook payloads.
import { createHash, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, rename, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

async function record() {
  const address = process.env.HC_TERMINAL_ID;
  const app = process.argv[2];
  if (!/^t[a-z0-9]{1,30}$/.test(address ?? "") || !["codex", "claude-code", "antigravity"].includes(app)) return;
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > 4 * 1024 * 1024) return;
    chunks.push(chunk);
  }
  const payload = JSON.parse(Buffer.concat(chunks).toString());
  let { hook_event_name, agent_id, agent_type } = payload;
  if (app === "antigravity") {
    const { conversationId, rootConversationId, hookEventName } = payload;
    const valid = id => typeof id === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
    if (!valid(conversationId) || !valid(rootConversationId) || conversationId === rootConversationId) return;
    if (hookEventName !== "SessionStart" && hookEventName !== "Stop") return;
    hook_event_name = hookEventName === "Stop" ? "SubagentStop" : "SubagentStart";
    agent_id = conversationId;
    agent_type = "Subagent";
  }
  if (!["SubagentStart", "SubagentStop"].includes(hook_event_name) ||
      typeof agent_id !== "string" || !agent_id || agent_id.length > 256) return;
  const id = createHash("sha256").update(agent_id).digest("hex").slice(0, 24);
  const at = Date.now();
  const state = hook_event_name === "SubagentStop" ? "stop" : "start";
  // Never search the agent's working directory or pass hook text to a shell.
  if (process.env.HC_TERMINAL_SOCKET) {
    const hc = [join(homedir(), ".local/bin/hc"), "/opt/homebrew/bin/hc", "/usr/local/bin/hc", "/usr/bin/hc"].find(existsSync);
    const provider = { codex: "c", "claude-code": "a", antigravity: "g" }[app];
    const label = `agents-pro.n.${provider}.${id}.${at}.${state}=1`;
    if (hc && spawnSync(hc, ["label", address, label], { stdio: "ignore", timeout: 1200 }).status === 0) return;
  }
  const role = typeof agent_type === "string" && /^[\p{L}\p{N}_.:/ -]{1,64}$/u.test(agent_type)
    ? agent_type.trim() || "Subagent" : "Subagent";
  const home = process.env.HERDR_APP_HOME || join(homedir(), ".config", "herdr-app");
  const dir = join(home, "data", "agents-pro", "native");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const temp = join(dir, randomUUID() + ".tmp");
  const file = [address, app, id, at, state, "json"].join(".");
  try {
    await writeFile(temp, JSON.stringify({ role }), { flag: "wx", mode: 0o600 });
    await rename(temp, join(dir, file));
  } finally {
    await unlink(temp).catch(() => {});
  }
}

// A missing directory, broken pipe or malformed event must never block the agent.
record().catch(() => {});
