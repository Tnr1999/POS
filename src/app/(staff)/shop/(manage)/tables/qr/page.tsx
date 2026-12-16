import { redirect } from "next/navigation";

/** Printing all QR codes is now a view of the tables page. */
export default function Page() {
  redirect("/shop/tables?view=print");
}
