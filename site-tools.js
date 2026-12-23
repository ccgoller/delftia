/*
 * Delftia site tools
 * - "Listen" text-to-speech player (page-level bar + per-section buttons)
 *   built on the browser's Web Speech API. Progressive enhancement: nothing
 *   is rendered when speech synthesis is unavailable or on RevealJS decks.
 * - Back-to-top button for long pages.
 * - Pauses decorative hero animations while they are off-screen.
 */
(function () {
  'use strict';

  const RATE_KEY = 'delftia-listen-rate';
  const RATES = [0.75, 1, 1.25, 1.5];
  const BLOCK_SELECTOR = 'h1, h2, h3, h4, h5, h6, p, li, legend, summary, figcaption, blockquote, dt, dd, caption, th, td, .kc-option';
  const SKIP_SELECTOR = [
    'script', 'style', 'noscript', 'template', 'svg', 'button', 'select', 'input', 'textarea',
    '[hidden]', '[aria-hidden="true"]', '.anchorjs-link', '.listen-ui', '.listen-section-btn',
    '.kc-answer-key', '.glossary-controls', '.quarto-title-meta', '.back-to-top'
  ].join(', ');
  const SPEAKER_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path fill="currentColor" d="M3 9v6h4l5 4V5L7 9H3zm13.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z"/></svg>';
  const STOP_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor"/></svg>';

  function ready(fn) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', fn, { once: true });
    } else {
      fn();
    }
  }

  function prefersReducedMotion() {
    return document.documentElement.getAttribute('data-motion') === 'reduced';
  }

  function cleanText(text) {
    return (text || '').replace(/\s+/g, ' ').trim();
  }

  /* ------------------------------------------------------------------ */
  /* Text extraction                                                     */
  /* ------------------------------------------------------------------ */

  function isSkipped(el, root, extraSkip) {
    for (let node = el; node && node !== root.parentElement; node = node.parentElement) {
      if (node.matches && (node.matches(SKIP_SELECTOR) || (extraSkip && node.matches(extraSkip)))) {
        return true;
      }
    }
    return false;
  }

  function textOf(el) {
    const clone = el.cloneNode(true);
    clone.querySelectorAll(SKIP_SELECTOR).forEach(function (node) { node.remove(); });
    return cleanText(clone.textContent);
  }

  /** Returns [{el, text}] readable blocks within the given roots, in order. */
  function collectBlocks(roots, extraSkip) {
    const blocks = [];
    roots.forEach(function (root) {
      const candidates = root.matches(BLOCK_SELECTOR) ? [root] : [];
      root.querySelectorAll(BLOCK_SELECTOR).forEach(function (el) { candidates.push(el); });
      candidates.forEach(function (el) {
        if (isSkipped(el, root, extraSkip)) return;
        // Skip blocks nested in another readable block (e.g. <p> inside <li>).
        const parentBlock = el.parentElement && el.parentElement.closest(BLOCK_SELECTOR);
        if (parentBlock && root.contains(parentBlock) && parentBlock !== el) return;
        const text = textOf(el);
        if (text) blocks.push({ el: el, text: text });
      });
    });
    return blocks;
  }

  function headingLevel(el) {
    const match = /^H([1-6])$/.exec(el.tagName);
    return match ? Number(match[1]) : 7;
  }

  /** Elements that make up the "module" a heading introduces. */
  function sectionRoots(heading) {
    const card = heading.closest('.feature-card, .atlas-card, .timeline-card, .news-card, .team-card');
    if (card) return [card];
    const section = heading.closest('section');
    if (section && section.querySelector('h1, h2, h3, h4, h5, h6') === heading) return [section];
    const level = headingLevel(heading);
    const roots = [heading];
    let next = heading.nextElementSibling;
    while (next) {
      if (/^H[1-6]$/.test(next.tagName) && headingLevel(next) <= level) break;
      const innerHeading = next.querySelector && next.querySelector('h1, h2, h3, h4, h5, h6');
      if (innerHeading && headingLevel(innerHeading) <= level && !next.classList.contains('listen-section-btn')) break;
      roots.push(next);
      next = next.nextElementSibling;
    }
    return roots;
  }

  /* ------------------------------------------------------------------ */
  /* Speech controller                                                   */
  /* ------------------------------------------------------------------ */

  function createController(ui) {
    const synth = window.speechSynthesis;
    const state = { blocks: [], index: 0, playing: false, paused: false, label: '', owner: null, token: 0 };
    let rate = 1;
    try {
      const saved = Number(localStorage.getItem(RATE_KEY));
      if (RATES.indexOf(saved) !== -1) rate = saved;
    } catch {
      // Storage may be unavailable; fall back to normal speed.
    }

    function pickVoice() {
      const voices = synth.getVoices ? synth.getVoices() : [];
      const lang = (document.documentElement.lang || 'en').toLowerCase();
      return voices.find(function (v) { return v.lang && v.lang.toLowerCase() === lang; }) ||
        voices.find(function (v) { return v.lang && v.lang.toLowerCase().indexOf(lang.split('-')[0]) === 0 && v.localService; }) ||
        voices.find(function (v) { return v.lang && v.lang.toLowerCase().indexOf(lang.split('-')[0]) === 0; }) ||
        null;
    }

    function clearHighlight() {
      document.querySelectorAll('.listen-current').forEach(function (el) { el.classList.remove('listen-current'); });
    }

    function highlight(el) {
      clearHighlight();
      if (!el) return;
      el.classList.add('listen-current');
      const rect = el.getBoundingClientRect();
      const viewHeight = window.innerHeight || document.documentElement.clientHeight;
      if (rect.top < 72 || rect.bottom > viewHeight - 96) {
        el.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      }
    }

    function speakCurrent() {
      const token = ++state.token;
      const block = state.blocks[state.index];
      if (!block) {
        finish(true);
        return;
      }
      highlight(block.el);
      const utterance = new window.SpeechSynthesisUtterance(block.text);
      utterance.rate = rate;
      utterance.lang = document.documentElement.lang || 'en';
      const voice = pickVoice();
      if (voice) utterance.voice = voice;
      utterance.onend = function () {
        if (token !== state.token || !state.playing || state.paused) return;
        state.index += 1;
        speakCurrent();
      };
      utterance.onerror = function (event) {
        if (token !== state.token) return;
        if (event && (event.error === 'interrupted' || event.error === 'canceled')) return;
        state.index += 1;
        speakCurrent();
      };
      synth.speak(utterance);
    }

    function start(blocks, label, owner) {
      synth.cancel();
      state.blocks = blocks;
      state.index = 0;
      state.playing = blocks.length > 0;
      state.paused = false;
      state.label = label;
      state.owner = owner;
      if (!state.playing) {
        ui.update(state, 'Nothing to read in ' + label + '.');
        return;
      }
      ui.update(state, 'Reading ' + label + '.');
      speakCurrent();
    }

    // Native pause() is unreliable on several mobile engines, so pausing
    // cancels the queue and remembers which block to resume from.
    function pause() {
      if (!state.playing || state.paused) return;
      state.paused = true;
      state.token += 1;
      synth.cancel();
      ui.update(state, 'Paused.');
    }

    function resume() {
      if (!state.playing || !state.paused) return;
      state.paused = false;
      ui.update(state, 'Resumed ' + state.label + '.');
      speakCurrent();
    }

    function finish(completed) {
      state.token += 1;
      synth.cancel();
      const wasPlaying = state.playing;
      state.playing = false;
      state.paused = false;
      state.owner = null;
      clearHighlight();
      ui.update(state, wasPlaying ? (completed ? 'Finished reading.' : 'Stopped.') : '');
    }

    function setRate(value) {
      if (RATES.indexOf(value) === -1) return;
      rate = value;
      try {
        localStorage.setItem(RATE_KEY, String(value));
      } catch {
        // Speed still applies for this page without storage.
      }
      if (state.playing && !state.paused) {
        state.token += 1;
        synth.cancel();
        speakCurrent();
      }
    }

    window.addEventListener('pagehide', function () { finish(false); });

    return {
      state: state,
      start: start,
      pause: pause,
      resume: resume,
      stop: function () { finish(false); },
      setRate: setRate,
      getRate: function () { return rate; }
    };
  }

  /* ------------------------------------------------------------------ */
  /* Listen UI                                                           */
  /* ------------------------------------------------------------------ */

  function makeButton(className, html, label) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.innerHTML = html;
    if (label) button.setAttribute('aria-label', label);
    return button;
  }

  function pageTitle(main) {
    const h1 = document.querySelector('.hero-section h1, .atlas-toolbar h1, #title-block-header h1, main h1');
    return cleanText(h1 ? h1.textContent : document.title) || 'this page';
  }

  function setupListen() {
    if (!window.speechSynthesis || typeof window.SpeechSynthesisUtterance !== 'function') return;
    if (document.querySelector('.reveal')) return;
    const main = document.querySelector('main#quarto-document-content, main.content, main');
    if (!main) return;

    const title = pageTitle(main);
    const sectionButtons = [];

    // Page bar --------------------------------------------------------
    const bar = document.createElement('div');
    bar.className = 'listen-ui listen-bar';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Listen to this page');

    const playButton = makeButton('listen-btn listen-play', SPEAKER_ICON + '<span>Listen to this page</span>');
    const pauseButton = makeButton('listen-btn listen-pause', '<span>Pause</span>');
    const stopButton = makeButton('listen-btn listen-stop', STOP_ICON + '<span>Stop</span>');
    pauseButton.hidden = true;
    stopButton.hidden = true;

    const rateLabel = document.createElement('label');
    rateLabel.className = 'listen-rate';
    const rateText = document.createElement('span');
    rateText.textContent = 'Speed';
    const rateSelect = document.createElement('select');
    rateSelect.className = 'listen-rate-select';
    RATES.forEach(function (value) {
      const option = document.createElement('option');
      option.value = String(value);
      option.textContent = value + '×';
      rateSelect.appendChild(option);
    });
    rateLabel.append(rateText, rateSelect);

    const status = document.createElement('p');
    status.className = 'listen-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');

    bar.append(playButton, pauseButton, stopButton, rateLabel, status);

    // Floating dock (keeps controls reachable while the page scrolls) ---
    const dock = document.createElement('div');
    dock.className = 'listen-ui listen-dock';
    dock.setAttribute('role', 'region');
    dock.setAttribute('aria-label', 'Now reading');
    dock.hidden = true;
    const dockLabel = document.createElement('span');
    dockLabel.className = 'listen-dock-label';
    const dockPause = makeButton('listen-btn listen-dock-pause', '<span>Pause</span>');
    const dockStop = makeButton('listen-btn listen-dock-stop', STOP_ICON + '<span>Stop</span>', 'Stop reading');
    dock.append(dockLabel, dockPause, dockStop);
    document.body.appendChild(dock);

    const ui = {
      update: function (state, message) {
        const active = state.playing;
        if (active) document.documentElement.setAttribute('data-listening', 'true');
        else document.documentElement.removeAttribute('data-listening');
        playButton.hidden = active && state.owner === 'page';
        pauseButton.hidden = !active;
        stopButton.hidden = !active;
        const pauseText = state.paused ? 'Resume' : 'Pause';
        pauseButton.querySelector('span').textContent = pauseText;
        dockPause.querySelector('span').textContent = pauseText;
        pauseButton.setAttribute('aria-pressed', String(state.paused));
        dockPause.setAttribute('aria-pressed', String(state.paused));
        dock.hidden = !active;
        dockLabel.textContent = active ? (state.paused ? 'Paused: ' : 'Reading: ') + state.label : '';
        sectionButtons.forEach(function (item) {
          const isOwner = active && state.owner === item.button;
          item.button.setAttribute('aria-pressed', String(isOwner));
          item.button.innerHTML = (isOwner ? STOP_ICON + '<span>Stop</span>' : SPEAKER_ICON + '<span>Listen</span>');
          item.button.setAttribute('aria-label', (isOwner ? 'Stop reading section: ' : 'Listen to section: ') + item.title);
        });
        if (typeof message === 'string') status.textContent = message;
      }
    };

    const controller = createController(ui);
    rateSelect.value = String(controller.getRate());

    function pageBlocks() {
      // Read the main content; on interior pages skip the "sources" footer
      // block, which is mostly link lists.
      const roots = [];
      const hero = document.querySelector('.hero-section, .atlas-toolbar');
      if (hero && !main.contains(hero)) roots.push(hero);
      roots.push(main);
      return collectBlocks(roots, '.site-sources, .cta-section .btn, nav, .listen-ui');
    }

    playButton.addEventListener('click', function () {
      controller.start(pageBlocks(), title, 'page');
      pauseButton.focus();
    });
    function togglePause() {
      if (controller.state.paused) controller.resume(); else controller.pause();
    }
    pauseButton.addEventListener('click', togglePause);
    dockPause.addEventListener('click', togglePause);
    // The stop controls disappear once playback ends, so move focus to the
    // control that started playback to avoid dropping focus to <body>.
    function stopAndRefocus() {
      const owner = controller.state.owner;
      controller.stop();
      const target = owner && owner !== 'page' && document.contains(owner) ? owner : playButton;
      target.focus();
    }
    stopButton.addEventListener('click', stopAndRefocus);
    dockStop.addEventListener('click', stopAndRefocus);
    rateSelect.addEventListener('change', function () {
      controller.setRate(Number(rateSelect.value));
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && controller.state.playing && !event.defaultPrevented) {
        if (document.querySelector('.offcanvas.show, .dropdown-menu.show, .navbar-collapse.show')) return;
        controller.stop();
        status.textContent = 'Stopped.';
      }
    });

    // Place the bar after the hero/toolbar, else at the top of the content.
    const hero = document.querySelector('.hero-section, .atlas-toolbar');
    if (hero && hero.parentElement) {
      hero.insertAdjacentElement('afterend', bar);
    } else {
      const titleBlock = document.querySelector('#title-block-header');
      if (titleBlock) titleBlock.insertAdjacentElement('afterend', bar);
      else main.insertAdjacentElement('afterbegin', bar);
    }

    // Section ("module") buttons -----------------------------------------
    main.querySelectorAll('h2').forEach(function (heading) {
      if (heading.closest('.hero-section, .cta-section, .site-sources, .listen-ui, [hidden], .reveal')) return;
      const headingTitle = cleanText(textOf(heading));
      if (!headingTitle) return;
      const button = makeButton('listen-section-btn listen-ui', SPEAKER_ICON + '<span>Listen</span>', 'Listen to section: ' + headingTitle);
      button.setAttribute('aria-pressed', 'false');
      button.addEventListener('click', function () {
        if (controller.state.playing && controller.state.owner === button) {
          controller.stop();
          return;
        }
        const blocks = collectBlocks(sectionRoots(heading), '.listen-ui');
        controller.start(blocks, headingTitle, button);
      });
      heading.insertAdjacentElement('afterend', button);
      sectionButtons.push({ button: button, title: headingTitle });
    });
  }

  /* ------------------------------------------------------------------ */
  /* Back to top                                                         */
  /* ------------------------------------------------------------------ */

  function setupBackToTop() {
    if (document.querySelector('.reveal')) return;
    const button = makeButton('back-to-top', '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 5.5 4.8 12.7l1.4 1.4 4.8-4.8V19h2V9.3l4.8 4.8 1.4-1.4z"/></svg><span class="visually-hidden">Back to top</span>');
    button.hidden = true;
    document.body.appendChild(button);

    let ticking = false;
    function update() {
      ticking = false;
      const threshold = (window.innerHeight || 800) * 1.5;
      button.hidden = window.scrollY < threshold;
    }
    window.addEventListener('scroll', function () {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(update);
      }
    }, { passive: true });

    button.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      const target = document.querySelector('#quarto-header a.navbar-brand, .navbar-brand') || document.querySelector('h1');
      if (target) {
        if (!target.matches('a, button, [tabindex]')) target.setAttribute('tabindex', '-1');
        target.focus({ preventScroll: true });
      }
    });
    update();
  }

  /* ------------------------------------------------------------------ */
  /* Pause decorative animations when not visible                        */
  /* ------------------------------------------------------------------ */

  function setupAnimationPausing() {
    const heroes = document.querySelectorAll('.hero-section, .atlas-toolbar');
    if (!heroes.length || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        entry.target.classList.toggle('is-offscreen', !entry.isIntersecting);
      });
    });
    heroes.forEach(function (hero) { observer.observe(hero); });
    document.addEventListener('visibilitychange', function () {
      document.documentElement.toggleAttribute('data-page-hidden', document.hidden);
    });
  }

  ready(function () {
    setupListen();
    setupBackToTop();
    setupAnimationPausing();
  });
})();
