import { redirect } from "next/navigation";
import { currentRole } from "@/server/session";

export default async function Home() {
  redirect((await currentRole()) ? "/pos" : "/login");
}
