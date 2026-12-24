/* Aron LI — Python • Web. Интерактив без внешних библиотек. */
(function () {
  'use strict';

  var html = document.documentElement;
  var reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  var fineQuery = window.matchMedia('(hover: hover) and (pointer: fine)');

  function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function $(selector, root) { return (root || document).querySelector(selector); }
  function $$(selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); }
  function scrollToSelector(selector) {
    var target = $(selector);
    if (!target) return;
    target.scrollIntoView({ behavior: reduceQuery.matches ? 'auto' : 'smooth', block: 'start' });
  }

  var currentYear = String(new Date().getFullYear());
  var yearEl = $('#year');
  var heroYearEl = $('#heroYear');
  if (yearEl) yearEl.textContent = currentYear;
  if (heroYearEl) heroYearEl.textContent = currentYear;

  /* ======================================================================
     Шапка, прогресс скролла, мобильное меню
     ====================================================================== */

  var header = $('#siteHeader');
  var menuToggle = $('#menuToggle');
  var mobileMenu = $('#mobileMenu');
  var menuOpen = false;
  var lastFocused = null;

  function setMenu(open) {
    if (!menuToggle || !mobileMenu) return;
    menuOpen = open;
    menuToggle.setAttribute('aria-expanded', String(open));
    var label = $('.menu-toggle__label', menuToggle);
    if (label) label.textContent = open ? 'Закрыть' : 'Меню';
    document.body.classList.toggle('menu-open', open);

    if (open) {
      lastFocused = document.activeElement;
      mobileMenu.hidden = false;
      window.requestAnimationFrame(function () { mobileMenu.classList.add('is-open'); });
      var firstLink = $('a', mobileMenu);
      if (firstLink) firstLink.focus({ preventScroll: true });
    } else {
      mobileMenu.classList.remove('is-open');
      if (reduceQuery.matches) {
        mobileMenu.hidden = true;
      } else {
        window.setTimeout(function () { if (!menuOpen) mobileMenu.hidden = true; }, 360);
      }
      if (lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus({ preventScroll: true });
    }
  }

  if (menuToggle && mobileMenu) {
    menuToggle.addEventListener('click', function () { setMenu(!menuOpen); });
    document.addEventListener('click', function (event) {
      if (!menuOpen) return;
      var link = event.target.closest ? event.target.closest('a[href^="#"]') : null;
      if (link) setMenu(false);
    });
    document.addEventListener('keydown', function (event) {
      if (!menuOpen) return;
      if (event.key === 'Escape') { setMenu(false); return; }
      if (event.key !== 'Tab') return;
      var focusables = [menuToggle].concat($$('a[href], button:not([disabled])', mobileMenu)).filter(function (el) {
        return el.offsetParent !== null;
      });
      if (!focusables.length) return;
      var first = focusables[0];
      var last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
  }

  /* ======================================================================
     Hero: видео, свет, параллакс, скорость, ripple, Canvas-резерв
     ====================================================================== */

  var hero = $('#top');
  var heroViewport = $('#heroViewport');
  var video = $('#heroVideo');
  var miniVideo = $('#miniVideo');
  var videoToggle = $('#videoToggle');
  var videoToggleLabel = $('#videoToggleLabel');
  var rateReadout = $('#rateReadout');
  var ripple = $('#heroRipple');
  var videoStatus = $('#videoStatus');
  var heroCanvas = $('#heroCanvas');
  var canvasCtx = heroCanvas && heroCanvas.getContext ? heroCanvas.getContext('2d') : null;

  var state = {
    fallback: false,
    ready: false,
    heroVisible: true,
    hover: false,
    targetX: 0,
    targetY: 0,
    curX: 0,
    curY: 0,
    targetRate: 1,
    curRate: 1,
    lastPointerTime: 0,
    lastMoveTime: 0,
    lastX: null,
    lastY: null
  };

  function formatRate(rate) {
    return rate.toFixed(2).replace('.', ',') + '×';
  }

  function announce(message) {
    if (videoStatus) videoStatus.textContent = message;
  }

  function updateToggleUI() {
    if (!videoToggle || !videoToggleLabel) return;
    var loading = !state.ready && !state.fallback;
    videoToggle.disabled = loading;
    videoToggle.dataset.state = loading ? 'loading' : 'playing';
    if (loading) {
      videoToggleLabel.textContent = 'Загрузка';
      videoToggle.setAttribute('aria-label', 'Фоновое видео загружается');
    } else {
      // Кнопка больше не ставит видео на паузу: фон должен играть постоянно.
      // Она перезапускает ролик (или Canvas-фон) с начала.
      videoToggleLabel.textContent = 'Заново';
      videoToggle.setAttribute('aria-label', state.fallback ? 'Перезапустить анимированный фон' : 'Перезапустить фоновое видео');
    }
    if (rateReadout) {
      rateReadout.textContent = state.fallback ? 'фон' : (loading ? '…' : formatRate(state.curRate));
    }
  }

  function syncMini() {
    if (!miniVideo || state.fallback) return;
    var collapsed = header && header.classList.contains('is-collapsed');
    var shouldPlay = collapsed && state.ready && video && !video.paused && !video.ended;
    if (shouldPlay) {
      try {
        if (Math.abs(miniVideo.currentTime - video.currentTime) > 0.25) miniVideo.currentTime = video.currentTime;
      } catch (err) { /* метаданные ещё не готовы */ }
      miniVideo.playbackRate = clamp(state.curRate, 0.55, 1.45);
      var promise = miniVideo.play();
      if (promise && promise.catch) promise.catch(function () {});
    } else if (!miniVideo.paused) {
      miniVideo.pause();
    }
  }

  /* ---------- Canvas-резерв в той же палитре ---------- */

  var fallbackRaf = 0;
  var fallbackParticles = [];
  (function seedParticles() {
    var seed = 17;
    function rand() {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    for (var i = 0; i < 64; i += 1) {
      fallbackParticles.push({
        x: rand(), y: rand(),
        r: 0.8 + rand() * 2.2,
        a: 0.18 + rand() * 0.55,
        phase: rand() * Math.PI * 2,
        speed: 0.25 + rand() * 0.6,
        warm: rand() > 0.55
      });
    }
  })();

  function sizeFallbackCanvas() {
    if (!heroCanvas) return;
    var rect = heroCanvas.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    var w = Math.max(640, Math.min(1600, Math.round((rect.width || window.innerWidth) * dpr)));
    var h = Math.max(360, Math.min(1000, Math.round((rect.height || window.innerHeight) * dpr)));
    if (heroCanvas.width !== w || heroCanvas.height !== h) {
      heroCanvas.width = w;
      heroCanvas.height = h;
    }
  }

  function drawGlow(ctx, x, y, radius, inner, outer) {
    var gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, inner);
    gradient.addColorStop(1, outer);
    ctx.fillStyle = gradient;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  function drawFallback(t) {
    if (!canvasCtx || !heroCanvas) return;
    var ctx = canvasCtx;
    var w = heroCanvas.width;
    var h = heroCanvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, w, h);

    var bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#050506');
    bg.addColorStop(0.55, '#090A11');
    bg.addColorStop(1, '#050506');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.globalCompositeOperation = 'screen';
    drawGlow(ctx, w * (0.24 + 0.08 * Math.sin(t * 0.35)), h * (0.32 + 0.06 * Math.cos(t * 0.27)), w * 0.42, 'rgba(76,111,255,0.30)', 'rgba(76,111,255,0)');
    drawGlow(ctx, w * (0.78 + 0.07 * Math.cos(t * 0.30)), h * (0.64 + 0.07 * Math.sin(t * 0.24)), w * 0.38, 'rgba(197,139,92,0.24)', 'rgba(197,139,92,0)');
    drawGlow(ctx, w * (0.52 + 0.12 * Math.sin(t * 0.18 + 1.2)), h * 0.48, w * 0.26, 'rgba(236,234,227,0.08)', 'rgba(236,234,227,0)');

    // Светящиеся ленты: широкое размытое свечение + тонкое ядро.
    for (var k = 0; k < 5; k += 1) {
      var p = t * 0.26 + k * 1.37;
      var baseY = h * (0.24 + k * 0.125);
      var lift = h * (0.11 + 0.045 * (k % 2));
      var s1 = Math.sin(p);
      var c1 = Math.cos(p * 0.8 + k);
      var s2 = Math.sin(p * 1.2 + 1.1);
      var x0 = -w * 0.08;
      var x3 = w * 1.08;
      var y0 = baseY + h * 0.08 * Math.sin(p + 0.8);
      var y3 = baseY + h * 0.13 * c1;
      var c1x = w * 0.30;
      var c1y = baseY - lift * s1;
      var c2x = w * 0.68;
      var c2y = baseY + lift * s2 + h * 0.06;

      var warm = (Math.sin(t * 0.24 + k * 1.9) + 1) / 2;
      var grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, 'rgba(236,234,227,0)');
      grad.addColorStop(0.18, k % 2 === 0
        ? 'rgba(76,111,255,' + (0.30 + 0.26 * (1 - warm)).toFixed(3) + ')'
        : 'rgba(197,139,92,' + (0.26 + 0.24 * warm).toFixed(3) + ')');
      grad.addColorStop(0.50, 'rgba(236,234,227,0.36)');
      grad.addColorStop(0.80, k % 2 === 0
        ? 'rgba(197,139,92,' + (0.18 + 0.16 * warm).toFixed(3) + ')'
        : 'rgba(76,111,255,' + (0.22 + 0.14 * (1 - warm)).toFixed(3) + ')');
      grad.addColorStop(1, 'rgba(236,234,227,0)');

      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = grad;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.bezierCurveTo(c1x, c1y, c2x, c2y, x3, y3);
      ctx.filter = 'blur(' + Math.round(10 + w * 0.006) + 'px)';
      ctx.globalAlpha = 0.62;
      ctx.lineWidth = Math.max(4, w * 0.009);
      ctx.stroke();
      ctx.filter = 'none';
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = Math.max(1.1, w * 0.0017);
      ctx.stroke();
      ctx.restore();
    }

    // Пыль и боке.
    for (var i = 0; i < fallbackParticles.length; i += 1) {
      var particle = fallbackParticles[i];
      var px = (particle.x + 0.025 * Math.sin(t * particle.speed + particle.phase)) * w;
      var py = (particle.y + 0.018 * Math.cos(t * particle.speed * 0.8 + particle.phase * 1.4)) * h;
      var twinkle = 0.55 + 0.45 * Math.sin(t * particle.speed * 1.6 + particle.phase);
      var size = particle.r * Math.max(1, w / 900);
      var colour = particle.warm ? '197,139,92' : '150,170,255';
      var alpha = particle.a * twinkle;
      var glow = ctx.createRadialGradient(px, py, 0, px, py, size * 5);
      glow.addColorStop(0, 'rgba(236,234,227,' + (alpha * 0.95).toFixed(3) + ')');
      glow.addColorStop(0.24, 'rgba(' + colour + ',' + (alpha * 0.72).toFixed(3) + ')');
      glow.addColorStop(1, 'rgba(' + colour + ',0)');
      ctx.fillStyle = glow;
      ctx.fillRect(px - size * 5, py - size * 5, size * 10, size * 10);
    }

    // Виньетка.
    ctx.globalCompositeOperation = 'source-over';
    var vignette = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.2, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    vignette.addColorStop(0, 'rgba(5,5,6,0)');
    vignette.addColorStop(1, 'rgba(5,5,6,0.72)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
  }

  var fallbackStart = 0;

  function stopFallbackLoop() {
    if (fallbackRaf) { window.cancelAnimationFrame(fallbackRaf); fallbackRaf = 0; }
  }

  function fallbackTime(now) {
    return ((now - fallbackStart) / 1000) * 0.8 + 2.2;
  }

  function startFallbackLoop() {
    if (!state.fallback || fallbackRaf) return;
    function step(now) {
      if (!state.fallback || !state.heroVisible || document.hidden) {
        fallbackRaf = 0;
        return;
      }
      drawFallback(fallbackTime(now));
      fallbackRaf = window.requestAnimationFrame(step);
    }
    fallbackRaf = window.requestAnimationFrame(step);
  }

  function initFallbackCanvas() {
    if (!heroCanvas || !canvasCtx) return;
    stopFallbackLoop();
    sizeFallbackCanvas();
    fallbackStart = performance.now();
    drawFallback(fallbackTime(fallbackStart));
    startFallbackLoop();
  }

  function restartFallback() {
    fallbackStart = performance.now();
    sizeFallbackCanvas();
    drawFallback(fallbackTime(fallbackStart));
    if (!fallbackRaf) startFallbackLoop();
  }

  function activateFallback(message) {
    if (state.fallback) return;
    state.fallback = true;
    state.ready = true;
    if (hero) hero.classList.add('is-fallback');
    document.body.classList.add('video-fallback');
    if (video) { try { video.pause(); } catch (err) { /* noop */ } }
    initFallbackCanvas();
    updateToggleUI();
    syncMini();
    if (message) announce(message);
  }

  /* ---------- Основное видео ---------- */

  function attemptPlay() {
    if (!video || state.fallback) return;
    // Фон всегда без звука и всегда зациклен — это анимация, а не ролик с управлением.
    video.muted = true;
    video.defaultMuted = true;
    video.loop = true;
    var promise = video.play();
    if (promise && typeof promise.then === 'function') {
      promise.then(function () {
        updateToggleUI();
      }).catch(function () {
        // Автозапуск мог быть заблокирован политикой браузера.
        // Watchdog и первое действие пользователя повторят попытку.
        updateToggleUI();
      });
    } else {
      updateToggleUI();
    }
  }

  function onVideoReady() {
    if (state.ready || state.fallback) return;
    state.ready = true;
    if (hero) hero.classList.add('is-ready');
    updateToggleUI();
    // Запускаем сразу и независимо от prefers-reduced-motion:
    // по требованию видео должно играть при каждом заходе на сайт.
    attemptPlay();
  }

  if (video) {
    video.muted = true;
    video.defaultMuted = true;
    video.loop = true;
    video.autoplay = true;
    video.addEventListener('loadeddata', onVideoReady);
    video.addEventListener('canplay', onVideoReady);
    video.addEventListener('canplaythrough', onVideoReady);
    video.addEventListener('play', function () { updateToggleUI(); syncMini(); });
    video.addEventListener('pause', function () {
      updateToggleUI();
      // Единственная допустимая пауза — скрытая вкладка или переключение на Canvas.
      // Во всех остальных случаях сразу возвращаем воспроизведение.
      if (!state.fallback && state.ready && !document.hidden) {
        window.setTimeout(function () {
          if (!state.fallback && video && video.paused && !document.hidden) attemptPlay();
        }, 80);
      }
      syncMini();
    });
    video.addEventListener('ended', function () {
      if (state.fallback) return;
      try { video.currentTime = 0; } catch (err) { /* noop */ }
      attemptPlay();
    });
    video.addEventListener('error', function () {
      activateFallback('Видео не загрузилось — включён анимированный фон.');
    }, true);
    var sourceEl = video.querySelector('source');
    if (sourceEl) {
      sourceEl.addEventListener('error', function () {
        activateFallback('Видео не загрузилось — включён анимированный фон.');
      });
    }
    if (video.readyState >= 2) onVideoReady();
    window.setTimeout(function () {
      if (!state.ready && !state.fallback) {
        if (video.readyState >= 2) onVideoReady();
        else activateFallback('Видео не загрузилось вовремя — включён анимированный фон.');
      }
    }, 8000);

    // Если браузер всё же заблокировал автозапуск, запускаем с первого действия пользователя.
    ['pointerdown', 'touchstart', 'keydown', 'wheel'].forEach(function (eventName) {
      window.addEventListener(eventName, function () {
        if (!state.fallback && state.ready && video && (video.paused || video.ended)) attemptPlay();
      }, { passive: true });
    });

    // Сторож: раз в секунду проверяет, что видео действительно играет.
    window.setInterval(function () {
      if (state.fallback || !state.ready || document.hidden || !video) return;
      if (video.paused || video.ended) attemptPlay();
    }, 1000);
  }

  if (videoToggle) {
    videoToggle.addEventListener('click', function (event) {
      event.stopPropagation();
      if (state.fallback) {
        restartFallback();
        updateToggleUI();
        announce('Анимированный фон перезапущен.');
        return;
      }
      if (!video || !state.ready) return;
      // «Заново» — единственное действие кнопки: пауза больше не предусмотрена.
      state.targetRate = 1;
      state.curRate = 1;
      video.playbackRate = 1;
      try { video.currentTime = 0; } catch (err) { /* noop */ }
      attemptPlay();
      syncMini();
      announce('Фоновое видео перезапущено.');
    });
  }

  /* ---------- Указатель: свет, наклон, скорость ---------- */

  function onHeroMove(event) {
    if (reduceQuery.matches || !hero || !heroViewport) return;
    var now = performance.now();
    var rect = heroViewport.getBoundingClientRect();
    var mx = clamp((event.clientX - rect.left) / rect.width, 0, 1);
    var my = clamp((event.clientY - rect.top) / rect.height, 0, 1);
    state.targetX = (mx - 0.5) * 2;
    state.targetY = (my - 0.5) * 2;
    state.lastPointerTime = now;
    state.hover = true;

    if (state.lastX !== null && now - state.lastMoveTime < 140) {
      var dx = event.clientX - state.lastX;
      var dy = event.clientY - state.lastY;
      var distance = Math.sqrt(dx * dx + dy * dy);
      var dt = Math.max(8, now - state.lastMoveTime);
      var speed = distance / dt;
      var direction = Math.abs(dx) > 0.6 ? (dx > 0 ? 1 : -1) : 1;
      var kick = clamp((speed - 0.12) * 0.27, 0, 0.42) * direction;
      state.targetRate = clamp(1 + kick, 0.58, 1.42);
    }
    state.lastX = event.clientX;
    state.lastY = event.clientY;
    state.lastMoveTime = now;
  }

  if (hero) {
    hero.addEventListener('pointermove', onHeroMove, { passive: true });
    hero.addEventListener('pointerenter', function () { state.hover = true; });
    hero.addEventListener('pointerleave', function () {
      state.hover = false;
      state.lastX = null;
      state.lastY = null;
      state.lastPointerTime = performance.now();
    });
    hero.addEventListener('pointercancel', function () {
      state.hover = false;
      state.lastX = null;
    });
  }

  var lastHeroFrame = performance.now();
  function heroTick(now) {
    var delta = Math.min(64, now - lastHeroFrame);
    lastHeroFrame = now;
    var reduced = reduceQuery.matches;

    if (now - state.lastMoveTime > 150) {
      state.targetRate += (1 - state.targetRate) * Math.min(1, delta / 160);
    }

    if (!reduced && hero) {
      if (!state.hover && now - state.lastPointerTime > 1500) {
        state.targetX = 0.2 * Math.sin(now * 0.00024);
        state.targetY = 0.12 * Math.cos(now * 0.0002);
      }
      var ease = 1 - Math.pow(1 - 0.085, delta / 16.67);
      state.curX = lerp(state.curX, state.targetX, ease);
      state.curY = lerp(state.curY, state.targetY, ease);
      state.curRate = lerp(state.curRate, state.targetRate, Math.min(1, delta / 190));
      hero.style.setProperty('--tx', state.curX.toFixed(4));
      hero.style.setProperty('--ty', state.curY.toFixed(4));
      hero.style.setProperty('--glow-x', (50 + state.curX * 45).toFixed(2) + '%');
      hero.style.setProperty('--glow-y', (50 + state.curY * 39).toFixed(2) + '%');

      if (!state.fallback && state.ready && video && !video.paused) {
        var rate = clamp(state.curRate, 0.55, 1.45);
        video.playbackRate = rate;
        if (miniVideo && !miniVideo.paused) miniVideo.playbackRate = rate;
        if (rateReadout) rateReadout.textContent = formatRate(rate);
      }
    }
    window.requestAnimationFrame(heroTick);
  }
  window.requestAnimationFrame(heroTick);

  /* ---------- Ripple-переход ---------- */

  var rippleBusy = false;
  var scrollRippleShown = false;

  function triggerRipple(clientX, clientY, options) {
    options = options || {};
    if (!ripple || !heroViewport) {
      if (options.scrollTo) scrollToSelector(options.scrollTo);
      return;
    }
    if (reduceQuery.matches) {
      if (options.scrollTo) scrollToSelector(options.scrollTo);
      return;
    }
    if (rippleBusy || typeof ripple.animate !== 'function') {
      if (options.scrollTo) scrollToSelector(options.scrollTo);
      return;
    }
    rippleBusy = true;
    var rect = heroViewport.getBoundingClientRect();
    var x = clamp(clientX - rect.left, 0, rect.width);
    var y = clamp(clientY - rect.top, 0, rect.height);
    var radius = Math.sqrt(Math.max(x, rect.width - x) * Math.max(x, rect.width - x) + Math.max(y, rect.height - y) * Math.max(y, rect.height - y)) * 1.08;
    var soft = Boolean(options.soft);
    ripple.style.background = 'radial-gradient(circle at ' + x + 'px ' + y + 'px, rgba(236,234,227,0.94) 0%, rgba(76,111,255,0.74) 16%, rgba(197,139,92,0.4) 36%, rgba(5,5,6,0) 66%)';

    var animation = ripple.animate([
      { clipPath: 'circle(0px at ' + x + 'px ' + y + 'px)', opacity: 0 },
      { opacity: soft ? 0.42 : 0.96, offset: 0.2 },
      { clipPath: 'circle(' + radius.toFixed(1) + 'px at ' + x + 'px ' + y + 'px)', opacity: 0 }
    ], {
      duration: soft ? 1000 : 800,
      easing: 'cubic-bezier(0.22, 0.8, 0.24, 1)',
      fill: 'forwards'
    });

    if (options.scrollTo) {
      window.setTimeout(function () { scrollToSelector(options.scrollTo); }, soft ? 160 : 360);
    }

    var finish = function () {
      rippleBusy = false;
      try { animation.cancel(); } catch (err) { /* noop */ }
    };
    animation.addEventListener('finish', finish, { once: true });
    animation.addEventListener('cancel', function () { rippleBusy = false; }, { once: true });
  }

  if (hero) {
    hero.addEventListener('click', function (event) {
      var interactive = event.target.closest ? event.target.closest('a, button, input, textarea, select, label, [role="button"]') : null;
      if (interactive) return;
      var selection = window.getSelection ? String(window.getSelection()) : '';
      if (selection.length > 0) return;
      triggerRipple(event.clientX, event.clientY, { scrollTo: '#services' });
    });
  }

  function maybeScrollRipple() {
    // Пассивный wheel-слушатель может сработать уже после первого шага прокрутки,
    // поэтому не требуем scrollY === 0 — достаточно, пока hero ещё занимает экран.
    if (scrollRippleShown || reduceQuery.matches || window.scrollY > window.innerHeight * 0.35) return;
    scrollRippleShown = true;
    triggerRipple(window.innerWidth * 0.5, window.innerHeight * 0.97, { soft: true });
  }
  window.addEventListener('wheel', function (event) { if (event.deltaY > 4) maybeScrollRipple(); }, { passive: true });
  window.addEventListener('touchmove', function () { maybeScrollRipple(); }, { passive: true });

  /* ---------- Сворачивание hero и прогресс страницы ---------- */

  var scrollTicking = false;

  // Страховка к IntersectionObserver: блоки в зоне видимости проявляются и при
  // программном скролле, и в фоновой вкладке, где наблюдатель может не сработать.
  function revealInViewport() {
    if (reduceQuery.matches) return;
    var vh = window.innerHeight || html.clientHeight;
    $$('[data-reveal]:not(.is-visible)').forEach(function (el) {
      var rect = el.getBoundingClientRect();
      if (rect.top < vh * 0.94 && rect.bottom > 0) el.classList.add('is-visible');
    });
  }

  function updateScrollState() {
    scrollTicking = false;
    revealInViewport();
    if (!hero || !heroViewport || !header) return;
    var y = window.scrollY || window.pageYOffset || 0;
    var vh = window.innerHeight || html.clientHeight;
    var heroHeight = Math.max(heroViewport.offsetHeight, 1);
    var progress = clamp(y / (heroHeight * 0.82), 0, 1);

    if (!reduceQuery.matches) hero.style.setProperty('--hero-progress', progress.toFixed(4));

    header.classList.toggle('is-scrolled', y > 24);
    var collapsed = y > Math.min(heroHeight * 0.66, vh * 0.78);
    header.classList.toggle('is-collapsed', collapsed);
    hero.classList.toggle('is-collapsed', progress > 0.86);

    var maxScroll = html.scrollHeight - vh;
    html.style.setProperty('--scroll-progress', maxScroll > 0 ? clamp(y / maxScroll, 0, 1).toFixed(4) : '0');

    syncMini();
  }

  function requestScrollUpdate() {
    if (scrollTicking) return;
    scrollTicking = true;
    window.requestAnimationFrame(updateScrollState);
  }
  window.addEventListener('scroll', requestScrollUpdate, { passive: true });
  window.addEventListener('resize', requestScrollUpdate, { passive: true });

  if ('IntersectionObserver' in window && heroViewport) {
    var heroObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        state.heroVisible = entry.isIntersecting;
        if (state.fallback) {
          if (state.heroVisible && !document.hidden) startFallbackLoop();
          else if (!state.heroVisible) stopFallbackLoop();
        }
      });
    }, { threshold: 0.02 });
    heroObserver.observe(heroViewport);
  }

  document.addEventListener('visibilitychange', function () {
    if (state.fallback) {
      if (!document.hidden && state.heroVisible) startFallbackLoop();
      else if (document.hidden) stopFallbackLoop();
    } else if (!document.hidden && state.ready && video && (video.paused || video.ended)) {
      // Браузер мог поставить видео на паузу в фоновой вкладке — сразу возвращаем воспроизведение.
      attemptPlay();
    }
    if (!document.hidden) syncMini();
  });

  window.addEventListener('focus', function () {
    if (!state.fallback && state.ready && video && video.paused) attemptPlay();
  });

  window.addEventListener('pageshow', function () {
    if (!state.fallback && state.ready && video && video.paused) attemptPlay();
    if (state.fallback && state.heroVisible && !document.hidden) startFallbackLoop();
  });

  /* ---------- Смена prefers-reduced-motion на лету ---------- */

  function onReduceChange() {
    var reduced = reduceQuery.matches;
    state.targetX = 0;
    state.targetY = 0;
    state.curX = 0;
    state.curY = 0;
    state.targetRate = 1;
    state.curRate = 1;
    if (reduced) {
      $$('[data-reveal]').forEach(function (el) { el.classList.add('is-visible'); });
    }
    // Видео и Canvas-фон не останавливаем при reduced motion:
    // по требованию заказчика фон должен играть всегда.
    if (state.fallback) {
      if (state.heroVisible && !document.hidden) startFallbackLoop();
    } else if (state.ready && video && video.paused) {
      attemptPlay();
    }
    if (hero) {
      hero.style.setProperty('--tx', '0');
      hero.style.setProperty('--ty', '0');
      hero.style.setProperty('--glow-x', '50%');
      hero.style.setProperty('--glow-y', '50%');
    }
    updateToggleUI();
    requestScrollUpdate();
    if (state.ready) initReveal();
  }
  if (typeof reduceQuery.addEventListener === 'function') reduceQuery.addEventListener('change', onReduceChange);
  else if (typeof reduceQuery.addListener === 'function') reduceQuery.addListener(onReduceChange);

  /* ======================================================================
     Появление секций и подсветка активного пункта меню
     ====================================================================== */

  var revealObserver = null;

  function initReveal() {
    var items = $$('[data-reveal]');
    if (!items.length) return;
    if (!('IntersectionObserver' in window) || reduceQuery.matches) {
      items.forEach(function (el) { el.classList.add('is-visible'); });
      return;
    }
    if (revealObserver) revealObserver.disconnect();
    revealObserver = new IntersectionObserver(function (entries, observer) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -6% 0px' });
    items.forEach(function (el) {
      if (!el.classList.contains('is-visible')) revealObserver.observe(el);
    });
  }

  var navLinks = $$('.nav a[href^="#"], .mobile-menu__nav a[href^="#"]');
  var spySections = ['services', 'projects', 'stack', 'about', 'contact'].map(function (id) { return document.getElementById(id); }).filter(Boolean);
  if ('IntersectionObserver' in window && spySections.length) {
    var spy = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        navLinks.forEach(function (link) {
          if (link.getAttribute('href') === '#' + entry.target.id) link.setAttribute('aria-current', 'location');
          else link.removeAttribute('aria-current');
        });
      });
    }, { rootMargin: '-42% 0px -52% 0px', threshold: 0 });
    spySections.forEach(function (section) { spy.observe(section); });
  }

  /* ======================================================================
     Курсор-подсветка
     ====================================================================== */

  var cursorGlow = $('#cursorGlow');
  if (cursorGlow && fineQuery.matches) {
    html.classList.add('has-fine-pointer');

    function moveGlow(event) {
      if (event.pointerType && event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
      // Подсветка ставится точно в координаты указателя — без догоняющей инерции.
      cursorGlow.style.transform = 'translate3d(' + event.clientX + 'px,' + event.clientY + 'px,0)';
      html.classList.add('cursor-on');
    }

    window.addEventListener('pointermove', moveGlow, { passive: true });
    if ('onpointerrawupdate' in window) window.addEventListener('pointerrawupdate', moveGlow, { passive: true });
    html.addEventListener('mouseleave', function () { html.classList.remove('cursor-on'); });
    document.addEventListener('pointerover', function (event) {
      var active = event.target.closest ? event.target.closest('a, button, textarea, input, .case__visual, .chip') : null;
      cursorGlow.classList.toggle('is-active', Boolean(active));
    });
  }

  /* ======================================================================
     Наклон макетов проектов
     ====================================================================== */

  $$('[data-tilt]').forEach(function (visual) {
    function onMove(event) {
      if (reduceQuery.matches || event.pointerType === 'touch') return;
      var rect = visual.getBoundingClientRect();
      var x = clamp((event.clientX - rect.left) / rect.width, 0, 1);
      var y = clamp((event.clientY - rect.top) / rect.height, 0, 1);
      visual.style.setProperty('--vx', (x * 100).toFixed(1) + '%');
      visual.style.setProperty('--vy', (y * 100).toFixed(1) + '%');
      visual.style.setProperty('--rx', ((x - 0.5) * 2).toFixed(3));
      visual.style.setProperty('--ry', ((y - 0.5) * 2).toFixed(3));
    }
    function reset() {
      visual.style.setProperty('--rx', '0');
      visual.style.setProperty('--ry', '0');
      visual.style.setProperty('--vx', '50%');
      visual.style.setProperty('--vy', '50%');
    }
    visual.addEventListener('pointermove', onMove, { passive: true });
    visual.addEventListener('pointerleave', reset, { passive: true });
    visual.addEventListener('pointercancel', reset, { passive: true });
  });

  /* ======================================================================
     Контактный брифинг: выбор темы, копирование, письмо
     ====================================================================== */

  var briefForm = $('#briefForm');
  var briefText = $('#briefText');
  var briefChips = $$('.chip', briefForm || document);
  var briefCount = $('#briefCount');
  var briefStatus = $('#briefStatus');
  var emailBrief = $('#emailBrief');
  var activeTopic = '';

  var serviceToTopic = {
    'Сайты и лендинги': 'Сайт или лендинг',
    'Веб-приложения': 'Веб-приложение',
    'Telegram-боты': 'Telegram-бот',
    'Автоматизация': 'Автоматизация',
    'Парсинг данных': 'Парсинг данных',
    'API и интеграции': 'API и интеграции'
  };

  function setBriefStatus(message, isError) {
    if (!briefStatus) return;
    briefStatus.textContent = message || '';
    briefStatus.classList.toggle('is-error', Boolean(isError));
  }

  function composeBrief() {
    var topic = activeTopic || 'обсуждение проекта';
    var details = briefText ? briefText.value.trim() : '';
    var text = 'Здравствуйте!\n\nЗадача: ' + topic + '.';
    if (details) text += '\n\n' + details;
    text += '\n\nГотов(а) обсудить детали и сроки.';
    return text;
  }

  function updateBriefLinks() {
    if (!emailBrief) return;
    var subject = 'Задача: ' + (activeTopic || 'обсуждение проекта');
    emailBrief.href = 'mailto:aronnman1345@gmail.com?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(composeBrief());
  }

  function selectTopic(topic, sayIt) {
    activeTopic = topic || '';
    briefChips.forEach(function (chip) {
      chip.setAttribute('aria-pressed', String(chip.dataset.topic === activeTopic));
    });
    updateBriefLinks();
    if (sayIt && activeTopic) setBriefStatus('Тема выбрана: ' + activeTopic + '. Опишите задачу в пару строк.');
  }

  briefChips.forEach(function (chip) {
    chip.addEventListener('click', function () { selectTopic(chip.dataset.topic, true); });
  });

  if (briefText) {
    var maxLength = Number(briefText.getAttribute('maxlength')) || 600;
    briefText.addEventListener('input', function () {
      if (briefCount) briefCount.textContent = briefText.value.length + ' / ' + maxLength;
      updateBriefLinks();
      if (briefStatus && briefStatus.textContent) setBriefStatus('');
    });
  }

  function legacyCopy(text) {
    try {
      var helper = document.createElement('textarea');
      helper.value = text;
      helper.setAttribute('readonly', '');
      helper.style.position = 'fixed';
      helper.style.top = '0';
      helper.style.left = '-9999px';
      helper.style.opacity = '0';
      document.body.appendChild(helper);
      helper.focus();
      helper.select();
      helper.setSelectionRange(0, helper.value.length);
      var ok = document.execCommand('copy');
      document.body.removeChild(helper);
      return ok;
    } catch (err) {
      return false;
    }
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }

  if (briefForm) {
    briefForm.addEventListener('submit', function (event) {
      event.preventDefault();
      var button = $('#copyBrief');
      var label = button ? $('span', button) : null;
      var initial = label ? label.textContent : '';
      copyText(composeBrief()).then(function (ok) {
        if (ok) {
          setBriefStatus('Сообщение скопировано. Вставьте его в письмо или другой канал связи.');
          if (label) {
            label.textContent = 'Скопировано';
            window.setTimeout(function () { label.textContent = initial; }, 2400);
          }
        } else {
          setBriefStatus('Не удалось скопировать автоматически. Выделите текст в поле и скопируйте вручную.', true);
        }
      });
    });
  }

  if (emailBrief) {
    emailBrief.addEventListener('click', updateBriefLinks);
  }

  $$('[data-service-link]').forEach(function (link) {
    link.addEventListener('click', function (event) {
      event.preventDefault();
      var topic = serviceToTopic[link.dataset.serviceLink] || '';
      selectTopic(topic, false);
      if (topic) setBriefStatus('Тема выбрана: ' + topic + '. Опишите задачу в пару строк.');
      scrollToSelector('#contact');
      window.setTimeout(function () {
        if (fineQuery.matches && briefText) briefText.focus({ preventScroll: true });
      }, reduceQuery.matches ? 0 : 720);
    });
  });

  /* ======================================================================
     Старт
     ====================================================================== */

  selectTopic('', false);
  updateBriefLinks();
  updateToggleUI();
  requestScrollUpdate();
  initReveal();
  if (window.requestAnimationFrame) window.requestAnimationFrame(updateScrollState);

  // Пересчёт размеров Canvas-резерва при изменении окна.
  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    if (!state.fallback) return;
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(function () {
      sizeFallbackCanvas();
      drawFallback(fallbackTime(performance.now()));
      if (!fallbackRaf) startFallbackLoop();
    }, 160);
  }, { passive: true });
})();
