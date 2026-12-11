import { useCallback, useEffect, useRef, useState } from "react";

import { runPlanStream, savePlan } from "./api";
import { useI18n } from "./i18n";
import { getPubmed, getStrengths } from "./storage";
import type { PlanResult, TraceStep } from "./types";

/** Runs the 7-step workflow over SSE and keeps the live trace. */
export function usePlanRunner() {
  const { lang } = useI18n();
  const [steps, setSteps] = useState<TraceStep[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const ctrl = useRef<AbortController | null>(null);

  useEffect(() => () => ctrl.current?.abort(), []);

  const run = useCallback(
    async (target: { variantId?: string; question?: string }): Promise<PlanResult | null> => {
      ctrl.current?.abort();
      const c = new AbortController();
      ctrl.current = c;
      setSteps([]);
      setError(null);
      setRunning(true);
      try {
        const result = await runPlanStream({ ...target, lang, strengths: getStrengths(), pubmed: getPubmed() }, (s) => setSteps((prev) => [...prev, s]), c.signal);
        savePlan(result);
        return result;
      } catch (e) {
        if (!c.signal.aborted) setError(e instanceof Error ? e : new Error(String(e)));
        return null;
      } finally {
        if (ctrl.current === c) setRunning(false);
      }
    },
    [lang],
  );

  return { run, steps, running, error };
}
