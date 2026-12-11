// The 23 exons of the BRCA1 MANE transcript as a strip: which ones the 2018
// lab tested, which of those trained the model, and where this variant sits.
// Identity is never colour alone: the legend names each mark, and the current
// exon is labelled. Always left-to-right (exon order).

import { cx } from "./ui";
import { useI18n } from "../lib/i18n";

const N_EXONS = 23;

export function ExonMap({ exon, tested, train }: { exon: number; tested: number[]; train: number[] }) {
  const { s } = useI18n();
  return (
    <figure dir="ltr" className="m-0">
      <ol className="grid gap-px" style={{ gridTemplateColumns: `repeat(${N_EXONS}, minmax(0, 1fr))` }} aria-label="BRCA1 exons 1 to 23">
        {Array.from({ length: N_EXONS }, (_, i) => i + 1).map((e) => {
          const isTrain = train.includes(e);
          const isTested = tested.includes(e);
          const here = e === exon;
          return (
            <li key={e} className="flex flex-col items-center gap-1">
              <span
                title={`exon ${e}`}
                className={cx(
                  "block h-5 w-full",
                  isTrain ? "bg-ink" : isTested ? "bg-ink/35" : "border border-dashed border-hairline-strong bg-surface",
                  here && "outline-2 outline-offset-1 outline-attention",
                )}
              />
              <span className={cx("font-mono text-[10px]", here ? "font-semibold text-ink" : "text-ink-muted")}>{e}</span>
            </li>
          );
        })}
      </ol>
      <figcaption className="mt-2 flex flex-wrap gap-x-5 gap-y-1 font-sans text-label-md text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3 w-4 bg-ink" />
          {s.run.legendTrain}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3 w-4 bg-ink/35" />
          {s.run.legendTested}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3 w-4 border border-dashed border-hairline-strong bg-surface" />
          {s.run.legendNot}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3 w-4 outline-2 outline-attention" />
          {s.run.legendThis}
        </span>
      </figcaption>
    </figure>
  );
}
