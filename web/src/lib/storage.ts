// Everything Foresay keeps lives in THIS browser's localStorage. Nothing is
// stored on the server. The Gemini key is sent only as a request header.

import type { FunctionalStrengths } from "../shared/worthIt.js";
import { DEFAULT_FUNCTIONAL_STRENGTHS } from "../shared/worthIt.js";

export type Lang = "en" | "ar";

const K = {
  key: "prelab.geminiKey",
  client: "prelab.clientId",
  lang: "prelab.lang",
  strengths: "prelab.strengths",
  pubmed: "prelab.pubmed",
  revealDetails: "prelab.revealDetails.v1",
};

function get(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function set(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode: settings just do not persist */
  }
}
function remove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export const getApiKey = () => get(K.key);
export const setApiKey = (k: string) => set(K.key, k.trim());
export const clearApiKey = () => remove(K.key);

export function getClientId(): string {
  const existing = get(K.client);
  if (existing) return existing;
  const id = crypto.randomUUID();
  set(K.client, id);
  return id;
}

export const getLang = (): Lang => (get(K.lang) === "ar" ? "ar" : "en");
export const setLangStored = (l: Lang) => set(K.lang, l);

export function getStrengths(): FunctionalStrengths {
  try {
    const v = JSON.parse(get(K.strengths) ?? "null") as FunctionalStrengths | null;
    if (v && typeof v.ps3 === "string" && typeof v.bs3 === "string") return v;
  } catch {
    /* fall through */
  }
  return { ...DEFAULT_FUNCTIONAL_STRENGTHS };
}
export const setStrengths = (s: FunctionalStrengths) => set(K.strengths, JSON.stringify(s));

export const getPubmed = () => get(K.pubmed) === "1";
export const setPubmed = (on: boolean) => set(K.pubmed, on ? "1" : "0");

/** Server reveal responses, kept so the comparison page survives a reload. */
export function getRevealDetail<T>(lockSha: string): T | null {
  try {
    const all = JSON.parse(get(K.revealDetails) ?? "{}") as Record<string, T>;
    return all[lockSha] ?? null;
  } catch {
    return null;
  }
}
export function setRevealDetail(lockSha: string, detail: unknown): void {
  let all: Record<string, unknown> = {};
  try {
    all = JSON.parse(get(K.revealDetails) ?? "{}") as Record<string, unknown>;
  } catch {
    /* start fresh */
  }
  all[lockSha] = detail;
  set(K.revealDetails, JSON.stringify(all));
}

export const LOCAL_KEYS = K;
export const browserStore = { getItem: get, setItem: set };
