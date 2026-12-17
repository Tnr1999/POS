import { NowSeed } from "@/lib/useNow";
import { serverNow } from "@/server/clock";
import { ToastProvider } from "@/components/Toast";
import { requireRole } from "@/server/session";

/** Auth + toasts for every staff screen. Each area (shop / event / settings) adds its own shell. */
export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  await requireRole("STAFF");
  return <NowSeed at={serverNow()}><ToastProvider>{children}</ToastProvider></NowSeed>;
}
