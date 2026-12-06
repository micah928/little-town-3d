export type EntityId = string;

export interface Vec2 {
  x: number;
  y: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Transform {
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
}

export type EntityType = "building" | "resident" | "vehicle" | "road";

export interface BaseEntity {
  id: EntityId;
  type: EntityType;
  transform: Transform;
}
