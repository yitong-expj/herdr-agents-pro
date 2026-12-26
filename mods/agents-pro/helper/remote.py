# Updated: 2026-12-26 14:41
# Version: 1.3
# 1.3: check enrolled commands and Codex trust without restoring user edits.
# 1.2: verify the hook runtime and fail closed on missing tools.
# 1.1: append to the offline writer for deployment through a selected Herdr Core.
# The caller supplies trust-codex.py first. Neither installer is left on the target.
import subprocess

CLIENTS = {"codex": ".codex", "claude-code": ".claude", "antigravity": ".gemini/antigravity-cli"}


def identity(home):
    for folder in (home / ".local/bin", Path("/opt/homebrew/bin"), Path("/usr/local/bin"), Path("/usr/bin")):
        hc = folder / "hc"
        if os.access(hc, os.X_OK):
            result = subprocess.run([hc, "server", "status", "--json"], capture_output=True, timeout=4, check=True)
            return json.loads(result.stdout)["core"]["id"]
    return None


def guard(home, path):
    for folder in path.relative_to(home).parents:
        require(not (home / folder).is_symlink())


def plan_client(home, script, app, originals, outputs):
    folder = home / CLIENTS[app]
    codex = app == "codex"
    if app == "antigravity":
        folder = home / ".gemini/config"
    else:
        variable = "CODEX_HOME" if codex else "CLAUDE_CONFIG_DIR"
        require(not os.getenv(variable) or Path(os.environ[variable]) == folder)
    path = folder / ("settings.json" if app == "claude-code" else "hooks.json")
    guard(home, path)
    raw = originals[path] = read(path, None)
    raw = b"{}" if raw is None else raw
    settings = json.loads(raw, object_pairs_hook=unique)
    require("agents-pro/helper/native-event.mjs" not in json.dumps(settings))
    if app == "antigravity":
        require("agents-pro" not in settings)
        command = next(commands(script, app))
        settings["agents-pro"] = {event: [{"type": "command", "command": command, "timeout": 5}]
                                  for event in ("SessionStart", "Stop")}
        outputs[path] = (json.dumps(settings, indent=2, ensure_ascii=False, allow_nan=False) + "\n").encode()
    else:
        outputs[path], updates = prepare(raw, path, script, ["install", "install"] if codex else None)
        if codex:
            config = folder / "config.toml"
            previous = originals[config] = read(config, None)
            text = (previous or b"").decode()
            states = tomllib.loads(text).get("hooks", {}).get("state", {})
            require(not states.keys() & updates.keys())
            outputs[config] = patch(text, updates)


def verify_client(home, script, app):
    folder = home / (".gemini/config" if app == "antigravity" else CLIENTS[app])
    path = folder / ("settings.json" if app == "claude-code" else "hooks.json")
    guard(home, path)
    data = json.loads(read(path, None), object_pairs_hook=unique)
    cmd = next(commands(script, app))
    base = {"type": "command", "command": cmd, "timeout": 5}
    if app == "antigravity":
        require(data["agents-pro"] == {event: [base] for event in ("SessionStart", "Stop")})
        return
    require(not data.get("disableAllHooks") and not data.get("allowManagedHooksOnly"))
    if app == "codex":
        config = tomllib.loads(read(folder / "config.toml", None).decode())
        require(config.get("features", {}).get("hooks", True) is True)
        states = config["hooks"]["state"]
    for suffix, label in (("Start", "started"), ("Stop", "stopped")):
        groups = data["hooks"]["Subagent" + suffix]
        (index,) = [i for i, group in enumerate(groups) for h in group["hooks"]
                    if "agents-pro/helper/native-event.mjs" in (h.get("command") or "")]
        hook = dict(base)
        if app == "codex":
            hook["statusMessage"] = "Agents Pro · Subagent " + label
            event = "subagent_" + suffix.lower()
            key = f"{path}:{event}:{index}:0"
            require(states[key]["trusted_hash"] == hook_hash(event, hook))
        require(groups[index] == {"hooks": [hook]})


def remote(action, core, source):
    home = Path.home()
    require(action in ("review", "install", "sync", "remove"))
    require(not re.search(r'["$`\\\r\n]', str(home)))
    require(re.fullmatch("[0-9a-f]{32}", core))
    if identity(home) != core:
        return {"state": "identity"}
    base = home / ".config/herdr-app"
    script = base / "mods/agents-pro/helper/native-event.mjs"
    receipt = base / "data/agents-pro/remote-hooks.json"
    for path in (receipt, script):
        guard(home, path)
    original = read(script, None)
    before = read(receipt, None)
    clients = [app for app, name in CLIENTS.items() if (home / name).is_dir() and not (home / name).is_symlink()]
    managed, skipped = [], []
    if before is not None:
        info = json.loads(before, object_pairs_hook=unique)
        require(info["core"] == core and original is not None and digest(original) == EVENT_SCRIPT)
        managed, skipped = info["managed"], info["skipped"]
        require(set(managed + skipped) <= CLIENTS.keys())
    elif original is not None or (script.parent.parent / "mod.json").exists():
        return {"state": "local"}
    if action == "remove":
        require(before is not None and not (script.parent.parent / "mod.json").exists())
        remove_subagents((managed, {script: original, receipt: before}, {}))
        return {"state": "removed"}
    if action in ("review", "install", "sync"):
        node = next((n for n in ("/opt/homebrew/bin/node", "/usr/local/bin/node", "/usr/bin/node")
                     if os.access(n, os.X_OK)), None)
        if not node:
            return {"state": "node"}
        version = subprocess.run([node, "--version"], capture_output=True, timeout=4, check=True,
                                 env={"HOME": str(home), "PATH": "/usr/bin:/bin"}).stdout
        match = re.match(rb"v(\d+)\.(\d+)\.", version)
        if not match or tuple(map(int, match.groups())) < (22, 12):
            return {"state": "node"}
    if action == "review" and before is None:
        return {"state": "ready", "clients": clients}
    if action == "sync":
        require(before is not None)
    if action == "install" or (action == "sync" and any(a not in managed + skipped for a in clients)):
        require((action == "install") == (before is None))
        if (script.parent.parent / "mod.json").exists():
            return {"state": "local"}
        originals, outputs = {receipt: before, script: original}, {}
        if before is None:
            require(digest(source.encode()) == EVENT_SCRIPT)
            outputs[script] = source.encode()
        for app in clients:
            if app in managed + skipped:
                continue
            inputs, edits = {}, {}
            try:
                plan_client(home, script, app, inputs, edits)
            except Exception:
                # A disabled, custom or otherwise unsafe client remains untouched.
                skipped.append(app)
                continue
            originals.update(inputs)
            outputs.update(edits)
            managed.append(app)
        data = {"core": core, "managed": managed, "skipped": skipped}
        outputs[receipt] = json.dumps(data, separators=(",", ":")).encode()
        for path in outputs:
            path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            guard(home, path)
        commit(originals, outputs)
    changed = []
    for app in managed:
        try:
            verify_client(home, script, app)
        except Exception:
            changed.append(app)
    return {"state": "managed", "clients": managed, "skipped": skipped, "changed": changed,
            "pending": any(app not in managed + skipped for app in CLIENTS)}


try:
    print(json.dumps(remote(*sys.argv[2:])))
except Exception:
    print('{"state":"conflict"}')
