import { NextResponse } from "next/server";
import { verifySignature } from "@/lib/discordBot";
import { answer } from "@/server/discordBot";

/** Discord calls this for each slash command. Public address, but every request must carry Discord's own signature. */
export async function POST(req: Request) {
  const raw = await req.text();
  const key = process.env.DISCORD_PUBLIC_KEY || "";
  if (raw.length > 20_000 || !verifySignature(key, req.headers.get("x-signature-ed25519") ?? "", req.headers.get("x-signature-timestamp") ?? "", raw)) {
    return new NextResponse("invalid request signature", { status: 401 });
  }
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return new NextResponse("bad request", { status: 400 }); }
  return NextResponse.json(await answer(body as Parameters<typeof answer>[0]));
}
