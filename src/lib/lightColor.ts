// Saturation and hue control the RGB mix. The lamp's brightness is independent.
export function readColor(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const value = Math.max(r, g, b),
    delta = value - Math.min(r, g, b);
  const sector =
    delta === 0 ? 0 : value === r ? (g - b) / delta : value === g ? 2 + (b - r) / delta : 4 + (r - g) / delta;
  return { hue: (sector * 60 + 360) % 360, saturation: value === 0 ? 0 : delta / value, value };
}

export function lightColor(hue: number, saturation: number, value = 1) {
  const h = (((hue % 360) + 360) % 360) / 60;
  const channel = (n: number) => {
    const k = (n + h) % 6;
    const c = value * (1 - saturation * Math.max(0, Math.min(k, 4 - k, 1)));
    return Math.round(255 * c)
      .toString(16)
      .padStart(2, '0');
  };
  return '#' + channel(5) + channel(3) + channel(1);
}
