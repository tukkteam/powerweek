/**
 * The colours in tokens.json and the maths to check them with: what one looks like over another,
 * and how well one reads on another. For checks and tests; the app itself uses the CSS variables.
 */
import { readFileSync } from "node:fs";

const tokens = JSON.parse(readFileSync(new URL("../tokens.json", import.meta.url), "utf8"));

/** The themes' ids: dark and light. */
export const themes = tokens.color.themes.map((theme) => theme.id);

/** Every colour token by name, as written: by theme, and maybe pointing at another one. */
export const colours = new Map(tokens.color.tokens.map((token) => [token.name, token.value]));

/** A colour token in a theme, as #rrggbb. */
export const resolve = (name, theme) => {
  const value = colours.get(name)?.[theme];
  const alias = /^\{([^}]+)\}$/.exec(value ?? "");
  return alias ? resolve(alias[1], theme) : value;
};

const tints = new Map(tokens.tint.tokens.map((token) => [token.name, token.value]));

/** A tint token in a theme, as a number from 0 to 1. */
export const tint = (name, theme) => {
  const value = tints.get(name);
  const percent = /^([\d.]+)%$/.exec((typeof value === "string" ? value : value?.[theme]) ?? "");
  if (!percent) throw new Error(`No tint named ${name}, as a percentage, for ${theme}`);
  return Number(percent[1]) / 100;
};

const channels = (hex) => [0, 2, 4].map((i) => parseInt(hex.replace(/^#/, "").slice(i, i + 2), 16));

export const toLinear = (hex) =>
  channels(hex)
    .map((c) => c / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));

/** One colour over another, as the browser composes them: `strength` of the first, 0 to 1. */
export const over = (top, ground, strength) => {
  const [a, b] = [channels(top), channels(ground)];
  const mixed = a.map((c, i) => Math.round(c * strength + b[i] * (1 - strength)));
  return `#${mixed.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
};

const luminance = (hex) => {
  const [r, g, b] = toLinear(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** How well one colour reads on another, by WCAG: 4.5 or more for text, 3 for a control's edge. */
export const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
