/**
 * Bridge between the service worker registration (main.tsx) and the UI.
 * A new version waits until the user taps "Update", so it never replaces the app mid-entry.
 */
type Listener = () => void;
let apply: (() => void) | null = null;
const listeners = new Set<Listener>();

export function setUpdateReady(fn: () => void) {
  apply = fn;
  listeners.forEach((l) => l());
}
export const updateReady = () => apply !== null;
export const applyUpdate = () => apply?.();
export function onUpdateReady(l: Listener) { listeners.add(l); return () => { listeners.delete(l); }; }
