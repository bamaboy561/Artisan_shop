import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

// Exercise the actual server handler with only a delivery table, no request writes or network.
const source = readFileSync(
  new URL("../lib/server/giblab-orders.ts", import.meta.url),
  "utf8",
);
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
});
for (const status of [
  "written",
  "exists",
  "stale",
  "pending",
  "failed",
  "superseded",
  "deleted",
]) {
  test("GibLab missing report preserves " + status, async () => {
    const row = {
      requestId: "r1",
      queuedAt: new Date(),
      folder: "orders",
      fileName: "1.project",
      root: "GibLab",
      status,
      error: null,
    };
    const events = [];
    const productionGibLabOrder = {
      findUnique: async () => ({ ...row }),
      updateMany: async ({ where, data }) => {
        if (!Object.entries(where).every(([k, v]) => row[k] === v))
          return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      },
    };
    const deps = {
      getDb: () => ({ productionGibLabOrder }),
      readSetting: async () => null,
      parseGibLabOrderSettings: () => ({}),
      gibLabOrderPath: (...parts) => parts.join("/"),
      logOperationEvent: async (event) => events.push(event),
      sendStaffNotice: () => assert.fail("unexpected notification"),
    };
    const api = {};
    runInNewContext(outputText, { exports: api, require: () => deps });
    const missing = () =>
      api.ackGibLabOrders([{ requestId: "r1", status: "missing" }]);
    await Promise.all([missing(), missing()]);
    await missing();
    assert.equal(row.status, status);
    assert.equal(
      events.length,
      ["written", "exists", "stale"].includes(status) ? 1 : 0,
    );
    if (events.length) {
      assert.equal(events[0].isVisibleToClient, false);
      assert.equal(events[0].eventType, "system");
      assert.match(row.error, /GibLab|файл/);
    }
  });
}
