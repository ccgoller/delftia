const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;

// Headless Chromium often has no speech voices, so replace the Web Speech API
// with a deterministic stub that records what would be spoken.
async function stubSpeech(page) {
  await page.addInitScript(() => {
    window.__spoken = [];
    window.__current = null;
    class FakeUtterance {
      constructor(text) {
        this.text = text;
        this.rate = 1;
        this.onend = null;
        this.onerror = null;
      }
    }
    const synth = {
      speaking: false,
      speak(utterance) {
        window.__spoken.push({ text: utterance.text, rate: utterance.rate });
        window.__current = utterance;
        this.speaking = true;
      },
      cancel() {
        const current = window.__current;
        window.__current = null;
        this.speaking = false;
        if (current && current.onerror) current.onerror({ error: 'interrupted' });
      },
      pause() {},
      resume() {},
      getVoices() { return []; },
      addEventListener() {},
    };
    // Finish the current utterance, as the engine would when done speaking.
    window.__finishUtterance = () => {
      const current = window.__current;
      window.__current = null;
      if (current && current.onend) current.onend({});
    };
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
    window.SpeechSynthesisUtterance = FakeUtterance;
  });
}

const standardPages = [
  'index.html', 'atlas.html', 'learn.html', 'research.html', 'news.html',
  'references.html', 'people.html', 'about.html', 'dashboard-genome-comparison.html',
];

