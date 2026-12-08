const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;

const quizPages = [
  { path: 'index.html', questionCount: 2, firstCorrect: 'b', firstWrong: 'a' },
  { path: 'learn.html', questionCount: 5, firstCorrect: 'b', firstWrong: 'a' },
  { path: 'research.html', questionCount: 2, firstCorrect: 'a', firstWrong: 'b' },
  { path: 'dashboard-genome-comparison.html', questionCount: 2, firstCorrect: 'b', firstWrong: 'a' },
];

for (const { path, questionCount, firstCorrect, firstWrong } of quizPages) {
  for (const theme of ['light', 'dark']) {
    test(`knowledge check on ${path} works and passes axe in ${theme} mode`, async ({ page }) => {
      await page.addInitScript(value => localStorage.setItem('delftia-theme', value), theme);
      if (path === 'dashboard-genome-comparison.html') {
        await page.route('https://api.ncbi.nlm.nih.gov/datasets/v2/genome/taxon/80865/dataset_report?**',
          route => route.fulfill({ json: { total_count: 0 } }));
      }
      await page.goto(`/${path}`);

      const section = page.locator('[data-knowledge-check]').first();
      await expect(section).toBeVisible();

      const questions = section.locator('[data-kc-question]');
      await expect(questions).toHaveCount(questionCount);

      for (const question of await questions.all()) {
        const legendText = (await question.locator('.kc-legend').textContent()).trim();
        await expect(question).toHaveAccessibleName(legendText);

        const containment = await question.evaluate(fs => {
          const fsRect = fs.getBoundingClientRect();
          const legendRect = fs.querySelector('.kc-legend').getBoundingClientRect();
          const optionsRect = fs.querySelector('.kc-options').getBoundingClientRect();
          const optionsFit = [...fs.querySelectorAll('.kc-option')].every(opt => {
            const optRect = opt.getBoundingClientRect();
            const spanRect = opt.querySelector('span').getBoundingClientRect();
            return (
              optRect.left >= fsRect.left + 10 &&
              optRect.right <= fsRect.right - 10 &&
              spanRect.right <= optRect.right - 8 &&
              spanRect.bottom <= optRect.bottom + 1
            );
          });
          return {
            legendInsideTop: legendRect.top >= fsRect.top + 12,
            legendInsideLeft: legendRect.left >= fsRect.left + 12,
            legendInsideRight: legendRect.right <= fsRect.right - 12,
            legendAboveOptions: legendRect.bottom <= optionsRect.top + 1,
            optionsFit,
          };
        });
        expect(containment).toEqual({
          legendInsideTop: true,
          legendInsideLeft: true,
          legendInsideRight: true,
          legendAboveOptions: true,
          optionsFit: true,
        });
      }

      const firstQuestion = questions.first();
      // Native no-JS answer key is hidden once JS upgrades the quiz.
      await expect(firstQuestion.locator('.kc-answer-key')).toBeHidden();

      async function expectFeedbackContained(questionEl) {
        const boxCheck = await questionEl.evaluate(fs => {
          const fsRect = fs.getBoundingClientRect();
          const fbRect = fs.querySelector('.kc-feedback').getBoundingClientRect();
          return {
            bottomContained: fbRect.bottom <= fsRect.bottom - 10,
            rightContained: fbRect.right <= fsRect.right - 10,
          };
        });
        expect(boxCheck).toEqual({ bottomContained: true, rightContained: true });
      }

      // Checking without selection shows an accessible prompt.
      await firstQuestion.getByRole('button', { name: 'Check answer' }).click();
      await expect(firstQuestion.locator('.kc-feedback')).toContainText('Please select an answer option first.');
      await expectFeedbackContained(firstQuestion);

      // Selecting a wrong answer shows incorrect verdict and cited explanation.
      await firstQuestion.locator(`input[type="radio"][value="${firstWrong}"]`).check();
      await firstQuestion.getByRole('button', { name: 'Check answer' }).click();
      await expect(firstQuestion.locator('.kc-feedback')).toContainText('Not quite');
      await expect(firstQuestion.locator('.kc-feedback a')).toHaveCount(
        await firstQuestion.locator('.kc-explanation a').count()
      );
      await expect(section.locator('.kc-score')).toContainText(`0 of ${questionCount} correct`);
      await expectFeedbackContained(firstQuestion);

      // Contrast & WCAG checks with incorrect feedback visible.
      let axeResults = await new AxeBuilder({ page })
        .include('[data-knowledge-check]')
        .withTags(['wcag2a', 'wcag2aa'])
        .analyze();
      expect(axeResults.violations).toEqual([]);

      // Selecting the correct answer updates verdict and score.
      await firstQuestion.locator(`input[type="radio"][value="${firstCorrect}"]`).check();
      await firstQuestion.getByRole('button', { name: 'Check answer' }).click();
      await expect(firstQuestion.locator('.kc-feedback')).toContainText('Correct!');
      await expect(section.locator('.kc-score')).toContainText(`1 of ${questionCount} correct`);
      await expectFeedbackContained(firstQuestion);

      // Contrast & WCAG checks with correct feedback visible.
      axeResults = await new AxeBuilder({ page })
        .include('[data-knowledge-check]')
        .withTags(['wcag2a', 'wcag2aa'])
        .analyze();
      expect(axeResults.violations).toEqual([]);

      // Reset clears state cleanly.
      await section.getByRole('button', { name: 'Reset quiz' }).click();
      await expect(firstQuestion.locator('.kc-feedback')).toBeHidden();
      await expect(section.locator('.kc-score')).toContainText('Knowledge check reset');

      // No horizontal overflow.
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  }
}

test('knowledge checks remain usable without JavaScript', async ({ browser }, testInfo) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: testInfo.project.use.viewport,
  });
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:8000/learn.html');
  const firstQuestion = page.locator('[data-kc-question]').first();
  const details = firstQuestion.locator('.kc-answer-key');
  await expect(details).toBeVisible();
  await expect(firstQuestion.locator('.kc-check-btn')).toBeHidden();
  await details.locator('summary').click();
  await expect(details.locator('.kc-explanation')).toBeVisible();
  const noJsContainment = await firstQuestion.evaluate(fs => {
    const fsRect = fs.getBoundingClientRect();
    const legendRect = fs.querySelector('.kc-legend').getBoundingClientRect();
    const expRect = fs.querySelector('.kc-explanation').getBoundingClientRect();
    return {
      legendInsideTop: legendRect.top >= fsRect.top + 12,
      legendInsideRight: legendRect.right <= fsRect.right - 12,
      explanationInsideBottom: expRect.bottom <= fsRect.bottom - 10,
      explanationInsideRight: expRect.right <= fsRect.right - 10,
    };
  });
  expect(noJsContainment).toEqual({
    legendInsideTop: true,
    legendInsideRight: true,
    explanationInsideBottom: true,
    explanationInsideRight: true,
  });
  await context.close();
});

const citationPages = [
  'index.html',
  'about.html',
  'learn.html',
  'research.html',
  'news.html',
  'people.html',
  'dashboard-genome-comparison.html',
];

for (const path of citationPages) {
  test(`all in-page citation anchors resolve on ${path}`, async ({ page }) => {
    if (path === 'dashboard-genome-comparison.html') {
      await page.route('https://api.ncbi.nlm.nih.gov/datasets/v2/genome/taxon/80865/dataset_report?**',
        route => route.fulfill({ json: { total_count: 0 } }));
    }
    await page.goto(`/${path}`);
    const brokenAnchors = await page.evaluate(() => {
      const links = [...document.querySelectorAll('main a[href^="#"]')];
      return links
        .map(link => link.getAttribute('href'))
        .filter(href => href && href.length > 1)
        .filter(href => !document.getElementById(href.slice(1)));
    });
    expect(brokenAnchors).toEqual([]);
  });
}
