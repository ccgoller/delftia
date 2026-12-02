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

  function initAll() {
    for (const section of document.querySelectorAll('[data-knowledge-check]')) {
      initKnowledgeCheck(section);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAll);
  } else {
    initAll();
  }
})();
