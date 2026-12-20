const SCROLLABLE_VALUES = new Set(['auto', 'scroll', 'overlay']);

const NATIVELY_FOCUSABLE_SELECTOR = [
  'textarea',
  'select',
  'input',
  'button',
  'a[href]',
  'area[href]',
  'iframe',
  'audio[controls]',
  'video[controls]',
  '[contenteditable]:not([contenteditable="false"])',
].join(', ');

const FOCUSABLE_DESCENDANT_SELECTOR = [
  'a[href]',
  'area[href]',
  'button',
  'input:not([type="hidden"])',
  'select',
  'textarea',
  'iframe',
  'audio[controls]',
  'video[controls]',
  'summary',
  '[tabindex]',
  '[contenteditable]:not([contenteditable="false"])',
  'embed',
  'object[usemap]',
].join(', ');

const OBSERVED_ATTRIBUTES = [
  'style',
  'class',
  'hidden',
  'inert',
  'disabled',
  'tabindex',
  'href',
  'contenteditable',
];

let cachedNativeSupport = null;

/**
 * Returns true if the element is the first direct <summary> child of a <details> element.
 * @param {Element} el
 * @returns {boolean}
 */
function isFirstSummaryOfDetails(el) {
  if (el.tagName !== 'SUMMARY') {
    return false;
  }
  const parent = el.parentElement;
  if (!parent || parent.tagName !== 'DETAILS') {
    return false;
  }
  for (let child = parent.firstElementChild; child; child = child.nextElementSibling) {
    if (child.tagName === 'SUMMARY') {
      return child === el;
    }
  }
  return false;
}

/**
 * Returns true if the element is disabled natively or via an ancestor disabled <fieldset>
 * (respecting the HTML spec exception for the fieldset's first direct <legend>).
 * @param {Element} el
 * @returns {boolean}
 */
function isDisabled(el) {
  if ('disabled' in el && Boolean(el.disabled)) {
    return true;
  }
  let current = el;
  let parent = el.parentElement;
  while (parent) {
    if (parent.tagName === 'FIELDSET' && parent.hasAttribute('disabled')) {
      let firstLegend = null;
      for (let child = parent.firstElementChild; child; child = child.nextElementSibling) {
        if (child.tagName === 'LEGEND') {
          firstLegend = child;
          break;
        }
      }
      if (!firstLegend || !firstLegend.contains(current)) {
        return true;
      }
    }
    current = parent;
    parent = parent.parentElement;
  }
  return false;
}

/**
 * Returns true if the element is natively focusable/interactive (excluding tabindex).
 * @param {HTMLElement} el
 * @returns {boolean}
 */
function isNativelyFocusable(el) {
  if (el.matches(NATIVELY_FOCUSABLE_SELECTOR)) {
    return true;
  }
  if (isFirstSummaryOfDetails(el)) {
    return true;
  }
  return false;
}

/**
 * Returns true if the element is visually hidden in a way that prevents focus.
 * @param {Element} el
 * @returns {boolean}
 */
function isHiddenElement(el) {
  if (el instanceof HTMLElement && el.hidden) {
    return true;
  }
  const style = getComputedStyle(el);
  if (
    style.display === 'none' ||
    style.visibility === 'hidden' ||
    style.visibility === 'collapse'
  ) {
    return true;
  }
  return el.getClientRects().length === 0;
}

/**
 * Runtime feature detection for native keyboard-focusable scroll containers.
 * Does not use user-agent sniffing.
 *
 * @returns {boolean}
 */
