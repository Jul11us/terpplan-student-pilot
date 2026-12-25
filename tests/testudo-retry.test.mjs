import assert from "node:assert/strict";
import test from "node:test";
import { testudoHtml } from "../lib/umd.ts";

const hang = (signal) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
function answers(t, ...steps) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (_url, { signal }) => { const step = steps[calls.length]; calls.push(signal); return step(signal); });
  return calls;
}
const ok = (text) => async () => new Response(text);
const status = (code) => async () => new Response("", { status: code });

test("a quick answer takes one request", async (t) => {
  const calls = answers(t, ok("page"));
  assert.equal(await testudoHtml("/x", 20), "page");
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(calls.length, 1);
});

test("a request left hanging gets a second one beside it, and is dropped when that answers", async (t) => {
  const calls = answers(t, hang, ok("second"));
  assert.equal(await testudoHtml("/x", 10), "second");
  assert.equal(calls.length, 2);
  assert.ok(calls[0].aborted);
});

test("a slow first answer still counts when the second try fails", async (t) => {
  answers(t, async () => { await new Promise((resolve) => setTimeout(resolve, 40)); return new Response("slow"); }, status(503));
  assert.equal(await testudoHtml("/x", 5), "slow");
});

test("a failure is tried once more at once; two failures report the first", async (t) => {
  const calls = answers(t, status(502), ok("page"));
  assert.equal(await testudoHtml("/x", 60_000), "page");
  assert.equal(calls.length, 2);
  t.mock.restoreAll();
  const again = answers(t, status(502), status(404));
  await assert.rejects(testudoHtml("/x", 60_000), /Testudo returned 502/);
  assert.equal(again.length, 2);
});

test("background reading makes one try", async (t) => {
  const calls = answers(t, status(502), ok("page"));
  await assert.rejects(testudoHtml("/x", null), /502/);
  assert.equal(calls.length, 1);
});

test("a definitive 404 is not retried", async (t) => {
  const calls = answers(t, status(404), ok("unexpected"));
  await assert.rejects(testudoHtml("/x", 5000), /404/);
  assert.equal(calls.length, 1);
});
