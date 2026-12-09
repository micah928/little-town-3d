import * as THREE from "three";

export type RoofForm = "gable" | "overhang" | "hip" | "lean-to";

export interface RoofSpec {
  /** Frontage length, along local X. */
  width: number;
  /** Span across the ridge, along local Z. */
  depth: number;
  /** Ridge height above the eave line. */
  rise: number;
  /** Eave overhang beyond the wall plane. */
  eaves: number;
  /** Extra projection past the gable wall: 悬山 carries its ridge and slopes out. */
  gableOver?: number;
  form: RoofForm;
}

type Vertex = [number, number, number];

/** Thickness of the roof slab, so eaves read as a built edge, not a paper plane. */
export const ROOF_THICKNESS = 0.24;

/**
 * Parametric roof shell: 人字坡 (gable), 悬山 (overhanging gable), 歇山 (hip) and
 * 棚顶遮檐 (lean-to) share one builder, so every building's roof differs only by
 * its numbers. Each roof is a slab with a visible eave fascia; gable ends stay
 * full triangles because there the roof meets a gable wall.
 */
export function buildRoofGeometry(spec: RoofSpec): THREE.BufferGeometry {
  const { width, depth, rise, eaves, form } = spec;
  const gableOver = form === "overhang" ? (spec.gableOver ?? 0.5) : 0;
  // 单坡棚顶只在檐口（+Z）出挑，两侧山面与墙齐平；否则山面会露出一条屋面底。
  const hw = width / 2 + (form === "lean-to" ? 0 : eaves + gableOver);
  const hd = depth / 2 + eaves;
  const ridgeHalf = form === "hip" ? Math.max(0.6, width * 0.16) : hw;
  const t = ROOF_THICKNESS;

  const positions: number[] = [];
  const uvs: number[] = [];

  const emit = (v: Vertex, uv: [number, number]) => {
    positions.push(v[0], v[1], v[2]);
    uvs.push(uv[0], uv[1]);
  };

  const quad = (a: Vertex, b: Vertex, c: Vertex, d: Vertex) => {
    const uMax = Math.max(1, Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.34);
    const vMax = Math.max(1, Math.hypot(d[1] - a[1], d[2] - a[2]) / 1.05);
    emit(a, [0, 0]);
    emit(b, [uMax, 0]);
    emit(c, [uMax, vMax]);
    emit(a, [0, 0]);
    emit(c, [uMax, vMax]);
    emit(d, [0, vMax]);
  };

  const triangle = (a: Vertex, b: Vertex, c: Vertex) => {
    emit(a, [0, 0]);
    emit(b, [1, 0]);
    emit(c, [0.5, 1]);
  };

  const down = (v: Vertex): Vertex => [v[0], v[1] - t, v[2]];
  // Top skin plus the matching underside; the underside is reversed so it
  // faces the rooms below instead of the sky.
  const slab = (a: Vertex, b: Vertex, c: Vertex, d: Vertex) => {
    quad(a, b, c, d);
    quad(down(d), down(c), down(b), down(a));
  };
  const slabTriangle = (a: Vertex, b: Vertex, c: Vertex) => {
    triangle(a, b, c);
    triangle(down(c), down(b), down(a));
  };
  const fascia = (a: Vertex, b: Vertex) => {
    quad(a, b, down(b), down(a));
  };

  if (form === "lean-to") {
    // A lean-to is attached along its high edge, so that edge sits on the rear
    // wall plane and only the low edge overhangs the street. The rear wall is
    // raised in the renderer to meet it; the slab closes the roof itself.
    const zHigh = -depth / 2;
    const zLow = depth / 2 + eaves;
    const fl: Vertex = [-hw, 0, zLow];
    const fr: Vertex = [hw, 0, zLow];
    const rr: Vertex = [hw, rise, zHigh];
    const rl: Vertex = [-hw, rise, zHigh];
    slab(fl, fr, rr, rl);
    fascia(fl, fr);
    fascia(fr, rr);
    fascia(rr, rl);
    fascia(rl, fl);
  } else {
    const fl: Vertex = [-hw, 0, hd];
    const fr: Vertex = [hw, 0, hd];
    const br: Vertex = [hw, 0, -hd];
    const bl: Vertex = [-hw, 0, -hd];
    const rr: Vertex = [ridgeHalf, rise, 0];
    const rl: Vertex = [-ridgeHalf, rise, 0];

    // +Z slope and -Z slope
    slab(fl, fr, rr, rl);
    slab(br, bl, rl, rr);

    if (form === "hip") {
      slabTriangle(fr, br, rr);
      slabTriangle(bl, fl, rl);
      fascia(fl, fr);
      fascia(fr, br);
      fascia(br, bl);
      fascia(bl, fl);
    } else {
      // A gable end shows the roof slab edge (博风板), not a tiled wall face;
      // the wall itself is added by the renderer behind this edge.
      fascia(fl, rl);
      fascia(rl, bl);
      fascia(fr, rr);
      fascia(rr, br);
      fascia(fl, fr);
      fascia(br, bl);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

/** Ridge geometry measurements, shared by the roof and its cap tile. */
export function roofMetrics(spec: RoofSpec) {
  return {
    halfWidth: spec.width / 2 + (spec.form === "lean-to" ? 0 : spec.eaves + (spec.form === "overhang" ? (spec.gableOver ?? 0.5) : 0)),
    halfDepth: spec.depth / 2 + spec.eaves,
    ridgeHalf: spec.form === "hip" ? Math.max(0.6, spec.width * 0.16) : spec.width / 2 + (spec.form === "lean-to" ? 0 : spec.eaves),
  };
}

/**
 * 单坡棚顶的两侧山墙。单坡屋面向后升起，如果侧墙只砌到檐口，
 * 墙顶与屋面底之间会露出一整块三角形空洞；这里补一块贴着屋面底的
 * 梯形/三角形墙板，让侧面闭合。
 */
/**
 * Top face of the roof slab at a local (x, z), relative to the roof base plane.
 * The rafters, purlins and bargeboards ride this real slab face; the underside
 * below is the same surface minus the slab, but it also clamps at the eave line
 * for wall headroom, which is a headroom guard rather than the slab surface.
 */
export function roofTopAt(spec: RoofSpec, x: number, z: number): number {
  const { width, depth, rise, eaves, form } = spec;
  if (form === "lean-to") {
    const zLow = depth / 2 + eaves;
    const span = Math.max(0.001, depth + eaves);
    const along = Math.min(span, Math.max(0, zLow - z));
    return (rise * along) / span;
  }
  const halfDepth = depth / 2 + eaves;
  const halfWidth = width / 2 + eaves + (form === "overhang" ? (spec.gableOver ?? 0.5) : 0);
  let top = rise * (1 - Math.min(halfDepth, Math.abs(z)) / halfDepth);
  if (form === "hip") {
    // The hip ends slope down to the eave corners, so the surface there is
    // lower than the ridge-side plane.
    const ridgeHalf = Math.max(0.6, width * 0.16);
    const run = halfWidth - ridgeHalf;
    const hipTop = run <= 0.001 ? rise : rise * Math.max(0, (halfWidth - Math.abs(x)) / run);
    top = Math.min(top, hipTop);
  }
  return top;
}

/**
 * Underside of the roof slab at a local (x, z), relative to the roof base
 * plane. Eave posts, lintels and bracket sets must stop here: the facade used
 * to end every post at the base plane and leave a 0.24 m void under the slab.
 */
export function roofUndersideAt(spec: RoofSpec, x: number, z: number): number {
  return Math.max(0, roofTopAt(spec, x, z) - ROOF_THICKNESS);
}

export function buildLeanToSideWallGeometry(spec: RoofSpec): THREE.BufferGeometry {
  const { width, depth, rise, eaves } = spec;
  const t = ROOF_THICKNESS;
  const zHigh = -depth / 2;
  const zFront = depth / 2;
  const span = Math.max(0.001, depth + eaves);
  const backTop = Math.max(0, rise - t);
  const frontTop = Math.max(0, (rise * eaves) / span - t);
  const x = width / 2 + 0.012;
  const positions: number[] = [];
  const uvs: number[] = [];
  const emit = (side: number, y: number, z: number) => {
    positions.push(side * x, y, z);
    uvs.push(z / Math.max(1, depth) + 0.5, y / Math.max(1, rise));
  };
  const face = (side: number, a: [number, number], b: [number, number], c: [number, number]) => {
    emit(side, a[0], a[1]);
    emit(side, b[0], b[1]);
    emit(side, c[0], c[1]);
  };
  if (backTop > 0.001) {
    // 右侧（+X）朝外；左侧（-X）反向绕序。
    face(1, [0, zFront], [0, zHigh], [backTop, zHigh]);
    face(-1, [0, zFront], [backTop, zHigh], [0, zHigh]);
    if (frontTop > 0.001) {
      face(1, [0, zFront], [backTop, zHigh], [frontTop, zFront]);
      face(-1, [0, zFront], [frontTop, zFront], [backTop, zHigh]);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * 山墙 infill: a thin wall panel at each gable wall plane, reaching from the
 * eave line to the underside of the roof. Kept out of the roof batch so it can
 * use the plaster or brick material instead of roof tiles.
 */
export function buildGableWallGeometry(spec: RoofSpec): THREE.BufferGeometry {
  const { width, depth, rise, eaves } = spec;
  const t = ROOF_THICKNESS;
  const zE = depth / 2;
  const hd = zE + eaves;
  const topE = rise * (1 - zE / hd) - t;
  const apex = rise - t;
  const x = width / 2;
  const positions: number[] = [];
  const uvs: number[] = [];
  const emit = (v: Vertex) => {
    positions.push(v[0], v[1], v[2]);
    uvs.push(v[2] / Math.max(1, depth) + 0.5, v[1] / Math.max(1, rise));
  };
  const face = (a: Vertex, b: Vertex, c: Vertex) => {
    emit(a);
    emit(b);
    emit(c);
  };
  // Left wall, normal -X.
  const l1: Vertex = [-x, 0, -zE];
  const l2: Vertex = [-x, 0, zE];
  const l3: Vertex = [-x, topE, zE];
  const l4: Vertex = [-x, apex, 0];
  const l5: Vertex = [-x, topE, -zE];
  face(l1, l2, l3);
  face(l1, l3, l4);
  face(l1, l4, l5);
  // Right wall, normal +X.
  const r1: Vertex = [x, 0, zE];
  const r2: Vertex = [x, 0, -zE];
  const r3: Vertex = [x, topE, -zE];
  const r4: Vertex = [x, apex, 0];
  const r5: Vertex = [x, topE, zE];
  face(r1, r2, r3);
  face(r1, r3, r4);
  face(r1, r4, r5);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}
/** A rectangular roof member in the roof's own frame: Y runs up from the eave line. */
export interface RoofTimberMember {
  x: number;
  y: number;
  z: number;
  /** Box size along X, Y and Z before the slope tilt is applied. */
  width: number;
  height: number;
  length: number;
  /** Tilt about X, carried by the ±Z slopes. */
  pitchX: number;
  /** Tilt about Z, carried by the 歇山 end slopes. */
  pitchZ: number;
}

/**
 * One size table for the whole roof frame: the rafter grid, the purlin lines
 * and the bargeboard profile, so street houses and compounds cannot drift
 * apart into two different roofs.
 */
export const ROOF_TIMBER = {
  /** 椽: 0.09 × 0.11, at most 0.6 m apart, 1.5 cm under the slab. */
  rafter: {
    width: 0.09,
    height: 0.11,
    clearance: 0.015,
    spacing: 0.6,
    eaveInset: 0.16,
    ridgeInset: 0.02,
    minLength: 0.45,
  },
  /** 檩: 0.14 × 0.16, three lines per slope at these fractions of the run. */
  purlin: { width: 0.14, height: 0.16, lines: [0.2, 0.55, 0.88], inset: 0.06, minLength: 0.4 },
  /** 博风板: 6 cm board hung just outside the verge, top edge 2 cm under the tiles. */
  barge: { thickness: 0.06, height: 0.26, drop: 0.02, gap: 0.015, eaveInset: 0.06, ridgeInset: 0.04 },
} as const;

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** Even stations from edge to edge, never more than `spacing` apart. */
function stations(span: number, spacing: number): number[] {
  if (!(span > 0.4)) return [];
  const steps = Math.max(1, Math.ceil(span / spacing));
  const result: number[] = [];
  for (let index = 0; index <= steps; index += 1) {
    result.push(round3(-span / 2 + (span / steps) * index));
  }
  return result;
}

/**
 * One box riding a slope that falls toward +Z. `yA`/`yB` are the roof face at
 * the two ends; the top face sits `clearance` below that face, measured along
 * the slope normal, so the member head can never break the tiles.
 */
function memberAlongZ(
  x: number,
  zA: number,
  yA: number,
  zB: number,
  yB: number,
  width: number,
  height: number,
  clearance: number
): RoofTimberMember | null {
  const dz = zB - zA;
  const dy = yB - yA;
  if (dz <= 0.001 || dy >= -0.001) return null;
  const run = Math.hypot(dz, dy);
  return {
    x,
    y: (yA + yB) / 2 - (clearance + height / 2) / (dz / run),
    z: (zA + zB) / 2,
    width,
    height,
    length: run,
    pitchX: Math.atan2(-dy, dz),
    pitchZ: 0,
  };
}

/** The same member on a slope that falls toward +X, which is what a 歇山 end carries. */
function memberAlongX(
  xA: number,
  yA: number,
  xB: number,
  yB: number,
  z: number,
  width: number,
  height: number,
  clearance: number
): RoofTimberMember | null {
  const dx = xB - xA;
  const dy = yB - yA;
  if (dx <= 0.001 || dy >= -0.001) return null;
  const run = Math.hypot(dx, dy);
  return {
    x: (xA + xB) / 2,
    y: (yA + yB) / 2 - (clearance + height / 2) / (dx / run),
    z,
    width: run,
    height,
    length: width,
    pitchX: 0,
    pitchZ: Math.atan2(dy, dx),
  };
}

/**
 * 椽: a rafter at every station, running from the eave up to the ridge on every
 * slope that carries tiles. 人字坡 / 悬山 get both slopes, 歇山 gets all four, and
 * 单坡 one. The head stays under the slab and the eave end stops inside the
 * fascia, so the silhouette of the roof does not change.
 */
export function planRoofRafters(spec: RoofSpec): RoofTimberMember[] {
  const { form, depth, eaves } = spec;
  const { halfWidth, halfDepth } = roofMetrics(spec);
  const cfg = ROOF_TIMBER.rafter;
  const t = ROOF_THICKNESS;
  const members: RoofTimberMember[] = [];
  /** Slab face under the tiles; the clearance is applied per member. */
  const face = (x: number, z: number): number => roofTopAt(spec, x, z) - t;

  if (form === "lean-to") {
    const zA = -depth / 2 + cfg.ridgeInset;
    const zB = depth / 2 + eaves - cfg.eaveInset;
    if (zB - zA >= cfg.minLength) {
      for (const x of stations(Math.max(0, spec.width - 0.2), cfg.spacing)) {
        const member = memberAlongZ(x, zA, face(x, zA), zB, face(x, zB), cfg.width, cfg.height, cfg.clearance);
        if (member) members.push(member);
      }
    }
    return members;
  }

  const ridgeHalf = form === "hip" ? Math.max(0.6, spec.width * 0.16) : halfWidth;
  const run = Math.max(0.001, halfWidth - ridgeHalf);
  /** How far a rafter may climb toward the ridge before the hip plane cuts it off. */
  const hipCut = (x: number): number =>
    form === "hip" ? halfDepth * Math.max(0, (Math.abs(x) - ridgeHalf) / run) : 0;
  const zEave = halfDepth - cfg.eaveInset;
  for (const x of stations(Math.max(0, 2 * (halfWidth - 0.1)), cfg.spacing)) {
    const zRidge = Math.max(cfg.ridgeInset, hipCut(x));
    if (zEave - zRidge < cfg.minLength) continue;
    const member = memberAlongZ(x, zRidge, face(x, zRidge), zEave, face(x, zEave), cfg.width, cfg.height, cfg.clearance);
    if (member) members.push(member, { ...member, z: -member.z, pitchX: -member.pitchX });
  }
  if (form === "hip") {
    const xEave = halfWidth - cfg.eaveInset;
    for (const z of stations(Math.max(0, 2 * (halfDepth - 0.1)), cfg.spacing)) {
      const xRidge = ridgeHalf + run * Math.min(1, Math.abs(z) / halfDepth);
      if (xEave - xRidge < cfg.minLength) continue;
      const member = memberAlongX(xRidge, face(xRidge, z), xEave, face(xEave, z), z, cfg.width, cfg.height, cfg.clearance);
      if (member) members.push(member, { ...member, x: -member.x, pitchZ: -member.pitchZ });
    }
  }
  return members;
}

/**
 * 檩: the beams the rafters bear on, three per slope and every one of them
 * horizontal across the frontage. 硬山 keeps them inside the gable wall face,
 * 悬山 and 歇山 carry them out to the eave, and on a hip they stop where the end
 * slope takes over so no purlin end hangs in the air.
 */
export function planRoofPurlins(spec: RoofSpec): RoofTimberMember[] {
  const { form, rise, depth, eaves } = spec;
  const { halfWidth, halfDepth } = roofMetrics(spec);
  const cfg = ROOF_TIMBER.purlin;
  const rafter = ROOF_TIMBER.rafter;
  const t = ROOF_THICKNESS;
  const members: RoofTimberMember[] = [];
  const slope = form === "lean-to" ? Math.atan2(rise, Math.max(0.001, depth + eaves)) : Math.atan2(rise, halfDepth);
  const cosSlope = Math.max(0.2, Math.cos(slope));
  /** Underside of the rafters at a purlin line; the purlin tucks just under it. */
  const beamTop = (z: number): number => roofTopAt(spec, 0, z) - t - rafter.clearance - rafter.height / cosSlope;

  if (form === "lean-to") {
    const zHigh = -depth / 2;
    const span = Math.max(0.1, depth / 2 + eaves - zHigh);
    for (const line of cfg.lines) {
      const z = zHigh + span * line;
      members.push({
        x: 0,
        y: beamTop(z) - cfg.height / 2,
        z,
        width: Math.max(0, spec.width - 0.12),
        height: cfg.height,
        length: cfg.width,
        pitchX: 0,
        pitchZ: 0,
      });
    }
    return members;
  }

  const ridgeHalf = form === "hip" ? Math.max(0.6, spec.width * 0.16) : halfWidth;
  const run = Math.max(0.001, halfWidth - ridgeHalf);
  const zMax = form === "gable" ? Math.max(0.2, depth / 2 - 0.05) : halfDepth;
  for (const line of cfg.lines) {
    const z = zMax * line;
    if (z < 0.06) continue;
    const spanX =
      form === "hip"
        ? 2 * (ridgeHalf + run * Math.min(1, z / halfDepth)) - cfg.inset
        : form === "overhang"
          ? 2 * (halfWidth - 0.05)
          : spec.width - 0.12;
    if (spanX < cfg.minLength) continue;
    const member: RoofTimberMember = {
      x: 0,
      y: beamTop(z) - cfg.height / 2,
      z,
      width: spanX,
      height: cfg.height,
      length: cfg.width,
      pitchX: 0,
      pitchZ: 0,
    };
    members.push(member, { ...member, z: -z });
  }
  return members;
}

/**
 * 博风板: the board along each verge of a 人字坡, hung just outside the gable
 * wall and following the slope, its top edge 2 cm under the tiles so the roof
 * outline still ends on the slab. 歇山 and 单坡 have no verge to close.
 */
export function planRoofBargeBoards(spec: RoofSpec): RoofTimberMember[] {
  const { form } = spec;
  if (form !== "gable" && form !== "overhang") return [];
  const { halfWidth, halfDepth } = roofMetrics(spec);
  const cfg = ROOF_TIMBER.barge;
  const zA = cfg.ridgeInset;
  const zB = halfDepth - cfg.eaveInset;
  if (zB - zA < 0.3) return [];
  const x = halfWidth + cfg.thickness / 2 + cfg.gap;
  const board = memberAlongZ(x, zA, roofTopAt(spec, 0, zA), zB, roofTopAt(spec, 0, zB), cfg.thickness, cfg.height, cfg.drop);
  if (!board) return [];
  const members: RoofTimberMember[] = [];
  for (const end of [1, -1]) {
    members.push(
      { ...board, x: end * x },
      { ...board, x: end * x, z: -board.z, pitchX: -board.pitchX },
    );
  }
  return members;
}

/** The whole roof frame in placement order: rafters, then purlins, then bargeboards. */
export function planRoofTimber(spec: RoofSpec): RoofTimberMember[] {
  return [...planRoofRafters(spec), ...planRoofPurlins(spec), ...planRoofBargeBoards(spec)];
}

/**
 * Local transform of one member, with the roof base plane lifted to `bodyTop`.
 * Both the street renderer and the compound builder place this same plan, so
 * the tilt lives here rather than in either caller.
 */
export function roofMemberMatrix(member: RoofTimberMember, bodyTop: number): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(member.x, bodyTop + member.y, member.z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(member.pitchX, 0, member.pitchZ)),
    new THREE.Vector3(member.width, member.height, member.length)
  );
}

/**
 * 椽檩的远景档。椽截面只有 0.09 m，在 1920×1080 / 45° 视场里 60 m 外只剩约 2 px 宽，
 * 0.6 m 的椽距也不过十几像素——再远这一层椽网读不出形，却要按全城总量付 84,192 个
 * 三角面（实测两个批次 40,956 + 43,236，见 docs/stage-11/roof-lod.md §4）。所以给它们单独一档：
 * 相机离最近一栋建筑的外接球超过 60 m 就整批不画，退到 44 m 才回来。
 */
export const ROOF_TIMBER_LOD = {
  /** 超过这个距离不再交付椽檩，单位米（相机到最近建筑外接球表面的距离）。 */
  hideAbove: 60,
  /** 重新出现必须近到这个距离；中间 16 m 是滞回带，相机停在阈值上不会来回闪。 */
  showBelow: 44,
  /**
   * 相机高度（世界坐标 y，米）不到这个标高就一律画椽檩，不看距离。
   * 距离判据单独用会在「贴着某一栋楼、但整城都在远处」的机位上误判（展厅里正是这种机位：
   * 相机离屋壳十几米，可它并不是俯瞰），加一条「先到屋顶以上再看远近」把这种机位挡掉。
   */
  birdEyeHeight: 40,
  /** 两次判定之间的最小间隔，单位秒。判定本身只是 O(建筑数) 的标量运算，不分配对象。 */
  checkInterval: 0.2,
} as const;

/**
 * 远景档要不要画椽檩。`visible` 是上一次的结论：滞回带内的相机移动不改变结果，只有
 * 越过对应那条阈值才翻一次。两个数里任何一个不是有限数时按「画」处理——宁可多画一层椽，
 * 也不要因为一次坏读数让整座城的屋顶突然空掉。
 */
export function roofTimberVisible(
  distanceToNearestBuilding: number,
  cameraHeight: number,
  visible: boolean
): boolean {
  if (!Number.isFinite(distanceToNearestBuilding) || !Number.isFinite(cameraHeight)) return true;
  if (cameraHeight < ROOF_TIMBER_LOD.birdEyeHeight) return true;
  return visible
    ? distanceToNearestBuilding <= ROOF_TIMBER_LOD.hideAbove
    : distanceToNearestBuilding < ROOF_TIMBER_LOD.showBelow;
}

/**
 * 相机到最近一栋建筑外接球表面的距离（米），0 表示相机在某个球里。`spheres` 每栋建筑
 * 摊平四个数：球心 x / y / z 与半径，顺序与 buildings 一致；空数组给 +∞，相机坐标不是
 * 有限数给 NaN（由 roofTimberVisible 判成「画」，坏读数不会偷掉近景的椽）。
 *
 * 取「最近一栋」而不是逐栋分档，是因为椽檩现在仍是整城一个批次：只要相机还贴着城里
 * 任何一栋楼，椽檩就整批留着，近景永远不会少东西；只有拉到俯瞰全城的高度才整批退场。
 */
export function nearestBuildingGap(
  cameraX: number,
  cameraY: number,
  cameraZ: number,
  spheres: Float32Array
): number {
  if (!Number.isFinite(cameraX + cameraY + cameraZ)) return Number.NaN;
  let nearest = Number.POSITIVE_INFINITY;
  for (let i = 0; i + 3 < spheres.length; i += 4) {
    const dx = cameraX - spheres[i];
    const dy = cameraY - spheres[i + 1];
    const dz = cameraZ - spheres[i + 2];
    const gap = Math.sqrt(dx * dx + dy * dy + dz * dz) - spheres[i + 3];
    if (gap < nearest) nearest = gap;
  }
  return nearest > 0 ? nearest : 0;
}
