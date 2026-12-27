import { redirect } from "next/navigation";

/** The permanent printed QR sheet is gone: QR slips are made when a table is opened. */
export default function Page() {
  redirect("/shop/tables");
}
