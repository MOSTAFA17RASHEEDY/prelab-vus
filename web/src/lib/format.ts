/** "NM_007294.4:c.4909C>T" -> "c.4909C>T" */
export const shortC = (hgvs: string) => hgvs.replace(/^NM_\d+\.\d+:/, "");
export const shortP = (hgvs: string | null) => (hgvs ? hgvs.replace(/^NP_\d+\.\d+:/, "") : null);
export const score = (x: number) => (x >= 0 ? "+" : "−") + Math.abs(x).toFixed(2);
export const dateTime = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toISOString().replace("T", " ").slice(0, 19) + " UTC";
};
