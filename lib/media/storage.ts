import { randomUUID } from "node:crypto";
import { createPresignedS3Url, createS3AuthorizationHeaders } from "@/lib/media/sigv4";
import { getPlatformProviderConfig } from "@/lib/platform-provider-config";

async function configuration() {
  const saved = process.env.DATABASE_URL ? await getPlatformProviderConfig("r2") : null;
  const accountId = saved?.accountId || process.env.R2_ACCOUNT_ID || "";
  const bucket = saved?.bucketName || process.env.R2_BUCKET_NAME || "";
  const endpoint = (saved?.endpoint || process.env.R2_S3_ENDPOINT || "").replace(/\/+$/, "");
  const accessKeyId = saved?.accessKeyId || process.env.R2_ACCESS_KEY_ID || "";
  const secretAccessKey = saved?.secretAccessKey || process.env.R2_SECRET_ACCESS_KEY || "";
  if (!/^[a-f0-9]{32}$/i.test(accountId) || !/^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/.test(bucket)) {
    throw new Error("R2 account or bucket configuration is invalid");
  }
  const parsed = new URL(endpoint);
  if (parsed.protocol !== "https:" || parsed.hostname !== accountId + ".r2.cloudflarestorage.com" || parsed.pathname !== "/" && parsed.pathname !== "" || parsed.search || parsed.hash) {
    throw new Error("R2 endpoint must match the configured Cloudflare account");
  }
  if (!accessKeyId || !secretAccessKey) throw new Error("R2 S3 credentials are not configured");
  return { bucket, endpoint: parsed.origin, accessKeyId, secretAccessKey };
}

async function credentials() {
  return { ...(await configuration()) };
}

async function signedRequest(input: {
  key: string;
  method: "GET" | "HEAD" | "PUT" | "DELETE";
  headers?: Record<string, string>;
}) {
  const config = await credentials();
  const headers = createS3AuthorizationHeaders({ ...config, ...input });
  const url = config.endpoint + "/" + config.bucket + "/" + input.key.split("/").map(encodeURIComponent).join("/");
  return fetch(url, {
    method: input.method,
    headers,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  });
}

export async function createPrivateUploadUrl(input: { key: string; contentType: string }) {
  const config = await credentials();
  return createPresignedS3Url({
    ...config,
    key: input.key,
    method: "PUT",
    expiresIn: 300,
    headers: { "content-type": input.contentType },
  });
}

export async function getPrivateObjectSize(key: string) {
  const response = await signedRequest({ key, method: "HEAD" });
  if (!response.ok) throw new Error("R2 object metadata request failed: " + response.status);
  const value = response.headers.get("content-length");
  if (!value || !/^\d+$/.test(value)) throw new Error("R2 object returned invalid content length");
  const size = Number(value);
  if (!Number.isSafeInteger(size)) throw new Error("R2 object size is invalid");
  return size;
}

/** Reads an object with a hard streamed-byte ceiling; HEAD metadata is never trusted as the only limit. */
export async function readPrivateObject(key: string, maxBytes: number) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new Error("A valid maximum object size is required");
  const response = await signedRequest({ key, method: "GET" });
  if (!response.ok) throw new Error("R2 object read failed: " + response.status);
  const declared = response.headers.get("content-length");
  if (declared && /^\d+$/.test(declared) && Number(declared) > maxBytes) {
    await response.body?.cancel();
    throw new Error("R2 object exceeds its permitted size");
  }
  if (!response.body) throw new Error("R2 object response has no body");
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error("R2 object exceeds its permitted size");
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total);
}

export async function copyPrivateObject(input: { sourceKey: string; destinationKey: string }) {
  const config = await credentials();
  const copySource = "/" + config.bucket + "/" + input.sourceKey.split("/").map(encodeURIComponent).join("/");
  const response = await signedRequest({
    key: input.destinationKey,
    method: "PUT",
    headers: {
      "x-amz-copy-source": copySource,
      "x-amz-metadata-directive": "COPY",
    },
  });
  if (!response.ok) throw new Error("R2 object promotion failed: " + response.status);
}

export async function deletePrivateObject(key: string) {
  const response = await signedRequest({ key, method: "DELETE" });
  if (!response.ok && response.status !== 404) throw new Error("R2 object deletion failed: " + response.status);
}

export async function createPrivateDownloadUrl(input: { key: string; contentType: string; fileName: string }) {
  const config = await credentials();
  const safeName = input.fileName.replace(/[\r\n"\\]/g, "_").slice(0, 120) || "attachment";
  return createPresignedS3Url({
    ...config,
    key: input.key,
    method: "GET",
    expiresIn: 60,
    query: {
      "response-content-type": input.contentType,
      "response-content-disposition": 'attachment; filename="' + safeName + '"',
      "response-cache-control": "private, no-store",
    },
  });
}

/** Verifies R2 write, metadata, bounded read and delete access using an isolated disposable key. */
export async function verifyPrivateStorageAccess() {
  const key = `health-checks/${randomUUID()}.txt`;
  const bytes = Buffer.from("MobiWave private media storage health check", "utf8");
  let uploaded = false;
  try {
    const url = await createPrivateUploadUrl({ key, contentType: "text/plain" });
    const response = await fetch(url, {
      method: "PUT",
      headers: { "content-type": "text/plain" },
      body: new Uint8Array(bytes),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error("r2_upload_failed");
    uploaded = true;
    const size = await getPrivateObjectSize(key);
    if (size !== bytes.length) throw new Error("r2_size_mismatch");
    const stored = await readPrivateObject(key, bytes.length);
    if (!stored.equals(bytes)) throw new Error("r2_readback_mismatch");
    return { status: "verified" as const, bytes: size };
  } finally {
    if (uploaded) await deletePrivateObject(key);
  }
}
