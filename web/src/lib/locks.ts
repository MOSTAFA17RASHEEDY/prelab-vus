// The browser's LockStore (shared code) on top of localStorage, plus a tiny
// change signal so pages re-read locks and reveals after an update.

import { useEffect, useState } from "react";

import { LockStore } from "../shared/lock.js";
import { browserStore } from "./storage";

export const lockStore = new LockStore(browserStore);

const EVENT = "prelab:locks-changed";
export function notifyLocksChanged(): void {
  window.dispatchEvent(new Event(EVENT));
}

/** Re-renders when locks or reveals change (in this tab or another tab). */
export function useLocksVersion(): number {
  const [v, setV] = useState(0);
  useEffect(() => {
    const bump = () => setV((x) => x + 1);
    window.addEventListener(EVENT, bump);
    window.addEventListener("storage", bump);
    return () => {
      window.removeEventListener(EVENT, bump);
      window.removeEventListener("storage", bump);
    };
  }, []);
  return v;
}

/** Re-renders when the saved Gemini key changes. */
export const KEY_EVENT = "prelab:key-changed";
export function useKeyVersion(): number {
  const [v, setV] = useState(0);
  useEffect(() => {
    const bump = () => setV((x) => x + 1);
    window.addEventListener(KEY_EVENT, bump);
    window.addEventListener("storage", bump);
    return () => {
      window.removeEventListener(KEY_EVENT, bump);
      window.removeEventListener("storage", bump);
    };
  }, []);
  return v;
}
