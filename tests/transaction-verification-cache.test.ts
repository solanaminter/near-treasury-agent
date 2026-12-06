import test from "node:test";
import assert from "node:assert/strict";
import { cacheTransactionVerification } from "../lib/transaction-verification-cache.ts";

const confirmed = { found: true, blockHeight: 42, source: "nearblocks" };

test("concurrent and repeated verification of a confirmed hash shares one lookup", async (t) => {
  const lookup = t.mock.fn(async () => confirmed);
  const verify = cacheTransactionVerification(lookup);

  assert.deepEqual(await Promise.all([verify("first"), verify("first")]), [confirmed, confirmed]);
  assert.deepEqual(await verify("first"), confirmed);
  assert.deepEqual(await verify("second"), confirmed);
  assert.equal(lookup.mock.callCount(), 2);
});

test("missing and failed verification is retried", async (t) => {
  let attempts = 0;
  const lookup = t.mock.fn(async () => {
    attempts++;
    if (attempts === 1) return { found: false };
    if (attempts === 2) throw new Error("indexer unavailable");
    return confirmed;
  });
  const verify = cacheTransactionVerification(lookup);

  assert.deepEqual(await verify("hash"), { found: false });
  await assert.rejects(verify("hash"), /indexer unavailable/);
  assert.deepEqual(await verify("hash"), confirmed);
  assert.deepEqual(await verify("hash"), confirmed);
  assert.equal(lookup.mock.callCount(), 3);
});

test("a confirmed hash is looked up again after five minutes, even if recently used", async (t) => {
  let now = 0;
  t.mock.method(Date, "now", () => now);
  const lookup = t.mock.fn(async () => confirmed);
  const verify = cacheTransactionVerification(lookup);

  await verify("hash");
  now = 5 * 60 * 1000 - 1;
  await verify("hash");
  assert.equal(lookup.mock.callCount(), 1);
  now++;
  await verify("hash");
  assert.equal(lookup.mock.callCount(), 2);
});

test("the cache evicts its least recently used hash at capacity", async (t) => {
  const lookup = t.mock.fn(async () => confirmed);
  const verify = cacheTransactionVerification(lookup);

  for (let i = 0; i < 1000; i++) await verify(String(i));
  await verify("0");
  await verify("1000");
  await verify("0");
  assert.equal(lookup.mock.callCount(), 1001);
  await verify("1");
  assert.equal(lookup.mock.callCount(), 1002);
});
