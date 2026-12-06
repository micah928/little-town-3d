import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { SkyDome } from "../../render/environment/sky/SkyDome";
import { solarState } from "../../render/environment/sky/solar";
import type { SolarState } from "../../render/environment/sky/solar";
import { SEASONS, type Season } from "../../simulation/calendar/calendar-types";
import { WEATHER_TYPES, type WeatherType } from "../../simulation/weather/weather-types";

/**
 * Dev-only sky lab: the dome alone against a flat horizon band, framed by URL
 * parameters so every screenshot in docs/stage-13/sky-shots is reproducible.
 * `?sky=off` renders the same scene without the dome, which is how the
 * one-draw-call budget is measured.
 */

const DEG = Math.PI / 180;
/** Day 105 = 15 April: 05:30 finds the sun on the horizon, which is the dawn case. */
const SEASON_DAY: Record<Season, number> = { spring: 105, summer: 195, autumn: 285, winter: 16 };
const DEFAULT_FOV = 62;
const PUBLISH_FRAME = 4;

export interface SkyInfo {
  drawCalls: number;
  triangles: number;
  sky: boolean;
  minuteOfDay: number;
  dayOfYear: number;
  weather: WeatherType;
  season: Season;
  sunElevationDeg: number;
  sunAzimuthDeg: number;
  moonElevationDeg: number;
  moonAzimuthDeg: number;
  moonPhase: number;
  nightFactor: number;
}

declare global {
  interface Window {
    __skyReady?: boolean;
    __skyInfo?: SkyInfo;
  }
}

export interface LabParams {
  minuteOfDay: number;
  dayOfYear: number;
  weather: WeatherType;
  season: Season;
  showSky: boolean;
  /** Compass bearing the camera faces: 0 = north, 90 = east, 180 = south. */
  yawDeg: number;
  pitchDeg: number;
  fov: number;
}

export function readLabParams(search: string): LabParams {
  const query = new URLSearchParams(search);
  const season = readSeason(query.get("season"));
  return {
    minuteOfDay: readMinuteOfDay(query.get("at")),
    dayOfYear: readNumber(query.get("day"), SEASON_DAY[season]),
    weather: readWeather(query.get("weather")),
    season,
    showSky: query.get("sky") !== "off",
    yawDeg: readNumber(query.get("yaw"), 180),
    pitchDeg: readNumber(query.get("pitch"), 6),
    fov: readNumber(query.get("fov"), DEFAULT_FOV),
  };
}

function readNumber(raw: string | null, fallback: number): number {
  if (raw === null || raw.trim() === "") return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

function readMinuteOfDay(raw: string | null): number {
  if (!raw) return 12 * 60;
  const parts = raw.split(":");
  const hour = Number(parts[0]);
  const minute = parts.length > 1 ? Number(parts[1]) : 0;
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return 12 * 60;
  return hour * 60 + minute;
}

function readSeason(raw: string | null): Season {
  const value = (raw ?? "spring").toLowerCase();
  return (SEASONS as readonly string[]).includes(value) ? (value as Season) : "spring";
}

/** `rain` and `snow` are the short lab names; the full weather set also works. */
function readWeather(raw: string | null): WeatherType {
  const value = (raw ?? "clear").toLowerCase();
  if (value === "rain") return "moderate-rain";
  return (WEATHER_TYPES as readonly string[]).includes(value) ? (value as WeatherType) : "clear";
}

export function SkyLab() {
  const params = useMemo(() => readLabParams(window.location.search), []);
  const solar = useMemo(
    () => solarState(params.minuteOfDay, params.dayOfYear),
    [params.minuteOfDay, params.dayOfYear],
  );

  return (
    <Canvas
      dpr={1}
      camera={{ position: [0, 8, 0], fov: params.fov, near: 0.5, far: 9000 }}
      gl={{ antialias: true, alpha: false }}
      onCreated={({ gl }) => {
        gl.setClearColor("#000000");
      }}
    >
      <CameraRig yawDeg={params.yawDeg} pitchDeg={params.pitchDeg} />
      <HorizonBand />
      {params.showSky ? (
        <SkyDome
          minuteOfDay={params.minuteOfDay}
          dayOfYear={params.dayOfYear}
          weather={params.weather}
          season={params.season}
        />
      ) : null}
      <SkyProbe params={params} solar={solar} />
    </Canvas>
  );
}

function CameraRig({ yawDeg, pitchDeg }: { yawDeg: number; pitchDeg: number }) {
  const camera = useThree((state) => state.camera);
  useEffect(() => {
    camera.rotation.order = "YXZ";
    // Bearing b turns the default -Z (north) view clockwise, so the sign flips.
    camera.rotation.set(pitchDeg * DEG, -yawDeg * DEG, 0);
  }, [camera, yawDeg, pitchDeg]);
  return null;
}

/** A flat ground and a light ring on it: the horizon has to be readable to judge the dome. */
function HorizonBand() {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.6, 0]}>
        <planeGeometry args={[6000, 6000]} />
        <meshBasicMaterial color="#33302a" toneMapped={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <ringGeometry args={[820, 900, 128]} />
        <meshBasicMaterial color="#9c937c" toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

function SkyProbe({ params, solar }: { params: LabParams; solar: SolarState }) {
  const gl = useThree((state) => state.gl);
  const published = useRef(false);
  const frames = useRef(0);
  useFrame(() => {
    if (published.current) return;
    frames.current += 1;
    if (frames.current < PUBLISH_FRAME) return;
    published.current = true;
    window.__skyInfo = {
      // Renderer counters still describe the previous frame, which is the settled one.
      drawCalls: gl.info.render.calls,
      triangles: gl.info.render.triangles,
      sky: params.showSky,
      minuteOfDay: params.minuteOfDay,
      dayOfYear: params.dayOfYear,
      weather: params.weather,
      season: params.season,
      sunElevationDeg: solar.sunElevationDeg,
      sunAzimuthDeg: solar.sunAzimuthDeg,
      moonElevationDeg: solar.moonElevationDeg,
      moonAzimuthDeg: solar.moonAzimuthDeg,
      moonPhase: solar.moonPhase,
      nightFactor: solar.nightFactor,
    };
    window.__skyReady = true;
  });
  return null;
}

