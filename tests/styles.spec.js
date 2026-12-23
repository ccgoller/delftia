const fs = require('fs');
const nodePath = require('path');
const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;

const pages = ['index.html', 'about.html', 'news.html', 'references.html'];

async function ready(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    document.querySelectorAll('img[loading="lazy"]').forEach(image => { image.loading = 'eager'; });
    await Promise.all([...document.images].map(image => image.decode().catch(() => {})));
  });
}

async function checkStyles(page, theme) {
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await expect(page.locator('body')).toHaveCSS('background-color',
    theme === 'dark' ? 'rgb(15, 13, 10)' : 'rgb(250, 250, 247)');
  for (const card of await page.locator('.feature-card, .news-card, .team-card, .timeline-card, .ref-list li').all()) {
    await expect(card).toHaveCSS('background-color',
      theme === 'dark' ? 'rgb(36, 27, 19)' : 'rgb(255, 255, 255)');
  }
  for (const icon of await page.locator('.feature-card .card-icon').all()) {
    await expect(icon).toHaveCSS('background-color',
      theme === 'dark' ? 'rgb(0, 0, 0)' : 'rgb(255, 255, 255)');
  }
  for (const heading of await page.locator('.hero-section h1, .cta-section h2').all()) {
    await expect(heading).toBeVisible();
    const color = await heading.evaluate(element => getComputedStyle(element).color);
    expect(color).not.toBe('rgb(10, 8, 5)');
  }
  // The decorative hero overlays must stay behind direct-child headings/subtitles.
  for (const content of await page.locator('.hero-section > h1, .hero-section > p').all()) {
    expect(await content.evaluate(element => Number(getComputedStyle(element).zIndex))).toBeGreaterThan(1);
  }
  expect(await page.evaluate(() =>
    document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const results = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
  expect(results.violations).toEqual([]);
}

for (const path of pages) {
  for (const theme of ['light', 'dark']) {
    test(`${path} explicit ${theme} overrides opposite system theme`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme === 'light' ? 'dark' : 'light' });
      await page.addInitScript(value => {
        if (!sessionStorage.getItem('test-theme-initialized')) {
          localStorage.setItem('delftia-theme', value);
          sessionStorage.setItem('test-theme-initialized', 'true');
        }
      }, theme);
      await page.goto(`/${path}`);
      await ready(page);
      await checkStyles(page, theme);
      await expect(page).toHaveScreenshot(`${path}-${theme}.png`, { fullPage: true });

      if (test.info().project.name === 'mobile') {
        await page.locator('.navbar-toggler').click();
      }
      await page.getByRole('button', { name: `Switch to ${theme === 'light' ? 'dark' : 'light'} mode` }).click();
      const toggled = theme === 'light' ? 'dark' : 'light';
      await checkStyles(page, toggled);
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('data-theme', toggled);
    });
  }
}

test('system preference follows changes until an explicit choice', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/index.html');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  if (test.info().project.name === 'mobile') await page.locator('.navbar-toggler').click();
  await page.getByRole('button', { name: 'Switch to light mode' }).click();
  await page.emulateMedia({ colorScheme: 'light' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('CSS system fallback works without JavaScript', async ({ browser }, testInfo) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    colorScheme: 'dark',
    viewport: testInfo.project.use.viewport,
  });
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:8000/index.html');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(15, 13, 10)');
  await context.close();
});

test('invalid saved preferences use system preference', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() => localStorage.setItem('delftia-theme', 'invalid'));
  await page.goto('/index.html');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('theme selection works when storage is blocked', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('Storage blocked', 'SecurityError'); },
    });
  });
  await page.goto('/index.html');
  if (test.info().project.name === 'mobile') await page.locator('.navbar-toggler').click();
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Reading focus', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-reading-focus', 'true');
});

