import { useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { useSimulationStore } from "../../store/useSimulationStore";
import type { Season } from "../../../simulation/calendar/calendar-types";
import type { WeatherType } from "../../../simulation/weather/weather-types";
import { SkyDome } from "./SkyDome";
import { dayOfYear } from "./sky-direction";

/** How often the dome re-reads the clock. Four samples a second is smooth at x1. */
const SAMPLE_SECONDS = 0.25;

interface SkySample {
  minuteOfDay: number;
  dayOfYear: number;
  weather: WeatherType;
  season: Season;
  moonPhase?: number;
}

/**
 * Feeds the sky dome from the running simulation. The dome itself stays a
 * presentational component: this wrapper owns the subscription, so a 1 s tick
 * re-renders one component instead of the whole town.
 */
export function SkyDomeLive() {
  const [sample, setSample] = useState<SkySample | null>(null);
  const sinceSample = useRef(0);

  useFrame((_, delta) => {
    sinceSample.current += delta;
    if (sinceSample.current < SAMPLE_SECONDS) return;
    sinceSample.current = 0;
    const engine = useSimulationStore.getState().simulation?.engine;
    if (!engine) return;
    const time = engine.clock.time;
    const calendar = time.calendar;
    const almanac = useSimulationStore.getState().snapshot?.almanac;
    const weather = engine.weather.stateAt(engine.clock.totalMinutes).type;
    const season: Season = calendar?.season ?? "spring";
    const day = calendar ? dayOfYear(calendar.gregorian) : 1;
    const minuteOfDay = Math.round(time.minuteOfDay);
    const moonPhase = almanac?.moon?.phase;
    setSample((previous) =>
      previous &&
      previous.minuteOfDay === minuteOfDay &&
      previous.dayOfYear === day &&
      previous.weather === weather &&
      previous.season === season &&
      previous.moonPhase === moonPhase
        ? previous
        : { minuteOfDay, dayOfYear: day, weather, season, moonPhase }
    );
  });

  return sample ? <SkyDome {...sample} /> : null;
}
