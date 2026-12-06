import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useSimulationStore } from "../../src/render/store/useSimulationStore";
import { useTownStore } from "../../src/render/store/useTownStore";
import { useTransportUiStore } from "../../src/ui/stores/transport-ui-store";
import {
  clearSceneSelection,
  sectionForSelection,
  selectBoatInScene,
  selectVehicleInScene,
} from "../../src/ui/shell/scene-selection";
import { useUiShellStore } from "../../src/ui/shell/ui-shell-store";

describe("scene selection routing", () => {
  it("names the section that owns each selected object kind", () => {
    expect(sectionForSelection(null)).toBeNull();
    expect(sectionForSelection({ type: "building", id: "bldg-0001" })).toBe("buildings");
    expect(sectionForSelection({ type: "compound", id: "compound-01" })).toBe("buildings");
    expect(sectionForSelection({ type: "resident", id: "res-0748" })).toBe("residents");
    expect(sectionForSelection({ type: "business", id: "biz-0012" })).toBe("economy");
    expect(sectionForSelection({ type: "vehicle", id: "vh-0000" })).toBe("transport");
    expect(sectionForSelection({ type: "vessel", id: "bt-005" })).toBe("transport");
    expect(sectionForSelection({ type: "event", id: "edge-004" })).toBe("events");
    expect(sectionForSelection({ type: "venue", id: "venue-01" })).toBe("venues");
  });

  describe("scene selection ownership", () => {
    beforeEach(() => clearSceneSelection());
    afterEach(() => clearSceneSelection());

    it("selecting a vehicle drops building, resident and boat selections", () => {
      useTownStore.getState().selectBuilding("bldg-0001");
      useSimulationStore.getState().selectResident("res-0748");
      useTransportUiStore.getState().selectBoat("bt-old");
      useUiShellStore.getState().select({ type: "resident", id: "res-0748" });

      selectVehicleInScene("vh-0000");

      expect(useTransportUiStore.getState().selectedVehicleId).toBe("vh-0000");
      expect(useTransportUiStore.getState().selectedBoatId).toBeNull();
      expect(useTownStore.getState().selectedBuildingId).toBeNull();
      expect(useSimulationStore.getState().selectedResidentId).toBeNull();
      expect(useUiShellStore.getState().selection).toEqual({ type: "vehicle", id: "vh-0000" });
    });

    it("selecting a boat drops the vehicle and mirrors the shell selection", () => {
      useTransportUiStore.getState().selectVehicle("vh-0000");

      selectBoatInScene("bt-000");

      expect(useTransportUiStore.getState().selectedBoatId).toBe("bt-000");
      expect(useTransportUiStore.getState().selectedVehicleId).toBeNull();
      expect(useUiShellStore.getState().selection).toEqual({ type: "vessel", id: "bt-000" });

      clearSceneSelection();
      expect(useTransportUiStore.getState().selectedBoatId).toBeNull();
      expect(useUiShellStore.getState().selection).toBeNull();
    });

    it("clearing the scene drops the card anchor with the selection", () => {
      useTownStore.getState().selectBuilding("bldg-0001");
      useUiShellStore.getState().select({ type: "building", id: "bldg-0001" });
      useUiShellStore.getState().setAnchor({ x: 512, y: 288 });
      useUiShellStore.getState().setAnchorWorld({ x: 4, y: 6, z: -2 });

      clearSceneSelection();

      const shell = useUiShellStore.getState();
      expect(shell.selection).toBeNull();
      expect(shell.anchor).toBeNull();
      expect(shell.anchorWorld).toBeNull();
      expect(shell.detailOpen).toBe(false);
    });

    it("selecting a boat leaves the detail page closed until it is asked for", () => {
      selectBoatInScene("bt-001");
      expect(useUiShellStore.getState().detailOpen).toBe(false);
    });
  });
});
