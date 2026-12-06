import { useMemo } from "react";
import * as THREE from "three";
import type { Storefront } from "../../world/types";
import { NORTHERN_SONG_MATERIALS as M } from "../../data/styles/northern-song/material-config";
import { GeoBatch } from "../shared/geo-batch";
import { PLAQUE_CELL_ASPECT, createPlaqueAtlas, type PlaqueUv } from "./plaque-atlas";

const Y_AXIS = new THREE.Vector3(0, 1, 0);
/** 匾面只比板厚半毫米，闪不开 z-fighting 也不会浮起来。 */
const PLAQUE_Z = 0.052;
/** 匾面宽度取板宽的 0.8，两侧留出压边，字不顶到金边。 */
const PLAQUE_WIDTH_SHARE = 0.8;

function trs(x: number, y: number, z: number, ry: number, sx: number, sy: number, sz: number): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromAxisAngle(Y_AXIS, ry),
    new THREE.Vector3(sx, sy, sz)
  );
}

const PLAQUE_PLANE = new THREE.PlaneGeometry(1, 1);

/**
 * 复用同一枚单位四边形，只改 UV：GeoBatch.add 会克隆几何，
 * 所以每块匾都能拿到自己那一格图集切片。
 */
function plaquePlane(uv: PlaqueUv): THREE.BufferGeometry {
  const attribute = PLAQUE_PLANE.getAttribute("uv") as THREE.BufferAttribute;
  attribute.setXY(0, uv.u0, uv.v1);
  attribute.setXY(1, uv.u1, uv.v1);
  attribute.setXY(2, uv.u0, uv.v0);
  attribute.setXY(3, uv.u1, uv.v0);
  attribute.needsUpdate = true;
  return PLAQUE_PLANE;
}

/**
 * 店招、幌子与门前摊棚：位置与朝向全部来自 Storefront 数据，
 * 所以同一栋楼的招牌、幌子、摊位永远对齐同一条街。
 */
