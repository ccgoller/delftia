const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;

for (const theme of ['light', 'dark']) {
  test(`homepage discovery cards are interactive and accessible in ${theme} mode`, async ({ page }) => {
    await page.addInitScript(value => localStorage.setItem('delftia-theme', value), theme);
    await page.goto('/index.html');
    const hero = page.locator('.hero-section');
    await expect(hero.getByRole('heading', { level: 1, name: 'The Delftia Project' })).toBeVisible();
    const getInvolvedLink = hero.getByRole('link', { name: 'Get Involved', exact: true });
    expect(new URL(await getInvolvedLink.getAttribute('href'), page.url()).href)
      .toBe(new URL('about.html#get-involved', page.url()).href);
    const exploreResearchLink = hero.getByRole('link', { name: 'Explore Research', exact: true });
    expect(new URL(await exploreResearchLink.getAttribute('href'), page.url()).href)
      .toBe(new URL('#research-highlights', page.url()).href);
    for (const item of await page.locator('.stats-bar .stat-item').all()) {
      const accessibleCount = await item.locator('.visually-hidden').textContent();
      await expect(item.locator('.stat-number')).toHaveText(accessibleCount.trim());
    }
    await expect(page.locator('.stats-bar .stat-item').first().locator('.stat-number')).toHaveText('5');
    await expect(page.locator('.hero-section ~ .discover-delftia')).toBeVisible();
    const section = page.getByRole('region', { name: 'Discover Delftia' });
    await expect(section.getByRole('heading', { level: 3 })).toContainText([
      'A New Genus', 'A World Inside a Genome',
      'Turning Gold Toxicity into Opportunity', 'Discovery for Everyone', 'Explore the Sources',
    ]);
    const cards = section.locator('.discover-card');
    await expect(cards).toHaveCount(4);
    for (const card of await cards.all()) {
      const details = card.locator('details');
      const summary = card.locator('summary');
      await expect(card.locator('.discover-details')).toBeHidden();
      await summary.focus();
      await page.keyboard.press('Enter');
      await expect(details).toHaveAttribute('open', '');
      await expect(card.locator('.discover-details')).toBeVisible();
      await expect(summary).toBeFocused();
      const source = card.locator('.discover-source a');
      const target = new URL(await source.getAttribute('href'), page.url()).hash;
      await expect(section.locator(target)).toHaveCount(1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const results = await new AxeBuilder({ page }).include('.discover-delftia').analyze();
    expect(results.violations).toEqual([]);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole('button', { name: 'Reading focus', exact: true }).click();
    expect(await section.locator('.discover-grid').evaluate(element =>
      getComputedStyle(element).gridTemplateColumns.split(' ').length)).toBe(1);
    await expect(cards.first().locator('.discover-details')).toBeVisible();
    await cards.first().locator('summary').click();
    await expect(cards.first().locator('.discover-details')).toBeHidden();
  });
}

test('homepage discovery works without JavaScript', async ({ browser }, testInfo) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: testInfo.project.use.viewport,
  });
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:8000/index.html');
  const card = page.locator('.discover-card').first();
  await card.locator('summary').click();
  await expect(card.locator('.discover-details')).toBeVisible();
  await context.close();
});

async function mockAssemblies(page, records) {
  await page.route('https://www.ebi.ac.uk/ena/portal/api/search?**', route => {
    const params = new URL(route.request().url()).searchParams;
    expect(params.get('query')).toBe('tax_tree(80865)');
    expect(params.get('limit')).toBe('0');
    expect(params.get('result')).toBe('assembly');
    expect(params.get('format')).toBe('json');
    expect(params.get('fields')).toBe('accession,assembly_name,scientific_name,version,last_updated');
    return route.fulfill({ json: records.map(({ release_date, ...record }) => record) });
  });
  await page.route('https://api.ncbi.nlm.nih.gov/datasets/v2/genome/taxon/80865/dataset_report?**', route => {
    const params = new URL(route.request().url()).searchParams;
    expect(params.get('filters.assembly_source')).toBe('genbank');
    expect(params.get('page_size')).toBe('1000');
    const reports = records.filter(record => record.accession || record.assembly_accession).map(record => ({
      accession: `${record.accession || record.assembly_accession}${record.version ? `.${record.version}` : ''}`,
      assembly_info: { release_date: record.release_date },
    }));
    return route.fulfill({ json: { reports, total_count: reports.length } });
  });
}

