import { describe, expect, it } from "vitest";
import {
  ALLEY_VEHICLES,
  ZONE_VEHICLES,
  candidateVehicles,
  restrictionsFor,
  usableWidth,
  vehicleFits,
} from "../../src/world/transport/vehicle-restrictions";
import { VEHICLE_LENGTH, VEHICLE_TYPES, VEHICLE_WIDTH } from "../../src/world/transport/transport-types";

describe("edge restrictions", () => {
  it("keeps a pedestrian share of the carriageway", () => {
    expect(usableWidth(6, "street"), "street").toBe(4.6);
    expect(usableWidth(10, "street"), "wide street").toBe(8.6);
    expect(usableWidth(4, "bridge"), "bridge keeps a wider margin").toBe(1.4);
    expect(usableWidth(2.5, "riverside"), "riverside").toBe(1.1);
    expect(usableWidth(0, "street"), "floor").toBe(0.8);
  });

  it("never reports a usable width below the floor", () => {
    for (const width of [0, 0.2, 1, 1.4, 1.8]) {
      expect(usableWidth(width, "alley"), "width " + width).toBeGreaterThanOrEqual(0.8);
    }
    expect(VEHICLE_TYPES.length, "seven vehicle families").toBe(7);
  });

  it("admits every family on a wide street", () => {
    const restriction = restrictionsFor({ width: 10, kind: "street", streetClass: "market-main" });
    expect(restriction.allowedVehicleTypes, "allowed").toEqual([...VEHICLE_TYPES]);
    expect(restriction.maxVehicleWidth).toBe(8.6);
    expect(restriction.maxVehicleLength).toBe(7.5);
    expect(restriction.isNarrow).toBe(false);
    expect(restriction.maxSpeed).toBe(1.5);
    expect(restriction.costFactor).toBe(1.01);
  });

  it("limits alleys to the four light families", () => {
    const restriction = restrictionsFor({ width: 4, kind: "alley" });
    expect(restriction.allowedVehicleTypes).toEqual(ALLEY_VEHICLES);
    expect(restriction.maxVehicleWidth).toBe(2.6);
    expect(restriction.isNarrow).toBe(false);
    expect(restriction.maxSpeed).toBe(1.05);
    expect(candidateVehicles("street", "alley")).toEqual(ALLEY_VEHICLES);
    expect(candidateVehicles("loading-zone")).toEqual(ZONE_VEHICLES);
    expect(candidateVehicles("plaza")).toEqual(VEHICLE_TYPES);
  });

  it("caps a narrow alley at 2.4 m and brakes it to 80%", () => {
    const restriction = restrictionsFor({ width: 3, kind: "alley" });
    expect(restriction.maxVehicleWidth).toBe(1.6);
    expect(restriction.maxVehicleLength).toBe(2.4);
    expect(restriction.isNarrow).toBe(true);
    expect(restriction.allowedVehicleTypes, "mule cart is 3.6 m long").toEqual([
      "wheelbarrow",
      "hand_cart",
      "sedan_chair",
    ]);
    expect(restriction.maxSpeed).toBe(0.84);
    expect(restriction.costFactor).toBe(1.61);
  });

  it("gives bridge decks a shorter length budget", () => {
    const wide = restrictionsFor({ width: 6, kind: "bridge" });
    expect(wide.maxVehicleWidth).toBe(3.4);
    expect(wide.maxVehicleLength).toBe(8);
    expect(wide.allowedVehicleTypes).toEqual(VEHICLE_TYPES);
    expect(wide.isNarrow).toBe(false);
    expect(wide.maxSpeed).toBe(0.95);

    const narrow = restrictionsFor({ width: 4, kind: "bridge" });
    expect(narrow.maxVehicleWidth).toBe(1.4);
    expect(narrow.maxVehicleLength).toBe(2.4);
    expect(narrow.isNarrow).toBe(true);
    expect(narrow.allowedVehicleTypes).toEqual(["wheelbarrow", "hand_cart", "sedan_chair"]);
    expect(narrow.maxSpeed).toBe(0.76);
    expect(narrow.costFactor).toBe(1.72);
  });

  it("prices loading spurs above ordinary roads", () => {
    const spur = restrictionsFor({ width: 2.6, kind: "loading-zone" });
    const street = restrictionsFor({ width: 2.6, kind: "street" });
    expect(spur.maxSpeed).toBe(0.56);
    expect(spur.costFactor).toBeGreaterThan(street.costFactor);
    expect(spur.isNarrow).toBe(true);
  });

  it("checks both the family list and the body dimensions", () => {
    const restriction = restrictionsFor({ width: 4, kind: "bridge" });
    const wheelbarrow = "wheelbarrow" as const;
    expect(vehicleFits(restriction, wheelbarrow, VEHICLE_WIDTH[wheelbarrow], VEHICLE_LENGTH[wheelbarrow])).toBe(true);
    expect(vehicleFits(restriction, "mule_cart", VEHICLE_WIDTH.mule_cart, VEHICLE_LENGTH.mule_cart)).toBe(false);
    expect(vehicleFits(restriction, wheelbarrow, 1.41, VEHICLE_LENGTH[wheelbarrow]), "over width").toBe(false);
    expect(vehicleFits(restriction, wheelbarrow, VEHICLE_WIDTH[wheelbarrow], 2.41), "over length").toBe(false);
  });

  it("tolerates sub-micrometre overshoot", () => {
    const allowed = ["hand_cart"] as const;
    const fits = (width: number, length: number): boolean =>
      vehicleFits(
        { allowedVehicleTypes: [...allowed], maxVehicleWidth: VEHICLE_WIDTH.hand_cart, maxVehicleLength: VEHICLE_LENGTH.hand_cart },
        "hand_cart",
        width,
        length,
      );
    expect(fits(VEHICLE_WIDTH.hand_cart + 5e-7, VEHICLE_LENGTH.hand_cart + 5e-7)).toBe(true);
    expect(fits(VEHICLE_WIDTH.hand_cart + 2e-6, VEHICLE_LENGTH.hand_cart)).toBe(false);
    expect(
      vehicleFits({ allowedVehicleTypes: ["wheelbarrow"], maxVehicleWidth: 9, maxVehicleLength: 9 }, "hand_cart", 1, 1),
    ).toBe(false);
  });

  it("is a pure function of the edge description", () => {
    const a = restrictionsFor({ width: 4.8, kind: "riverside" });
    const b = restrictionsFor({ width: 4.8, kind: "riverside" });
    expect(a).toEqual(b);
    expect(a.allowedVehicleTypes).not.toBe(b.allowedVehicleTypes);
    expect(Number.isFinite(a.costFactor)).toBe(true);
  });
});
