import Link from "next/link";
import { ShoppingBag } from "lucide-react";
import { PageHeader } from "@/app/components/ui";
import { requirePagePermission } from "@/server/rbac";
import { getExternalOrders } from "@/app/actions/external-orders";
import { OrdersClient } from "./OrdersClient";

export const metadata = {
  title: "Omnichannel Orders",
};

export default async function OrdersPage() {
  await requirePagePermission("sale.view");
  const orders = await getExternalOrders();

  return (
    <div className="page space-y-6">
      <PageHeader
        eyebrow="Omnichannel & eRetail"
        title="Omnichannel Orders"
        description="Unified incoming orders from WhatsApp, pharmacy APIs, phone reservations, and delivery dispatch."
        actions={
          <Link href="/dashboard/sales/pos" className="btn btn-primary btn-sm">
            <ShoppingBag className="h-4 w-4" /> Open POS Terminal
          </Link>
        }
      />

      <OrdersClient initialOrders={orders} />
    </div>
  );
}
