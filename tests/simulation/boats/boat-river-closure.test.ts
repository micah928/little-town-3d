import { describe, expect, it } from "vitest";
import { BoatSystem } from "../../../src/simulation/boats/boat-system";

interface FakeBoat { id: string; hasRoute: boolean; frame: { taskId: string | null } }

function fake(id: string, taskId: string | null, hasRoute = true): FakeBoat {
  return { id, hasRoute, frame: { taskId } };
}

describe("boat river closure", () => {
  it("recalls ordinary routes to berth but leaves the race and return trips alone", () => {
    const recalled: string[] = [];
    const system = Object.create(BoatSystem.prototype) as {
      agents: FakeBoat[];
      navigationClosed: boolean;
      setNavigationClosed: (closed: boolean) => void;
      returnToHome: (id: string) => boolean;
    };
    system.agents = [fake("bt-1", "deliver"), fake("bt-2", "water-festival"), fake("bt-3", "return-home"), fake("bt-4", null, false)];
    system.returnToHome = (id: string) => {
      recalled.push(id);
      return true;
    };
    system.setNavigationClosed(true);
    expect(recalled).toEqual(["bt-1"]);
    system.setNavigationClosed(true);
    expect(recalled).toEqual(["bt-1"]);
    system.setNavigationClosed(false);
    expect(recalled).toEqual(["bt-1"]);
  });
});
