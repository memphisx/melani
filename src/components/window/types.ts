/** One app action, listed once in priority order (Etesian "Window actions"). */
export interface WinAction {
  id: string;
  icon: string;
  label: string;
  shortcut?: string;
  disable?: boolean;
  /** a toggle that is currently on (e.g. the assistant panel) */
  active?: boolean;
  /** the click, so an action can open a menu where it was pressed */
  run: (e?: MouseEvent) => unknown;
}

export interface WinView {
  value: string;
  label: string;
  icon?: string;
}

/** Below this width the window takes the phone pattern: actions in a bottom toolbar. */
export const NARROW_AT = 560;
/** How many actions the bottom toolbar shows before ⋯. */
export const BOTTOM_COUNT = 3;
