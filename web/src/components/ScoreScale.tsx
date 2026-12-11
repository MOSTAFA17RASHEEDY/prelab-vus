// One number line in lab units (SGE function score). Shows the three class
// bands (cut-offs from the MaveDB record, served by /api/meta), the PREDICTED
// range as a dashed bracket, and, after the reveal, the lab score as a solid
// marker. Optional dots: the real lab scores of similar TRAINING variants
// (the data the prediction was built from), stacked like a dot plot.
// Numeric axes stay left-to-right in Arabic too.

import { useEffect, useRef, useState } from "react";

import { score as fmtScore } from "../lib/format";
import { useI18n } from "../lib/i18n";
import type { Meta, SgeClass } from "../lib/types";

const CLASS_VAR: Record<SgeClass, string> = { FUNC: "var(--color-class-func)", INT: "var(--color-class-int)", LOF: "var(--color-class-lof)" };

/** Lab class of a score under the MaveDB cut-offs served by /api/meta. */
export function classOf(x: number, meta: Meta): SgeClass {
  for (const c of meta.sgeClasses.classes) {
    const loOk = c.lo === null || (c.lo_incl ? x >= c.lo : x > c.lo);
    const hiOk = c.hi === null || (c.hi_incl ? x <= c.hi : x < c.hi);
    if (loOk && hiOk) return c.code;
  }
  return "FUNC";
}

const DOT = 5; // dot diameter + gap, px

