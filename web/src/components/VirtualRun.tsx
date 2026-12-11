// "Watch the virtual experiment" (PLAN.md Phase 7b, part B).
// Shows GET /api/run/:id one step at a time: the variant, where it sits in the
// gene, the real lab results of similar TRAINING variants, the model, the
// predicted range, the result. The steps are the real calculation, replayed;
// nothing here is invented or animated into existence beyond its timing.

import { useEffect, useState, type ReactNode } from "react";

import { getRun } from "../lib/api";
import { score, shortC, shortP } from "../lib/format";
import { useI18n } from "../lib/i18n";
import type { ExperimentRun, Meta, RunStepKind } from "../lib/types";
import { useAsync } from "../lib/useAsync";
import { SGE_CLASSES } from "../shared/types.js";
import { ExonMap } from "./ExonMap";
import { ModelCurve } from "./ModelCurve";
import { ScoreScale } from "./ScoreScale";
import { Button, ClassTag, cx, ErrorBox, Icon, Loading, Mono, PredictedTag } from "./ui";

const STEP_MS = 900;
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function VirtualRun({ variantId, meta }: { variantId: string; meta: Meta }) {
  const run = useAsync<ExperimentRun>(() => getRun(variantId), [variantId]);
  const [shown, setShown] = useState(1);
  const [playKey, setPlayKey] = useState(0);
  const total = run.data?.steps.length ?? 0;

  useEffect(() => {
    if (!total) return;
    if (reducedMotion()) {
      setShown(total);
      return;
    }
    setShown(1);
    const t = setInterval(() => setShown((n) => (n >= total ? n : n + 1)), STEP_MS);
    return () => clearInterval(t);
  }, [total, playKey, variantId]);

  const { s } = useI18n();
  if (run.loading) return <Loading />;
  if (run.error || !run.data) return <ErrorBox error={run.error ?? "No run"} onRetry={run.reload} />;
  const r = run.data;
  const running = shown < total;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <p className="flex-1 font-serif text-body-md text-ink-muted">{s.run.lead}</p>
        {running ? (
          <Button variant="secondary" onClick={() => setShown(total)}>
            <Icon name="skip_next" />
            {s.run.showAll}
          </Button>
        ) : (
          <Button variant="secondary" onClick={() => setPlayKey((k) => k + 1)}>
            <Icon name="replay" />
            {s.run.replay}
          </Button>
        )}
      </div>
      <ol className="border-t border-hairline">
        {r.steps.slice(0, shown).map((kind, i) => (
          <Step key={`${playKey}-${kind}`} i={i + 1} n={total} current={running && i === shown - 1}>
            <StepBody kind={kind} r={r} meta={meta} intervalShown={r.steps.slice(0, shown).includes("interval")} />
          </Step>
        ))}
      </ol>
    </div>
  );
}

