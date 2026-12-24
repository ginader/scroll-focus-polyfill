import { initKeyboardFocusableScrollers } from './index.js';

function getScriptOptions() {
  if (typeof document === 'undefined') return {};

  const scripts = [...document.scripts];
  const script =
    document.currentScript ||
    scripts.find((s) => s.src && new URL(s.src, location.href).href === import.meta.url) ||
    scripts.find(
      (s) =>
        s.src &&
        /focusable-scrollers-polyfill|scroll-focus-polyfill|(?:^|\/)auto\.js(?:[?#]|$)/.test(s.src)
    );

  if (!script) return {};

  return {
    selector: script.getAttribute('data-selector') || null,
    force: script.hasAttribute('data-force') && script.getAttribute('data-force') !== 'false',
  };
}

const controller = initKeyboardFocusableScrollers(getScriptOptions());
globalThis.keyboardFocusableScrollers = controller;

export default controller;