async function mockFeeds(page, { empty = false, failPublications = false, failGenomes = false, failChart = false } = {}) {
  await page.route('https://www.ebi.ac.uk/europepmc/webservices/rest/search?**', route => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get('query') === 'Delftia AND SRC:MED') {
      if (failChart) return route.fulfill({ status: 503, body: 'Unavailable' });
      expect(params.get('pageSize')).toBe('1000');
      const firstPage = params.get('cursorMark') === '*';
      return route.fulfill({ json: {
        hitCount: empty ? 0 : 3,
        nextCursorMark: firstPage ? 'next-page' : 'last-page',
        resultList: { result: empty ? [] : firstPage
          ? [{ pubYear: '2024' }, { pubYear: '2026' }] : [{ pubYear: '2026' }] },
      } });
    }
    if (failPublications) return route.fulfill({ status: 503, body: 'Unavailable' });
    expect(params.get('query')).toBe('Delftia sort_date:y');
    return route.fulfill({ json: { resultList: { result: empty ? [] : [{
      id: '123', source: 'MED', title: 'Delftia research <script>alert(1)</script>',
      authorString: 'Research team', firstPublicationDate: '2026-10-01', doi: '10.1234/delftia',
    }] } } });
  });
  await mockAssemblies(page, empty ? [] : [
    { accession: 'GCA_000001', assembly_name: 'Alpha assembly', scientific_name: 'Delftia acidovorans', release_date: '2023-01-01', last_updated: '2025-01-01' },
    { accession: 'GCA_000002', assembly_name: 'Beta assembly', scientific_name: 'Delftia tsuruhatensis', release_date: '2026-01-01', last_updated: '2026-10-02' },
  ]);
  if (failGenomes) {
    await page.route('https://www.ebi.ac.uk/ena/portal/api/search?**',
      route => route.fulfill({ status: 503, body: 'Unavailable' }));
  }
}

