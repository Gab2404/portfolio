// ── Config ────────────────────────────────────────────────────────────────────
// "/api" derrière Nginx, sinon l'API locale (Live Server, python -m http.server…).
const IS_DEV_SERVER = location.protocol === 'file:' || ['5500', '3000', '8000'].includes(location.port);
const API_BASE = IS_DEV_SERVER ? 'http://localhost:5211/api' : '/api';

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const SECTIONS = ['apropos', 'competences', 'projets', 'contact'];
const OUT_MS = 220;
const IN_MS = 520;

const main = $('#page-content');
const header = $('.site-header');
const ind = $('.ind');
const drawer = $('#drawer');
const burger = $('.burger');

// ── Navigation sans rechargement, avec un fondu sobre ─────────────────────────
let navigating = false;
const samePage = (a, b) => (a === '/index.html' ? '/' : a) === (b === '/index.html' ? '/' : b);

function isInternal(a) {
  if (!a || !a.href || a.target === '_blank' || a.hasAttribute('download')) return false;
  const u = new URL(a.href, location.href);
  return u.origin === location.origin && (u.pathname === '/' || u.pathname.endsWith('.html'));
}

function scrollToHash(hash, instant) {
  const el = hash && document.getElementById(decodeURIComponent(hash.slice(1)));
  if (el) el.scrollIntoView({ behavior: instant || reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
}

async function go(href, push = true) {
  const u = new URL(href, location.href);
  if (samePage(u.pathname, location.pathname)) {
    if (push && u.hash !== location.hash) history.pushState(null, '', u.pathname + u.hash);
    if (u.hash) scrollToHash(u.hash);
    else window.scrollTo({ top: 0, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
    return;
  }
  if (navigating) return;
  navigating = true;
  const motion = !reduceMotion.matches;
  try {
    const page = fetch(u.pathname).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); });
    if (motion) { main.classList.add('leaving'); await wait(OUT_MS); }
    const doc = new DOMParser().parseFromString(await page, 'text/html');
    const next = doc.getElementById('page-content');
    if (!next) throw new Error('page sans contenu');

    main.innerHTML = next.innerHTML;
    document.title = doc.title;
    document.body.dataset.page = doc.body.dataset.page || '';
    const desc = doc.querySelector('meta[name="description"]');
    if (desc) $('meta[name="description"]').setAttribute('content', desc.getAttribute('content'));
    if (push) history.pushState(null, '', u.pathname + u.hash);

    window.scrollTo({ top: 0, behavior: 'instant' });
    if (motion) {
      main.classList.remove('leaving');
      main.classList.add('pre');
      void main.offsetWidth; // fige l'état de départ avant de lancer l'entrée
      main.classList.add('entering');
      main.classList.remove('pre');
    }
    initPage();
    if (u.hash) scrollToHash(u.hash, true);
    else main.focus({ preventScroll: true });
    if (motion) { await wait(IN_MS); main.classList.remove('entering'); }
  } catch (err) {
    console.error('[navigation]', err);
    location.href = u.href; // repli : chargement classique
  } finally {
    navigating = false;
  }
}

// ── Menu : section active et trait qui glisse ─────────────────────────────────
let activeId = null;
let lockUntil = 0;

function moveIndicator() {
  const on = $('.nl.on');
  if (!on || !on.offsetWidth) { ind.style.opacity = '0'; ind.style.width = '0px'; return; }
  ind.style.left = `${on.offsetLeft}px`;
  ind.style.width = `${on.offsetWidth}px`;
  ind.style.opacity = '1';
}

function setActive(id) {
  activeId = id;
  $$('.nl').forEach((a) => {
    const on = a.dataset.section === id;
    a.classList.toggle('on', on);
    if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
  });
  moveIndicator();
}

function spy() {
  header.classList.toggle('scrolled', scrollY > 8);
  if (document.body.dataset.page === 'project') { if (activeId !== 'projets') setActive('projets'); return; }
  if (Date.now() < lockUntil) return;
  let cur = '';
  SECTIONS.forEach((id) => {
    const el = document.getElementById(id);
    if (el && el.getBoundingClientRect().top < innerHeight * 0.4) cur = id;
  });
  // la dernière section ne remonte jamais assez haut : en bas de page, c'est elle
  if (scrollY > 0 && innerHeight + scrollY >= document.documentElement.scrollHeight - 2) cur = SECTIONS[SECTIONS.length - 1];
  if (cur !== activeId) setActive(cur);
}

// ── Pages projet : barre de progression et sommaire ───────────────────────────
function readingUpdate() {
  const bar = $('.progress span');
  if (!bar) return;
  const max = document.documentElement.scrollHeight - innerHeight;
  bar.style.width = `${max > 0 ? Math.min(100, (scrollY / max) * 100) : 0}%`;
  const links = $$('.toc-link');
  let cur = links[0];
  links.forEach((l) => {
    const target = document.getElementById(l.hash.slice(1));
    if (target && target.getBoundingClientRect().top < innerHeight * 0.35) cur = l;
  });
  links.forEach((l) => l.classList.toggle('on', l === cur));
}

let ticking = false;
function onScroll() {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => { spy(); readingUpdate(); ticking = false; });
}