function buildShopfronts(
  shops: Storefront[],
  uvOf: ((board: string) => PlaqueUv | null) | null
) {
  const board = new GeoBatch();
  const cloth = new GeoBatch();
  const timber = new GeoBatch();
  const trim = new GeoBatch();
  const plaque = new GeoBatch();

  for (const shop of shops) {
    const facing = shop.facing;

    if (shop.signboard) {
      const base = new THREE.Matrix4().compose(
        new THREE.Vector3(shop.signboard.x, shop.signboard.y, shop.signboard.z),
        new THREE.Quaternion().setFromAxisAngle(Y_AXIS, facing),
        new THREE.Vector3(1, 1, 1)
      );
      const width = Math.max(1.2, Math.min(2.6, shop.frontageWidth * 0.42));
      board.addBox(base.clone().multiply(trs(0, 0, 0, 0, width, 0.62, 0.1)));
      board.addBox(base.clone().multiply(trs(0, 0.42, 0, 0, width + 0.16, 0.12, 0.16)));
      board.addBox(base.clone().multiply(trs(0, -0.42, 0, 0, width + 0.16, 0.12, 0.16)));
      // 匾额金边：上下两条压边、左右两条抱边，板面才有一块匾的读法。
      trim.addBox(base.clone().multiply(trs(0, 0.29, 0.01, 0, width + 0.08, 0.07, 0.13)));
      trim.addBox(base.clone().multiply(trs(0, -0.29, 0.01, 0, width + 0.08, 0.07, 0.13)));
      trim.addBox(base.clone().multiply(trs(width / 2 + 0.04, 0, 0.01, 0, 0.07, 0.58, 0.13)));
      trim.addBox(base.clone().multiply(trs(-width / 2 - 0.04, 0, 0.01, 0, 0.07, 0.58, 0.13)));
      // 匾文：字牌贴在板面正面，字宽高比由图集格子决定。
      const inscription = uvOf ? uvOf(shop.board) : null;
      if (inscription) {
        const plaqueWidth = width * PLAQUE_WIDTH_SHARE;
        plaque.add(
          plaquePlane(inscription),
          base.clone().multiply(
            trs(0, 0, PLAQUE_Z, 0, plaqueWidth, plaqueWidth / PLAQUE_CELL_ASPECT, 1)
          )
        );
      }
      // 匾下两支托木，避免招牌像贴在墙上。
      for (const side of [1, -1]) {
        timber.addBox(base.clone().multiply(trs(side * width * 0.34, -0.56, -0.03, 0, 0.08, 0.34, 0.18)));
      }
      // 竖招：门前挑出一根横杆、挂一块与街垂直的立牌，从街上看是第二种轮廓。
      if (shop.frontageWidth >= 3.2) {
        const armX = width / 2 + 0.34;
        const hangX = width / 2 + 0.66;
        timber.addBox(base.clone().multiply(trs(armX, 0.66, 0, 0, 0.72, 0.09, 0.09)));
        timber.addBox(base.clone().multiply(trs(armX - 0.18, 0.46, 0, 0, 0.08, 0.4, 0.08)));
        board.addBox(base.clone().multiply(trs(hangX, -0.04, 0, 0, 0.1, 1.24, 0.46)));
        trim.addBox(base.clone().multiply(trs(hangX, 0.62, 0, 0, 0.12, 0.08, 0.5)));
        trim.addBox(base.clone().multiply(trs(hangX, -0.7, 0, 0, 0.12, 0.08, 0.5)));
      }
    }

    if (shop.banner) {
      const base = new THREE.Matrix4().compose(
        new THREE.Vector3(shop.banner.x, shop.banner.y, shop.banner.z),
        new THREE.Quaternion().setFromAxisAngle(Y_AXIS, facing),
        new THREE.Vector3(1, 1, 1)
      );
      timber.addBox(base.clone().multiply(trs(0.62, -0.55, 0, 0, 0.09, 1.5, 0.09)));
      cloth.addBox(base.clone().multiply(trs(0, -0.45, 0, 0, 0.62, 1.5, 0.05)));
      // 幌子的上下横杆与下摆铅坠，布面不再是一块悬空的布片。
      trim.addBox(base.clone().multiply(trs(0, 0.28, 0, 0, 0.7, 0.06, 0.08)));
      trim.addBox(base.clone().multiply(trs(0, -1.2, 0, 0, 0.7, 0.06, 0.08)));
    }
  }

  return {
    board: board.build(),
    cloth: cloth.build(),
    timber: timber.build(),
    trim: trim.build(),
    plaque: plaque.build(),
  };
}

export function ShopfrontRenderer({ shops }: { shops: Storefront[] }) {
  const atlas = useMemo(
    () =>
      createPlaqueAtlas(
        shops.filter((shop) => shop.signboard !== null).map((shop) => shop.board)
      ),
    [shops]
  );
  const geometries = useMemo(
    () => buildShopfronts(shops, atlas ? atlas.uvOf : null),
    [shops, atlas]
  );
  const materials = useMemo(
    () => ({
      board: new THREE.MeshLambertMaterial({ color: M.signboardWood }),
      cloth: new THREE.MeshLambertMaterial({ color: M.bannerOchre, side: THREE.DoubleSide }),
      timber: new THREE.MeshLambertMaterial({ color: M.timberDark }),
      trim: new THREE.MeshStandardMaterial({ color: "#C9A24A", roughness: 0.55, metalness: 0.25 }),
      plaque: atlas
        ? new THREE.MeshStandardMaterial({ map: atlas.texture, roughness: 0.72, metalness: 0.04 })
        : null,
    }),
    [atlas]
  );

  return (
    <group>
      {(Object.keys(materials) as Array<keyof typeof materials>).map((key) => {
        const geometry = geometries[key];
        const material = materials[key];
        if (!geometry || !material) return null;
        return (
          <mesh
            key={key}
            geometry={geometry}
            material={material}
            castShadow={key !== "plaque"}
            receiveShadow
          />
        );
      })}
    </group>
  );
}