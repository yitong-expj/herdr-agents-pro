# Updated: 2026-12-26 13:53
# Version: 3.1
# 3.1: share verified transactions with per-Core remote setup and scoped removal.
# 2.1: pin the lifecycle handler with Core label transport.
# 1.6: remove only exact hook groups and verified matching Codex trust entries.
# 1.5: create missing Antigravity config directories only for a detected local CLI.
# 1.4: install a separate Antigravity hook group with the same file safeguards.
# 1.3: preserve disabled entries and accept only first installs or verified display-name migrations.
# 1.2: stage missing hooks for the displayed clients and verify all edits before replacing files.
# 1.1: verify and atomically enable only the two reviewed local subagent hooks.
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import tomllib

EVENT_SCRIPT = "eae8ba8febccc33a2d83b760b3a4f0f3646c76e049dbda8a081079140144b1fd"


def require(condition):
    if not condition:
        raise ValueError()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def unique(pairs):
    result = dict(pairs)
    require(len(result) == len(pairs))
    return result


def commands(script, app):
    for node in ("/opt/homebrew/bin/node", "/usr/local/bin/node", "/usr/bin/node"):
        if not os.access(node, os.X_OK):
            continue
        yield ('if [ -n "${HC_TERMINAL_ID:-}" ] && '
               f'[ -f "{script}" ] && [ -x "{node}" ]; then "{node}" "{script}" {app}; fi')
        yield (f'if [ -n "$HC_TERMINAL_ID" ]; then "{node}" '
               f'"$HOME/.config/herdr-app/mods/agents-pro/helper/native-event.mjs" {app}; fi')


