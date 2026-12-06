import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useSimulationStore } from "../store/useSimulationStore";
import { MAX_STALL_GOODS, type MarketStallSnapshot } from "../../simulation/events/stall-system";

/** One instanced batch covers every part of every stall the planner may place. */
const CAPACITY = 64;
const GOODS_CAPACITY = CAPACITY * MAX_STALL_GOODS;
const PARTS_CAPACITY = CAPACITY * 4 + GOODS_CAPACITY;
/** Seconds between reads; stalls only appear when an event opens. */
const REFRESH_SECONDS = 0.5;

const PART = new THREE.BoxGeometry(1, 1, 1);
const POST_COLOUR = "#7b5a3c";

/** One crate colour per seasonal good; the counter stays wood. */
const GOODS_COLOURS: Record<string, string> = {
  zongzi: "#6f8a4b",
  mooncake: "#b8863f",
  "festival-lantern": "#b64832",
  "peach-wood-charm": "#a94b3f",
  "mugwort-bundle": "#7d9a62",
  lamp: "#c9a25a",
};

const TRADE_COLOURS: Record<string, string> = {
  restaurant: "#c56a48",
  teahouse: "#6f9b74",
  storefront: "#c9a25a",
  pharmacy: "#7fa4a8",
  workshop: "#9c8264",
  inn: "#8291b5",
  warehouse: "#9a9a92",
};

/**
 * The awnings, counters, posts and goods of a running market.
 *
 * Positions come from the stall system's planner, which already kept them off
 * buildings, bridges and the river; nothing is placed here. Every part shares
 * one instanced box and one material: a bazaar of eighteen merchants costs one
 * draw call, including the shadow pass, and writes no React state per frame.
 */
export function MarketStalls() {
  const material = useMemo(
    () => new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, flatShading: true }),
    [],
  );
  const parts = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colour = useMemo(() => new THREE.Color(), []);
  const elapsed = useRef(0);

  useEffect(() => () => material.dispose(), [material]);

  useFrame((_, delta) => {
    const mesh = parts.current;
    if (!mesh) return;
    elapsed.current += delta;
    if (elapsed.current < REFRESH_SECONDS) return;
    elapsed.current = 0;
    const stalls = useSimulationStore.getState().simulation?.engine.stallSnapshot() ?? [];
    let drawn = 0;
    for (const stall of stalls) {
      placeAwning(stall, drawn, dummy, colour, mesh);
      drawn += 1;
    }
    for (const stall of stalls) {
      if (!stall.isOpen) continue;
      placeCounter(stall, drawn, dummy, colour, mesh);
      drawn += 1;
      placePosts(stall, drawn, dummy, colour, mesh);
      drawn += 2;
    }
    for (const stall of stalls) {
      if (!stall.isOpen) continue;
      drawn += placeGoods(stall, drawn, dummy, colour, mesh);
    }
    mesh.count = drawn;
    mesh.visible = drawn > 0;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={parts}
      name="market-stall-parts"
      args={[PART, material, PARTS_CAPACITY]}
      frustumCulled={false}
      castShadow
    />
  );
}

function placeAwning(
  stall: MarketStallSnapshot,
  index: number,
  dummy: THREE.Object3D,
  colour: THREE.Color,
  mesh: THREE.InstancedMesh,
): void {
  if (index >= PARTS_CAPACITY) return;
  dummy.position.set(stall.x, 2.15, stall.z);
  dummy.rotation.set(0, stall.rotation, 0);
  dummy.scale.set(2.9, 0.08, 2.1);
  dummy.updateMatrix();
  mesh.setMatrixAt(index, dummy.matrix);
  colour.set(stall.isOpen ? TRADE_COLOURS[stall.businessType] ?? "#b9a37c" : "#8f8f88").multiplyScalar(0.9);
  mesh.setColorAt(index, colour);
}

function placeCounter(
  stall: MarketStallSnapshot,
  index: number,
  dummy: THREE.Object3D,
  colour: THREE.Color,
  mesh: THREE.InstancedMesh,
): void {
  if (index >= PARTS_CAPACITY) return;
  dummy.position.set(stall.x, 0.45, stall.z);
  dummy.rotation.set(0, stall.rotation, 0);
  dummy.scale.set(2.3, 0.9, 0.75);
  dummy.updateMatrix();
  mesh.setMatrixAt(index, dummy.matrix);
  colour.set("#a9835a");
  mesh.setColorAt(index, colour);
}

function placeGoods(
  stall: MarketStallSnapshot,
  start: number,
  dummy: THREE.Object3D,
  colour: THREE.Color,
  mesh: THREE.InstancedMesh,
): number {
  const count = Math.min(stall.goods.length, MAX_STALL_GOODS);
  const cos = Math.cos(stall.rotation);
  const sin = Math.sin(stall.rotation);
  let drawn = start;
  let placed = 0;
  for (let i = 0; i < count; i += 1) {
    if (drawn >= PARTS_CAPACITY) break;
    const line = stall.goods[i]!;
    const offset = (i - (count - 1) / 2) * 0.58;
    dummy.position.set(stall.x + cos * offset, 1.03, stall.z - sin * offset);
    dummy.rotation.set(0, stall.rotation, 0);
    dummy.scale.set(0.34, 0.24, 0.34);
    dummy.updateMatrix();
    mesh.setMatrixAt(drawn, dummy.matrix);
    colour.set(GOODS_COLOURS[line.goodsId] ?? "#b9a37c");
    mesh.setColorAt(drawn, colour);
    drawn += 1;
    placed += 1;
  }
  return placed;
}

function placePosts(
  stall: MarketStallSnapshot,
  index: number,
  dummy: THREE.Object3D,
  colour: THREE.Color,
  mesh: THREE.InstancedMesh,
): void {
  const cos = Math.cos(stall.rotation);
  const sin = Math.sin(stall.rotation);
  for (let side = 0; side < 2; side += 1) {
    if (index + side >= PARTS_CAPACITY) break;
    const offset = side === 0 ? -1.05 : 1.05;
    dummy.position.set(stall.x + cos * offset, 1.05, stall.z - sin * offset);
    dummy.rotation.set(0, stall.rotation, 0);
    dummy.scale.set(0.12, 2.1, 0.12);
    dummy.updateMatrix();
    mesh.setMatrixAt(index + side, dummy.matrix);
    colour.set(POST_COLOUR);
    mesh.setColorAt(index + side, colour);
  }
}
