/* Hand Me Downs · the book
   Views: home (title page + table of contents), a recipe (left: ingredients,
   right: steps), or a chapter page for a category that has no recipes yet. */
(function () {
  'use strict';

  // The categories, in book order. `name` is what recipes use in their front matter,
  // `label` is shown on the chip, `slug` is used in the URL (both visible, hence Dutch),
  // `id` selects the colour in style.css.
  const CATEGORIES = [
    { id: 'lunch', name: 'Lunch', label: 'Lunch', slug: 'lunch' },
    { id: 'starter', name: 'Voorgerecht', label: 'Voorgerechten', slug: 'voorgerechten' },
    { id: 'main', name: 'Hoofdgerecht', label: 'Hoofdgerechten', slug: 'hoofdgerechten' },
    { id: 'dessert', name: 'Dessert', label: 'Desserts', slug: 'desserts' },
    { id: 'drinks', name: 'Borrel', label: 'Borrel', slug: 'borrel' },
  ];

  const categoryOf = (name) => {
    const n = String(name || '').trim().toLowerCase();
    return CATEGORIES.find((c) => c.name.toLowerCase() === n || c.label.toLowerCase() === n) || null;
  };
  const categoryRank = (name) => {
    const c = categoryOf(name);
    return c ? CATEGORIES.indexOf(c) : CATEGORIES.length;
  };

  const recipes = (window.RECIPES || []).slice().sort((a, b) =>
    categoryRank(a.category) - categoryRank(b.category) || a.title.localeCompare(b.title, 'nl'));

  const $left = document.getElementById('left');
  const $right = document.getElementById('right');
  const $book = document.getElementById('book');
  const $chapters = document.getElementById('chapters');
  const spreadMode = window.matchMedia('(min-width: 900px)');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // A view's `pos` orders it in the book: 0 = home, n = recipe n (1-based),
  // n + 0.5 = an empty chapter that sits after recipe n.
  let current = null;
  let turning = false;
  let queued = null;
  let query = '';
  const servingsBySlug = {};  // slug -> chosen number of servings
  const checkedBySlug = {};   // slug -> Set of checked item keys

  /* ---------- helpers ---------- */

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const stripTags = (s) => String(s ?? '').replace(/<[^>]*>/g, '');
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

  /* ---------- views and URLs ---------- */

  const HOME = { pos: 0 };
  const isRecipe = (v) => v.pos > 0 && Number.isInteger(v.pos);
  const recipeAt = (v) => (isRecipe(v) ? recipes[v.pos - 1] : null);

  function viewCategory(v) {
    if (v.category) return v.category;
    const r = recipeAt(v);
    return r ? categoryOf(r.category) : null;
  }

  function chapterView(c) {
    const first = recipes.findIndex((r) => categoryOf(r.category) === c);
    if (first >= 0) return { pos: first + 1 };
    const before = recipes.filter((r) => categoryRank(r.category) < CATEGORIES.indexOf(c)).length;
    return { pos: before + 0.5, category: c };
  }

  function hashFor(v) {
    if (v.pos === 0) return '#/';
    if (v.category) return `#/${v.category.slug}`;
    return `#/${recipes[v.pos - 1].slug}`;
  }

  function viewFromHash() {
    const h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
    if (!h) return HOME;
    const i = recipes.findIndex((r) => r.slug === h);
    if (i >= 0) return { pos: i + 1 };
    const c = CATEGORIES.find((cat) => cat.slug === h);
    return c ? chapterView(c) : HOME;
  }

  const nextView = (v) => (Math.floor(v.pos) + 1 <= recipes.length ? { pos: Math.floor(v.pos) + 1 } : null);
  const prevView = (v) => (v.pos > 0 ? { pos: Math.ceil(v.pos) - 1 } : null);

  /* ---------- chapter carousel ---------- */

  function renderChapters() {
    $chapters.innerHTML = CATEGORIES.map((c) =>
      `<a class="chip" data-category="${c.id}" data-href="${hashFor(chapterView(c))}" href="${hashFor(chapterView(c))}">${esc(c.label)}</a>`).join('');
  }

  let chaptersPlaced = false;

  function updateChapters() {
    const active = viewCategory(current);
    let activeChip = null;
    $chapters.querySelectorAll('.chip').forEach((chip) => {
      const on = !!active && chip.dataset.category === active.id;
      chip.setAttribute('aria-current', String(on));
      // clicking the open category again closes it and returns to the home spread
      chip.setAttribute('href', on ? '#/' : chip.dataset.href);
      if (on) activeChip = chip;
    });
    if (activeChip && $chapters.scrollWidth > $chapters.clientWidth) {
      const left = activeChip.offsetLeft - (($chapters.clientWidth - activeChip.offsetWidth) / 2);
      const smooth = chaptersPlaced && !reducedMotion.matches;
      $chapters.scrollTo({ left: Math.max(0, left), behavior: smooth ? 'smooth' : 'auto' });
    }
    chaptersPlaced = true;
  }

  // Let a mouse wheel scroll the carousel sideways when it overflows.
  $chapters.addEventListener('wheel', (e) => {
    if ($chapters.scrollWidth <= $chapters.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    $chapters.scrollLeft += e.deltaY;
    e.preventDefault();
  }, { passive: false });

  /* ---------- home: title page and table of contents ---------- */

  function titlePage() {
    return `
      <h1 class="book-title">Hand Me Downs</h1>
      <p class="subtitle">Recepten om door te geven.</p>`;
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
    const hits = recipes.filter((r) => words.every((w) => searchText(r).includes(w)));
    if (!hits.length) return `<p class="empty">Niets gevonden voor “${esc(query)}”.</p>`;

    let html = '';
    let group = null;
    for (const r of hits) {
      if (r.category !== group) {
        if (group !== null) html += '</ol>';
        group = r.category;
        const c = categoryOf(group);
        html += `<h3 class="tag"${c ? ` data-category="${c.id}"` : ''}>${esc(c ? c.label : group)}</h3><ol class="toc">`;
      }
      const sub = [r.time, r.from && `van ${r.from}`].filter(Boolean).map(esc).join(' · ');
      html += `<li><a href="#/${esc(r.slug)}">${esc(r.title)}${sub ? `<small>${sub}</small>` : ''}</a></li>`;
    }
    return html + '</ol>';
  }

  function tocPage() {
    return `
      <h2 class="toc-title">Inhoud</h2>
      ${recipes.length > 1 ? `<label class="search"><span class="label">Zoek op naam of ingrediënt</span>
        <input type="search" data-search value="${esc(query)}" placeholder="bijv. linzen" autocomplete="off"></label>` : ''}
      <div data-toc>${tocList()}</div>`;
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

  function recipeLeft(r) {
    const meta = [r.time, r.servings && `${r.servings} personen`, r.kcal && `${r.kcal} kcal p.p.`, r.equipment]
      .filter(Boolean).map((m) => `<li>${esc(m)}</li>`).join('');
    const origin = r.from
      ? `<div class="origin"><span class="label">Uit de keuken van</span><span class="name">${esc(r.from)}${r.year ? ' · ' + esc(r.year) : ''}</span></div>`
      : '';
    return `
      <p class="tag">${esc(r.category)}</p>
      <h1 class="title">${esc(r.title)}</h1>
      ${meta ? `<ul class="meta">${meta}</ul>` : ''}
      ${origin}
      ${r.intro ? `<div class="intro">${r.intro}</div>` : ''}
      ${r.ingredients.length ? `<div class="heading-row"><h2 class="section-label">Ingrediënten</h2>${servingsStepper(r)}</div>
      <div data-ingredients>${ingredientList(r)}</div>` : ''}`;
  }

  function recipeRight(r) {
    const checked = checkedBySlug[r.slug] || new Set();
    const steps = r.steps.map((s, i) =>
      `<li><button type="button" class="step" data-check="s${i}" aria-pressed="${checked.has('s' + i)}"><span class="num">${i + 1}</span><span>${s}</span></button></li>`).join('');
    const extra = r.extra.map((e) => `<h2 class="section-label">${e.heading}</h2><div class="prose">${e.html}</div>`).join('');
    return `
      ${steps ? `<h2 class="section-label">Bereiding</h2><ol class="steps">${steps}</ol>` : ''}
      ${extra}
      ${r.note ? `<p class="note">← ${r.note}</p>` : ''}`;
  }

  /* ---------- spreads ---------- */

  function buildSpread(v) {
    if (v.pos === 0) {
      return { left: titlePage(), right: tocPage(), leftClass: 'title-page', rightClass: 'toc-page', category: null };
    }
    if (v.category) {
      return {
        left: `<h1 class="chapter-title">${esc(v.category.label)}</h1>`,
        right: '<p>Hier komen nog recepten.</p>',
        leftClass: 'chapter-page', rightClass: 'chapter-empty', category: v.category,
      };
    }
    const r = recipeAt(v);
    return { left: recipeLeft(r), right: recipeRight(r), leftClass: '', rightClass: '', category: categoryOf(r.category) };
  }

  function setCategory(el, category) {
    if (category) el.dataset.category = category.id;
    else delete el.dataset.category;
  }

  function setPage(el, html, extraClass, category) {
    el.innerHTML = html;
    el.className = `page ${el === $left ? 'left' : 'right'} ${extraClass}`.trim();
    setCategory(el, category);
  }

  function updateChrome() {
    document.querySelectorAll('[data-go="prev"]').forEach((b) => { b.disabled = !prevView(current); });
    document.querySelectorAll('[data-go="next"]').forEach((b) => { b.disabled = !nextView(current); });
    setCategory(document.body, viewCategory(current));
    const r = recipeAt(current);
    const c = current.category;
    document.title = r ? `${r.title} · Hand Me Downs`
      : c ? `${c.label} · Hand Me Downs` : 'Hand Me Downs · recepten om door te geven';
    updateChapters();
  }

  function render(v) {
    const s = buildSpread(v);
    setPage($left, s.left, s.leftClass, s.category);
    setPage($right, s.right, s.rightClass, s.category);
    current = v;
    updateChrome();
  }

  function makeFace(html, side, extraClass, faceClass, category) {
    const el = document.createElement('section');
    el.className = `page ${side} ${extraClass} ${faceClass}`;
    el.setAttribute('aria-hidden', 'true');
    setCategory(el, category);
    el.innerHTML = html;
    return el;
  }

  function turnTo(v) {
    if (current && v.pos === current.pos) return;
    if (!current) { render(v); return; }
    if (turning) { queued = v; return; }
    const forward = v.pos > current.pos;
    const bookTop = $book.getBoundingClientRect().top + window.scrollY;
    if (window.scrollY > bookTop - 16) window.scrollTo({ top: Math.max(0, bookTop - 16) });

    if (reducedMotion.matches) { render(v); return; }

    if (!spreadMode.matches) {
      render(v);
      $book.animate(
        [{ opacity: 0, transform: `translateX(${forward ? 28 : -28}px)` }, { opacity: 1, transform: 'none' }],
        { duration: 260, easing: 'ease-out' });
      return;
    }

    // Turn a leaf: its front is the page that leaves, its back the page that arrives.
    const from = buildSpread(current);
    const to = buildSpread(v);
    const leaf = document.createElement('div');
    leaf.className = `leaf ${forward ? 'forward' : 'backward'}`;
    const duration = 720;
    leaf.style.setProperty('--turn-duration', duration + 'ms');
    if (forward) {
      leaf.append(makeFace(from.right, 'right', from.rightClass, 'front-face', from.category),
        makeFace(to.left, 'left', to.leftClass, 'back-face', to.category));
      setPage($right, to.right, to.rightClass, to.category);
    } else {
      leaf.append(makeFace(from.left, 'left', from.leftClass, 'front-face', from.category),
        makeFace(to.right, 'right', to.rightClass, 'back-face', to.category));
      setPage($left, to.left, to.leftClass, to.category);
    }
    $book.append(leaf);
    turning = true;
    current = v;
    updateChrome();

    const animation = leaf.animate(
      [{ transform: 'rotateY(0deg)' }, { transform: `rotateY(${forward ? -180 : 180}deg)` }],
      { duration, easing: 'cubic-bezier(.45,.05,.25,1)' });
    const done = () => {
      if (forward) setPage($left, to.left, to.leftClass, to.category);
      else setPage($right, to.right, to.rightClass, to.category);
      leaf.remove();
      turning = false;
      if (queued !== null) { const q = queued; queued = null; if (q.pos !== current.pos) render(q); }
    };
    animation.onfinish = done;
    animation.oncancel = done;
  }

  function goTo(v) {
    if (!v) return;
    const hash = hashFor(v);
    if (location.hash !== hash) location.hash = hash;
    else turnTo(v);
  }

  window.addEventListener('hashchange', () => turnTo(viewFromHash()));

  /* ---------- interaction ---------- */

  document.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-go]');
    if (nav) { goTo(nav.dataset.go === 'next' ? nextView(current) : prevView(current)); return; }

    const r = recipeAt(current);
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
    if (e.key === 'ArrowRight') goTo(nextView(current));
    else if (e.key === 'ArrowLeft') goTo(prevView(current));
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
    if (quick && Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 2) {
      goTo(dx < 0 ? nextView(current) : prevView(current));
    }
  }, { passive: true });

  renderChapters();
  render(viewFromHash());
  requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.add('is-ready')));
})();
