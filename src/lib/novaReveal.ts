/**
 * Non-blocking view switch helper.
 * Executes tab updates synchronously without browser ViewTransition top-layer
 * snapshots (which freeze hit-testing and rasterize heavy DOM layers on mobile),
 * letting lightweight compositor CSS transitions run while keeping every button
 * and nav tab 100% interactive on frame 0.
 */
export function runNovaCircleReveal(
  _originEl: HTMLElement | null | undefined,
  commitUpdate: () => void,
): void {
  commitUpdate();
}
