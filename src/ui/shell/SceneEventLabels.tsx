import { useRef, useState } from "react";
import { Html } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useSimulationStore } from "../../render/store/useSimulationStore";
import { useTownStore } from "../../render/store/useTownStore";
import { planFestivalArea } from "../../simulation/events/festival-area";
import { venueAnchor } from "../shell/venue-anchor";

const MAX_LABELS = 3;
/** Beyond this the label would sit on a scene the player cannot read anyway. */
const MAX_DISTANCE = 480;
/** A crowd twice as far deserves a place only if it is clearly bigger. */
const DISTANCE_SCALE = 80;

interface SceneLabel {
  id: string;
  name: string;
  participants: number;
  x: number;
  z: number;
}

/**
 * DOM overlay labels for the events that are running right now. Three at most,
 * re-read once a second: enough to point at the festival without covering the
 * city in text.
 */
export function SceneEventLabels() {
  const world = useTownStore((s) => s.world);
  const [labels, setLabels] = useState<SceneLabel[]>([]);
  const elapsed = useRef(0);
  const key = useRef("");

  useFrame((state, delta) => {
    elapsed.current += delta;
    if (elapsed.current < 1) return;
    elapsed.current = 0;
    const engine = useSimulationStore.getState().simulation?.engine;
    const live = engine?.eventSnapshot()?.live ?? [];
    const area = planFestivalArea(world);
    const next: SceneLabel[] = [];
    for (const event of live) {
      const bank =
        area?.north?.roadId === event.venueId
          ? area.north
          : area?.south?.roadId === event.venueId
            ? area.south
            : null;
      const anchor = bank ? bank.point : venueAnchor(world, event.venueId ?? "");
      if (!anchor) continue;
      next.push({
        id: event.id,
        name: event.name,
        participants: event.participants,
        x: anchor.x,
        z: anchor.z,
      });
    }
    const camera = state.camera.position;
    const scored = next
      .map((label) => {
        const distance = Math.hypot(label.x - camera.x, label.z - camera.z);
        return { label, distance, score: label.participants / (1 + distance / DISTANCE_SCALE) };
      })
      // A label with no one at it is noise: it floats over empty water reading
      // "元日 0人". Only label events that actually drew a crowd.
      .filter((entry) => entry.distance <= MAX_DISTANCE && entry.label.participants > 0)
      .sort((a, b) => b.score - a.score);
    const picked = scored.slice(0, MAX_LABELS);
    const capped = picked.map((entry) => entry.label);
    const signature = picked
      .map(
        (entry) =>
          `${entry.label.id}:${entry.label.name}:${entry.label.participants}:${Math.round(entry.label.x / 3)}:${Math.round(entry.label.z / 3)}`,
      )
      .join("|");
    if (signature === key.current) return;
    key.current = signature;
    setLabels(capped);
  });

  return (
    <>
      {labels.map((label) => (
        <Html
          key={label.id}
          position={[label.x, 9, label.z]}
          center
          distanceFactor={70}
          zIndexRange={[20, 0]}
          style={{ pointerEvents: "none" }}
        >
          <div className="scene-label">
            <b>{label.name}</b>
            <em>{label.participants} 人</em>
          </div>
        </Html>
      ))}
    </>
  );
}
