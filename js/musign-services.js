/* ============================================================
   EXACT musign.net/en Services Horizontal Parallax Controller
   - Card track (.sv-track) advances at uniform card pitch
   - Separate text ribbon (.sv-names) interpolates each word's
     center to viewport center (50vw) -> true ~0.36x–0.5x parallax
   - Per-card scale (0.96..1), --dim (0..0.45), inner img parallax
   - Smooth inertia via wheel, drag/swipe, arrows, keyboard
   ============================================================ */
(function ($) {
  'use strict';

  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function initAmbientParticles(canvas, isActiveFn) {
    if (!canvas || !canvas.getContext) return;
    var prefersReduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    var ctx = canvas.getContext('2d');
    var width = 0;
    var height = 0;
    var dots = [];
    var count = 58;

    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth || window.innerWidth;
      height = canvas.clientHeight || window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function spawn(randomY) {
      return {
        x: Math.random() * (width || window.innerWidth),
        y: randomY ? Math.random() * (height || window.innerHeight) : -8,
        r: Math.random() * 2.2 + 0.7,
        vx: (Math.random() - 0.5) * 0.24,
        vy: Math.random() * 0.36 + 0.14,
        alpha: Math.random() * 0.52 + 0.18
      };
    }

    resize();
    for (var i = 0; i < count; i++) {
      dots.push(spawn(true));
    }

    window.addEventListener('resize', resize);

    function tick() {
      if (isActiveFn() && !document.hidden) {
        ctx.clearRect(0, 0, width, height);
        for (var i = 0; i < dots.length; i++) {
          var d = dots[i];
          d.x += d.vx;
          d.y += d.vy;
          if (d.y > height + 10) {
            dots[i] = spawn(false);
            d = dots[i];
          }
          if (d.x < -10) d.x = width + 10;
          if (d.x > width + 10) d.x = -10;

          ctx.beginPath();
          ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255, 255, 255, ' + d.alpha.toFixed(2) + ')';
          ctx.fill();
        }
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  function initShowcase(stage) {
    if (!stage || stage.getAttribute('data-ms-init') === '1') return null;
    stage.setAttribute('data-ms-init', '1');

    var slideLi = stage.closest('li');
    var track = stage.querySelector('.sv-track');
    var namesEl = stage.querySelector('.sv-names');
    var cards = Array.prototype.slice.call(track.querySelectorAll('.sv-s'));
    var cardImgs = cards.map(function (c) {
      return c.querySelector('img');
    });
    var wordSpans = Array.prototype.slice.call(namesEl.querySelectorAll('span'));
    var captionItems = Array.prototype.slice.call(stage.querySelectorAll('.sv-d > .sv-d-item'));
    var bottomCounter = stage.querySelector('.sv-bottom-counter');
    var ringEl = stage.querySelector('.sv-ring-fg');
    var cursorEl = stage.querySelector('.sv-cursor');
    var canvasEl = stage.querySelector('.sv-particles');

    var total = cards.length;
    if (!total) return null;

    var ringCirc = 2 * Math.PI * 9.5;
    if (ringEl) {
      ringEl.style.strokeDasharray = ringCirc.toFixed(2);
      ringEl.style.strokeDashoffset = ringCirc.toFixed(2);
    }

    // State: fractional slide index `pos` in [0, total - 1]
    var currentPos = 0;
    var targetPos = 0;
    var activeIndex = -1;

    // Measured geometry
    var stageW = window.innerWidth;
    var cardStep = 1; // cardWidth + cardGap
    var wordCenters = []; // each span's center relative to .sv-names origin

    var isDragging = false;
    var dragStartX = 0;
    var dragStartPos = 0;
    var dragMoved = false;
    var dragPointerId = null;
    var pointerCaptured = false;

    function isStageActive() {
      return (
        document.body.classList.contains('ms-active') &&
        (!slideLi || slideLi.classList.contains('selected'))
      );
    }

    function measure() {
      stageW = stage.clientWidth || window.innerWidth;
      if (cards.length > 0) {
        var cw = cards[0].getBoundingClientRect().width;
        // Compensate if cards[0] currently has scale transform
        var computedTransform = window.getComputedStyle(cards[0]).transform;
        var scaleX = 1;
        if (computedTransform && computedTransform !== 'none') {
          var m = computedTransform.match(/matrix\(([^,]+),/);
          if (m && parseFloat(m[1]) > 0.1) scaleX = parseFloat(m[1]);
        }
        var unscaledW = cw / scaleX;
        var styles = window.getComputedStyle(track);
        var gap = parseFloat(styles.columnGap || styles.gap || '0') || 0;
        cardStep = Math.max(1, unscaledW + gap);
      }

      // Measure natural un-transformed centers of each word span inside .sv-names
      wordCenters = wordSpans.map(function (sp) {
        return sp.offsetLeft + sp.offsetWidth / 2;
      });
    }

    function setActive(idx) {
      idx = Math.max(0, Math.min(total - 1, idx));
      if (idx === activeIndex) return;
      activeIndex = idx;

      wordSpans.forEach(function (sp, i) {
        sp.classList.toggle('on', i === idx);
      });
      captionItems.forEach(function (li, i) {
        li.classList.toggle('on', i === idx);
        var prevB = li.querySelector('.sv-prev');
        var nextB = li.querySelector('.sv-next');
        if (prevB) prevB.disabled = i === 0;
        if (nextB) nextB.disabled = i === total - 1;
      });

      if (bottomCounter) {
        bottomCounter.textContent = pad2(idx + 1) + ' / ' + pad2(total);
      }
    }

    function goTo(idx) {
      targetPos = Math.max(0, Math.min(total - 1, idx));
    }

    function openLightboxAt(idx) {
      var card = cards[idx];
      if (!card) return;
      if (!$.fn.magnificPopup) {
        var href = card.getAttribute('data-href');
        if (href) window.open(href, '_blank', 'noopener');
        return;
      }
      var items = cards.map(function (c) {
        var title = c.getAttribute('data-title') || '';
        var desc = c.getAttribute('data-desc') || '';
        return {
          src: c.getAttribute('data-href'),
          title: title && desc ? title + ' — ' + desc : title || desc
        };
      });
      $.magnificPopup.open(
        {
          items: items,
          type: 'image',
          gallery: { enabled: true }
        },
        idx
      );
    }

    function render() {
      // Smooth lerp inertia (matching Lenis/GSAP scrub feel)
      currentPos += (targetPos - currentPos) * 0.085;
      if (Math.abs(targetPos - currentPos) < 0.0005) currentPos = targetPos;

      // 1. Card track uniform pitch shift
      var trackTx = -currentPos * cardStep;
      track.style.transform = 'translate3d(' + trackTx.toFixed(2) + 'px, 0, 0)';

      // 2. Per-card scale, --dim overlay, and inner image parallax
      for (var i = 0; i < total; i++) {
        var delta = i - currentPos; // 0 when centered, -1 on left, +1 on right
        var dist = Math.abs(delta);
        var clamped = Math.min(dist, 1);

        // Scale down slightly when off-center
        var scale = 1 - clamped * 0.04;
        cards[i].style.transform = 'scale(' + scale.toFixed(4) + ')';

        // Dim overlay (--dim up to 0.45 like musign.net)
        cards[i].style.setProperty('--dim', (clamped * 0.45).toFixed(3));

        // Inner image parallax shift (~8% opposite direction)
        if (cardImgs[i]) {
          var imgShift = Math.max(-8, Math.min(8, delta * 8));
          cardImgs[i].style.transform =
            'translate3d(' + imgShift.toFixed(2) + '%, 0, 0) scale(1.16)';
        }
      }

      // 3. EXACT musign.net text ribbon parallax:
      //    Interpolate the center of the active word to viewport center (50vw)!
      if (wordCenters.length === total) {
        var i0 = Math.floor(currentPos);
        var i1 = Math.min(total - 1, i0 + 1);
        var frac = currentPos - i0;
        var activeCenter = wordCenters[i0] + (wordCenters[i1] - wordCenters[i0]) * frac;
        var namesTx = stageW / 2 - activeCenter;
        namesEl.style.transform = 'translate3d(' + namesTx.toFixed(2) + 'px, -50%, 0)';
      }

      // 4. Progress ring
      var progress = total > 1 ? currentPos / (total - 1) : 0;
      if (ringEl) {
        ringEl.style.strokeDashoffset = (ringCirc * (1 - progress)).toFixed(2);
      }

      // 5. Active index update
      setActive(Math.round(currentPos));

      requestAnimationFrame(render);
    }

    // Vertical & horizontal mouse wheel -> smooth continuous parallax scroll
    stage.addEventListener(
      'wheel',
      function (e) {
        if (!isStageActive() || $('.mfp-wrap').length) return;
        var delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
        if (delta === 0) return;
        e.preventDefault();
        // ~720px wheel travel advances 1 full card (smooth, controllable like musign.net)
        targetPos = Math.max(0, Math.min(total - 1, targetPos + delta / 720));
      },
      { passive: false }
    );

    // Drag / Touch swipe (defer setPointerCapture until actual drag so clicks reach cards)
    stage.addEventListener('pointerdown', function (e) {
      if (e.target.closest('.sv-cap') || e.target.closest('button') || e.target.closest('a')) {
        return;
      }
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      isDragging = true;
      dragMoved = false;
      dragStartX = e.clientX;
      dragStartPos = targetPos;
      dragPointerId = e.pointerId;
      pointerCaptured = false;
      stage.classList.add('is-dragging');
    });

    stage.addEventListener('pointermove', function (e) {
      if (cursorEl && e.pointerType === 'mouse') {
        var rect = stage.getBoundingClientRect();
        cursorEl.style.transform =
          'translate3d(' +
          (e.clientX - rect.left).toFixed(1) +
          'px, ' +
          (e.clientY - rect.top).toFixed(1) +
          'px, 0)';
      }
      if (!isDragging) return;
      var dx = e.clientX - dragStartX;
      if (Math.abs(dx) > 6) {
        dragMoved = true;
        if (!pointerCaptured && stage.setPointerCapture && dragPointerId !== null) {
          try {
            stage.setPointerCapture(dragPointerId);
            pointerCaptured = true;
          } catch (err) {}
        }
      }
      if (dragMoved) {
        targetPos = Math.max(
          0,
          Math.min(total - 1, dragStartPos - dx / Math.max(cardStep * 0.65, 220))
        );
      }
    });

    function endDrag() {
      if (!isDragging) return;
      isDragging = false;
      if (pointerCaptured && stage.releasePointerCapture && dragPointerId !== null) {
        try {
          stage.releasePointerCapture(dragPointerId);
        } catch (err) {}
      }
      pointerCaptured = false;
      dragPointerId = null;
      stage.classList.remove('is-dragging');
    }

    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);
    stage.addEventListener('pointerleave', endDrag);

    // Click ANY image card -> open lightbox immediately (and center side cards behind it)
    cards.forEach(function (card, idx) {
      card.addEventListener('click', function () {
        if (dragMoved) return;
        if (idx !== activeIndex) {
          goTo(idx);
        }
        openLightboxAt(idx);
      });
    });

    // Caption controls (prev/next/read more)
    captionItems.forEach(function (li, idx) {
      var prevB = li.querySelector('.sv-prev');
      var nextB = li.querySelector('.sv-next');
      var readMore = li.querySelector('.sv-readmore');
      if (prevB) {
        prevB.addEventListener('click', function (e) {
          e.stopPropagation();
          goTo(idx - 1);
        });
      }
      if (nextB) {
        nextB.addEventListener('click', function (e) {
          e.stopPropagation();
          goTo(idx + 1);
        });
      }
      if (readMore) {
        readMore.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          openLightboxAt(idx);
        });
      }
    });

    // Keyboard Left / Right navigation
    document.addEventListener('keydown', function (e) {
      if (!isStageActive() || $('.mfp-wrap').length) return;
      if (e.key === 'ArrowRight') {
        goTo(Math.round(targetPos) + 1);
      } else if (e.key === 'ArrowLeft') {
        goTo(Math.round(targetPos) - 1);
      }
    });

    var resizeTimer = null;
    window.addEventListener('resize', function () {
      measure();
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(measure, 150);
    });
    if (window.ResizeObserver) {
      new ResizeObserver(measure).observe(stage);
    }

    // Boot
    measure();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(measure);
    }
    setActive(0);
    render();
    initAmbientParticles(canvasEl, isStageActive);

    return {
      slideLi: slideLi,
      measure: measure
    };
  }

  function initAllShowcases() {
    var stages = Array.prototype.slice.call(document.querySelectorAll('.sv-pin'));
    var instances = stages.map(initShowcase).filter(Boolean);

    // Initialize ambient particles on unified dark editorial tabs (Our Team / Contact)
    var editorialPages = Array.prototype.slice.call(document.querySelectorAll('.ms-page'));
    editorialPages.forEach(function (page) {
      var slideLi = page.closest('li');
      var canvasEl = page.querySelector('.sv-particles');
      if (canvasEl) {
        initAmbientParticles(canvasEl, function () {
          return (
            document.body.classList.contains('ms-active') &&
            (!slideLi || slideLi.classList.contains('selected'))
          );
        });
      }
    });

    function syncActiveTheme() {
      var selectedLi = document.querySelector('.cd-hero-slider > li.selected');
      var isUnified = !!(selectedLi && selectedLi.querySelector('.sv-pin, .ms-page'));
      document.body.classList.toggle('ms-active', isUnified || !selectedLi);
      if (isUnified) {
        instances.forEach(function (inst) {
          if (inst.slideLi === selectedLi) {
            setTimeout(inst.measure, 120);
          }
        });
      }
    }

    // Keep unified dark pill navbar synced & close mobile menu reliably without Tether
    $('.cd-slider-nav').on('click', 'a.nav-link', function () {
      var no = String($(this).data('no'));
      var targetContent = document.querySelector('.js-tm-page-content[data-page-no="' + no + '"]');
      var pageType = targetContent ? targetContent.getAttribute('data-page-type') : '';
      var isUnified = pageType === 'showcase' || pageType === 'editorial';
      document.body.classList.toggle('ms-active', isUnified);
      // Run after Bootstrap's handler so collapsed mobile menu closes reliably
      setTimeout(function () {
        $('#tmNavbar').removeClass('in show').css('height', '');
      }, 0);
      if (pageType === 'showcase') {
        instances.forEach(function (inst) {
          setTimeout(inst.measure, 120);
        });
      }
      if (no === '5' && window.google && window.google.maps && window.map) {
        setTimeout(function () {
          window.google.maps.event.trigger(window.map, 'resize');
        }, 250);
      }
    });

    // Re-sync if slide class toggles directly on any slide
    var allSlides = Array.prototype.slice.call(document.querySelectorAll('.cd-hero-slider > li'));
    if (allSlides.length && window.MutationObserver) {
      var observer = new MutationObserver(syncActiveTheme);
      allSlides.forEach(function (li) {
        observer.observe(li, { attributes: true, attributeFilter: ['class'] });
      });
    }

    syncActiveTheme();

    // Re-measure once images/fonts fully finish loading
    $(window).on('load', function () {
      instances.forEach(function (inst) {
        inst.measure();
      });
    });
  }

  $(initAllShowcases);
})(jQuery);
