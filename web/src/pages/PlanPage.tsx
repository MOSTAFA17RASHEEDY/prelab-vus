import { useEffect } from "react";
import { Link } from "react-router-dom";

import { AgentProgress } from "../components/AgentProgress";
import { EvidenceList, EvidenceProvider, Sentence } from "../components/Evidence";
import { Button, ButtonLink, ClassTag, cx, ErrorBox, Icon, Label, Mono, PredictedTag, SectionHead, TierBadge } from "../components/ui";
import { getExperiments } from "../lib/api";
import { useI18n } from "../lib/i18n";
import type { Experiment, PlanResult } from "../lib/types";
import { useAsync } from "../lib/useAsync";
import { usePlanRunner } from "../lib/usePlanRunner";
import type { OutcomeTier, WhatIf } from "../shared/worthIt.js";
import { useCase } from "./CaseLayout";

export function PlanPage() {
  const { variant, plan, setPlan } = useCase();
  const { s, lang } = useI18n();
  const runner = usePlanRunner();

  const go = async () => {
    const r = await runner.run({ variantId: variant.id });
    if (r) setPlan(r);
  };

  // A case opened without a plan (direct link, random variant): run it.
  // Leaving the page aborts the run (usePlanRunner), so a re-mount starts again.
  useEffect(() => {
    if (!plan) void go();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variant.id]);

  if (runner.running || (!plan && !runner.error)) {
    return (
      <div className="max-w-2xl">
        <SectionHead title={s.ask.running} />
        <AgentProgress steps={runner.steps} running />
      </div>
    );
  }
  if (!plan) return <ErrorBox error={runner.error!} onRetry={go} />;
  if (plan.declined) return <ErrorBox error={plan.declined.message} onRetry={go} />;

  return (
    <EvidenceProvider evidence={plan.evidence}>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-12">
          {plan.llm.keyRejected && <ErrorBox error={s.plan.keyRefused} />}
          <Summary plan={plan} onRerun={go} lang={lang} />
          <Design plan={plan} />
          {plan.whatIf && <WorthIt w={plan.whatIf} variantId={variant.id} />}
          <CurrentEvidence plan={plan} />
          <Warnings plan={plan} />
          <HowMade plan={plan} />
        </div>
        <aside className="lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-x-hidden lg:overflow-y-auto">
          <EvidenceList evidence={plan.evidence} />
        </aside>
      </div>
    </EvidenceProvider>
  );
}