for (const path of pages) {
  for (const theme of ['light', 'dark']) {
    test(`${path} reading focus in ${theme} is accessible and persistent`, async ({ page }) => {
      await page.addInitScript(value => localStorage.setItem('delftia-theme', value), theme);
      await page.goto(`/${path}`);
      await ready(page);
      const button = page.getByRole('button', { name: 'Reading focus', exact: true });
      // Display preferences remain reachable without expanding mobile navigation.
      await expect(button).toBeVisible();
      await expect(button).toHaveAttribute('aria-pressed', 'false');
      await button.focus();
      await page.keyboard.press('Space');
      await expect(button).toBeFocused();
      await expect(button).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('html')).toHaveAttribute('data-reading-focus', 'true');
      await checkStyles(page, theme);
      expect(await page.locator('#quarto-document-content').evaluate(element =>
        parseFloat(getComputedStyle(element).fontSize) /
        parseFloat(getComputedStyle(document.documentElement).fontSize))).toBe(1.125);
      for (const grid of await page.locator('.card-grid, .news-grid, .team-grid, .research-spotlight, .stats-grid, .gallery-grid').all()) {
        expect(await grid.evaluate(element =>
          getComputedStyle(element).gridTemplateColumns.split(' ').length)).toBe(1);
      }
      await expect(page).toHaveScreenshot(`${path}-${theme}-reading.png`, { fullPage: true });
      await page.reload();
      await expect(button).toHaveAttribute('aria-pressed', 'true');
      await page.getByRole('link', { name: 'Home', exact: true }).last().click();
      await expect(button).toHaveAttribute('aria-pressed', 'true');
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'false');
      await expect(page.locator('html')).toHaveAttribute('data-reading-focus', 'false');
    });
  }
}

test('display controls and cards reflow on narrow screens', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/index.html');
  await expect(page.getByRole('button', { name: 'Reading focus', exact: true })).toBeVisible();
  await checkStyles(page, 'light');

  await page.route('https://api.ncbi.nlm.nih.gov/**', route => route.fulfill({
    json: {
      total_count: 2,
      reports: [
        {
          accession: 'GCA_001267805.1',
          organism: { organism_name: 'Delftia tsuruhatensis', infraspecific_names: { strain: 'MTQ3-extended-strain-label' } },
          assembly_info: { assembly_name: 'ASM126780v1', assembly_level: 'Scaffold', release_date: '2015-08-06' },
          assembly_stats: { total_sequence_length: 6271147, gc_percent: 66.6, number_of_contigs: 109, contig_n50: 112405, number_of_scaffolds: 95 },
        },
        {
          accession: 'GCA_037126125.1',
          organism: { organism_name: 'Delftia tsuruhatensis', infraspecific_names: { strain: 'HA60' } },
          assembly_info: { assembly_name: 'ASM3712612v1', assembly_level: 'Complete Genome', release_date: '2024-03-01' },
          assembly_stats: { total_sequence_length: 6917629, gc_percent: 66.5, number_of_contigs: 1, contig_n50: 6917629, number_of_scaffolds: 1 },
        },
      ],
    },
  }));

  for (const narrowPage of ['references.html', 'dashboard-genome-comparison.html', 'learn.html']) {
    await page.goto(`/${narrowPage}`);
    const overflows = await page.evaluate(() => {
      const bad = [];
      for (const el of document.querySelectorAll('main *')) {
        if (el.classList.contains('visually-hidden') || el.classList.contains('anchorjs-link')) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.display === 'inline' || cs.visibility === 'hidden') continue;
        if (cs.overflowX === 'auto' || cs.overflowX === 'scroll') continue;
        if (el.closest('.genome-comparison-table-wrap, .table-responsive')) continue;
        if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) {
          bad.push(`${el.tagName}.${el.className}#${el.id} ${el.scrollWidth}>${el.clientWidth}`);
        }
      }
      return bad;
    });
    expect(overflows, `${narrowPage} element overflow at 320px`).toEqual([]);
  }

  await page.setViewportSize({ width: 480, height: 800 });
  await page.goto('/learn.html');
  const buttonGap = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('.cta-section a.btn-hero')];
    const r0 = btns[0].getBoundingClientRect();
    const r1 = btns[1].getBoundingClientRect();
    const sameRow = Math.abs(r0.top - r1.top) < 10;
    return sameRow ? r1.left - r0.right : r1.top - r0.bottom;
  });
  expect(buttonGap).toBeGreaterThanOrEqual(8);
});

