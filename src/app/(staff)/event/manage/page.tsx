import { redirect } from "next/navigation";

/** There is no hub any more: "จัดการ" opens its first tab. */
export default function Page() {
  redirect("/event/menu");
}
