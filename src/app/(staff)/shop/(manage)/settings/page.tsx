import type { Metadata } from "next";
import { SettingsView } from "@/components/admin/SettingsView";

export const metadata: Metadata = { title: "ตั้งค่า" };
export const dynamic = "force-dynamic";

export default function Page() {
  return <SettingsView />;
}
