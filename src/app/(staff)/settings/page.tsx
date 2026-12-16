import { redirect } from "next/navigation";
import { currentSession } from "@/server/session";

/** Old address: settings now live as a tab inside "จัดการ" of the side you work on. */
export default async function Page() {
  const s = await currentSession();
  redirect(s?.area === "EVENT" ? "/event/settings" : "/shop/settings");
}
