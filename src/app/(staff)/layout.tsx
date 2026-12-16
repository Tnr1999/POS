import { ToastProvider } from "@/components/Toast";
import { requireRole } from "@/server/session";
import { getShop } from "@/server/shop";
import { StaffShell } from "./StaffShell";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const role = await requireRole("STAFF");
  const shop = await getShop();
  return (
    <ToastProvider>
      <StaffShell role={role} shopName={shop.name}>{children}</StaffShell>
    </ToastProvider>
  );
}
