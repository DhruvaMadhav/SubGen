import schema from "@shared/subtitle-style.json";

/**
 * The one subtitle style object.
 *
 * Everything that renders a subtitle — the live preview, the style panel, the
 * per-cue overrides and the burn-in request — resolves through here, so the
 * preview and the exported video always start from identical values.
 * `shared/subtitle-style.json` is the single source of truth; the backend
 * loads the very same file.
 */

/** Height of the frame the pixel values are authored against. */
export const REFERENCE_HEIGHT = schema.referenceHeight;

export const DEFAULT_STYLE = Object.freeze({ ...schema.defaults });

export const STYLE_KEYS = Object.freeze(Object.keys(schema.defaults));

/** Notes about properties the burn-in can only approximate. Keyed by property name. */
export const BURN_SUPPORT = Object.freeze({ ...schema.burnSupport });

/**
 * Merge style layers on top of the schema defaults, lowest priority first.
 * `resolveStyle(global, subtitle.styleOverrides)` produces the final computed
 * style for one cue — the same value the preview draws and the backend burns.
 */
export function resolveStyle(...layers) {
  const resolved = { ...DEFAULT_STYLE };
  for (const layer of layers) {
    if (!layer) continue;
    for (const [key, value] of Object.entries(layer)) {
      if (value !== undefined) resolved[key] = value;
    }
  }
  return resolved;
}

/** Final computed style for a single cue. */
export function resolveCueStyle(subtitle, globalStyle) {
  return resolveStyle(globalStyle, subtitle?.styleOverrides);
}

const toNumber = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/**
 * Split a cue into layout tokens. Word-timed cues keep their timings so the
 * active-word highlight can be reproduced frame for frame during export.
 */
export function subtitleTokens(subtitle) {
  if (subtitle?.words?.length) {
    return subtitle.words.map((word) => ({
      text: String(word.text ?? ""),
      start: Number(word.start),
      end: Number(word.end),
    }));
  }
  return String(subtitle?.text ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((text) => ({ text }));
}

function greedyWrap(tokens, maxChars) {
  const lines = [];
  let current = [];
  let length = 0;
  for (const token of tokens) {
    const width = token.text.length;
    if (current.length && length + 1 + width > maxChars) {
      lines.push(current);
      current = [];
      length = 0;
    }
    current.push(token);
    length += (current.length > 1 ? 1 : 0) + width;
  }
  if (current.length) lines.push(current);
  return lines;
}

/**
 * Break tokens into lines. Deliberately character based (not pixel based) so
 * that the browser and the Python side agree on where every line breaks.
 * When the result overflows `maxLines` the limit is relaxed until it fits —
 * text is re-balanced across lines, never dropped.
 */
export function wrapTokens(tokens, style) {
  if (!tokens.length) return [];
  const maxChars = Math.max(1, Math.round(toNumber(style.maxCharsPerLine, 36)));
  const maxLines = Math.max(1, Math.round(toNumber(style.maxLines, 2)));
  const total = tokens.reduce((sum, token) => sum + token.text.length + 1, -1);

  let limit = maxChars;
  let lines = greedyWrap(tokens, limit);
  while (lines.length > maxLines && limit < total) {
    limit = Math.ceil(limit * 1.15) + 1;
    lines = greedyWrap(tokens, limit);
  }
  return lines;
}

const parseHex = (hex) => {
  const clean = String(hex || "#000000").replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean.padEnd(6, "0");
  return [0, 2, 4].map((offset) => parseInt(full.slice(offset, offset + 2), 16) || 0);
};

export const hexToRgb = (hex) => parseHex(hex).join(", ");

/** Blend two hex colours. Mirrored by `_mix_hex()` in backend/app/burn.py. */
export function mixHex(startHex, endHex, ratio) {
  const start = parseHex(startHex);
  const end = parseHex(endHex);
  const mixed = start.map((channel, index) => Math.round(channel + (end[index] - channel) * ratio));
  return `#${mixed.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * Fill colour for one word. A gradient is interpolated word by word (or line by
 * line when vertical) because that is the only gradient libass can reproduce,
 * and the preview must show what the export will produce.
 */
export function tokenColor(style, lineIndex, lineCount, tokenIndex, tokenCount) {
  if (String(style.colorMode || "single") !== "gradient") return style.textColor || "#FFFFFF";
  const ratio = String(style.gradientDirection || "90deg").startsWith("180")
    ? lineIndex / Math.max(1, lineCount - 1)
    : tokenIndex / Math.max(1, tokenCount - 1);
  return mixHex(style.textColor || "#FFFFFF", style.gradientColor || "#A78BFA", ratio);
}

/**
 * Where the subtitle block sits inside the reference frame, in reference-frame
 * pixels. Mirrored exactly by `resolve_geometry()` in backend/app/subtitle_style.py.
 */
export function resolveGeometry(style, frameWidth) {
  const position = String(style.position || "bottom-center");
  const [verticalRaw, horizontalRaw] = position.split("-");
  const vertical = ["top", "center", "bottom"].includes(verticalRaw) ? verticalRaw : "bottom";
  const blockAlign = ["left", "center", "right"].includes(horizontalRaw) ? horizontalRaw : "center";
  const textAlignRaw = String(style.alignment || "center");
  const textAlign = ["left", "center", "right"].includes(textAlignRaw) ? textAlignRaw : blockAlign;

  const safeMargin = toNumber(style.safeMargin, 20);
  const band = Math.max(1, frameWidth - 2 * safeMargin);
  const content = band * (clamp(toNumber(style.maxWidth, 85), 1, 100) / 100);
  const slack = Math.max(0, band - content);

  let marginLeft = safeMargin + (blockAlign === "left" ? 0 : blockAlign === "right" ? slack : slack / 2);
  let marginRight = safeMargin + (blockAlign === "right" ? 0 : blockAlign === "left" ? slack : slack / 2);

  const horizontalOffset = toNumber(style.horizontalOffset, 0);
  marginLeft = Math.max(0, marginLeft + horizontalOffset);
  marginRight = Math.max(0, marginRight - horizontalOffset);

  const verticalOffset = toNumber(style.verticalOffset, 0);
  const marginTop = vertical === "top" ? safeMargin + verticalOffset : 0;
  const marginBottom = vertical === "bottom" ? toNumber(style.bottomOffset, 30) - verticalOffset : 0;

  return { vertical, blockAlign, textAlign, marginLeft, marginRight, marginTop, marginBottom, verticalOffset };
}
