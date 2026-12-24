import type { Metadata } from "next";
import { vapidPublicKey } from "@/server/push";
import { kitchenData, liveVersion } from "@/server/live";
import { KitchenBoard } from "./KitchenBoard";

export const metadata: Metadata = { title: "ครัว" };
export const dynamic = "force-dynamic";

export default async function KitchenPage() {
  const [v, data] = await Promise.all([liveVersion(), kitchenData()]);
  return <KitchenBoard initial={{ v, ...data }} pushKey={vapidPublicKey()} />;
}