function Summary({ plan, onRerun, lang }: { plan: PlanResult; onRerun: () => void; lang: string }) {
  const { s } = useI18n();
  const r = plan.report;
  if (!r) return null;
  const other = r.lang !== lang;
  return (
    <section>
      <SectionHead n="01" title={s.plan.s1} right={plan.llm.calls > 0 ? s.plan.llmCalls(plan.llm.calls) : undefined} />
      {other && (
        <div className="mb-4 flex flex-wrap items-center gap-3 border border-hairline bg-surface p-3 font-sans text-body-sm">
          <Icon name="translate" className="text-ink-muted" />
          {s.plan.langMismatch}
          <Button variant="secondary" onClick={onRerun}>
            {s.plan.regenerate}
          </Button>
        </div>
      )}
      <div dir={r.lang === "ar" ? "rtl" : "ltr"} lang={r.lang} className={cx("space-y-3 text-body-lg text-ink", r.lang === "ar" ? "font-[IBM_Plex_Sans_Arabic]" : "font-serif")}>
        {r.sentences.map((x, i) => (
          <p key={i}>
            <Sentence sentence={x} />
          </p>
        ))}
      </div>
      <p className="mt-4 flex items-center gap-2 font-sans text-label-md text-ink-muted">
        <Icon name={r.source === "template" ? "description" : "fact_check"} />
        {s.plan.reportBy[r.source]}
      </p>
      {r.problems.length > 0 && (
        <details className="mt-2 font-sans text-body-sm text-ink-muted">
          <summary className="cursor-pointer">{s.plan.refused}</summary>
          <ul dir="ltr" className="mt-2 list-disc space-y-1 ps-5 text-left">
            {r.problems.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function ExperimentCard({ e, rank }: { e: Experiment; rank: string }) {
  const { s, lang } = useI18n();
  return (
    <div className="border border-hairline bg-surface p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <Label>{rank}</Label>
          <h3 className="mt-1 font-serif text-headline-md font-semibold text-ink">{s.labels.experiments[e.id]}</h3>
        </div>
        <span className="font-sans text-label-md text-ink-muted">
          {s.plan.simulator}: <strong className={e.simulatorAvailable ? "text-verified" : "text-ink"}>{e.simulatorAvailable ? s.plan.yes : s.plan.no}</strong>
        </span>
      </div>
      <p dir="ltr" lang="en" className={cx("font-serif text-body-md text-ink-muted", lang === "ar" && "text-left")}>
        {e.whatItMeasures}
      </p>
      <Label className="mt-4 mb-2">{s.plan.readouts}</Label>
      <ul className="grid gap-2 sm:grid-cols-3">
        {e.readoutClasses.map((c) => (
          <li key={c.class} dir="ltr" className="border-t border-hairline pt-2 text-left font-sans text-body-sm">
            <span className="font-semibold text-ink">{c.label}</span>
            <span className="block text-ink-muted">{c.meaning}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Design({ plan }: { plan: PlanResult }) {
  const { s } = useI18n();
  const ex = useAsync(getExperiments, []);
  const d = plan.design;
  if (!d) return null;
  const byId = new Map((ex.data?.experiments ?? []).map((e) => [e.id, e]));
  const primary = byId.get(d.primary);
  const secondary = d.secondary ? byId.get(d.secondary) : undefined;
  return (
    <section>
      <SectionHead n="02" title={s.plan.s2} right={<Mono>{d.ruleId}</Mono>} />
      <p className="mb-5 font-serif text-body-lg text-ink">
        <span className="me-2 font-sans text-label-sm uppercase text-ink-muted">{s.plan.whyRule}</span>
        <Sentence sentence={d.explanation} />
        <span className="ms-2 font-sans text-label-md text-ink-muted">({s.plan.explainedBy[d.explanationSource]})</span>
      </p>
      <div className="space-y-4">
        {primary && <ExperimentCard e={primary} rank={s.plan.first} />}
        {secondary && <ExperimentCard e={secondary} rank={s.plan.second} />}
      </div>
    </section>
  );
}

function WorthIt({ w, variantId }: { w: WhatIf; variantId: string }) {
  const { s, pct } = useI18n();
  const rows: { label: string; o: OutcomeTier | null }[] = [
    { label: s.plan.today, o: null },
    { label: s.plan.nonFunctional, o: w.ifNonFunctional },
    { label: s.plan.intermediate, o: w.ifIntermediate },
    { label: s.plan.functional, o: w.ifFunctional },
  ];
  return (
    <section>
      <SectionHead n="03" title={s.plan.s3} />
      <div className={cx("mb-5 flex items-start gap-3 border-s-4 p-4 font-serif text-body-lg", w.worth_it ? "border-verified bg-verified/5" : "border-ink-muted bg-surface")}>
        <Icon name={w.worth_it ? "task_alt" : "do_not_disturb_on"} className={w.worth_it ? "text-verified" : "text-ink-muted"} />
        <div>
          <div className="font-semibold text-ink">{w.worth_it ? s.plan.worthYes : s.plan.worthNo}</div>
          <div dir="ltr" className="mt-1 text-left font-sans text-body-sm text-ink-muted">
            {w.reason}
          </div>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse font-sans text-body-sm">
          <thead>
            <tr className="border-b border-ink text-start">
              {[s.plan.whatIfCols.scenario, s.plan.whatIfCols.adds, s.plan.whatIfCols.points, s.plan.whatIfCols.tier].map((h) => (
                <th key={h} className="py-2 pe-4 text-start text-label-sm font-semibold uppercase text-ink-muted">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ label, o }) => (
              <tr key={label} className={cx("border-b border-hairline", o?.changesTier && "bg-verified/5")}>
                <td className="py-2.5 pe-4">{o ? <ClassTag cls={o.assayResult} /> : <span className="font-medium text-ink">{label}</span>}</td>
                <td className="py-2.5 pe-4">
                  {o?.code ? (
                    <Mono className="text-code-md">
                      {o.code}
                      {o.strength ? `_${o.strength}` : ""}
                    </Mono>
                  ) : (
                    <span className="text-ink-muted">{o ? s.plan.nothing : "—"}</span>
                  )}
                </td>
                <td className="py-2.5 pe-4">
                  <Mono>{(o ? o.points : w.currentPoints) ?? "BA1"}</Mono>
                </td>
                <td className="py-2.5 pe-4">
                  <span className="inline-flex items-center gap-2">
                    <TierBadge tier={o ? o.tier : w.currentTier} />
                    {o?.changesTier && <Icon name="arrow_outward" className="text-verified" />}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {w.predictedChanceOfTierChange !== null && (
        <div className="frame-predicted mt-5 p-4">
          <div className="mb-1 flex flex-wrap items-center gap-3">
            <PredictedTag />
            <span className="font-serif text-body-lg font-semibold text-ink">{s.plan.chance(pct(w.predictedChanceOfTierChange))}</span>
          </div>
          <p className="font-sans text-body-sm text-ink-muted">{s.plan.chanceNote}</p>
        </div>
      )}
      <p className="mt-3 font-sans text-body-sm text-ink-muted">
        {s.plan.strengthNote(s.labels.strengths[w.strengths.ps3], s.labels.strengths[w.strengths.bs3])}{" "}
        <Link to="/settings" className="text-verified underline-offset-4 hover:underline">
          {s.nav.settings}
        </Link>
      </p>
      <div className="mt-6">
        <ButtonLink to={`/v/${variantId}/result`}>
          {s.case.tabs[1]} <Icon name="arrow_forward" className="rtl:rotate-180" />
        </ButtonLink>
      </div>
    </section>
  );
}

function CurrentEvidence({ plan }: { plan: PlanResult }) {
  const { s } = useI18n();
  const a = plan.acmg;
  if (!a) return null;
  return (
    <section>
      <SectionHead n="04" title={s.plan.s4} right={<TierBadge tier={a.tier} points={a.points} />} />
      {a.standAlone && <p className="mb-3 font-sans text-body-sm font-semibold text-ink">{s.plan.standAlone}</p>}
      <ul className="border-t border-hairline">
        {a.items.map((it) => (
          <li key={it.code + it.evidenceId} className="grid grid-cols-[9.5rem_2.5rem_1fr] items-baseline gap-3 border-b border-hairline py-2.5 font-sans text-body-sm">
            <Mono className="text-code-md font-semibold text-ink">
              {it.code}
              {it.strength ? `_${it.strength}` : ""}
            </Mono>
            <Mono className={it.points > 0 ? "text-acmg-pathogenic" : it.points < 0 ? "text-acmg-benign" : "text-ink-muted"}>
              {it.code === "BA1" ? "—" : `${it.points > 0 ? "+" : ""}${it.points}`}
            </Mono>
            <span dir="ltr" className="text-left text-ink">
              {it.reason}
            </span>
          </li>
        ))}
        {a.items.length === 0 && <li className="border-b border-hairline py-2.5 font-sans text-body-sm text-ink-muted">—</li>}
      </ul>
      <details className="mt-3 font-sans text-body-sm text-ink-muted">
        <summary className="cursor-pointer">{s.plan.notEvaluated} ({a.notEvaluated.length})</summary>
        <ul dir="ltr" className="mt-2 list-disc space-y-1 ps-5 text-left">
          {a.notEvaluated.map((x) => (
            <li key={x}>{x}</li>
          ))}
          {a.caveats.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      </details>
    </section>
  );
}

function Warnings({ plan }: { plan: PlanResult }) {
  const { s } = useI18n();
  return (
    <section>
      <SectionHead n="05" title={s.plan.s5} />
      {plan.warnings.length === 0 ? (
        <p className="font-sans text-body-sm text-ink-muted">{s.plan.noWarnings}</p>
      ) : (
        <ul className="space-y-2">
          {plan.warnings.map((w, i) => (
            <li key={i} className="flex gap-3 border-s-2 border-attention bg-surface py-2 ps-3 pe-2 font-serif text-body-md text-ink">
              <span className="w-24 shrink-0 font-sans text-label-sm uppercase text-ink-muted">{w.source === "code" ? s.plan.fromCode : s.plan.fromLlm}</span>
              <Sentence sentence={w} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function HowMade({ plan }: { plan: PlanResult }) {
  const { s, lang } = useI18n();
  return (
    <section>
      <SectionHead n="06" title={s.plan.s6} right={plan.llm.mode === "byok" ? <Mono>{plan.llm.model}</Mono> : s.keyMissing} />
      <AgentProgress steps={plan.trace} running={false} />
      <details className="mt-3 font-sans text-body-sm text-ink-muted">
        <summary className="cursor-pointer">
          {s.plan.audit} ({plan.audit.length})
        </summary>
        <ul dir="ltr" className={cx("mt-2 space-y-1 font-mono text-code-sm", lang === "ar" && "text-left")}>
          {plan.audit.map((a, i) => (
            <li key={i}>
              {a.at.slice(11, 19)} {a.type} {a.node ? `[${a.node}]` : ""} {a.status}: {a.message}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
