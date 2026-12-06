import { useEffect, useMemo, useRef, type ReactElement } from "react";
import * as THREE from "three";
import { useCompoundUiStore } from "../../ui/stores/compound-ui-store";
import { useTownStore } from "../store/useTownStore";
import {
  COMPOUND_LINE_LIMIT,
  COMPOUND_MARKER_LIMIT,
  COMPOUND_QUAD_LIMIT,
  buildCompoundOverlay,
  type OverlayLine,
  type OverlayMarker,
  type OverlayQuad,
} from "./compound-overlay-data";

/** Quad thickness: the bars are thin plates, not boxes, so they read as a plan. */
const PLATE = 0.06;

/**
 * Compound debug view: one InstancedMesh for the yard and courtyard plates, one
 * for the entrance posts, one LineSegments for the internal paths. Every value
 * comes from {@link buildCompoundOverlay}, so this component only draws.
 */
export function CompoundOverlay(): ReactElement | null {
  const world = useTownStore((state) => state.world);
  const showCompounds = useTownStore((state) => state.layers.compounds);
  const showFrontage = useTownStore((state) => state.layers.frontage);
  const showBounds = useCompoundUiStore((state) => state.showBounds);
  const showCourtyards = useCompoundUiStore((state) => state.showCourtyards);
  const showEntrances = useCompoundUiStore((state) => state.showEntrances);
  const showPaths = useCompoundUiStore((state) => state.showPaths);

  const flags = useMemo(
    () => ({
      bounds: showCompounds && showBounds,
      courtyards: showCompounds && showCourtyards,
      entrances: showCompounds && showEntrances,
      paths: showCompounds && showPaths,
      frontage: showFrontage,
    }),
    [showCompounds, showBounds, showCourtyards, showEntrances, showPaths, showFrontage]
  );

  const data = useMemo(() => buildCompoundOverlay(world, flags), [world, flags]);

  const quadGeometry = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const markerGeometry = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const plateMaterial = useMemo(
    () => new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.72, depthWrite: false, toneMapped: false }),
    []
  );
  const markerMaterial = useMemo(
    () => new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }),
    []
  );
  useEffect(
    () => () => {
      quadGeometry.dispose();
      markerGeometry.dispose();
      plateMaterial.dispose();
      markerMaterial.dispose();
    },
    [quadGeometry, markerGeometry, plateMaterial, markerMaterial]
  );

  const quadRef = useRef<THREE.InstancedMesh | null>(null);
  const markerRef = useRef<THREE.InstancedMesh | null>(null);
  const lineRef = useRef<THREE.LineSegments | null>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colour = useMemo(() => new THREE.Color(), []);
  const lineBuffer = useMemo(() => new Float32Array(COMPOUND_LINE_LIMIT * 6), []);
  const lineColours = useMemo(() => new Float32Array(COMPOUND_LINE_LIMIT * 6), []);

  useEffect(() => {
    const quads = quadRef.current;
    if (quads) {
      const count = Math.min(data.quads.length, COMPOUND_QUAD_LIMIT);
      for (let index = 0; index < count; index += 1) {
        const quad = data.quads[index] as OverlayQuad;
        dummy.position.set(quad.x, quad.y, quad.z);
        dummy.rotation.set(0, quad.rotation, 0);
        dummy.scale.set(quad.width, PLATE, quad.depth);
        dummy.updateMatrix();
        quads.setMatrixAt(index, dummy.matrix);
        colour.set(quad.color);
        quads.setColorAt(index, colour);
      }
      quads.count = count;
      quads.instanceMatrix.needsUpdate = true;
      if (quads.instanceColor) quads.instanceColor.needsUpdate = true;
    }

    const markers = markerRef.current;
    if (markers) {
      const count = Math.min(data.markers.length, COMPOUND_MARKER_LIMIT);
      for (let index = 0; index < count; index += 1) {
        const marker = data.markers[index] as OverlayMarker;
        dummy.position.set(marker.x, marker.y + marker.height / 2, marker.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(marker.width, marker.height, 0.5);
        dummy.updateMatrix();
        markers.setMatrixAt(index, dummy.matrix);
        colour.set(marker.color);
        markers.setColorAt(index, colour);
      }
      markers.count = count;
      markers.instanceMatrix.needsUpdate = true;
      if (markers.instanceColor) markers.instanceColor.needsUpdate = true;
    }

    const lines = lineRef.current;
    if (!lines) return;
    const shown = data.lines.slice(0, COMPOUND_LINE_LIMIT);
    for (let index = 0; index < shown.length; index += 1) {
      const line = shown[index] as OverlayLine;
      const offset = index * 6;
      lineBuffer[offset] = line.x1;
      lineBuffer[offset + 1] = line.y1;
      lineBuffer[offset + 2] = line.z1;
      lineBuffer[offset + 3] = line.x2;
      lineBuffer[offset + 4] = line.y2;
      lineBuffer[offset + 5] = line.z2;
      colour.set(line.color);
      lineColours[offset] = colour.r;
      lineColours[offset + 1] = colour.g;
      lineColours[offset + 2] = colour.b;
      lineColours[offset + 3] = colour.r;
      lineColours[offset + 4] = colour.g;
      lineColours[offset + 5] = colour.b;
    }
    const geometry = lines.geometry;
    (geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    const colourAttribute = geometry.getAttribute("color") as THREE.BufferAttribute | undefined;
    if (colourAttribute) colourAttribute.needsUpdate = true;
    geometry.setDrawRange(0, shown.length * 2);
  }, [data, dummy, colour, lineBuffer, lineColours]);

  if (!showCompounds && !showFrontage) return null;

  return (
    <>
      <instancedMesh
        ref={quadRef}
        name="compound-quads"
        args={[quadGeometry, plateMaterial, COMPOUND_QUAD_LIMIT]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={markerRef}
        name="compound-entrances"
        args={[markerGeometry, markerMaterial, COMPOUND_MARKER_LIMIT]}
        frustumCulled={false}
      />
      <lineSegments ref={lineRef} name="compound-paths" frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[lineBuffer, 3]} usage={THREE.DynamicDrawUsage} />
          <bufferAttribute attach="attributes-color" args={[lineColours, 3]} usage={THREE.DynamicDrawUsage} />
        </bufferGeometry>
        <lineBasicMaterial vertexColors transparent opacity={0.9} depthWrite={false} toneMapped={false} />
      </lineSegments>
    </>
  );
}
