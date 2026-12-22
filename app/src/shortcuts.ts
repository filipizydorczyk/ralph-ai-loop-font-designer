export interface ShortcutGroup {
  title: string;
  items: { keys: string; action: string }[];
}

// Alt+digit focuses the matching inspector panel (aria-label of its section).
export const TOOL_PANELS = [
  { key: "1", label: "Transform" },
  { key: "2", label: "Outline shaping" },
  { key: "3", label: "Weight, slant and mirror" },
  { key: "4", label: "Align and distribute" },
  { key: "5", label: "Spacing" },
  { key: "6", label: "Variants" },
  { key: "7", label: "Export" },
] as const;

export const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: "Project",
    items: [
      { keys: "Ctrl+S", action: "Save" },
      { keys: "Ctrl+Z", action: "Undo" },
      { keys: "Ctrl+Shift+Z / Ctrl+Y", action: "Redo" },
      { keys: "Ctrl+E", action: "Go to export" },
      { keys: "?", action: "Show this shortcuts list" },
    ],
  },
  {
    title: "Tools",
    items: TOOL_PANELS.map((t) => ({ keys: `Alt+${t.key}`, action: `Go to ${t.label}` })),
  },
  {
    title: "Selection",
    items: [
      { keys: "Ctrl+A", action: "Select all glyphs (in the canvas: all points)" },
      { keys: "Escape", action: "Clear point selection" },
      { keys: "Delete", action: "Delete selected points" },
      { keys: "S", action: "Toggle corner / smooth" },
      { keys: "Arrows (Shift = 10x)", action: "Nudge selected points" },
    ],
  },
  {
    title: "Canvas",
    items: [
      { keys: "+ / -", action: "Zoom in / out" },
      { keys: "0", action: "Fit glyph" },
      { keys: "Arrows", action: "Pan (nothing selected)" },
      { keys: "Space + drag", action: "Pan" },
      { keys: "Alt+A", action: "Add point after selection" },
    ],
  },
];
