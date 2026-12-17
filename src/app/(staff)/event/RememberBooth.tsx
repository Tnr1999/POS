"use client";

import { useEffect } from "react";
import { rememberBooth } from "@/lib/lastBooth";

/** Viewing a booth's summary also makes it this device's booth, so "ขาย" in the nav comes back to the same one. */
export function RememberBooth({ id, name }: { id: string; name: string }) {
  useEffect(() => { rememberBooth({ id, name }); }, [id, name]);
  return null;
}