function initPage() {
  activeId = null;
  spy();
  readingUpdate();
}

// ── Menu mobile ───────────────────────────────────────────────────────────────
function openDrawer() {
  drawer.hidden = false;
  burger.setAttribute('aria-expanded', 'true');
  document.body.style.overflow = 'hidden';
  $('.drawer-close').focus();
}

function closeDrawer(restoreFocus = true) {
  if (drawer.hidden) return;
  drawer.hidden = true;
  burger.setAttribute('aria-expanded', 'false');
  document.body.style.overflow = '';
  if (restoreFocus) burger.focus({ preventScroll: true });
}

// ── CV : aperçu dans une fenêtre, puis téléchargement ─────────────────────────
// Une image plutôt qu'un <iframe> du PDF : les navigateurs mobiles n'affichent pas les PDF intégrés.
let cvModal = null;
function openCv() {
  closeDrawer(false);
  if (!cvModal) {
    document.body.insertAdjacentHTML('beforeend', `
      <dialog class="cv-modal" aria-labelledby="cv-title">
        <div class="cv-head">
          <h2 id="cv-title">Mon CV</h2>
          <a href="/cv.pdf" class="btn btn-accent" download="CV_Gabriel_Queau.pdf">Télécharger le PDF</a>
          <button type="button" class="cv-close" aria-label="Fermer l'aperçu du CV">
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 3l12 12M15 3L3 15" /></svg>
          </button>
        </div>
        <div class="cv-body">
          <img src="/cv-apercu.png?v=1" width="1588" height="2246" alt="Aperçu du CV de Gabriel Queau. La version texte est dans le PDF à télécharger." />
        </div>
      </dialog>`);
    cvModal = document.body.lastElementChild;
    cvModal.addEventListener('close', () => { document.body.style.overflow = ''; });
    // un clic sur le fond (hors du contenu) ferme la fenêtre
    cvModal.addEventListener('click', (e) => { if (e.target === cvModal) cvModal.close(); });
  }
  document.body.style.overflow = 'hidden';
  cvModal.showModal();
}

// ── Le labo : analyseur de dépôt GitHub ───────────────────────────────────────
function labError(status) {
  if (status === 400) return "Ce lien ne ressemble pas à un dépôt GitHub (https://github.com/utilisateur/depot).";
  if (status === 404) return "Je n'ai pas trouvé de README dans ce dépôt.";
  return "L'analyse n'a pas pu aboutir, réessaie dans un instant.";
}

function renderAnalysis(repoUrl, data) {
  let name = repoUrl;
  try { name = new URL(repoUrl).pathname.replace(/^\/|\.git$/g, '').split('/').slice(0, 2).join('/'); } catch { /* garde l'URL brute */ }
  $('#res-name').textContent = name;
  $('#res-link').href = repoUrl;
  $('#res-objective').textContent = data.objective || data.summary || '';
  const list = $('#res-points');
  list.replaceChildren(...(Array.isArray(data.detailedPoints) ? data.detailedPoints : []).map((pt) => {
    const li = document.createElement('li');
    li.textContent = String(pt);
    return li;
  }));
  $('#res-stack').textContent = (Array.isArray(data.techStack) ? data.techStack : []).join(' · ');
  const box = $('#lab-result');
  box.hidden = false;
  // Chaque ligne apparaît à son tour : --i donne son rang au CSS.
  [$('.lab-result-head', box), $('#res-objective'), ...list.children, $('#res-stack')]
    .forEach((el, i) => el.style.setProperty('--i', i));
  box.classList.remove('reveal');
  void box.offsetWidth; // relance l'animation à chaque nouvelle analyse
  box.classList.add('reveal');
}

