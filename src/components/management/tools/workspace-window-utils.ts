export interface WorkspaceWindowOrder<Id extends string = string> {
  id: Id;
  zIndex: number;
}

/** Keep floating tools in a compact layer below the modal overlay stack. */
export function raiseWorkspaceWindow<Id extends string>(
  windows: WorkspaceWindowOrder<Id>[],
  frontmostId: Id,
  baseZIndex: number,
): WorkspaceWindowOrder<Id>[] {
  const target = windows.find((window) => window.id === frontmostId);
  if (!target) return windows;

  const ordered = windows
    .filter((window) => window.id !== frontmostId)
    .sort((a, b) => a.zIndex - b.zIndex);
  ordered.push(target);
  return ordered.map((window, index) => ({
    id: window.id,
    zIndex: baseZIndex + index,
  }));
}

/** Returns the last rendered window among equal z-indexes, matching paint order. */
export function getFrontmostWorkspaceWindow(
  windows: WorkspaceWindowOrder[],
): string | null {
  let frontmost: WorkspaceWindowOrder | null = null;
  for (const candidate of windows) {
    if (!frontmost || candidate.zIndex >= frontmost.zIndex)
      frontmost = candidate;
  }
  return frontmost?.id ?? null;
}
