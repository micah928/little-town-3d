/**
 * Pedestrian render layer (phase 4): instanced Northern-Song people, walk pose,
 * click-to-select, and the stage-7 animation hook.
 */
export { PedestrianRenderer } from "./PedestrianRenderer";
export {
  PedestrianAnimationClock,
  PedestrianBatches,
  pedestrianAnimationClock,
  type PedestrianPartBatch,
} from "./pedestrian-batches";
export {
  PedestrianInstanceRegistry,
  pedestrianInstanceRegistry,
  selectPedestrianAt,
} from "./pedestrian-picking";
export {
  DEFAULT_PEDESTRIAN_LOD_BANDS,
  PEDESTRIAN_HIDDEN_LOD,
  PEDESTRIAN_LOD_LABELS,
  countLods,
  lodForDistance,
  type PedestrianLod,
  type PedestrianLodBands,
  type PedestrianLodCounts,
} from "./pedestrian-lod";
export {
  PEDESTRIAN_POSES,
  PEDESTRIAN_POSE_IDS,
  blendPose,
  poseForActivity,
  poseForTransform,
  type PedestrianPose,
  type PedestrianPoseId,
} from "./pedestrian-poses";
export { PedestrianFarBatches, cardGeometry, silhouetteGeometry } from "./pedestrian-far";
export {
  PEDESTRIAN_PRESETS,
  type PedestrianHeadwear,
  type PedestrianPresetStyle,
} from "./pedestrian-presets";
export {
  PEDESTRIAN_HIDE_DISTANCE,
  PEDESTRIAN_RIG,
  type PedestrianColorSlot,
  type PedestrianPartId,
} from "./pedestrian-parts";
export type {
  CharacterPreset,
  PedestrianMovementState,
  PedestrianTransform,
} from "../../simulation/pedestrians/pedestrian-types";
