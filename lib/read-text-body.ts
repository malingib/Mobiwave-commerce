export type LimitedTextBodyResult =
  | { ok: true; value: string }
  | { ok: false; reason: "too_large" | "invalid_body" };

/**
 * Reads a request body as UTF-8 text while enforcing a hard streamed-byte cap.
 * This is suitable for signed webhooks where the exact decoded raw body must
 * be retained for signature verification.
 */
export async function readTextBodyLimited(
  request: Request,
  maxBytes: number,
): Promise<LimitedTextBodyResult> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new RangeError("maxBytes must be a positive safe integer");
  }

  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null) {
    if (!/^\\d+$/.test(declaredLength)) return { ok: false, reason: "invalid_body" };
    if (Number(declaredLength) > maxBytes) return { ok: false, reason: "too_large" };
  }
  if (!request.body) return { ok: false, reason: "invalid_body" };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, reason: "too_large" };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, reason: "invalid_body" };
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return { ok: true, value: new TextDecoder("utf-8", { fatal: true }).decode(bytes) };
  } catch {
    return { ok: false, reason: "invalid_body" };
  }
}
