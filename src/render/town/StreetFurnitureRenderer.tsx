import { useMemo } from "react";
import * as THREE from "three";
import type { TownProp, PropKind } from "../../world/types";

/** The modern street kit. Historical props are drawn by their own renderer. */
type ModernPropKind = Extract<PropKind, "bush" | "lamp" | "bench" | "bin" | "sign">;

const KIND_SPECS: Record<
  ModernPropKind,
  { color: string; make: () => THREE.BufferGeometry; yOffset: number }
> = {
  bush: { color: "#7aa96a", make: () => new THREE.IcosahedronGeometry(0.5, 0), yOffset: 0.35 },
  lamp: {
    color: "#4a4a50",
    make: () => { const g = new THREE.CylinderGeometry(0.06, 0.08, 4.2, 6); g.translate(0, 2.1, 0); return g; },
    yOffset: 0,
  },
  bench: { color: "#9a7a5a", make: () => new THREE.BoxGeometry(1.6, 0.12, 0.45), yOffset: 0.45 },
  bin: { color: "#5c6b70", make: () => new THREE.CylinderGeometry(0.25, 0.25, 0.8, 8), yOffset: 0.4 },
  sign: {
    color: "#3c4a58",
    make: () => { const g = new THREE.CylinderGeometry(0.04, 0.04, 2.2, 4); g.translate(0, 1.1, 0); return g; },
    yOffset: 0,
  },
};

export function StreetFurnitureRenderer({ props }: { props: TownProp[] }) {
  const meshes = useMemo(() => {
    const groups = new Map<Exclude<PropKind, "tree">, TownProp[]>();
    for (const p of props) {
      if (p.kind === "tree") continue;
      const arr = groups.get(p.kind) ?? [];
      arr.push(p);
      groups.set(p.kind, arr);
    }

    const out: { kind: string; mesh: THREE.InstancedMesh }[] = [];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);

    for (const [kind, list] of groups) {
      if (!(kind in KIND_SPECS)) continue;
      const spec = KIND_SPECS[kind as ModernPropKind];
      const mesh = new THREE.InstancedMesh(spec.make(), new THREE.MeshStandardMaterial({ color: spec.color, roughness: 0.8 }), list.length);
      mesh.castShadow = kind !== "bush";
      list.forEach((prop, i) => {
        q.setFromAxisAngle(up, prop.rotation);
        p.set(prop.position.x, prop.position.y + spec.yOffset, prop.position.z);
        s.set(prop.scale, prop.scale, prop.scale);
        m.compose(p, q, s);
        mesh.setMatrixAt(i, m);
      });
      mesh.instanceMatrix.needsUpdate = true;
      out.push({ kind, mesh });
    }
    return out;
  }, [props]);

  return (
    <group>
      {meshes.map(({ kind, mesh }) => (
        <primitive key={kind} object={mesh} />
      ))}
    </group>
  );
}
