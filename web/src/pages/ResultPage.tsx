import { useState } from "react";

import { VirtualRun } from "../components/VirtualRun";
import { Button, ButtonLink, ClassTag, ErrorBox, Icon, Label, Loading, Mono, PredictedTag, SectionHead } from "../components/ui";
import { simulate } from "../lib/api";
import { dateTime, score } from "../lib/format";
import { useI18n } from "../lib/i18n";
import { lockStore, notifyLocksChanged } from "../lib/locks";
import { useAsync } from "../lib/useAsync";
import { verifyLock, type LockRecord } from "../shared/lock.js";
import { SGE_CLASSES, type SimResult } from "../shared/types.js";
import { useCase } from "./CaseLayout";

export function ResultPage() {
  const { variant, plan, meta, lock } = useCase();
  const { s } = useI18n();
  const fromPlan = plan?.lockable ?? plan?.predictions.find((p) => p.experiment === "cell_function_assay") ?? null;
  const sim = useAsync<SimResult>(() => (fromPlan ? Promise.resolve(fromPlan) : simulate(variant.id)), [variant.id, Boolean(fromPlan)]);

  if (sim.loading) return <Loading />;
  if (sim.error || !sim.data) return <ErrorBox error={sim.error ?? "No result"} onRetry={sim.reload} />;
  const p = lock?.prediction ?? sim.data;
  const others = (plan?.predictions ?? []).filter((x) => x.experiment !== "cell_function_assay");

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-10">
        <section>
          <SectionHead n="01" title={s.run.title} right={<PredictedTag />} />
          <VirtualRun variantId={variant.id} meta={meta} />
        </section>
        <section>
          <SectionHead n="02" title={s.result.title} right={<PredictedTag long />} />
          <Prediction p={p} />
        </section>
        {others.length > 0 && (
          <section>
            <SectionHead n="03" title={s.result.other} />
            <ul className="border-t border-hairline">
              {others.map((o) => (
                <li key={o.experiment} className="grid gap-1 border-b border-hairline py-3 font-sans text-body-sm sm:grid-cols-[14rem_1fr]">
                  <span className="font-semibold text-ink">{s.labels.experiments[o.experiment]}</span>
                  <span dir="ltr" className="text-left text-ink-muted">
                    {o.reason}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <LockPanel prediction={sim.data} lock={lock} variantId={variant.id} open={variant.split === "open"} />
      </aside>
    </div>
  );
}

function Prediction({ p }: { p: SimResult }) {
  const { s, pct } = useI18n();
  if (p.status === "abstained") {
    return (
      <div className="frame-predicted p-5">
        <div className="mb-2 flex items-center gap-2 font-serif text-headline-md font-semibold text-ink">
          <Icon name="block" className="text-ink-muted" />
          {s.result.abstained}
        </div>
        <p dir="ltr" className="text-left font-sans text-body-md text-ink-muted">
          {p.reason}
        </p>
      </div>
    );
  }
  return (
    <div className="frame-predicted p-5">
      <div className="grid gap-6 sm:grid-cols-3">
        <div>
          <Label>PREDICTED</Label>
          <div className="mt-2">
            <ClassTag cls={p.predictedClass} size="lg" />
          </div>
        </div>
        <div>
          <Label>{s.result.confidence}</Label>
          <div className="mt-1 font-serif text-headline-lg font-semibold text-ink">{p.confidence === null ? "—" : pct(p.confidence)}</div>
        </div>
        <div>
          <Label>{s.result.interval}</Label>
          <div className="mt-2 font-mono text-code-md text-ink">
            <bdi dir="ltr">{p.predictedScoreInterval ? `${score(p.predictedScoreInterval[0])} … ${score(p.predictedScoreInterval[1])}` : "—"}</bdi>
          </div>
        </div>
      </div>

      {p.classProbabilities && (
        <div className="mt-6">
          <Label className="mb-2">{s.result.probs}</Label>
          <ul className="space-y-1.5">
            {SGE_CLASSES.map((c) => {
              const v = p.classProbabilities![c];
              return (
                <li key={c} className="grid grid-cols-[9.5rem_1fr_3.5rem] items-center gap-3">
                  <ClassTag cls={c} />
                  <span className="relative h-2 bg-hairline/60" title={pct(v)}>
                    <span className="absolute inset-y-0 start-0 bg-ink/70" style={{ width: `${v * 100}%` }} />
                  </span>
                  <Mono className="text-end text-code-sm text-ink">{pct(v)}</Mono>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="mt-6 grid gap-4 border-t border-attention/40 pt-4 sm:grid-cols-[8rem_1fr]">
        <Label>{s.result.method}</Label>
        <div className="font-sans text-body-sm text-ink">
          {s.result.methods[p.method]} · <Mono className="text-ink-muted">{p.modelVersion}</Mono>
        </div>
        <Label>{s.result.reason}</Label>
        <p dir="ltr" className="text-left font-sans text-body-sm text-ink">
          {p.reason}
        </p>
        {p.caveats.length > 0 && (
          <>
            <Label>{s.result.caveats}</Label>
            <ul dir="ltr" className="list-disc space-y-1 ps-4 text-left font-sans text-body-sm text-ink-muted">
              {p.caveats.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}

function LockPanel({ prediction, lock, variantId, open }: { prediction: SimResult; lock: LockRecord | undefined; variantId: string; open: boolean }) {
  const { s } = useI18n();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ok = useAsync(() => (lock ? verifyLock(lock) : Promise.resolve(null)), [lock?.sha256]);

  if (lock) {
    return (
      <div className="border border-ink bg-surface p-5">
        <div className="mb-3 flex items-center gap-2 font-sans text-label-md font-semibold uppercase text-ink">
          <Icon name="lock" />
          {s.result.locked}
        </div>
        <Label>SHA-256</Label>
        <Mono className="mt-1 block text-code-sm leading-5 break-all text-ink">{lock.sha256}</Mono>
        <div className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-sans text-body-sm">
          <span className="text-ink-muted">{s.result.lockedAt}</span>
          <Mono className="text-code-sm">{dateTime(lock.lockedAt)}</Mono>
        </div>
        <div className="mt-3 flex items-center gap-2 font-sans text-label-md">
          {ok.data === true && (
            <span className="inline-flex items-center gap-1.5 text-verified">
              <Icon name="verified" />
              {s.result.verified}
            </span>
          )}
          {ok.data === false && (
            <span className="inline-flex items-center gap-1.5 text-alert">
              <Icon name="gpp_bad" />
              {s.result.tampered}
            </span>
          )}
        </div>
        <div className="mt-5">
          <ButtonLink to={`/v/${variantId}/reveal`}>
            {open ? s.result.toEntry : s.result.toReveal} <Icon name="arrow_forward" className="rtl:rotate-180" />
          </ButtonLink>
        </div>
      </div>
    );
  }

  const abstained = prediction.status === "abstained";
  return (
    <div className="border border-hairline bg-surface p-5">
      <div className="mb-2 flex items-center gap-2 font-sans text-label-md font-semibold uppercase text-ink">
        <Icon name="lock_open" />
        {s.result.lockTitle}
      </div>
      <p className="font-serif text-body-md text-ink-muted">{s.result.lockBody}</p>
      {abstained && <p className="mt-3 border-s-2 border-attention ps-3 font-sans text-body-sm text-ink-muted">{s.result.nothingToLock}</p>}
      {err && <p className="mt-3 font-sans text-body-sm text-alert">{err}</p>}
      <Button
        className="mt-5 w-full"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setErr(null);
          try {
            await lockStore.lock(prediction);
            notifyLocksChanged();
          } catch (e) {
            setErr(e instanceof Error ? e.message : String(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Icon name="lock" />
        {s.result.lockBtn}
      </Button>
    </div>
  );
}
