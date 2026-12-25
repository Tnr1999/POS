import type { SVGProps } from "react";

/** A small hand-set icon family: 24px grid, 1.6 stroke, round joins. */
function Svg({ children, ...p }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>
      {children}
    </svg>
  );
}
type P = SVGProps<SVGSVGElement>;

export const IconBoard = (p: P) => <Svg {...p}><rect x="3.5" y="4" width="7" height="9" rx="1"/><rect x="13.5" y="4" width="7" height="5" rx="1"/><rect x="13.5" y="12" width="7" height="8" rx="1"/><rect x="3.5" y="16" width="7" height="4" rx="1"/></Svg>;
export const IconPot = (p: P) => <Svg {...p}><path d="M4 11h16v5a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-5Z"/><path d="M2.5 11h19M9 7c0-1.5 1.2-1.5 1.2-3M14 7c0-1.5 1.2-1.5 1.2-3"/></Svg>;
export const IconChart = (p: P) => <Svg {...p}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></Svg>;
export const IconMenu = (p: P) => <Svg {...p}><path d="M5 5h14M5 12h14M5 19h9"/></Svg>;
export const IconTable = (p: P) => <Svg {...p}><path d="M3 9h18M6 9v10M18 9v10M5 5h14l1 4H4l1-4Z"/></Svg>;
export const IconBox = (p: P) => <Svg {...p}><path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5v-9Z"/><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9"/></Svg>;
export const IconGear = (p: P) => <Svg {...p}><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></Svg>;
export const IconChevronLeft = (p: P) => <Svg {...p}><path d="m15 5-7 7 7 7"/></Svg>;
export const IconChevronRight = (p: P) => <Svg {...p}><path d="m9 5 7 7-7 7"/></Svg>;
export const IconStore = (p: P) => <Svg {...p}><path d="M4 9l1.5-5h13L20 9M4 9v11h16V9M4 9c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3M10 20v-5h4v5"/></Svg>;
export const IconUser = (p: P) => <Svg {...p}><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/></Svg>;
export const IconImage = (p: P) => <Svg {...p}><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="m4.5 18 5-5 3.5 3.5 2.5-2.5 4 4"/></Svg>;
export const IconList = (p: P) => <Svg {...p}><path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.5" cy="6.5" r=".8"/><circle cx="4.5" cy="12" r=".8"/><circle cx="4.5" cy="17.5" r=".8"/></Svg>;
export const IconPlus = (p: P) => <Svg {...p}><path d="M12 5v14M5 12h14"/></Svg>;
export const IconEdit = (p: P) => <Svg {...p}><path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17v3zM14 7l3 3"/></Svg>;
export const IconMinus = (p: P) => <Svg {...p}><path d="M5 12h14"/></Svg>;
export const IconClose = (p: P) => <Svg {...p}><path d="M6 6l12 12M18 6 6 18"/></Svg>;
export const IconClock = (p: P) => <Svg {...p}><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></Svg>;
export const IconReport = (p: P) => <Svg {...p}><rect x="3.5" y="3.5" width="17" height="17" rx="2.5"/><path d="M8 16v-4M12 16V8M16 16v-6"/></Svg>;
export const IconCheck = (p: P) => <Svg {...p}><path d="m5 12.5 4.5 4.5L19 7.5"/></Svg>;
export const IconPrint = (p: P) => <Svg {...p}><path d="M7 9V3.5h10V9M7 17H4.5v-6.5h15V17H17"/><rect x="7" y="14" width="10" height="6.5"/></Svg>;
export const IconUndo = (p: P) => <Svg {...p}><path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></Svg>;
export const IconBag = (p: P) => <Svg {...p}><path d="M5 8h14l-1 12H6L5 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></Svg>;
export const IconLogout = (p: P) => <Svg {...p}><path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/></Svg>;
export const IconWifiOff = (p: P) => <Svg {...p}><path d="M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 12.5a10 10 0 0 1 3-2M12 20h.01M19 12.5a10 10 0 0 0-8-2.8"/></Svg>;
export const IconSound = (p: P) => <Svg {...p}><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/></Svg>;
export const IconSoundOff = (p: P) => <Svg {...p}><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/></Svg>;
export const IconQr = (p: P) => <Svg {...p}><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h3v3M20 14v.01M14 20h3M20 17v3"/></Svg>;

