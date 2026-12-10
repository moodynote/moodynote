// Stamps the theme and the palette on the root before first paint: a module script runs too late.
// It repeats what src/shell/theme.ts and src/shell/palette.ts resolve, with the same storage keys.
(function () {
  var storedTheme = null;
  try {
    storedTheme = localStorage.getItem('moodynote.theme');
  } catch (error) {
    /* Storage can be blocked. */
  }
  document.documentElement.dataset.theme =
    storedTheme === 'light' || storedTheme === 'dark'
      ? storedTheme
      : window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light';

  var storedPalette = null;
  try {
    storedPalette = localStorage.getItem('moodynote.palette');
  } catch (error) {
    /* Storage can be blocked. */
  }
  var knownPalettes = ['graphite', 'paper', 'slate', 'sage', 'plum', 'contrast'];
  document.documentElement.dataset.palette =
    knownPalettes.indexOf(storedPalette) >= 0
      ? storedPalette
      : window.matchMedia('(prefers-contrast: more)').matches
        ? 'contrast'
        : 'graphite';
})();
