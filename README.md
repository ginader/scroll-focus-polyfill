# focusable-scrollers-polyfill

A zero-dependency plain JavaScript polyfill that brings native **keyboard-focusable scroll containers** (Chrome 132+, Edge 132+, Firefox) to browsers that still lack it (Safari / WebKit).

**Live Demo:** https://ginader.com/scroll-focus-polyfill/  
**LinkedIn Post:** https://dir.kg/scroll-focus-polyfill-linkedin

When a scrollable container overflows **and** has no sequentially focusable (tabbable) descendants, the polyfill dynamically sets `tabindex="0"`. When it stops overflowing or gains a focusable descendant, the polyfill removes the `tabindex="0"` it added. Author-set `tabindex` attributes and ARIA semantics are never modified.

## Why?

Overflowing `<pre><code>` blocks and other scroll containers can be scrolled effortlessly with a mouse or trackpad, but keyboard users must be able to focus them first. Chrome, Edge (132+), and Firefox now make overflowing scroll containers automatically focusable by default. In Safari/WebKit, they are skipped during Tab navigation unless they have an explicit `tabindex="0"`.

Adding `tabindex="0"` unconditionally to every code block creates pointless tab stops on blocks that don't actually overflow. This polyfill uses runtime feature detection (no user-agent sniffing) so it stays completely idle in browsers with native support and dynamically manages only overflowing containers without focusable descendants where support is missing.

## Quick Start

### Drop-in CDN script (zero config)

```html
<script
  type="module"
  src="https://cdn.jsdelivr.net/npm/focusable-scrollers-polyfill/src/auto.js"
></script>
```

You can also use `https://unpkg.com/focusable-scrollers-polyfill/src/auto.js` or a self-hosted `./src/auto.js`. It automatically initializes on `DOMContentLoaded` (or immediately if already loaded) and exposes the controller instance on `globalThis.keyboardFocusableScrollers`.

Optional attributes on the `<script type="module">` tag:

```html
<script
  type="module"
  src="https://cdn.jsdelivr.net/npm/focusable-scrollers-polyfill/src/auto.js"
  data-selector="pre"
  data-force="true"
></script>
```

- `data-selector`: CSS selector to limit managed elements (e.g. `"pre"`).
- `data-force`: set to `"true"` (or a bare `data-force` attribute) to run even in browsers with native support. Set to `"false"` to disable.

### npm & ES module API

```bash
npm install focusable-scrollers-polyfill
```

```js
import {
  initKeyboardFocusableScrollers,
  createKeyboardFocusableScrollers,
  supportsKeyboardFocusableScrollers,
  isOverflowingScrollContainer,
  hasFocusableDescendant,
} from 'focusable-scrollers-polyfill';

const controller = initKeyboardFocusableScrollers({
  // Optional: limit to specific elements (default: null -> all scroll containers)
  selector: 'pre',
});
```

Or import the auto-initializing entry point:

```js
import 'focusable-scrollers-polyfill/auto';
```

## API Reference

### `supportsKeyboardFocusableScrollers()`
Returns `boolean`. Probes the browser with a hidden overflowing `<div>` and checks whether `probe.focus()` succeeds. Caches the result once `document.body` is available.

### `isOverflowingScrollContainer(element, options?)`
Returns `boolean` if `element` is a visible, non-inert, non-natively-focusable `HTMLElement` that overflows along an axis with `overflow` set to `auto`, `scroll`, or `overlay`.

- `options.overflowThreshold` (default: `1`): minimum pixel overflow required to avoid subpixel rounding false positives.

### `hasFocusableDescendant(container, options?)`
Returns `boolean` if `container` contains at least one visible, enabled, non-inert sequentially focusable descendant (respecting `tabindex`, `disabled`, `fieldset[disabled]` / first `<legend>`, `hidden`, `inert`, and `<details>` first `<summary>`).

### `createKeyboardFocusableScrollers(options?)`
Creates a controller instance.

| Option | Default | Description |
| --- | --- | --- |
| `root` | `document` | Observation root (`Document` or `HTMLElement`). |
| `selector` | `null` | Optional CSS selector to restrict candidate elements (e.g. `'pre'`). |
| `force` | `false` | Run even when native browser support is detected. |
| `overflowThreshold` | `1` | Minimum pixel overflow threshold per axis. |
| `includeContainersWithFocusableChildren` | `false` | When `true`, manage overflowing containers even if they contain focusable descendants. |
| `autoStart` | `true` | Automatically start observing and evaluating on creation. |

Returned controller:
- `controller.active` (`boolean`): whether the polyfill is currently active.
- `controller.nativeSupport` (`boolean`): result of `supportsKeyboardFocusableScrollers()`.
- `controller.start()`: start (or restart) observing and managing elements.
- `controller.refresh()`: synchronously re-evaluate all candidates.
- `controller.destroy()`: disconnect observers, remove listeners, and clean up all polyfill-added `tabindex="0"` attributes (leaving author-set attributes untouched).
- `controller.getManagedElements()`: returns an array of elements currently managed by this instance.

### `initKeyboardFocusableScrollers(options?)`
Same options as `createKeyboardFocusableScrollers()`, but waits for `DOMContentLoaded` if `document.readyState === 'loading'`.

## Running the Demo Locally

Try the hosted demo at https://ginader.com/scroll-focus-polyfill/, or run it locally:

```bash
npm run demo
```

Then open `http://localhost:4173/demo/` in Safari and Chrome.

> **macOS Safari note:** For <kbd>Tab</kbd> to visit all focusable items on a page in Safari, enable **Safari → Settings → Advanced → "Press Tab to highlight each item on a webpage"** (or press <kbd>Option</kbd>+<kbd>Tab</kbd>).

In Chrome (which has native support), check **Force mode** in the diagnostics panel to see the polyfill dynamically manage `tabindex="0"` live.

## Automated Testing (Chromium & WebKit)

Install dev dependencies and Playwright browser binaries:

```bash
npm install
npx playwright install chromium webkit
```

Run the test suite:

```bash
npm test              # runs both Chromium and WebKit
npm run test:chromium # Chromium only
npm run test:webkit   # WebKit (Safari engine) only
```

## License

MIT — see [LICENSE](./LICENSE).