/**
 * Item status as a filling plate, so state never depends on colour alone:
 * empty = waiting, half = cooking, tick = ready to carry out, full = served.
 */
export function StatusMark({ status, size = 20 }: { status: "PENDING" | "PREPARING" | "READY" | "SERVED" | "CANCELLED"; size?: number }) {
  const color = status === "SERVED" ? "var(--color-herb)" : status === "READY" ? "var(--color-sun)" : status === "PREPARING" ? "var(--color-mustard)" : "var(--color-ink-faint)";
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} aria-hidden="true" style={{ color }}>
      <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeWidth="1.8" />
      {status === "PREPARING" && <path d="M10 2a8 8 0 0 1 0 16Z" fill="currentColor" />}
      {status === "READY" && <path d="M6.5 10.5l2.5 2.5 4.5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />}
      {status === "SERVED" && <circle cx="10" cy="10" r="5" fill="currentColor" />}
      {status === "CANCELLED" && <path d="M5 5l10 10" stroke="currentColor" strokeWidth="1.8" />}
    </svg>
  );
}

export const STATION_TEXT = { KITCHEN: "ครัวอาหาร", BAR: "บาร์น้ำ" } as const;
export const STATUS_TEXT = { PENDING: "รอทำ", PREPARING: "กำลังทำ", READY: "รอเสิร์ฟ", SERVED: "เสิร์ฟแล้ว", CANCELLED: "ยกเลิก" } as const;
export const IconSearch = (p: P) => <Svg {...p}><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></Svg>;
export const IconSwap = (p: P) => <Svg {...p}><path d="M6 8h12l-3.5-3.5M18 16H6l3.5 3.5"/></Svg>;
export const IconReceipt = (p: P) => <Svg {...p}><path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z"/><path d="M9 8h6M9 12h6"/></Svg>;
export const IconTent = (p: P) => <Svg {...p}><path d="M2.5 20 12 5l9.5 15M12 5V3M9 20l3-6 3 6M2.5 20h19"/></Svg>;
export const IconSliders = (p: P) => <Svg {...p}><path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4"/></Svg>;
export const IconArrowRight = (p: P) => <Svg {...p}><path d="M5 12h14M13 6l6 6-6 6"/></Svg>;

/* ---- food: stand in for a dish / category when there is no photo ---- */
export const IconRiceBowl = (p: P) => <Svg {...p}><path d="M3.5 12.5h17a8.5 8 0 0 1-17 0Z"/><path d="M7 12.5a5 4.5 0 0 1 10 0M9.5 20.5h5"/></Svg>;
export const IconNoodle = (p: P) => <Svg {...p}><path d="M3.5 13h17a8.5 7.5 0 0 1-17 0Z"/><path d="M8 13c0-3.2 1.6-3.2 1.6-6.4M12 13c0-3.2 1.6-3.2 1.6-6.4M16 13c0-3.2 1.6-3.2 1.6-6.4M9.5 20.5h5"/></Svg>;
export const IconCup = (p: P) => <Svg {...p}><path d="M6 8h12l-1.2 11.2a1.6 1.6 0 0 1-1.6 1.3H8.8a1.6 1.6 0 0 1-1.6-1.3L6 8Z"/><path d="M5 8h14M13 8l1.6-4.5H17.5"/></Svg>;
export const IconDessert = (p: P) => <Svg {...p}><path d="M7.5 11h9L12 21l-4.5-10Z"/><path d="M7.5 11a4.5 4.5 0 1 1 9 0M10 14l2 4"/></Svg>;
export const IconAll = (p: P) => <Svg {...p}><rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/></Svg>;
export const IconMore = (p: P) => <Svg {...p}><path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3"/></Svg>;
export const IconCalendar = (p: P) => <Svg {...p}><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></Svg>;
export const IconCamera = (p: P) => <Svg {...p}><path d="M4 8.5h3l1.5-2.5h7L17 8.5h3V19H4V8.5Z"/><circle cx="12" cy="13.5" r="3.5"/></Svg>;
export const IconWarn = (p: P) => <Svg {...p}><path d="M12 4 3 19.5h18L12 4Z"/><path d="M12 10v4.5M12 17.2h.01"/></Svg>;
