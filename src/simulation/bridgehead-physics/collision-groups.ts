/**
 * Collision taxonomy shared by every dynamic body in the test stand. Rapier packs
 * membership in the high 16 bits and the filter mask in the low 16 bits.
 */

export const BODY_GROUP = {
  worker: 0x0001,
  crate: 0x0002,
  static: 0x0004,
  boat: 0x0008,
} as const;

export function collisionGroups(membership: number, filter: number): number {
  return ((membership << 16) | filter) >>> 0;
}