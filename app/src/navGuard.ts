// Lets the editor veto navigation while there are unsaved changes.
let guard: (() => boolean) | null = null;

export function setNavGuard(fn: (() => boolean) | null) {
  guard = fn;
}

export function canLeave(): boolean {
  return guard ? guard() : true;
}

export const UNSAVED_PROMPT = "You have unsaved changes. Leave without saving?";
