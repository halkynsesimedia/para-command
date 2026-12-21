/* Dot Widgets — анимация и поведение. Без зависимостей (Canvas 2D).
   Подключи после разметки. Сам оживляет каждый .bd-dot (и появившиеся позже). Вручную: Buddilov.dot.mount(element)
   Какой виджет — data-widget: steps | sleep | heart | focus | weather | training. Данные — data-атрибуты (см. README).
   - steps: цифры собираются из переворачивающихся дисков; наведи на график — шаги за час; element.bdDot.set(8690) — новое значение.
   - sleep: точки засыпаются в столбцы фаз; наведи на столбец — длительность фазы; клик — пересыпать.
   - heart: живой осциллограф пульса.
   - focus: настоящий таймер — клик старт/пауза, минуты сгорают клетками; по окончании — событие dot:done.
   - weather: наведи (на телефоне — тап) — цифры перетекают в прогноз на вечер.
   - training: клик — отметить тренировку сегодня: столбец заряжается, серия +1 (повторный клик — отменить). */
(() => {
  const SEL = '.bd-dot';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const CW = 280, CH = 296, PAD = 24, VW = 232;
  const ACC0 = '#8FD3FF', WH = '#EDEDEF', DIM = '#6E6E73', OFF = '#1D1D21', GRID = '#26262B';
  const cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const eOQ = t => 1 - Math.pow(1 - cl(t), 5), eOC = t => 1 - Math.pow(1 - cl(t), 3);
  const eIO = t => { t = cl(t); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  const seeded = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
  const nf = n => Math.round(n).toLocaleString('en-US');
  const hm = m => `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, '0')}m`;
  const NEVER = -1e9;

  // ---------- точечный шрифт 5×7 ----------
  const G = {
    '0': ["01110", "10001", "10011", "10101", "11001", "10001", "01110"], '1': ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
    '2': ["01110", "10001", "00001", "00010", "00100", "01000", "11111"], '3': ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
    '4': ["00010", "00110", "01010", "10010", "11111", "00010", "00010"], '5': ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
    '6': ["00110", "01000", "10000", "11110", "10001", "10001", "01110"], '7': ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
    '8': ["01110", "10001", "10001", "01110", "10001", "10001", "01110"], '9': ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
    'K': ["10001", "10010", "10100", "11000", "10100", "10010", "10001"], '-': ["000", "000", "000", "111", "000", "000", "000"],
    ' ': ["00000", "00000", "00000", "00000", "00000", "00000", "00000"], ':': ["0", "0", "1", "0", "1", "0", "0"], '°': ["111", "101", "111", "000", "000", "000", "000"]
  };
  function lay(s, off = 0) {
    let c = 0; const d = [];
    for (const ch of s) { const g = G[ch] || G[' '], w = g[0].length; for (let r = 0; r < 7; r++) for (let k = 0; k < w; k++) if (g[r][k] === '1') d.push([c + k + off, r]); c += w + 1; }
    return { w: c - 1, d, set: new Set(d.map(p => p[0] + ',' + p[1])) };
  }

  function mount(el) {
    if (el.__bdDot) return; el.__bdDot = true;
    const kind = el.dataset.widget || 'steps', D = el.dataset;
    const cv = document.createElement('canvas'); el.prepend(cv);
    const x = cv.getContext('2d');
    const ACC = getComputedStyle(el).getPropertyValue('--dot-accent').trim() || ACC0;
    let DPR = 1;
    const size = () => { DPR = Math.min(3, (devicePixelRatio || 1) * (el.getBoundingClientRect().width / CW || 1)); cv.width = Math.round(CW * DPR); cv.height = Math.round(CH * DPR); };
    size(); new ResizeObserver(size).observe(el);
    const dot = (X, Y, R, col, a = 1) => { if (a <= 0 || R <= 0) return; x.globalAlpha = a; x.fillStyle = col; x.beginPath(); x.arc(X, Y, R, 0, 6.2832); x.fill(); x.globalAlpha = 1; };
    const txt = (s, X, Y, sz, col, w = 400, al = 'left', a = 1) => { x.globalAlpha = a; x.font = `${w} ${sz}px Geist, system-ui, sans-serif`; x.fillStyle = col; x.textAlign = al; x.textBaseline = 'top'; x.fillText(s, X, Y); x.globalAlpha = 1; };
    const rr = (X, Y, W, H, R) => { x.beginPath(); x.roundRect ? x.roundRect(X, Y, W, H, R) : x.rect(X, Y, W, H); };
    const header = (title, sub, subA = 1) => { txt(title, PAD, PAD + 2, 14, WH, 500); txt(sub, PAD, PAD + 22, 12, DIM, 400, 'left', subA); };
    const now = () => performance.now() / 1000;
    let tA = NEVER, hover = null, inside = false;
    const loc = e => { const r = el.getBoundingClientRect(), k = r.width / CW; return [(e.clientX - r.left) / k, (e.clientY - r.top) / k]; };
    el.addEventListener('pointermove', e => { hover = loc(e); inside = true; wake(); });
    el.addEventListener('pointerleave', () => { hover = null; inside = false; wake(); });
    const emit = (n, d) => el.dispatchEvent(new CustomEvent('dot:' + n, { bubbles: true, detail: d }));
    const vx = PAD, vy = 80;

    // переворот диска: в момент смены состояния диск поворачивается ребром
    function flip(t, trans, litAt, delay) {
      let st = false;
      for (const tr of trans) { const s = tr.t + delay, to = litAt(tr.s); if (t >= s + .2) st = to; else if (t >= s) { if (st !== to) return { p: (t - s) / .2, from: st, to }; return { lit: st }; } else break; }
      return { lit: st };
    }
    function disc(X, Y, R, on, offC, f) {
      if (f.p === undefined) { dot(X, Y, R, f.lit ? on : offC); return; }
      const p = f.p, sx = Math.abs(Math.cos(Math.PI * p)), face = p < .5 ? f.from : f.to;
      x.fillStyle = '#34343A'; x.beginPath(); x.ellipse(X + (p < .5 ? 1 : -1) * R * (1 - sx) * .35, Y, Math.max(R * sx, R * .12), R, 0, 0, 6.2832); x.fill();
      x.fillStyle = face ? on : offC; x.beginPath(); x.ellipse(X, Y, Math.max(R * sx, .4), R, 0, 0, 6.2832); x.fill();
    }

    const W = {
      /* ===== 1. ШАГИ ===== */
      steps() {
        const GOAL = +D.goal || 10000, H = (D.hourly || '0,0,0,0,0,0,180,620,410,240,380,860,640,220,190,420,610,380,160,0,0,0,0').split(',').map(Number);
        while (H.length < 23) H.push(0);
        const HM = Math.max(1, ...H), lv = H.map(v => v ? Math.max(1, Math.round(v / HM * 6)) : 0);
        let n = +D.steps || 0;
        const mk = v => { const s = v >= 10000 ? Math.floor(v / 1000) + 'K' : String(Math.round(v)); const L0 = lay(s); return { num: lay(s, Math.floor((23 - L0.w) / 2)), lv: lv.slice() }; };
        let trans = [{ t: NEVER, s: { num: { set: new Set() }, lv: lv.map(() => 0) } }];
        let pctFrom = n, tPct = NEVER;
        el.bdDot = { set(v) { pctFrom = n; n = v; tPct = now(); trans.push({ t: now(), s: mk(v) }); if (trans.length > 4) trans.shift(); wake(); }, get value() { return n; } };
        return {
          appear(t) { trans.push({ t: t + .2, s: mk(n) }); },
          busy: t => t - trans[trans.length - 1].t < 1.6 || inside,
          draw(t) {
            header('Steps', new Date().toLocaleDateString('en-US', { weekday: 'long' }));
            const P = 10, R = 4;
            for (let col = 0; col < 23; col++) for (let r = 0; r < 7; r++) disc(vx + 6 + col * P, vy + 5 + r * P, R, WH, OFF, flip(t, trans, s => s.num.set.has(col + ',' + r), col * .022 + r * .008));
            const by = vy + 101; let hc = -1;
            if (hover && hover[1] > by - 10 && hover[1] < by + 60) hc = cl(Math.round((hover[0] - vx - 6) / P), 0, 22);
            for (let col = 0; col < 23; col++) for (let r = 0; r < 6; r++) disc(vx + 6 + col * P, by + r * P, R, col === hc ? WH : ACC, OFF, flip(t, trans, s => 5 - r < s.lv[col], .12 + col * .022 + (5 - r) * .01));
            if (hc >= 0) { txt(`${String(hc).padStart(2, '0')}:00`, vx, vy + 176, 12, DIM); txt(nf(H[hc]) + ' steps', vx + VW, vy + 176, 12, WH, 500, 'right'); }
            else { const v = pctFrom + (n - pctFrom) * eOQ((t - tPct) / .6); txt('of ' + nf(GOAL).replace(/,/g, ' '), vx, vy + 176, 12, DIM); txt(Math.round(v / GOAL * 100) + '%', vx + VW, vy + 176, 12, WH, 500, 'right'); }
          }
        };
      },
      /* ===== 2. СОН ===== */
      sleep() {
        const ph = (D.phases || 'Deep:84,Light:204,REM:120,Awake:24').split(',').map(s => { const [n, m] = s.split(':'); return { n: n.trim(), m: +m || 0 }; }).slice(0, 4);
        const MX = Math.max(...ph.map(p => p.m), 1), STY = [[ACC, 1], [WH, .85], [ACC, .45], [DIM, 1]];
        ph.forEach((p, i) => { p.h = Math.max(1, Math.round(p.m / MX * 17)); p.c = STY[i][0]; p.a = STY[i][1]; });
        const total = ph.filter(p => !/awake/i.test(p.n)).reduce((s, p) => s + p.m, 0);
        const SP = 9, SG = (VW - 4 * (4 * SP + 2 * 4.5)) / 3, gx = g => vx + 4.5 + g * (4 * SP + 9 + SG);
        let grains = [], tPour = NEVER, tOut = NEVER;
        const build = t0 => { const rnd = seeded(7 + Math.floor(t0 * 10) % 97); grains = []; ph.forEach((p, g) => { for (let r = 0; r < p.h; r++) for (let k = 0; k < 5; k++) grains.push({ g, r, k, o: r + rnd() * 1.6, j: rnd() }); }); grains.sort((a, b) => a.o - b.o).forEach((q, i) => q.s = t0 + i * .0135 * (reduce ? 0 : 1)); tPour = t0; };
        el.addEventListener('click', () => { const t = now(); if (t - tPour < 1.2) return; tOut = t; build(t + .7); wake(); });
        return {
          appear(t) { build(t + .3); },
          busy: t => t - tPour < 2.6 || inside,
          draw(t) {
            let hg = -1; if (hover) for (let g = 0; g < 4; g++) if (hover[0] > gx(g) - 10 && hover[0] < gx(g) + 4 * SP + 10) hg = g;
            header('Sleep', hg >= 0 ? `${ph[hg].n} · ${hm(ph[hg].m)}` : hm(total));
            const floor = vy + 162;
            for (let g = 0; g < ph.length; g++) { for (let r = 0; r < 18; r++) for (let k = 0; k < 5; k++) dot(gx(g) + k * SP, floor - 4.5 - r * SP, 1.5, GRID); txt(ph[g].n, gx(g) - 4.5 + (4 * SP + 9) / 2, vy + 176, 12, g === hg ? WH : DIM, g === hg ? 500 : 400, 'center'); }
            x.save(); rr(vx - 6, vy - 2, VW + 12, 166, 0); x.clip();
            const gA = 2600;
            const fall = tOut > NEVER && t < tPour ? t - tOut : -1;
            if (fall >= 0) { // старые зёрна высыпаются вниз
              for (const p of ph.map((p, g) => g)) for (let r = 0; r < ph[p].h; r++) for (let k = 0; k < 5; k++) { const d = Math.max(0, fall - r * .028); dot(gx(p) + k * SP, floor - 4.5 - r * SP + .5 * gA * d * d, 3.4, ph[p].c, ph[p].a); }
            } else for (const q of grains) {
              if (t < q.s) continue; const p = ph[q.g];
              const X = gx(q.g) + q.k * SP, ty = floor - 4.5 - q.r * SP, sy = vy - 6, Dd = ty - sy, fd = Math.sqrt(2 * Dd / gA), lt = t - q.s;
              let Y, a = 1; if (lt < fd && !reduce) { Y = sy + .5 * gA * lt * lt; a = cl(lt / .08); } else { const b = lt - fd; Y = ty - (reduce ? 0 : Math.max(0, Math.sin(cl(b / .16) * Math.PI)) * 2.2 * (1 - cl(b / .16))); }
              dot(X, Y, 3.4, p.c, a * p.a * (hg >= 0 && hg !== q.g ? .35 : 1));
            }
            x.restore();
          }
        };
      },
      /* ===== 3. ПУЛЬС ===== */
      heart() {
        const B0 = +D.bpm || 72, BEAT = 60 / B0, SW = 4, COLS = 29, ROWS = 13, DT = SW / COLS;
        const ecg = s => { const p = ((s % BEAT) + BEAT) % BEAT / BEAT, g = (c, w, h) => h * Math.exp(-Math.pow((p - c) / w, 2)); return g(.12, .035, .12) - g(.30, .008, .18) + g(.33, .011, 1) - g(.365, .01, .32) + g(.58, .055, .26); };
        const rnd = seeded(3), bpm = Array.from({ length: 16 }, () => B0 + Math.round((rnd() - .5) * 4));
        const lay3 = {}; const L3 = s => lay3[s] || (lay3[s] = lay(s));
        return {
          appear() {}, busy: () => true,
          draw(t) {
            header('Heart rate', D.status || 'Resting');
            const b = Math.floor(t / BEAT) % bpm.length, bt = Math.floor(t / BEAT) * BEAT + .33 * BEAT;
            const fl = reduce ? 0 : t >= bt ? Math.exp(-(t - bt) / .25) : Math.exp(-(t - bt + BEAT) / .25);
            const L1 = L3(String(bpm[b])); for (const [cc, r] of L1.d) dot(vx + 3 + cc * 6, vy + 3 + r * 6, 2.2, WH, .75 + .25 * fl);
            txt('BPM', vx + L1.w * 6 + 16, vy + 26, 12, DIM); txt(`↑ ${D.max || 142}  ↓ ${D.min || 51}`, vx + VW, vy + 26, 12, DIM, 400, 'right');
            const sy = vy + 64, sx = vx + 4, toRow = v => cl(Math.round((1.08 - v) / 1.5 * (ROWS - 1)), 0, ROWS - 1);
            for (let col = 0; col < COLS; col++) {
              const tp = Math.floor((t - col * DT) / SW) * SW + col * DT, age = t - tp;
              let mn = 9, mx = -9; for (let i = 0; i <= 8; i++) { const v = ecg(tp + i * DT / 8); mn = Math.min(mn, v); mx = Math.max(mx, v); }
              const r0 = toRow(mx), r1 = toRow(mn), glow = Math.exp(-age / .7), head = Math.exp(-age / .12);
              for (let r = 0; r < ROWS; r++) { const X = sx + col * 8, Y = sy + 4 + r * 8;
                if (r >= r0 && r <= r1) { dot(X, Y, 2.8, OFF); dot(X, Y, 2.8, ACC, .06 + .94 * glow); if (head > .02) dot(X, Y, 2.8, '#FFFFFF', head * .7); } else dot(X, Y, 1.4, GRID); }
            }
            txt('Last 30 s', vx, vy + 176, 12, DIM); txt(D.zone || 'Normal', vx + VW, vy + 176, 12, WH, 500, 'right');
          }
        };
      },
      /* ===== 4. ФОКУС ===== */
      focus() {
        const MIN = cl(+D.minutes || 30, 1, 30), TOT = MIN * 60, N = MIN, CS = (VW - 9 * 4) / 10, PER = TOT / N;
        let rem = TOT, run = false, last = now(), tRestore = NEVER, session = +D.session || 1;
        el.style.cursor = 'pointer'; el.setAttribute('role', 'button'); el.tabIndex = 0;
        const toggle = () => { if (rem <= 0) rem = TOT; run = !run; last = now(); emit(run ? 'start' : 'pause', { left: rem }); wake(); };
        el.addEventListener('click', toggle); el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
        el.bdDot = { start() { if (!run) toggle(); }, pause() { if (run) toggle(); }, reset() { run = false; rem = TOT; tRestore = now(); wake(); } };
        return {
          appear() {}, busy: t => run || t - tRestore < 1.4,
          draw(t) {
            const dt = Math.min(.25, t - last); last = t;
            if (run) { rem -= dt; if (rem <= 0) { rem = TOT; run = false; tRestore = t; session = session % 4 + 1; emit('done', { session }); } }
            header('Focus', `Session ${session} of 4`);
            const r = Math.ceil(Math.max(0, rem)), mm = String(Math.floor(r / 60)).padStart(2, '0'), ss = String(r % 60).padStart(2, '0');
            const Dg = lay(mm + ':' + ss); for (const [cc, rr2] of Dg.d) dot(vx + 4 + cc * 8, vy + 4 + rr2 * 8, 3, run || rem < TOT ? WH : DIM);
            const gone = (TOT - rem) / PER, restoring = t - tRestore < 1.4;
            for (let i = 0; i < N; i++) {
              const col = i % 10, row = Math.floor(i / 10), X = vx + col * (CS + 4), Y = vy + 84 + row * 24;
              let k = cl(gone - i);
              if (restoring) { const rk = cl((t - tRestore - (N - 1 - i) * .018) / .45); k = 1 - eOQ(rk); }
              if (k > 0 && k < 1 && !restoring) { x.fillStyle = '#202024'; rr(X, Y, CS, 20, 6); x.fill(); x.fillStyle = ACC; rr(X, Y + 20 * k, CS, 20 * (1 - k), 6); x.fill(); continue; }
              if (k >= 1) { const e = restoring ? 1 : eOQ((gone - i - 1) / .25), s = 1 - .62 * e; x.fillStyle = '#202024'; rr(X + CS * (1 - s) / 2, Y + 20 * (1 - s) / 2, CS * s, 20 * s, 6 * s + 1); x.fill(); continue; }
              x.globalAlpha = restoring ? cl(1 - k) : 1; x.fillStyle = WH; rr(X, Y, CS, 20, 6); x.fill(); x.globalAlpha = 1;
            }
            txt(D.label || 'Deep work', vx, vy + 176, 12, DIM);
            txt(run ? `${MIN} min` : rem < TOT ? 'Paused · tap' : 'Tap to start', vx + VW, vy + 176, 12, WH, 500, 'right');
          }
        };
      },
      /* ===== 5. ПОГОДА ===== */
      weather() {
        const parse = s => { const [tmp, sub, hl, a, b] = (s || '').split('|'); return { tmp: (tmp || '0').trim() + '°', sub: sub || '', hl: hl || '', a: a || '', b: b || '' }; };
        const S = [parse(D.now || '4|Now · Overcast|H 6°  L 1°|Wind 6 m/s|Rain 20%'), parse(D.later || '7|18:00 · Light rain|H 9°  L 3°|Wind 8 m/s|Rain 70%')];
        const pairs = (A, B) => { const s = (p, q) => p[1] - q[1] || p[0] - q[0], a = A.d.slice().sort(s), b = B.d.slice().sort(s), n = Math.max(a.length, b.length), o = []; for (let i = 0; i < n; i++) o.push({ a: a[i], b: b[i], i }); return o; };
        const Ls = S.map(s => lay(s.tmp)); const COLS = Math.max(9, Ls[0].w, Ls[1].w), P = COLS > 9 ? 8 : 11;
        let cur = 0, tr = { t: NEVER, set: pairs(Ls[0], Ls[0]) }, tLast = NEVER;
        const go = to => { if (to === cur) return; tr = { t: now(), set: pairs(Ls[cur], Ls[to]) }; cur = to; tLast = now(); wake(); };
        el.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') go(1); });
        el.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') go(0); });
        el.addEventListener('click', e => { if (e.pointerType !== 'mouse') go(cur ? 0 : 1); });
        const off = Date.now() % 60000 / 1000;
        return {
          appear() {}, busy: () => true,
          draw(t) {
            const s = S[cur], sw = cl((t - tLast) / .3);
            header('Weather', s.sub, sw);
            const ox = vx + 5, oy = vy + 5;
            for (let cc = 0; cc < COLS; cc++) for (let r = 0; r < 7; r++) dot(ox + cc * P, oy + r * P, 1.4, GRID);
            for (const q of tr.set) { const e = eIO((t - tr.t - q.i * .012) / (reduce ? .001 : .6)), pa = q.a, pb = q.b; let X, Y, R = 4.2;
              if (pa && pb) { X = ox + (pa[0] + (pb[0] - pa[0]) * e) * P; Y = oy + (pa[1] + (pb[1] - pa[1]) * e) * P - Math.sin(Math.PI * e) * 5; }
              else if (pa) { X = ox + pa[0] * P; Y = oy + pa[1] * P; R = 4.2 * (1 - e); } else { X = ox + pb[0] * P; Y = oy + pb[1] * P; R = 4.2 * e; }
              dot(X, Y, R * (P / 11), WH); }
            txt(s.hl, vx + VW, vy + 4, 12, DIM, 400, 'right', sw);
            const lanes = [{ y: vy + 112, v: 15, c: WH, a: .35 }, { y: vy + 130, v: 22, c: ACC, a: .9 }, { y: vy + 148, v: 30, c: WH, a: .35 }];
            for (const ln of lanes) { const o = reduce ? 0 : ((t + off) * ln.v * (cur ? 1.4 : 1)) % 60;
              for (let X = -60; X < VW + 60; X += 6) { const ph = (((X - o) % 60) + 60) % 60; if (ph >= 30) continue; const XX = vx + X; if (XX < vx || XX > vx + VW) continue; dot(XX, ln.y, 1.8, ln.c, ln.a * cl((XX - vx) / 40) * cl((vx + VW - XX) / 40)); } }
            txt(s.a, vx, vy + 176, 12, DIM, 400, 'left', sw); txt(s.b, vx + VW, vy + 176, 12, WH, 500, 'right', sw);
          }
        };
      },
      /* ===== 6. ТРЕНИРОВКИ ===== */
      training() {
        const days = (D.days || '10,6,9,0,0,0,0').split(',').map(v => cl(+v || 0, 0, 10)), TD = cl(+D.today || 3, 0, 6), DL = 'MTWTFSS';
        let streak = +D.streak || 11, done = days[TD] > 0, tOn = NEVER, tOff = NEVER, tRoll = NEVER, rollFrom = streak;
        el.style.cursor = 'pointer'; el.setAttribute('role', 'button'); el.tabIndex = 0;
        const toggle = () => { const t = now(); rollFrom = streak; tRoll = t; if (!done) { done = true; streak++; tOn = t; } else { done = false; streak--; tOff = t; } emit('training', { done, streak }); wake(); };
        el.addEventListener('click', toggle); el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
        if (done) tOn = NEVER + 100;
        return {
          appear() {}, busy: t => t - Math.max(tOn, tOff, tRoll) < 2.2 || (!done && !reduce),
          draw(t) {
            header('Training', done ? 'Done today' : 'This week');
            const gx = k => vx + VW / 14 + k * VW / 7, P = 6;
            // одометр серии
            const st = eOQ((t - tRoll) / .5), A = lay(String(rollFrom)), B = lay(String(streak)), up = streak > rollFrom ? 1 : -1;
            x.save(); rr(vx - 2, vy - 2, 76, 46, 0); x.clip();
            if (st >= 1) for (const [cc, r] of B.d) dot(vx + 3 + cc * P, vy + 3 + r * P, 2.2, WH);
            else { for (const [cc, r] of A.d) dot(vx + 3 + cc * P, vy + 3 + r * P - up * st * 46, 2.2, WH); for (const [cc, r] of B.d) dot(vx + 3 + cc * P, vy + 3 + r * P + up * (1 - st) * 46, 2.2, ACC); }
            x.restore();
            txt('day streak', vx + Math.max(A.w, B.w) * P + 16, vy + 26, 12, DIM);
            for (let k = 0; k < 7; k++) {
              for (let r = 0; r < 10; r++) { const X = gx(k), Y = vy + 66 + (9 - r) * 11;
                if (k === TD) {
                  let a = 0, s = 1; const on = tOn + r * .07 * (reduce ? 0 : 1), off = tOff + (9 - r) * .04 * (reduce ? 0 : 1);
                  if (done) { a = cl((t - on) / .12); s = 1 + .35 * (1 - eOC((t - on) / .3)); } else if (t - tOff < 1) a = 1 - cl((t - off) / .22);
                  dot(X, Y, 3.2, OFF);
                  if (!done && !reduce) dot(X, Y, 3.2, ACC, .12 * (.5 + .5 * Math.sin(t * 3 - r * .5)));
                  dot(X, Y, 3.2 * s, ACC, a); if (done && t >= on && t < on + .3) dot(X, Y, 3.2 * s, '#FFFFFF', .6 * (1 - (t - on) / .3));
                } else dot(X, Y, 3.2, r < days[k] ? WH : OFF, r < days[k] ? .85 : 1);
              }
              txt(DL[k], gx(k), vy + 176, 12, k === TD ? ACC : DIM, k === TD ? 500 : 400, 'center');
            }
          }
        };
      }
    };
    const w = (W[kind] || W.steps)();
    let raf = 0, visible = false;
    function frame() {
      raf = 0; const t = now();
      x.setTransform(DPR, 0, 0, DPR, 0, 0); x.clearRect(0, 0, CW, CH); w.draw(t);
      if (visible && w.busy(t)) raf = requestAnimationFrame(frame);
    }
    function wake() { if (!raf) raf = requestAnimationFrame(frame); }
    new IntersectionObserver(es => { visible = es[0].isIntersecting; if (visible && tA === NEVER) { tA = now(); w.appear(tA); } if (visible) wake(); }, { threshold: .25 }).observe(el);
    (document.fonts && document.fonts.ready || Promise.resolve()).then(wake);
    frame();
  }

  const scan = n => { if (n.matches && n.matches(SEL)) mount(n); if (n.querySelectorAll) n.querySelectorAll(SEL).forEach(mount); };
  const boot = () => {
    scan(document);
    new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => n.nodeType === 1 && scan(n)))).observe(document.documentElement, { childList: true, subtree: true });
  };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', boot) : boot();
  window.Buddilov = window.Buddilov || {};
  window.Buddilov.dot = { mount };
})();
