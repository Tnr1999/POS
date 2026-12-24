/** The access dropdown posts "ROLE:AREA" in one field (what the person sees is what is saved). The old two-field form still works. */
export function accessOf(get: (k: string) => string): { role: string; area: string } {
  const a = get("access");
  if (a.includes(":")) { const [role, area] = a.split(":"); return { role, area }; }
  return { role: get("role"), area: get("area") };
}
