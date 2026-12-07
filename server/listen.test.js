import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { startServer } from "./standalone.js";

test("a port already in use rejects instead of crashing", async () => {
  const holder = http.createServer();
  await new Promise((resolve) => holder.listen(0, "127.0.0.1", resolve));
  const { port } = holder.address();
  try {
    await assert.rejects(startServer(port), (error) => error.code === "EADDRINUSE");
  } finally {
    await new Promise((resolve) => holder.close(resolve));
  }
});
