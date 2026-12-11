// The fitted missense model as a picture: P(class | AlphaMissense score) for
// the three lab classes, with this variant's score marked and the score bin of
// its "similar variants" shaded. Lines are named at their right ends (3 series,
// so no separate legend). Axes stay left-to-right in Arabic too.

import { useEffect, useRef, useState } from "react";

import { useI18n } from "../lib/i18n";
import type { ExperimentRun, SgeClass } from "../lib/types";

const CLASS_VAR: Record<SgeClass, string> = { FUNC: "var(--color-class-func)", INT: "var(--color-class-int)", LOF: "var(--color-class-lof)" };
const ORDER: SgeClass[] = ["FUNC", "INT", "LOF"];

export function ModelCurve({ curve, am, bin }: { curve: NonNullable<ExperimentRun["curve"]>; am: number; bin: [number, number] | null }) {
  const { s, pct } = useI18n();
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(300, Math.round(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const padL = 40;
  const padR = 118; // room for the line names
  const padT = 14;
  const H = 210;
  const plotH = H - padT - 34;
  const x = (v: number) => padL + v * (w - padL - padR);
  const y = (p: number) => padT + (1 - p) * plotH;
  const path = (c: SgeClass) => curve.am.map((a, i) => `${i ? "L" : "M"}${x(a).toFixed(1)},${y(curve[c][i]!).toFixed(1)}`).join("");
  const at = (v: number, c: SgeClass) => curve[c][Math.round(v * 100)]!;

  // End labels: keep them at least 14px apart.
  const ends = ORDER.map((c) => ({ c, y: y(curve[c][100]!) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i]!.y - ends[i - 1]!.y < 14) ends[i]!.y = ends[i - 1]!.y + 14;

  const hv = hover ?? null;
  return (
    <figure dir="ltr" className="m-0">
      <div ref={wrap} className="relative w-full">
        <svg
          width={w}
          height={H}
          role="img"
          aria-label={`Model curve. At AlphaMissense ${am}: ${ORDER.map((c) => `${c} ${pct(at(am, c))}`).join(", ")}.`}
          className="block select-none"
          onMouseMove={(e) => {
            const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
            const v = (e.clientX - r.left - padL) / (w - padL - padR);
            setHover(v >= 0 && v <= 1 ? Math.round(v * 100) / 100 : null);
          }}
          onMouseLeave={() => setHover(null)}
        >
          {/* similar-variant bin */}
          {bin && <rect x={x(bin[0])} y={padT} width={Math.max(2, x(bin[1]) - x(bin[0]))} height={plotH} fill="var(--color-ink)" opacity={0.05} />}
          {/* grid + axes */}
          {[0, 0.5, 1].map((p) => (
            <g key={p}>
              <line x1={padL} x2={w - padR} y1={y(p)} y2={y(p)} stroke="var(--color-hairline)" />
              <text x={padL - 6} y={y(p) + 3} textAnchor="end" className="fill-ink-muted font-mono text-[10px]">
                {p * 100}%
              </text>
            </g>
          ))}
          {[0, 0.25, 0.5, 0.75, 1].map((t) => (
            <text key={t} x={x(t)} y={padT + plotH + 16} textAnchor="middle" className="fill-ink-muted font-mono text-[10px]">
              {t}
            </text>
          ))}
          <text x={(padL + w - padR) / 2} y={H - 2} textAnchor="middle" className="fill-ink-muted font-sans text-[11px]">
            {s.run.curveX}
          </text>
          {/* the three probability lines */}
          {ORDER.map((c) => (
            <path key={c} d={path(c)} fill="none" stroke={CLASS_VAR[c]} strokeWidth={2} strokeLinejoin="round" />
          ))}
          {ends.map(({ c, y: ly }) => (
            <g key={c}>
              <rect x={w - padR + 8} y={ly - 4} width={8} height={8} fill={CLASS_VAR[c]} />
              <text x={w - padR + 20} y={ly + 4} className="fill-ink font-sans text-[11px]">
                {s.labels.classes[c]}
              </text>
            </g>
          ))}
          {/* this variant */}
          <line x1={x(am)} x2={x(am)} y1={padT} y2={padT + plotH} stroke="var(--color-ink)" strokeWidth={1.5} />
          {ORDER.map((c) => (
            <circle key={c} cx={x(am)} cy={y(at(am, c))} r={4} fill={CLASS_VAR[c]} stroke="var(--color-surface)" strokeWidth={2} />
          ))}
          <text x={x(am)} y={padT - 3} textAnchor={am > 0.85 ? "end" : "middle"} className="fill-ink font-mono text-[10px] font-semibold">
            {am}
          </text>
          {/* hover crosshair */}
          {hv !== null && <line x1={x(hv)} x2={x(hv)} y1={padT} y2={padT + plotH} stroke="var(--color-ink)" strokeOpacity={0.3} />}
        </svg>
        {hv !== null && (
          <div className="pointer-events-none absolute top-2 border border-ink bg-surface px-2 py-1 font-mono text-code-sm text-ink" style={{ left: Math.min(Math.max(0, x(hv) + 8), w - 170) }}>
            <div className="font-semibold">AM {hv.toFixed(2)}</div>
            {ORDER.map((c) => (
              <div key={c} className="flex items-center gap-1.5">
                <span className="inline-block size-2" style={{ background: CLASS_VAR[c] }} />
                {c} {pct(at(hv, c))}
              </div>
            ))}
          </div>
        )}
      </div>
      <figcaption className="mt-1 font-sans text-label-md text-ink-muted" dir="auto">
        {s.run.curveCaption}
      </figcaption>
    </figure>
  );
}
