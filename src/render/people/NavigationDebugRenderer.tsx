import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { NavigationAssets } from "../../world/navigation/navigation-types";
import { useSimulationStore } from "../store/useSimulationStore";
import { usePedestrianUiStore } from "../../ui/stores/pedestrian-ui-store";

const EDGE_COLOR = "#1c4f6b";
const NODE_COLOR = "#1f8a4c";
const BRIDGE_COLOR = "#a3401f";
const ENTRANCE_COLOR = "#c9741a";
const PATH_COLOR = "#3f7a12";
const DIRECTION_COLOR = "#c02f18";
const PATH_REBUILD_MS = 400;
const MAX_PATH_POINTS = 4096;
const MAX_DIRECTION_POINTS = 2048;

function networkGeometry(assets: NavigationAssets): THREE.BufferGeometry {
  const positions: number[] = [];
  for (const edge of assets.network.edges) {
    for (let index = 0; index < edge.points.length - 1; index += 1) {
      const a = edge.points[index];
      const b = edge.points[index + 1];
      positions.push(a.x, a.y + 0.14, a.z, b.x, b.y + 0.14, b.z);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  return geometry;
}

function nodeGeometry(assets: NavigationAssets): THREE.BufferGeometry {
  const positions: number[] = [];
  for (const node of assets.network.nodes) positions.push(node.position.x, node.position.y + 0.2, node.position.z);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  return geometry;
}

function bridgeGeometry(assets: NavigationAssets): THREE.BufferGeometry {
  const positions: number[] = [];
  for (const edge of assets.network.edges) {
    if (edge.kind !== "bridge") continue;
    for (let index = 0; index < edge.points.length - 1; index += 1) {
      const a = edge.points[index];
      const b = edge.points[index + 1];
      positions.push(a.x, a.y + 0.3, a.z, b.x, b.y + 0.3, b.z);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  return geometry;
}

function entranceGeometry(assets: NavigationAssets): THREE.BufferGeometry {
  const positions: number[] = [];
  for (const entrance of assets.entrances) {
    const { x, z } = entrance.position;
    positions.push(x, 0.1, z, x, 1.6, z);
    positions.push(x - 0.4, 1.6, z, x + 0.4, 1.6, z, x, 1.6, z - 0.4, x, 1.6, z + 0.4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  return geometry;
}

function emptyDynamic(count: number): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setDrawRange(0, 0);
  return geometry;
}

/**
 * Debug layers for the walk network, building entrances, every live route and
 * each walking direction. Everything is off by default and the route buffers are
 * refreshed on a timer, never per frame.
 */
export function NavigationDebugRenderer({ assets }: { assets: NavigationAssets | null }) {
  const walkNetwork = usePedestrianUiStore((state) => state.debugLayers.walkNetwork);
  const entrances = usePedestrianUiStore((state) => state.debugLayers.entrances);
  const showPaths = usePedestrianUiStore((state) => state.debugLayers.paths);

  const staticGeometries = useMemo(() => {
    if (!assets) return null;
    return {
      edges: networkGeometry(assets),
      bridge: bridgeGeometry(assets),
      nodes: nodeGeometry(assets),
      entrances: entranceGeometry(assets),
    };
  }, [assets]);

  useEffect(() => {
    if (!staticGeometries) return;
    return () => {
      staticGeometries.edges.dispose();
      staticGeometries.bridge.dispose();
      staticGeometries.nodes.dispose();
      staticGeometries.entrances.dispose();
    };
  }, [staticGeometries]);

  const dynamic = useMemo(
    () => ({
      paths: emptyDynamic(MAX_PATH_POINTS),
      directions: emptyDynamic(MAX_DIRECTION_POINTS),
    }),
    []
  );

  useEffect(() => {
    return () => {
      dynamic.paths.dispose();
      dynamic.directions.dispose();
    };
  }, [dynamic]);

  const lastBuild = useRef(0);

  useFrame((state) => {
    if (!showPaths) return;
    const now = state.clock.elapsedTime * 1000;
    if (now - lastBuild.current < PATH_REBUILD_MS) return;
    lastBuild.current = now;

    const engine = useSimulationStore.getState().simulation?.engine;
    if (!engine) return;

    const pathPositions = dynamic.paths.getAttribute("position") as THREE.BufferAttribute;
    const pathArray = pathPositions.array as Float32Array;
    const directionPositions = dynamic.directions.getAttribute("position") as THREE.BufferAttribute;
    const directionArray = directionPositions.array as Float32Array;
    let pathCursor = 0;
    let directionCursor = 0;

    for (const transform of engine.pedestrianTransforms()) {
      const path = engine.navigationPathFor(transform.residentId);
      if (path) {
        for (let index = 0; index < path.points.length - 1 && pathCursor + 1 < MAX_PATH_POINTS; index += 1) {
          const a = path.points[index];
          const b = path.points[index + 1];
          pathArray[pathCursor * 3] = a.x;
          pathArray[pathCursor * 3 + 1] = a.y + 0.5;
          pathArray[pathCursor * 3 + 2] = a.z;
          pathCursor += 1;
          pathArray[pathCursor * 3] = b.x;
          pathArray[pathCursor * 3 + 1] = b.y + 0.5;
          pathArray[pathCursor * 3 + 2] = b.z;
          pathCursor += 1;
        }
      }
      if (transform.walking && directionCursor + 1 < MAX_DIRECTION_POINTS) {
        const { x, y, z } = transform.position;
        const heading = transform.rotation;
        directionArray[directionCursor * 3] = x;
        directionArray[directionCursor * 3 + 1] = y + 1.9;
        directionArray[directionCursor * 3 + 2] = z;
        directionCursor += 1;
        directionArray[directionCursor * 3] = x + Math.sin(heading) * 1.1;
        directionArray[directionCursor * 3 + 1] = y + 1.9;
        directionArray[directionCursor * 3 + 2] = z + Math.cos(heading) * 1.1;
        directionCursor += 1;
      }
    }

    pathPositions.needsUpdate = true;
    directionPositions.needsUpdate = true;
    dynamic.paths.setDrawRange(0, pathCursor);
    dynamic.directions.setDrawRange(0, directionCursor);
  });

  return (
    <group name="navigation-debug">
      {showPaths && (
        <>
          <lineSegments geometry={dynamic.paths}>
            <lineBasicMaterial color={PATH_COLOR} transparent opacity={0.85} />
          </lineSegments>
          <lineSegments geometry={dynamic.directions}>
            <lineBasicMaterial color={DIRECTION_COLOR} transparent opacity={0.9} />
          </lineSegments>
        </>
      )}
      {walkNetwork && staticGeometries && (
        <>
          <lineSegments geometry={staticGeometries.edges}>
            <lineBasicMaterial color={EDGE_COLOR} transparent opacity={0.8} />
          </lineSegments>
          <lineSegments geometry={staticGeometries.bridge}>
            <lineBasicMaterial color={BRIDGE_COLOR} />
          </lineSegments>
          <points geometry={staticGeometries.nodes}>
            <pointsMaterial color={NODE_COLOR} size={0.9} sizeAttenuation />
          </points>
        </>
      )}
      {entrances && staticGeometries && (
        <lineSegments geometry={staticGeometries.entrances}>
          <lineBasicMaterial color={ENTRANCE_COLOR} transparent opacity={0.9} />
        </lineSegments>
      )}
    </group>
  );
}
