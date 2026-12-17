import { ManageTabs } from "@/components/admin/ManageTabs";
import { requireRole } from "@/server/session";

export default async function ManageLayout({ children }: { children: React.ReactNode }) {
  await requireRole("OWNER");
  return (
    <>
      <ManageTabs area="event" />
      {children}
    </>
  );
}
