/**
 * Thai PromptPay QR payload (EMVCo merchant-presented, Thai QR Payment).
 * Pure functions - the QR image itself is drawn by the caller.
 */

/** CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF) as 4 upper-case hex digits. */
export function crc16(text: string): string {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i++) {
    crc ^= text.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function tlv(tag: string, value: string): string {
  return tag + String(value.length).padStart(2, "0") + value;
}

/** Digits only; a mobile number (0XXXXXXXXX) or a 13-digit citizen/tax id. */
export function normalizePromptPayId(raw: string): { kind: "phone" | "id"; value: string } | null {
  const digits = raw.replace(/\D/g, "");
  if (/^0\d{9}$/.test(digits)) return { kind: "phone", value: "0066" + digits.slice(1) };
  if (/^66\d{9}$/.test(digits)) return { kind: "phone", value: "00" + digits };
  if (/^\d{13}$/.test(digits)) return { kind: "id", value: digits };
  return null;
}

/**
 * @param amountSatang omit for a "pay any amount" QR
 * @returns the string to encode into a QR code, or null if the id is invalid
 */
export function promptPayPayload(rawId: string, amountSatang?: number): string | null {
  const id = normalizePromptPayId(rawId);
  if (!id) return null;
  const withAmount = amountSatang !== undefined && amountSatang > 0;

  const merchant = tlv("00", "A000000677010111") + tlv(id.kind === "phone" ? "01" : "02", id.value);
  const body =
    tlv("00", "01") +
    tlv("01", withAmount ? "12" : "11") +
    tlv("29", merchant) +
    tlv("53", "764") +
    (withAmount ? tlv("54", (amountSatang! / 100).toFixed(2)) : "") +
    tlv("58", "TH") +
    "6304";
  return body + crc16(body);
}
