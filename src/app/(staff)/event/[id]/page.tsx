import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { boothData, boothVersion } from "@/server/booth";
import { getShop } from "@/server/shop";
import { currentWho } from "@/server/who";
import { deviceNumbers } from "@/server/staff";
import { BoothPos } from "./BoothPos";

export const metadata: Metadata = { title: "ขายหน้าบูธ" };
export const dynamic = "force-dynamic";

export default async function BoothPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [v, data, shop, who] = await Promise.all([boothVersion(id), boothData(id), getShop(), currentWho()]);
  const numbers = await deviceNumbers(who?.id ?? null);
  if (!data || !data.booth.active) notFound();
  return (
    <BoothPos
      initial={{ v, ...data }}
      shop={{ serviceBp: shop.serviceBp, promptPayId: shop.promptPayId }}
      sellerName={who?.name ?? null}
      staffDeviceNo={numbers.mine}
      takenDeviceNos={numbers.taken}
    />
  );
}
