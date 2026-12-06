import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { Vector3 } from "three";
import { useUiShellStore } from "../../ui/shell/ui-shell-store";
import type { SceneSelection, WorldAnchor } from "../../ui/shell/ui-shell-store";
import { venueAnchor } from "../../ui/shell/venue-anchor";
import type { AnchorPoint } from "../../ui/shell/venue-anchor";
import type { TownWorld } from "../../world/types";
import { useSimulationStore } from "../store/useSimulationStore";
import { useTownStore } from "../store/useTownStore";

/** A selection is never asked to re-project for less than this, in CSS pixels. */
const THROTTLE_PX = 0.5;

/** How far above each object's own origin the card hangs, in metres. */
const RESIDENT_HEAD = 1.8;
const VEHICLE_ROOF = 1.9;
const VESSEL_MAST = 2.4;
const GROUND_LIFT = 2;
const BUILDING_HEADROOM = 1.2;

/** Venue ids reach the shell either raw or with the dressing classifier prefix. */
const VENUE_ID_PREFIXES = ["venue-road-", "venue-building-", "venue-dock-", "venue-bridge-", "venue-park-"];

function venueSiteOf(world: TownWorld, id: string): AnchorPoint | null {
  const direct = venueAnchor(world, id);
  if (direct) return direct;
  const prefix = VENUE_ID_PREFIXES.find((candidate) => id.startsWith(candidate));
  return prefix ? venueAnchor(world, id.slice(prefix.length)) : null;
}

type SceneTarget = NonNullable<SceneSelection>;

interface CanvasRect {
  key: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

interface ProjectionMark {
  key: string;
  x: number;
  y: number;
}

/**
 * Resolves the world point the card should follow for one selection, writing
 * into `target` so the frame loop stays allocation free. Kinds without a
 * cheap world index (events, venues) answer false and fall back to the pointer.
 */
function resolveWorldAnchor(selection: SceneTarget, target: WorldAnchor): boolean {
  const world = useTownStore.getState().world;
  const simulation = useSimulationStore.getState();
  switch (selection.type) {
    case "building":
    case "compound": {
      const building = world.buildings.find((entry) => entry.id === selection.id);
      if (!building) return false;
      target.x = building.position.x;
      target.y = building.position.y + building.height + BUILDING_HEADROOM;
      target.z = building.position.z;
      return true;
    }
    case "business": {
      const business = simulation.snapshot?.businessStats.find((entry) => entry.id === selection.id);
      const building = business ? world.buildings.find((entry) => entry.id === business.buildingId) : undefined;
      if (!building) return false;
      target.x = building.position.x;
      target.y = building.position.y + building.height + BUILDING_HEADROOM;
      target.z = building.position.z;
      return true;
    }
    case "resident": {
      const transform = simulation.simulation?.engine.pedestrianTransform(selection.id);
      if (!transform) return false;
      target.x = transform.position.x;
      target.y = transform.position.y + RESIDENT_HEAD;
      target.z = transform.position.z;
      return true;
    }
    case "vehicle": {
      const transform = simulation.simulation?.engine.vehicleTransform(selection.id);
      if (!transform) return false;
      target.x = transform.position.x;
      target.y = transform.position.y + VEHICLE_ROOF;
      target.z = transform.position.z;
      return true;
    }
    case "vessel": {
      const transform = simulation.simulation?.engine.boatTransform(selection.id);
      if (!transform) return false;
      target.x = transform.position.x;
      target.y = transform.position.y + VESSEL_MAST;
      target.z = transform.position.z;
      return true;
    }
    case "event": {
      const events = simulation.snapshot?.events;
      const view =
        events?.live.find((entry) => entry.id === selection.id) ??
        (events?.next?.id === selection.id ? events.next : undefined);
      const site = view ? venueSiteOf(world, view.venueId) : null;
      if (!site) return false;
      target.x = site.x;
      target.y = GROUND_LIFT;
      target.z = site.z;
      return true;
    }
    case "venue": {
      const site = venueSiteOf(world, selection.id);
      if (!site) return false;
      target.x = site.x;
      target.y = GROUND_LIFT;
      target.z = site.z;
      return true;
    }
  }
}

/**
 * Projects the selected scene object with the one R3F camera this frame and
 * writes the screen anchor back to the shell store. Mounted inside the Canvas
 * so it shares the camera and the render loop; it renders nothing.
 */
export function SelectionAnchorProjector(): null {
  const projected = useMemo(() => new Vector3(), []);
  const point = useMemo<WorldAnchor>(() => ({ x: 0, y: 0, z: 0 }), []);
  const last = useRef<ProjectionMark>({ key: "", x: Number.NaN, y: Number.NaN });
  const rect = useRef<CanvasRect>({ key: "", left: 0, top: 0, width: 0, height: 0 });

  useFrame((state) => {
    const shell = useUiShellStore.getState();
    const selection = shell.selection;
    if (!selection) {
      last.current = { key: "", x: Number.NaN, y: Number.NaN };
      if (shell.anchor !== null) shell.setAnchor(null);
      if (shell.anchorWorld !== null) shell.setAnchorWorld(null);
      return;
    }

    // The canvas box only changes when its own size does, so cache the offset.
    const sizeKey = `${state.size.width}x${state.size.height}`;
    if (rect.current.key !== sizeKey) {
      const box = state.gl.domElement.getBoundingClientRect();
      rect.current = { key: sizeKey, left: box.left, top: box.top, width: box.width, height: box.height };
    }
    const box = rect.current;
    const key = `${selection.type}:${selection.id}`;

    if (!resolveWorldAnchor(selection, point)) {
      // No world point: the card hangs where the pointer that selected it was.
      if (last.current.key === key) return;
      const x = box.left + ((state.pointer.x + 1) / 2) * box.width;
      const y = box.top + ((1 - state.pointer.y) / 2) * box.height;
      last.current = { key, x, y };
      if (shell.anchorWorld !== null) shell.setAnchorWorld(null);
      shell.setAnchor({ x, y });
      return;
    }

    projected.set(point.x, point.y, point.z).project(state.camera);
    if (projected.z > 1) {
      // Behind the camera or past the far plane: no card until it returns.
      last.current = { key: "", x: Number.NaN, y: Number.NaN };
      if (shell.anchor !== null) shell.setAnchor(null);
      return;
    }

    const x = box.left + ((projected.x + 1) / 2) * box.width;
    const y = box.top + ((1 - projected.y) / 2) * box.height;
    const previous = last.current;
    if (
      previous.key === key &&
      Math.abs(previous.x - x) < THROTTLE_PX &&
      Math.abs(previous.y - y) < THROTTLE_PX
    ) {
      return;
    }
    last.current = { key, x, y };
    shell.setAnchorWorld({ x: point.x, y: point.y, z: point.z });
    shell.setAnchor({ x, y });
  });

  return null;
}
