/**
 * Shared highlight palette for the annotation workspace.
 *
 * One source of truth used by BOTH views:
 *  - the editable document (CSS classes .doc-mark-yellow … via globals.css)
 *  - the original-PDF reader (inline rgba backgrounds on the highlight rects)
 *  - the selection toolbar / notes drawer (chip dots)
 */

export type HighlightColor = "yellow" | "blue" | "green" | "pink";

export type HlStyle = {
  /** rgba background for the PDF overlay rects (multiply blend) */
  bg: string;
  /** solid dot color for chips / pickers */
  chip: string;
  /** what this color MEANS (annotation taxonomy) */
  label: string;
  /** matching CSS class in globals.css for the editable-doc marks */
  markClass: string;
};

export const HL_COLORS: Record<HighlightColor, HlStyle> = {
  yellow: {
    bg: "rgba(250, 204, 21, 0.42)",
    chip: "#facc15",
    label: "Key claim",
    markClass: "doc-mark doc-mark-yellow",
  },
  blue: {
    bg: "rgba(96, 165, 250, 0.40)",
    chip: "#60a5fa",
    label: "Method",
    markClass: "doc-mark doc-mark-blue",
  },
  green: {
    bg: "rgba(74, 222, 128, 0.40)",
    chip: "#4ade80",
    label: "Result",
    markClass: "doc-mark doc-mark-green",
  },
  pink: {
    bg: "rgba(244, 114, 182, 0.40)",
    chip: "#f472b6",
    label: "Question",
    markClass: "doc-mark doc-mark-pink",
  },
};

export const HL_COLOR_KEYS = Object.keys(HL_COLORS) as HighlightColor[];

export function hlStyle(color: string): HlStyle {
  return HL_COLORS[(color as HighlightColor) in HL_COLORS ? (color as HighlightColor) : "yellow"];
}