test.describe('Listen (text-to-speech)', () => {
  test.beforeEach(async ({ page }) => {
    await stubSpeech(page);
  });

  for (const pageName of standardPages) {
    test(`${pageName} offers a page listen player`, async ({ page }) => {
      await page.goto(`/${pageName}`);
      const bar = page.getByRole('region', { name: 'Listen to this page' });
      await expect(bar).toBeVisible();
      await expect(bar.getByRole('button', { name: 'Listen to this page' })).toBeVisible();
      await expect(bar.getByLabel('Speed')).toBeVisible();
      const box = await bar.getByRole('button', { name: 'Listen to this page' }).boundingBox();
      expect(box.height).toBeGreaterThanOrEqual(44);
    });
  }

  test('section buttons are labelled by their module heading', async ({ page }) => {
    await page.goto('/learn.html');
    const buttons = page.locator('.listen-section-btn');
    expect(await buttons.count()).toBeGreaterThan(3);
    const headings = await page.locator('main h2').evaluateAll(nodes =>
      nodes.filter(h => !h.closest('.hero-section, .cta-section, .site-sources'))
        .map(h => h.textContent.replace(/\s+/g, ' ').trim()));
    for (const heading of headings) {
      await expect(page.getByRole('button', { name: `Listen to section: ${heading}`, exact: true })).toHaveCount(1);
    }
  });

  test('page playback can pause, resume, and stop with status updates', async ({ page }) => {
    await page.goto('/about.html');
    const bar = page.getByRole('region', { name: 'Listen to this page' });
    await bar.getByRole('button', { name: 'Listen to this page' }).click();

    await expect(page.locator('html')).toHaveAttribute('data-listening', 'true');
    await expect(bar.getByRole('status')).toContainText('Reading');
    const dock = page.getByRole('region', { name: 'Now reading' });
    await expect(dock).toBeVisible();
    await expect(page.locator('.listen-current')).toHaveCount(1);

    let spoken = await page.evaluate(() => window.__spoken.map(item => item.text));
    expect(spoken[0]).toContain('About');

    await page.evaluate(() => window.__finishUtterance());
    spoken = await page.evaluate(() => window.__spoken.length);
    expect(spoken).toBe(2);

    await bar.getByRole('button', { name: 'Pause' }).click();
    await expect(bar.getByRole('status')).toHaveText('Paused.');
    await expect(bar.getByRole('button', { name: 'Resume' })).toHaveAttribute('aria-pressed', 'true');

    await dock.getByRole('button', { name: 'Resume' }).click();
    const resumed = await page.evaluate(() => window.__spoken.map(item => item.text));
    expect(resumed[resumed.length - 1]).toBe(resumed[1]);

    await dock.getByRole('button', { name: 'Stop reading' }).click();
    await expect(page.locator('html')).not.toHaveAttribute('data-listening', 'true');
    await expect(dock).toBeHidden();
    await expect(page.locator('.listen-current')).toHaveCount(0);
    await expect(bar.getByRole('button', { name: 'Listen to this page' })).toBeFocused();
  });

  test('a section button reads only its module and toggles to stop', async ({ page }) => {
    await page.goto('/learn.html');
    const sectionButton = page.locator('.listen-section-btn').first();
    const name = await sectionButton.getAttribute('aria-label');
    const title = name.replace('Listen to section: ', '');
    await sectionButton.click();

    await expect(sectionButton).toHaveAttribute('aria-pressed', 'true');
    await expect(sectionButton).toHaveAccessibleName(`Stop reading section: ${title}`);
    const first = await page.evaluate(() => window.__spoken[0].text);
    expect(first).toBe(title);

    await sectionButton.click();
    await expect(sectionButton).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByRole('region', { name: 'Now reading' })).toBeHidden();
  });

  test('knowledge check answer keys are never read aloud', async ({ page }) => {
    await page.goto('/learn.html');
    await page.getByRole('region', { name: 'Listen to this page' })
      .getByRole('button', { name: 'Listen to this page' }).click();
    // Step through the whole page.
    for (let i = 0; i < 400; i += 1) {
      const playing = await page.evaluate(() => document.documentElement.hasAttribute('data-listening'));
      if (!playing) break;
      await page.evaluate(() => window.__finishUtterance());
    }
    const spoken = await page.evaluate(() => window.__spoken.map(item => item.text));
    const answerKeys = await page.locator('.kc-answer-key').evaluateAll(nodes =>
      nodes.map(node => node.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean));
    for (const key of answerKeys) {
      expect(spoken).not.toContain(key);
    }
    expect(spoken.some(text => /^Listen/.test(text))).toBe(false);
    await expect(page.getByRole('status').filter({ hasText: 'Finished reading.' })).toHaveCount(1);
  });

  test('speed choice applies to speech and persists', async ({ page }) => {
    await page.goto('/research.html');
    await page.getByLabel('Speed').selectOption('1.25');
    await page.getByRole('button', { name: 'Listen to this page' }).click();
    expect(await page.evaluate(() => window.__spoken[0].rate)).toBe(1.25);
    await page.reload();
    await expect(page.getByLabel('Speed')).toHaveValue('1.25');
  });

  test('pages with the listen UI pass axe checks', async ({ page }) => {
    for (const pageName of ['index.html', 'learn.html']) {
      await page.goto(`/${pageName}`);
      await page.getByRole('button', { name: 'Listen to this page' }).click();
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .include('.listen-ui')
        .analyze();
      expect(results.violations).toEqual([]);
    }
  });
});

test('listen UI is omitted when speech synthesis is unsupported', async ({ page }) => {
  await page.addInitScript(() => {
    delete window.speechSynthesis;
    delete window.SpeechSynthesisUtterance;
    Object.defineProperty(window, 'speechSynthesis', { value: undefined, configurable: true });
  });
  await page.goto('/about.html');
  // 'in' checks still see an undefined-valued property, so assert on the UI.
  await expect(page.locator('.listen-section-btn')).toHaveCount(0);
  await expect(page.locator('.listen-bar')).toHaveCount(0);
});

test('slide deck does not get the listen UI', async ({ page }) => {
  await stubSpeech(page);
  await page.goto('/delftia-in-big-numbers.html');
  await expect(page.locator('.listen-bar')).toHaveCount(0);
  await expect(page.locator('.back-to-top')).toHaveCount(0);
});

test('back to top appears after scrolling and returns focus to the top', async ({ page }) => {
  await page.goto('/learn.html');
  const button = page.getByRole('button', { name: 'Back to top' });
  await expect(button).toBeHidden();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(button).toBeVisible();
  const box = await button.boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(44);
  await button.click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.locator('.navbar-brand').first()).toBeFocused();
});
