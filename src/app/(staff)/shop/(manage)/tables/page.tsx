import type { Metadata } from "next";
import { ManageActions } from "@/components/admin/ManageActions";
import { AddTable, TablesBoard } from "@/app/(staff)/_admin/tables/TableForms";
import { IconTable } from "@/components/icons";
import { listTables } from "@/server/catalog";
import { requireRole } from "@/server/session";
import { EmptyState, PageContainer } from "@/components/ui";

export const metadata: Metadata = { title: "โต๊ะ" };
export const dynamic = "force-dynamic";

/** The tables of the restaurant: names only. Each table's QR is made when staff open the table (floor plan), printed at the counter, and dies when the table closes. */
export default async function TablesAdmin() {
  await requireRole("OWNER");
  const tables = await listTables();
  return (
    <PageContainer width="wide">
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="mr-auto min-w-0 text-ink-soft">QR ของลูกค้าออกใหม่ทุกครั้งที่พนักงานเปิดโต๊ะ ปิดโต๊ะแล้วใบนั้นใช้ไม่ได้</p>
        <ManageActions><AddTable /></ManageActions>
      </div>
      {tables.length === 0 ? <EmptyState icon={<IconTable />} title="ยังไม่มีโต๊ะ" hint="กด “เพิ่มโต๊ะ” เพื่อเริ่ม" /> : <TablesBoard tables={tables} />}
    </PageContainer>
  );
}