export function supportsKeyboardFocusableScrollers() {
  if (typeof document === 'undefined' || !document.body) {
    return false;
  }
  if (cachedNativeSupport !== null) {
    return cachedNativeSupport;
  }

  const probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = [
    'position: fixed',
    'top: 0',
    'left: 0',
    'width: 20px',
    'height: 20px',
    'overflow: auto',
    'opacity: 0',
    'pointer-events: none',
    'clip-path: inset(50%)',
  ].join('; ');

  const inner = document.createElement('div');
  inner.style.cssText = 'width: 100px; height: 100px;';
  probe.appendChild(inner);

  const prevActive = document.activeElement;
  document.body.appendChild(probe);

  let supported = false;
  try {
    probe.focus({ preventScroll: true });
    supported = document.activeElement === probe;
  } finally {
    if (
      prevActive &&
      prevActive !== document.body &&
      prevActive !== document.documentElement &&
      prevActive !== probe &&
      typeof prevActive.focus === 'function'
    ) {
      prevActive.focus({ preventScroll: true });
    } else if (document.activeElement === probe) {
      probe.blur();
    }
    probe.remove();
  }

  cachedNativeSupport = supported;
  return supported;
}

/**
 * Determines whether an element is a visible, non-inert, non-natively-focusable
 * container that currently overflows along a scrollable axis.
 *
 * @param {Element} el
 * @param {{ overflowThreshold?: number }} [options]
 * @returns {boolean}
 */
export function isOverflowingScrollContainer(el, options = {}) {
  const overflowThreshold = options.overflowThreshold ?? 1;

  if (typeof HTMLElement === 'undefined' || !(el instanceof HTMLElement)) {
    return false;
  }
  if (el === document.documentElement || el === document.body) {
    return false;
  }
  if (el.closest('[inert]')) {
    return false;
  }
  if (isNativelyFocusable(el)) {
    return false;
  }

  const style = getComputedStyle(el);
  if (
    style.display === 'none' ||
    style.visibility === 'hidden' ||
    style.visibility === 'collapse'
  ) {
    return false;
  }
  if (el.clientWidth === 0 && el.clientHeight === 0) {
    return false;
  }

  const canScrollX =
    SCROLLABLE_VALUES.has(style.overflowX) &&
    el.scrollWidth - el.clientWidth > overflowThreshold;
  const canScrollY =
    SCROLLABLE_VALUES.has(style.overflowY) &&
    el.scrollHeight - el.clientHeight > overflowThreshold;

  return canScrollX || canScrollY;
}

/**
 * Returns true if the container has at least one visible, enabled, non-inert
 * sequentially focusable (tabbable) descendant.
 *
 * @param {Element} container
 * @param {{ ignoreElements?: Set<Element> | WeakSet<Element> }} [options]
 * @returns {boolean}
 */
export function hasFocusableDescendant(container, options = {}) {
  const ignoreElements = options.ignoreElements;
  const nodes = container.querySelectorAll(FOCUSABLE_DESCENDANT_SELECTOR);

  for (const node of nodes) {
    if (ignoreElements && ignoreElements.has(node)) {
      continue;
    }
    if (node.closest('[inert]')) {
      continue;
    }
    if (isDisabled(node)) {
      continue;
    }
    if (node.tagName === 'SUMMARY' && !isFirstSummaryOfDetails(node)) {
      continue;
    }

    if (node.hasAttribute('tabindex')) {
      const val = Number.parseInt(node.getAttribute('tabindex') ?? '', 10);
      if (Number.isNaN(val) || val < 0) {
        continue;
      }
    }

    if (isHiddenElement(node)) {
      continue;
    }

    return true;
  }

  return false;
}

/**
 * Creates a controller that dynamically manages `tabindex="0"` on overflowing
 * scroll containers when the browser lacks native support (or when `force: true`).
 *
 * @param {Object} [options]
 * @param {Document | HTMLElement} [options.root=document]
 * @param {string | null} [options.selector=null]
 * @param {boolean} [options.force=false]
 * @param {number} [options.overflowThreshold=1]
 * @param {boolean} [options.includeContainersWithFocusableChildren=false]
 * @param {boolean} [options.autoStart=true]
 */
