import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { boothData, boothVersion } from "@/server/booth";
import { getShop } from "@/server/shop";
import { tillIdentity } from "@/server/who";
import { BoothPos } from "./BoothPos";

export const metadata: Metadata = { title: "ขายหน้าบูธ" };
export const dynamic = "force-dynamic";

export default async function BoothPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [v, data, shop, identity] = await Promise.all([boothVersion(id), boothData(id), getShop(), tillIdentity()]);
  if (!data || !data.booth.active) notFound();
  return (
    <BoothPos
      initial={{ v, ...data }}
      shop={{ serviceBp: shop.serviceBp, promptPayId: shop.promptPayId }}
      identity={identity}
    />
  );
}
