import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getRequestUser } from "@/lib/request-user";
import { normalizeStoreSlug } from "@/lib/tenant";
import { canManagePaidFeatures } from "@/lib/plans";

export const runtime = "nodejs";
type Context = { params: Promise<{ storeId: string; productId: string }> };

export async function PATCH(request: Request, context: Context) {
  const user = await getRequestUser();
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const { storeId, productId } = await context.params;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body" }, { status: 400 }); }

  const fields = ["name", "slug", "description", "sku", "price", "stock", "status"];
  if (Object.keys(body).length === 0 || Object.keys(body).some(key => !fields.includes(key))) {
    return NextResponse.json({ error: "Provide valid product fields to update" }, { status: 400 });
  }

  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.user_id', $1, true)", [user.id]);
    const member = await client.query(
      "SELECT role FROM store_memberships WHERE store_id=$1 AND user_id=$2 AND role IN ('owner','manager')",
      [storeId, user.id],
    );
    if (!member.rowCount) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Store owner or manager access required" }, { status: 403 });
    }
    const subscription = await client.query(
      "SELECT plan_code, status FROM subscriptions WHERE store_id=$1 LIMIT 1",
      [storeId],
    );
    if (!subscription.rowCount || !canManagePaidFeatures(subscription.rows[0].status, subscription.rows[0].plan_code)) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "This subscription cannot manage products until billing is restored." }, { status: 402 });
    }

    const current = await client.query(
      "SELECT id, name, slug, description, sku, price_minor, stock_quantity, status FROM products WHERE id=$1 AND store_id=$2 FOR UPDATE",
      [productId, storeId],
    );
    if (!current.rowCount) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Product not found or access denied" }, { status: 404 });
    }
    const existing = current.rows[0];
    const name = body.name === undefined ? existing.name : typeof body.name === "string" ? body.name.trim() : "";
    const description = body.description === undefined ? existing.description : typeof body.description === "string" ? body.description.trim() : "";
    const sku = body.sku === undefined ? existing.sku : typeof body.sku === "string" && body.sku.trim() ? body.sku.trim() : null;
    const price = body.price === undefined ? Number(existing.price_minor) / 100 : Number(body.price);
    const stock = body.stock === undefined ? existing.stock_quantity : body.stock === "" || body.stock === null ? null : Number(body.stock);
    const slugResult = normalizeStoreSlug(body.slug === undefined ? existing.slug : typeof body.slug === "string" ? body.slug : "");
    const status = body.status === undefined ? existing.status : body.status;
    if (name.length < 1 || name.length > 160 || description.length > 5000 || (sku !== null && sku.length > 100) ||
        !slugResult.ok || !Number.isFinite(price) || price < 0 || !Number.isSafeInteger(Math.round(price * 100)) ||
        (stock !== null && (!Number.isSafeInteger(stock) || stock < 0)) ||
        (status !== "draft" && status !== "active" && status !== "archived")) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Check the product name, address, description, price, stock and status." }, { status: 400 });
    }

    const result = await client.query(
      "UPDATE products SET name=$1, slug=$2, description=$3, sku=$4, price_minor=$5, stock_quantity=$6, status=$7, updated_at=now() WHERE id=$8 AND store_id=$9 RETURNING id, name, slug, description, sku, price_minor, currency, stock_quantity, status",
      [name, slugResult.slug, description, sku, Math.round(price * 100), stock, status, productId, storeId],
    );
    await client.query(
      "INSERT INTO audit_events (store_id, actor_user_id, action, resource_type, resource_id) VALUES ($1,$2,$3,'product',$4)",
      [storeId, user.id, body.status !== undefined && Object.keys(body).length === 1 ? `product.${status}` : "product.updated", productId],
    );
    await client.query("COMMIT");
    return NextResponse.json({ product: result.rows[0] });
  } catch (error) {
    await client.query("ROLLBACK");
    const pgError = error as { code?: string };
    if (pgError.code === "23505") return NextResponse.json({ error: "That product address or SKU is already in use." }, { status: 409 });
    return NextResponse.json({ error: "Could not update product. Please try again." }, { status: 500 });
  } finally { client.release(); }
}
