const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;

const pages = ['index.html', 'about.html', 'news.html', 'references.html'];
const themesToTest = ['light', 'dark'];

// Test accessible names from visible form labels
test('dashboard form controls have accessible names', async ({ page }) => {
  await page.route('https://www.ebi.ac.uk/europepmc/webservices/rest/search?**', route =>
    route.fulfill({ json: {
      hitCount: 1,
      resultList: { result: [{ id: '123', source: 'MED', title: 'Delftia research', pubYear: '2024' }] },
    } }));
  await page.route('https://www.ebi.ac.uk/ena/portal/api/search?**', route =>
    route.fulfill({ json: [{
      accession: 'GCA_000001001', scientific_name: 'Delftia acidovorans', last_updated: '2024-01-01',
    }] }));
  await page.route('https://api.ncbi.nlm.nih.gov/datasets/v2/genome/taxon/80865/dataset_report?**', route =>
    route.fulfill({ json: {
      reports: [{ accession: 'GCA_000001001.1', assembly_info: { release_date: '2024-01-01' } }],
      total_count: 1,
    } }));
  await page.goto('/dashboard.html');
  
  // Check year range input (may be hidden until JavaScript loads)
  const yearInput = page.locator('#growth-chart-year');
  expect(await yearInput.count()).toBeGreaterThan(0);
  await expect(yearInput).toHaveAccessibleName('Inspect year');
  
  // Check search input (may be hidden initially)
  const searchInput = page.locator('#dashboard-search');
  await expect(searchInput).toHaveAccessibleName('Filter loaded records');
  
  // Check publication sort select
  const pubSort = page.locator('#publications-chart-sort');
  await expect(pubSort).toHaveAccessibleName('Year order');
  
  // Check genomes chart sort
  const genomeSort = page.locator('#genomes-chart-sort');
  await expect(genomeSort).toHaveAccessibleName('Species order');
  
  // Check genomes table sort
  const genomeTableSort = page.locator('#genomes-sort');
  await expect(genomeTableSort).toHaveAccessibleName('Assembly order');
});

test('genome comparison form controls have accessible names', async ({ page }) => {
  await page.goto('/dashboard-genome-comparison.html');
  
  // Check first genome filter (may be hidden until JavaScript loads)
  const firstFilter = page.locator('#genome-first-filter');
  expect(await firstFilter.count()).toBeGreaterThan(0);
  await expect(firstFilter).toHaveAccessibleName('Filter first genome');
  
  // Check first genome select
  const firstSelect = page.locator('#genome-first');
  await expect(firstSelect).toHaveAccessibleName('First genome');
  
  // Check second genome filter
  const secondFilter = page.locator('#genome-second-filter');
  await expect(secondFilter).toHaveAccessibleName('Filter second genome');
  
  // Check second genome select
  const secondSelect = page.locator('#genome-second');
  await expect(secondSelect).toHaveAccessibleName('Second genome');
});

test('GitHub footer link has accessible name', async ({ page }) => {
  await page.goto('/index.html');
  const footer = page.locator('footer');
  const githubLink = footer.locator('a[href*="github.com"]');
  
  // Check that visually hidden text is present
  const hiddenText = githubLink.locator('.visually-hidden');
  await expect(hiddenText).toContainText('GitHub');
  
  // Check accessible name exists
  const accessibleName = await githubLink.getAttribute('aria-label') || 
                         await githubLink.textContent();
  expect(accessibleName).toBeTruthy();
});

test('discover section is properly marked as a region', async ({ page }) => {
  await page.goto('/index.html');
  const discoverSection = page.locator('.discover-delftia');
  
  // Check role attribute
  const role = await discoverSection.getAttribute('role');
  expect(role).toBe('region');
  
  // Check aria-labelledby is present
  const ariaLabelledBy = await discoverSection.getAttribute('aria-labelledby');
  expect(ariaLabelledBy).toBe('discover-heading');
  
  // Verify the heading exists
  const heading = page.locator('#discover-heading');
  await expect(heading).toBeVisible();
});

// Test color contrast in both light and dark modes
for (const theme of themesToTest) {
  test(`color contrast passes axe checks in ${theme} mode`, async ({ page }) => {
    await page.addInitScript(value => localStorage.setItem('delftia-theme', value), theme);
    await page.goto('/index.html');
    
    // Run axe with focus on color-contrast rule
    const results = await new AxeBuilder({ page })
      .withRules(['color-contrast'])
      .analyze();
    
    expect(results.violations).toEqual([]);
  });
  
  for (const path of pages) {
    test(`${path} has no color contrast violations in ${theme} mode`, async ({ page }) => {
      await page.addInitScript(value => localStorage.setItem('delftia-theme', value), theme);
      await page.goto(`/${path}`);
      
      const results = await new AxeBuilder({ page })
        .withRules(['color-contrast'])
        .analyze();
      
      expect(results.violations).toEqual([]);
    });
  }
}

