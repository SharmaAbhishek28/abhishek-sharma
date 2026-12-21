/* The Design loop's case studies: the chapter bar follows you, the films play only on screen, the personas are tabs,
   the final screens scroll themselves under the pointer, and things arrive as you reach them. No library. Everything
   readable is in the HTML; with scripts off or reduced motion the page reads as it is. */
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;

  /* ---------- the chapter bar: the white pill slides to the chapter you are in ---------- */
  const bar = document.querySelector('.wk-chapters');
  if (bar) {
    const links = [...bar.querySelectorAll('a')], pill = bar.querySelector('.wk-pill');
    const secs = links.map((a) => document.querySelector(a.getAttribute('href')));
    const show = (i) => {
      links.forEach((a, k) => a.classList.toggle('is-on', k === i));
      if (i < 0) { pill.style.width = '0px'; return; }
      const a = links[i];
      pill.style.width = a.offsetWidth + 'px';
      pill.style.transform = `translateX(${a.offsetLeft - 5}px)`;
      if (bar.scrollWidth > bar.clientWidth) bar.scrollTo({ left: a.offsetLeft - 40, behavior: reduce ? 'auto' : 'smooth' });
    };
    let cur = -1;
    const pick = () => {
      const y = innerHeight * 0.4;
      let i = -1;
      secs.forEach((s, k) => { if (s && s.getBoundingClientRect().top <= y) i = k; });
      if (i !== cur) { cur = i; show(i); }
    };
    addEventListener('scroll', pick, { passive: true });
    addEventListener('resize', () => { cur = -2; pick(); });
    pick();
  }

  /* ---------- films: load and play only while on screen; with reduced motion they stay as their poster ---------- */
  const vids = [...document.querySelectorAll('.wk-video')];
  if (!reduce && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => es.forEach((en) => {
      const v = en.target;
      if (en.isIntersecting) {
        if (!v.src && v.dataset.src) v.src = v.dataset.src;
        const p = v.play(); if (p && p.catch) p.catch(() => {});
      } else v.pause();
    }), { threshold: 0.15 });
    vids.forEach((v) => io.observe(v));
  }

  /* ---------- personas: tabs, with arrow keys ---------- */
  document.querySelectorAll('.wk-tabs').forEach((list) => {
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    const go = (t, focus) => {
      tabs.forEach((x) => {
        const on = x === t;
        x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1;
        document.getElementById(x.getAttribute('aria-controls')).hidden = !on;
      });
      if (focus) t.focus();
    };
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => go(t));
      t.addEventListener('keydown', (e) => {
        const k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (k) { e.preventDefault(); go(tabs[(i + k + tabs.length) % tabs.length], true); }
      });
    });
  });

  /* ---------- the final screens: point at one and it scrolls to the bottom at reading pace; leave and it returns ---------- */
  document.querySelectorAll('.wk-scroll').forEach((box) => {
    const im = box.querySelector('img');
    box.tabIndex = 0;
    const run = (down) => {
      const d = Math.max(0, im.offsetHeight - box.clientHeight);
      // down: one steady reading pace (220px a second, the same from the first pixel to the last); back up: quick, eased
      const dur = down ? Math.max(3, d / 220) : Math.min(1.6, Math.max(.6, d / 6000));
      im.style.setProperty('--dur', (reduce ? 0 : dur) + 's');
      im.style.setProperty('--wk-pace', down ? 'linear' : 'cubic-bezier(.65, 0, .35, 1)');
      im.style.transform = down ? `translateY(${-d}px)` : '';
    };
    box.addEventListener('pointerenter', () => run(true));
    box.addEventListener('pointerleave', () => run(false));
    box.addEventListener('focus', () => run(true));
    box.addEventListener('blur', () => run(false));
  });

  /* ---------- arrivals: headings, frames and the drawn lines come in as you reach them ---------- */
  const rv = document.querySelectorAll('.wk-sec h2, .wk-sec .wk-two, .wk-frame, .wk-list li, .wk-sol-t, .wk-gl > div, .wk-metric, .wk-band-in, .wk-next-card, .wk-cta-t');
  const lines = document.querySelectorAll('.wk-process, .wk-stages, .wk-spark, .wk-pb-link');
  if ('IntersectionObserver' in window) {
    rv.forEach((el) => el.classList.add('wk-rv'));
    const io = new IntersectionObserver((es) => es.forEach((en) => {
      if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); }
    }), { rootMargin: '0px 0px -12% 0px' });
    rv.forEach((el) => io.observe(el));
    lines.forEach((el) => io.observe(el));
  } else lines.forEach((el) => el.classList.add('is-in'));

  /* ---------- the dots: as each chapter arrives, How I work's particles gather into its mark ---------- */
  document.querySelectorAll('.wk-dotmark').forEach((box) => {
    const svg = box.querySelector('svg'), path = svg.querySelector('path'), canvas = box.querySelector('canvas');
    let raf = 0, wake = () => {};
    new IntersectionObserver(([en]) => {
      box.classList.toggle('is-live', en.isIntersecting);
      if (en.isIntersecting) { box.classList.add('is-in'); wake(); }
    }, { rootMargin: '0px 0px -10% 0px' }).observe(box);
    if (reduce || innerWidth <= 900 || !canvas.getContext) return;
    const g = canvas.getContext('2d'), N = 520;
    let w = 0, h = 0, dpr = 1;
    const len = path.getTotalLength();
    const T = Array.from({ length: N }, (_, i) => { const q = path.getPointAtLength((i / N) * len); return [q.x + (Math.random() - 0.5) * 3.6, q.y + (Math.random() - 0.5) * 3.6]; });
    const P = Array.from({ length: N }, () => ({ x: Math.random(), y: Math.random(), vx: 0, vy: 0, s: 1.1 + Math.random() * 1.5 }));
    const size = () => { dpr = Math.min(devicePixelRatio || 1, 2); w = canvas.clientWidth; h = canvas.clientHeight; canvas.width = w * dpr; canvas.height = h * dpr; };
    size(); P.forEach((p) => { p.x *= w; p.y *= h; }); addEventListener('resize', size);
    const ptr = { x: -1e4, y: -1e4 };
    box.addEventListener('pointermove', (e) => { const r = canvas.getBoundingClientRect(); ptr.x = e.clientX - r.left; ptr.y = e.clientY - r.top; }, { passive: true });
    box.addEventListener('pointerleave', () => { ptr.x = ptr.y = -1e4; });
    const col = getComputedStyle(document.body).getPropertyValue('--blue').trim() || '#0080FF';
    const loop = () => {
      raf = 0;
      if (!box.classList.contains('is-live')) return;
      raf = requestAnimationFrame(loop);
      const sc = (svg.clientWidth / 100) * 2.6, ox = w / 2 - 50 * sc, oy = h / 2 - 50 * sc;
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h); g.fillStyle = col; g.globalAlpha = 0.55;
      for (let i = 0; i < N; i++) {
        const p = P[i], tx = ox + T[i][0] * sc, ty = oy + T[i][1] * sc;
        p.vx += (tx - p.x) * 0.02; p.vy += (ty - p.y) * 0.02;
        const dx = p.x - ptr.x, dy = p.y - ptr.y, d2 = dx * dx + dy * dy;
        if (d2 < 4900) { const d = Math.sqrt(d2) + 0.01, f = (1 - d / 70) * 2.2; p.vx += (dx / d) * f; p.vy += (dy / d) * f; }
        p.vx *= 0.86; p.vy *= 0.86; p.x += p.vx; p.y += p.vy;
        g.fillRect(p.x, p.y, p.s, p.s);
      }
      g.globalAlpha = 1;
    };
    // each arrival scatters them a little first, so they gather again
    wake = () => { if (raf) return; P.forEach((p) => { p.vx += (Math.random() - 0.5) * 22; p.vy += (Math.random() - 0.5) * 22; }); raf = requestAnimationFrame(loop); };
    if (box.classList.contains('is-live')) wake();
  });

  /* ---------- the line the cursor leaves, in his blue (as on the Design loop) ---------- */
  const trail = document.querySelector('.dz-trail');
  if (trail && fine && !reduce) {
    const g = trail.getContext('2d'); let w = 0, h = 0, dpr = 1, running = false; const pts = [];
    const size = () => { dpr = Math.min(devicePixelRatio || 1, 2); w = innerWidth; h = innerHeight; trail.width = w * dpr; trail.height = h * dpr; };
    size(); addEventListener('resize', size);
    const col = getComputedStyle(document.body).getPropertyValue('--blue').trim() || '#0080FF';
    const loop = () => {
      const now = performance.now();
      while (pts.length && now - pts[0].t > 700) pts.shift();
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
      g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = col;
      for (let k = 1; k < pts.length; k++) {
        const a = pts[k - 1], b = pts[k], life = 1 - (now - b.t) / 700;
        g.globalAlpha = life * 0.55; g.lineWidth = 0.6 + life * 1.4;
        g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
      }
      g.globalAlpha = 1;
      if (pts.length) requestAnimationFrame(loop); else running = false;
    };
    addEventListener('pointermove', (e) => {
      pts.push({ x: e.clientX, y: e.clientY, t: performance.now() }); if (pts.length > 60) pts.shift();
      if (!running) { running = true; requestAnimationFrame(loop); }
    }, { passive: true });
  }
})();
