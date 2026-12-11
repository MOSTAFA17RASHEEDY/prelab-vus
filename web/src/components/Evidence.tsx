// Cited sentences and the evidence list they point to. A sentence can cite
// only entries the code produced (checked on the server); here the chips let
// the reader jump to the exact fact.

import { createContext, useContext, useState, type ReactNode } from "react";

import type { CitedSentence, EvidenceEntry } from "../lib/types";
import { useI18n } from "../lib/i18n";
import { Chip, cx, Label } from "./ui";

interface Focus {
  active: string | null;
  setActive: (ref: string | null) => void;
  byRef: Map<string, EvidenceEntry>;
}
const FocusCtx = createContext<Focus>({ active: null, setActive: () => {}, byRef: new Map() });

export function EvidenceProvider({ evidence, children }: { evidence: EvidenceEntry[]; children: ReactNode }) {
  const [active, setActive] = useState<string | null>(null);
  return <FocusCtx.Provider value={{ active, setActive, byRef: new Map(evidence.map((e) => [e.ref, e])) }}>{children}</FocusCtx.Provider>;
}

export function CiteChips({ cites }: { cites: string[] }) {
  const { active, setActive, byRef } = useContext(FocusCtx);
  if (cites.length === 0) return null;
  return (
    <span className="ms-1.5 inline-flex flex-wrap gap-1 align-baseline">
      {cites.map((r) => (
        <Chip
          key={r}
          active={active === r}
          title={byRef.get(r)?.text}
          onClick={() => {
            setActive(active === r ? null : r);
            document.getElementById(`ev-${r}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
          }}
        >
          {r}
        </Chip>
      ))}
    </span>
  );
}

export function Sentence({ sentence, className }: { sentence: CitedSentence; className?: string }) {
  return (
    <span className={className}>
      {sentence.text}
      <CiteChips cites={sentence.cites} />
    </span>
  );
}

const KIND_MARK: Record<string, string> = {
  prediction: "border-attention border-dashed",
  benchmark: "border-hairline-strong",
};

/** The margin column: every fact, in order, with its ref. */
export function EvidenceList({ evidence }: { evidence: EvidenceEntry[] }) {
  const { s } = useI18n();
  const { active, setActive } = useContext(FocusCtx);
  return (
    <div>
      <Label className="mb-1">{s.plan.evidence}</Label>
      <p className="mb-3 font-sans text-body-sm text-ink-muted">{s.plan.evidenceNote}</p>
      <ol className="border-t border-hairline">
        {evidence.map((e) => (
          <li
            id={`ev-${e.ref}`}
            key={e.ref}
            dir="ltr"
            onClick={() => setActive(active === e.ref ? null : e.ref)}
            className={cx(
              "grid cursor-pointer grid-cols-[2.25rem_1fr] gap-2 border-b border-hairline py-2 text-left transition-colors",
              active === e.ref ? "bg-verified/10" : "hover:bg-canvas",
            )}
          >
            <span className={cx("h-fit border px-1 text-center font-mono text-code-sm text-ink", KIND_MARK[e.kind] ?? "border-ink/40")}>{e.ref}</span>
            <span className="min-w-0 font-sans text-body-sm break-words text-ink">
              {e.text}
              <span className="mt-0.5 block font-mono text-code-sm break-all text-ink-muted">{e.id}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
