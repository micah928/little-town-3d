import { create } from "zustand";
import type { TownWorld, Building } from "../../world/types";
import { generateTown } from "../../world/generation";
import { DEFAULT_TOWN_CONFIG, type TownConfig } from "../../world/config";
import { CITY_SCALES } from "../../world/city-scale";
import { WEATHER_TYPES, type WeatherType } from "../../simulation/weather/weather-types";
import type { SimulationSave } from "../../simulation/runtime/simulation-save";
import { CAMERA_PRESET_IDS, type CameraPresetId } from "../camera/camera-presets";
import { bootStage } from "../../boot/boot-progress";

export type LayerKey =
  | "roads"
  | "buildings"
  | "green"
  | "blocks"
  | "parcels"
  | "zones"
  | "grid"
  | "river"
  | "bridges"
  | "shops"
  | "compounds"
  | "frontage";

/** Every layer key in display order; the QA boot parameter and the panel both read it. */
export const LAYER_KEYS: LayerKey[] = [
  "roads",
  "buildings",
  "green",
  "blocks",
  "parcels",
  "zones",
  "grid",
  "river",
  "bridges",
  "shops",
  "compounds",
  "frontage",
];

/** Stage 8.2's twelve authored viewpoints; the ids stay A-L, the UI shows 天干. */
export type CameraPreset = CameraPresetId;

/** A one-shot camera move requested by the UI (resident panel, building list). */
export interface FocusRequest {
  key: number;
  target: [number, number, number];
  position: [number, number, number];
}

interface TownState {
  world: TownWorld;
  config: TownConfig;
  /** Rebuild the city from a save's recipe; the clock jump is applied once by the simulation store. */
  restoreSave: (save: SimulationSave) => void;
  selectedBuildingId: string | null;
  layers: Record<LayerKey, boolean>;
  cameraPreset: CameraPreset;
  /** First load uses the welcome vista until the user picks an authored view. */
  welcomeCamera: boolean;
  focusRequest: FocusRequest | null;

  regenerate: (config?: Partial<TownConfig>) => void;
  selectBuilding: (id: string | null) => void;
  toggleLayer: (key: LayerKey) => void;
  setCameraPreset: (preset: CameraPreset) => void;
  /** Return to the authored welcome vista without pretending it is a preset. */
  returnToWelcome: () => void;
  setStyle: (preset: TownConfig["stylePreset"]) => void;
  /**
   * Move the camera onto a world point without touching the camera preset.
   * `along` places the camera behind the point on that world direction, which
   * is how a street scene is framed down its own axis.
   */
  focusOn: (
    point: { x: number; z: number },
    options?: { distance?: number; height?: number; y?: number; along?: { x: number; z: number } },
  ) => void;
}

function buildWorld(config: TownConfig): TownWorld {
  return generateTown({ config });
}

interface BootState {
  config: TownConfig;
  view: CameraPreset;
  welcomeCamera: boolean;
  focus: { x: number; z: number; distance: number; angle?: number } | null;
  /** Clock start, minutes of day. */
  startMinute?: number;
  /** Calendar day to open on, 1-based; ?day=15 boots on 正月十五. */
  startDay?: number;
  /** Simulated minutes replayed before the first frame, so walkers are mid-street. */
  warmup: number;
  /** Resident the camera locks onto at boot. */
  follow: string | null;
  /** Cart or boat the camera locks onto at boot, for transport screenshots. */
  followVehicle: string | null;
  followBoat: string | null;
  /** Freeze the clock after the warmup, so a slow page load cannot drift past the moment being captured. */
  pause: boolean;
  /** Debug override: hold one sky instead of following the seeded weather. */
  forcedWeather?: WeatherType;
  /** Debug layers forced on at boot, for screenshots and QA runs. */
  layers: LayerKey[];
}

function parseMinuteOfDay(value: string | null): number | undefined {
  if (!value) return undefined;
  const clock = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (clock) {
    const hour = Number(clock[1]);
    const minute = Number(clock[2]);
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return undefined;
    return hour * 60 + minute;
  }
  const minutes = Number(value);
  if (!Number.isFinite(minutes) || minutes < 0 || minutes >= 1440) return undefined;
  return Math.round(minutes);
}

/**
 * Screenshot and QA runs boot straight into a state instead of clicking there:
 * ?seed=bianjing-002&style=bianjing&view=C&at=10:00&warmup=30&follow=res-0044
 */
