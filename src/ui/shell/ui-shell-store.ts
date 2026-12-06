import { create } from "zustand";

/** Three ways to look at the same city, sharing one canvas and one world. */
export type UiMode = "immersive" | "manage" | "design";

/** Left navigation sections; each one owns a slice of the inspector. */
export type NavSection =
  | "overview"
  | "buildings"
  | "residents"
  | "economy"
  | "transport"
  | "events"
  | "environment"
  | "venues"
  | "analysis";

/**
 * One selection across the whole UI. The legacy stores keep their own ids
 * (selectedBuildingId / selectedResidentId); this is the shell-level view of
 * "what is selected", not a second source of truth.
 */
export type SceneSelection =
  | { type: "building"; id: string }
  | { type: "compound"; id: string }
  | { type: "resident"; id: string }
  | { type: "business"; id: string }
  | { type: "vehicle"; id: string }
  | { type: "vessel"; id: string }
  | { type: "event"; id: string }
  | { type: "venue"; id: string }
  | null;

/** What the context rail is about: the selected object, never "nothing". */
export type ActiveContextTarget = NonNullable<SceneSelection>;

/** Where the info card hangs, in CSS pixels relative to the viewport. */
export interface ScreenAnchor {
  x: number;
  y: number;
}

/** The world point the projector follows; null means "no world point known". */
export interface WorldAnchor {
  x: number;
  y: number;
  z: number;
}

interface UiShellState {
  mode: UiMode;
  section: NavSection;
  leftOpen: boolean;
  leftLocked: boolean;
  bottomOpen: boolean;
  topOpen: boolean;
  seasonPanelOpen: boolean;
  /** Observation mode hides every shell layer except the exit dock. */
  photoMode: boolean;
  selection: SceneSelection;
  /** The overlay detail page; only this flag mounts the inspector aside. */
  detailOpen: boolean;
  /** Screen anchor of the selected object, written by the scene projector. */
  anchor: ScreenAnchor | null;
  /** World point the anchor is projected from; null falls back to the pointer. */
  anchorWorld: WorldAnchor | null;
  setMode: (mode: UiMode) => void;
  setSection: (section: NavSection) => void;
  toggleLeft: () => void;
  revealLeftOnHover: () => void;
  hideLeftOnHover: () => void;
  toggleBottom: () => void;
  toggleTop: () => void;
  openSeasonPanel: () => void;
  closeSeasonPanel: () => void;
  setPhotoMode: (on: boolean) => void;
  togglePhotoMode: () => void;
  select: (selection: SceneSelection) => void;
  openDetail: () => void;
  closeDetail: () => void;
  setAnchor: (anchor: ScreenAnchor | null) => void;
  setAnchorWorld: (point: WorldAnchor | null) => void;
}

/** Immersive mode folds the nav drawer; the detail page is the reader's own call. */
function panelsForMode(mode: UiMode): { leftOpen: boolean; leftLocked: boolean } {
  const open = mode !== "immersive";
  return { leftOpen: open, leftLocked: open };
}

/**
 * The city opens as a painting: nothing sits on the right edge. Selecting a
 * scene object fills the context rail and drops a card next to the object;
 * the inspector aside exists only while the detail page is open, and the nav
 * travels as an overlay drawer.
 */
export const useUiShellStore = create<UiShellState>((set) => ({
  mode: "immersive",
  section: "overview",
  leftOpen: false,
  leftLocked: false,
  bottomOpen: false,
  topOpen: true,
  seasonPanelOpen: false,
  photoMode: false,
  selection: null,
  detailOpen: false,
  anchor: null,
  anchorWorld: null,
  setMode: (mode) => set({ mode, ...panelsForMode(mode) }),
  /** Choosing a section is a request for its page, so the page opens with it. */
  setSection: (section) => set({ section, detailOpen: true }),
  toggleLeft: () =>
    set((state) =>
      state.leftOpen
        ? state.leftLocked
          ? { leftOpen: false, leftLocked: false }
          : { leftLocked: true }
        : { leftOpen: true, leftLocked: true },
    ),
  revealLeftOnHover: () => set((state) => (state.leftLocked || state.leftOpen ? {} : { leftOpen: true })),
  hideLeftOnHover: () => set((state) => (state.leftLocked || !state.leftOpen ? {} : { leftOpen: false })),
  toggleBottom: () => set((state) => ({ bottomOpen: !state.bottomOpen })),
  toggleTop: () => set((state) => ({ topOpen: !state.topOpen })),
  openSeasonPanel: () => set({ seasonPanelOpen: true }),
  closeSeasonPanel: () => set({ seasonPanelOpen: false }),
  setPhotoMode: (on) => set({ photoMode: on }),
  togglePhotoMode: () => set((state) => ({ photoMode: !state.photoMode })),
  /** Selecting keeps the page as it is; clearing the selection drops both anchors. */
  select: (selection) =>
    set(selection ? { selection } : { selection: null, anchor: null, anchorWorld: null }),
  openDetail: () => set({ detailOpen: true }),
  closeDetail: () => set({ detailOpen: false }),
  setAnchor: (anchor) => set({ anchor }),
  setAnchorWorld: (anchorWorld) => set({ anchorWorld }),
}));