for (const path of ['research', 'people', 'learn']) {
  for (const theme of ['light', 'dark']) {
    test(`${path} page is accessible in ${theme} mode`, async ({ page }) => {
      await page.addInitScript(value => localStorage.setItem('delftia-theme', value), theme);
      await mockFeeds(page);
      await page.goto(`/${path}.html`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(new RegExp(path, 'i'));
      for (const name of ['Research', 'People', 'Learn', 'Atlas']) {
        await expect(page.getByRole('link', { name, exact: true }).last()).toBeVisible();
      }
      if (path === 'learn') {
        const cards = page.locator('.feature-card');
        await expect(cards.first().getByRole('heading')).toHaveText('Delftia in Big Numbers');
        await expect(cards.locator('.card-icon[aria-hidden="true"]')).toHaveCount(3);
        await expect(cards.first().getByRole('link', { name: 'Explore the presentation' }))
          .toHaveAttribute('href', /delftia-in-big-numbers\.html$/);
        await expect(page.getByRole('link', { name: 'Visit MB 360' })).toHaveAttribute('href', 'https://go.ncsu.edu/mb360');
        await expect(page.getByRole('link', { name: 'Read the Delftia book' })).toHaveAttribute('href', 'https://ncstate.pressbooks.pub/delftia/');
      }
      await expect(page.getByRole('button', { name: 'Reading focus', exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Reading focus', exact: true }).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const results = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
      expect(results.violations).toEqual([]);
    });
  }
}

test('Delftia presentation covers more than gold with accessible graphics', async ({ page }) => {
  await page.goto('/delftia-in-big-numbers.html');
  await page.waitForFunction(() => window.Reveal?.isReady());
  await expect(page.locator('.slide-logo')).toBeVisible();
  const headings = page.locator('.slides section h2');
  await expect(headings).toContainText([
    'One genus. Many research questions.',
    '6.27 million DNA letters',
    '2 strains, different genome reports',
    '3 genes connected to iron acquisition',
    '2025 · “Where is Delftia?”',
  ]);
  await expect(page.locator('.slides svg[role="img"][aria-label]')).toHaveCount(2);
  await expect(page.locator('.recycling-bar[role="img"]')).toHaveAttribute('aria-label', /22.3 percent.*77.7 percent/);
  const slideCount = await page.evaluate(() => Reveal.getTotalSlides());
  for (let index = 0; index < slideCount; index++) {
    await page.evaluate(value => Reveal.slide(value), index);
    const slide = page.locator('.slides section.present');
    await expect(slide).toBeVisible();
    expect(await slide.evaluate(element => element.scrollHeight <= 720)).toBe(true);
    const results = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
    expect(results.violations).toEqual([]);
  }
  await page.evaluate(() => Reveal.slide(9));
  await page.getByRole('link', { name: 'Find learning resources' }).click();
  await expect(page).toHaveURL(/learn\.html$/);
});

for (const theme of ['light', 'dark']) {
  test(`genome comparison is accessible in ${theme} mode`, async ({ page }) => {
    await page.addInitScript(value => localStorage.setItem('delftia-theme', value), theme);
    await page.route('https://api.ncbi.nlm.nih.gov/datasets/v2/genome/taxon/80865/dataset_report?**',
      route => route.fulfill({ json: { total_count: 0 } }));
    await page.goto('/dashboard-genome-comparison.html');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Compare Delftia Genomes');
    await expect(page.getByRole('table')).toContainText('6.27 Mb');
    await expect(page.getByRole('table')).toContainText('6,922,195 bp');
    await expect(page.getByRole('link', { name: 'LCZH01000000' }))
      .toHaveAttribute('href', 'https://www.ncbi.nlm.nih.gov/nuccore/LCZH01000000');
    await expect(page.getByRole('link', { name: 'CP135236.1' }))
      .toHaveAttribute('href', 'https://www.ncbi.nlm.nih.gov/nuccore/CP135236.1');
    await expect(page.getByRole('link', { name: 'Read the PubMed record' }))
      .toHaveAttribute('href', 'https://pubmed.ncbi.nlm.nih.gov/26251486/');
    await expect(page.getByRole('link', { name: 'Read the article' }))
      .toHaveAttribute('href', 'https://doi.org/10.1155/2016/3687619');
    await expect(page.getByText(/used gene knockouts to show that three nonribosomal peptide synthetase genes are involved in siderophore production/))
      .toBeVisible();
    await expect(page.getByText(/complete circular genome from a strain isolated from a commercial nano-hydroxyapatite product/))
      .toBeVisible();
    await expect(page.getByRole('link', { name: 'Back to the Delftia Atlas' }))
      .toHaveAttribute('href', /atlas\.html#genomics$/);
    expect(await page.evaluate(() =>
      document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const results = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
    expect(results.violations).toEqual([]);
  });
}

test('people page separates current contributors from lab alumni', async ({ page }) => {
  await page.goto('/people.html');
  await expect(page.getByRole('heading', { name: 'Lab Alumni' })).toBeVisible();
  const contributorCards = page.locator('.team-grid').first().locator('.team-card');
  await expect(contributorCards).toHaveCount(1);
  await expect(contributorCards).toContainText('Dr. Carlos C. Goller');

  const alumniCards = page.locator('.team-grid').nth(1).locator('.team-card');
  await expect(alumniCards).toHaveCount(5);
  for (const name of ['Lauren Ramilo', 'Daiza Norman', 'Rabeya Tahir', 'Pushkar Sai', 'Andrew Hoyek']) {
    await expect(alumniCards.filter({ hasText: name })).toHaveCount(1);
  }
});

for (const theme of ['light', 'dark']) {
  test(`atlas page embeds Delftia Atlas and supports chapter deep-linking in ${theme} mode`, async ({ page }) => {
    await page.addInitScript(value => localStorage.setItem('delftia-theme', value), theme);
    await page.route('https://delftia-atlas.ai.studio/**', route =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="en"><body><main>Delftia Atlas mock</main></body></html>' }));
    await page.goto('/atlas.html#genomics');
    await expect(page.getByRole('heading', { level: 1, name: 'Delftia Atlas' })).toBeVisible();
    const frame = page.locator('#delftia-atlas-frame');
    await expect(frame).toHaveAttribute('src', 'https://delftia-atlas.ai.studio/#genomics');
    await expect(page.locator('#atlas-external-link')).toHaveAttribute('href', 'https://delftia-atlas.ai.studio/#genomics');
    const genomicsBtn = page.getByRole('button', { name: 'Comparative Genomics' });
    await expect(genomicsBtn).toHaveAttribute('aria-pressed', 'true');

    await page.getByRole('button', { name: 'Capabilities & Gold' }).click();
    await expect(frame).toHaveAttribute('src', 'https://delftia-atlas.ai.studio/#capabilities');
    await expect(page.getByRole('button', { name: 'Capabilities & Gold' })).toHaveAttribute('aria-pressed', 'true');

    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const results = await new AxeBuilder({ page })
      .exclude('#delftia-atlas-frame')
      .withRules(['color-contrast'])
      .analyze();
    expect(results.violations).toEqual([]);
  });
}

test('homepage Atlas launcher links directly into Atlas chapters', async ({ page }) => {
  await page.goto('/index.html');
  await expect(page.locator('.hero-section').getByRole('link', { name: 'Launch Delftia Atlas' }))
    .toHaveAttribute('href', /atlas\.html$/);
  const atlasSection = page.locator('.atlas-launcher');
  await expect(atlasSection.locator('.atlas-card')).toHaveCount(4);
  for (const hash of ['#distribution', '#genomics', '#capabilities', '#check']) {
    await expect(atlasSection.locator(`a[href$="atlas.html${hash}"]`)).toHaveCount(1);
  }
});

test('homepage and Labs menu link to Delftia Cell Explorer, Virtual Labs, and Biofilm Explorer', async ({ page }) => {
  await page.goto('/index.html');
  const expected = [
    ['Delftia Cell Explorer', 'https://delftiacellexplorer.ai.studio'],
    ['Virtual Labs', 'https://mb360lab.ai.studio'],
    ['Biofilm Explorer', 'https://delftia-biofilm-lab.ai.studio'],
  ];

  // Hero eyebrow and lab buttons
  const hero = page.locator('.hero-section');
  await expect(hero.locator('.hero-eyebrow')).toContainText('Delftia spp.');
  for (const [name, href] of expected) {
    const heroBtn = hero.locator(`.hero-actions--labs a[href^="${href}"]`);
    await expect(heroBtn).toHaveCount(1);
    await expect(heroBtn).toContainText(name);
  }

  // Homepage section
  const labsSection = page.locator('#interactive-labs');
  await expect(labsSection).toBeVisible();
  for (const [name, href] of expected) {
    await expect(labsSection.getByRole('heading', { level: 3, name })).toBeVisible();
    await expect(labsSection.locator(`a[href^="${href}"]`)).toHaveCount(1);
  }

  // Primary navigation dropdown (desktop & mobile)
  if (test.info().project.name === 'mobile') {
    await page.locator('.navbar-toggler').click();
  }
  await page.locator('#quarto-header .dropdown-toggle', { hasText: 'Labs' }).click();
  for (const [name, href] of expected) {
    const item = page.locator('#quarto-header .dropdown-menu a.dropdown-item', { hasText: name });
    await expect(item).toBeVisible();
    await expect(item).toHaveAttribute('href', new RegExp(`^${href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/?$`));
    await expect(item).toHaveAttribute('target', '_blank');
    await expect(item).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(item).toContainText('(opens in a new tab)');
  }
});

