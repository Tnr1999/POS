// Star PassPRNT URL scheme (https://www.star-m.jp): the bill goes as one picture inside an html page, so it also prints with no internet.
export type PassPrntOpts = { png: string; paper: 58 | 80; back?: string; cut: "tearbar" | "partial" };

export function buildPassPrntUrl({ png, paper, back, cut }: PassPrntOpts): string {
  const w = paper === 58 ? 384 : 576;
  const html = `<html><body style="margin:0;padding:0"><img src="${png}" width="${w}" style="display:block;width:${w}px"></body></html>`;
  const q = [`size=${w}`, "popup=disable", `cut=${cut}`, `html=${encodeURIComponent(html)}`];
  if (back) q.push(`back=${encodeURIComponent(back)}`);
  return `starpassprnt://v1/print/nopreview?${q.join("&")}`;
}
