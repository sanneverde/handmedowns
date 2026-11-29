/* Hand-Me-Downs · the book
   Spread 0 = title page + table of contents; spread n = recipe n
   (left page: ingredients, right page: steps). */
(function () {
  'use strict';

  // Display order of categories (values are shown on the site, hence Dutch).
  const CATEGORY_ORDER = ['Ontbijt', 'Lunch', 'Borrel', 'Voorgerecht', 'Soep', 'Salade', 'Hoofdgerecht',
    'Bijgerecht', 'Saus', 'Bakken', 'Dessert', 'Drinken', 'Overig'];

  const categoryRank = (c) => {
    const i = CATEGORY_ORDER.indexOf(c);
    return i < 0 ? CATEGORY_ORDER.length - 1 : i;
  };
  const recipes = (window.RECIPES || []).slice().sort((a, b) =>
    categoryRank(a.category) - categoryRank(b.category) || a.title.localeCompare(b.title, 'nl'));

  const $left = document.getElementById('left');
  const $right = document.getElementById('right');
  const $book = document.getElementById('book');
  const spreadMode = window.matchMedia('(min-width: 900px)');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  let current = -1;
  let turning = false;
  let queued = null;
  let query = '';
  const servingsBySlug = {};  // slug -> chosen number of servings
  const checkedBySlug = {};   // slug -> Set of checked item keys

  /* ---------- helpers ---------- */

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const stripTags = (s) => String(s ?? '').replace(/<[^>]*>/g, '');
  const pad2 = (n) => String(n).padStart(2, '0');
  const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '');
  const CHECK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

  // Format an amount: whole numbers from 10 up, kitchen fractions below.
  function formatQty(x) {
    if (x >= 10) return String(Math.round(x));
    const fractions = [[0, ''], [0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'], [0.75, '¾'], [1, '']];
    let whole = Math.floor(x + 1e-9);
    const rest = x - whole;
    let best = fractions[0];
    for (const f of fractions) if (Math.abs(f[0] - rest) < Math.abs(best[0] - rest)) best = f;
    if (best[0] === 1) whole += 1;
    if (!whole && !best[1]) return x > 0 ? '¼' : '0';
    return (whole ? String(whole) : '') + best[1];
  }

  const pageNumber = (spread, side) => spread * 2 + (side === 'right' ? 2 : 1);

  /* ---------- title page and table of contents ---------- */

  function titlePage() {
    const categories = new Set(recipes.map((r) => r.category)).size;
    return `
      <p class="kicker">Receptenarchief</p>
      <h1 class="book-title">Hand-Me-Downs</h1>
      <p class="subtitle">Recepten om door te geven.</p>
      <p class="blurb">Een receptendoos voor nu: de gerechten die we blijven maken, en de mensen erachter.</p>
      <div class="stamp" aria-hidden="true"><span>DOORGEGEVEN</span><span>van</span><span>KEUKEN TOT KEUKEN</span></div>
      <p class="count">${recipes.length} ${recipes.length === 1 ? 'recept' : 'recepten'} · ${categories} ${categories === 1 ? 'categorie' : 'categorieën'}</p>
      <footer class="page-number">${pageNumber(0, 'left')}</footer>`;
  }

  function searchText(r) {
    const ingredients = r.ingredients.flatMap((g) => g.items.map((i) => stripTags(i.text)));
    return [r.title, r.category, r.from, ...r.tags, ...ingredients].join(' ').toLowerCase();
  }

  function tocList() {
    if (!recipes.length) {
      return `<p class="empty">Nog geen recepten. Zet een <code>.md</code>-bestand in <code>recipes/</code> en draai <code>python3 build.py</code>.</p>`;
    }
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const hits = recipes
      .map((r, i) => ({ r, spread: i + 1 }))
      .filter(({ r }) => words.every((w) => searchText(r).includes(w)));
    if (!hits.length) return `<p class="empty">Niets gevonden voor “${esc(query)}”.</p>`;

    let html = '';
    let category = null;
    for (const { r, spread } of hits) {
      if (r.category !== category) {
        if (category !== null) html += '</ol>';
        category = r.category;
        html += `<h3 class="category">${esc(category)}</h3><ol class="toc">`;
      }
      const sub = [r.time, r.from && `van ${r.from}`].filter(Boolean).map(esc).join(' · ');
      html += `<li><a href="#/${esc(r.slug)}"><span class="entry-title">${esc(r.title)}${sub ? `<small>${sub}</small>` : ''}</span><span class="leader"></span><span class="entry-page">${pageNumber(spread, 'left')}</span></a></li>`;
    }
    return html + '</ol>';
  }

  function tocPage() {
    return `
      <h2 class="toc-title">Inhoud</h2>
      ${recipes.length > 1 ? `<label class="search"><span class="label">Zoek op naam of ingrediënt</span>
        <input type="search" data-search value="${esc(query)}" placeholder="bijv. linzen" autocomplete="off"></label>` : ''}
      <div data-toc>${tocList()}</div>
      <footer class="page-number">${pageNumber(0, 'right')}</footer>`;
  }

  /* ---------- recipe pages ---------- */

  function ingredientList(r) {
    const servings = servingsBySlug[r.slug] ?? r.servings;
    const factor = r.servings ? servings / r.servings : 1;
    const checked = checkedBySlug[r.slug] || new Set();
    return r.ingredients.map((g, gi) => {
      const items = g.items.map((item, ii) => {
        const key = `${gi}.${ii}`;
        let text = item.text;
        if (item.qty != null) {
          const qty = formatQty(item.qty * factor) +
            (item.qty_max != null ? '–' + formatQty(item.qty_max * factor) : '');
          text = `<span class="qty">${qty}</span>${item.rest}`;
        }
        return `<li><button type="button" class="ingredient" data-check="${key}" aria-pressed="${checked.has(key)}"><span class="check">${CHECK_ICON}</span><span class="item-text">${text}</span></button></li>`;
      }).join('');
      return `${g.heading ? `<h3 class="group">${g.heading}</h3>` : ''}<ul class="ingredients">${items}</ul>`;
    }).join('');
  }

  function servingsStepper(r) {
    if (!r.servings) return '';
    const n = servingsBySlug[r.slug] ?? r.servings;
    return `<div class="servings" role="group" aria-label="Aantal personen">
      <button type="button" data-servings="-1" aria-label="Minder personen" ${n <= 1 ? 'disabled' : ''}>−</button>
      <output aria-live="polite">${n} ${n === 1 ? 'persoon' : 'pers.'}</output>
      <button type="button" data-servings="1" aria-label="Meer personen" ${n >= 40 ? 'disabled' : ''}>+</button>
    </div>`;
  }

  function recipeLeft(r, spread) {
    const meta = [r.time, r.servings && `${r.servings} personen`, r.kcal && `${r.kcal} kcal p.p.`, r.equipment]
      .filter(Boolean).map((m) => `<li>${esc(m)}</li>`).join('');
    let origin = '';
    if (r.from) {
      origin = `<div class="origin"><span class="label">Uit de keuken van</span><span class="name">${esc(r.from)}${r.year ? ' · ' + esc(r.year) : ''}</span></div>`;
    } else if (r.source) {
      const url = safeUrl(r.source_url);
      origin = `<div class="origin"><span class="label">Bron</span>${url
        ? `<a class="name" href="${esc(url)}" target="_blank" rel="noopener">${esc(r.source)} ↗</a>`
        : `<span class="name">${esc(r.source)}</span>`}</div>`;
    }
    return `
      <p class="kicker">${esc(r.category)} · Nr. ${pad2(spread)}</p>
      <h1 class="title">${esc(r.title)}</h1>
      ${meta ? `<ul class="meta">${meta}</ul>` : ''}
      ${origin}
      ${r.intro ? `<div class="intro">${r.intro}</div>` : ''}
      ${r.ingredients.length ? `<div class="heading-row"><h2 class="section-label">Ingrediënten</h2>${servingsStepper(r)}</div>
      <div data-ingredients>${ingredientList(r)}</div>` : ''}
      <footer class="page-number">${pageNumber(spread, 'left')}</footer>`;
  }

  function recipeRight(r, spread) {
    const checked = checkedBySlug[r.slug] || new Set();
    const steps = r.steps.map((s, i) =>
      `<li><button type="button" class="step" data-check="s${i}" aria-pressed="${checked.has('s' + i)}"><span class="num">${pad2(i + 1)}</span><span>${s}</span></button></li>`).join('');
    const extra = r.extra.map((e) => `<h2 class="section-label">${e.heading}</h2><div class="prose">${e.html}</div>`).join('');
    const tags = r.tags.length ? `<ul class="tags" aria-label="Labels">${r.tags.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '';
    return `
      ${steps ? `<h2 class="section-label">Bereiding</h2><ol class="steps">${steps}</ol>` : ''}
      ${extra}
      ${r.note ? `<p class="note">← ${r.note}</p>` : ''}
      ${tags}
      <footer class="page-number">${pageNumber(spread, 'right')}</footer>`;
  }

  function buildSpread(i) {
    if (i === 0) return { left: titlePage(), right: tocPage(), leftClass: 'title-page', rightClass: 'toc-page' };
    const r = recipes[i - 1];
    return { left: recipeLeft(r, i), right: recipeRight(r, i), leftClass: '', rightClass: '' };
  }

  /* ---------- rendering and page turning ---------- */

  function setPage(el, html, extraClass) {
    el.innerHTML = html;
    el.className = `page ${el === $left ? 'left' : 'right'} ${extraClass}`.trim();
  }

  function updateChrome() {
    document.querySelectorAll('[data-go="prev"]').forEach((b) => { b.disabled = current <= 0; });
    document.querySelectorAll('[data-go="next"]').forEach((b) => { b.disabled = current >= recipes.length; });
    const r = recipes[current - 1];
    document.title = r ? `${r.title} · Hand-Me-Downs` : 'Hand-Me-Downs · recepten om door te geven';
  }

  function render(i) {
    const s = buildSpread(i);
    setPage($left, s.left, s.leftClass);
    setPage($right, s.right, s.rightClass);
    current = i;
    updateChrome();
  }

  function makeFace(html, side, extraClass, faceClass) {
    const el = document.createElement('section');
    el.className = `page ${side} ${extraClass} ${faceClass}`;
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = html;
    return el;
  }

  function turnTo(i) {
    if (i === current) return;
    if (current < 0) { render(i); return; }
    if (turning) { queued = i; return; }
    const forward = i > current;
    const bookTop = $book.getBoundingClientRect().top + window.scrollY;
    if (window.scrollY > bookTop - 16) window.scrollTo({ top: Math.max(0, bookTop - 16) });

    if (reducedMotion.matches) { render(i); return; }

    if (!spreadMode.matches) {
      render(i);
      $book.animate(
        [{ opacity: 0, transform: `translateX(${forward ? 28 : -28}px)` }, { opacity: 1, transform: 'none' }],
        { duration: 260, easing: 'ease-out' });
      return;
    }

    // Turn a leaf: its front is the page that leaves, its back the page that arrives.
    const from = buildSpread(current);
    const to = buildSpread(i);
    const leaf = document.createElement('div');
    leaf.className = `leaf ${forward ? 'forward' : 'backward'}`;
    const duration = 720;
    leaf.style.setProperty('--turn-duration', duration + 'ms');
    if (forward) {
      leaf.append(makeFace(from.right, 'right', from.rightClass, 'front-face'),
        makeFace(to.left, 'left', to.leftClass, 'back-face'));
      setPage($right, to.right, to.rightClass);
    } else {
      leaf.append(makeFace(from.left, 'left', from.leftClass, 'front-face'),
        makeFace(to.right, 'right', to.rightClass, 'back-face'));
      setPage($left, to.left, to.leftClass);
    }
    $book.append(leaf);
    turning = true;
    current = i;
    updateChrome();

    const animation = leaf.animate(
      [{ transform: 'rotateY(0deg)' }, { transform: `rotateY(${forward ? -180 : 180}deg)` }],
      { duration, easing: 'cubic-bezier(.45,.05,.25,1)' });
    const done = () => {
      if (forward) setPage($left, to.left, to.leftClass);
      else setPage($right, to.right, to.rightClass);
      leaf.remove();
      turning = false;
      if (queued !== null) { const q = queued; queued = null; if (q !== current) render(q); }
    };
    animation.onfinish = done;
    animation.oncancel = done;
  }

  /* ---------- URL hash (#/slug) ---------- */

  function indexFromHash() {
    const h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
    if (!h || h === 'inhoud') return 0;
    const i = recipes.findIndex((r) => r.slug === h);
    return i < 0 ? 0 : i + 1;
  }

  function goTo(i) {
    i = Math.max(0, Math.min(recipes.length, i));
    const hash = i === 0 ? '#inhoud' : `#/${recipes[i - 1].slug}`;
    if (location.hash !== hash) location.hash = hash;
    else turnTo(i);
  }

  window.addEventListener('hashchange', () => turnTo(indexFromHash()));

  /* ---------- interaction ---------- */

  document.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-go]');
    if (nav) { goTo(current + (nav.dataset.go === 'next' ? 1 : -1)); return; }

    const r = recipes[current - 1];
    if (!r) return;

    const stepper = e.target.closest('[data-servings]');
    if (stepper && r.servings) {
      const n = (servingsBySlug[r.slug] ?? r.servings) + Number(stepper.dataset.servings);
      servingsBySlug[r.slug] = Math.max(1, Math.min(40, n));
      $left.querySelector('.servings').outerHTML = servingsStepper(r);
      $left.querySelector('[data-ingredients]').innerHTML = ingredientList(r);
      const again = $left.querySelector(`[data-servings="${stepper.dataset.servings}"]`);
      if (again && !again.disabled) again.focus();
      return;
    }

    const item = e.target.closest('[data-check]');
    if (item) {
      const set = (checkedBySlug[r.slug] ||= new Set());
      const key = item.dataset.check;
      if (set.has(key)) set.delete(key); else set.add(key);
      item.setAttribute('aria-pressed', String(set.has(key)));
    }
  });

  document.addEventListener('input', (e) => {
    if (!e.target.matches('[data-search]')) return;
    query = e.target.value;
    const toc = $right.querySelector('[data-toc]');
    if (toc) toc.innerHTML = tocList();
  });

  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, select') || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowRight') goTo(current + 1);
    else if (e.key === 'ArrowLeft') goTo(current - 1);
  });

  // swipe on phones and tablets
  let touchStart = null;
  $book.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) { touchStart = null; return; }
    touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
  }, { passive: true });
  $book.addEventListener('touchend', (e) => {
    if (!touchStart) return;
    const dx = e.changedTouches[0].clientX - touchStart.x;
    const dy = e.changedTouches[0].clientY - touchStart.y;
    const quick = Date.now() - touchStart.t < 600;
    touchStart = null;
    if (quick && Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 2) goTo(current + (dx < 0 ? 1 : -1));
  }, { passive: true });

  render(indexFromHash());
})();