function readBootState(): BootState {
  const config: TownConfig = { ...DEFAULT_TOWN_CONFIG };
  let view: CameraPreset = "A";
  let welcomeCamera = true;
  let focus: BootState["focus"] = null;
  let warmup = 0;
  let follow: string | null = null;
  let followVehicle: string | null = null;
  let followBoat: string | null = null;
  let startMinute: number | undefined;
  let startDay: number | undefined;
  let pause = false;
  let forcedWeather: WeatherType | undefined;
  const layers: LayerKey[] = [];
  if (typeof window === "undefined") {
    return { config, view, welcomeCamera, focus, startDay, warmup, follow, followVehicle, followBoat, pause, forcedWeather, layers };
  }
  const params = new URLSearchParams(window.location.search);
  // Stage 8.2 presents one city: 汴京. ?style=modern remains a test escape hatch,
  // but the shipped UI no longer offers the modern town.
  config.stylePreset = "northern-song-bianjing";
  if (params.get("style") === "modern") config.stylePreset = undefined;
  const seed = params.get("seed");
  if (seed) config.seed = seed;
  // Stage 7 is the shipped city; ?scale=stage6 reproduces the Stage 6 map that
  // the earlier acceptance runs and screenshots were taken on.
  const scale = CITY_SCALES[params.get("scale") === "stage6" ? "stage6" : "stage7"];
  if (config.stylePreset === "northern-song-bianjing") {
    config.width = scale.width;
    config.depth = scale.depth;
    config.population = scale.population ? { ...scale.population } : undefined;
  }
  const width = Number(params.get("width"));
  if (Number.isFinite(width) && width > 0) config.width = width;
  const depth = Number(params.get("depth"));
  if (Number.isFinite(depth) && depth > 0) config.depth = depth;
  // ?population=1500 — the Stage 7 stress ladder without touching the default.
  const population = Number(params.get("population"));
  if (config.population && Number.isFinite(population) && population >= 200 && population <= 4000) {
    config.population = { ...config.population, targetPopulation: Math.round(population) };
  }
  const requested = params.get("view");
  if (requested && (CAMERA_PRESET_IDS as readonly string[]).includes(requested)) view = requested as CameraPreset;
  welcomeCamera = !params.has("view") && !params.has("focus");
  const focusParam = params.get("focus");
  if (focusParam) {
    const [fx, fz, fd, fa] = focusParam.split(",").map((part) => Number(part));
    if (Number.isFinite(fx) && Number.isFinite(fz)) {
      focus = {
        x: fx,
        z: fz,
        distance: Number.isFinite(fd) && fd > 0 ? fd : 26,
        angle: Number.isFinite(fa) ? fa : undefined,
      };
    }
  }
  startMinute = parseMinuteOfDay(params.get("at"));
  // ?day=15 — open the clock on a calendar day instead of day 1, so a festival
  // run does not have to replay two weeks of simulation before the first frame.
  const dayParam = Number(params.get("day"));
  if (Number.isFinite(dayParam) && dayParam >= 1) startDay = Math.min(360, Math.round(dayParam));
  const warmupParam = Number(params.get("warmup"));
  if (Number.isFinite(warmupParam) && warmupParam > 0) warmup = Math.min(720, Math.round(warmupParam));
  // ?pause=1 — freeze right after the warmup (QA and screenshots on slow machines).
  pause = params.get("pause") === "1";
  // ?weather=heavy-rain — hold one sky for weather screenshots and tests.
  const weatherParam = params.get("weather");
  if (weatherParam && (WEATHER_TYPES as readonly string[]).includes(weatherParam)) {
    forcedWeather = weatherParam as WeatherType;
  }
  const followParam = params.get("follow");
  if (followParam && /^res-\d+$/.test(followParam)) follow = followParam;
  const vehicleParam = params.get("vehicle");
  if (vehicleParam && /^vh-\d+$/.test(vehicleParam)) followVehicle = vehicleParam;
  const boatParam = params.get("boat");
  if (boatParam && /^bt-\d+$/.test(boatParam)) followBoat = boatParam;
  // ?layers=compounds,frontage — the same trick as ?view, so a QA run never
  // depends on clicking a checkbox before the first frame.
  const layerParam = params.get("layers");
  if (layerParam) {
    for (const name of layerParam.split(",")) {
      const key = name.trim() as LayerKey;
      if (LAYER_KEYS.includes(key)) layers.push(key);
    }
  }
  return { config, view, welcomeCamera, focus, startMinute, startDay, warmup, follow, followVehicle, followBoat, pause, forcedWeather, layers };
}

const boot = readBootState();

