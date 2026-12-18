// Runs before the app bundle, including on an offline launch. Keep this script
// external so the production script-src policy can stay restricted to 'self'.
(() => {
  let choice;
  try {
    choice = JSON.parse(localStorage.getItem('lumen.settings.v1'))?.theme;
  } catch {
    // Storage may be blocked. Use the device setting until React takes over.
  }
  const dark = choice === 'dark' || (choice !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]').content = dark ? '#101022' : '#fafafe';
})();
