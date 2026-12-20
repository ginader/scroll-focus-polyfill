const SCROLLABLE = /^(auto|scroll|overlay)$/;
const NATIVELY_FOCUSABLE =
  'a[href],area[href],button,input:not([type="hidden"]),select,textarea,iframe,audio[controls],video[controls],[contenteditable]:not([contenteditable="false"])';
const FOCUSABLE_DESCENDANT = `${NATIVELY_FOCUSABLE},summary,[tabindex],embed,object[usemap]`;
const OBSERVED_ATTRS = ['style', 'class', 'hidden', 'inert', 'disabled', 'tabindex', 'href', 'contenteditable'];

let cachedSupport = null;

const isFirstSummary = (el) =>
  el.tagName === 'SUMMARY' &&
  el.parentElement?.tagName === 'DETAILS' &&
  el.parentElement.querySelector(':scope > summary') === el;

const isHidden = (el, s = getComputedStyle(el)) =>
  el.hidden || s.display === 'none' || s.visibility === 'hidden' || s.visibility === 'collapse';

const isScrollableStyle = (el) => {
  const s = getComputedStyle(el);
  return SCROLLABLE.test(s.overflowX) || SCROLLABLE.test(s.overflowY);
};

/** Runtime feature detection for native keyboard-focusable scroll containers. */
export function supportsKeyboardFocusableScrollers() {
  if (typeof document === 'undefined' || !document.body) return false;
  if (cachedSupport !== null) return cachedSupport;

  const probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText =
    'position:fixed;top:0;left:0;width:20px;height:20px;overflow:auto;opacity:0;pointer-events:none;clip-path:inset(50%)';
  const inner = document.createElement('div');
  inner.style.cssText = 'width:100px;height:100px';
  probe.append(inner);

  const prev = document.activeElement;
  document.body.append(probe);

  try {
    probe.focus({ preventScroll: true });
    cachedSupport = document.activeElement === probe;
  } finally {
    if (prev && prev !== document.body && prev !== document.documentElement && prev !== probe && prev.focus) {
      prev.focus({ preventScroll: true });
    } else if (document.activeElement === probe) {
      probe.blur();
    }
    probe.remove();
  }
  return cachedSupport;
}

/** True when `el` is a visible, non-inert, non-interactive overflowing scroll container. */
export function isOverflowingScrollContainer(el, { overflowThreshold = 1 } = {}) {
  if (
    typeof HTMLElement === 'undefined' ||
    !(el instanceof HTMLElement) ||
    el === document.body ||
    el === document.documentElement ||
    el.closest('[inert]') ||
    el.matches(NATIVELY_FOCUSABLE) ||
    isFirstSummary(el)
  ) {
    return false;
  }

  const s = getComputedStyle(el);
  if (isHidden(el, s) || (!el.clientWidth && !el.clientHeight)) return false;

  return (
    (SCROLLABLE.test(s.overflowX) && el.scrollWidth - el.clientWidth > overflowThreshold) ||
    (SCROLLABLE.test(s.overflowY) && el.scrollHeight - el.clientHeight > overflowThreshold)
  );
}

/** True when `container` has at least one visible, enabled, non-inert tabbable descendant. */
export function hasFocusableDescendant(container, { ignoreElements } = {}) {
  for (const node of container.querySelectorAll(FOCUSABLE_DESCENDANT)) {
    if (
      ignoreElements?.has(node) ||
      node.closest('[inert]') ||
      node.matches(':disabled') ||
      (node.tagName === 'SUMMARY' && !isFirstSummary(node))
    ) {
      continue;
    }
    if (node.hasAttribute('tabindex')) {
      const val = Number.parseInt(node.getAttribute('tabindex') ?? '', 10);
      if (Number.isNaN(val) || val < 0) continue;
    }
    if (!isHidden(node) && node.getClientRects().length) return true;
  }
  return false;
}

