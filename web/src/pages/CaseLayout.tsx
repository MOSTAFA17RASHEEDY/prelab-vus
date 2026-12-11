// One variant = one case file: header, then three steps as tabs
// (Plan -> Virtual experiment -> Reveal & compare, or "Your lab result" for a
// variant no lab has tested). The plan lives here so the tabs share it.

import { useMemo, useState } from "react";
import { NavLink, Outlet, useOutletContext, useParams } from "react-router-dom";

import { getMeta, getVariant, loadPlan } from "../lib/api";
import { shortC, shortP } from "../lib/format";
import { useI18n } from "../lib/i18n";
import { lockStore, useLocksVersion } from "../lib/locks";
import type { Meta, PlanResult, VariantDetail } from "../lib/types";
import { useAsync } from "../lib/useAsync";
import type { LockRecord, RevealRecord } from "../shared/lock.js";
import { cx, ErrorBox, Icon, Label, Loading, Mono } from "../components/ui";

export interface CaseCtx {
  variant: VariantDetail;
  meta: Meta;
  plan: PlanResult | null;
  setPlan: (p: PlanResult | null) => void;
  lock: LockRecord | undefined;
  reveal: RevealRecord | undefined;
}

export const useCase = () => useOutletContext<CaseCtx>();

export function CaseLayout() {
  const { id = "" } = useParams();
  const { s } = useI18n();
  const v = useAsync(() => Promise.all([getVariant(id), getMeta()]), [id]);
  const [planState, setPlan] = useState<{ id: string; plan: PlanResult | null } | null>(null);
  const plan = planState?.id === id ? planState.plan : loadPlan(id);
  const locksV = useLocksVersion();

  const meta = v.data?.[1];
  const lock = useMemo(() => (meta ? lockStore.find(id, "cell_function_assay", meta.modelVersion) : undefined), [id, meta, locksV]); // eslint-disable-line react-hooks/exhaustive-deps
  const reveal = useMemo(() => (lock ? lockStore.reveals().find((r) => r.lockSha256 === lock.sha256) : undefined), [lock, locksV]); // eslint-disable-line react-hooks/exhaustive-deps

  if (v.loading) return <Loading />;
  if (v.error || !v.data) return <ErrorBox error={v.error ?? "Not found"} onRetry={v.reload} />;
  const [variant] = v.data;

  const ctx: CaseCtx = { variant, meta: meta!, plan, setPlan: (p) => setPlan({ id, plan: p }), lock, reveal };
  const labels = variant.split === "open" ? s.case.tabsOpen : s.case.tabs;
  const tabs = [
    { to: "plan", label: labels[0], state: plan ? "done" : null },
    { to: "result", label: labels[1], state: lock ? "locked" : null },
    { to: "reveal", label: labels[2], state: reveal ? "revealed" : null },
  ];

  return (
    <div>
      <VariantHeader v={variant} meta={meta!} />
      <nav className="mb-8 grid grid-cols-3 border border-hairline bg-surface">
        {tabs.map((t, i) => (
          <NavLink
            key={t.to}
            to={t.to}
            className={({ isActive }) =>
              cx(
                "flex items-center gap-2 border-e border-hairline px-3 py-3 font-sans text-label-md font-semibold uppercase last:border-e-0 sm:px-4",
                isActive ? "bg-ink text-surface" : "text-ink-muted hover:bg-canvas hover:text-ink",
              )
            }
          >
            <Mono className="text-code-sm font-normal opacity-70">{String(i + 1).padStart(2, "0")}</Mono>
            <span className="truncate">{t.label}</span>
            {t.state === "done" && <Icon name="check" className="ms-auto" />}
            {t.state === "locked" && <Icon name="lock" className="ms-auto" />}
            {t.state === "revealed" && <Icon name="visibility" className="ms-auto" />}
          </NavLink>
        ))}
      </nav>
      <Outlet context={ctx} />
    </div>
  );
}

function VariantHeader({ v, meta }: { v: VariantDetail; meta: Meta }) {
  const { s } = useI18n();
  const cv = v.clinvar;
  const outside = !meta.testedExons.includes(v.exon);
  const badge =
    v.split === "open"
      ? { icon: "science", text: s.case.openBadge, cls: "border-ink text-ink" }
      : v.hiddenLabResult
        ? { icon: "lock", text: s.case.hiddenBadge, cls: "border-ink text-ink" }
        : { icon: "lock_open", text: s.case.trainBadge, cls: "border-hairline-strong text-ink-muted" };
  return (
    <header className="mb-6 border-b border-hairline pb-6">
      <Label className="mb-2">
        BRCA1 · <Mono>NM_007294.4</Mono> · {s.labels.types[v.type] ?? v.type} · {s.case.exon} {v.exon}
      </Label>
      <div className="flex flex-wrap items-baseline gap-x-5 gap-y-2">
        <h1 className="font-mono text-[28px] leading-9 font-semibold text-ink">
          <bdi dir="ltr">{shortC(v.hgvs_c)}</bdi>
        </h1>
        {v.hgvs_p && <Mono className="text-headline-md text-ink-muted">{shortP(v.hgvs_p)}</Mono>}
        <Mono className="text-code-md text-ink-muted">chr{v.id}</Mono>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 font-sans text-label-md">
        <span className={cx("inline-flex items-center gap-1.5 border px-2 py-0.5 font-semibold uppercase", badge.cls)}>
          <Icon name={badge.icon} />
          {badge.text}
        </span>
        {outside && (
          <span className="inline-flex items-center gap-1.5 border border-dashed border-attention px-2 py-0.5 font-semibold uppercase text-attention-ink">
            <Icon name="warning" />
            {s.case.outsideBadge}
          </span>
        )}
        <span className="text-ink-muted">
          {s.case.clinvar}:{" "}
          {cv ? (
            <a className="text-ink underline decoration-hairline-strong underline-offset-4 hover:decoration-ink" href={`https://www.ncbi.nlm.nih.gov/clinvar/variation/${cv.variation_id}/`} target="_blank" rel="noreferrer">
              <bdi dir="ltr">
                {cv.significance ?? s.case.noClass}
                {cv.review_status && <span className="text-ink-muted"> · {cv.review_status}</span>}
              </bdi>
            </a>
          ) : (
            s.case.noClinvar
          )}
        </span>
      </div>
    </header>
  );
}