def hook_hash(event, hook):
    identity = {"event_name": event, "hooks": [{"async": False, **hook}]}
    encoded = json.dumps(identity, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return "sha256:" + digest(encoded.encode())


def prepare(raw, source, script, expected=None):
    codex = expected is not None
    settings = json.loads(raw, object_pairs_hook=unique)
    if not codex:
        require(not settings.get("disableAllHooks") and not settings.get("allowManagedHooksOnly"))
    hooks = settings.setdefault("hooks", {})
    allowed = list(commands(script, "codex" if codex else "claude-code"))
    require(allowed)
    updates = {}
    changed = False
    for suffix, label, fingerprint in zip(("Start", "Stop"), ("started", "stopped"),
                                          expected if codex else (None, None), strict=True):
        event = "subagent_" + suffix.lower()
        groups = hooks.setdefault("Subagent" + suffix, [])
        matches = [(i, group, hook) for i, group in enumerate(groups)
                   for hook in group["hooks"] if "agents-pro/helper/native-event.mjs" in (hook.get("command") or "")
                   or (hook.get("statusMessage") or "").startswith("Agents Pro · Subagent ")]
        template = {"type": "command", "timeout": 5}
        if codex:
            template["statusMessage"] = "Agents Pro · Subagent " + label
        if not matches:
            require(not codex or fingerprint == "install")
            hook = {**template, "command": allowed[0]}
            index = len(groups)
            groups.append({"hooks": [hook]})
            changed = True
        else:
            (index, group, hook), = matches
            require(group == {"hooks": [hook]} and hook["command"] in allowed)
            require(hook == {**template, "command": hook["command"]})
        if codex:
            actual = hook_hash(event, hook)
            require(not matches or fingerprint == actual)
            # A rename can inherit a prior review only for the identical unnamed command.
            legacy = {k: v for k, v in hook.items() if k != "statusMessage"}
            previous = hook_hash(event, legacy) if matches else None
            updates[f"{source}:{event}:{index}:0"] = (actual, previous)
    if changed:
        raw = (json.dumps(settings, indent=2, ensure_ascii=False, allow_nan=False) + "\n").encode()
    return raw, updates


def patch(text, updates):
    # Preserve comments and unrelated TOML byte for byte. Reject unfamiliar
    # layouts if the parsed result differs from the two intended edits.
    expected = tomllib.loads(text)
    require(expected.get("features", {}).get("hooks", True) is True)
    hooks = expected.setdefault("hooks", {})
    require(not any(name in hooks for name in ("SubagentStart", "SubagentStop")))
    states = hooks.setdefault("state", {})
    newline = "\r\n" if "\r\n" in text else "\n"
    lines = text.splitlines(keepends=True)
    for key, (value, previous) in updates.items():
        header = f'[hooks.state."{key}"]'
        if key not in states:
            lines.extend([newline, header + newline])
            states[key] = {}
        state = states[key]
        require(state.get("enabled", True) is True)
        if state.get("trusted_hash") == value:
            continue
        require(state.get("trusted_hash") in (None, previous))
        (start,) = [i for i, line in enumerate(lines) if line.strip() == header]
        end = next((i for i in range(start + 1, len(lines)) if lines[i].lstrip().startswith("[")), len(lines))
        if "trusted_hash" in state:
            (pos,) = [i for i in range(start + 1, end) if re.match(r"^\s*trusted_hash\s*=", lines[i])]
            lines[pos] = lines[pos].replace(previous, value, 1)
        else:
            if not lines[start].endswith("\n"):
                lines[start] += newline
            lines.insert(start + 1, f'trusted_hash = "{value}"{newline}')
        state["trusted_hash"] = value
    output = "".join(lines)
    require(tomllib.loads(output) == expected)
    return output.encode()


def read(path, fallback):
    require(not path.is_symlink() and not path.parent.is_symlink())
    if not path.exists():
        return fallback
    info = path.stat()
    require(path.is_file() and info.st_uid == os.getuid() and not info.st_mode & 0o022)
    return path.read_bytes()


def approve(hooks_hash, config_hash, claude_hash, *expected, agy_hash=None):
    home = Path.home()
    require(not re.search(r'["$`\\\r\n]', str(home)))
    script = home / ".config/herdr-app/mods/agents-pro/helper/native-event.mjs"
    originals = {script: read(script, None)}
    require(digest(originals[script]) == EVENT_SCRIPT)
    outputs = {}

    def load(path, fingerprint, default):
        raw = originals[path] = read(path, None)
        raw = default if raw is None else raw
        require(digest(raw) == fingerprint)
        return raw

    if hooks_hash != "-":
        folder = home / ".codex"
        require(not os.getenv("CODEX_HOME") or Path(os.environ["CODEX_HOME"]) == folder)
        source, config = folder / "hooks.json", folder / "config.toml"
        raw = load(source, hooks_hash, b"{}")
        original = load(config, config_hash, b"")
        outputs[source], updates = prepare(raw, source, script, expected)
        outputs[config] = patch(original.decode(), updates)
    if claude_hash != "-":
        folder = home / ".claude"
        require(not os.getenv("CLAUDE_CONFIG_DIR") or Path(os.environ["CLAUDE_CONFIG_DIR"]) == folder)
        path = folder / "settings.json"
        outputs[path], _ = prepare(load(path, claude_hash, b"{}"), path, script)
    if agy_hash:
        folder = home / ".gemini/config"
        require(not folder.parent.is_symlink() and not folder.is_symlink())
        require((folder.parent / "antigravity-cli").is_dir())
        folder.mkdir(mode=0o700, exist_ok=True)
        path = folder / "hooks.json"
        settings = json.loads(load(path, agy_hash, b"{}"), object_pairs_hook=unique)
        require("agents-pro" not in settings and "agents-pro/helper/native-event.mjs" not in json.dumps(settings))
        handler = {"type": "command", "command": next(commands(script, "antigravity")), "timeout": 5}
        settings["agents-pro"] = {"SessionStart": [handler], "Stop": [handler]}
        outputs[path] = (json.dumps(settings, indent=2, ensure_ascii=False, allow_nan=False) + "\n").encode()
    require(outputs)

    commit(originals, outputs)


def remove_trust(raw, keys):
    text = raw.decode()
    expected = tomllib.loads(text)
    states = expected.get("hooks", {}).get("state", {})
    lines = text.splitlines(keepends=True)
    for key, fingerprint in keys.items():
        if key not in states:
            continue
        require(states.pop(key) == {"trusted_hash": fingerprint})
        header = f'[hooks.state."{key}"]'
        (start,) = [i for i, line in enumerate(lines) if line.strip() == header]
        end = next((i for i in range(start + 1, len(lines)) if lines[i].lstrip().startswith("[")), len(lines))
        (pos,) = [i for i in range(start + 1, end) if re.match(r"^\s*trusted_hash\s*=", lines[i])]
        # Preserve any comment that followed the removed hash.
        lines[pos] = "#" + lines[pos].split("#", 1)[1] if "#" in lines[pos] else ""
        lines[start] = ""
    output = "".join(lines)
    # TOML omits implicit parent tables when their last child disappears.
    def normalized(data):
        hooks = data.get("hooks")
        if isinstance(hooks, dict):
            if hooks.get("state") == {}:
                del hooks["state"]
            if not hooks:
                del data["hooks"]
        return data
    require(normalized(tomllib.loads(output)) == normalized(expected))
    return output.encode()


def remove_subagents(remote=None):
    home = Path.home()
    script = home / ".config/herdr-app/mods/agents-pro/helper/native-event.mjs"
    managed, originals, outputs = remote or (None, {}, {})
    keys = {}
    for app, relative, variable in (
        ("codex", ".codex/hooks.json", "CODEX_HOME"),
        ("claude-code", ".claude/settings.json", "CLAUDE_CONFIG_DIR"),
        ("antigravity", ".gemini/config/hooks.json", None),
    ):
        if managed is not None and app not in managed:
            continue
        path = home / relative
        if variable:
            require(not os.getenv(variable) or Path(os.environ[variable]) == path.parent)
        else:
            require(not path.parent.parent.is_symlink())
        raw = originals[path] = read(path, None)
        if raw is None:
            continue
        settings = json.loads(raw, object_pairs_hook=unique)
        allowed = list(commands(script, app))
        changed = False
        if app == "antigravity":
            if "agents-pro" not in settings:
                continue
            group = settings.pop("agents-pro")
            require(any(group == {event: [{"type": "command", "timeout": 5, "command": cmd}]
                                  for event in ("SessionStart", "Stop")} for cmd in allowed))
            changed = True
        else:
            hooks = settings.get("hooks", {})
            for suffix, label in (("Start", "started"), ("Stop", "stopped")):
                name = "Subagent" + suffix
                groups = hooks.get(name, [])
                matches = [(i, hook) for i, group in enumerate(groups) for hook in group["hooks"]
                           if "agents-pro/helper/native-event.mjs" in (hook.get("command") or "")
                           or (hook.get("statusMessage") or "").startswith("Agents Pro · Subagent ")]
                if not matches:
                    continue
                (index, hook), = matches
                cmd = hook["command"]
                require(cmd in allowed and groups[index] == {"hooks": [hook]})
                template = {"type": "command", "timeout": 5, "command": cmd}
                if app == "codex":
                    # Later groups use numeric positions in their trust keys. Never shift them.
                    require(index == len(groups) - 1)
                    template["statusMessage"] = "Agents Pro · Subagent " + label
                    event = "subagent_" + suffix.lower()
                    keys[f"{path}:{event}:{index}:0"] = hook_hash(event, template)
                require(hook == template)
                groups.pop(index)
                if not groups:
                    del hooks[name]
                changed = True
        if changed:
            outputs[path] = (json.dumps(settings, ensure_ascii=False, indent=2, allow_nan=False) + "\n").encode()
    if keys:
        config = home / ".codex/config.toml"
        raw = originals[config] = read(config, None)
        if raw is not None:
            outputs[config] = remove_trust(raw, keys)
    if remote:
        # Remove owned files only after clients have stopped referencing them.
        for path in remote[1]:
            if path.name in ("remote-hooks.json", "native-event.mjs"):
                outputs[path] = None
    commit(originals, outputs)


def commit(originals, outputs):
    # Stage before changing anything. Never roll back over a concurrent edit.
    staged = {}
    committed = []

    def stage(path, data):
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
            staged[path] = Path(tmp.name)
            tmp.write(data)
            tmp.flush()
            os.fsync(tmp.fileno())

    try:
        for path, data in outputs.items():
            if data != originals[path]:
                if data is None:
                    staged[path] = None
                else:
                    stage(path, data)
        for path, tmp in staged.items():
            for target, before in originals.items():
                require(read(target, None) == (outputs[target] if target in committed else before))
            if tmp is None:
                path.unlink()
            else:
                os.replace(tmp, path)
            committed.append(path)
    except Exception:
        for path in reversed(committed):
            if read(path, None) == outputs[path]:
                if originals[path] is None:
                    path.unlink()
                else:
                    stage(path, originals[path])
                    os.replace(staged[path], path)
        raise
    finally:
        for tmp in staged.values():
            if tmp is not None:
                tmp.unlink(missing_ok=True)


if __name__ == "__main__" and sys.argv[1:2] != ["--remote"]:
    try:
        if sys.argv[1:] == ["--remove-subagents"]:
            remove_subagents()
        elif len(sys.argv) == 3 and sys.argv[1] == "--antigravity":
            approve("-", "-", "-", agy_hash=sys.argv[2])
        else:
            approve(*sys.argv[1:])
    except Exception:
        # Configs may contain private data. Never echo them or a traceback.
        sys.exit(1)