/** Creates a controller that manages `tabindex="0"` on overflowing scroll containers. */
export function createKeyboardFocusableScrollers({
  root = document,
  selector = null,
  force = false,
  overflowThreshold = 1,
  includeContainersWithFocusableChildren = false,
  autoStart = true,
} = {}) {
  const managed = new Set();
  const justRemoved = new WeakSet();
  const observed = new Set();
  let active = false;
  let rafId = 0;
  let ro = null;
  let mo = null;

  const getRoot = () => (root === document ? document.body : root);

  const release = (el) => {
    managed.delete(el);
    if (el.getAttribute('tabindex') === '0') {
      justRemoved.add(el);
      el.removeAttribute('tabindex');
    }
  };

  function collectCandidates() {
    const searchRoot = getRoot();
    const set = new Set(managed);

    if (searchRoot) {
      const match = selector ? (el) => el.matches(selector) : isScrollableStyle;
      if (
        searchRoot instanceof HTMLElement &&
        searchRoot !== document.body &&
        searchRoot !== document.documentElement &&
        match(searchRoot)
      ) {
        set.add(searchRoot);
      }
      for (const el of searchRoot.querySelectorAll(selector || '*')) {
        if (el instanceof HTMLElement && (selector || isScrollableStyle(el))) set.add(el);
      }
    }

    // Reverse document order (bottom-up) so nested scrollers resolve in one pass.
    return [...set].sort((a, b) => {
      if (a === b) return 0;
      const pos = a.compareDocumentPosition(b);
      return pos & Node.DOCUMENT_POSITION_FOLLOWING ? 1 : pos & Node.DOCUMENT_POSITION_PRECEDING ? -1 : 0;
    });
  }

  function syncResizeObserver(candidates) {
    if (!ro) return;
    const next = new Set();
    for (const el of candidates) {
      if (!el.isConnected) continue;
      next.add(el);
      for (const child of el.children) next.add(child);
    }
    for (const target of observed) {
      if (!next.has(target)) {
        ro.unobserve(target);
        observed.delete(target);
      }
    }
    for (const target of next) {
      if (!observed.has(target)) {
        ro.observe(target);
        observed.add(target);
      }
    }
  }

  function refresh() {
    if (!active) return;
    const searchRoot = getRoot();
    const candidates = collectCandidates();
    syncResizeObserver(candidates);

    for (const el of candidates) {
      const inScope =
        el.isConnected &&
        (searchRoot === document.body
          ? el !== document.body && el !== document.documentElement
          : Boolean(searchRoot && (el === searchRoot || searchRoot.contains(el)))) &&
        (!selector || el.matches(selector));

      if (!inScope) {
        if (managed.has(el)) release(el);
        continue;
      }

      // Preserve author-set tabindex attributes.
      if (!managed.has(el) && el.hasAttribute('tabindex')) continue;

      const shouldFocus =
        isOverflowingScrollContainer(el, { overflowThreshold }) &&
        (includeContainersWithFocusableChildren || !hasFocusableDescendant(el));

      if (shouldFocus && !managed.has(el)) {
        justRemoved.delete(el);
        el.setAttribute('tabindex', '0');
        managed.add(el);
      } else if (!shouldFocus && managed.has(el)) {
        release(el);
      }
    }
  }

  const scheduleRefresh = () => {
    if (!active || rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      refresh();
    });
  };

  function handleMutations(records) {
    let dirty = false;
    for (const { type, attributeName, target } of records) {
      if (type === 'attributes' && attributeName === 'tabindex' && target instanceof HTMLElement) {
        // Ignore mutations caused by our own setAttribute / removeAttribute calls.
        if (managed.has(target)) {
          if (target.getAttribute('tabindex') === '0') continue;
          managed.delete(target);
        } else if (justRemoved.has(target) && !target.hasAttribute('tabindex')) {
          justRemoved.delete(target);
          continue;
        }
      }
      dirty = true;
    }
    if (dirty) scheduleRefresh();
  }

  function start() {
    const observeRoot = getRoot();
    if (active || !observeRoot || (!force && supportsKeyboardFocusableScrollers())) return controller;
    active = true;

    if (typeof ResizeObserver !== 'undefined') ro = new ResizeObserver(scheduleRefresh);
    if (typeof MutationObserver !== 'undefined') {
      mo = new MutationObserver(handleMutations);
      mo.observe(observeRoot, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: OBSERVED_ATTRS,
      });
    }

    window.addEventListener('resize', scheduleRefresh);
    window.addEventListener('load', scheduleRefresh);
    root.addEventListener('load', scheduleRefresh, true);
    document.fonts?.ready?.then(() => active && scheduleRefresh());

    refresh();
    return controller;
  }

  function destroy() {
    if (!active) return;
    active = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    ro?.disconnect();
    mo?.disconnect();
    ro = mo = null;
    observed.clear();

    window.removeEventListener('resize', scheduleRefresh);
    window.removeEventListener('load', scheduleRefresh);
    root.removeEventListener('load', scheduleRefresh, true);

    for (const el of managed) {
      if (el.getAttribute('tabindex') === '0') el.removeAttribute('tabindex');
    }
    managed.clear();
  }

  const controller = {
    get active() {
      return active;
    },
    get nativeSupport() {
      return supportsKeyboardFocusableScrollers();
    },
    start,
    refresh,
    destroy,
    getManagedElements: () => [...managed],
  };

  if (autoStart) start();
  return controller;
}

/** Initializes the polyfill, waiting for DOMContentLoaded if the document is still loading. */
export function initKeyboardFocusableScrollers(options = {}) {
  if (typeof document !== 'undefined' && document.readyState === 'loading') {
    const controller = createKeyboardFocusableScrollers({ ...options, autoStart: false });
    document.addEventListener('DOMContentLoaded', () => controller.start(), { once: true });
    return controller;
  }
  return createKeyboardFocusableScrollers(options);
}
