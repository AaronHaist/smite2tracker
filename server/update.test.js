import test from "node:test";
import assert from "node:assert/strict";
import { compareSemver } from "./update.js";

test("a newer release sorts above the installed one", () => {
  assert.equal(compareSemver("1.3.0", "1.2.0"), 1);
  assert.equal(compareSemver("v1.2.0", "1.2.0"), 0);
  assert.equal(compareSemver("1.2.0", "1.10.0"), -1);
});
