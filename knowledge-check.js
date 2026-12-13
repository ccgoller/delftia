(() => {
  function initKnowledgeCheck(section) {
    const questions = [...section.querySelectorAll('[data-kc-question]')];
    if (!questions.length) return;

    const checkAllBtn = section.querySelector('.kc-check-all');
    const resetBtn = section.querySelector('.kc-reset');
    const scoreEl = section.querySelector('.kc-score');

    function updateScore() {
      if (!scoreEl) return;
      let answered = 0;
      let correct = 0;
      for (const question of questions) {
        const state = question.dataset.kcState;
        if (state === 'correct' || state === 'incorrect') {
          answered++;
          if (state === 'correct') correct++;
        }
      }
      if (answered === 0) {
        scoreEl.textContent = '';
        return;
      }
      const total = questions.length;
      const summary = answered === total && correct === total
        ? `Great work! You got all ${total} of ${total} questions correct.`
        : `Score: ${correct} of ${total} correct (${answered} of ${total} checked).`;
      scoreEl.textContent = summary;
    }

    function evaluateQuestion(question, requireSelection = true) {
      const selected = question.querySelector('input[type="radio"]:checked');
      const feedback = question.querySelector('.kc-feedback');
      const explanation = question.querySelector('.kc-explanation');
      const options = [...question.querySelectorAll('.kc-option')];

      for (const option of options) {
        option.removeAttribute('data-result');
      }

      if (!selected) {
        if (requireSelection && feedback) {
          question.dataset.kcState = 'prompt';
          feedback.dataset.state = 'prompt';
          feedback.replaceChildren();
          const promptMsg = document.createElement('p');
          promptMsg.className = 'kc-verdict';
          promptMsg.textContent = 'Please select an answer option first.';
          feedback.append(promptMsg);
          feedback.hidden = false;
        }
        return;
      }

      const isCorrect = selected.value === question.dataset.correct;
      question.dataset.kcState = isCorrect ? 'correct' : 'incorrect';

      const selectedOption = selected.closest('.kc-option');
      if (selectedOption) {
        selectedOption.dataset.result = isCorrect ? 'correct' : 'incorrect';
      }

      if (!isCorrect) {
        const correctInput = question.querySelector(
          `input[type="radio"][value="${CSS.escape(question.dataset.correct || '')}"]`
        );
        const correctOption = correctInput?.closest('.kc-option');
        if (correctOption) {
          correctOption.dataset.result = 'correct';
        }
      }

      if (feedback) {
        feedback.dataset.state = isCorrect ? 'correct' : 'incorrect';
        feedback.replaceChildren();

        const verdict = document.createElement('p');
        verdict.className = 'kc-verdict';
        const strong = document.createElement('strong');
        strong.textContent = isCorrect ? '✓ Correct!' : '✗ Not quite — review the explanation below.';
        verdict.append(strong);
        feedback.append(verdict);

        const optionFeedback = selected.dataset.feedback || selectedOption?.dataset.feedback || '';
        if (optionFeedback) {
          const optionNote = document.createElement('p');
          optionNote.className = 'kc-option-feedback';
          optionNote.textContent = optionFeedback;
          feedback.append(optionNote);
        }

        if (explanation) {
          for (const child of explanation.childNodes) {
            feedback.append(child.cloneNode(true));
          }
        }
        feedback.hidden = false;
      }
    }

    for (const question of questions) {
      const answerKey = question.querySelector('.kc-answer-key');
      const checkBtn = question.querySelector('.kc-check-btn');
      const feedback = question.querySelector('.kc-feedback');

      if (answerKey) answerKey.hidden = true;
      if (checkBtn) {
        checkBtn.hidden = false;
        checkBtn.addEventListener('click', () => {
          evaluateQuestion(question, true);
          updateScore();
        });
      }

      for (const radio of question.querySelectorAll('input[type="radio"]')) {
        radio.addEventListener('change', () => {
          if (question.dataset.kcState === 'prompt' && feedback) {
            feedback.hidden = true;
            delete question.dataset.kcState;
          }
        });
      }
    }

    if (checkAllBtn) {
      checkAllBtn.hidden = false;
      checkAllBtn.addEventListener('click', () => {
        for (const question of questions) {
          evaluateQuestion(question, true);
        }
        updateScore();
      });
    }

    if (resetBtn) {
      resetBtn.hidden = false;
      resetBtn.addEventListener('click', () => {
        for (const question of questions) {
          delete question.dataset.kcState;
          for (const radio of question.querySelectorAll('input[type="radio"]')) {
            radio.checked = false;
          }
          for (const option of question.querySelectorAll('.kc-option')) {
            option.removeAttribute('data-result');
          }
          const feedback = question.querySelector('.kc-feedback');
          if (feedback) {
            feedback.hidden = true;
            feedback.removeAttribute('data-state');
            feedback.replaceChildren();
          }
        }
        if (scoreEl) {
          scoreEl.textContent = 'Knowledge check reset. Select answers to try again.';
        }
      });
    }
  }

  function initGlossary(container) {
    const items = [...container.querySelectorAll('.glossary-item')];
    if (!items.length) return;

    const searchInput = container.querySelector('.glossary-search-input');
    const filterButtons = [...container.querySelectorAll('[data-glossary-filter]')];
    const expandAllBtn = container.querySelector('.glossary-expand-all');
    const collapseAllBtn = container.querySelector('.glossary-collapse-all');
    const statusEl = container.querySelector('.glossary-status');
    const emptyEl = container.querySelector('.glossary-empty');
    const resetBtn = container.querySelector('.glossary-reset-btn');
    let activeCategory = 'all';

    if (expandAllBtn) expandAllBtn.hidden = false;
    if (collapseAllBtn) collapseAllBtn.hidden = false;

    function syncFilterButtons() {
      for (const button of filterButtons) {
        const isCurrent = (button.dataset.glossaryFilter || 'all') === activeCategory;
        button.classList.toggle('is-active', isCurrent);
        button.setAttribute('aria-pressed', String(isCurrent));
      }
    }

    function applyFilters() {
      const terms = (searchInput?.value || '')
        .trim()
        .toLocaleLowerCase()
        .split(/\s+/)
        .filter(Boolean);
      let visibleCount = 0;

      for (const item of items) {
        const categoryMatches = activeCategory === 'all' || item.dataset.category === activeCategory;
        const searchable = `${item.textContent} ${item.dataset.keywords || ''}`.toLocaleLowerCase();
        const searchMatches = terms.every(term => searchable.includes(term));
        const visible = categoryMatches && searchMatches;
        item.hidden = !visible;
        if (visible) visibleCount++;
      }

      if (emptyEl) {
        emptyEl.hidden = visibleCount > 0;
      }

      if (statusEl) {
        if (visibleCount === 0) {
          statusEl.textContent = `No glossary terms match your current filters (0 of ${items.length}).`;
        } else if (visibleCount === items.length && activeCategory === 'all' && !terms.length) {
          statusEl.textContent = `Showing all ${items.length} glossary terms.`;
        } else {
          statusEl.textContent = `Showing ${visibleCount} of ${items.length} glossary terms.`;
        }
      }
    }

    function resetFilters(focusSearch = false) {
      if (searchInput) searchInput.value = '';
      activeCategory = 'all';
      syncFilterButtons();
      applyFilters();
      if (focusSearch && searchInput) searchInput.focus();
    }

    function openTargetFromHash(hash) {
      if (!hash || !hash.startsWith('#term-')) return false;
      const target = container.querySelector(`#${CSS.escape(hash.slice(1))}`);
      if (!target || !target.classList.contains('glossary-item')) return false;
      if (target.hidden) {
        resetFilters(false);
      }
      target.open = true;
      return true;
    }

    if (searchInput) {
      searchInput.addEventListener('input', applyFilters);
    }

    for (const button of filterButtons) {
      button.addEventListener('click', () => {
        activeCategory = button.dataset.glossaryFilter || 'all';
        syncFilterButtons();
        applyFilters();
      });
    }

    if (expandAllBtn) {
      expandAllBtn.addEventListener('click', () => {
        for (const item of items) {
          if (!item.hidden) item.open = true;
        }
      });
    }

    if (collapseAllBtn) {
      collapseAllBtn.addEventListener('click', () => {
        for (const item of items) {
          item.open = false;
        }
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener('click', () => resetFilters(true));
    }

    openTargetFromHash(window.location.hash);
    window.addEventListener('hashchange', () => openTargetFromHash(window.location.hash));
    document.addEventListener('click', event => {
      const link = event.target.closest('a[href^="#term-"]');
      if (link) {
        openTargetFromHash(link.getAttribute('href'));
      }
    });
  }

  function initAll() {
    for (const section of document.querySelectorAll('[data-knowledge-check]')) {
      initKnowledgeCheck(section);
    }
    for (const glossary of document.querySelectorAll('[data-glossary]')) {
      initGlossary(glossary);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAll);
  } else {
    initAll();
  }
})();