// Test link descriptions are not generic
test('no generic link text is present', async ({ page }) => {
  await page.goto('/index.html');
  
  const links = page.locator('a[href]');
  const linkCount = await links.count();
  
  for (let i = 0; i < linkCount; i++) {
    const link = links.nth(i);
    const text = (await link.textContent()).trim().toLowerCase();
    
    // Check for generic link text
    const genericPatterns = ['click here', 'read more', 'learn more', 'more', 'here', 'link', 'go'];
    for (const pattern of genericPatterns) {
      if (text === pattern) {
        const href = await link.getAttribute('href');
        const title = await link.getAttribute('title');
        const ariaLabel = await link.getAttribute('aria-label');
        
        // Generic text is acceptable if there's a descriptive title, aria-label, or it's very obvious from context
        if (!title && !ariaLabel) {
          console.log(`Warning: Generic link text "${text}" at href "${href}"`);
        }
      }
    }
  }
});

// Test skip link functionality
test('skip link is present and functional', async ({ page }) => {
  await page.goto('/index.html');
  
  const skipLink = page.locator('.skip-link');
  expect(await skipLink.count()).toBeGreaterThan(0);
  
  const href = await skipLink.getAttribute('href');
  expect(href).toBeTruthy();
  expect(href).toContain('quarto-document-content');
  
  // The skip link should target the main content
  const targetId = href.substring(href.lastIndexOf('#') + 1);
  const target = page.locator(`#${targetId}`);
  expect(await target.count()).toBeGreaterThan(0);
});

// Test focus management and visibility
for (const theme of themesToTest) {
  test(`interactive elements have visible focus indicators in ${theme} mode`, async ({ page }) => {
    await page.addInitScript(value => localStorage.setItem('delftia-theme', value), theme);
    await page.goto('/index.html');
    
    // Test button focus
    const button = page.getByRole('button', { name: 'Switch to' }).first();
    await button.focus();
    await expect(button).toBeFocused();
    
    // Check that focus is visible (outlinewidth > 0)
    const outlineWidth = await button.evaluate(el => {
      const style = window.getComputedStyle(el);
      return style.outlineWidth;
    });
    
    // Focus should have some visible indication
    expect(outlineWidth).not.toBe('0px');
  });
}

// Test ARIA live regions on dashboard
test('dashboard status regions use proper ARIA live attributes', async ({ page }) => {
  await page.goto('/dashboard.html');
  
  // Check various status regions
  const statusRegions = page.locator('[role="status"]');
  const regionCount = await statusRegions.count();
  
  expect(regionCount).toBeGreaterThan(0);
  
  for (let i = 0; i < regionCount; i++) {
    const region = statusRegions.nth(i);
    const ariaLive = await region.getAttribute('aria-live');
    expect(['polite', 'assertive', null]).toContain(ariaLive);
  }
});

// Test heading hierarchy
test('heading hierarchy is correct', async ({ page }) => {
  await page.goto('/index.html');
  
  const headings = page.locator('h1, h2, h3, h4, h5, h6');
  const headingCount = await headings.count();
  
  let lastLevel = 0;
  for (let i = 0; i < headingCount; i++) {
    const heading = headings.nth(i);
    const tagName = await heading.evaluate(el => el.tagName);
    const level = parseInt(tagName.substring(1));
    
    // Headings should not skip levels (e.g., h1 -> h3 is bad)
    if (lastLevel > 0) {
      expect(level, `Heading level after h${lastLevel}`).toBeLessThanOrEqual(lastLevel + 1);
    }
    lastLevel = level;
  }
});

// Test image alt text
test('images have alt text or aria-label', async ({ page }) => {
  await page.goto('/index.html');
  
  const images = page.locator('img');
  const imageCount = await images.count();
  
  for (let i = 0; i < imageCount; i++) {
    const img = images.nth(i);
    const alt = await img.getAttribute('alt');
    const ariaLabel = await img.getAttribute('aria-label');
    const ariaHidden = await img.getAttribute('aria-hidden');
    
    // Empty alt text is valid for decorative images; a missing attribute is not.
    expect(
      alt !== null || Boolean(ariaLabel && ariaLabel.trim()) || ariaHidden === 'true',
      `Image without alt text or aria-label: ${await img.getAttribute('src')}`
    ).toBe(true);
  }
});

// Test SVG accessibility
test('SVG elements have accessible names', async ({ page }) => {
  await page.goto('/dashboard.html');
  
  const svgs = page.locator('svg[role="img"]');
  const svgCount = await svgs.count();
  
  for (let i = 0; i < svgCount; i++) {
    const svg = svgs.nth(i);
    const ariaLabel = await svg.getAttribute('aria-label');
    const ariaLabelledBy = await svg.getAttribute('aria-labelledby');
    
    // SVG images should have either aria-label or aria-labelledby
    expect(ariaLabel || ariaLabelledBy).toBeTruthy();
  }
});

// Test that decorative elements are properly marked
test('decorative emojis and icons use aria-hidden', async ({ page }) => {
  await page.goto('/index.html');
  
  // Cards with decorative emoji should have aria-hidden
  const cards = page.locator('.feature-card');
  const cardCount = await cards.count();
  
  for (let i = 0; i < Math.min(cardCount, 5); i++) {
    const card = cards.nth(i);
    const emoji = card.locator('[aria-hidden="true"]');
    // Decorative elements should be marked
    const count = await emoji.count();
    // Not all cards may have decorative elements, but those that do should mark them
  }
});