async function analyze(form) {
  const input = $('#repo-url', form);
  const btn = $('#analyze-btn', form);
  const status = $('#lab-status');
  const url = input.value.trim();
  status.classList.remove('error');
  if (!url) { status.classList.add('error'); status.textContent = "Colle le lien d'un dépôt GitHub public."; input.focus(); return; }

  btn.disabled = true;
  btn.textContent = 'Analyse…';
  status.textContent = 'Mon API lit le README et prépare la fiche';
  const dots = document.createElement('span');
  dots.className = 'dots';
  dots.setAttribute('aria-hidden', 'true');
  dots.innerHTML = '<i>.</i><i>.</i><i>.</i>';
  status.append(dots);
  $('#lab-result').hidden = true;
  try {
    const res = await fetch(`${API_BASE}/projects/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repoUrl: url }),
    });
    let data = {};
    try { data = await res.json(); } catch { /* réponse non JSON (erreur Nginx) */ }
    if (!res.ok) throw new Error(labError(res.status));
    renderAnalysis(url, data);
    status.textContent = '';
  } catch (err) {
    status.classList.add('error');
    status.textContent = err instanceof TypeError ? "Le serveur ne répond pas pour l'instant." : err.message;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Analyser';
  }
}

// ── Curseur : un point, souris uniquement ─────────────────────────────────────
function initCursor() {
  if (!matchMedia('(pointer: fine)').matches) return;
  const dot = $('.cursor');
  document.documentElement.classList.add('has-cursor');
  let x = 0, y = 0, raf = 0;
  const loop = () => { dot.style.transform = `translate3d(${x}px, ${y}px, 0)`; raf = 0; };
  addEventListener('mousemove', (e) => {
    x = e.clientX; y = e.clientY;
    dot.classList.add('on');
    const t = e.target instanceof Element ? e.target : null;
    const hot = t && t.closest('a, button, label, summary, [role="button"]');
    const text = !hot && t && t.closest('input, textarea, p, li, h1, h2, h3, td, th, pre, figcaption');
    dot.classList.toggle('hot', !!hot);
    dot.classList.toggle('text', !!text);
    if (!raf) raf = requestAnimationFrame(loop);
  }, { passive: true });
  document.addEventListener('mouseout', (e) => { if (!e.relatedTarget) dot.classList.remove('on'); });
  addEventListener('mousedown', () => dot.classList.add('down'));
  addEventListener('mouseup', () => dot.classList.remove('down'));
}

// ── Événements globaux (une seule fois, valables après chaque changement de page)
document.addEventListener('click', (e) => {
  const copy = e.target.closest('.copy');
  if (copy) {
    const text = copy.closest('.code').querySelector('pre').innerText;
    const done = (label) => { copy.textContent = label; setTimeout(() => { copy.textContent = 'Copier'; }, 1600); };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => done('Copié'), () => done('Échec'));
    else done('Échec');
    return;
  }
  if (e.target.closest('.burger')) { openDrawer(); return; }
  if (e.target.closest('.drawer-close')) { closeDrawer(); return; }
  if (e.target.closest('.cv-close')) { cvModal.close(); return; }

  const a = e.target.closest('a');
  if (a && a.hasAttribute('data-cv') && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
    e.preventDefault();
    openCv();
    return;
  }
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !isInternal(a)) return;
  e.preventDefault();
  closeDrawer(false);
  if (a.dataset.section && document.body.dataset.page === 'home') { lockUntil = Date.now() + 900; setActive(a.dataset.section); }
  go(a.href);
});

document.addEventListener('submit', (e) => {
  if (e.target.id !== 'analyzer-form') return;
  e.preventDefault();
  analyze(e.target);
});

document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });
addEventListener('popstate', () => go(location.href, false));
addEventListener('scroll', onScroll, { passive: true });
addEventListener('resize', moveIndicator);

initCursor();
initPage();
if (document.fonts) document.fonts.ready.then(moveIndicator);
