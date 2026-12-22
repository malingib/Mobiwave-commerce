import assert from "node:assert/strict";
import test from "node:test";
import { readJsonBodyLimited } from "./read-json-body";

test("reads valid JSON within the byte limit", async () => {
  const request = new Request("https://example.test/checkout", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ items: [{ quantity: 1 }] }),
  });

  const result = await readJsonBodyLimited<{ items: { quantity: number }[] }>(request, 128);
  assert.equal(result.ok, true);
  if (result.ok) assert.deepEqual(result.value.items, [{ quantity: 1 }]);
});

test("rejects a declared body larger than the limit before reading it", async () => {
  const request = new Request("https://example.test/checkout", {
    method: "POST",
    headers: { "content-length": "129" },
    body: "{}",
  });

  assert.deepEqual(await readJsonBodyLimited(request, 128), { ok: false, reason: "too_large" });
});

test("rejects streamed bodies larger than the limit without Content-Length", async () => {
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('{"payload":"'));
      controller.enqueue(new Uint8Array(140).fill(97));
      controller.enqueue(new TextEncoder().encode('"}'));
      controller.close();
    },
  });
  const request = new Request("https://example.test/checkout", {
    method: "POST",
    body: stream,
    duplex: "half",
  } as RequestInit & { duplex: "half" });

  assert.deepEqual(await readJsonBodyLimited(request, 128), { ok: false, reason: "too_large" });
});

test("rejects malformed JSON and malformed UTF-8", async () => {
  const malformedJson = new Request("https://example.test/checkout", {
    method: "POST",
    body: "{",
  });
  assert.deepEqual(await readJsonBodyLimited(malformedJson, 128), { ok: false, reason: "invalid_json" });

  const malformedUtf8 = new Request("https://example.test/checkout", {
    method: "POST",
    body: new Uint8Array([0xc3, 0x28]),
  });
  assert.deepEqual(await readJsonBodyLimited(malformedUtf8, 128), { ok: false, reason: "invalid_json" });
});
