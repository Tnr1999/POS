// Shop receipt, 80 mm paper (72 mm printable = 576 dots), style 2: table number and total on black bars. Shop code only: the booth has its own file.
import { Pen, baseOf, calc, dotsOf, drawItems, loadFonts, moneyFmt, wrapText } from "../common";
import { SAMPLE, type Length } from "../sample";

export async function renderShopReceipt(len: Length): Promise<string> {
  await loadFonts();
  const { name, foot, bills } = SAMPLE.shop;
  const b = bills[len];
  const paper = 80 as const, W = dotsOf(paper), base = baseOf(paper);
  const T = calc(b), f = moneyFmt([T.s, T.d, T.v, T.t]);
  const p = new Pen(W);
  // header: name and bill on the left, the table on a black block on the right
  const tbNum = 8.6 * 8, tbLab = base * 0.95;
  p.font(tbNum, 700);
  const boxW = Math.max(p.width(b.k), 90) + 44, boxH = tbLab * 1.4 + tbNum * 1.15 + 30;
  const top = p.y;
  p.box(W - boxW, top, boxW, boxH, 13, true);
  p.gap(10);
  p.text("โต๊ะ", W - boxW / 2, tbLab, 600, "center", "#fff");
  p.y = top + tbLab * 1.4 + 14;
  p.text(b.k, W - boxW / 2, tbNum, 700, "center", "#fff");
  p.y = top;
  const nPx = base * 1.6;
  p.font(nPx, 700);
  for (const l of wrapText(p.x, name, W - boxW - 20)) { p.text(l, 0, nPx, 700); p.gap(nPx * 1.3); }
  const meta = base * 0.95;
  p.text(`บิล #${b.no}`, 0, meta, 500); p.gap(meta * 1.45);
  p.text(b.at, 0, meta, 500); p.gap(meta * 1.45);
  p.y = Math.max(p.y, top + boxH);
  p.rule(3, 12);
  drawItems(p, b, f, base, { qSuffix: "", qBold: 700, nameWeight: 600 });
  p.dash();
  const row = (l: string, r: string, px = base, w = 500) => { p.text(l, 0, px, w); p.text(r, W, px, w, "right"); p.gap(px * 1.45); };
  if (T.d || T.v) {
    row("รวม", f(T.s));
    if (T.d) row("ส่วนลด", "-" + f(T.d));
    if (T.v) row(`ค่าบริการ ${(b.svc ?? 0) / 100}%`, f(T.v));
  }
  // total on a black bar
  const L = f(T.t).length, tmm = (L <= 5 ? 8.6 : L <= 7 ? 7.2 : L <= 8 ? 5.9 : 4.9) * 1.12, tpx = tmm * 8, lab = base * 1.22;
  const barH = Math.max(tpx, lab) * 1.2 + 24;
  p.gap(8);
  p.box(0, p.y, W, barH, 13, true);
  const mid = p.y + barH / 2;
  p.y = mid - lab * 0.55;
  p.text("ยอดสุทธิ", 18, lab, 700, "left", "#fff");
  p.y = mid - tpx * 0.55;
  p.text(f(T.t), W - 18, tpx, 700, "right", "#fff");
  p.y = mid + barH / 2 + 12;
  const cash = b.pay.find((x) => x[0] === "เงินสด");
  if (b.pay.length > 1) [...b.pay].sort((x, y) => Number(x[0] === "เงินสด") - Number(y[0] === "เงินสด")).forEach((x) => row(x[0] === "โอน" ? "โอนเงิน" : x[0], f(Math.round((x[1] ?? 0) * 100))));
  else if (!cash) row("โอนเงิน", f(T.t));
  if (cash && b.got) {
    row(b.pay.length > 1 ? "รับเงินสดมา" : "รับเงินสด", f(Math.round(b.got * 100)));
    const chg = b.got - (cash[1] ?? 0);
    if (chg) row("เงินทอน", f(Math.round(chg * 100)), base * 1.22, 700);
  }
  p.gap(12);
  p.text(foot, 0, base, 600);
  p.gap(base * 1.5);
  return await p.finish();
}
