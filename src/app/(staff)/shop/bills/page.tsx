import { redirect } from "next/navigation";

/** The bills page became the floor plan on /shop. */
export default function BillsRedirect(): never {
  redirect("/shop");
}
