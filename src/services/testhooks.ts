// Hooks for automated tests only. They are off for children: they turn on only when a tester sets
// localStorage "bea-test" = "1" (Playwright does this), so answers are never exposed in normal play.
export const TEST_MODE = (() => {
  try { return localStorage.getItem('bea-test') === '1'; } catch { return false; }
})();

export function exposeForTests(values: Record<string, unknown>) {
  if (TEST_MODE) Object.assign(window as object, values);
}