export function ScoreScale({
  meta,
  interval,
  lab,
  dots,
}: {
  meta: Meta;
  interval: [number, number] | null;
  lab?: { score: number; cls: SgeClass } | null;
  dots?: { s: number; c: SgeClass }[] | null;
}) {
  const { s } = useI18n();
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(720);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(320, Math.round(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const values = [...meta.publicScoreRange, ...(interval ?? []), ...(lab ? [lab.score] : [])];
  const lo = Math.floor(Math.min(...values) * 2) / 2;
  const hi = Math.ceil(Math.max(...values) * 2) / 2;
  const padL = 16;
  const padR = 16;
  const x = (v: number) => padL + ((v - lo) / (hi - lo)) * (w - padL - padR);
  const inv = (px: number) => lo + ((px - padL) / (w - padL - padR)) * (hi - lo);

  // Dot plot: snap each score to a DOT-wide column and stack upwards from the axis.
  const stacks = new Map<number, number>();
  const placed = (dots ?? []).map((d) => {
    const col = Math.round((x(d.s) - padL) / DOT);
    const k = stacks.get(col) ?? 0;
    stacks.set(col, k + 1);
    return { ...d, cx: padL + col * DOT, k };
  });
  const maxStack = Math.max(0, ...stacks.values());

  const bandTop = 34;
  const bandH = Math.max(64, dots?.length ? maxStack * DOT + 30 : 0);
  const axisY = bandTop + bandH;
  const H = axisY + 52;
  const cuts = meta.sgeClasses.classes.flatMap((c) => [c.lo, c.hi]).filter((v): v is number => v !== null);
  const uniqueCuts = [...new Set(cuts)].sort((a, b) => a - b);
  const ticks: number[] = [];
  for (let t = Math.ceil(lo); t <= hi; t++) ticks.push(t);

  return (
    <figure dir="ltr" className="m-0">
      <div ref={wrap} className="relative w-full">
        <svg
          width={w}
          height={H}
          role="img"
          aria-label={`SGE score scale from ${lo} to ${hi}.`}
          className="block select-none"
          onMouseMove={(e) => {
            const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
            const v = inv(e.clientX - r.left);
            setHover(v >= lo && v <= hi ? v : null);
          }}
          onMouseLeave={() => setHover(null)}
        >
          {/* class bands: light tints, labels in ink */}
          {meta.sgeClasses.classes.map((c) => {
            const a = x(Math.max(lo, c.lo ?? lo));
            const b = x(Math.min(hi, c.hi ?? hi));
            const label = b - a > 96 ? s.labels.classes[c.code] : c.code;
            // A band too narrow for its label (INT on a phone) keeps only its
            // tint: the legend and the cut-off values still name it.
            const fits = b - a >= 46;
            return (
              <g key={c.code}>
                <rect x={a} y={bandTop} width={Math.max(0, b - a)} height={bandH} fill={CLASS_VAR[c.code]} opacity={0.09} />
                {fits && <rect x={a + 6} y={bandTop + 8} width={8} height={8} fill={CLASS_VAR[c.code]} />}
                {fits && (
                  <text x={a + 18} y={bandTop + 16} className="fill-ink font-sans text-[11px] font-semibold uppercase">
                    {label}
                  </text>
                )}
              </g>
            );
          })}
          {/* cut-offs */}
          {uniqueCuts.map((c, i) => {
            // Two cut-offs closer than one label width: push the labels apart
            // (left one ends at its line, right one starts at its line).
            const near = (j: number) => j >= 0 && j < uniqueCuts.length && Math.abs(x(uniqueCuts[j]!) - x(c)) < 44;
            const anchor = near(i + 1) ? "end" : near(i - 1) ? "start" : "middle";
            const dx = anchor === "end" ? -2 : anchor === "start" ? 2 : 0;
            return (
              <g key={c}>
                <line x1={x(c)} x2={x(c)} y1={bandTop} y2={axisY + 5} stroke="var(--color-ink-muted)" strokeWidth={1} />
                <text x={x(c) + dx} y={axisY + 30} textAnchor={anchor} className="fill-ink-muted font-mono text-[10px]">
                  {c}
                </text>
              </g>
            );
          })}
          {/* axis */}
          <line x1={padL} x2={w - padR} y1={axisY} y2={axisY} stroke="var(--color-hairline-strong)" />
          {ticks.map((t) => (
            <g key={t}>
              <line x1={x(t)} x2={x(t)} y1={axisY} y2={axisY + 4} stroke="var(--color-hairline-strong)" />
              <text x={x(t)} y={axisY + 16} textAnchor="middle" className="fill-ink-muted font-mono text-[10px]">
                {t === 0 ? "0" : fmtScore(t).replace(".00", "")}
              </text>
            </g>
          ))}
          {/* similar training variants: one dot each, class colour, surface ring */}
          {placed.map((d, i) => (
            <circle key={i} cx={d.cx} cy={axisY - 4 - d.k * DOT} r={2.25} fill={CLASS_VAR[d.c]} stroke="var(--color-surface)" strokeWidth={0.75} />
          ))}
          {/* PREDICTED range: dashed ochre bracket (full height when it frames the dots) */}
          {interval && (
            <g>
              <rect
                x={x(interval[0])}
                y={dots?.length ? bandTop + 24 : bandTop + 26}
                width={Math.max(2, x(interval[1]) - x(interval[0]))}
                height={dots?.length ? bandH - 24 : 22}
                fill="var(--color-attention)"
                fillOpacity={dots?.length ? 0.06 : 0.14}
                stroke="var(--color-attention)"
                strokeDasharray="4 3"
              />
              <text x={x(interval[0])} y={bandTop - 8} className="fill-attention-ink font-mono text-[10px] font-semibold">
                PREDICTED {fmtScore(interval[0])} … {fmtScore(interval[1])}
              </text>
              <line x1={x(interval[0])} x2={x(interval[0])} y1={bandTop - 4} y2={bandTop + 26} stroke="var(--color-attention)" strokeDasharray="2 2" />
            </g>
          )}
          {/* lab score: solid marker with a surface ring */}
          {lab && (
            <g>
              <line x1={x(lab.score)} x2={x(lab.score)} y1={bandTop + 2} y2={axisY} stroke="var(--color-ink)" strokeWidth={2} />
              <rect x={x(lab.score) - 6} y={bandTop + 31} width={12} height={12} fill="var(--color-ink)" stroke="var(--color-surface)" strokeWidth={2} transform={`rotate(45 ${x(lab.score)} ${bandTop + 37})`} />
              <text x={x(lab.score)} y={H - 4} textAnchor="middle" className="fill-ink font-mono text-[11px] font-semibold">
                LAB {fmtScore(lab.score)}
              </text>
            </g>
          )}
          {/* hover crosshair */}
          {hover !== null && (
            <line x1={x(hover)} x2={x(hover)} y1={bandTop} y2={axisY} stroke="var(--color-ink)" strokeOpacity={0.35} />
          )}
        </svg>
        {hover !== null && (
          <div
            className="pointer-events-none absolute top-0 border border-ink bg-surface px-2 py-1 font-mono text-code-sm whitespace-nowrap text-ink"
            style={{ left: Math.min(Math.max(0, x(hover) - 60), w - 150) }}
          >
            {fmtScore(hover)} · {classOf(hover, meta)}
          </div>
        )}
      </div>
      <figcaption className="mt-1 flex flex-wrap justify-between gap-2 font-sans text-label-md text-ink-muted">
        <span>← loss of function</span>
        <span>{meta.sgeClasses.scale}. Cut-offs: Findlay et al. 2018 via MaveDB.</span>
      </figcaption>
    </figure>
  );
}