function Step({ i, n, current, children }: { i: number; n: number; current: boolean; children: ReactNode }) {
  const { s } = useI18n();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const t = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(t);
  }, []);
  return (
    <li className={cx("grid gap-x-5 gap-y-2 border-b border-hairline py-5 transition-all duration-500 sm:grid-cols-[6.5rem_minmax(0,1fr)]", visible ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0")}>
      <div className="flex items-start gap-2 font-mono text-code-sm text-ink-muted">
        <span className={cx("mt-1 inline-block size-2 shrink-0", current ? "pulse bg-attention" : "bg-ink")} />
        <span>{s.run.step(i, n)}</span>
      </div>
      <div className="min-w-0">{children}</div>
    </li>
  );
}

function Title({ children }: { children: ReactNode }) {
  return <h3 className="mb-1.5 font-sans text-label-lg font-semibold text-ink">{children}</h3>;
}
function Body({ children }: { children: ReactNode }) {
  return <p className="font-serif text-body-md text-ink">{children}</p>;
}

function StepBody({ kind, r, meta, intervalShown }: { kind: RunStepKind; r: ExperimentRun; meta: Meta; intervalShown: boolean }) {
  const { s, pct, num } = useI18n();
  const type = s.labels.types[r.input.type] ?? r.input.type;
  const p = r.result;
  const nb = r.neighbors;

  switch (kind) {
    case "input":
      return (
        <>
          <Title>{s.run.input}</Title>
          <div className="mb-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <Mono className="text-code-md font-semibold text-ink">{shortC(r.input.hgvs_c)}</Mono>
            {r.input.hgvs_p && <Mono className="text-code-md text-ink-muted">{shortP(r.input.hgvs_p)}</Mono>}
          </div>
          <Body>{s.run.inputBody(type, r.input.exon)}</Body>
          <p className="mt-1 font-sans text-body-sm text-ink-muted">{r.input.am ? s.run.amLine(String(r.input.am.score), r.input.am.class.replace("_", " ")) : s.run.noAm}</p>
        </>
      );
    case "region":
      return (
        <>
          <Title>{s.run.region}</Title>
          <div className={cx("mb-3 ps-3", r.region.tested ? "border-s-2 border-hairline-strong" : "border-s-2 border-attention")}>
            <Body>{r.region.tested ? s.run.regionTested(r.region.exon) : s.run.regionUntested(r.region.exon)}</Body>
          </div>
          <ExonMap exon={r.region.exon} tested={r.region.testedExons} train={r.region.trainExons} />
        </>
      );
    case "neighbors":
      if (!nb) return null;
      return (
        <>
          <Title>{s.run.neighbors}</Title>
          <Body>{nb.basis === "am_bin" && nb.amRange ? s.run.neighborsAm(nb.n, String(nb.amRange[0]), String(nb.amRange[1])) : s.run.neighborsType(nb.n, type)}</Body>
          <p className="mt-1 flex flex-wrap gap-x-4 font-sans text-body-sm text-ink">
            {SGE_CLASSES.map((c) => (
              <span key={c} className="inline-flex items-center gap-1.5">
                <ClassTag cls={c} />
                <Mono className="text-code-md font-semibold">{nb.counts[c]}</Mono>
              </span>
            ))}
          </p>
          <div className="mt-3">
            <ScoreScale meta={meta} interval={nb.basis === "variant_type" || intervalShown ? nb.interval : null} dots={nb.scores} />
          </div>
          <p className="mt-2 font-sans text-label-md text-ink-muted">{nb.includesThisVariant ? s.run.includesSelf : s.run.onlyTrain}</p>
        </>
      );
    case "model":
      if (!r.curve || !r.input.am || !p.classProbabilities) return null;
      return (
        <>
          <Title>{s.run.model}</Title>
          <Body>{s.run.modelBody(String(r.input.am.score), num(r.fittedMissenseN))}</Body>
          <ul className="mt-2 mb-3 flex flex-wrap gap-x-5 gap-y-1">
            {SGE_CLASSES.map((c) => (
              <li key={c} className="inline-flex items-center gap-2">
                <ClassTag cls={c} />
                <Mono className="text-code-md font-semibold text-ink">{pct(p.classProbabilities![c])}</Mono>
              </li>
            ))}
          </ul>
          <ModelCurve curve={r.curve} am={r.input.am.score} bin={nb?.amRange ?? null} />
        </>
      );
    case "interval":
      if (!nb || !p.predictedScoreInterval) return null;
      return (
        <>
          <Title>{s.run.interval}</Title>
          <Body>{s.run.intervalBody(nb.n, score(p.predictedScoreInterval[0]), score(p.predictedScoreInterval[1]))}</Body>
        </>
      );
    case "rule": {
      const counts = nb?.counts;
      return (
        <>
          <Title>{s.run.rule}</Title>
          <Body>{counts && nb ? s.run.ruleBody(type, counts.LOF, nb.n, p.confidence === null ? "—" : pct(p.confidence)) : s.run.ruleNoData}</Body>
        </>
      );
    }
    case "no_simulator":
      return (
        <>
          <Title>{s.run.noSim}</Title>
          <Body>{s.run.noSimBody}</Body>
        </>
      );
    case "result":
      return (
        <div className="frame-predicted p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <Title>{s.run.result}</Title>
            <PredictedTag />
          </div>
          {p.status === "predicted" && p.predictedClass ? (
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <ClassTag cls={p.predictedClass} size="lg" />
              {p.confidence !== null && <Mono className="text-code-md text-ink">{pct(p.confidence)}</Mono>}
              {p.predictedScoreInterval && <Mono className="text-code-md text-ink">{`${score(p.predictedScoreInterval[0])} … ${score(p.predictedScoreInterval[1])}`}</Mono>}
              {!r.region.tested && (
                <span className="inline-flex items-center gap-1.5 font-sans text-label-md font-semibold text-attention-ink">
                  <Icon name="warning" />
                  {s.case.outsideBadge}
                </span>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2 font-sans text-body-md text-ink-muted">
              <Icon name="block" />
              {s.run.resultAbstained}
            </div>
          )}
        </div>
      );
  }
}