export function createKeyboardFocusableScrollers(options = {}) {
  const {
    root = document,
    selector = null,
    force = false,
    overflowThreshold = 1,
    includeContainersWithFocusableChildren = false,
    autoStart = true,
  } = options;

  /** @type {Set<HTMLElement>} */
  const managedElements = new Set();
  /** @type {WeakSet<HTMLElement>} */
  const justRemovedByPolyfill = new WeakSet();
  /** @type {Set<Element>} */
  const observedTargets = new Set();

  let active = false;
  let rafId = 0;
  /** @type {ResizeObserver | null} */
  let resizeObserver = null;
  /** @type {MutationObserver | null} */
  let mutationObserver = null;

  function getSearchRoot() {
    if (root === document) {
      return document.body;
    }
    return root;
  }

  function hasScrollableOverflowStyle(el) {
    const style = getComputedStyle(el);
    return (
      SCROLLABLE_VALUES.has(style.overflowX) ||
      SCROLLABLE_VALUES.has(style.overflowY)
    );
  }

  function collectCandidates() {
    const searchRoot = getSearchRoot();
    /** @type {Set<HTMLElement>} */
    const candidateSet = new Set();

    if (searchRoot) {
      if (selector) {
        if (searchRoot instanceof HTMLElement && searchRoot.matches(selector)) {
          candidateSet.add(searchRoot);
        }
        const matched = searchRoot.querySelectorAll(selector);
        for (const el of matched) {
          if (el instanceof HTMLElement) {
            candidateSet.add(el);
          }
        }
      } else {
        if (
          searchRoot instanceof HTMLElement &&
          searchRoot !== document.body &&
          searchRoot !== document.documentElement &&
          hasScrollableOverflowStyle(searchRoot)
        ) {
          candidateSet.add(searchRoot);
        }
        const all = searchRoot.querySelectorAll('*');
        for (const el of all) {
          if (el instanceof HTMLElement && hasScrollableOverflowStyle(el)) {
            candidateSet.add(el);
          }
        }
      }
    }

    // Ensure currently managed elements are always re-checked (e.g. style changed or detached)
    for (const el of managedElements) {
      candidateSet.add(el);
    }

    // Convert to array and sort in reverse document order (bottom-up)
    const candidates = Array.from(candidateSet);
    candidates.sort((a, b) => {
      if (a === b) return 0;
      const pos = a.compareDocumentPosition(b);
      if (pos & Node.DOCUMENT_POSITION_FOLLOWING) {
        return 1;
      }
      if (pos & Node.DOCUMENT_POSITION_PRECEDING) {
        return -1;
      }
      return 0;
    });

    return candidates;
  }

  function syncResizeObserver(candidates) {
    if (!resizeObserver) {
      return;
    }

    /** @type {Set<Element>} */
    const nextTargets = new Set();
    for (const el of candidates) {
      if (!el.isConnected) {
        continue;
      }
      nextTargets.add(el);
      for (let child = el.firstElementChild; child; child = child.nextElementSibling) {
        nextTargets.add(child);
      }
    }

    for (const target of observedTargets) {
      if (!nextTargets.has(target)) {
        resizeObserver.unobserve(target);
        observedTargets.delete(target);
      }
    }

    for (const target of nextTargets) {
      if (!observedTargets.has(target)) {
        resizeObserver.observe(target);
        observedTargets.add(target);
      }
    }
  }

  function removeManagedTabindex(el) {
    managedElements.delete(el);
    if (el.getAttribute('tabindex') === '0') {
      justRemovedByPolyfill.add(el);
      el.removeAttribute('tabindex');
    }
  }

  function refresh() {
    if (!active) {
      return;
    }

    const candidates = collectCandidates();
    syncResizeObserver(candidates);

    const searchRoot = getSearchRoot();

    for (const el of candidates) {
      if (!el.isConnected) {
        if (managedElements.has(el)) {
          removeManagedTabindex(el);
        }
        continue;
      }

      // If root changed or selector no longer matches, release managed element
      const inScope =
        searchRoot === document.body
          ? el !== document.body && el !== document.documentElement
          : Boolean(searchRoot && (el === searchRoot || searchRoot.contains(el)));
      const matchesSelector = !selector || el.matches(selector);

      if (!inScope || !matchesSelector) {
        if (managedElements.has(el)) {
          removeManagedTabindex(el);
        }
        continue;
      }

      // Never overwrite or remove an author-set tabindex
      if (!managedElements.has(el) && el.hasAttribute('tabindex')) {
        continue;
      }

      const shouldBeFocusable =
        isOverflowingScrollContainer(el, { overflowThreshold }) &&
        (includeContainersWithFocusableChildren || !hasFocusableDescendant(el));

      if (shouldBeFocusable) {
        if (!managedElements.has(el) && !el.hasAttribute('tabindex')) {
          justRemovedByPolyfill.delete(el);
          el.setAttribute('tabindex', '0');
          managedElements.add(el);
        }
      } else if (managedElements.has(el)) {
        removeManagedTabindex(el);
      }
    }
  }

  function scheduleRefresh() {
    if (!active || rafId !== 0) {
      return;
    }
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      refresh();
    });
  }

  function handleMutations(mutations) {
    let needsRefresh = false;

    for (const mutation of mutations) {
      if (mutation.type === 'attributes' && mutation.attributeName === 'tabindex') {
        const target = mutation.target;
        if (!(target instanceof HTMLElement)) {
          continue;
        }
        if (managedElements.has(target)) {
          if (target.getAttribute('tabindex') === '0') {
            // Our own setAttribute('tabindex', '0')
            continue;
          }
          // External code modified or removed tabindex on a managed element
          managedElements.delete(target);
          needsRefresh = true;
          continue;
        }
        if (justRemovedByPolyfill.has(target) && !target.hasAttribute('tabindex')) {
          // Our own removeAttribute('tabindex')
          justRemovedByPolyfill.delete(target);
          continue;
        }
        needsRefresh = true;
        continue;
      }

      needsRefresh = true;
    }

    if (needsRefresh) {
      scheduleRefresh();
    }
  }

  function handleFontsReady() {
    if (active) {
      scheduleRefresh();
    }
  }

  function start() {
    if (active) {
      return controller;
    }

    const nativeSupport = supportsKeyboardFocusableScrollers();
    if (!force && nativeSupport) {
      return controller;
    }

    const observeRoot = getSearchRoot();
    if (!observeRoot) {
      return controller;
    }

    active = true;

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        scheduleRefresh();
      });
    }

    if (typeof MutationObserver !== 'undefined') {
      mutationObserver = new MutationObserver(handleMutations);
      mutationObserver.observe(observeRoot, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: OBSERVED_ATTRIBUTES,
      });
    }

    window.addEventListener('resize', scheduleRefresh);
    window.addEventListener('load', scheduleRefresh);
    root.addEventListener('load', scheduleRefresh, true);

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(handleFontsReady);
    }

    refresh();
    return controller;
  }

  function destroy() {
    if (!active) {
      return;
    }

    active = false;

    if (rafId !== 0) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }

    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
    observedTargets.clear();

    if (mutationObserver) {
      mutationObserver.disconnect();
      mutationObserver = null;
    }

    window.removeEventListener('resize', scheduleRefresh);
    window.removeEventListener('load', scheduleRefresh);
    root.removeEventListener('load', scheduleRefresh, true);

    for (const el of managedElements) {
      if (el.getAttribute('tabindex') === '0') {
        el.removeAttribute('tabindex');
      }
    }
    managedElements.clear();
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
    getManagedElements() {
      return Array.from(managedElements);
    },
  };

  if (autoStart) {
    start();
  }

  return controller;
}

/**
 * Convenience initializer that waits for DOMContentLoaded if the document is still loading.
 *
 * @param {Object} [options]
 */
export function initKeyboardFocusableScrollers(options = {}) {
  if (typeof document !== 'undefined' && document.readyState === 'loading') {
    const controller = createKeyboardFocusableScrollers({
      ...options,
      autoStart: false,
    });
    document.addEventListener(
      'DOMContentLoaded',
      () => {
        controller.start();
      },
      { once: true }
    );
    return controller;
  }

  return createKeyboardFocusableScrollers(options);
}
