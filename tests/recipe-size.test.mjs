// Updated: 2026-12-19 00:10
// Version: 1.1
// 1.1: check the gallery recipe's byte size without relying on the working directory.
import assert from "node:assert/strict";
import { statSync } from "node:fs";
import test from "node:test";

const warningBytes = 55_000;
const limitBytes = 64_000;

test("RECIPE.md stays below the repository's gallery size limit", t => {
  const { size } = statSync(new URL("../RECIPE.md", import.meta.url));
  assert.ok(size < limitBytes,
    `RECIPE.md is ${size} bytes. Remove at least ${size - limitBytes + 1} bytes to stay below ${limitBytes}.`);
  if (size > warningBytes) {
    t.diagnostic(`WARNING: RECIPE.md is ${size} bytes. ${limitBytes - size} bytes to the ${limitBytes}-byte cutoff.`);
  }
});
