import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestUser } from "@/lib/request-user";
import { copyPrivateObject, deletePrivateObject, getPrivateObjectSize, readPrivateObject } from "@/lib/media/storage";
import { validateMediaUpload } from "@/lib/media/validation";
import { scanMediaObject } from "@/lib/media/scanner";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ storeId: string; conversationId: string; attachmentId: string }> };
type Attachment = { storage_key: string; mime_type: string; file_name: string; byte_size: number; scan_status: string };

async function updateClaimedAttachment(userId: string, storeId: string, attachmentId: string, claimToken: string, values: {
  status: "available" | "rejected" | "quarantined";
  sha256: string | null;
  mimeType: string | null;
  storageKey?: string;
}) {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.user_id',$1,true)", [userId]);
    const result = await client.query(
      "UPDATE conversation_attachments SET storage_key=COALESCE($1,storage_key),detected_mime_type=$2,sha256=$3,scan_status=$4,scan_claim_token=NULL,scanned_at=CASE WHEN $4 IN ('available','rejected') THEN now() ELSE NULL END,updated_at=now() WHERE store_id=$5 AND id=$6 AND scan_status='processing' AND scan_claim_token=$7",
      [values.storageKey || null, values.mimeType, values.sha256, values.status, storeId, attachmentId, claimToken],
    );
    if (!result.rowCount) throw new Error("Attachment scan claim was lost");
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

async function releaseScanClaim(userId: string, storeId: string, attachmentId: string, claimToken: string, status: "pending" | "quarantined") {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.user_id',$1,true)", [userId]);
    await client.query(
      "UPDATE conversation_attachments SET scan_status=$1,scan_claim_token=NULL,updated_at=now() WHERE store_id=$2 AND id=$3 AND scan_status='processing' AND scan_claim_token=$4",
      [status, storeId, attachmentId, claimToken],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function POST(_request: Request, context: Context) {
  const user = await getRequestUser();
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const { storeId, conversationId, attachmentId } = await context.params;
  const claimToken = randomUUID();
  const client = await db.connect();
  let attachment: Attachment | undefined;
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.user_id',$1,true)", [user.id]);
    const membership = await client.query("SELECT 1 FROM store_memberships WHERE store_id=$1 AND user_id=$2", [storeId, user.id]);
    if (!membership.rowCount) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Store membership required" }, { status: 403 });
    }
    const claim = await client.query(
      "UPDATE conversation_attachments a SET scan_status='processing',scan_claim_token=$4,updated_at=now() FROM conversation_messages m WHERE a.store_id=$1 AND m.store_id=a.store_id AND m.id=a.message_id AND m.conversation_id=$2 AND a.id=$3 AND (a.scan_status IN ('pending','quarantined') OR (a.scan_status='processing' AND a.updated_at < now()-interval '15 minutes')) RETURNING a.storage_key,a.mime_type,a.file_name,a.byte_size,a.scan_status",
      [storeId, conversationId, attachmentId, claimToken],
    );
    if (!claim.rowCount) {
      const existing = await client.query(
        "SELECT a.scan_status FROM conversation_attachments a JOIN conversation_messages m ON m.store_id=a.store_id AND m.id=a.message_id WHERE a.store_id=$1 AND m.conversation_id=$2 AND a.id=$3 LIMIT 1",
        [storeId, conversationId, attachmentId],
      );
      await client.query("ROLLBACK");
      if (!existing.rowCount) return NextResponse.json({ error: "Attachment not found" }, { status: 404 });
      return NextResponse.json({ error: "Attachment verification is already running or the attachment is not awaiting verification.", status: existing.rows[0].scan_status }, { status: 409 });
    }
    attachment = claim.rows[0] as Attachment;
    await client.query("COMMIT");
  } catch {
    await client.query("ROLLBACK").catch(() => undefined);
    return NextResponse.json({ error: "Could not authorize attachment verification" }, { status: 500 });
  } finally {
    client.release();
  }
  if (!attachment) return NextResponse.json({ error: "Attachment not found" }, { status: 404 });

  let bytes: Buffer;
  try {
    const size = await getPrivateObjectSize(attachment.storage_key);
    if (size !== Number(attachment.byte_size)) {
      await releaseScanClaim(user.id, storeId, attachmentId, claimToken, "pending");
      return NextResponse.json({ error: "Uploaded object is missing or its size does not match the upload reservation." }, { status: 409 });
    }
    const mediaMaximum = attachment.mime_type === "application/pdf" ? 20 * 1024 * 1024 :
      attachment.mime_type.startsWith("video/") || attachment.mime_type.startsWith("audio/") ? 25 * 1024 * 1024 : 10 * 1024 * 1024;
    bytes = await readPrivateObject(attachment.storage_key, Math.min(Number(attachment.byte_size), mediaMaximum));
    if (bytes.byteLength !== Number(attachment.byte_size)) throw new Error("Object size changed while reading");
  } catch {
    await releaseScanClaim(user.id, storeId, attachmentId, claimToken, "pending").catch(() => undefined);
    return NextResponse.json({ error: "Uploaded object is not available in private media storage yet." }, { status: 409 });
  }

  const validation = validateMediaUpload({ bytes, declaredMimeType: attachment.mime_type, fileName: attachment.file_name });
  if (!validation.ok) {
    try {
      await updateClaimedAttachment(user.id, storeId, attachmentId, claimToken, { status: "rejected", sha256: null, mimeType: null });
    } catch {
      await releaseScanClaim(user.id, storeId, attachmentId, claimToken, "quarantined").catch(() => undefined);
      return NextResponse.json({ error: "Could not save the media validation result. Retry verification." }, { status: 503 });
    }
    await deletePrivateObject(attachment.storage_key).catch(() => undefined);
    return NextResponse.json({ error: validation.error }, { status: 422 });
  }

  const status = await scanMediaObject({
    bytes,
    mimeType: validation.media.mimeType,
    sha256: validation.sha256,
    scannerProvider: process.env.MEDIA_SCANNER_PROVIDER,
    scannerUrl: process.env.MEDIA_SCANNER_URL,
    scannerToken: process.env.MEDIA_SCANNER_TOKEN,
  });

  if (status === "available") {
    if (!attachment.storage_key.startsWith("staging/")) {
      await releaseScanClaim(user.id, storeId, attachmentId, claimToken, "quarantined").catch(() => undefined);
      return NextResponse.json({ error: "Attachment staging key is invalid." }, { status: 409 });
    }
    const finalKey = attachment.storage_key.replace(/^staging\//, "");
    try {
      await copyPrivateObject({ sourceKey: attachment.storage_key, destinationKey: finalKey });
    } catch {
      await releaseScanClaim(user.id, storeId, attachmentId, claimToken, "quarantined").catch(() => undefined);
      return NextResponse.json({ error: "Media was scanned but could not be promoted to private final storage. Retry verification." }, { status: 503 });
    }
    try {
      await updateClaimedAttachment(user.id, storeId, attachmentId, claimToken, {
        status,
        sha256: validation.sha256,
        mimeType: validation.media.mimeType,
        storageKey: finalKey,
      });
    } catch {
      // Do not delete the promoted key here: a newer fenced claim may already be
      // copying the same immutable staging object to this deterministic key.
      await releaseScanClaim(user.id, storeId, attachmentId, claimToken, "quarantined").catch(() => undefined);
      return NextResponse.json({ error: "Could not finalize attachment metadata. Retry verification." }, { status: 503 });
    }
    await deletePrivateObject(attachment.storage_key).catch(() => undefined);
  } else {
    try {
      await updateClaimedAttachment(user.id, storeId, attachmentId, claimToken, {
        status,
        sha256: validation.sha256,
        mimeType: validation.media.mimeType,
      });
    } catch {
      await releaseScanClaim(user.id, storeId, attachmentId, claimToken, "quarantined").catch(() => undefined);
      return NextResponse.json({ error: "Could not save the media scan result. Retry verification." }, { status: 503 });
    }
    if (status === "rejected") await deletePrivateObject(attachment.storage_key).catch(() => undefined);
  }
  return NextResponse.json({ attachmentId, status, sha256: validation.sha256 }, {
    status: status === "available" ? 200 : 202,
    headers: { "Cache-Control": "no-store" },
  });
}
