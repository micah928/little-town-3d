import { describe, expect, it } from "vitest";
import { DEFAULT_TOWN_CONFIG } from "../../src/world/config";
import { generateTown } from "../../src/world/generation";
import type { TownWorld } from "../../src/world/types";
import {
  CAMERA_PRESET_GROUPS,
  CAMERA_PRESET_IDS,
  CAMERA_PRESETS,
  cameraTransitionSeconds,
  easeInOutCubic,
  resolveCameraShot,
  resolveWelcomeShot,
  welcomeFov,
  type CameraPresetId,
} from "../../src/render/camera/camera-presets";

const CONFIG = { ...DEFAULT_TOWN_CONFIG, stylePreset: "northern-song-bianjing" as const, seed: "bianjing-002" };
const world = generateTown({ config: CONFIG });
const shots = CAMERA_PRESET_IDS.map((id) => resolveCameraShot(world, id));

const finite = (value: number): boolean => Number.isFinite(value);

describe("Stage 8.2 十二景镜头预设", () => {
  it("十二个内部 ID 与天干标签一一对应，标签只出现中文", () => {
    expect(CAMERA_PRESETS).toHaveLength(12);
    expect(new Set(CAMERA_PRESETS.map((preset) => preset.id)).size).toBe(12);
    expect(CAMERA_PRESET_IDS).toEqual(CAMERA_PRESETS.map((preset) => preset.id));
    const stems = CAMERA_PRESETS.map((preset) => preset.stem);
    expect(stems).toEqual(["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸", "子", "丑"]);
    for (const preset of CAMERA_PRESETS) {
      expect(preset.title).toMatch(/^[\u4e00-\u9fa5]+$/);
      // Hints may use Chinese punctuation but never latin letters or digits.
      expect(preset.hint).not.toMatch(/[A-Za-z0-9]/);
    }
    // Every group in the definition table is declared once and carries presets.
    expect(new Set(CAMERA_PRESETS.map((preset) => preset.group))).toEqual(
      new Set(CAMERA_PRESET_GROUPS.map((group) => group.id)),
    );
  });

  it("每一景都给出有限的机位、目标、距离、高度、角度与 FOV", () => {
    for (const [index, shot] of shots.entries()) {
      const id = CAMERA_PRESET_IDS[index];
      for (const value of [...shot.position, ...shot.target, shot.distance, shot.height, shot.angle, shot.fov]) {
        expect(finite(value), `${id} 出现非有限数值`).toBe(true);
      }
      expect(shot.fov, id).toBeGreaterThanOrEqual(38);
      expect(shot.fov, id).toBeLessThanOrEqual(55);
      expect(shot.distance, id).toBeGreaterThan(4);
      expect(shot.height, id).toBeGreaterThan(1.5);
      // The authored position must be the target offset by distance/height/angle.
      const rad = (shot.angle * Math.PI) / 180;
      expect(shot.position[0]).toBeCloseTo(shot.target[0] + Math.sin(rad) * shot.distance, 2);
      expect(shot.position[1]).toBeCloseTo(shot.target[1] + shot.height, 2);
      expect(shot.position[2]).toBeCloseTo(shot.target[2] + Math.cos(rad) * shot.distance, 2);
    }
  });

  it("乙 虹桥飞跨 对准地标桥的桥心", () => {
    const bridge = world.bridges?.find((entry) => entry.landmark);
    expect(bridge).toBeDefined();
    const shot = resolveCameraShot(world, "B");
    expect(shot.available).toBe(true);
    expect(shot.target[0]).toBeCloseTo(bridge!.center.x, 1);
    expect(shot.target[2]).toBeCloseTo(bridge!.center.z, 1);
    // A side profile: the camera sits off the bridge axis, not on the roadway.
    const axisX = bridge!.end.x - bridge!.start.x;
    const axisZ = bridge!.end.z - bridge!.start.z;
    const offsetX = shot.position[0] - bridge!.center.x;
    const offsetZ = shot.position[2] - bridge!.center.z;
    expect(Math.abs(offsetX * axisX + offsetZ * axisZ)).toBeLessThan(1);
  });

  it("生成的汴京世界里至少六景可用，机位互不相同且不落在界外", () => {
    const rows = CAMERA_PRESETS.map((preset, index) => ({ preset, shot: shots[index] }));
    const available = rows.filter((row) => row.shot.available);
    const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
    if (env?.LT_CAMERA_TABLE === "1") {
      for (const { preset, shot } of rows) {
        console.log(
          `${preset.stem} ${preset.title} available=${shot.available} pos=[${shot.position.join(", ")}] target=[${shot.target.join(", ")}] d=${shot.distance} h=${shot.height} fov=${shot.fov}`,
        );
      }
    }
    expect(available.length).toBeGreaterThanOrEqual(6);
    for (let i = 0; i < available.length; i += 1) {
      for (let j = i + 1; j < available.length; j += 1) {
        const a = available[i].shot.position;
        const b = available[j].shot.position;
        const gap = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
        expect(gap, `${available[i].preset.stem}${available[j].preset.stem}`).toBeGreaterThan(6);
      }
      const shot = available[i].shot;
      const margin = 2;
      expect(shot.position[0]).toBeGreaterThanOrEqual(world.bounds.minX - margin);
      expect(shot.position[0]).toBeLessThanOrEqual(world.bounds.maxX + margin);
      expect(shot.position[2]).toBeGreaterThanOrEqual(world.bounds.minZ - margin);
      expect(shot.position[2]).toBeLessThanOrEqual(world.bounds.maxZ + margin);
    }
  });

  it("缺场所时报告不可用，退回全图机位而非凭空造锚点", () => {
    const bare: TownWorld = { ...world, buildings: [], docks: [], bridges: [] };
    const fallback = resolveCameraShot(bare, "A");
    for (const id of ["F", "G", "H", "I", "J", "K", "B", "E"] as CameraPresetId[]) {
      const shot = resolveCameraShot(bare, id);
      expect(shot.available, id).toBe(false);
      for (const value of [...shot.position, ...shot.target]) expect(finite(value), id).toBe(true);
      // The unavailable shot is the city overview, i.e. a real frame, not a fabricated (0,0) anchor.
      expect(shot.position, id).toEqual(fallback.position);
      expect(shot.target, id).toEqual(fallback.target);
    }
    const modern: TownWorld = { ...world, stylePreset: undefined };
    expect(resolveCameraShot(modern, "A").available).toBe(true);
    expect(resolveCameraShot(modern, "C").available).toBe(false);
    const noRiver: TownWorld = { ...world, river: undefined };
    expect(resolveCameraShot(noRiver, "D").available).toBe(false);
    expect(resolveCameraShot(noRiver, "B").available).toBe(true);
  });

  it("默认迎宾机位按地图尺寸求解，河桥与塔同框且落在全图边界外", () => {
    const shot = resolveWelcomeShot(world);
    const maxDim = Math.max(world.bounds.maxX - world.bounds.minX, world.bounds.maxZ - world.bounds.minZ);
    const centerX = (world.bounds.minX + world.bounds.maxX) / 2;
    const centerZ = (world.bounds.minZ + world.bounds.maxZ) / 2;
    expect(shot.available).toBe(true);
    expect(shot.fov).toBe(40);
    expect(shot.angle).toBe(-78);
    expect(shot.distance).toBeCloseTo(maxDim * 0.9, 2);
    expect(shot.height).toBeCloseTo(maxDim * 0.13, 2);
    expect(shot.target[0]).toBeCloseTo(centerX, 2);
    expect(shot.target[2]).toBeCloseTo(centerZ, 2);
    expect(shot.target[1]).toBeCloseTo(maxDim * 0.03, 2);
    const pitch = Math.atan2(shot.height, shot.distance) * 180 / Math.PI;
    expect(pitch).toBeGreaterThan(8);
    expect(pitch).toBeLessThan(12);
    expect(shot.position[0]).toBeLessThan(world.bounds.minX);
    expect(shot.position[2]).toBeGreaterThan(world.bounds.minZ);
    expect(world.bridges?.some((bridge) => bridge.landmark)).toBe(true);
    expect(resolveWelcomeShot({ ...world, stylePreset: undefined })).toEqual(resolveCameraShot(world, "A"));
    expect(resolveWelcomeShot({ ...world, bridges: [] })).toEqual(resolveCameraShot(world, "A"));
    expect(welcomeFov(40, 16 / 9)).toBeCloseTo(45.7, 1);
    expect(welcomeFov(40, 2.06)).toBeCloseTo(40, 5);
    expect(welcomeFov(40, 2.2)).toBeCloseTo(40, 5);
    expect(welcomeFov(40, 4 / 3)).toBeCloseTo(58.7, 1);
    expect(welcomeFov(56, 0.9)).toBe(56);
    const portrait = resolveWelcomeShot(world, 0.9);
    expect(portrait.available).toBe(true);
    expect(portrait.fov).toBe(56);
    expect(portrait.distance).toBeCloseTo(maxDim * 0.5, 2);
    expect(portrait.height).toBeCloseTo(maxDim * 0.235, 2);
    expect(portrait.position[1]).toBeGreaterThan(shot.position[1]);
    expect(portrait.position[0]).toBeGreaterThan(shot.position[0]);
    expect(portrait.target).toEqual(shot.target);
    const temple = resolveCameraShot(world, "J");
    expect(temple.available).toBe(true);
    const portraitTemple = resolveCameraShot(world, "J", 0.9);
    expect(portraitTemple.target).toEqual(temple.target);
    expect(portraitTemple.fov).toBe(temple.fov);
    expect(portraitTemple.distance).toBeGreaterThan(temple.distance * 1.4);
    expect(portraitTemple.height).toBeGreaterThan(temple.height * 1.4);
    const landscapeTemple = resolveCameraShot(world, "J", 3.44);
    expect(landscapeTemple.position).toEqual(temple.position);
    expect(landscapeTemple.fov).toBe(temple.fov);
    expect(Math.hypot(landscapeTemple.target[0] - temple.target[0], landscapeTemple.target[2] - temple.target[2])).toBeGreaterThan(5);
    const wide = (2 * Math.atan(Math.tan((welcomeFov(40, 4 / 3) * Math.PI) / 360) * (4 / 3))) / Math.PI * 180;
    expect(wide).toBeCloseTo((2 * Math.atan(Math.tan((40 * Math.PI) / 360) * 2.06)) / Math.PI * 180, 1);
  });

  it("切景过渡落在 0.8 至 1.8 秒，缓动单调且两端取到 0 与 1", () => {
    for (let i = 0; i < shots.length; i += 1) {
      for (let j = 0; j < shots.length; j += 1) {
        if (i === j) continue;
        const seconds = cameraTransitionSeconds(shots[i], shots[j]);
        expect(finite(seconds)).toBe(true);
        expect(seconds).toBeGreaterThanOrEqual(0.8);
        expect(seconds).toBeLessThanOrEqual(1.8);
      }
    }
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(1)).toBe(1);
    let previous = 0;
    for (let step = 0; step <= 20; step += 1) {
      const value = easeInOutCubic(step / 20);
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 5);
  });
});
