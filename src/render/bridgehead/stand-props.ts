import * as THREE from "three";
import { NORTHERN_SONG_MATERIALS as M } from "../../data/styles/northern-song/material-config";

/** Stand furniture laid over the shipped dock-012 berth on the north bank. */
export const BRIDGEHEAD_STAND = {
  waterLevelY: -0.24,
  groundTopY: 0,
  riverbedY: -2.84,
  pier: { x: 11.6, z: 10.0, width: 4.2, length: 7.2, deckTopY: 0.3 },
  bench: { x: 14, z: -10.9, half: 0.45, topY: 0.5 },
  mooring: { x: 13.2, z: 6.6, topY: 1.2 },
} as const;

export interface StandProps {
  group: THREE.Group;
  dispose: () => void;
}

export function buildStandProps(): StandProps {
  const group = new THREE.Group();
  group.name = "bridgehead-stand-props";
  const plankMat = new THREE.MeshStandardMaterial({ color: M.deckPlank, roughness: 0.86 });
  const postMat = new THREE.MeshStandardMaterial({ color: M.timberDark, roughness: 0.9 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: M.stoneBank, roughness: 0.95 });
  const plankGeo = new THREE.BoxGeometry(1, 1, 1);
  const postGeo = new THREE.CylinderGeometry(1, 1, 1, 8);

  const pier = BRIDGEHEAD_STAND.pier;
  const boards = 16;
  const planks = new THREE.InstancedMesh(plankGeo, plankMat, boards);
  const matrix = new THREE.Matrix4();
  const boardDepth = pier.length / boards;
  for (let i = 0; i < boards; i += 1) {
    const z = pier.z - pier.length / 2 + boardDepth * (i + 0.5);
    matrix.compose(
      new THREE.Vector3(pier.x, pier.deckTopY - 0.05, z),
      new THREE.Quaternion(),
      new THREE.Vector3(pier.width, 0.1, boardDepth * 0.92),
    );
    planks.setMatrixAt(i, matrix);
  }
  planks.instanceMatrix.needsUpdate = true;
  group.add(planks);

  const pileCount = 8;
  const piles = new THREE.InstancedMesh(postGeo, postMat, pileCount);
  const pileHeight = pier.deckTopY - BRIDGEHEAD_STAND.riverbedY + 0.2;
  let index = 0;
  for (let ix = 0; ix < 2; ix += 1) {
    for (let iz = 0; iz < 4; iz += 1) {
      const x = pier.x + (ix === 0 ? -1 : 1) * (pier.width / 2 - 0.22);
      const z = pier.z - pier.length / 2 + 0.6 + iz * ((pier.length - 1.2) / 3);
      matrix.compose(
        new THREE.Vector3(x, pier.deckTopY - 0.05 - pileHeight / 2, z),
        new THREE.Quaternion(),
        new THREE.Vector3(0.15, pileHeight, 0.15),
      );
      piles.setMatrixAt(index, matrix);
      index += 1;
    }
  }
  piles.instanceMatrix.needsUpdate = true;
  group.add(piles);

  const bench = BRIDGEHEAD_STAND.bench;
  const benchMesh = new THREE.Mesh(plankGeo, stoneMat);
  benchMesh.position.set(bench.x, bench.topY - 0.25, bench.z);
  benchMesh.scale.set(bench.half * 2, 0.5, bench.half * 2);
  group.add(benchMesh);

  const mooring = BRIDGEHEAD_STAND.mooring;
  const mooringMesh = new THREE.Mesh(postGeo, postMat);
  mooringMesh.position.set(mooring.x, mooring.topY - 0.45, mooring.z);
  mooringMesh.scale.set(0.16, 0.9, 0.16);
  group.add(mooringMesh);

  return {
    group,
    dispose: () => {
      plankGeo.dispose();
      postGeo.dispose();
      plankMat.dispose();
      postMat.dispose();
      stoneMat.dispose();
    },
  };
}