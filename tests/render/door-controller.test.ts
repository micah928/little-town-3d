import { describe, expect, it } from "vitest";
import { DoorController } from "../../src/render/traditional-buildings/door-controller";

function controller(options = {}) {
  const opened: string[] = [];
  const closed: string[] = [];
  const door = new DoorController(["a", "b"], {
    openSeconds: 1,
    holdSeconds: 1,
    closeSeconds: 1,
    maxAngle: 1,
    onOpen: (buildingId) => opened.push(buildingId),
    onClose: (buildingId) => closed.push(buildingId),
    ...options,
  });
  return { door, opened, closed };
}

describe("door controller", () => {
  it("walks closed -> opening -> open -> closing -> closed", () => {
    const { door, opened, closed } = controller();
    expect(door.request({ buildingId: "a", action: "open" }, 0)).toBe(true);
    expect(door.update(0)[0]).toMatchObject({ buildingId: "a", phase: "opening", angle: 0 });
    const halfway = door.update(500)[0];
    expect(halfway.phase).toBe("opening");
    expect(halfway.angle).toBeCloseTo(0.5, 6);
    expect(door.update(1000)[0]).toMatchObject({ buildingId: "a", phase: "open", angle: 1 });
    expect(door.update(1500)[0].phase).toBe("open");
    expect(door.update(2000)[0].phase).toBe("closing");
    expect(door.update(2500)[0].angle).toBeCloseTo(0.5, 6);
    expect(door.update(3000)[0]).toMatchObject({ buildingId: "a", phase: "closed", angle: 0 });
    expect(opened).toEqual(["a"]);
    expect(closed).toEqual(["a"]);
    expect(door.activeCount()).toBe(0);
  });

  it("opens and closes independent doors in parallel", () => {
    const { door } = controller();
    door.request({ buildingId: "a", action: "open" }, 0);
    door.request({ buildingId: "b", action: "open" }, 0);
    const open = door.update(600);
    expect(open.find((item) => item.buildingId === "a")?.angle).toBeGreaterThan(0);
    expect(open.find((item) => item.buildingId === "b")?.angle).toBeGreaterThan(0);
    door.request({ buildingId: "a", action: "close" }, 1200);
    const closing = door.update(1500);
    expect(closing.find((item) => item.buildingId === "a")?.phase).toBe("closing");
    expect(closing.find((item) => item.buildingId === "b")?.phase).toBe("open");
  });

  it("emits open and close once for a complete cycle", () => {
    const { door, opened, closed } = controller();
    door.request({ buildingId: "a", action: "open" }, 0);
    door.request({ buildingId: "a", action: "open" }, 100);
    door.update(1100);
    door.request({ buildingId: "a", action: "open" }, 1200);
    door.update(2200);
    door.request({ buildingId: "a", action: "close" }, 2300);
    door.request({ buildingId: "a", action: "close" }, 2350);
    door.update(3400);
    expect(opened).toEqual(["a"]);
    expect(closed).toEqual(["a"]);
  });

  it("reopens while closing and emits a fresh open", () => {
    const { door, opened, closed } = controller();
    door.request({ buildingId: "a", action: "open" }, 0);
    door.update(1000);
    door.update(2000);
    door.update(2100);
    expect(door.request({ buildingId: "a", action: "open" }, 2150)).toBe(true);
    expect(door.update(2150)[0].phase).toBe("opening");
    expect(opened).toEqual(["a", "a"]);
    expect(closed).toEqual(["a"]);
  });

  it("ignores unknown buildings and requests after dispose", () => {
    const { door } = controller();
    expect(door.request({ buildingId: "missing", action: "open" }, 0)).toBe(false);
    door.dispose();
    expect(door.request({ buildingId: "a", action: "open" }, 0)).toBe(false);
    expect(door.update(100)).toEqual([]);
  });
});
