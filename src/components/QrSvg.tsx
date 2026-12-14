"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";

/** Draws a QR code as crisp SVG (scales to any size, prints sharply). */
export function QrSvg({ text, className, label }: { text: string; className?: string; label: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    let live = true;
    QRCode.toString(text, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } })
      .then((s) => live && setSvg(s))
      .catch(() => live && setSvg(""));
    return () => { live = false; };
  }, [text]);
  // The markup comes from the qrcode library encoding `text`; it contains no user HTML.
  return <div className={className} role="img" aria-label={label} dangerouslySetInnerHTML={{ __html: svg }} />;
}
