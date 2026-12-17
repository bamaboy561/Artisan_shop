import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

function load(path, deps) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const exports = {};
  runInNewContext(outputText, {
    exports,
    require: () => deps,
    Buffer,
    Response,
    console,
  });
  return exports;
}
test("two agents: one delivery, standby after restart, reject stale acknowledgements", async () => {
  const root = String.raw`\\server\projects`;
  const root64 = Buffer.from(root).toString("base64");
  let holder = null,
    acks = 0,
    reads = 0;
  const api = load("../app/api/production/giblab-orders/route.ts", {
    ...load("../lib/server/workshop-lease.ts", {}),
    isWatcherAuthorized: async () => "ok",
    getGibLabOrderSettings: async () => ({ enabled: true, dual: true, root }),
    claimWorkshop: async (job, id) => (holder ??= id) === id,
    workshopOwner: async () => holder,
    getWatchedGibLabOrders: async () => [],
    getPendingGibLabOrders: async () => {
      reads++;
      return [{ root64 }, { root64: "old" }];
    },
    parseGibLabOrderAcks: () => [],
    ackGibLabOrders: async () => {
      acks++;
    },
  });
  function req(pc, share = root64) {
    return new Request("https://example.invalid", {
      headers: {
        "x-artisan-instance": pc + ":" + "a".repeat(32),
        "x-artisan-share": share,
      },
      method: "POST",
      body: "{}",
    });
  }
  async function poll(r) {
    return (await api.GET(r)).json();
  }
  assert.ok((await poll(req("PC1", "offline"))).standby);
  assert.ok((await poll(new Request("https://example.invalid"))).standby);
  const [a, b] = await Promise.all([poll(req("PC1")), poll(req("PC2"))]);
  assert.equal(a.orders.length + b.orders.length, 1);
  assert.equal(reads, 1);
  const first = a.orders.length ? "PC1" : "PC2",
    second = first === "PC1" ? "PC2" : "PC1";
  holder = null;
  assert.equal((await poll(req(second))).orders.length, 1);
  assert.ok((await poll(req(first))).standby);
  await api.POST(req(first));
  assert.equal(acks, 0);
  await api.POST(req(second));
  assert.equal(acks, 1);
});
