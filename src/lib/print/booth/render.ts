// Booth receipt, 58 mm paper (48 mm printable = 384 dots), style 1: the queue number first. Booth code only: the shop has its own file.
import { Pen, baseOf, calc, dotsOf, drawItems, loadFonts, moneyFmt, wrapText } from "../common";
import type { Bill } from "../common";
import { SAMPLE, type Length } from "../sample";

export async function renderBoothReceipt(len: Length): Promise<string> {
  const { name, foot, bills } = SAMPLE.booth;
  return renderBoothBill(bills[len], name, foot);
}

/** Draws one booth bill (real or sample) as a 1-bit PNG data URL, 384 dots wide. */
export async function renderBoothBill(b: Bill, name: string, foot: string): Promise<string> {
  await loadFonts();
  const paper = 58 as const, W = dotsOf(paper), base = baseOf(paper);
  const T = calc(b), f = moneyFmt([T.s, T.d, T.v, T.t]);
  const p = new Pen(W);
  // name
  p.font(base * 1.45, 700);
  for (const l of wrapText(p.x, name, W)) { p.text(l, 0, base * 1.45, 700); p.gap(base * 1.45 * 1.3); }
  // queue number in a box: the biggest thing on the paper
  const K = b.k.length, qmm = K <= 3 ? 19 : K === 4 ? 16.5 : 13.6, qpx = qmm * 8;
  const boxTop = p.y + 14, small = base * 1.05;
  const boxH = small * 1.5 + qpx * 1.1 + 26;
  p.box(0, boxTop, W, boxH, 19, false, 6);
  p.y = boxTop + 12;
  p.text("คิวของคุณ", W / 2, small, 600, "center");
  p.gap(small * 1.5);
  p.text(b.k, W / 2, qpx, 700, "center");
  p.y = boxTop + boxH + 12;
  // when / bill number
  const meta = base * 0.93;
  p.text(b.at, 0, meta, 500);
  p.text(b.off ? "รอเลขที่บิล" : `บิล #${b.no}`, W, meta, 500, "right");
  p.gap(meta * 1.45);
  if (b.off) { // sold with no signal: the number is this device's own, the real one comes when it is sent
    const t = base * 0.95, h = t * 2.1;
    p.box(0, p.y, W, h, 8, false, 3);
    p.y += t * 0.5;
    p.text("ขายตอนไม่มีเน็ต", W / 2, t, 700, "center");
    p.y += h - t * 0.5 + 10;
  }
  p.dash();
  drawItems(p, b, f, base, { qSuffix: "×", qBold: 700, nameWeight: 600 });
  if (T.d || T.v) {
    p.dash();
    const row = (l: string, r: string) => { p.text(l, 0, base, 500); p.text(r, W, base, 500, "right"); p.gap(base * 1.45); };
    row("รวม", f(T.s));
    if (T.d) row("ส่วนลด", "-" + f(T.d));
    if (T.v) row(`ค่าบริการ ${(b.svc ?? b.svcBp ?? 0) / 100}%`, f(T.v));
  }
  // total: the amount shrinks with its length, never wraps
  const L = f(T.t).length, tmm = L <= 5 ? 8.6 : L <= 7 ? 7.2 : L <= 8 ? 5.9 : 4.9, tpx = tmm * 8;
  p.gap(10);
  p.x.fillRect(0, p.y, W, 6);
  p.gap(16);
  p.text(f(T.t), W, tpx, 700, "right");
  p.gap(tpx * 0.55 - base * 1.25 * 0.55); // the label sits on the same line as the amount, not above it
  p.text("ยอดสุทธิ", 0, base * 1.25, 700);
  p.gap(-(tpx * 0.55 - base * 1.25 * 0.55));
  p.gap(Math.max(tpx, base * 1.25) * 1.3);
  // payment
  const cash = b.pay.find((x) => x[0] === "เงินสด");
  const row = (l: string, r: string, px = base, w = 500) => { p.text(l, 0, px, w); p.text(r, W, px, w, "right"); p.gap(px * 1.45); };
  p.gap(6);
  if (b.pay.length > 1) [...b.pay].sort((x, y) => Number(x[0] === "เงินสด") - Number(y[0] === "เงินสด")).forEach((x) => row(x[0] === "โอน" ? "โอนเงิน" : x[0], f(Math.round((x[1] ?? 0) * 100))));
  else if (!cash) row("โอนเงิน", f(T.t));
  if (cash && b.got) {
    row(b.pay.length > 1 ? "รับเงินสดมา" : "รับเงินสด", f(Math.round(b.got * 100)));
    const chg = b.got - (cash[1] ?? 0);
    if (chg) row("เงินทอน", f(Math.round(chg * 100)), base * 1.22, 700);
  }
  p.gap(12);
  p.text(foot, W / 2, base, 600, "center");
  p.gap(base * 1.5);
  return await p.finish();
}
