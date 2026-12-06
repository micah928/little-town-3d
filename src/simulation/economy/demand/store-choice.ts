import { DEFAULT_DEMAND_WEIGHTS, type DemandWeights, type StoreCandidate } from "./demand-types";

export interface ChoiceBounds {
  maxPrice: number;
  maxDistance: number;
}

/** Higher is better: cheap, close, in stock, and previously preferred. */
export function scoreCandidate(candidate: StoreCandidate, weights: DemandWeights, bounds: ChoiceBounds): number {
  const price = bounds.maxPrice > 0 ? 1 - candidate.unitPrice / bounds.maxPrice : 1;
  const walk = bounds.maxDistance > 0 ? 1 - candidate.distance / bounds.maxDistance : 1;
  const availability = candidate.available > 0 || candidate.madeToOrder ? 1 : 0;
  const preference = candidate.preferred ? 1 : 0;
  return (
    price * weights.price + walk * weights.walk + availability * weights.availability + preference * weights.preference
  );
}

export function chooseCandidate(
  candidates: StoreCandidate[],
  weights: DemandWeights = DEFAULT_DEMAND_WEIGHTS,
): StoreCandidate | null {
  if (candidates.length === 0) return null;
  const bounds: ChoiceBounds = {
    maxPrice: Math.max(...candidates.map((c) => c.unitPrice), 0),
    maxDistance: Math.max(...candidates.map((c) => c.distance), 0),
  };
  let best = candidates[0];
  let bestScore = scoreCandidate(best, weights, bounds);
  for (let index = 1; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    const score = scoreCandidate(candidate, weights, bounds);
    if (score > bestScore || (score === bestScore && candidate.distance < best.distance)) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}
