import { useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";

import { AgentProgress } from "../components/AgentProgress";
import { Button, Chip, cx, ErrorBox, Icon, Label, Mono, PageTitle, SectionHead } from "../components/ui";
import { getMeta, getOpenExamples, getVariants } from "../lib/api";
import { EXAMPLES } from "../lib/config";
import { shortC, shortP } from "../lib/format";
import { useI18n } from "../lib/i18n";
import { getApiKey, getPubmed, getStrengths, setPubmed } from "../lib/storage";
import type { Decline, VariantSummary } from "../lib/types";
import { useAsync } from "../lib/useAsync";
import { usePlanRunner } from "../lib/usePlanRunner";
import { useRandomHidden, useRandomOpen } from "./HomePage";

const norm = (x: string) => x.trim().replace(/^BRCA1[\s:]+/i, "").replace(/^NM_007294\.\d+:/i, "").replace(/^NP_009225\.\d+:/i, "").replace(/^chr/i, "").toLowerCase();

function findExact(q: string, all: VariantSummary[]): VariantSummary | undefined {
  const n = norm(q);
  if (!n) return undefined;
  return all.find((v) => v.id.toLowerCase() === n || shortC(v.hgvs_c).toLowerCase() === n || (v.hgvs_p && shortP(v.hgvs_p)!.toLowerCase() === n));
}

export function AskPage() {
  const { s, num } = useI18n();
  const nav = useNavigate();
  const list = useAsync(getVariants, []);
  const runner = usePlanRunner();
  const random = useRandomHidden();
  const randomNew = useRandomOpen();
  const openEx = useAsync(getOpenExamples, []);
  const meta = useAsync(getMeta, []);
  const [q, setQ] = useState("");
  const [decline, setDecline] = useState<Decline | null>(null);
  const [pubmed, setPub] = useState(getPubmed);
  const [filter, setFilter] = useState("");
  const hasKey = Boolean(getApiKey());
  const strengths = getStrengths();
  const all = list.data?.variants ?? [];
  const open = (id: string) => nav(`/v/${id}/plan`);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setDecline(null);
    const hit = findExact(q, all);
    if (hit) return open(hit.id);
    const r = await runner.run({ question: q });
    if (!r) return;
    if (r.declined || !r.variant) setDecline(r.declined ?? { reason: "other", message: "No variant found." });
    else open(r.variant.id);
  };

  const rows = useMemo(() => {
    const f = norm(filter);
    const hits = f ? all.filter((v) => v.id.includes(f) || shortC(v.hgvs_c).toLowerCase().includes(f) || (v.hgvs_p ?? "").toLowerCase().includes(f)) : all;
    return { shown: hits.slice(0, 60), total: hits.length };
  }, [all, filter]);

  const examples = EXAMPLES.map((c) => all.find((v) => shortC(v.hgvs_c) === c)).filter((v): v is VariantSummary => Boolean(v));

  return (
    <div>
      <PageTitle title={s.ask.title} lead={s.ask.lead} />

      <section className="max-w-3xl">
        <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row">
          <label htmlFor="q" className="sr-only">
            {s.ask.title}
          </label>
          <input
            id="q"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={hasKey ? s.ask.placeholderKey : s.ask.placeholder}
            maxLength={500}
            autoComplete="off"
            spellCheck={false}
            className="min-w-0 flex-1 border border-ink bg-surface px-3 py-2.5 font-mono text-code-md text-ink placeholder:text-ink-muted/70 focus:outline-2 focus:outline-verified"
          />
          <Button type="submit" disabled={!q.trim() || runner.running}>
            {s.ask.run}
          </Button>
        </form>
        <p className="mt-2 flex items-start gap-2 font-sans text-body-sm text-ink-muted">
          <Icon name="shield_person" />
          {s.ask.noPersonalData}
        </p>
        {!hasKey && <p className="mt-1 ps-6 font-sans text-body-sm text-ink-muted">{s.ask.freeTextNeedsKey}</p>}
        {meta.data && <p className="mt-1 ps-6 font-sans text-body-sm text-ink-muted">{s.ask.scope(num(meta.data.split.train + meta.data.split.test), num(meta.data.open.n))}</p>}

        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3 border-y border-hairline py-3 font-sans text-body-sm text-ink">
          <Button variant="secondary" onClick={() => void randomNew.go()} disabled={randomNew.busy}>
            <Icon name="science" />
            {s.ask.randomOpen}
          </Button>
          <Button variant="secondary" onClick={() => void random.go()} disabled={random.busy}>
            <Icon name="shuffle" />
            {s.ask.random}
          </Button>
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={pubmed}
              onChange={(e) => {
                setPub(e.target.checked);
                setPubmed(e.target.checked);
              }}
              className="size-4 accent-verified"
            />
            {s.ask.pubmed}
          </label>
          <span className="text-ink-muted">
            {s.ask.strengths(s.labels.strengths[strengths.ps3], s.labels.strengths[strengths.bs3])} ·{" "}
            <Link to="/settings" className="text-verified hover:underline">
              {s.ask.change}
            </Link>
          </span>
        </div>

        {(runner.running || runner.steps.length > 0) && !decline && !runner.error && (
          <div className="mt-8">
            <SectionHead title={s.ask.running} />
            <AgentProgress steps={runner.steps} running={runner.running} />
          </div>
        )}
        {runner.error && (
          <div className="mt-6">
            <ErrorBox error={runner.error} />
          </div>
        )}
        {decline && (
          <div role="alert" className="mt-6 border border-attention bg-surface p-4">
            <div className="flex items-start gap-3 font-sans text-body-md text-ink">
              <Icon name="info" className="text-attention" />
              <div>
                <p>{decline.message}</p>
                {decline.candidates && decline.candidates.length > 0 && (
                  <div className="mt-3">
                    <Label className="mb-2">{s.ask.pickOne}</Label>
                    <div className="flex flex-wrap gap-2">
                      {decline.candidates.map((c) => (
                        <Chip key={c.id} onClick={() => open(c.id)}>
                          {shortC(c.hgvs_c)} {c.hgvs_p ? `· ${shortP(c.hgvs_p)}` : ""}
                        </Chip>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {openEx.data && openEx.data.examples.length > 0 && (
        <section className="mt-12">
          <SectionHead title={s.ask.examplesOpen} />
          <ExampleGrid items={openEx.data.examples} onPick={open} cols="lg:grid-cols-4" tested={meta.data?.testedExons} />
        </section>
      )}

      {examples.length > 0 && (
        <section className="mt-10">
          <SectionHead title={s.ask.examples} />
          <ExampleGrid items={examples} onPick={open} cols="lg:grid-cols-5" />
        </section>
      )}

      <section className="mt-12">
        <SectionHead title={s.ask.browse} right={list.data ? s.ask.showing(rows.shown.length, rows.total) : undefined} />
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder={s.ask.search}
          dir="ltr"
          className="mb-3 w-full max-w-sm border border-hairline-strong bg-surface px-3 py-2 font-mono text-code-md text-ink placeholder:text-ink-muted/70"
        />
        {list.error && <ErrorBox error={list.error} onRetry={list.reload} />}
        <div className="overflow-x-auto border-t border-ink">
          <table className="w-full border-collapse font-sans text-body-sm">
            <thead>
              <tr className="border-b border-hairline">
                {[s.ask.cols.c, s.ask.cols.p, s.ask.cols.type, s.ask.cols.exon, s.ask.cols.lab].map((h) => (
                  <th key={h} className="py-2 pe-4 text-start text-label-sm font-semibold uppercase text-ink-muted">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.shown.map((v) => (
                <tr key={v.id} onClick={() => open(v.id)} className="cursor-pointer border-b border-hairline hover:bg-surface">
                  <td className="py-2 pe-4">
                    <Link to={`/v/${v.id}/plan`} className="font-mono text-code-md text-ink hover:text-verified" onClick={(e) => e.stopPropagation()}>
                      <bdi dir="ltr">{shortC(v.hgvs_c)}</bdi>
                    </Link>
                  </td>
                  <td className="py-2 pe-4">
                    <Mono className="text-code-md text-ink-muted">{shortP(v.hgvs_p) ?? "—"}</Mono>
                  </td>
                  <td className="py-2 pe-4 text-ink">{s.labels.types[v.type] ?? v.type}</td>
                  <td className="py-2 pe-4">
                    <Mono>{num(v.exon)}</Mono>
                  </td>
                  <td className="py-2 pe-4">
                    <span className={cx("inline-flex items-center gap-1.5", v.hiddenLabResult ? "text-ink" : "text-ink-muted")}>
                      <Icon name={v.hiddenLabResult ? "lock" : "lock_open"} />
                      {v.hiddenLabResult ? s.ask.hidden : s.ask.public}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function ExampleGrid({ items, onPick, cols, tested }: { items: VariantSummary[]; onPick: (id: string) => void; cols: string; tested?: number[] }) {
  const { s } = useI18n();
  return (
    <div className={`grid gap-px border border-hairline bg-hairline sm:grid-cols-2 ${cols}`}>
      {items.map((v) => (
        <button key={v.id} type="button" onClick={() => onPick(v.id)} className="bg-surface p-4 text-start hover:bg-canvas">
          <Mono className="block text-code-md font-semibold text-ink">{shortC(v.hgvs_c)}</Mono>
          <Mono className="block text-code-sm text-ink-muted">{shortP(v.hgvs_p) ?? "—"}</Mono>
          <span className="mt-2 block font-sans text-label-md text-ink-muted">
            {s.labels.types[v.type] ?? v.type} · exon {v.exon}
          </span>
          {tested && !tested.includes(v.exon) && (
            <span className="mt-1 inline-flex items-center gap-1 font-sans text-label-sm uppercase text-attention-ink">
              <Icon name="warning" className="text-[14px]!" />
              {s.case.outsideBadge}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
