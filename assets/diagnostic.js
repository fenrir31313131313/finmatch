/* FINMATCH — Diagnostic engine */
(function () {
  const state = { step: 0, data: {} };
  const STEPS = 3; // form steps (result is step index 3)

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  function fmtMAD(n) { return new Intl.NumberFormat('fr-FR').format(Math.round(n)) + ' MAD'; }

  // ---- range live labels ----
  document.addEventListener('input', (e) => {
    if (e.target.matches('input[type=range]')) {
      const out = $('#' + e.target.dataset.out);
      if (out) out.textContent = fmtMAD(+e.target.value);
    }
  });

  // ---- radio card selection ----
  document.addEventListener('click', (e) => {
    const card = e.target.closest('.opt');
    if (!card) return;
    const group = card.dataset.group;
    $$('.opt[data-group="' + group + '"]').forEach(o => o.classList.remove('sel'));
    card.classList.add('sel');
    const input = $('input[name="' + group + '"]', card);
    if (input) input.checked = true;
  });

  function gather() {
    const d = {};
    $$('#fmForm [name]').forEach(el => {
      if (el.type === 'radio') { if (el.checked) d[el.name] = el.value; }
      else d[el.name] = el.value;
    });
    return d;
  }

  function validStep(idx) {
    const panel = $$('.fstep')[idx];
    // require any radio groups present to have a selection
    const groups = new Set($$('input[type=radio]', panel).map(r => r.name));
    for (const g of groups) {
      if (!$('input[name="' + g + '"]:checked', panel)) return g;
    }
    return null;
  }

  function setStep(idx) {
    state.step = idx;
    $$('.fstep').forEach((p, i) => p.classList.toggle('active', i === idx));
    // progress
    $$('.pbar-step').forEach((s, i) => {
      s.classList.toggle('done', i < idx);
      s.classList.toggle('current', i === idx);
    });
    const pct = (idx / STEPS) * 100;
    $('#pbarFill').style.width = pct + '%';
    // buttons
    $('#btnPrev').style.visibility = idx === 0 ? 'hidden' : 'visible';
    $('#btnNext').textContent = idx === STEPS - 1 ? 'Voir mes recommandations' : 'Suivant';
    $('#btnNext .ar') && null;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  window.fmNext = function () {
    const bad = validStep(state.step);
    if (bad) {
      const el = $('.opt[data-group="' + bad + '"]');
      const wrap = el ? el.closest('.field') : null;
      if (wrap) { wrap.classList.add('err'); setTimeout(() => wrap.classList.remove('err'), 1600); }
      return;
    }
    if (state.step < STEPS - 1) setStep(state.step + 1);
    else showResult();
  };
  window.fmPrev = function () { if (state.step > 0) setStep(state.step - 1); };
  window.fmRestart = function () {
    $('#fmForm').reset();
    $$('.opt').forEach(o => o.classList.remove('sel'));
    $('#fmResult').classList.remove('show');
    $('#fmCard').style.display = '';
    $$('input[type=range]').forEach(r => { r.value = r.defaultValue; const o = $('#' + r.dataset.out); if (o) o.textContent = fmtMAD(+r.value); });
    setStep(0);
  };

  // ---- scoring ----
  function compute(d) {
    const montant = +d.montant || 300000;
    const ca = +d.ca || 0;
    const apport = +d.apport || 0;
    let s = 38;

    const apportRatio = apport / montant;
    s += Math.min(22, apportRatio * 55);              // self-funding
    if (ca > 0) s += Math.min(14, (ca / montant) * 14); // existing revenue
    const stade = { idee: 2, amorcage: 7, croissance: 13, etabli: 16 }[d.stade] ?? 6;
    s += stade;
    const exp = { none: 0, low: 5, mid: 9, high: 13 }[d.experience] ?? 4;
    s += exp;
    const dette = { aucun: 6, modere: 3, eleve: -4 }[d.dette] ?? 2;
    s += dette;
    s = Math.max(28, Math.min(97, Math.round(s)));

    // solutions
    const halal = d.pref === 'halal';
    const conv = d.pref === 'conv';
    const risk = d.risk; // prudent / equilibre / audacieux
    const sols = [];

    function add(o) { sols.push(o); }

    if (!halal) add({
      key: 'credit', name: 'Crédit bancaire TPE', tag: 'Conventionnel', cls: 'tag--subv',
      base: 52 + apportRatio * 30 + (ca > 0 ? 16 : -6) + (d.dette === 'eleve' ? -14 : 6) + stade,
      note: 'Crédit d\'investissement avec garantie Tamwilcom.'
    });

    add({
      key: 'part', name: 'Finance participative (Mourabaha)', tag: 'Islamique', cls: 'tag--islamic',
      base: 50 + (halal ? 34 : conv ? -30 : 6) + apportRatio * 26 + (ca > 0 ? 12 : 0) + stade * 0.6,
      note: 'Solution conforme à la Charia via une banque participative.'
    });

    add({
      key: 'subv', name: 'Subvention publique (Maroc PME · Intelaka)', tag: 'Public', cls: 'tag--gold',
      base: 58 + (d.stade === 'idee' || d.stade === 'amorcage' ? 22 : 4) + (montant < 1500000 ? 10 : -8) + exp * 0.6,
      note: 'Aides et primes de l\'État, sans remboursement pour une part.'
    });

    add({
      key: 'invest', name: 'Investisseurs & Business Angels', tag: 'Equity', cls: 'tag--subv',
      base: 40 + (d.stade === 'croissance' ? 22 : d.stade === 'amorcage' ? 10 : -6) + (montant > 1000000 ? 16 : -4) + (risk === 'audacieux' ? 16 : risk === 'equilibre' ? 6 : -8) + exp * 0.7,
      note: 'Ouverture du capital à des fonds ou des angels.'
    });

    add({
      key: 'crowd', name: 'Crowdfunding', tag: 'Communauté', cls: 'tag--neutral',
      base: 46 + (d.stade === 'idee' || d.stade === 'amorcage' ? 16 : -2) + (montant < 800000 ? 14 : -10) + (risk === 'prudent' ? -4 : 6),
      note: 'Financement participatif en don, prêt ou capital.'
    });

    sols.forEach(o => { o.match = Math.max(35, Math.min(97, Math.round(o.base))); });
    sols.sort((a, b) => b.match - a.match);
    return { score: s, sols: sols.slice(0, 4) };
  }

  function scoreLabel(s) {
    if (s >= 78) return { t: 'Très finançable', n: 'Votre dossier est solide. Plusieurs pistes correspondent à votre profil.' };
    if (s >= 60) return { t: 'Finançable', n: 'De bonnes options s\'offrent à vous. Quelques points renforceraient votre dossier.' };
    return { t: 'À renforcer', n: 'Des leviers existent. Travaillez votre apport et votre dossier pour élargir vos options.' };
  }

  function showResult() {
    const d = gather();
    state.data = d;
    const { score, sols } = compute(d);
    const lab = scoreLabel(score);

    $('#fmCard').style.display = 'none';
    const res = $('#fmResult');
    res.classList.add('show');
    $('#resLabel').textContent = lab.t;
    $('#resNote').textContent = lab.n;

    // recommendations — rows are visible by default; bars animate from 0 -> final
    const list = $('#resList');
    list.innerHTML = '';
    sols.forEach((o, i) => {
      const row = document.createElement('div');
      row.className = 'reco-row';
      row.innerHTML =
        '<div class="reco-rank">' + (i + 1) + '</div>' +
        '<div class="reco-main"><div class="reco-top"><b>' + o.name + '</b>' +
        '<span class="tag ' + o.cls + '">' + o.tag + '</span></div>' +
        '<p>' + o.note + '</p>' +
        '<div class="reco-bar"><span style="width:0%" data-w="' + o.match + '"></span></div></div>' +
        '<div class="reco-pct">' + o.match + '%</div>';
      list.appendChild(row);
    });

    // ring + score — final state set statically (robust), with an additive
    // animation for browsers that run it.
    const ring = $('#resRing');
    const num = $('#resScore');
    const C = 2 * Math.PI * 70;
    const endOffset = C * (1 - score / 100);
    const color = score >= 78 ? 'var(--emerald)' : score >= 60 ? 'var(--gold)' : '#e0883a';
    ring.style.strokeDasharray = C;
    ring.style.stroke = color;
    ring.style.strokeDashoffset = endOffset;    // FINAL value committed (no transition yet)
    num.textContent = score;                    // FINAL value shown immediately
    $$('#resList .reco-bar span').forEach(s => { s.style.width = s.dataset.w + '%'; });

    // additive flourish: replay from start, only where motion is allowed
    if (window.matchMedia && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      requestAnimationFrame(() => {
        ring.style.transition = 'none';
        ring.style.strokeDashoffset = C;
        $$('#resList .reco-bar span').forEach(s => { s.style.transition = 'none'; s.style.width = '0%'; });
        void ring.getBoundingClientRect();
        requestAnimationFrame(() => {
          ring.style.transition = 'stroke-dashoffset 1.5s cubic-bezier(.16,1,.3,1)';
          ring.style.strokeDashoffset = endOffset;
          $$('#resList .reco-bar span').forEach(s => { s.style.transition = 'width 1s cubic-bezier(.16,1,.3,1)'; s.style.width = s.dataset.w + '%'; });
          let startT = null;
          (function tick(now) {
            if (startT === null) startT = now;
            const p = Math.min(1, (now - startT) / 1300);
            num.textContent = Math.round(score * (1 - Math.pow(1 - p, 3)));
            if (p < 1) requestAnimationFrame(tick); else num.textContent = score;
          })(performance.now());
        });
      });
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    setStep(0);
    $$('input[type=range]').forEach(r => { const o = $('#' + r.dataset.out); if (o) o.textContent = fmtMAD(+r.value); });
  });
})();