/** Consumed once by the simulation store when it attaches the boot world. */
export const bootSimulation = {
  startMinuteOfDay: boot.startMinute,
  startDay: boot.startDay,
  warmup: boot.warmup,
  follow: boot.follow,
  followVehicle: boot.followVehicle,
  followBoat: boot.followBoat,
  pause: boot.pause,
  forcedWeather: boot.forcedWeather,
};

/**
 * A save waiting to be applied to the next world the simulation store attaches.
 * The clock start belongs to the save, not the URL, so it rides beside the world.
 */
export const pendingRestore: { current: SimulationSave | null } = { current: null };

/** Default layer set, plus anything a QA run forced on through ?layers=. */
function initialLayers(forced: LayerKey[]): Record<LayerKey, boolean> {
  const layers: Record<LayerKey, boolean> = {
    roads: true,
    buildings: true,
    green: true,
    blocks: false,
    parcels: false,
    zones: false,
    grid: !boot.config.stylePreset,
    river: true,
    bridges: true,
    shops: true,
    compounds: false,
    frontage: false,
  };
  for (const key of forced) layers[key] = true;
  return layers;
}

const bootFocus: FocusRequest | null = boot.focus
  ? {
      key: 1,
      target: [boot.focus.x, 1.2, boot.focus.z],
      position:
        boot.focus.angle === undefined
          ? [boot.focus.x + boot.focus.distance * 0.62, boot.focus.distance * 0.7, boot.focus.z + boot.focus.distance * 0.78]
          : [
              boot.focus.x + boot.focus.distance * Math.cos((boot.focus.angle * Math.PI) / 180),
              boot.focus.distance * 0.7,
              boot.focus.z + boot.focus.distance * Math.sin((boot.focus.angle * Math.PI) / 180),
            ],
    }
  : null;

bootStage(10, "典籍已启", "正在校阅汴京图志");
const bootWorld = buildWorld(boot.config);
bootStage(34, "城郭初成", "坊巷与河桥已就位");

export const useTownStore = create<TownState>((set) => ({
  world: bootWorld,
  config: boot.config,
  selectedBuildingId: null,
  layers: initialLayers(boot.layers),
  cameraPreset: boot.view,
  welcomeCamera: boot.welcomeCamera,
  focusRequest: bootFocus,

  regenerate: (partial) =>
    set((state) => {
      const next: TownConfig = { ...state.config, ...partial };
      return { world: buildWorld(next), config: next, selectedBuildingId: null };
    }),

  restoreSave: (save) =>
    set((state) => {
      const config: TownConfig = {
        ...state.config,
        seed: save.seed,
        width: save.width,
        depth: save.depth,
      };
      if (save.stylePreset) config.stylePreset = save.stylePreset;
      if (typeof save.targetPopulation === "number") {
        config.population = {
          targetPopulation: save.targetPopulation,
          areaPerResident: 8.5,
          maxHouseholdsPerBuilding: 8,
        };
      }
      pendingRestore.current = save;
      return { world: buildWorld(config), config, selectedBuildingId: null };
    }),

  selectBuilding: (id) => set({ selectedBuildingId: id }),
  toggleLayer: (key) =>
    set((state) => ({
      layers: { ...state.layers, [key]: !state.layers[key] },
    })),
  setCameraPreset: (preset) => set({ cameraPreset: preset, welcomeCamera: false }),
  returnToWelcome: () => set({ cameraPreset: "A", welcomeCamera: true }),
  focusOn: (point, options) =>
    set((state) => {
      const distance = options?.distance ?? 26;
      const height = options?.height ?? 18;
      const along = options?.along;
      const backX = along ? along.x : 0.62;
      const backZ = along ? along.z : 0.78;
      const length = Math.hypot(backX, backZ) || 1;
      return {
        welcomeCamera: false,
        focusRequest: {
          key: (state.focusRequest?.key ?? 0) + 1,
          target: [point.x, options?.y ?? 1.2, point.z],
          position: [
            point.x - (backX / length) * distance,
            height,
            point.z - (backZ / length) * distance,
          ],
        },
      };
    }),
  setStyle: (preset) =>
    set((state) => {
      const next: TownConfig = { ...state.config, stylePreset: preset };
      return {
        world: buildWorld(next),
        config: next,
        selectedBuildingId: null,
        cameraPreset: "A",
        layers: { ...state.layers, grid: preset ? false : true },
      };
    }),
}));

/** Convenience: get the currently selected Building, or null. */
export function selectSelectedBuilding(state: TownState): Building | null {
  if (!state.selectedBuildingId) return null;
  return state.world.buildings.find((b) => b.id === state.selectedBuildingId) ?? null;
}
