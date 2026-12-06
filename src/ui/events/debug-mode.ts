/**
 * Developer controls (manual triggering, forced weather, event surgery) are
 * reachable in the dev server, or in a production build only behind ?debug=1.
 */
export function isDebugMode(search = typeof window === "undefined" ? "" : window.location.search): boolean {
  const env = (import.meta as { env?: { DEV?: boolean } }).env;
  if (env?.DEV === true) return true;
  return new URLSearchParams(search).get("debug") === "1";
}