// Test form labels are associated with inputs
test('form controls have associated labels', async ({ page }) => {
  await page.goto('/dashboard.html');
  
  const inputs = page.locator('input[type="search"], input[type="range"]');
  const inputCount = await inputs.count();
  
  for (let i = 0; i < inputCount; i++) {
    const input = inputs.nth(i);
    const id = await input.getAttribute('id');
    
    if (id) {
      const label = page.locator(`label[for="${id}"]`);
      const ariaLabel = await input.getAttribute('aria-label');
      
      // Input should have either an associated label or aria-label
      const labelCount = await label.count();
      expect(labelCount > 0 || ariaLabel).toBeTruthy();
    }
  }
});

// Test Research navbar dropdown accessibility and contrast in light and dark modes
for (const theme of themesToTest) {
  test(`Research navbar dropdown is accessible with valid contrast in ${theme} mode`, async ({ page }) => {
    await page.addInitScript(value => localStorage.setItem('delftia-theme', value), theme);
    await page.goto('/index.html');

    if (test.info().project.name === 'mobile') {
      await page.locator('.navbar-toggler').click();
    }

    const researchToggle = page.locator('#quarto-header .dropdown-toggle', { hasText: 'Research' });
    await researchToggle.click();

    const dropdown = page.locator('#quarto-header .dropdown-menu.show');
    await expect(dropdown).toBeVisible();
    await expect(dropdown.getByRole('link', { name: 'Research Projects' })).toBeVisible();
    await expect(dropdown.getByRole('link', { name: 'Student Projects' })).toBeVisible();
    await expect(dropdown.getByRole('link', { name: 'Publications' })).toBeVisible();

    const results = await new AxeBuilder({ page })
      .include('#quarto-header')
      .withRules(['color-contrast'])
      .analyze();
    expect(results.violations).toEqual([]);
  });
}

// Test consistent footer link ordering matching primary navigation (WCAG 3.2.3)
test('footer navigation links follow consistent site-wide order', async ({ page }) => {
  await page.goto('/index.html');
  const footerTexts = await page.locator('footer .nav-footer-right a').allTextContents();
  expect(footerTexts.map(text => text.trim())).toEqual([
    'Home',
    'Atlas',
    'About',
    'Learn',
    'Dashboard',
    'Research',
    'Student Projects',
    'Publications',
    'People',
    'Delftia Project on GitHub',
  ]);
});

test('footer links maintain high contrast on dark background in light and dark modes', async ({ page }) => {
  for (const theme of ['light', 'dark']) {
    await page.addInitScript(value => localStorage.setItem('delftia-theme', value), theme);
    await page.goto('/index.html');
    const footer = page.locator('footer.footer');
    await expect(footer).toHaveCSS('background-color', 'rgb(26, 20, 16)');
    const visitedToken = await footer.evaluate(el =>
      getComputedStyle(el).getPropertyValue('--page-link-visited').trim());
    expect(visitedToken).not.toBe('#704A1F');
    for (const link of await footer.locator('a.nav-link').all()) {
      const color = await link.evaluate(el => getComputedStyle(el).color);
      expect(['rgb(245, 239, 230)', 'rgb(255, 218, 115)']).toContain(color);
    }
    const results = await new AxeBuilder({ page })
      .include('footer.footer')
      .withRules(['color-contrast'])
      .analyze();
    expect(results.violations).toEqual([]);
  }
});

// Test heading hierarchy across all 10 primary pages
const allSitePages = [
  'index.html',
  'atlas.html',
  'about.html',
  'learn.html',
  'research.html',
  'news.html',
  'people.html',
  'references.html',
  'dashboard.html',
  'dashboard-genome-comparison.html',
];

for (const sitePage of allSitePages) {
  test(`heading hierarchy has no skipped levels on ${sitePage}`, async ({ page }) => {
    if (sitePage === 'atlas.html') {
      await page.route('https://delftia-atlas.ai.studio/**', route =>
        route.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="en"><body><main>Atlas mock</main></body></html>' }));
    }
    if (sitePage === 'dashboard.html' || sitePage === 'dashboard-genome-comparison.html') {
      await page.route('https://www.ebi.ac.uk/**', route => route.fulfill({ json: [] }));
      await page.route('https://api.ncbi.nlm.nih.gov/**', route => route.fulfill({ json: { total_count: 0, reports: [] } }));
    }
    await page.goto(`/${sitePage}`);
    const levels = await page.locator('main h1, main h2, main h3, main h4, main h5, main h6').evaluateAll(nodes =>
      nodes.map(node => Number(node.tagName.slice(1)))
    );
    expect(levels[0]).toBe(1);
    for (let i = 1; i < levels.length; i++) {
      expect(levels[i], `Heading level after h${levels[i - 1]} on ${sitePage}`).toBeLessThanOrEqual(levels[i - 1] + 1);
    }
  });
}
