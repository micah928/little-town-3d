/**
 * The layer that marks a mesh as a bloom source.
 *
 * Selecting by layer instead of by brightness is what keeps the effect honest:
 * the bloom buffer renders ONLY these meshes, so a sunlit white wall at noon
 * cannot bloom just because its radiance is high. The threshold then only has to
 * trim within the marked set (a dim daytime lantern should stay quiet).
 */
export const BLOOM_LAYER = 1;
