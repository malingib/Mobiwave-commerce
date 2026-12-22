import { getPlatformProviderConfig } from "@/lib/platform-provider-config";
export type MediaScanStatus = "available" | "rejected" | "quarantined";

async function readScannerJson(response: Response, maxBytes = 16 * 1024): Promise<Record<string, unknown>> {
  const declared = response.headers.get("content-length");
  if (declared && /^\\d+$/.test(declared) && Number(declared) > maxBytes) {
    await response.body?.cancel();
    throw new Error("Media scanner response exceeds its permitted size");
  }
  if (!response.body) throw new Error("Media scanner response has no body");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error("Media scanner response exceeds its permitted size");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const parsed: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Media scanner returned an invalid response");
  }
  return parsed as Record<string, unknown>;
}

export async function scanMediaObject(input: {
  bytes: Uint8Array;
  mimeType: string;
  sha256: string;
  scannerUrl?: string;
  scannerToken?: string;
  scannerProvider?: string;
  fetcher?: typeof fetch;
}): Promise<MediaScanStatus> {
  const saved = await getPlatformProviderConfig("media_scanner").catch(() => null);
  const token = saved?.scannerToken || input.scannerToken || "";
  const provider = saved?.provider || input.scannerProvider || "custom";
  if (!token) return "quarantined";

  const fetcher = input.fetcher || fetch;
  const timeout = AbortSignal.timeout(20_000);

  try {
    if (provider === "cloudmersive") {
      const form = new FormData();
      const bytes = new Uint8Array(input.bytes);
      form.append("inputFile", new Blob([bytes], { type: input.mimeType }), "attachment");
      const response = await fetcher("https://api.cloudmersive.com/virus/scan/file", {
        method: "POST",
        headers: { Apikey: token },
        body: form,
        cache: "no-store",
        redirect: "error",
        signal: timeout,
      });
      if (!response.ok) return "quarantined";
      const result = await readScannerJson(response);
      if (result.CleanResult === true) return "available";
      if (result.CleanResult === false) return "rejected";
      return "quarantined";
    }

    const scannerUrl = saved?.scannerUrl || input.scannerUrl || "";
    if (!scannerUrl) return "quarantined";
    const url = new URL(scannerUrl);
    if (url.protocol !== "https:") return "quarantined";

    const response = await fetcher(url, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/octet-stream",
        "X-File-Mime-Type": input.mimeType,
        "X-File-SHA256": input.sha256,
      },
      body: new Uint8Array(input.bytes),
      cache: "no-store",
      redirect: "error",
      signal: timeout,
    });
    if (!response.ok) return "quarantined";
    const result = await readScannerJson(response);
    if (result.status === "clean") return "available";
    if (result.status === "infected") return "rejected";
    return "quarantined";
  } catch {
    return "quarantined";
  }
}
