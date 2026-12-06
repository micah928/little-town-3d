import { describe, expect, it } from "vitest";
import { generateTown } from "../../src/world/generation";
import { buildWalkGraph } from "../../src/world/navigation/walk-network";
import { buildWalkNetwork } from "../../src/world/navigation/walk-network-generator";
import { cacheKey, PathCache } from "../../src/simulation/navigation/path-cache";
import { createPathQuery } from "../../src/simulation/navigation/path-query";
import type { PathSuccess } from "../../src/simulation/navigation/pathfinding-types";

const town = generateTown({
  config: { seed: "little-town-001", width: 240, depth: 200, stylePreset: "northern-song-bianjing" },
});
const assets = buildWalkNetwork(town);
const graph = buildWalkGraph(assets.network);
const startNodeId = assets.entrances[0].connectedWalkNodeId;
const endNodeId = assets.entrances[assets.entrances.length - 1].connectedWalkNodeId;

function samplePath(): PathSuccess {
  return {
    ok: true,
    nodeIds: ["a", "b"],
    edgeIds: ["e1"],
    points: [
      { x: 0, y: 0, z: 0 },
      { x: 3, y: 0, z: 4 },
    ],
    totalDistance: 5,
    cost: 5,
  };
}

describe("path cache", () => {
  it("builds a stable key from version and endpoints", () => {
    expect(cacheKey({ networkVersion: "v1", startNodeId: "a", endNodeId: "b" }), "key shape").toBe("v1|a|b");
    expect(
      cacheKey({ networkVersion: "v2", startNodeId: "a", endNodeId: "b" }),
      "version isolates keys",
    ).not.toBe(cacheKey({ networkVersion: "v1", startNodeId: "a", endNodeId: "b" }));
    expect(
      cacheKey({ networkVersion: "v1", startNodeId: "b", endNodeId: "a" }),
      "direction isolates keys",
    ).not.toBe(cacheKey({ networkVersion: "v1", startNodeId: "a", endNodeId: "b" }));
  });

  it("counts a miss and returns null for an unseen key", () => {
    const cache = new PathCache();
    const key = { networkVersion: "v1", startNodeId: "a", endNodeId: "b" };
    expect(cache.get(key), "unseen path").toBeNull();
    const stats = cache.getStats();
    expect(stats.requests, "requests").toBe(1);
    expect(stats.misses, "misses").toBe(1);
    expect(stats.hits, "hits").toBe(0);
    expect(cache.size, "cache size").toBe(0);
  });

  it("serves a stored path as a hit", () => {
    const cache = new PathCache();
    const key = { networkVersion: "v1", startNodeId: "a", endNodeId: "b" };
    cache.set(key, samplePath());
    const hit = cache.get(key);
    expect(hit, "stored path").not.toBeNull();
    expect(hit?.totalDistance, "stored distance").toBe(5);
    const stats = cache.getStats();
    expect(stats.requests, "requests").toBe(1);
    expect(stats.hits, "hits").toBe(1);
    expect(stats.misses, "misses").toBe(0);
    expect(cache.size, "cache size").toBe(1);
  });

  it("hands out copies so callers cannot mutate the cache", () => {
    const cache = new PathCache();
    const key = { networkVersion: "v1", startNodeId: "a", endNodeId: "b" };
    cache.set(key, samplePath());
    const first = cache.get(key);
    expect(first, "first read").not.toBeNull();
    if (!first) return;
    first.nodeIds.push("injected");
    first.edgeIds.length = 0;
    first.points[0].x = 999;
    const second = cache.get(key);
    expect(second?.nodeIds, "node ids after mutation").toEqual(["a", "b"]);
    expect(second?.edgeIds, "edge ids after mutation").toEqual(["e1"]);
    expect(second?.points[0].x, "first point after mutation").toBe(0);
  });

  it("does not leak a path across network versions", () => {
    const cache = new PathCache();
    cache.set({ networkVersion: "v1", startNodeId: "a", endNodeId: "b" }, samplePath());
    expect(
      cache.get({ networkVersion: "v2", startNodeId: "a", endNodeId: "b" }),
      "other version must miss",
    ).toBeNull();
    expect(cache.getStats().misses, "miss count").toBe(1);
  });

  it("averages the compute time", () => {
    const cache = new PathCache();
    cache.recordCompute(2);
    cache.recordCompute(4);
    cache.recordCompute(6);
    const stats = cache.getStats();
    expect(stats.computed, "computed count").toBe(3);
    expect(stats.averageComputeMs, "average compute ms").toBeCloseTo(4, 9);
  });

  it("returns stats snapshots", () => {
    const cache = new PathCache();
    cache.get({ networkVersion: "v1", startNodeId: "a", endNodeId: "b" });
    const stats = cache.getStats();
    stats.hits = 99;
    expect(cache.getStats().hits, "internal hits").toBe(0);
  });

  it("clears entries and stats", () => {
    const cache = new PathCache();
    const key = { networkVersion: "v1", startNodeId: "a", endNodeId: "b" };
    cache.set(key, samplePath());
    cache.get(key);
    cache.clear();
    expect(cache.size, "size after clear").toBe(0);
    expect(cache.getStats(), "stats after clear").toEqual({
      requests: 0,
      hits: 0,
      misses: 0,
      computed: 0,
      averageComputeMs: 0,
    });
    expect(cache.get(key), "read after clear").toBeNull();
  });

  it("serves repeated queries from the path cache", () => {
    const query = createPathQuery(graph);
    const first = query.find(startNodeId, endNodeId);
    expect(first.ok, "first route").toBe(true);
    const afterFirst = query.getStats();
    expect(afterFirst.computed, "computed after first").toBe(1);
    expect(afterFirst.hits, "hits after first").toBe(0);
    const second = query.find(startNodeId, endNodeId);
    expect(second, "cached route").toEqual(first);
    const afterSecond = query.getStats();
    expect(afterSecond.hits, "hits after second").toBe(1);
    expect(afterSecond.computed, "computed after second").toBe(1);
    expect(afterSecond.requests, "requests after second").toBe(2);
    expect(query.getCacheSize(), "cache size").toBe(1);
  });

  it("does not cache failed routes", () => {
    const query = createPathQuery(graph);
    const first = query.find("wn-missing", endNodeId);
    const second = query.find("wn-missing", endNodeId);
    expect(first.ok, "first failed route").toBe(false);
    expect(second.ok, "second failed route").toBe(false);
    expect(query.getCacheSize(), "cache size").toBe(0);
    expect(query.getStats().computed, "computed count").toBe(2);
    expect(query.getStats().misses, "miss count").toBe(2);
  });
});
