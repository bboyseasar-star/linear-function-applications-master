/* 一次関数の活用：図・グラフ・表の描画（DOM に触らず、SVG/HTML の文字列を返す）。
 * 数学座標 → 画面座標の変換は makeFrame() の1か所だけで行う。
 * 正答の計算には使わない（正答は questions.js の関数モデルから求める）。 */
(function () {
  'use strict';

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f1 = v => Math.round(v * 10) / 10;
  const FONT = "Outfit,'BIZ UDPGothic',sans-serif";

  /* ---------- 目盛の間隔 ---------- */
  const STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000];
  function niceStep(range, maxTicks) {
    for (const s of STEPS) if (range / s <= maxTicks) return s;
    return STEPS[STEPS.length - 1];
  }

  /* ---------- 数学座標 → 画面座標（ここだけ） ----------
   * spec: { xMin, xMax, yMin, yMax }、box: { W, H, left, right, top, bottom } */
  function makeFrame(spec, box) {
    const xMin = spec.xMin || 0, yMin = spec.yMin || 0;
    const sx = (box.W - box.left - box.right) / (spec.xMax - xMin);
    const sy = (box.H - box.top - box.bottom) / (spec.yMax - yMin);
    return {
      X: x => f1(box.left + (x - xMin) * sx),
      Y: y => f1(box.H - box.bottom - (y - yMin) * sy),
      xMin, xMax: spec.xMax, yMin, yMax: spec.yMax, box
    };
  }

  // グラフの枠（目盛の上端は、目盛の間隔の倍数に切り上げる）
  function graphSpec(g) {
    const xRange = g.xMax - (g.xMin || 0), yRange = g.yMax - (g.yMin || 0);
    const xStep = g.xStep || niceStep(xRange, g.compact ? 8 : 12);
    const yStep = g.yStep || niceStep(yRange, g.compact ? 5 : 8);
    const xMax = Math.ceil(g.xMax / xStep) * xStep;
    const yMax = Math.ceil(g.yMax / yStep) * yStep;
    const yMin = g.yMin ? Math.floor(g.yMin / yStep) * yStep : 0;
    return { xMin: 0, xMax, yMin, yMax, xStep, yStep };
  }

  /* ---------- 軸の上の数を、重ならないように少しずらす（1次元） ----------
   * items: { o:正しい位置, c:置く位置（はじめは o）, h:半分の大きさ, fixed? }。o の順は変えない。 */
  const LABEL_GAP = 4;
  function spreadLabels(items, gap, lo, hi) {
    const xs = items.slice().sort((a, b) => a.o - b.o);
    for (let it = 0; it < 80; it++) {
      let moved = false;
      for (let i = 0; i + 1 < xs.length; i++) {
        const a = xs[i], b = xs[i + 1], need = a.h + b.h + gap - (b.c - a.c);
        if (need <= 0.01 || (a.fixed && b.fixed)) continue;
        moved = true;
        if (a.fixed) b.c += need; else if (b.fixed) a.c -= need; else { a.c -= need / 2; b.c += need / 2; }
      }
      xs.forEach(t => { if (!t.fixed) t.c = Math.max(lo + t.h, Math.min(hi - t.h, t.c)); });
      if (!moved) break;
    }
    return items;
  }

  /* ---------- 軸の上に書く数の形 ----------
   * 整数・小数第1位までの数はそのまま。それ以外（割り切れない値）は、丸めずに分数 n/d（分母 24 まで）で示す。
   * 返す w は画面上の幅の見積もり（重なりの判定用）。y 軸は整数だけ（分数は x 軸だけで使う）。 */
  // 分数の下はし（x 軸からの距離）：分子の基線 5+0.85ff、横線 +0.28ff+1、分母の基線 +0.98ff+1、分母の下がり 0.25ff
  const FRAC_DROP = ff => 7 + 2.36 * ff;
  function numView(v, fs) {
    const r = Math.round(v);
    if (Math.abs(v - r) < 1e-9) return { s: String(r), w: textWidth(String(r), fs) };
    if (Math.abs(v * 10 - Math.round(v * 10)) < 1e-9) { const t = String(Math.round(v * 10) / 10); return { s: t, w: textWidth(t, fs) }; }
    for (let d = 2; d <= 24; d++) {
      const n = Math.round(v * d);
      if (Math.abs(v * d - n) < 1e-6) { const ff = fs; return { frac: true, n, d, fs: ff, s: `${n}/${d}`, w: Math.max(textWidth(n, ff), textWidth(d, ff)) + 4 }; }
    }
    const t = String(Math.round(v * 100) / 100);
    return { s: t, w: textWidth(t, fs) };
  }

  /* ---------- グラフ（座標平面） ----------
   * model: { kind:'graph', xLabel, yLabel, xUnit, yUnit, xMax, yMax, yMin?, series:[{pts:[[x,y],...], label?, style?}], marks:[{x,y,showX,showY,strong?,hide?}]（示す値だけ。方眼・数のない目もりは描かない）, title, desc }
   * opts: { compact, narrow, idBase }
   *   narrow：スマホ幅（700px 以下）用。枠を小さめ・たて長にして、画面での文字を大きくする（PC 幅では使わない） */
  function graphSvg(model, opts) {
    opts = opts || {};
    const compact = !!opts.compact;
    const spec = graphSpec({ xMax: model.xMax, yMax: model.yMax, yMin: model.yMin, xStep: model.xStep, yStep: model.yStep, compact });
    const narrow = !!opts.narrow;
    // スマホ幅では、4択のグラフは 180×220（ボタンの中で約 0.65 倍）、1つのグラフは 360×300（約 0.9 倍）にして、文字を 12px 以上に見せる
    const W = compact ? (narrow ? 180 : 240) : (narrow ? 360 : 560), H = compact ? (narrow ? 220 : 210) : (narrow ? 300 : 330);
    const fs = compact ? (narrow ? 19 : 17) : (narrow ? 15 : 14); // 4択の小さいグラフでも、画面上で 12px 以上
    const yTickTexts = [];
    for (let v = spec.yMin; v <= spec.yMax + 1e-9; v += spec.yStep) yTickTexts.push(String(v));
    const leftPad = Math.max(...yTickTexts.map(t => t.length)) * fs * 0.62 + 14;
    // 軸の名前はグラフの外（x は目もりの数の下の段、y は上端の外）に置くので、下と上をあける
    // x の軸の名前の基線：目もりの数の下はし（基線 fs+4 ＋ 下がり 0.25fs）から XLB_GAP あけ、名前の上がり（0.95(fs+1)）ぶん下げる
    const XLB_GAP = compact ? (narrow ? 10 : 14) : 8; // 画面で 6px 以上あくように（4択の小さいグラフは 0.5 倍ほどに縮んで表示されることがあるので広め）
    // x 軸の下に分数（たて2段）を書く図は、その高さぶん軸の名前を下げる。4択では4つの図で同じにする（model.fracRoom）ので、目もりの大きさはそろう
    const fracRoom = !!model.fracRoom || (model.marks || []).some(m => !m.hide && m.showX && m.y >= 0 && numView(m.x, fs).frac);
    const xlbOff = (fracRoom ? FRAC_DROP(fs) : fs + 4 + 0.25 * fs) + XLB_GAP + 0.95 * (fs + 1);
    const box = { W, H, left: leftPad, right: compact ? 18 : 54, top: compact ? 26 : 28, bottom: Math.ceil(xlbOff + 0.3 * (fs + 1) + 2) };
    const F = makeFrame(spec, box);
    const id = esc(opts.idBase || 'g');
    const parts = [];
    // 方眼の線・数のない目もりは描かない（数えて答えが出ないように。2026-12-13 よしはるさんの指摘）
    // 軸（矢印つき）
    const ax = F.X(spec.xMax) + (compact ? 12 : 22), ay = F.Y(spec.yMax) - (compact ? 12 : 16);
    parts.push(`<line class="axis" x1="${F.X(0)}" y1="${F.Y(0)}" x2="${ax}" y2="${F.Y(0)}"/><path class="arrow" d="M${ax} ${F.Y(0)} l-8 -4 v8 z"/>`);
    parts.push(`<line class="axis" x1="${F.X(0)}" y1="${F.Y(spec.yMin)}" x2="${F.X(0)}" y2="${ay}"/><path class="arrow" d="M${F.X(0)} ${ay} l-4 8 h8 z"/>`);
    // 原点 O・軸の名前
    parts.push(`<text class="lb axislb xlb" x="${Math.min(ax, W - 2)}" y="${f1(Math.max(F.Y(0), F.Y(spec.yMin)) + xlbOff)}" text-anchor="end" font-size="${fs + 1}"><tspan font-style="italic">x</tspan>${model.xUnit ? `（${esc(model.xUnit)}）` : ''}</text>`);
    parts.push(`<text class="lb axislb ylb" x="${F.X(0) + 8}" y="${F.Y(spec.yMax) - 6}" font-size="${fs + 1}"><tspan font-style="italic">y</tspan>${model.yUnit ? `（${esc(model.yUnit)}）` : ''}</text>`);
    // 示す点（与えた値・読み取る値）：点線で軸へ。数は軸の上に、目もりはその数の所だけ
    const marks = (model.marks || []).filter(m => !m.hide);
    marks.forEach(m => {
      if (m.x !== 0 && m.y !== 0) parts.push(`<path class="guide" d="M${F.X(m.x)} ${F.Y(0)} V${F.Y(m.y)} H${F.X(0)}"/>`);
    });
    marks.forEach(m => { if (m.x !== 0 || m.y !== 0) parts.push(`<circle class="dot" cx="${F.X(m.x)}" cy="${F.Y(m.y)}" r="${compact ? 3 : 4}"/>`); });
    const xItems = [], yItems = [];
    const same = (a, b) => Math.abs(a - b) < 1e-9;
    marks.forEach(m => {
      const cls = m.strong ? 'tl strong' : 'tl';
      if (m.showX && m.x !== 0 && !xItems.some(t => same(t.v, m.x))) { const nv = numView(m.x, fs); xItems.push({ v: m.x, nv, o: F.X(m.x), c: F.X(m.x), h: nv.w / 2, cls, up: m.y < 0 }); }
      if (m.showY && m.y !== 0 && !yItems.some(t => same(t.v, m.y))) yItems.push({ v: m.y, o: F.Y(m.y), c: F.Y(m.y), h: fs * 0.55, cls });
    });
    // 原点 O：ふつうは左下。y が負の図では、左下・左上・右下のうち、数のずれがいちばん小さく、線と重ならない所へ
    const oFs = fs + 1, oW = textWidth('O', oFs), X0 = F.X(0), Y0 = F.Y(0);
    const oBox = pos => {
      const base = pos === 'UL' ? Y0 - 5 : Y0 + fs + 4, x0 = pos === 'LR' ? X0 + 5 : X0 - 6 - oW;
      return { pos, base, x0, x1: x0 + oW, y0: base - 0.85 * oFs, y1: base + 0.2 * oFs };
    };
    const boxHit = (a, b) => !(a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0);
    const segHit = (b, p, q) => { for (let k = 0; k <= 30; k++) { const x = p[0] + (q[0] - p[0]) * k / 30, y = p[1] + (q[1] - p[1]) * k / 30; if (x > b.x0 - 2 && x < b.x1 + 2 && y > b.y0 - 2 && y < b.y1 + 2) return true; } return false; };
    const yBoxHit = b => yItems.some(t => boxHit(b, { x0: X0 - 6 - t.h * 4, x1: X0 - 6, y0: t.o - fs * 0.55 - LABEL_GAP, y1: t.o + fs * 0.55 + LABEL_GAP }));
    const hardHit = b => xItems.some(t => !t.up && boxHit(b, { x0: t.o - t.h - LABEL_GAP, x1: t.o + t.h + LABEL_GAP, y0: Y0 + 4, y1: Y0 + fs + 8 }))
      || (model.series || []).some(sr => sr.pts.some((p, i) => i > 0 && segHit(b, [F.X(sr.pts[i - 1][0]), F.Y(sr.pts[i - 1][1])], [F.X(p[0]), F.Y(p[1])])));
    const guideHit = b => marks.some(m => m.x !== 0 && m.y !== 0 && (segHit(b, [F.X(m.x), Y0], [F.X(m.x), F.Y(m.y)]) || segHit(b, [F.X(m.x), F.Y(m.y)], [X0, F.Y(m.y)])));
    // 置き場所ごとの「まずさ」：左の2か所は、O をよけるために y の数がずれる量。右下は、点線にかかるなら 14（右下の O は白いふちで点線を消して書く）
    const ySpreadFor = b => spreadLabels(yItems.map(t => ({ o: t.o, c: t.o, h: t.h })).concat([{ o: (b.y0 + b.y1) / 2, c: (b.y0 + b.y1) / 2, h: (b.y1 - b.y0) / 2, fixed: true }]), LABEL_GAP, fs * 0.2, H - 2);
    const oCost = b => {
      if (hardHit(b)) return Infinity;
      if (b.pos === 'LR') return guideHit(b) ? 14 : 0;
      if (guideHit(b)) return Infinity;
      if (!yBoxHit(b)) return 0;
      return Math.max(0, ...ySpreadFor(b).filter(t => !t.fixed).map(t => Math.abs(t.c - t.o)));
    };
    const O = F.yMin < 0 ? ['LL', 'UL', 'LR'].map(oBox).reduce((best, b) => (oCost(b) < oCost(best) - 0.5 ? b : best)) : oBox('LL');
    parts.push(`<text class="lb" x="${f1(O.pos === 'LR' ? O.x0 : O.x1)}" y="${f1(O.base)}" text-anchor="${O.pos === 'LR' ? 'start' : 'end'}" font-size="${oFs}" font-style="italic"${O.pos === 'LR' ? ' stroke="#fff" stroke-width="4" paint-order="stroke"' : ''}>O</text>`);
    // 数どうしが近いときは、数だけを少しずらす（目もりは正しい位置のまま）。O とも重ねない
    const oC = (O.y0 + O.y1) / 2;
    spreadLabels(yItems.concat(O.pos !== 'LR' ? [{ o: oC, c: oC, h: (O.y1 - O.y0) / 2, fixed: true }] : []), LABEL_GAP, fs * 0.2, H - 2);
    // 点が x 軸より下にあるときは、その x の数を軸の上に書く（下には線と点線があるため）
    const upItems = xItems.filter(t => t.up), downItems = xItems.filter(t => !t.up);
    spreadLabels(upItems, LABEL_GAP, F.X(0) + 2, W - 2);
    spreadLabels(downItems, LABEL_GAP, F.X(0) - 2, W - 2);
    xItems.forEach(t => {
      parts.push(`<line class="tick" x1="${t.o}" y1="${F.Y(0) - 4}" x2="${t.o}" y2="${F.Y(0) + 4}"/>`);
      // （x 軸より下の点の x が分数になる問題は今はない。出たときは n/d の1行で書く）
      if (t.up) { parts.push(`<text class="${t.cls}" x="${f1(t.c)}" y="${F.Y(0) - 7}" text-anchor="middle" font-size="${fs}">${t.nv.s}</text>`); return; }
      const cx = f1(t.c);
      if (t.nv.frac) {
        // 割り切れない値は分数で（小数に丸めて書かない）。分子・横線・分母をたてに並べる
        const ff = t.nv.fs, nb = f1(F.Y(0) + 5 + ff * 0.85), bar = f1(nb + ff * 0.28 + 1), db = f1(bar + ff * 0.98 + 1), hw = f1(t.nv.w / 2 - 1);
        parts.push(`<text class="${t.cls} fr" x="${cx}" y="${nb}" text-anchor="middle" font-size="${ff}">${t.nv.n}</text><line class="frbar" x1="${f1(t.c - hw)}" y1="${bar}" x2="${f1(t.c + hw)}" y2="${bar}"/><text class="${t.cls} fr" x="${cx}" y="${db}" text-anchor="middle" font-size="${ff}">${t.nv.d}</text>`);
      } else parts.push(`<text class="${t.cls}" x="${cx}" y="${F.Y(0) + fs + 4}" text-anchor="middle" font-size="${fs}">${t.nv.s}</text>`);
    });
    yItems.forEach(t => {
      parts.push(`<line class="tick" x1="${F.X(0) - 4}" y1="${t.o}" x2="${F.X(0) + 4}" y2="${t.o}"/>`);
      parts.push(`<text class="${t.cls}" x="${F.X(0) - 6}" y="${f1(t.c + fs * 0.35)}" text-anchor="end" font-size="${fs}">${numView(t.v, fs).s}</text>`);
    });
    // 関数の線（線の種類でも区別する。色だけに頼らない）
    (model.series || []).forEach((s, k) => {
      const d = s.pts.map((p, i) => `${i ? 'L' : 'M'}${F.X(p[0])} ${F.Y(p[1])}`).join(' ');
      parts.push(`<path class="fn ${s.style || (k ? 'dash' : '')}" d="${d}"/>`);
      if (s.label) {
        const last = s.pts[s.pts.length - 1];
        const lx = Math.min(F.X(last[0]) + 6, W - 4), ly = Math.max(F.Y(last[1]) - 6, fs + 2);
        parts.push(`<text class="lb serieslb" x="${lx}" y="${ly}" text-anchor="${lx > W - 30 ? 'end' : 'start'}" font-size="${fs + 1}">${esc(s.label)}</text>`);
      }
    });
    return wrapSvg(W, H, id, model.title, model.desc, parts.join(''), 'graph');
  }

  function wrapSvg(W, H, id, title, desc, body, cls, vb) {
    return `<svg class="fig ${cls || ''}" viewBox="${vb ? vb.join(' ') : `0 0 ${W} ${H}`}" role="img" aria-labelledby="${id}-t ${id}-d" font-family="${FONT}" preserveAspectRatio="xMidYMid meet"><title id="${id}-t">${esc(title || '図')}</title><desc id="${id}-d">${esc(desc || '')}</desc>${body}</svg>`;
  }

  /* ---------- 文字の大きさの見積もり（重なりの判定用） ---------- */
  function textWidth(t, fs) { let w = 0; for (const ch of String(t)) w += /[\x00-\x7F]/.test(ch) ? fs * 0.62 : fs; return w; }
  // 文字の箱 {x0,y0,x1,y1}（cx・cy は文字の中心）
  const tbox = (cx, cy, t, fs) => { const w = textWidth(t, fs); return { x0: cx - w / 2, x1: cx + w / 2, y0: cy - fs * 0.5, y1: cy + fs * 0.5 }; };
  const hit = (a, b, m) => !(a.x1 + m <= b.x0 || b.x1 + m <= a.x0 || a.y1 + m <= b.y0 || b.y1 + m <= a.y0);

  /* ---------- 長方形・台形の動点 ----------
   * opts.compact：4択の横に置く小さい図（文字は大きく、「Pの動き」は出さない） */
  function polySvg(model, opts) {
    const id = esc((opts && opts.idBase) || 'p');
    const compact = !!(opts && opts.compact);
    // narrow：スマホ幅。枠を細めにして文字を大きく見せ、最後に viewBox を中身ぴったりにつめる（上下の余白で 4択が下へ押されないように）
    const narrow = !!(opts && opts.narrow);
    const W = compact ? 300 : (narrow ? 340 : 520), H = compact ? 300 : 300, pad = compact ? 34 : (narrow ? 36 : 46);
    const fsV = compact ? (narrow ? 22 : 26) : (narrow ? 22 : 19), fsS = compact ? (narrow ? 19 : 22) : (narrow ? 18 : 16), fsR = narrow ? 16 : 14;
    const route = !compact && model.route ? `P の動き：${model.route}` : '';
    const padTop = pad + (route ? 30 : 0);
    // 図形の座標（cm）を画面へ。縦横の比は保つ
    const xs = model.points.map(p => p.x), ys = model.points.map(p => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    // 左右の余白：たての辺の長さの札が入る幅を確保する
    const padX = Math.max(pad, ...(model.sides || []).map(sd => textWidth(sd.text, fsS) + 14));
    const s = Math.min((W - 2 * padX) / (maxX - minX), (H - padTop - pad) / (maxY - minY));
    // スマホ幅では上に寄せる（あとで viewBox を中身につめるので、「Pの動き」と図形の間をあけない）
    const ox = (W - (maxX - minX) * s) / 2, oy = padTop + (narrow ? 0 : (H - padTop - pad - (maxY - minY) * s) / 2);
    const P = p => ({ x: f1(ox + (p.x - minX) * s), y: f1(oy + (maxY - p.y) * s) });
    const byName = {};
    model.points.forEach(p => { byName[p.name] = P(p); });
    const parts = [];
    if (model.shade) {
      const pts = model.shade.map(n => byName[n] || P(model.extra[n])).map(q => `${q.x},${q.y}`).join(' ');
      parts.push(`<polygon class="shade" points="${pts}"/>`);
    }
    const outline = model.points.map(p => `${byName[p.name].x},${byName[p.name].y}`).join(' ');
    parts.push(`<polygon class="ln" points="${outline}"/>`);
    const vs = Object.values(byName);
    const cx = (Math.min(...vs.map(q => q.x)) + Math.max(...vs.map(q => q.x))) / 2;
    const cy = (Math.min(...vs.map(q => q.y)) + Math.max(...vs.map(q => q.y))) / 2;
    // 直角の印（となりの2辺の向きに沿って）
    const names = model.points.map(p => p.name);
    (model.rightAngles || []).forEach(n => {
      const i = names.indexOf(n), q = byName[n], a = byName[names[(i + names.length - 1) % names.length]], b = byName[names[(i + 1) % names.length]], k = compact ? 14 : 12;
      const u = (r) => { const L = Math.hypot(r.x - q.x, r.y - q.y) || 1; return { x: (r.x - q.x) / L * k, y: (r.y - q.y) / L * k }; };
      const ua = u(a), ub = u(b);
      parts.push(`<path class="ln thin" d="M${f1(q.x + ua.x)} ${f1(q.y + ua.y)} L${f1(q.x + ua.x + ub.x)} ${f1(q.y + ua.y + ub.y)} L${f1(q.x + ub.x)} ${f1(q.y + ub.y)}"/>`);
    });
    // 文字の置き場所を、重ならないように決める
    const placed = [];
    const inside = b => b.x0 >= 2 && b.x1 <= W - 2 && b.y0 >= 2 && b.y1 <= H - 2;
    const free = b => inside(b) && !placed.some(o => hit(o, b, 6)); // 文字どうしは 6px 以上はなす
    if (route) placed.push({ x0: 8, x1: 8 + textWidth(route, fsR), y0: 20 - fsR, y1: 22 });
    // 頂点の名前：外側へ（ななめ → 横 → たて の順に、空いている所）
    const vOff = compact ? 22 : 22;
    model.points.forEach((p, i) => {
      // 外向き：となりの2頂点へ向かう向きを足して、逆へ（角の二等分線の外側）
      const q = byName[p.name], a = byName[names[(i + names.length - 1) % names.length]], nb = byName[names[(i + 1) % names.length]];
      const ua = { x: a.x - q.x, y: a.y - q.y }, ub = { x: nb.x - q.x, y: nb.y - q.y }, la = Math.hypot(ua.x, ua.y) || 1, lb = Math.hypot(ub.x, ub.y) || 1;
      let ox2 = -(ua.x / la + ub.x / lb), oy2 = -(ua.y / la + ub.y / lb), lo = Math.hypot(ox2, oy2);
      if (lo < 1e-6) { ox2 = q.x - cx; oy2 = q.y - cy; lo = Math.hypot(ox2, oy2) || 1; }
      ox2 /= lo; oy2 /= lo;
      const dx = ox2 < 0 ? -1 : 1, dy = oy2 < 0 ? -1 : 1;
      const cands = [[ox2 * vOff, oy2 * vOff], [dx * vOff, 0], [0, dy * vOff], [ox2 * vOff * 1.4, oy2 * vOff * 1.4]];
      let b = null, c = cands[0];
      for (const cd of cands) { const bb = tbox(q.x + cd[0], q.y + cd[1], p.name, fsV); if (free(bb)) { b = bb; c = cd; break; } }
      if (!b) b = tbox(q.x + c[0], q.y + c[1], p.name, fsV);
      placed.push(b);
      parts.push(`<circle class="dot" cx="${q.x}" cy="${q.y}" r="3"/><text class="lb vname" x="${f1(q.x + c[0])}" y="${f1(q.y + c[1] + fsV * 0.35)}" text-anchor="middle" font-size="${fsV}">${esc(p.name)}</text>`);
    });
    // 動く点 P（例の位置）。直立体
    let pLabel = '';
    if (model.extra && model.extra.P) {
      const q = P(model.extra.P);
      const pcx = q.x + (compact ? 16 : 14), pcy = q.y - (compact ? 14 : 12);
      placed.push(tbox(pcx, pcy, 'P', fsV));
      pLabel = `<circle class="dot pdot" cx="${q.x}" cy="${q.y}" r="5"/><text class="lb" x="${f1(pcx)}" y="${f1(pcy + fsV * 0.35)}" text-anchor="middle" font-size="${fsV}">P</text>`;
    }
    // 辺の長さ：辺の外側へ。重なるときは、さらに外へずらす
    (model.sides || []).forEach(sd => {
      const a = byName[sd.from], b = byName[sd.to];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      let nx = -(b.y - a.y), ny = b.x - a.x;
      const len = Math.hypot(nx, ny) || 1; nx /= len; ny /= len;
      if ((mx + nx * 10 - cx) * nx + (my + ny * 10 - cy) * ny < 0) { nx = -nx; ny = -ny; } // 外向き
      const w = textWidth(sd.text, fsS);
      const base = Math.abs(nx) * (w / 2 + 6) + Math.abs(ny) * (fsS * 0.5 + 6);
      let d = base, bb = null;
      for (let k = 0; k < 10; k++) { const t = tbox(mx + nx * (base + k * 6), my + ny * (base + k * 6), sd.text, fsS); if (free(t)) { d = base + k * 6; bb = t; break; } }
      if (!bb) bb = tbox(mx + nx * d, my + ny * d, sd.text, fsS);
      placed.push(bb);
      parts.push(`<text class="lb val" x="${f1(mx + nx * d)}" y="${f1(my + ny * d + fsS * 0.35)}" text-anchor="middle" font-size="${fsS}">${esc(sd.text)}</text>`);
    });
    if (pLabel) parts.push(pLabel);
    if (route) parts.push(`<text class="lb route" x="8" y="20" text-anchor="start" font-size="${fsR}">${esc(route)}</text>`);
    const cls = 'shape' + (compact ? ' compact' : '') + (narrow ? ' narrow' : '');
    if (!narrow) return wrapSvg(W, H, id, model.title, model.desc, parts.join(''), cls);
    // 中身（図形の頂点・P・文字の箱）の外わく＋余白を viewBox にする
    const ex = vs.concat(model.extra && model.extra.P ? [P(model.extra.P)] : []);
    let x0 = Math.min(...ex.map(q => q.x)) - 6, x1 = Math.max(...ex.map(q => q.x)) + 6, y0 = Math.min(...ex.map(q => q.y)) - 6, y1 = Math.max(...ex.map(q => q.y)) + 6;
    placed.forEach(b => { x0 = Math.min(x0, b.x0); x1 = Math.max(x1, b.x1); y0 = Math.min(y0, b.y0); y1 = Math.max(y1, b.y1); });
    const m = 8;
    x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(W, x1 + m); y1 = Math.min(H, y1 + m);
    return wrapSvg(W, H, id, model.title, model.desc, parts.join(''), cls, [f1(x0), f1(y0), f1(x1 - x0), f1(y1 - y0)]);
  }

  /* ---------- 配置（机・紙テープ・碁石・タイル） ----------
   * 中身の外わくを数えて、viewBox を中身ぴったり（＋余白）にする。
   * viewBox が小さいぶん画面では拡大されるので、文字の大きさと文字まわりのすき間は
   * 「図のわく（opts.box、なければ ARR_REF_W×ARR_REF_H）に入れたときの画面の px」で決め、1単位 U をかけて図の座標に直す。
   * U = max(幅/わくの幅, 高さ/わくの高さ)：そのわくに入れたときの 図の座標→px の倍率の逆数。
   * 文字の大きさで外わくが変わるので、U は数回くり返して決める。図形（碁石・机など）の大きさは変えない。
   * 画面では、下の fitArrangeFigures が実際のわくの大きさで描き直す（画面の幅で表のとなりのわくの幅が変わるため）。 */
  const ARR_REF_W = 400, ARR_REF_H = 420; // 1366×768 の画面で、表と並べたときの図のわく（描き直す前の初期値）
  const ARR_FS = 15, ARR_FS_SMALL = 14;   // 画面の px。グラフ・動点図のラベル（14〜17px）とそろえる
  function arrangeLayout(model, id, U) {
    const parts = [], defs = [];
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    const ext = (x0, y0, x1, y1) => { bx0 = Math.min(bx0, x0); by0 = Math.min(by0, y0); bx1 = Math.max(bx1, x1); by1 = Math.max(by1, y1); };
    const px = v => f1(v * U); // 画面の px → 図の座標
    const label = (cx, base, t, fs, cls) => { parts.push(`<text class="lb ${cls || ''}" x="${f1(cx)}" y="${f1(base)}" text-anchor="middle" font-size="${fs}">${esc(t)}</text>`); const w = textWidth(t, fs); ext(cx - w / 2, base - fs * 0.85, cx + w / 2, base + fs * 0.2); };
    // 今までの中身のすぐ下に、gapPx あけて文字を置く
    const labelBelow = (cx, t, fsPx, gapPx) => { const fs = px(fsPx); label(cx, by1 + px(gapPx) + fs * 0.85, t, fs); };
    // 寸法線（両はしに縦線）
    const dim = (xa, xb, y, t, fsPx, below) => {
      const fs = px(fsPx);
      parts.push(`<path class="ln thin" d="M${f1(xa)} ${y - 6} V${y + 6} M${f1(xb)} ${y - 6} V${y + 6} M${f1(xa)} ${y} H${f1(xb)}"/>`);
      ext(xa, y - 6, xb, y + 6);
      label((xa + xb) / 2, below ? y + 6 + px(4) + fs * 0.85 : y - 2 - px(4), t, fs, 'val');
    };
    let minH = 0;
    if (model.type === 'desks') {
      const n = model.n, p = model.p, dw = 90, dh = 46, x0 = 0, y0 = 30;
      for (let i = 0; i < n; i++) {
        parts.push(`<rect class="obj" x="${x0 + i * dw}" y="${y0}" width="${dw}" height="${dh}" rx="3"/>`);
        for (let k = 0; k < p; k++) {
          const sx = x0 + i * dw + dw * (k + 1) / (p + 1);
          parts.push(`<circle class="seat" cx="${sx}" cy="${y0 - 16}" r="9"/><circle class="seat" cx="${sx}" cy="${y0 + dh + 16}" r="9"/>`);
        }
      }
      parts.push(`<circle class="seat" cx="${x0 - 16}" cy="${y0 + dh / 2}" r="9"/><circle class="seat" cx="${x0 + n * dw + 16}" cy="${y0 + dh / 2}" r="9"/>`);
      ext(x0 - 26, y0 - 26, x0 + n * dw + 26, y0 + dh + 26);
      labelBelow(x0 + n * dw / 2, `机 ${n} 台（○は座る人）`, ARR_FS, 8);
    } else if (model.type === 'tape') {
      const n = model.n, L = model.L, g = model.g, off = 12;
      const s = Math.min(380 / ((L - g) * n + g), 22), h = 30, x0 = 0, y0 = 40;
      const pid = `${id}-hatch`;
      defs.push(`<pattern id="${pid}" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" stroke="#334155" stroke-width="2"/></pattern>`);
      for (let i = 0; i < n; i++) parts.push(`<rect class="obj tape${i % 2}" x="${f1(x0 + i * (L - g) * s)}" y="${y0 + (i % 2) * off}" width="${f1(L * s)}" height="${h}"/>`);
      // のりしろ：となりの2本が重なる所全体（上の帯の上端〜下の帯の下端）に斜線
      for (let i = 1; i < n; i++) parts.push(`<rect class="overlap" x="${f1(x0 + i * (L - g) * s)}" y="${y0}" width="${f1(g * s)}" height="${h + off}" fill="url(#${pid})"/>`);
      const total = ((L - g) * n + g) * s;
      ext(x0, y0, x0 + total, y0 + h + off);
      dim(x0, x0 + L * s, y0 - 12, `${L} cm`, ARR_FS, false);
      const ox = x0 + (L - g) * s;
      dim(ox, ox + g * s, y0 + h + off + 12, `のりしろ ${g} cm`, ARR_FS_SMALL, true);
      labelBelow(x0 + total / 2, `紙テープ ${n} 本`, ARR_FS, 10);
      minH = 150;
    } else if (model.type === 'stones') {
      const n = model.n, sides = model.s, r = 15, step = 42;
      const pts = [];
      if (sides === 4) {
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i === 0 || j === 0 || i === n - 1 || j === n - 1) pts.push([i * step, j * step]);
      } else {
        const hh = step * Math.sqrt(3) / 2;
        for (let row = 0; row < n; row++) for (let k = 0; k <= row; k++) if (row === n - 1 || k === 0 || k === row) pts.push([(k - row / 2) * step, row * hh]);
      }
      pts.forEach(q => { parts.push(`<circle class="stone" cx="${f1(q[0])}" cy="${f1(q[1])}" r="${r}"/>`); ext(q[0] - r, q[1] - r, q[0] + r, q[1] + r); });
      labelBelow((bx0 + bx1) / 2, `1辺に ${n} 個（${sides === 4 ? '正方形' : '正三角形'}）`, ARR_FS, 10);
    } else if (model.type === 'tiles') {
      const n = model.n, t = model.t, sz = 64, x0 = 0, y0 = 40;
      for (let i = 0; i < n; i++) parts.push(`<rect class="obj" x="${x0 + i * sz}" y="${y0}" width="${sz}" height="${sz}"/>`);
      ext(x0, y0, x0 + n * sz, y0 + sz);
      dim(x0, x0 + sz, y0 - 12, `${t} cm`, ARR_FS, false);
      labelBelow(x0 + n * sz / 2, `タイル ${n} 枚`, ARR_FS, 10);
    }
    const m = 8;
    let vx = bx0 - m, vy = by0 - m, vw = bx1 - bx0 + 2 * m, vh = by1 - by0 + 2 * m;
    if (vh < minH) { vy -= (minH - vh) / 2; vh = minH; }
    return { parts, defs, vx, vy, vw, vh };
  }
  function arrangeSvg(model, opts) {
    const idRaw = (opts && opts.idBase) || 'a', id = esc(idRaw);
    const box = (opts && opts.box && opts.box.w > 40 && opts.box.h > 40) ? opts.box : { w: ARR_REF_W, h: ARR_REF_H };
    let U = 1, L = arrangeLayout(model, id, U);
    for (let k = 0; k < 8; k++) {
      const nU = Math.max(L.vw / box.w, L.vh / box.h);
      if (Math.abs(nU - U) < 1e-3) break;
      U = nU; L = arrangeLayout(model, id, U);
    }
    const body = (L.defs.length ? `<defs>${L.defs.join('')}</defs>` : '') + L.parts.join('');
    const data = ` data-arrange="${esc(JSON.stringify(model))}" data-id="${esc(idRaw)}" data-fit="${Math.round(box.w)}x${Math.round(box.h)}"`;
    return `<svg class="fig arrange"${data} viewBox="${f1(L.vx)} ${f1(L.vy)} ${f1(L.vw)} ${f1(L.vh)}" role="img" aria-labelledby="${id}-t ${id}-d" font-family="${FONT}" preserveAspectRatio="xMidYMid meet"><title id="${id}-t">${esc(model.title || '図')}</title><desc id="${id}-d">${esc(model.desc || '')}</desc>${body}</svg>`;
  }

  /* ---------- 配置の図を、画面の実際のわくの大きさで描き直す ----------
   * 上の関数はすべて文字列を返すだけ（DOM に触らない）。ここだけはブラウザでのみ動き、
   * 画面に入った配置の図（svg.arrange）のわくの大きさを見て、文字が 14〜15px に見えるように描き直す。
   * わく（.fig-part）の大きさは図の中身に左右されない（flex:1 1 0／height:100%）ので、描き直しはくり返さない。 */
  function fitArrangeSvg(svg) {
    const part = svg.parentElement;
    if (!part) return;
    const r = part.getBoundingClientRect();
    if (r.width < 40 || r.height < 40) return; // 見えていない
    const key = `${Math.round(r.width)}x${Math.round(r.height)}`;
    if (svg.getAttribute('data-fit') === key) return;
    let model;
    try { model = JSON.parse(svg.getAttribute('data-arrange')); } catch (e) { return; }
    if (!model) return;
    const html = arrangeSvg(model, { idBase: svg.getAttribute('data-id') || 'a', box: { w: r.width, h: r.height } });
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    const fresh = tmp.firstElementChild;
    if (fresh) { fresh.setAttribute('data-fit', key); part.replaceChild(fresh, svg); }
  }
  function installArrangeFit() {
    if (typeof document === 'undefined' || typeof ResizeObserver === 'undefined' || typeof MutationObserver === 'undefined') return;
    const watched = new WeakSet();
    const ro = new ResizeObserver(entries => entries.forEach(en => { const svg = en.target.querySelector(':scope > svg.arrange[data-arrange]'); if (svg) fitArrangeSvg(svg); }));
    const scan = root => {
      if (!root || !root.querySelectorAll) return;
      root.querySelectorAll('svg.arrange[data-arrange]').forEach(svg => {
        const part = svg.parentElement;
        if (part && !watched.has(part)) { watched.add(part); ro.observe(part); }
        fitArrangeSvg(svg);
      });
    };
    const start = () => {
      scan(document.body);
      new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) scan(n.matches && n.matches('svg.arrange') ? n.parentElement : n); }))).observe(document.body, { childList: true, subtree: true });
    };
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  }
  try { installArrangeFit(); } catch (e) { /* 描き直しができなくても、初期値の大きさで表示される */ }

  /* ---------- 表（HTML） ---------- */
  function tableHtml(model) {
    const th = `<tr><th scope="row">${model.xHead}</th>${model.xs.map(v => `<td>${v}</td>`).join('')}${model.more ? '<td>…</td>' : ''}</tr>`;
    const tr = `<tr><th scope="row">${model.yHead}</th>${model.ys.map(v => `<td>${v}</td>`).join('')}${model.more ? '<td>…</td>' : ''}</tr>`;
    return `<table class="vtable"><caption>${esc(model.caption || '')}</caption><tbody>${th}${tr}</tbody></table>`;
  }

  /* ---------- 図の組み立て ---------- */
  // diagram: { parts:[ {kind:'table'|'graph'|'poly'|'arrange', ...} ] }
  function render(diagram, idBase, opts) {
    if (!diagram || !diagram.parts || !diagram.parts.length) return '';
    const compact = !!(opts && opts.compact), narrow = !!(opts && opts.narrow);
    return `<div class="fig-parts n${diagram.parts.length}">` + diagram.parts.map((part, i) => {
      const ib = `${idBase || 'f'}-${i}`;
      if (part.kind === 'table') return `<div class="fig-part table-part">${tableHtml(part)}</div>`;
      if (part.kind === 'graph') return `<div class="fig-part">${graphSvg(part, { idBase: ib, narrow })}</div>`;
      if (part.kind === 'poly') return `<div class="fig-part">${polySvg(part, { idBase: ib, compact, narrow })}</div>`;
      if (part.kind === 'arrange') return `<div class="fig-part">${arrangeSvg(part, { idBase: ib })}</div>`;
      return '';
    }).join('') + '</div>';
  }
  // 4択のグラフ（同じ描画部品を小さく使う）
  function choiceSvg(graph, idBase, opts) { return graphSvg(graph, { compact: true, narrow: !!(opts && opts.narrow), idBase }); }

  window.LinappRenderer = { numView, render, graphSvg, choiceSvg, polySvg, arrangeSvg, tableHtml, makeFrame, graphSpec, niceStep, textWidth };
})();
