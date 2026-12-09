/** ?scene=bridgehead-physics-test — the standalone physics stand, off by default. */

export const BRIDGEHEAD_SCENE_FLAG = "bridgehead-physics-test";

export interface BridgeheadTestParams {
  readonly paused: boolean;
  readonly debug: boolean;
  readonly speedScale: number;
}

const DEFAULT_PARAMS: BridgeheadTestParams = { paused: false, debug: false, speedScale: 1 };

export function readBridgeheadTestParams(search: string): BridgeheadTestParams | null {
  const query = new URLSearchParams(search);
  if (query.get("scene") !== BRIDGEHEAD_SCENE_FLAG) return null;
  const rawSpeed = Number(query.get("speed") ?? 1);
  return {
    paused: query.get("paused") === "1",
    debug: query.get("debug") === "1",
    speedScale: Number.isFinite(rawSpeed) ? Math.max(0.5, Math.min(2, rawSpeed)) : 1,
  };
}

export function bridgeheadParamsOrDefault(search: string): BridgeheadTestParams {
  return readBridgeheadTestParams(search) ?? DEFAULT_PARAMS;
}
