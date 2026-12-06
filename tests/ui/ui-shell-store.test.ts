import { beforeEach, describe, expect, it } from "vitest";
import { useUiShellStore } from "../../src/ui/shell/ui-shell-store";

const reset = () =>
  useUiShellStore.setState({
    mode: "manage",
    section: "overview",
    leftOpen: true,
    leftLocked: false,
    bottomOpen: false,
    topOpen: true,
    seasonPanelOpen: false,
    selection: null,
    detailOpen: false,
    anchor: null,
    anchorWorld: null,
  });

describe("ui shell store", () => {
  beforeEach(reset);

  it("opens in manage mode with the left rail out and nothing on the right", () => {
    const state = useUiShellStore.getState();
    expect(state.mode).toBe("manage");
    expect(state.section).toBe("overview");
    expect(state.leftOpen).toBe(true);
    expect(state.detailOpen).toBe(false);
    expect(state.anchor).toBeNull();
    expect(state.anchorWorld).toBeNull();
  });

  it("keeps no right-drawer state at all", () => {
    const state = useUiShellStore.getState() as unknown as Record<string, unknown>;
    for (const gone of ["rightOpen", "rightHover", "rightLocked"]) {
      expect(state).not.toHaveProperty(gone);
    }
    for (const gone of ["toggleRight", "openRight", "closeRight", "toggleRightLock", "setRightHover"]) {
      expect(state).not.toHaveProperty(gone);
    }
  });

  it("immersive mode folds the left rail without touching the detail page", () => {
    useUiShellStore.getState().setMode("immersive");
    expect(useUiShellStore.getState().leftOpen).toBe(false);
    useUiShellStore.getState().setMode("manage");
    expect(useUiShellStore.getState().leftOpen).toBe(true);

    useUiShellStore.getState().openDetail();
    useUiShellStore.getState().setMode("immersive");
    expect(useUiShellStore.getState().detailOpen).toBe(true);
    expect(useUiShellStore.getState().leftOpen).toBe(false);
  });

  it("switching section opens the detail page, even while immersed", () => {
    useUiShellStore.getState().setSection("events");
    expect(useUiShellStore.getState().section).toBe("events");
    expect(useUiShellStore.getState().detailOpen).toBe(true);

    useUiShellStore.getState().setMode("immersive");
    useUiShellStore.getState().closeDetail();
    useUiShellStore.getState().setSection("residents");
    expect(useUiShellStore.getState().section).toBe("residents");
    expect(useUiShellStore.getState().detailOpen).toBe(true);
  });

  it("opens and closes the detail page without dropping the selection", () => {
    useUiShellStore.getState().select({ type: "building", id: "bldg-0018" });
    useUiShellStore.getState().openDetail();
    expect(useUiShellStore.getState().detailOpen).toBe(true);

    useUiShellStore.getState().closeDetail();
    expect(useUiShellStore.getState().detailOpen).toBe(false);
    expect(useUiShellStore.getState().selection).toEqual({ type: "building", id: "bldg-0018" });
  });

  it("clears both anchors when the selection is dropped", () => {
    useUiShellStore.getState().select({ type: "vehicle", id: "vh-0000" });
    useUiShellStore.getState().setAnchor({ x: 640, y: 320 });
    useUiShellStore.getState().setAnchorWorld({ x: 12, y: 3.5, z: -8 });
    expect(useUiShellStore.getState().anchor).toEqual({ x: 640, y: 320 });
    expect(useUiShellStore.getState().anchorWorld).toEqual({ x: 12, y: 3.5, z: -8 });

    useUiShellStore.getState().select(null);
    expect(useUiShellStore.getState().selection).toBeNull();
    expect(useUiShellStore.getState().anchor).toBeNull();
    expect(useUiShellStore.getState().anchorWorld).toBeNull();
  });

  it("keeps the anchor when another object is selected", () => {
    useUiShellStore.getState().select({ type: "resident", id: "res-0748" });
    useUiShellStore.getState().setAnchor({ x: 200, y: 180 });
    useUiShellStore.getState().setAnchorWorld({ x: 1, y: 2, z: 3 });

    useUiShellStore.getState().select({ type: "resident", id: "res-0749" });
    expect(useUiShellStore.getState().selection).toEqual({ type: "resident", id: "res-0749" });
    expect(useUiShellStore.getState().anchor).toEqual({ x: 200, y: 180 });
    expect(useUiShellStore.getState().anchorWorld).toEqual({ x: 1, y: 2, z: 3 });

    useUiShellStore.getState().setAnchor(null);
    expect(useUiShellStore.getState().anchor).toBeNull();
    useUiShellStore.getState().setAnchorWorld(null);
    expect(useUiShellStore.getState().anchorWorld).toBeNull();
  });

  it("keeps the bottom almanac folded until asked", () => {
    expect(useUiShellStore.getState().bottomOpen).toBe(false);
    useUiShellStore.getState().toggleBottom();
    expect(useUiShellStore.getState().bottomOpen).toBe(true);
    useUiShellStore.getState().toggleBottom();
    expect(useUiShellStore.getState().bottomOpen).toBe(false);
  });

  it("folds the city status bar down to a marker", () => {
    expect(useUiShellStore.getState().topOpen).toBe(true);
    useUiShellStore.getState().toggleTop();
    expect(useUiShellStore.getState().topOpen).toBe(false);
    useUiShellStore.getState().toggleTop();
    expect(useUiShellStore.getState().topOpen).toBe(true);
  });

  it("opens and closes the four-season card", () => {
    expect(useUiShellStore.getState().seasonPanelOpen).toBe(false);
    useUiShellStore.getState().openSeasonPanel();
    expect(useUiShellStore.getState().seasonPanelOpen).toBe(true);
    useUiShellStore.getState().closeSeasonPanel();
    expect(useUiShellStore.getState().seasonPanelOpen).toBe(false);
  });

  it("toggles the left rail and leaves the detail page alone", () => {
    useUiShellStore.getState().toggleLeft();
    expect(useUiShellStore.getState().leftOpen).toBe(true);
    expect(useUiShellStore.getState().leftLocked).toBe(true);
    expect(useUiShellStore.getState().detailOpen).toBe(false);
    useUiShellStore.getState().toggleLeft();
    expect(useUiShellStore.getState().leftOpen).toBe(false);
    expect(useUiShellStore.getState().leftLocked).toBe(false);
  });

  it("opens the rail while hovering and closes it after the pointer leaves unless locked", () => {
    useUiShellStore.getState().hideLeftOnHover();
    useUiShellStore.getState().revealLeftOnHover();
    expect(useUiShellStore.getState().leftOpen).toBe(true);
    useUiShellStore.getState().hideLeftOnHover();
    expect(useUiShellStore.getState().leftOpen).toBe(false);

    useUiShellStore.getState().revealLeftOnHover();
    useUiShellStore.getState().toggleLeft();
    useUiShellStore.getState().hideLeftOnHover();
    expect(useUiShellStore.getState().leftOpen).toBe(true);
    expect(useUiShellStore.getState().leftLocked).toBe(true);
  });

  it("accepts every scene selection kind", () => {
    const kinds = ["building", "compound", "resident", "business", "vehicle", "vessel", "event", "venue"] as const;
    for (const type of kinds) {
      useUiShellStore.getState().select({ type, id: `${type}-1` });
      expect(useUiShellStore.getState().selection?.type).toBe(type);
    }
  });
});
