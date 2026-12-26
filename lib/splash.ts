// iPhone launch images (public/splash). iOS only uses one whose size matches the screen exactly.
const SCREENS = [[375, 667, 2], [414, 736, 3], [375, 812, 3], [414, 896, 2], [414, 896, 3], [390, 844, 3], [428, 926, 3], [393, 852, 3], [430, 932, 3], [402, 874, 3], [420, 912, 3], [440, 956, 3]];

export const SPLASH = SCREENS.flatMap(([w, h, r]) =>
  (["light", "dark"] as const).map((mode) => ({
    url: `/splash/${mode}-${w * r}x${h * r}.png`,
    media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait) and (prefers-color-scheme: ${mode})`,
  })),
);
