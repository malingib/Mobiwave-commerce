import assert from "node:assert/strict";
import test from "node:test";
import { readTextBodyLimited } from "./read-text-body";

test("preserves exact UTF-8 text within the byte limit", async () => {
  const raw = '{"entry":[{"id":"123","message":"café"}]}';
  const request = new Request("https://example.test/webhook", { method: "POST", body: raw });
  assert.deepEqual(await readTextBodyLimited(request, 128), { ok: true, value: raw });
});

test("rejects declared oversized bodies before reading", async () => {
  const request = new Request("https://example.test/webhook", {
    method: "POST",
    headers: { "content-length": "129" },
    body: "{}",
  });
  assert.deepEqual(await readTextBodyLimited(request, 128), { ok: false, reason: "too_large" });
});

test("rejects oversized chunked bodies while streaming", async () => {
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('{"data":"'));
      controller.enqueue(new Uint8Array(140).fill(97));
      controller.enqueue(new TextEncoder().encode('"}'));
      controller.close();
    },
  });
  const request = new Request("https://example.test/webhook", {
    method: "POST",
    body: stream,
    duplex: "half",
  } as RequestInit & { duplex: "half" });
  assert.deepEqual(await readTextBodyLimited(request, 128), { ok: false, reason: "too_large" });
});

test("rejects malformed UTF-8", async () => {
  const request = new Request("https://example.test/webhook", {
    method: "POST",
    body: new Uint8Array([0xc3, 0x28]),
  });
  assert.deepEqual(await readTextBodyLimited(request, 128), { ok: false, reason: "invalid_body" });
});
