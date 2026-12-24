// Updated: 2026-12-24 09:37
// Version: 1.1
// 1.1: sample only an isolated helper, outside timed workloads.
import { execFileSync } from "node:child_process";

export function snapshot(pid) {
  const heap = execFileSync("heap", ["-s", String(pid)], { encoding: "utf8", maxBuffer: 16e6 });
  const power = execFileSync("ioreg", ["-r", "-c", "RootDomainUserClient", "-l", "-w0"], { encoding: "utf8", maxBuffer: 16e6 });
  const counts = { power: power.split('"pid ' + pid + ', ').length - 1 };
  for (const line of heap.split("\n")) {
    const [n, , , type] = line.trim().split(/\s+/);
    const key = type?.replace(/^NSKVONotifying_/, "");
    if (["NSConcreteFileHandle", "NSPanel", "WKWebView", "CVDisplayLink", "__NSObserver", "__NSMallocBlock__"].includes(key))
      counts[key] = (counts[key] ?? 0) + Number(n);
  }
  return counts;
}
