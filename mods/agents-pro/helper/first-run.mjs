// Updated: 2026-12-26 13:19
// Version: 1.1
// 1.1: run only deferred local setup, without copying files or printing settings.
import { finishPending } from "./setup.mjs";

for (const id of process.argv.slice(2)) {
  try { finishPending(id); } catch { process.exitCode = 1; }
}
