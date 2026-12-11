import type { NodeName, TraceStep } from "../lib/types";
import { useI18n } from "../lib/i18n";
import { cx, Mono } from "./ui";

export const NODE_ORDER: NodeName[] = ["intake", "researcher", "predictor", "designer", "virtualExperimenter", "critic", "writer"];

/**
 * The fixed workflow, step by step. Live while running (steps arrive as they
 * finish), and the same table afterwards as the record of how the plan was made.
 */
export function AgentProgress({ steps, running, declined }: { steps: TraceStep[]; running: boolean; declined?: boolean }) {
  const { s } = useI18n();
  const done = new Map(steps.map((x) => [x.node, x]));
  const firstOpen = NODE_ORDER.find((n) => !done.has(n));
  return (
    <ol className="border-t border-hairline">
      {NODE_ORDER.map((node, i) => {
        const step = done.get(node);
        const active = running && node === firstOpen;
        const skipped = !running && !step && (declined || steps.length > 0);
        return (
          <li key={node} className={cx("grid grid-cols-[1.5rem_1fr_auto] items-start gap-x-3 border-b border-hairline py-2.5 font-sans", skipped && "opacity-45")}>
            <span className="pt-0.5">
              {step ? (
                <span className="flex size-4 items-center justify-center bg-verified text-white">
                  <svg viewBox="0 0 12 12" className="size-3" aria-hidden>
                    <path d="M2.5 6.2 5 8.5 9.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
                  </svg>
                </span>
              ) : active ? (
                <span className="pulse block size-4 border border-verified bg-verified/20" />
              ) : (
                <span className="block size-4 border border-hairline-strong" />
              )}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-3">
                <Mono className="text-code-sm text-ink-muted">{String(i + 1).padStart(2, "0")}</Mono>
                <span className="text-label-lg font-semibold text-ink">{s.plan.nodes[node]}</span>
                {step && <span className={cx("text-label-md", step.llm.startsWith("used") ? "text-verified" : "text-ink-muted")}>{s.plan.llmState[step.llm]}</span>}
              </div>
              {step && (
                <p dir="ltr" className="mt-0.5 text-start font-sans text-body-sm text-ink-muted [unicode-bidi:plaintext]">
                  {step.summary}
                </p>
              )}
            </div>
            <Mono className="pt-0.5 text-code-sm text-ink-muted">{step ? `${step.ms} ms` : active ? "…" : ""}</Mono>
          </li>
        );
      })}
    </ol>
  );
}
