import { test, expect } from '@playwright/test';

async function waitFrames(page, count = 3) {
  await page.evaluate(
    (n) =>
      new Promise((resolve) => {
        let i = 0;
        function step() {
          if (++i >= n) resolve();
          else requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
      }),
    count
  );
}

test.describe('feature detection and default activation', () => {
  test('detects native support accurately and activates only when needed', async ({
    page,
    browserName,
  }) => {
    await page.goto('/tests/fixtures/test-page.html');

    const result = await page.evaluate(() => {
      const nativeSupport = window.kfs.supportsKeyboardFocusableScrollers();
      const controller = window.kfs.initKeyboardFocusableScrollers();
      window.controller = controller;
      return {
        nativeSupport,
        active: controller.active,
        managedCount: controller.getManagedElements().length,
      };
    });

    if (browserName === 'chromium') {
      expect(result.nativeSupport).toBe(true);
      expect(result.active).toBe(false);
      expect(result.managedCount).toBe(0);
    } else if (browserName === 'webkit') {
      expect(result.nativeSupport).toBe(false);
      expect(result.active).toBe(true);
      expect(result.managedCount).toBeGreaterThan(0);
    }
  });
});

test.describe('keyboard Tab order and arrow-key scrolling (default config)', () => {
  test('baseline without polyfill skips overflowing scrollers in WebKit', async ({
    page,
    browserName,
  }) => {
    await page.goto('/tests/fixtures/test-page.html');
    await waitFrames(page);

    // On macOS WebKit without full keyboard access enabled, Option+Tab (Alt+Tab) is required
    // to visit <button> and link elements during sequential Tab navigation.
    const tabKey = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';

    await page.locator('#start-btn').focus();
    await page.keyboard.press(tabKey);

    if (browserName === 'webkit') {
      // Without the polyfill, WebKit skips #long-code and #vertical-scroll and jumps to #child-btn
      await expect(page.locator('#child-btn')).toBeFocused();
    } else {
      // Chromium natively focuses #long-code without any polyfill
      await expect(page.locator('#long-code')).toBeFocused();
    }
  });

  test('focuses overflowing scrollers, skips non-overflowing/hidden/parent-of-focusable, and scrolls with arrow keys', async ({
    page,
    browserName,
  }) => {
    await page.goto('/tests/fixtures/test-page.html');
    await page.evaluate(() => {
      window.controller = window.kfs.initKeyboardFocusableScrollers();
    });
    await waitFrames(page);

    // On macOS WebKit without full keyboard access enabled, Option+Tab (Alt+Tab) is required
    // to visit <button> elements; Alt+Arrow triggers native keyboard scrolling on focused
    // containers in Playwright's headless macOS WebKit (real Safari scrolls with plain arrows).
    const tabKey = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
    const scrollRightKey = browserName === 'webkit' ? 'Alt+ArrowRight' : 'ArrowRight';
    const scrollDownKey = browserName === 'webkit' ? 'Alt+ArrowDown' : 'ArrowDown';

    await page.locator('#start-btn').focus();
    await expect(page.locator('#start-btn')).toBeFocused();

    // 1. Tab -> overflowing <pre id="long-code">
    await page.keyboard.press(tabKey);
    await expect(page.locator('#long-code')).toBeFocused();

    const scrollLeftBefore = await page
      .locator('#long-code')
      .evaluate((el) => el.scrollLeft);
    await page.keyboard.press(scrollRightKey);
    await expect
      .poll(() => page.locator('#long-code').evaluate((el) => el.scrollLeft))
      .toBeGreaterThan(scrollLeftBefore);

    // 2. Tab -> skips #short-code, lands on #vertical-scroll
    await page.keyboard.press(tabKey);
    await expect(page.locator('#vertical-scroll')).toBeFocused();

    const scrollTopBefore = await page
      .locator('#vertical-scroll')
      .evaluate((el) => el.scrollTop);
    await page.keyboard.press(scrollDownKey);
    await expect
      .poll(() => page.locator('#vertical-scroll').evaluate((el) => el.scrollTop))
      .toBeGreaterThan(scrollTopBefore);

    // 3. Tab -> skips #hidden-overflow and #with-child-btn container, lands directly on #child-btn
    await page.keyboard.press(tabKey);
    await expect(page.locator('#child-btn')).toBeFocused();

    // 4. Tab -> #end-btn
    await page.keyboard.press(tabKey);
    await expect(page.locator('#end-btn')).toBeFocused();
  });
});

test.describe('polyfill management and dynamic updates', () => {
  test.beforeEach(async ({ page, browserName }) => {
    await page.goto('/tests/fixtures/test-page.html');
    const force = browserName === 'chromium';
    await page.evaluate((useForce) => {
      window.controller = window.kfs.initKeyboardFocusableScrollers({
        force: useForce,
      });
    }, force);
    await waitFrames(page);
  });

  test('sets tabindex="0" only on overflowing scrollers without focusable children', async ({
    page,
  }) => {
    await expect(page.locator('#long-code')).toHaveAttribute('tabindex', '0');
    await expect(page.locator('#vertical-scroll')).toHaveAttribute('tabindex', '0');
    await expect(page.locator('#short-code')).not.toHaveAttribute('tabindex');
    await expect(page.locator('#hidden-overflow')).not.toHaveAttribute('tabindex');
    await expect(page.locator('#with-child-btn')).not.toHaveAttribute('tabindex');
    await expect(page.locator('#with-child-link')).not.toHaveAttribute('tabindex');
    await expect(page.locator('#wrong-axis')).not.toHaveAttribute('tabindex');
    await expect(page.locator('#inert-scroller')).not.toHaveAttribute('tabindex');
    await expect(page.locator('#display-none-scroller')).not.toHaveAttribute('tabindex');
    await expect(page.locator('#visibility-hidden-scroller')).not.toHaveAttribute('tabindex');
    await expect(page.locator('#native-textarea')).not.toHaveAttribute('tabindex');
  });

  test('updates tabindex automatically on element resize', async ({ page }) => {
    const el = page.locator('#resizable-code');
    await expect(el).not.toHaveAttribute('tabindex');

    await el.evaluate((node) => {
      node.style.width = '240px';
    });
    await expect(el).toHaveAttribute('tabindex', '0');

    await el.evaluate((node) => {
      node.style.width = '760px';
    });
    await expect(el).not.toHaveAttribute('tabindex');
  });

  test('updates tabindex automatically on content mutation', async ({ page }) => {
    const el = page.locator('#mutated-code');
    await expect(el).not.toHaveAttribute('tabindex');

    await el.evaluate((node) => {
      node.querySelector('code').textContent =
        'const longMutation = "abcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmnopqrstuvwxyz0123456789";';
    });
    await expect(el).toHaveAttribute('tabindex', '0');

    await el.evaluate((node) => {
      node.querySelector('code').textContent = 'const x = 1;';
    });
    await expect(el).not.toHaveAttribute('tabindex');
  });

  test('reacts when focusable children are disabled, hidden, removed, or added', async ({
    page,
  }) => {
    const scroller = page.locator('#dynamic-child-scroller');
    const btn = page.locator('#dynamic-child-btn');

    await expect(scroller).not.toHaveAttribute('tabindex');

    // Disable child -> scroller becomes focusable
    await btn.evaluate((node) => {
      node.disabled = true;
    });
    await expect(scroller).toHaveAttribute('tabindex', '0');

    // Re-enable child -> scroller loses tabindex
    await btn.evaluate((node) => {
      node.disabled = false;
    });
    await expect(scroller).not.toHaveAttribute('tabindex');

    // Hide child -> scroller becomes focusable
    await btn.evaluate((node) => {
      node.hidden = true;
    });
    await expect(scroller).toHaveAttribute('tabindex', '0');

    // Show child -> scroller loses tabindex
    await btn.evaluate((node) => {
      node.hidden = false;
    });
    await expect(scroller).not.toHaveAttribute('tabindex');

    // Remove child -> scroller becomes focusable
    await btn.evaluate((node) => node.remove());
    await expect(scroller).toHaveAttribute('tabindex', '0');

    // Add new focusable child -> scroller loses tabindex
    await scroller.evaluate((node) => {
      const added = document.createElement('button');
      added.id = 'readded-btn';
      added.textContent = 'New button';
      node.firstElementChild.appendChild(added);
    });
    await expect(scroller).not.toHaveAttribute('tabindex');
  });

  test('preserves author-set tabindex attributes and respects external overrides', async ({
    page,
  }) => {
    await expect(page.locator('#author-neg-one')).toHaveAttribute('tabindex', '-1');
    await expect(page.locator('#author-zero')).toHaveAttribute('tabindex', '0');

    // External override on a managed element must not be overwritten back to "0"
    const longCode = page.locator('#long-code');
    await expect(longCode).toHaveAttribute('tabindex', '0');
    await longCode.evaluate((node) => node.setAttribute('tabindex', '-1'));
    await waitFrames(page, 4);
    await expect(longCode).toHaveAttribute('tabindex', '-1');
  });

  test('resolves nested scroll containers atomically bottom-up', async ({ page }) => {
    const outer = page.locator('#nested-outer');
    const inner = page.locator('#nested-inner');

    await expect(inner).toHaveAttribute('tabindex', '0');
    await expect(outer).not.toHaveAttribute('tabindex');

    await inner.evaluate((node) => {
      node.querySelector('code').textContent = 'const ok = 1;';
    });
    await expect(inner).not.toHaveAttribute('tabindex');
    await expect(outer).toHaveAttribute('tabindex', '0');

    await inner.evaluate((node) => {
      node.querySelector('code').textContent =
        'const nested = "abcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmnopqrstuvwxyz";';
    });
    await expect(inner).toHaveAttribute('tabindex', '0');
    await expect(outer).not.toHaveAttribute('tabindex');
  });

  test('destroy() removes only polyfill-added tabindex and stops reacting', async ({
    page,
  }) => {
    await page.evaluate(() => window.controller.destroy());

    await expect(page.locator('#long-code')).not.toHaveAttribute('tabindex');
    await expect(page.locator('#vertical-scroll')).not.toHaveAttribute('tabindex');

    // Author-set attributes stay intact
    await expect(page.locator('#author-neg-one')).toHaveAttribute('tabindex', '-1');
    await expect(page.locator('#author-zero')).toHaveAttribute('tabindex', '0');

    // Subsequent mutations are ignored
    await page.locator('#mutated-code').evaluate((node) => {
      node.querySelector('code').textContent =
        'const afterDestroy = "abcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmnopqrstuvwxyz";';
    });
    await waitFrames(page, 4);
    await expect(page.locator('#mutated-code')).not.toHaveAttribute('tabindex');
  });
});

test.describe('selector scoping option', () => {
  test('only manages elements matching the provided selector', async ({
    page,
    browserName,
  }) => {
    await page.goto('/tests/fixtures/test-page.html');
    const force = browserName === 'chromium';
    await page.evaluate((useForce) => {
      window.controller = window.kfs.initKeyboardFocusableScrollers({
        force: useForce,
        selector: 'pre',
      });
    }, force);
    await waitFrames(page);

    await expect(page.locator('#long-code')).toHaveAttribute('tabindex', '0');
    await expect(page.locator('#vertical-scroll')).not.toHaveAttribute('tabindex');
    await expect(page.locator('#short-code')).not.toHaveAttribute('tabindex');
  });
});

test.describe('auto.js script data attributes', () => {
  test('reads data-selector and data-force from the module script tag', async ({ page }) => {
    await page.goto('/tests/fixtures/auto-page.html');
    await waitFrames(page);

    const active = await page.evaluate(() => window.keyboardFocusableScrollers?.active);
    expect(active).toBe(true);

    await expect(page.locator('#auto-pre')).toHaveAttribute('tabindex', '0');
    await expect(page.locator('#auto-short-pre')).not.toHaveAttribute('tabindex');
    await expect(page.locator('#auto-div')).not.toHaveAttribute('tabindex');
  });
});

test.describe('demo page smoke test', () => {
  test('loads cleanly with zero console or page errors', async ({ page }) => {
    const errors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(`console.error: ${msg.text()}`);
      }
    });
    page.on('pageerror', (err) => {
      errors.push(`pageerror: ${err.message}`);
    });

    await page.goto('/demo/');
    await waitFrames(page);

    await expect(page.locator('h1')).toContainText('focusable-scrollers-polyfill');
    expect(errors).toEqual([]);
  });
});