test('navbar logo scales down on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/index.html');
  const logo = page.locator('.navbar-brand .navbar-logo:visible');
  const desktopWidth = await logo.evaluate(element => element.getBoundingClientRect().width);
  await page.setViewportSize({ width: 320, height: 740 });
  const mobileBox = await logo.evaluate(element => {
    const { width, height } = element.getBoundingClientRect();
    return { width, height };
  });
  expect(mobileBox.width).toBeLessThan(desktopWidth);
  expect(mobileBox.width).toBeLessThanOrEqual(48);
  expect(mobileBox.height).toBeLessThanOrEqual(30);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('navbar title is centered on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/index.html');
  const title = page.locator('#quarto-header .navbar-title');
  const titleCenter = await title.evaluate(element => {
    const { left, width } = element.getBoundingClientRect();
    return left + width / 2;
  });
  expect(titleCenter).toBeCloseTo(187.5, 0);
});

for (const width of [320, 375, 480, 481, 768, 991]) {
  test(`navbar logo, title, and toggle do not overlap at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await page.goto('/index.html');
    await ready(page);
    const logo = page.locator('.navbar-brand .navbar-logo:visible');
    const title = page.locator('#quarto-header .navbar-title');
    const toggle = page.locator('.navbar-toggler');

    for (const expanded of [false, true]) {
      await expect(toggle).toHaveAttribute('aria-expanded', String(expanded));
      await expect(logo).toBeVisible();
      await expect(title).toBeVisible();
      await expect(toggle).toBeVisible();
      const logoBox = await logo.boundingBox();
      const titleBox = await title.boundingBox();
      const toggleBox = await toggle.boundingBox();
      expect(logoBox.width).toBeLessThanOrEqual(42);
      expect(logoBox.height).toBeLessThanOrEqual(28);
      expect(logoBox.x).toBeGreaterThanOrEqual(0);
      expect(logoBox.x + logoBox.width).toBeLessThan(titleBox.x);
      expect(titleBox.x + titleBox.width).toBeLessThan(toggleBox.x);
      expect(toggleBox.x + toggleBox.width).toBeLessThanOrEqual(width);
      expect(await page.evaluate(() =>
        document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

      if (!expanded) {
        await toggle.click();
        await expect(page.locator('#navbarCollapse')).toHaveClass(/\bshow\b/);
        await expect(page.getByRole('link', { name: 'About', exact: true }).first()).toBeVisible();
      }
    }
  });
}

test('invalid reading preference is off by default', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('delftia-reading-focus', 'invalid'));
  await page.goto('/index.html');
  await expect(page.getByRole('button', { name: 'Reading focus', exact: true }))
    .toHaveAttribute('aria-pressed', 'false');
});

test('motion toggle turns hero animations off and on and persists', async ({ page, request }) => {
  const staticSvg = fs.readFileSync(nodePath.resolve(__dirname, '../images/microbial-pattern.svg'), 'utf8');
  const animatedSvg = fs.readFileSync(nodePath.resolve(__dirname, '../images/microbial-pattern-animated.svg'), 'utf8');
  for (const svg of [staticSvg, animatedSvg]) {
    expect(svg).toContain('transform="rotate(-36 76 68)"');
    expect(svg).toContain('transform="rotate(-34 228 170)"');
    expect(svg).toContain('d="M54 68');
    expect(svg).toContain('d="M206 170');
  }
  expect(animatedSvg).toContain('attributeName="d"');
  expect(animatedSvg).toContain('attributeName="transform"');

  const animResp = await request.get('/images/microbial-pattern-animated.svg');
  expect(animResp.status()).toBe(200);

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/index.html');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'full');
  const toggle = page.locator('.motion-toggle');
  await expect(toggle).toHaveText('Motion: On');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');

  const fullAnim = await page.locator('.hero-section').evaluate(el => {
    const beforeStyle = getComputedStyle(el, '::before');
    let driftTo = '';
    for (const sheet of document.styleSheets) {
      let rules;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      for (const rule of rules || []) {
        if (rule.type === CSSRule.KEYFRAMES_RULE && rule.name === 'hero-microbe-drift') {
          const toRule = [...rule.cssRules].find(r => r.keyText === 'to' || r.keyText === '100%');
          if (toRule) driftTo = toRule.style.backgroundPosition;
        }
      }
    }
    return {
      before: beforeStyle.animationName,
      beforeBg: beforeStyle.backgroundImage,
      after: getComputedStyle(el, '::after').animationName,
      driftTo,
    };
  });
  expect(fullAnim.before).toContain('hero-microbe-drift');
  expect(fullAnim.beforeBg).toContain('microbial-pattern-animated.svg');
  expect(fullAnim.after).toContain('hero-metabolite-drift');
  expect(fullAnim.driftTo).toBe('320px -240px');

  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
  await expect(toggle).toHaveText('Motion: Off');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  const reducedAnim = await page.locator('.hero-section').evaluate(el => {
    const beforeStyle = getComputedStyle(el, '::before');
    return {
      before: beforeStyle.animationName,
      beforeBg: beforeStyle.backgroundImage,
      after: getComputedStyle(el, '::after').animationName,
    };
  });
  expect(reducedAnim.before).toBe('none');
  expect(reducedAnim.beforeBg).toContain('microbial-pattern.svg');
  expect(reducedAnim.beforeBg).not.toContain('microbial-pattern-animated.svg');
  expect(reducedAnim.after).toBe('none');

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
  await expect(page.locator('.motion-toggle')).toHaveText('Motion: Off');

  await page.locator('.motion-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'full');
  await expect(page.locator('.motion-toggle')).toHaveText('Motion: On');
  const restoredBg = await page.locator('.hero-section').evaluate(el =>
    getComputedStyle(el, '::before').backgroundImage);
  expect(restoredBg).toContain('microbial-pattern-animated.svg');
});

for (const width of [992, 1024, 1120, 1280, 1440]) {
  test(`desktop navbar and display controls stay unclipped on one row at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/index.html');
    await ready(page);
    const header = page.locator('#quarto-header');
    const themeToggle = page.locator('.theme-toggle');
    const motionToggle = page.locator('.motion-toggle');
    const readingToggle = page.getByRole('button', { name: 'Reading focus', exact: true });

    await expect(themeToggle).toBeVisible();
    await expect(motionToggle).toBeVisible();
    await expect(readingToggle).toBeVisible();

    const metrics = await page.evaluate(() => {
      const hdr = document.querySelector('#quarto-header');
      const tools = hdr.querySelector('.quarto-navbar-tools');
      const navLinks = [...hdr.querySelectorAll('.navbar-nav > .nav-item > .nav-link')];
      const buttons = [...hdr.querySelectorAll('.display-controls button')];
      const boxes = [...navLinks, ...buttons].map(el => el.getBoundingClientRect());
      const mids = boxes.map(box => Math.round(box.top + box.height / 2));
      return {
        headerScrollW: hdr.scrollWidth,
        toolsRight: Math.round(tools.getBoundingClientRect().right),
        sameRow: mids.every(mid => Math.abs(mid - mids[0]) <= 3),
      };
    });

    expect(metrics.headerScrollW).toBeLessThanOrEqual(width);
    expect(metrics.toolsRight).toBeLessThanOrEqual(width);
    expect(metrics.sameRow).toBe(true);
  });
}
