import { useMemo } from "react";
import * as THREE from "three";
import { useTownStore } from "../store/useTownStore";
import type { Building } from "../../world/types";

const WALL_COLORS = ["#f0ebe3", "#e4ddd4", "#d8d0c6", "#ece5db", "#ddd6cc", "#f4ede4"];
const GLASS_COLOR = "#b8c8d4";
const ROOF_COLOR = "#c0bbb4";
const HIGHLIGHT_COLOR = "#3a8fd4";
const GABLE_ROOF_HEIGHT = 1.8;

function gableGeometry(w: number, d: number, h: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const hw = w / 2;
  const hd = d / 2;
  const verts = new Float32Array([
    -hw, 0, hd,  hw, 0, hd,  0, h, hd,
     hw, 0, -hd, -hw, 0, -hd,  0, h, -hd,
    -hw, 0, -hd, -hw, 0, hd,  0, h, hd,
    -hw, 0, -hd,  0, h, hd,  0, h, -hd,
     hw, 0, hd,  hw, 0, -hd,  0, h, -hd,
     hw, 0, hd,  0, h, -hd,  0, h, hd,
  ]);
  g.setAttribute("position", new THREE.BufferAttribute(verts, 3));
  g.computeVertexNormals();
  return g;
}

function BuildingMesh({ b, selected, onSelect }: {
  b: Building;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const wallColor = selected ? HIGHLIGHT_COLOR : WALL_COLORS[b.colorVariant % WALL_COLORS.length];
  const glassColor = selected ? "#6ab8f4" : GLASS_COLOR;
  const roofColor = selected ? "#2a6fa8" : ROOF_COLOR;

  const wallMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.85 }),
    [wallColor]
  );
  const glassMat = useMemo(
    () => new THREE.MeshStandardMaterial({
      color: glassColor,
      roughness: 0.2,
      metalness: 0.1,
      emissive: new THREE.Color(glassColor).multiplyScalar(0.15),
    }),
    [glassColor]
  );
  const roofMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.9 }),
    [roofColor]
  );

  const gableGeo = useMemo(
    () => (b.roofType === "gabled" ? gableGeometry(b.width, b.depth, GABLE_ROOF_HEIGHT) : null),
    [b.roofType, b.width, b.depth]
  );

  const bodyH = b.roofType === "gabled" ? b.height - GABLE_ROOF_HEIGHT : b.height;
  const glassRows = Math.max(1, Math.floor(bodyH / 3.5));
  const glassH = Math.min(1.4, (bodyH / glassRows) * 0.35);
  const floorH = bodyH / glassRows;
  const canopyW = Math.min(3, b.width * 0.5);

  return (
    <group
      position={[b.position.x, 0, b.position.z]}
      rotation={[0, b.rotation, 0]}
      onClick={(e) => { e.stopPropagation(); onSelect(b.id); }}
    >
      <mesh position={[0, bodyH / 2, 0]} castShadow receiveShadow material={wallMat}>
        <boxGeometry args={[b.width, bodyH, b.depth]} />
      </mesh>

      {Array.from({ length: glassRows }, (_, i) => {
        const y = floorH * i + floorH * 0.55;
        if (y + glassH > bodyH) return null;
        const glassW = b.width * 0.72;
        const glassD = 0.04;
        const sideD = b.depth * 0.72;
        return (
          <group key={i}>
            <mesh position={[0, y, b.depth / 2 + 0.01]} material={glassMat}>
              <boxGeometry args={[glassW, glassH, glassD]} />
            </mesh>
            <mesh position={[0, y, -b.depth / 2 - 0.01]} material={glassMat}>
              <boxGeometry args={[glassW, glassH, glassD]} />
            </mesh>
            <mesh position={[b.width / 2 + 0.01, y, 0]} material={glassMat}>
              <boxGeometry args={[glassD, glassH, sideD]} />
            </mesh>
            <mesh position={[-b.width / 2 - 0.01, y, 0]} material={glassMat}>
              <boxGeometry args={[glassD, glassH, sideD]} />
            </mesh>
          </group>
        );
      })}

      {b.roofType === "flat" ? (
        <mesh position={[0, bodyH + 0.05, 0]} receiveShadow material={roofMat}>
          <boxGeometry args={[b.width + 0.1, 0.1, b.depth + 0.1]} />
        </mesh>
      ) : (
        gableGeo && (
          <mesh position={[0, bodyH + GABLE_ROOF_HEIGHT / 2, 0]} castShadow geometry={gableGeo} material={roofMat} />
        )
      )}

      <mesh position={[0, 2.8, b.depth / 2 + 0.4]} castShadow material={roofMat}>
        <boxGeometry args={[canopyW, 0.15, 0.8]} />
      </mesh>
    </group>
  );
}

export function BuildingRenderer({ buildings }: { buildings: Building[] }) {
  const selectedBuildingId = useTownStore((s) => s.selectedBuildingId);
  const selectBuilding = useTownStore((s) => s.selectBuilding);

  return (
    <group>
      {buildings.map((b) => (
        <BuildingMesh
          key={b.id}
          b={b}
          selected={b.id === selectedBuildingId}
          onSelect={selectBuilding}
        />
      ))}
    </group>
  );
}
