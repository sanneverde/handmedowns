/* Hand me downs · the book
   The book is a linear sequence of spreads ("views"):
     home (title page + list of the cooks)
     → for each category: its chapter opening (title page + list of its recipes),
       followed by its recipes (left: ingredients, right: steps)
     → recipes without a known category, if any.
   Each cook also has a spread with all their recipes (#/van/<name>). Those sit
   outside the sequence: back goes home, forward goes to their first recipe. */
(function () {
  'use strict';

  // The categories, in book order. `name` is what recipes use in their front matter,
  // `label` is shown in the book, `slug` is used in the URL (both visible, hence Dutch),
  // `id` selects the colours in style.css.
  const CATEGORIES = [
    { id: 'lunch', name: 'Lunch', label: 'Lunch', slug: 'lunch' },
    { id: 'starter', name: 'Voorgerecht', label: 'Voorgerechten', slug: 'voorgerechten' },
    { id: 'main', name: 'Hoofdgerecht', label: 'Hoofdgerechten', slug: 'hoofdgerechten' },
    { id: 'dessert', name: 'Dessert', label: 'Desserts', slug: 'desserts' },
    { id: 'drinks', name: 'Borrel', label: 'Borrel', slug: 'borrel' },
  ];

  // The cooks, by the name used in a recipe's `by:`, with their photo ('' = none yet,
  // their initials are shown instead). Everyone here is listed on the home page, even
  // before they have a recipe. A recipe's own `photo:` field overrides the photo.
  const COOKS = {
    San: 'images/san.jpg',
    Margot: 'images/margot.jpg',
    Vera: 'images/vera.jpg',
    Laura: '',
    'Tony & Richard': 'images/tony-richard.jpg',
    Annabelle: 'images/annabelle.jpg',
    'Ronald & Cis': 'images/ronald-cis.jpg',
    Iris: 'images/iris.jpg',
    Marit: 'images/marit.jpg',
    Jorien: 'images/jorien.jpg',
    Tim: 'images/tim.jpg',
  };

  const categoryOf = (name) => {
    const n = String(name || '').trim().toLowerCase();
    return CATEGORIES.find((c) => c.name.toLowerCase() === n || c.label.toLowerCase() === n) || null;
  };

  const allRecipes = (window.RECIPES || []).slice().sort((a, b) => a.title.localeCompare(b.title, 'nl'));
  const recipesIn = (c) => allRecipes.filter((r) => categoryOf(r.category) === c);

  // Build the page order of the whole book.
  const views = [{ kind: 'home', category: null }];
  for (const c of CATEGORIES) {
    views.push({ kind: 'chapter', category: c });
    for (const r of recipesIn(c)) views.push({ kind: 'recipe', recipe: r, category: c });
  }
  for (const r of allRecipes.filter((x) => !categoryOf(x.category))) {
    views.push({ kind: 'recipe', recipe: r, category: null });
  }
  views.forEach((v, i) => { v.pos = i; });
  const chapterOf = (c) => views.find((v) => v.kind === 'chapter' && v.category === c);

  // The cooks: everyone in COOKS or named in a recipe's `by:`, alphabetically.
  const slugify = (text) => String(text).normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const cookName = (r) => String(r.by || '').trim();
  const cookViews = [...new Set([...Object.keys(COOKS), ...allRecipes.map(cookName).filter(Boolean)])]
    .sort((a, b) => a.localeCompare(b, 'nl'))
    .map((name) => ({ kind: 'cook', name, slug: slugify(name), category: null, pos: 0.5 }));
  const cookOf = (name) => cookViews.find((v) => v.name === name);
  const recipeViewsBy = (name) => views.filter((v) => v.kind === 'recipe' && cookName(v.recipe) === name);

  const $left = document.getElementById('left');
  const $right = document.getElementById('right');
  const $book = document.getElementById('book');
  const $chapters = document.getElementById('chapters');
  const spreadMode = window.matchMedia('(min-width: 900px)');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  let current = null;
  let turning = false;
  let queued = null;
  const servingsBySlug = {};  // slug -> chosen number of servings
  const checkedBySlug = {};   // slug -> Set of checked item keys

  /* ---------- helpers ---------- */

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // The "Random" button picks a category (one with recipes) on every page load,
  // takes its colour, and opens a random recipe from it.
  const randomCategories = CATEGORIES.filter((c) => recipesIn(c).length);
  const randomCategory = randomCategories[Math.floor(Math.random() * randomCategories.length)] || null;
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

  /* ---------- URLs (#/, #/<category>, #/<recipe>) ---------- */

  function hashFor(v) {
    if (v.kind === 'home') return '#/';
    if (v.kind === 'chapter') return `#/${v.category.slug}`;
    if (v.kind === 'cook') return `#/van/${v.slug}`;
    return `#/${v.recipe.slug}`;
  }

  function viewFromHash() {
    const h = '#/' + decodeURIComponent(location.hash.replace(/^#\/?/, ''));
    return [...views, ...cookViews].find((v) => hashFor(v) === h) || views[0];
  }

  /* ---------- category carousel ---------- */

  function renderChapters() {
    $chapters.innerHTML = CATEGORIES.map((c) => {
      const href = hashFor(chapterOf(c));
      return `<a class="chip" data-category="${c.id}" data-href="${href}" href="${href}">${esc(c.label)}</a>`;
    }).join('');
  }

  let chaptersPlaced = false;

  function updateChapters() {
    const active = current.category;
    let activeChip = null;
    $chapters.querySelectorAll('.chip').forEach((chip) => {
      const on = !!active && chip.dataset.category === active.id;
      chip.setAttribute('aria-current', String(on));
      // another category opens its chapter; the open category again returns home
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

  /* ---------- home: title page and the cooks ---------- */

  // A cook's photo (a recipe's own `photo:` wins), or a circle with their initial.
  function avatar(name, photo, extraClass = '') {
    const src = photo || COOKS[name];
    if (src) return `<img class="avatar ${extraClass}" src="${esc(src)}" alt="">`;
    // "Tony & Richard" -> "T&R"
    const initials = name.split('&').map((part) => part.trim().charAt(0).toUpperCase()).join('&');
    return `<span class="avatar ${extraClass}${initials.length > 1 ? ' pair' : ''}" aria-hidden="true">${esc(initials)}</span>`;
  }

  function titlePage() {
    return `
      <div class="title-photo">
        <img src="images/long-table.jpg" alt="Een lange gedekte tafel met bloemen, wijn en lichtjes">
        ${randomCategory ? `<button type="button" class="random-pick" data-category="${randomCategory.id}" data-random aria-label="Kies een willekeurig recept uit ${esc(randomCategory.label)}">Random</button>` : ''}
      </div>
      <h1 class="book-title">hand me downs</h1>
      <p class="book-text">Tafelen met lievelingsgerechten van lievelingsmensen.</p>`;
  }

  function cooksPage() {
    const rows = cookViews.map((v) => {
      const n = recipeViewsBy(v.name).length;
      return `<li><a href="${hashFor(v)}">${avatar(v.name, '', 'medium')}<span class="cook-name">${esc(v.name)}<small>${n ? `${n} ${n === 1 ? 'recept' : 'recepten'}` : 'nog geen recepten'}</small></span></a></li>`;
    }).join('');
    return `
      <h2 class="label">Aanschuiven bij</h2>
      ${rows ? `<ul class="cooks">${rows}</ul>` : '<p class="empty">Nog niemand.</p>'}`;
  }

  /* ---------- a cook's own spread ---------- */

  function cookPage(v) {
    return `
      ${avatar(v.name, '', 'large')}
      <h1 class="chapter-title">${esc(v.name)}</h1>`;
  }

  function cookContents(v) {
    const list = recipeViewsBy(v.name).map((rv) => rv.recipe);
    return `
      <h2 class="label">Recepten</h2>
      ${list.length ? `<ol class="toc">${list.map((r, i) => recipeLink(r, i + 1, 'cook')).join('')}</ol>`
        : '<p class="empty">Hier komen nog recepten.</p>'}`;
  }

  // `number` (optional) shows the recipe's place in the list. On a cook's page
  // (`context` 'cook') the line under the title shows the category instead of the cook.
  function recipeLink(r, number, context) {
    const c = categoryOf(r.category);
    const sub = (context === 'cook'
      ? [c ? c.label : r.category, r.time]
      : [r.time, r.by && `van ${r.by}`]).filter(Boolean).map(esc).join(' · ');
    const text = `${esc(r.title)}${sub ? `<small>${sub}</small>` : ''}`;
    return number
      ? `<li><a href="#/${esc(r.slug)}" class="numbered"><span class="num">${number}</span><span>${text}</span></a></li>`
      : `<li><a href="#/${esc(r.slug)}">${text}</a></li>`;
  }

  /* ---------- chapter opening ---------- */

  function chapterContents(c) {
    const list = recipesIn(c);
    return `
      <h2 class="label">Recepten</h2>
      ${list.length ? `<ol class="toc">${list.map((r, i) => recipeLink(r, i + 1)).join('')}</ol>`
        : '<p class="empty">Hier komen nog recepten.</p>'}`;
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

  // A photo of the dish: at the top of the right page in a spread, above the title on phones.
  function dishPhoto(r, where) {
    return r.image ? `<img class="dish-photo ${where}" src="${esc(r.image)}" alt="${esc(r.title)}">` : '';
  }

  function recipeLeft(r, c) {
    const meta = [r.time, r.servings && `${r.servings} personen`, r.kcal && `${r.kcal} kcal`]
      .filter(Boolean).map((m) => `<li>${esc(m)}</li>`).join('');
    // Who the recipe is from, with a small photo; links to all their recipes.
    const cook = cookOf(cookName(r));
    const byline = cook
      ? `<a class="byline" href="${hashFor(cook)}">${avatar(cook.name, r.photo)}<span>van ${esc(cook.name)}</span></a>`
      : '';
    const tag = c
      ? `<a class="tag" href="${hashFor(chapterOf(c))}">${esc(c.label)}</a>`
      : `<p class="tag">${esc(r.category)}</p>`;
    return `
      ${dishPhoto(r, 'on-left')}
      ${tag}
      <h1 class="title">${esc(r.title)}</h1>
      ${meta ? `<ul class="meta">${meta}</ul>` : ''}
      ${byline}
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
      ${dishPhoto(r, 'on-right')}
      ${steps ? `<h2 class="section-label">Bereiding</h2><ol class="steps">${steps}</ol>` : ''}
      ${extra}
      ${letter(r)}
      ${r.note ? `<p class="note">← ${r.note}</p>` : ''}`;
  }

  // A personal note from the cook: a small handwritten card, with an optional pinned photo.
  function letter(r) {
    if (!r.letter) return '';
    const photo = r.note_image ? `<img class="letter-photo" src="${esc(r.note_image)}" alt="" loading="lazy">` : '';
    return `<aside class="letter" aria-label="Notitie van ${esc(cookName(r) || 'de kok')}">${photo}<div class="letter-text">${r.letter}</div></aside>`;
  }

  /* ---------- spreads ---------- */

  function buildSpread(v) {
    if (v.kind === 'home') {
      return { left: titlePage(), right: cooksPage(), leftClass: 'title-page', rightClass: 'cooks-page' };
    }
    if (v.kind === 'cook') {
      return { left: cookPage(v), right: cookContents(v), leftClass: 'cook-page', rightClass: 'chapter-contents' };
    }
    if (v.kind === 'chapter') {
      return {
        left: `<h1 class="chapter-title">${esc(v.category.label)}</h1>`,
        right: chapterContents(v.category),
        leftClass: 'chapter-page', rightClass: 'chapter-contents',
      };
    }
    return { left: recipeLeft(v.recipe, v.category), right: recipeRight(v.recipe), leftClass: '', rightClass: '' };
  }

  // The spread before (-1) or after (+1) a view; a cook's page sits between home and their recipes.
  function neighbour(v, dir) {
    if (v.kind === 'cook') return dir < 0 ? views[0] : (recipeViewsBy(v.name)[0] || null);
    return views[v.pos + dir] || null;
  }

  function setCategory(el, category) {
    if (category) el.dataset.category = category.id;
    else delete el.dataset.category;
  }

  function setPage(el, html, extraClass, category) {
    el.innerHTML = html;
    el.className = `page ${el === $left ? 'left' : 'right'} ${extraClass}`.trim();
    el.scrollTop = 0;   // a new page starts at the top
    setCategory(el, category);
  }

  function updateChrome() {
    document.querySelectorAll('[data-go="prev"]').forEach((b) => { b.disabled = !neighbour(current, -1); });
    document.querySelectorAll('[data-go="next"]').forEach((b) => { b.disabled = !neighbour(current, 1); });
    setCategory(document.body, current.category);
    document.title = current.kind === 'recipe' ? `${current.recipe.title} · Hand me downs`
      : current.kind === 'chapter' ? `${current.category.label} · Hand me downs`
        : current.kind === 'cook' ? `${current.name} · Hand me downs` : 'Hand me downs';
    updateChapters();
    updateWakeLock();
  }

  // Keep the screen from dimming while a recipe is open, so it stays readable while cooking.
  // Browsers drop the lock when the tab is hidden, so it is requested again on return.
  let wakeLock = null;
  let wakeLockBusy = false;
  async function updateWakeLock() {
    if (!('wakeLock' in navigator) || wakeLockBusy) return;
    const wanted = current && current.kind === 'recipe' && document.visibilityState === 'visible';
    wakeLockBusy = true;
    try {
      if (wanted && !wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      } else if (!wanted && wakeLock) {
        await wakeLock.release();
        wakeLock = null;
      }
    } catch (err) {
      wakeLock = null;   // not allowed right now (e.g. low battery); the next tap or page tries again
    } finally {
      wakeLockBusy = false;
    }
  }
  document.addEventListener('visibilitychange', updateWakeLock);

  function render(v) {
    const s = buildSpread(v);
    setPage($left, s.left, s.leftClass, v.category);
    setPage($right, s.right, s.rightClass, v.category);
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
    if (current && v === current) return;
    if (!current) { render(v); return; }
    if (turning) { queued = v; return; }
    const forward = v.pos > current.pos;
    const bookTop = $book.getBoundingClientRect().top + window.scrollY;
    if (window.scrollY > bookTop - 16) window.scrollTo({ top: Math.max(0, bookTop - 16) });

    if (reducedMotion.matches) { render(v); return; }

    // On narrow screens, slide instead of turning a leaf.
    if (!spreadMode.matches) {
      render(v);
      $book.animate(
        [{ opacity: 0, transform: `translateX(${forward ? 28 : -28}px)` }, { opacity: 1, transform: 'none' }],
        { duration: 260, easing: 'ease-out' });
      return;
    }

    // Turn a leaf: its front is the page that leaves, its back the page that arrives.
    const fromView = current;
    const from = buildSpread(fromView);
    const to = buildSpread(v);
    const leaf = document.createElement('div');
    leaf.className = `leaf ${forward ? 'forward' : 'backward'}`;
    const duration = 720;
    leaf.style.setProperty('--turn-duration', duration + 'ms');
    if (forward) {
      leaf.append(makeFace(from.right, 'right', from.rightClass, 'front-face', fromView.category),
        makeFace(to.left, 'left', to.leftClass, 'back-face', v.category));
      setPage($right, to.right, to.rightClass, v.category);
    } else {
      leaf.append(makeFace(from.left, 'left', from.leftClass, 'front-face', fromView.category),
        makeFace(to.right, 'right', to.rightClass, 'back-face', v.category));
      setPage($left, to.left, to.leftClass, v.category);
    }
    $book.append(leaf);
    turning = true;
    current = v;
    updateChrome();

    const animation = leaf.animate(
      [{ transform: 'rotateY(0deg)' }, { transform: `rotateY(${forward ? -180 : 180}deg)` }],
      { duration, easing: 'cubic-bezier(.45,.05,.25,1)' });
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      if (forward) setPage($left, to.left, to.leftClass, v.category);
      else setPage($right, to.right, to.rightClass, v.category);
      leaf.remove();
      turning = false;
      if (queued) { const q = queued; queued = null; if (q !== current) render(q); }
    };
    animation.onfinish = done;
    animation.oncancel = done;
    // Browsers pause animations in hidden tabs; finish the turn anyway so the book never gets stuck.
    setTimeout(done, duration + 400);
  }

  function goTo(v) {
    if (!v) return;
    const hash = hashFor(v);
    if (location.hash !== hash) location.hash = hash;
    else turnTo(v);
  }

  const step = (dir) => goTo(neighbour(current, dir));

  window.addEventListener('hashchange', () => turnTo(viewFromHash()));

  /* ---------- interaction ---------- */

  document.addEventListener('click', (e) => {
    updateWakeLock();   // some browsers only grant the lock after a tap
    const nav = e.target.closest('[data-go]');
    if (nav) { step(nav.dataset.go === 'next' ? 1 : -1); return; }

    // "Random": open a random recipe from the button's category
    if (e.target.closest('[data-random]') && randomCategory) {
      const options = views.filter((v) => v.kind === 'recipe' && v.category === randomCategory);
      goTo(options[Math.floor(Math.random() * options.length)]);
      return;
    }

    if (current.kind !== 'recipe') return;
    const r = current.recipe;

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
      // Easter egg: ticking off the last step
      if (key.startsWith('s') && set.has(key) && r.steps.every((_, i) => set.has('s' + i))) cheer(current.category);
    }
  });

  // A small "Bon appétit!" sticker with a burst of dots, gone after a few seconds.
  const CHEER_DOTS = ['#3F4900', '#D7EFFF', '#F4DC85', '#351E28', '#F48FB8', '#6B4330'];
  function cheer(category) {
    document.querySelector('.cheer')?.remove();
    const el = document.createElement('div');
    el.className = 'cheer';
    el.setAttribute('role', 'status');
    setCategory(el, category);
    const dots = CHEER_DOTS.concat(CHEER_DOTS).map((colour, i) => {
      const angle = (i / 12) * 360 + Math.random() * 20;
      const distance = 60 + Math.random() * 40;
      return `<span class="cheer-dot" style="--angle:${angle}deg;--distance:${distance}px;background:${colour}" aria-hidden="true"></span>`;
    }).join('');
    el.innerHTML = `${dots}<span class="cheer-text">Bon appétit!</span>`;
    document.body.append(el);
    setTimeout(() => el.remove(), 2800);
  }

  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, select') || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'ArrowLeft') step(-1);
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
    if (quick && Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 2) step(dx < 0 ? 1 : -1);
  }, { passive: true });

  renderChapters();
  render(viewFromHash());
  requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.add('is-ready')));
})();
