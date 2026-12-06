import { describe, expect, it } from "vitest";
import { initializeTownSimulation } from "../../../src/simulation/initialize-town-simulation";
import { cityConfig } from "../../../src/world/city-scale";
import { generateTown } from "../../../src/world/generation";
import type { SocialKind } from "../../../src/simulation/social/social-types";

const town = generateTown({ config: cityConfig("stage7") });
const simulation = initializeTownSimulation(town, { startMinuteOfDay: 6 * 60 });

describe("城市社交接进步行系统", () => {
  it("一整个上午有人停下来说话，各自散开后日程照常", () => {
    const kinds = new Set<SocialKind>();
    let peakActive = 0;
    let peakParticipants = 0;
    let movingTalkers = 0;
    const startMinute = 6 * 60;

    for (let minute = 0; minute < 300; minute++) {
      simulation.engine.fastForward(1);
      const atMinute = startMinute + minute + 1;
      if (minute % 10 !== 9) continue;
      const summary = simulation.pedestrians.socialSummary(atMinute);
      const interactions = simulation.pedestrians.socialInteractions();
      peakActive = Math.max(peakActive, summary.active);
      peakParticipants = Math.max(peakParticipants, summary.participants);
      expect(summary.active).toBe(interactions.length);
      expect(summary.participants).toBe(
        interactions.reduce((total, interaction) => total + interaction.participantIds.length, 0),
      );
      const seen = new Set<string>();
      for (const interaction of interactions) {
        kinds.add(interaction.kind);
        expect(interaction.participantIds.length).toBeGreaterThanOrEqual(2);
        expect(interaction.endMinute - interaction.startMinute).toBeGreaterThanOrEqual(6);
        expect(interaction.endMinute - interaction.startMinute).toBeLessThanOrEqual(18);
        for (const residentId of interaction.participantIds) {
          expect(seen.has(residentId)).toBe(false);
          seen.add(residentId);
          const transform = simulation.pedestrians.transform(residentId);
          expect(transform?.socialKind).toBe(interaction.kind);
          if (transform?.walking) movingTalkers += 1;
        }
      }
    }

    expect(peakActive).toBeGreaterThan(0);
    expect(peakParticipants).toBeGreaterThanOrEqual(2);
    expect(movingTalkers).toBe(0);
    expect(kinds.size).toBeGreaterThanOrEqual(3);
    const final = simulation.pedestrians.socialSummary(startMinute + 300);
    expect(final.started).toBeGreaterThan(20);
    expect(final.finished).toBeGreaterThan(0);
    expect(final.longestMinutes).toBeLessThanOrEqual(18);
    // Planning continues while people talk: the morning still gets everybody out.
    expect(simulation.pedestrians.planMetrics().departed).toBeGreaterThan(200);
    expect(simulation.pedestrians.socialSummary(startMinute + 300).participants).toBeLessThan(
      simulation.world.residents.length,
    );
  });
});
