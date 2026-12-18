import assert from "node:assert/strict";
import test from "node:test";

import { isStaleDeployError } from "../lib/stale-deploy";

test("old page after a deploy is recognised, real errors are not", () => {
  const unrecognized = new Error(
    'Server Action "7f3a" was not found on the server. \nRead more: https://nextjs.org/docs/messages/failed-to-find-server-action',
  );
  unrecognized.name = "UnrecognizedActionError";
  assert.equal(isStaleDeployError(unrecognized), true);

  const chunk = new Error("Loading chunk 812 failed.");
  chunk.name = "ChunkLoadError";
  assert.equal(isStaleDeployError(chunk), true);

  assert.equal(isStaleDeployError(new Error("Can't reach database server")), false);
  assert.equal(isStaleDeployError(new Error("Unique constraint failed")), false);
  assert.equal(isStaleDeployError(null), false);
});

test("server restart during a deploy is recognised", async () => {
  const { isServerRestartError, isDeployError } = await import("../lib/stale-deploy");
  assert.equal(
    isServerRestartError(new Error("An unexpected response was received from the server.")),
    true,
  );
  assert.equal(isServerRestartError(new TypeError("Failed to fetch")), true);
  assert.equal(isDeployError(new TypeError("Load failed")), true);
  assert.equal(isDeployError(new Error("Cannot read properties of undefined")), false);
});
