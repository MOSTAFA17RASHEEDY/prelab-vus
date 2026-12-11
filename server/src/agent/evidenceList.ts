// The shared evidence list: every fact the code produced, with a short ref
// (E1, E2, ...) for the LLM to cite and the long ID used elsewhere
// (e.g. SimResult.evidenceIds). The LLM may cite only refs in this list.

export type EvidenceKind =
  | "variant"
  | "split"
  | "region"
  | "clinvar"
  | "gnomad"
  | "alphamissense"
  | "acmg"
  | "not_evaluated"
  | "experiment"
  | "design_rule"
  | "prediction"
  | "benchmark"
  | "what_if"
  | "pubmed";

export interface EvidenceEntry {
  ref: string;
  id: string;
  kind: EvidenceKind;
  text: string;
}

/** Builds new entries numbered after the ones already in the state. */
export class EvidenceBuilder {
  readonly added: EvidenceEntry[] = [];
  constructor(private readonly existing: readonly EvidenceEntry[]) {}

  add(id: string, kind: EvidenceKind, text: string): string {
    const prior = [...this.existing, ...this.added].find((e) => e.id === id);
    if (prior) return prior.ref;
    const ref = `E${this.existing.length + this.added.length + 1}`;
    this.added.push({ ref, id, kind, text });
    return ref;
  }
}

export const refOf = (list: readonly EvidenceEntry[], id: string) => list.find((e) => e.id === id)?.ref;
export const refsOfKind = (list: readonly EvidenceEntry[], kind: EvidenceKind) => list.filter((e) => e.kind === kind).map((e) => e.ref);

/** "[E1] text" lines for prompts. */
export function evidenceForPrompt(list: readonly EvidenceEntry[]): string {
  return list.map((e) => `[${e.ref}] ${e.text}`).join("\n");
}
