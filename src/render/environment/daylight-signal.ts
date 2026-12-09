/**
 * One-place signal for "how much daylight is there right now".
 * `WeatherRig` owns the value (it already computes `day`); decorative layers
 * that are not lit (unlit additive surfaces such as river foam) read it so they
 * stop glowing at 2 a.m.
 */
export const daylightSignal = { value: 1 };