import { db, schema } from "@/server/db";
import { and, asc, eq } from "drizzle-orm";
import { requirePagePermission } from "@/server/rbac";
import { listWholesaleChallansAction } from "@/app/actions/phase-c";
import { WholesaleClient } from "./WholesaleClient";

export const dynamic = "force-dynamic";

export default async function WholesalePage() {
  const ctx = await requirePagePermission("sale.view");

  const [initialCustomers, initialChallans] = await Promise.all([
    db
      .select({
        id: schema.customers.id,
        name: schema.customers.name,
        gstin: schema.customers.gstin,
        phone: schema.customers.phone,
      })
      .from(schema.customers)
      .where(and(eq(schema.customers.tenantId, ctx.tenantId), eq(schema.customers.isActive, true)))
      .orderBy(asc(schema.customers.name))
      .limit(200),
    listWholesaleChallansAction(),
  ]);

  return (
    <WholesaleClient
      initialCustomers={initialCustomers}
      initialChallans={initialChallans}
      canCreate={ctx.permissions.has("sale.create")}
    />
  );
}
