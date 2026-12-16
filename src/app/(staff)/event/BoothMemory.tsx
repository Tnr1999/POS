"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useLastBooth } from "@/lib/lastBooth";

/**
 * This device remembers the booth it sold at last. Opening "ขาย" goes straight back to it; the picker
 * (reached with "เปลี่ยน") instead offers a one-tap "continue at booth X" banner.
 */
export function BoothMemory({ active, auto }: { active: { id: string; name: string }[]; auto: boolean }) {
  const router = useRouter();
  const last = useLastBooth();
  const known = last && active.some((b) => b.id === last.id) ? last : null;
  const knownId = known?.id;

  useEffect(() => { if (auto && knownId) router.replace(`/event/${knownId}`); }, [auto, knownId, router]);

  if (!known || auto) return null;
  return (
    <div className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-slip px-4 py-3" role="status">
      <p className="mr-auto text-ink-soft">เครื่องนี้จำบูธล่าสุดไว้: <strong className="text-ink">{known.name}</strong></p>
      <Link href={`/event/${known.id}`} className="btn btn-brand btn-sm">เข้า {known.name} ต่อ</Link>
    </div>
  );
}
