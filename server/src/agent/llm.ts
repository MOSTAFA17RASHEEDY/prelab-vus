// LLM access for the agent workflow. Bring-your-own-key only: the visitor's
// Gemini key arrives per request (X-Gemini-Api-Key header), is used for that
// request only, and is never stored or logged. No server-side key exists.

/** Free-tier "lite latest" alias, as in the Genomic Evidence Copilot project
 * (lite models get the higher free daily quota; the alias survives model retirements). */
export const GEMINI_MODEL = "gemini-flash-lite-latest";

export interface LlmClient {
  readonly model: string;
  /** Returns JSON that follows `schema` (Gemini OpenAPI-subset schema). */
  generateJson<T>(prompt: string, schema: object): Promise<T>;
}

export class LlmError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    /** The key itself was refused: skip later LLM calls in this run. */
    readonly keyRejected: boolean,
  ) {
    super(message);
    this.name = "LlmError";
  }
}

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export class GeminiClient implements LlmClient {
  readonly model = GEMINI_MODEL;
  constructor(
    private readonly apiKey: string,
    private readonly fetchImpl: FetchLike = fetch,
    private readonly timeoutMs = 25_000,
  ) {}

  async generateJson<T>(prompt: string, schema: object): Promise<T> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent`;
    const body = JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json", responseSchema: schema, temperature: 0 },
    });
    let res: Response | undefined;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        res = await this.fetchImpl(url, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": this.apiKey },
          body,
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (e) {
        throw new LlmError(`Gemini request failed: ${e instanceof Error ? e.name : "network error"}`, null, false);
      }
      // One retry for a quota burst or an overloaded model.
      if (res.ok || (res.status !== 429 && res.status !== 503) || attempt === 1) break;
      await new Promise((r) => setTimeout(r, 2000));
    }
    if (!res!.ok) {
      const status = res!.status;
      // 401/403: key refused. 400: refused only if Google says the key is invalid.
      let keyRejected = status === 401 || status === 403;
      if (status === 400) keyRejected = /API[_ ]?key/i.test(await res!.text().catch(() => ""));
      throw new LlmError(`Gemini returned HTTP ${status}`, status, keyRejected);
    }
    const data = (await res!.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    if (!text) throw new LlmError("Gemini returned no content", res!.status, false);
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new LlmError("Gemini returned invalid JSON", res!.status, false);
    }
  }
}

// --- Output schemas (Gemini OpenAPI subset) -------------------------------------

const citedSentence = {
  type: "OBJECT",
  properties: { text: { type: "STRING" }, cites: { type: "ARRAY", items: { type: "STRING" } } },
  required: ["text", "cites"],
};

export const INTAKE_SCHEMA = {
  type: "OBJECT",
  properties: {
    gene: { type: "STRING", nullable: true },
    variant: { type: "STRING", nullable: true },
    goal: { type: "STRING" },
  },
  required: ["gene", "variant", "goal"],
};

export const DESIGNER_SCHEMA = citedSentence;

export const CRITIC_SCHEMA = {
  type: "OBJECT",
  properties: { warnings: { type: "ARRAY", items: citedSentence } },
  required: ["warnings"],
};

export const WRITER_SCHEMA = {
  type: "OBJECT",
  properties: { sentences: { type: "ARRAY", items: citedSentence } },
  required: ["sentences"],
};
