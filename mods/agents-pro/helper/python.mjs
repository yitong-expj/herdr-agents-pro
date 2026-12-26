// Updated: 2026-12-26 13:19
// Version: 2.1
// 2.1: share interpreter selection with deferred local setup.
// Select a Python that can run the offline hook writer, including user installs.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

function usable(file) {
  return existsSync(file) && spawnSync(file, [
    "-ISB", "-c", "import sys, tomllib; sys.exit(sys.version_info < (3, 11))",
  ], { stdio: "ignore", timeout: 3000 }).status === 0;
}

export function findPython(home, probe = usable) {
  // Preserve the existing priority. Never search PATH or the working directory.
  const system = ["/opt/homebrew/bin/python3", "/usr/local/bin/python3", "/usr/bin/python3"];
  const found = system.find(probe);
  if (found) return found;
  const bin = join(home, ".local", "bin");
  let names;
  try { names = readdirSync(bin); } catch { return undefined; }
  const versions = names.filter(name => /^python3\.(?:1[1-9]|[2-9]\d)$/.test(name)).sort().reverse();
  return ["python3", ...versions].map(name => join(bin, name)).find(probe);
}
