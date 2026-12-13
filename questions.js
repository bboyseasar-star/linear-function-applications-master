/* EX-LINAPP 一次関数の活用：関数モデル → 問題文・表・図・グラフ・正答・ヒント・解説 を同じ値から作る。
 * 1セット＝場面A（生活・数量モデル）5問＋場面B（配置または動点）5問。各場面は ①読み取り ②式化 ③基本求値 ④解釈 ⑤転移。
 * 正答は関数モデル（整数のパラメータ）だけから求める。図の座標は描画にだけ使う。
 * 乱数は seed 付きの mulberry32（Math.random・eval・Function は使わない）。 */
(function () {
  'use strict';
  const COURSE_ID = 'linear-function-applications';
  const RNG_VERSION = 'mulberry32-v1';
  const SCHEMA_VERSION = 2;
  const MAX_RETRY = 50;
  const SET_SIZE = 10;
  const COVERAGE_REQUIRED_GROUPS = ['linapp.model', 'linapp.graph', 'linapp.compare', 'linapp.piecewise_or_moving'];
  const COVERAGE_GROUP_MAP = {
    'linapp.model': ['linapp.table', 'linapp.story', 'linapp.interpret'],
    'linapp.graph': ['linapp.graph'],
    'linapp.compare': ['linapp.compare', 'linapp.integer_boundary'],
    'linapp.piecewise_or_moving': ['linapp.piecewise', 'linapp.moving_area_linear']
  };
  const TAG_GROUP = {};
  Object.keys(COVERAGE_GROUP_MAP).forEach(g => COVERAGE_GROUP_MAP[g].forEach(t => { TAG_GROUP[t] = g; }));
  const R = window.LinappRenderer;

  /* ---------- 乱数（共通仕様 §7） ---------- */
  function utf8(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c >= 0xD800 && c <= 0xDBFF && i + 1 < str.length) { c = 0x10000 + ((c - 0xD800) << 10) + (str.charCodeAt(++i) - 0xDC00); }
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xC0 | c >> 6, 0x80 | c & 63);
      else if (c < 0x10000) out.push(0xE0 | c >> 12, 0x80 | c >> 6 & 63, 0x80 | c & 63);
      else out.push(0xF0 | c >> 18, 0x80 | c >> 12 & 63, 0x80 | c >> 6 & 63, 0x80 | c & 63);
    }
    return out;
  }
  // 各要素を「{byteLength}:{value}」にして連結し、UTF-8 のバイト列に FNV-1a 32bit をかける
  function fnvParts(parts) {
    let h = 2166136261;
    parts.forEach(p => {
      const s = typeof p === 'number' ? String(p >>> 0) : String(p);
      const bytes = utf8(`${utf8(s).length}:${s}`);
      for (const b of bytes) h = Math.imul(h ^ b, 16777619);
    });
    return h >>> 0;
  }
  function mulberry32(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
  const pick = (r, a) => a[Math.floor(r() * a.length)];
  function canonical(v) {
    if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
    return JSON.stringify(v);
  }
  function perm4(idx) { // 0〜23 → 並べ方
    const pool = [0, 1, 2, 3], out = [];
    let n = idx % 24;
    for (let k = 3; k >= 0; k--) { const f = [1, 1, 2, 6][k]; const j = Math.floor(n / f); n %= f; out.push(pool.splice(j, 1)[0]); }
    return out;
  }
  const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; };
  const lcm = (a, b) => a / gcd(a, b) * b;

  /* ---------- 表示の小物 ---------- */
  const M = s => `\\(${s}\\)`;
  const X = M('x'), Y = M('y');
  function fmtLin(a, b) { // ax+b（整数）
    let s = a === 0 ? '' : a === 1 ? 'x' : a === -1 ? '-x' : `${a}x`;
    if (a === 0) return String(b);
    if (b > 0) s += `+${b}`; else if (b < 0) s += `-${-b}`;
    return s;
  }
  const eqL = (a, b) => `y=${fmtLin(a, b)}`;
  const eqM = (a, b) => M(eqL(a, b));
  function fr(n, d) { const g = gcd(n, d) || 1; n /= g; d /= g; if (d < 0) { n = -n; d = -d; } return d === 1 ? String(n) : `\\frac{${n}}{${d}}`; }
  // 小数のおよその値：割り切れる（分母が2と5だけ）なら「=73.5」、割り切れないなら「=36.6⋯」
  function dec(n, d) {
    const g = gcd(n, d) || 1; n /= g; d /= g;
    let q = d; while (q % 2 === 0) q /= 2; while (q % 5 === 0) q /= 5;
    if (q === 1) return `=${n / d}`;
    return `=${(Math.trunc(n / d * 10) / 10).toFixed(1)}\\cdots`;
  }
  const unitHtml = u => (u === 'cm²' ? 'cm<sup>2</sup>' : u);

  /* ---------- 答えの形 ---------- */
  const num = (v, unit, o) => ({ kind: 'integer', latex: String(v), value: v, unit: unit || '', pre: (o && o.pre) || '', lhs: (o && o.lhs) || null });
  const eqn = (a, b) => ({ kind: 'linearExpression', latex: eqL(a, b), a, b, unit: '' });
  const itv = (lo, hi, unit) => ({ kind: 'interval', lo: String(lo), hi: String(hi), loV: lo, hiV: hi, unit: unit || '', variable: 'x' });
  const mN = (code, v, message) => ({ code, type: 'number', value: String(v), message });
  const mE = (code, a, b, message) => ({ code, type: 'equation', value: eqL(a, b), message });

  // ポイントの文の中の x・y・a・b をふくむ式（y=0、x＞30、y=ax+b など）を数式表示にする
  function mathify(t) {
    return String(t || '').replace(/[a-z0-9=+\-＞]+/g, tok => (/[xyab]/.test(tok) && /^[xyab0-9=+\-＞]+$/.test(tok) ? M(tok.replace(/＞/g, '>')) : tok));
  }
  // 4択のグラフに示す数：折れ線の始まり・折れ曲がる点・終わりの x・y だけ（方眼は描かないので、数えて読むことはない）
  function keyMarks(pts) {
    return pts.filter(q => q[0] !== 0 || q[1] !== 0).map(q => ({ x: q[0], y: q[1], showX: q[0] !== 0, showY: q[1] !== 0 })); // 値は丸めない（割り切れない値は図で分数にする）
  }
  // 4択のグラフ。options[0] が正答。perm で並べかえる
  function choiceAnswer(options, permIdx, frame) {
    const order = perm4(permIdx), labels = ['ア', 'イ', 'ウ', 'エ'];
    // どれかの選択肢の x 軸に分数を書くときは、4つとも同じだけ下をあける（4つの図の大きさをそろえる）
    const fracRoom = options.some(o => o.pts.some(p => p[0] !== 0 && p[1] >= 0 && R.numView(p[0], 17).frac));
    let xMax = 0, yMax = 0, yMin = 0;
    options.forEach(o => o.pts.forEach(p => { xMax = Math.max(xMax, p[0]); yMax = Math.max(yMax, p[1]); yMin = Math.min(yMin, p[1]); }));
    const shown = order.map((k, i) => ({
      label: labels[i], code: options[k].code, message: options[k].message || '', correct: k === 0,
      graph: { kind: 'graph', xUnit: frame.xUnit, yUnit: frame.yUnit, xMax, yMax, yMin, series: [{ pts: options[k].pts }], marks: keyMarks(options[k].pts), fracRoom,
        title: `選択肢${labels[i]}のグラフ`, desc: `選択肢${labels[i]}：折れ線が ${options[k].pts.map(p => `(${+p[0].toFixed(2)}, ${+p[1].toFixed(2)})`).join('→')} を通る。` }
    }));
    const correct = shown.find(s => s.correct).label;
    return { kind: 'choice', latex: correct, correct, options: shown, unit: '' };
  }

  /* =====================================================================
   * 場面A
   * =================================================================== */

  /* ===== A1 料金プランの比較（表と文章） ===== */
  const A1 = {
    id: 'A1', scene: 'A', name: '料金プランの比較',
    tags: { 1: 'linapp.table', 2: 'linapp.table', 3: 'linapp.interpret', 4: 'linapp.compare', 5: 'linapp.integer_boundary' },
    gen(r) {
      const a1 = int(r, 4, 12), d = pick(r, [3, 4, 6]), xStar = pick(r, [20, 30, 40, 50, 60]), b2 = pick(r, [100, 150, 200, 250, 300]);
      const m = int(r, 1, 9), dir = r() < 0.5 ? 1 : -1;
      return { a1, a2: a1 + d, b1: b2 + d * xStar, b2, xStar, x3: pick(r, [50, 55, 60, 65, 70, 75, 80, 85, 90]), b2n: b2 + dir * 10 * m };
    },
    valid(p) {
      const d = p.a2 - p.a1, x2 = (p.b1 - p.b2n) / d;
      return p.b2n >= 50 && (p.b1 - p.b2n) % d !== 0 && x2 >= 5 && Math.ceil(x2) !== p.xStar && (p.b1 - p.b2) / d === p.xStar;
    },
    safe: { a1: 8, a2: 12, b1: 360, b2: 200, xStar: 40, x3: 70, b2n: 230 },
    model(p) { return { fA: [p.a1, p.b1], fB: [p.a2, p.b2], table: [10, 20, 30, 40].map(x => [x, p.a1 * x + p.b1]) }; },
    build(p, step) {
      const xs = [10, 20, 30, 40], ys = xs.map(x => p.a1 * x + p.b1), d = p.a2 - p.a1;
      const ctx = `ある店で自転車を借りるときの料金には、AプランとBプランがある。利用時間を ${X} 分、料金を ${Y} 円とする。Aプランの ${X} と ${Y} の関係は下の表のとおりで、${Y} は ${X} の一次関数である。Bプランは、基本料金 ${p.b2} 円に、利用時間1分につき ${p.a2} 円が加わる。`;
      const diagram = { parts: [{ kind: 'table', caption: 'Aプランの利用時間と料金', xHead: `${X}（分）`, yHead: `${Y}（円）`, xs, ys, more: true }] };
      const fA = eqM(p.a1, p.b1), fB = eqM(p.a2, p.b2);
      if (step === 1) return {
        ctx, diagram, ask: 'Aプランで、利用時間が1分増えるごとに、料金は何円ずつ増えますか。', answer: num(p.a1, '円'),
        hints: ['表で、利用時間 ' + X + ' が 10 増えると、料金 ' + Y + ' がいくら増えているかを見よう。', '変化の割合 ＝ （' + Y + ' の増加量）÷（' + X + ' の増加量）。' + X + ' の増加量は 1 ではなく 10 だよ。'],
        solution: `${X} が 10 増えると ${Y} は ${ys[1] - ys[0]} 増える。1分あたりでは ${M(`${ys[1] - ys[0]}\\div10=${p.a1}`)}。答え ${p.a1} 円`,
        point: '変化の割合は、y の増加量を x の増加量でわって求める。',
        matchers: [mN('LINAPP-RATE', 10 * p.a1, 'x が 10 増えたときの増え方をそのまま答えていないかな。1分あたりに直そう。')]
      };
      if (step === 2) return {
        ctx, diagram, given: `Aプランは、1分ごとに ${p.a1} 円ずつ増えます。`, ask: `Aプランについて、${Y} を ${X} の式で表しなさい。`, answer: eqn(p.a1, p.b1),
        hints: [`式は ${M('y=ax+b')} の形。${M('a')} は1分ごとの増え方、${M('b')} は ${M('x=0')} のときの料金。`, `${M(`y=${p.a1}x+b`)} に、表の1組（たとえば ${M(`x=10,\\ y=${ys[0]}`)}）を代入して ${M('b')} を求めよう。`],
        solution: `${M(`y=${p.a1}x+b`)} に ${M(`x=10,\\ y=${ys[0]}`)} を代入すると ${M(`${ys[0]}=${10 * p.a1}+b`)}、${M(`b=${p.b1}`)}。よって ${fA}`,
        point: 'b は x=0 のときの y の値。表の最初の値をそのまま b にしない。',
        matchers: [mE('LINAPP-INITIAL', p.a1, ys[0], 'x=10 のときの料金を b にしていないかな。b は x=0 のときの値だよ。'), mE('LINAPP-RATE', 10 * p.a1, p.b1, '傾きは1分あたりの増え方だよ。')]
      };
      if (step === 3) return {
        ctx, diagram, given: `Aプランの式は ${fA} です。`, ask: `Aプランで、料金が ${p.a1 * p.x3 + p.b1} 円になるのは、何分利用したときですか。`, answer: num(p.x3, '分', { lhs: 'x' }),
        hints: [`わかっているのは料金 ${Y}、求めたいのは利用時間 ${X}。`, `式の ${Y} に ${p.a1 * p.x3 + p.b1} を代入して、${X} についての方程式を解こう。`],
        solution: `${M(`${p.a1 * p.x3 + p.b1}=${p.a1}x+${p.b1}`)} より ${M(`${p.a1}x=${p.a1 * p.x3}`)}、${M(`x=${p.x3}`)}。答え ${p.x3} 分`,
        point: '求めたいのが x か y かを確かめてから代入する。',
        matchers: [mN('LINAPP-XY', p.a1 * (p.a1 * p.x3 + p.b1) + p.b1, '料金の値を x に代入していないかな。料金は y だよ。')]
      };
      if (step === 4) return {
        ctx, diagram, given: `Aプランの式は ${fA}、Bプランの式は ${fB} です。`, ask: 'AプランとBプランの料金が等しくなるのは、何分利用したときですか。', answer: num(p.xStar, '分', { lhs: 'x' }),
        hints: [`2つのプランで ${Y}（料金）が等しくなる ${X} を求める。グラフでは2つの直線の交点にあたる。`, `${M(`${fmtLin(p.a1, p.b1)}=${fmtLin(p.a2, p.b2)}`)} という方程式をつくろう。`],
        solution: `${M(`${fmtLin(p.a1, p.b1)}=${fmtLin(p.a2, p.b2)}`)} より ${M(`${d}x=${p.b1 - p.b2}`)}、${M(`x=${p.xStar}`)}。答え ${p.xStar} 分（このときの料金は ${p.a1 * p.xStar + p.b1} 円）`,
        point: '交点の x 座標と y 座標のどちらを問われているかを確かめる。',
        matchers: [mN('LINAPP-XY', p.a1 * p.xStar + p.b1, 'それは等しくなるときの料金（y の値）だよ。求めるのは時間 x。')]
      };
      const x2n = p.b1 - p.b2n, ans = Math.ceil(x2n / d);
      return {
        ctx, diagram, given: `Aプランの式は ${fA} です。Bプランの基本料金が ${p.b2n} 円に変わりました（1分につき ${p.a2} 円は同じ）。`,
        ask: 'AプランのほうがBプランより安くなる（等しい場合はふくまない）のは、最も短くて何分利用したときですか。ただし、利用時間は1分単位で数えます。', answer: num(ans, '分', { lhs: 'x' }),
        hints: ['Aプランのほうが安い ⇔ （Aプランの料金）＜（Bプランの料金）。同じ料金のときはふくまない。', `まず、新しいBプランの式をつくり、2つの料金が等しくなる ${X} を求めよう。整数にならないときは、1分単位で考える。`],
        solution: `新しいBプランは ${eqM(p.a2, p.b2n)}。${M(`${fmtLin(p.a1, p.b1)}=${fmtLin(p.a2, p.b2n)}`)} より ${M(`x=${fr(x2n, d)}`)}（${M(dec(x2n, d))}）。1分あたりの料金はBのほうが高いので、これより長く使うとAが安い。この時間より大きい最小の整数は ${ans}。答え ${ans} 分`,
        point: '「より安い」は等号をふくまない。等しくなる時間が整数でないときは、前後の整数で確かめる。',
        matchers: [mN('LINAPP-DOMAIN', ans - 1, `${ans - 1} 分ではまだBプランのほうが安いよ。等しくなる時間より後の整数を選ぼう。`)]
      };
    }
  };

  /* ===== A2 水そう（入れる→抜く：区分的な関係） ===== */
  const A2 = {
    id: 'A2', scene: 'A', name: '水そう',
    tags: { 1: 'linapp.table', 2: 'linapp.table', 3: 'linapp.interpret', 4: 'linapp.piecewise', 5: 'linapp.integer_boundary', '5g': 'linapp.graph' },
    gen(r) {
      const a = int(r, 2, 6), b = pick(r, [20, 30, 40, 50, 60]), T = pick(r, [8, 10, 12]);
      const V = a * T + b;
      const divs = []; for (let c = 3; c <= 12; c++) if (V % c === 0 && c !== a) divs.push(c);
      if (!divs.length) return null;
      const c = pick(r, divs);
      return { a, b, T, c, x3: pick(r, [1, 3, 5, 7].filter(x => x < T)), W: int(r, 2, V - c - 1), perm: int(r, 0, 23) };
    },
    valid(p) {
      const V = p.a * p.T + p.b, xe = p.T + V / p.c;
      const ans = p.T + Math.floor((V - p.W) / p.c) + 1;
      return V % p.c === 0 && p.c !== p.a && xe <= 40 && p.W >= 2 && p.W < V - p.c && (V - p.W) % p.c !== 0 && ans < xe && p.x3 < p.T;
    },
    safe: { a: 4, b: 40, T: 10, c: 8, x3: 3, W: 20, perm: 5 },
    model(p) { const V = p.a * p.T + p.b; return { pieces: [[0, p.b], [p.T, V], [p.T + V / p.c, 0]], table: [2, 4, 6].map(x => [x, p.a * x + p.b]) }; },
    build(p, step, variant) {
      const xs = [2, 4, 6], ys = xs.map(x => p.a * x + p.b), V = p.a * p.T + p.b, xe = p.T + V / p.c;
      const ctx1 = `水そうに水が入っている。この水そうに一定の割合で水を入れはじめた。水を入れはじめてから ${X} 分後の水の量を ${Y} L とすると、水を入れている間の ${X} と ${Y} の関係は下の表のようになり、${Y} は ${X} の一次関数である。`;
      const ctx2 = `水を入れはじめてから ${p.T} 分後に水を入れるのをやめ、すぐに毎分 ${p.c} L の割合で水を抜いたところ、やがて水そうは空になった。`;
      const diagram = { parts: [{ kind: 'table', caption: '水を入れている間の時間と水の量', xHead: `${X}（分）`, yHead: `${Y}（L）`, xs, ys, more: true }] };
      const f1 = eqM(p.a, p.b);
      if (step === 1) return {
        ctx: ctx1, diagram, ask: '水を入れている間、水の量は1分間に何 L ずつ増えますか。', answer: num(p.a, 'L'),
        hints: [`表で、${X} が 2 増えると ${Y} がいくら増えているかを見よう。`, `1分あたりに直す。（${Y} の増加量）÷（${X} の増加量）だよ。`],
        solution: `${X} が 2 増えると ${Y} は ${ys[1] - ys[0]} 増える。${M(`${ys[1] - ys[0]}\\div2=${p.a}`)}。答え ${p.a} L`,
        point: '変化の割合は、y の増加量を x の増加量でわる。',
        matchers: [mN('LINAPP-RATE', 2 * p.a, 'x が 2 増えたときの増え方だよ。1分あたりに直そう。')]
      };
      if (step === 2) return {
        ctx: ctx1, diagram, given: `水の量は1分間に ${p.a} L ずつ増えます。`, ask: `水を入れている間について、${Y} を ${X} の式で表しなさい。`, answer: eqn(p.a, p.b),
        hints: [`${M('y=ax+b')} の ${M('b')} は、水を入れはじめたとき（${M('x=0')}）の水の量。`, `${M(`y=${p.a}x+b`)} に表の1組を代入して ${M('b')} を求めよう。`],
        solution: `${M(`y=${p.a}x+b`)} に ${M(`x=2,\\ y=${ys[0]}`)} を代入して ${M(`b=${p.b}`)}。よって ${f1}`,
        point: 'b は x=0 のときの値。表の最初の値（x=2 のとき）ではない。',
        matchers: [mE('LINAPP-INITIAL', p.a, ys[0], 'x=2 のときの水の量を b にしていないかな。b は x=0 のときの値だよ。'), mE('LINAPP-RATE', 2 * p.a, p.b, '傾きは1分あたりの増え方だよ。')]
      };
      if (step === 3) return {
        ctx: ctx1, diagram, given: `水を入れている間の式は ${f1} です。`, ask: `水の量が ${p.a * p.x3 + p.b} L になるのは、水を入れはじめてから何分後ですか。`, answer: num(p.x3, '分後', { lhs: 'x' }),
        hints: [`わかっているのは水の量 ${Y}、求めたいのは時間 ${X}。`, `式の ${Y} に ${p.a * p.x3 + p.b} を代入して、${X} についての方程式を解こう。`],
        solution: `${M(`${p.a * p.x3 + p.b}=${fmtLin(p.a, p.b)}`)} より ${M(`x=${p.x3}`)}。答え ${p.x3} 分後`,
        point: '求めたいのが x か y かを確かめてから代入する。',
        matchers: [mN('LINAPP-XY', p.a * (p.a * p.x3 + p.b) + p.b, '水の量を x に代入していないかな。水の量は y だよ。')]
      };
      if (step === 4) return {
        ctx: ctx1 + ctx2, diagram, given: `${p.T} 分後の水の量は ${V} L です。`, ask: '水そうが空になるのは、水を入れはじめてから何分後ですか。', answer: num(xe, '分後', { lhs: 'x' }),
        hints: [`${p.T} 分後からは、毎分 ${p.c} L ずつ減る。区間が変わるところ（${p.T} 分後）に注目しよう。`, `${V} L の水がなくなるのにかかる時間を求め、それに ${p.T} 分を加えよう。`],
        solution: `水を抜きはじめてから空になるまで ${M(`${V}\\div${p.c}=${V / p.c}`)}（分）。入れはじめてからは ${M(`${p.T}+${V / p.c}=${xe}`)}。答え ${xe} 分後`,
        point: '区分的な関係では、どの時点から数えた時間かを確かめる。',
        matchers: [mN('LINAPP-BOUNDARY', V / p.c, '水を抜きはじめてからの時間を答えていないかな。入れはじめてからの時間に直そう。')]
      };
      if (variant === 'graph') {
        // まちがいの折れ点は、小さいグラフでも目もり1つ分以上ずれるようにする
        const Dx0 = R.niceStep(Math.max(xe, p.T + V / p.a) * 1.15, 8), Dx = p.T - Dx0 >= 2 ? -Dx0 : Dx0, V3 = p.b + p.a * (p.T + Dx);
        const opts = [
          { code: '', pts: [[0, p.b], [p.T, V], [xe, 0]] },
          { code: 'LINAPP-INITIAL', message: '水を入れはじめたとき、水そうは空ではなかったよ。', pts: [[0, 0], [p.T, p.a * p.T], [p.T + p.a * p.T / p.c, 0]] },
          { code: 'LINAPP-RATE', message: '水を抜くときの減り方は毎分 ' + p.c + ' L だよ。', pts: [[0, p.b], [p.T, V], [p.T + V / p.a, 0]] },
          { code: 'LINAPP-BOUNDARY', message: '水を入れるのをやめたのは ' + p.T + ' 分後だよ。', pts: [[0, p.b], [p.T + Dx, V3], [p.T + Dx + V3 / p.c, 0]] }
        ];
        return {
          ctx: ctx1 + ctx2, diagram, given: `水を入れている間の式は ${f1} です。`,
          ask: `水を入れはじめてから水そうが空になるまでの、${X} と ${Y} の関係を表すグラフを、ア〜エから1つ選びなさい。`, answer: choiceAnswer(opts, p.perm, { xUnit: '分', yUnit: 'L' }),
          hints: ['グラフの始まり（x=0 のときの水の量）と、折れ曲がる点の時刻を確かめよう。', `${p.T} 分後の水の量と、水そうが空になる時刻を計算して、グラフと照らし合わせよう。`],
          solution: `${M('x=0')} のとき ${p.b} L、${p.T} 分後に ${V} L で最大、そこから毎分 ${p.c} L ずつ減って ${xe} 分後に 0 L になるグラフ。`,
          point: '区分的なグラフは、始まりの値・折れ曲がる時刻・終わりの時刻の3つで確かめる。', matchers: []
        };
      }
      const ans = p.T + Math.floor((V - p.W) / p.c) + 1, t = (V - p.W) / p.c;
      return {
        ctx: ctx1 + ctx2, diagram, given: `${p.T} 分後の水の量は ${V} L です。`,
        ask: `水を抜きはじめたあと、1分ごとに水の量を調べるとき、はじめて ${p.W} L より少なくなっているのは、水を入れはじめてから何分後ですか。`, answer: num(ans, '分後', { lhs: 'x' }),
        hints: [`水を抜いている間の水の量を式で表し、それが ${p.W} より小さくなる ${X} を考える。同じ量はふくまない。`, `水を抜きはじめてからの時間を ${M('t')} 分とすると、水の量は ${M(`${V}-${p.c}t`)}（L）。これが ${p.W} と等しくなる ${M('t')} をまず求めよう。`],
        solution: `${M(`${V}-${p.c}t=${p.W}`)} より ${M(`t=${fr(V - p.W, p.c)}`)}（${M(dec(V - p.W, p.c))}）。これより大きい最小の整数は ${Math.floor(t) + 1}。入れはじめてからは ${M(`${p.T}+${Math.floor(t) + 1}=${ans}`)}。答え ${ans} 分後`,
        point: '「より少ない」は等号をふくまない。どの時点から数えた時間かも確かめる。',
        matchers: [mN('LINAPP-DOMAIN', ans - 1, `${ans - 1} 分後の水の量はまだ ${p.W} L 以上だよ。`), mN('LINAPP-BOUNDARY', Math.floor(t) + 1, '水を抜きはじめてからの時間を答えていないかな。入れはじめてからの時間に直そう。')]
      };
    }
  };

  /* ===== A3 区分料金（T 分以下は c 円、こえると1分ごとに a 円） ===== */
  const A3 = {
    id: 'A3', scene: 'A', name: '区分料金',
    tags: { 1: 'linapp.piecewise', 2: 'linapp.story', 3: 'linapp.interpret', 4: 'linapp.compare', 5: 'linapp.integer_boundary', '5g': 'linapp.graph' },
    gen(r) {
      const T = pick(r, [20, 30, 40, 60]), c = 100 * int(r, 8, 20), a = pick(r, [20, 30, 40]);
      const ks = []; for (let k = 10; k <= 50; k++) if ((a * k) % 100 === 0) ks.push(k);
      const kStar = pick(r, ks);
      const rs = []; for (let v = 10; v <= 2 * a - 10; v += 10) if (v % a !== 0) rs.push(v);
      return { T, c, a, k1: int(r, 3, 25), k3: int(r, 5, 40), kStar, g2d: (r() < 0.5 ? 1 : -1) * pick(r, rs), perm: int(r, 0, 23) };
    },
    valid(p) {
      const g = p.c + p.a * p.kStar, g2 = g + p.g2d, x2 = p.T + (g2 - p.c) / p.a;
      return p.k1 !== p.k3 && g2 > p.c + p.a && (g2 - p.c) % p.a !== 0 && Math.floor(x2) !== p.T + p.kStar && p.k1 !== p.kStar && p.k3 !== p.kStar;
    },
    safe: { T: 30, c: 1000, a: 20, k1: 12, k3: 25, kStar: 40, g2d: 30, perm: 7 },
    model(p) { return { flat: p.c, T: p.T, after: [p.a, p.c - p.a * p.T], g: p.c + p.a * p.kStar }; },
    build(p, step, variant) {
      const g = p.c + p.a * p.kStar, xStar = p.T + p.kStar, b = p.c - p.a * p.T;
      const ctx = `ある携帯電話の1か月の通話料金（通常プラン）は、通話時間が ${p.T} 分以下のときは ${p.c} 円で、${p.T} 分をこえると、こえた時間1分あたり ${p.a} 円が加わる。通話時間を ${X} 分、料金を ${Y} 円とする。`;
      const f = eqM(p.a, b);
      if (step === 1) {
        const x1 = p.T + p.k1;
        return {
          ctx, diagram: null, ask: `通話時間が ${x1} 分のとき、料金は何円ですか。`, answer: num(p.c + p.a * p.k1, '円', { lhs: 'y' }),
          hints: [`${x1} 分は ${p.T} 分をこえている。${p.T} 分までの料金と、こえた分の料金に分けて考えよう。`, `こえた時間は ${M(`${x1}-${p.T}`)} 分。その分だけに1分 ${p.a} 円がかかる。`],
          solution: `こえた時間は ${M(`${x1}-${p.T}=${p.k1}`)}（分）。料金は ${M(`${p.c}+${p.a}\\times${p.k1}=${p.c + p.a * p.k1}`)}。答え ${p.c + p.a * p.k1} 円`,
          point: '区分的な料金は、境目（T 分）までとこえた分を分けて考える。',
          matchers: [mN('LINAPP-BOUNDARY', p.c + p.a * x1, `${p.T} 分をこえた分だけに ${p.a} 円がかかるよ。`), mN('LINAPP-BOUNDARY', p.a * x1, `${p.T} 分までの ${p.c} 円も入れよう。`)]
        };
      }
      if (step === 2) return {
        ctx, diagram: null, ask: `通話時間が ${p.T} 分をこえるとき、${Y} を ${X} の式で表しなさい。`, answer: eqn(p.a, b),
        hints: [`こえた時間は ${M(`x-${p.T}`)} 分と表せる。料金は「${p.c} 円 ＋ こえた分の料金」。`, `${M(`y=${p.c}+${p.a}(x-${p.T})`)} と表してから、かっこをはずして ${M('y=ax+b')} の形に整理しよう。`],
        solution: `${M(`y=${p.c}+${p.a}(x-${p.T})=${fmtLin(p.a, b)}`)}。よって ${f}`,
        point: `式は y=ax+b の形に整理して答える。この式は x＞${p.T} のときだけ使う。x=${p.T} を代入して ${p.c} 円になるか確かめよう。`,
        matchers: [mE('LINAPP-BOUNDARY', p.a, p.c, `x 分すべてに ${p.a} 円がかかるわけではないよ。こえた時間は x-${p.T} 分。`)]
      };
      if (step === 3) {
        const Y3 = p.c + p.a * p.k3;
        return {
          ctx, diagram: null, given: `${p.T} 分をこえるときの式は ${f} です。`, ask: `料金が ${Y3} 円になるのは、通話時間が何分のときですか。`, answer: num(p.T + p.k3, '分', { lhs: 'x' }),
          hints: [`${Y3} 円は ${p.c} 円より高いので、${p.T} 分をこえている。`, `式の ${Y} に ${Y3} を代入して、${X} を求めよう。`],
          solution: `${M(`${Y3}=${fmtLin(p.a, b)}`)} より ${M(`${p.a}x=${Y3 - b}`)}、${M(`x=${p.T + p.k3}`)}。答え ${p.T + p.k3} 分`,
          point: 'どの区間の式を使うかを、値の大きさから判断する。',
          matchers: [mN('LINAPP-BOUNDARY', p.k3, `それは ${p.T} 分をこえた時間だよ。通話時間全体を答えよう。`)]
        };
      }
      if (step === 4) return {
        ctx, diagram: null, given: `${p.T} 分をこえるときの式は ${f} です。かけ放題プランは、通話時間に関係なく ${g} 円です。`, ask: '通常プランとかけ放題プランの料金が等しくなるのは、通話時間が何分のときですか。', answer: num(xStar, '分', { lhs: 'x' }),
        hints: [`かけ放題プランは ${M(`y=${g}`)}。通常プランの料金が ${g} 円になる時間を考える。`, `${g} 円は ${p.c} 円より高いので、${p.T} 分をこえるときの式を使って方程式をつくろう。`],
        solution: `${M(`${fmtLin(p.a, b)}=${g}`)} より ${M(`x=${xStar}`)}。答え ${xStar} 分`,
        point: '交点の x 座標と y 座標のどちらを問われているかを確かめる。',
        matchers: [mN('LINAPP-XY', g, 'それは料金（y の値）だよ。求めるのは通話時間 x。'), mN('LINAPP-BOUNDARY', p.kStar, `それは ${p.T} 分をこえた時間だよ。通話時間全体を答えよう。`)]
      };
      if (variant === 'graph') {
        const Xe = xStar + 10, D = R.niceStep((Xe + 10) * 1.05, 8);
        const opts = [
          { code: '', pts: [[0, p.c], [p.T, p.c], [Xe, p.c + p.a * (Xe - p.T)]] },
          { code: 'LINAPP-BOUNDARY', message: `${p.T} 分以下は料金が変わらない（${p.c} 円で一定）よ。`, pts: [[0, 0], [p.T, p.c], [Xe, p.c + p.a * (Xe - p.T)]] },
          { code: 'LINAPP-BOUNDARY', message: `料金が増えはじめるのは ${p.T} 分をこえてからだよ。`, pts: [[0, p.c], [p.T + D, p.c], [Xe, p.c + p.a * (Xe - p.T - D)]] },
          { code: 'LINAPP-RATE', message: `こえた時間1分あたり ${p.a} 円ずつ増えるよ。`, pts: [[0, p.c], [p.T, p.c], [Xe, p.c + 2 * p.a * (Xe - p.T)]] }
        ];
        return {
          ctx, diagram: null, given: `${p.T} 分をこえるときの式は ${f} です。`,
          ask: `通常プランの ${X} と ${Y} の関係を表すグラフを、ア〜エから1つ選びなさい。`, answer: choiceAnswer(opts, p.perm, { xUnit: '分', yUnit: '円' }),
          hints: [`${p.T} 分以下のとき、料金はどう変わる（変わらない）かを考えよう。`, `折れ曲がる時刻（${p.T} 分）と、そのあとの増え方（1分 ${p.a} 円）をグラフで確かめよう。`],
          solution: `${p.T} 分以下は ${p.c} 円で一定（横にまっすぐ）。${p.T} 分をこえると1分 ${p.a} 円ずつ増える直線。たとえば ${Xe} 分のとき ${p.c + p.a * (Xe - p.T)} 円。`,
          point: '区分的なグラフは、一定の区間・折れ曲がる時刻・増え方の3つで確かめる。', matchers: []
        };
      }
      const g2 = g + p.g2d, x2n = g2 - p.c, ans = p.T + Math.floor(x2n / p.a);
      return {
        ctx, diagram: null, given: `${p.T} 分をこえるときの式は ${f} です。かけ放題プランの料金が ${g2} 円に変わりました。`,
        ask: '通常プランのほうがかけ放題プランより安くなる（等しい場合はふくまない）のは、通話時間が最も長くて何分のときですか。ただし、通話時間は1分単位で数えます。', answer: num(ans, '分', { lhs: 'x' }),
        hints: ['通常プランのほうが安い ⇔ （通常プランの料金）＜ ' + g2 + '。同じ料金はふくまない。', `まず、通常プランの料金が ${g2} 円と等しくなる ${X} を求めよう。整数にならないときは、1分単位で考える。`],
        solution: `${M(`${fmtLin(p.a, b)}=${g2}`)} より ${M(`x=${fr(g2 - b, p.a)}`)}（${M(dec(g2 - b, p.a))}）。これより小さい最大の整数は ${ans}。答え ${ans} 分`,
        point: '「より安い」は等号をふくまない。等しくなる時間が整数でないときは、前後の整数で確かめる。',
        matchers: [mN('LINAPP-DOMAIN', ans + 1, `${ans + 1} 分では、通常プランのほうが高くなるよ。`)]
      };
    }
  };

  /* ===== A4 2人の移動（グラフを読み、おくれて出発して追いつく） ===== */
  const A4 = {
    id: 'A4', scene: 'A', name: '2人の移動',
    tags: { 1: 'linapp.graph', 2: 'linapp.story', 3: 'linapp.interpret', 4: 'linapp.compare', 5: 'linapp.interpret' },
    gen(r) {
      const v1 = pick(r, [50, 60, 70, 80]), v2 = 10 * int(r, 15, 25);
      const t0s = []; for (let t = 3; t <= 10; t++) if ((v2 * t) % (v2 - v1) === 0 && v2 * t / (v2 - v1) <= 40) t0s.push(t);
      if (!t0s.length) return null;
      const t0 = pick(r, t0s);
      const L = lcm(v1, v2), xStar = v2 * t0 / (v2 - v1);
      const Ps = []; for (let P = L; P <= 6000; P += L) if (P > v1 * xStar && P >= 20 * v1) Ps.push(P);
      if (!Ps.length) return null;
      return { v1, v2, t0, xr: pick(r, [4, 6, 8, 10]), j3: int(r, 1, 5), P: Ps[0] };
    },
    valid(p) {
      const xStar = p.v2 * p.t0 / (p.v2 - p.v1);
      const diff = p.P / p.v1 - p.t0 - p.P / p.v2;
      return Number.isInteger(xStar) && xStar <= 40 && Number.isInteger(diff) && diff > 0 && p.P % p.v1 === 0 && p.P % p.v2 === 0 && p.v2 * p.j3 < p.P && p.P >= 20 * p.v1 && p.j3 !== xStar - p.t0 && [4, 6, 8, 10].includes(p.xr);
    },
    safe: { v1: 60, v2: 180, t0: 6, xr: 6, j3: 2, P: 1800 },
    model(p) { return { fA: [p.v1, 0], fB: [p.v2, -p.v2 * p.t0], mark: [p.xr, p.v1 * p.xr] }; },
    build(p, step) {
      const xStar = p.v2 * p.t0 / (p.v2 - p.v1), bB = -p.v2 * p.t0;
      const xMaxA = 20;
      // 読み取りの点は①（速さを読む問い）だけに示す。②〜⑤では使わない（Aさんの式は文で与える）ので、答えと同じ数が図に出ないよう示さない
      const graph = { kind: 'graph', xUnit: '分', yUnit: 'm', xMax: xMaxA, yMax: p.v1 * xMaxA, xStep: 2,
        series: [{ pts: [[0, 0], [xMaxA, p.v1 * xMaxA]], label: 'Aさん' }], marks: [{ x: p.xr, y: p.v1 * p.xr, showX: true, showY: true, strong: true, hide: step !== 1 }],
        title: 'Aさんの時間と道のりのグラフ', desc: step === 1 ? `原点Oから右上へのびる直線。点(${p.xr}, ${p.v1 * p.xr})を通る。` : '原点Oから右上へのびる直線。' };
      const ctx = `Aさんは家を出発し、一定の速さで歩いて図書館へ向かった。下のグラフは、Aさんが家を出発してから ${X} 分後の家からの道のりを ${Y} m として、${X} と ${Y} の関係を表したものである。Aさんが出発してから ${p.t0} 分後に、Bさんが家を出発し、自転車で分速 ${p.v2} m で同じ道を追いかけた。`;
      const diagram = { parts: [graph] };
      const fA = eqM(p.v1, 0), fB = eqM(p.v2, bB);
      if (step === 1) return {
        ctx, diagram, ask: 'Aさんの歩く速さは分速何 m ですか。', answer: num(p.v1, 'm', { pre: '分速' }),
        hints: ['グラフの直線が通る点のうち、x と y の値が書いてある点を見つけよう。', `${p.xr} 分で何 m 進んでいるかを読み、1分あたりに直そう。`],
        solution: `グラフは点 (${p.xr}, ${p.v1 * p.xr}) を通る。${M(`${p.v1 * p.xr}\\div${p.xr}=${p.v1}`)}。答え 分速 ${p.v1} m`,
        point: '速さはグラフの傾き（1分あたりに進む道のり）。',
        matchers: [mN('LINAPP-RATE', p.v1 * p.xr, `それは ${p.xr} 分間に進んだ道のりだよ。1分あたりに直そう。`)]
      };
      if (step === 2) return {
        ctx, diagram, ask: `Bさんについて、${Y} を ${X} の式で表しなさい。ただし、${X} はAさんが出発してからの時間とします。`, answer: eqn(p.v2, bB),
        hints: [`Bさんが出発したのは ${M(`x=${p.t0}`)} のとき。そのとき ${M('y=0')}。`, `傾きは分速 ${p.v2}。${M(`y=${p.v2}x+b`)} に ${M(`x=${p.t0},\\ y=0`)} を代入して ${M('b')} を求めよう。`],
        solution: `${M(`0=${p.v2}\\times${p.t0}+b`)} より ${M(`b=${bB}`)}。よって ${fB}`,
        point: 'おくれて出発するときは、出発した時刻で y=0 になる。',
        matchers: [mE('LINAPP-INITIAL', p.v2, 0, `Bさんは ${p.t0} 分おくれて出発したよ。x=${p.t0} のとき y=0。`), mE('LINAPP-INITIAL', p.v2, -bB, '切片の符号を確かめよう。')]
      };
      if (step === 3) {
        const D3 = p.v2 * p.j3;
        return {
          ctx, diagram, given: `Bさんの式は ${fB} です。`, ask: `Bさんが家から ${D3} m の地点を通るのは、Aさんが出発してから何分後ですか。`, answer: num(p.t0 + p.j3, '分後', { lhs: 'x' }),
          hints: [`わかっているのは道のり ${Y}、求めたいのは時間 ${X}（Aさんが出発してから）。`, `Bさんの式の ${Y} に ${D3} を代入しよう。`],
          solution: `${M(`${D3}=${fmtLin(p.v2, bB)}`)} より ${M(`${p.v2}x=${D3 - bB}`)}、${M(`x=${p.t0 + p.j3}`)}。答え ${p.t0 + p.j3} 分後`,
          point: 'どの時刻から数えた時間かを確かめる。',
          matchers: [mN('LINAPP-INITIAL', p.j3, 'それはBさんが出発してからの時間だよ。Aさんが出発してからの時間に直そう。')]
        };
      }
      if (step === 4) return {
        ctx, diagram, given: `Aさんの式は ${fA}、Bさんの式は ${fB} です。`, ask: 'BさんがAさんに追いつくのは、Aさんが出発してから何分後ですか。', answer: num(xStar, '分後', { lhs: 'x' }),
        hints: ['追いつく ⇔ 2人の家からの道のりが等しくなる。', `${M(`${p.v1}x=${fmtLin(p.v2, bB)}`)} という方程式をつくろう。`],
        solution: `${M(`${p.v1}x=${fmtLin(p.v2, bB)}`)} より ${M(`${p.v2 - p.v1}x=${-bB}`)}、${M(`x=${xStar}`)}。答え ${xStar} 分後（家から ${p.v1 * xStar} m）`,
        point: '交点の x 座標と y 座標のどちらを問われているかを確かめる。',
        matchers: [mN('LINAPP-XY', p.v1 * xStar, 'それは追いついた地点の道のり（y の値）だよ。求めるのは時間 x。'), mN('LINAPP-INITIAL', xStar - p.t0, 'それはBさんが出発してからの時間だよ。')]
      };
      const diff = p.P / p.v1 - p.t0 - p.P / p.v2;
      return {
        ctx, diagram, given: `Aさんの式は ${fA}、Bさんの式は ${fB} です。図書館は家から ${p.P} m のところにあり、Bさんは追いついたあとも同じ速さで進みました。`,
        ask: 'Bさんは、Aさんより何分早く図書館に着きますか。', answer: num(diff, '分'),
        hints: [`AさんとBさんが図書館に着く時刻（Aさんが出発してからの時間）を、それぞれ求めて比べよう。`, `それぞれの式の ${Y} に ${p.P} を代入しよう。`],
        solution: `Aさん：${M(`${p.P}\\div${p.v1}=${p.P / p.v1}`)}（分後）。Bさん：${M(`${p.P}=${fmtLin(p.v2, bB)}`)} より ${M(`x=${p.t0 + p.P / p.v2}`)}（分後）。差は ${M(`${p.P / p.v1}-${p.t0 + p.P / p.v2}=${diff}`)}。答え ${diff} 分`,
        point: '時刻をそろえて（同じ時点から数えて）比べる。',
        matchers: [mN('LINAPP-INITIAL', p.P / p.v1 - p.P / p.v2, `Bさんは ${p.t0} 分おくれて出発したことを入れよう。`)]
      };
    }
  };

  /* ===== A5（予備） 気温と高さ（変化の割合が負） ===== */
  const A5 = {
    id: 'A5', scene: 'A', name: '気温と高さ（予備）',
    tags: { 1: 'linapp.table', 2: 'linapp.table', 3: 'linapp.story', 4: 'linapp.interpret', 5: 'linapp.interpret', '5g': 'linapp.graph' },
    gen(r) {
      const h3 = pick(r, [2, 4, 6]);
      return { T0: int(r, 15, 30), k: pick(r, [5, 6, 7]), h3, x4: pick(r, [2, 4, 6, 7, 8].filter(x => x !== h3)), H: pick(r, [2, 3]), top: int(r, -6, 8), perm: int(r, 0, 23) };
    },
    valid(p) { const g = p.top + p.k * p.H; return g >= 5 && g <= 40 && p.x4 !== p.h3; },
    safe: { T0: 24, k: 6, h3: 4, x4: 2, H: 3, top: 2, perm: 9 },
    model(p) { return { f: [-p.k, p.T0], table: [1, 3, 5].map(x => [x, p.T0 - p.k * x]) }; },
    build(p, step, variant) {
      const xs = [1, 3, 5], ys = xs.map(x => p.T0 - p.k * x);
      const ctx = `地上からの高さが ${X} km の地点の気温を ${Y} ℃ とする。ある日の ${X} と ${Y} の関係は下の表のようになり、${Y} は ${X} の一次関数とみなせるものとする（学習用のモデルの値）。`;
      const diagram = { parts: [{ kind: 'table', caption: '高さと気温', xHead: `${X}（km）`, yHead: `${Y}（℃）`, xs, ys, more: true }] };
      const f = eqM(-p.k, p.T0);
      if (step === 1) return {
        ctx, diagram, ask: `${X} と ${Y} の変化の割合を求めなさい。`, answer: num(-p.k, ''),
        hints: [`表で、${X} が 2 増えると ${Y} がどれだけ変わるか（増えるか減るか）を見よう。`, '変化の割合 ＝ （y の増加量）÷（x の増加量）。減るときの増加量は負の数。'],
        solution: `${X} が 2 増えると ${Y} は ${2 * p.k} 減る（増加量 ${-2 * p.k}）。${M(`${-2 * p.k}\\div2=${-p.k}`)}`,
        point: 'y が減るとき、変化の割合は負の数。',
        matchers: [mN('LINAPP-RATE', p.k, '気温は下がっているので、変化の割合は負の数だよ。'), mN('LINAPP-RATE', -2 * p.k, 'x が 2 増えたときの変化だよ。1 あたりに直そう。')]
      };
      if (step === 2) return {
        ctx, diagram, given: `変化の割合は ${M(String(-p.k))} です。`, ask: `${Y} を ${X} の式で表しなさい。`, answer: eqn(-p.k, p.T0),
        hints: [`${M('b')} は地上（${M('x=0')}）の気温。`, `${M(`y=${-p.k}x+b`)} に表の1組を代入して ${M('b')} を求めよう。`],
        solution: `${M(`y=${-p.k}x+b`)} に ${M(`x=1,\\ y=${ys[0]}`)} を代入して ${M(`b=${p.T0}`)}。よって ${f}`,
        point: 'b は x=0 のときの値。',
        matchers: [mE('LINAPP-INITIAL', -p.k, ys[0], 'x=1 のときの気温を b にしていないかな。'), mE('LINAPP-RATE', p.k, p.T0, '傾きの符号を確かめよう。')]
      };
      if (step === 3) return {
        ctx, diagram, given: `式は ${f} です。`, ask: `高さが ${p.h3} km の地点の気温は何℃ですか。`, answer: num(p.T0 - p.k * p.h3, '℃', { lhs: 'y' }),
        hints: [`わかっているのは高さ ${X}。`, `式の ${X} に ${p.h3} を代入しよう。`],
        solution: `${M(`y=${-p.k}\\times${p.h3}+${p.T0}=${p.T0 - p.k * p.h3}`)}。答え ${p.T0 - p.k * p.h3} ℃`,
        point: '負の数のかけ算・たし算に注意する。', matchers: [mN('LINAPP-RATE', p.T0 + p.k * p.h3, '気温は高くなるほど下がるよ。')]
      };
      if (step === 4) {
        const Y4 = p.T0 - p.k * p.x4;
        return {
          ctx, diagram, given: `式は ${f} です。`, ask: `気温が ${Y4} ℃ になるのは、高さが何 km の地点ですか。`, answer: num(p.x4, 'km', { lhs: 'x' }),
          hints: [`わかっているのは気温 ${Y}、求めたいのは高さ ${X}。`, `式の ${Y} に ${Y4} を代入して方程式を解こう。`],
          solution: `${M(`${Y4}=${-p.k}x+${p.T0}`)} より ${M(`${p.k}x=${p.T0 - Y4}`)}、${M(`x=${p.x4}`)}。答え ${p.x4} km`,
          point: '移項するときの符号に注意する。', matchers: [mN('LINAPP-RATE', -p.x4, '高さは負にならないよ。移項の符号を確かめよう。')]
        };
      }
      if (variant === 'graph') {
        // 地上の気温のちがいは、小さいグラフの目もり1つ分（上の端をこえない向き）
        const yHi = Math.max(0, p.T0 + 5 * p.k), yLo = Math.min(0, p.T0 - 10 * p.k), st = R.graphSpec({ xMax: 5, yMax: yHi, yMin: yLo, compact: true }).yStep;
        const dT = st <= 5 * p.k ? st : -st;
        const opts = [
          { code: '', pts: [[0, p.T0], [5, p.T0 - 5 * p.k]] },
          { code: 'LINAPP-RATE', message: '高くなるほど気温は下がるよ。', pts: [[0, p.T0], [5, p.T0 + 5 * p.k]] },
          { code: 'LINAPP-INITIAL', message: '地上（x=0）の気温を確かめよう。', pts: [[0, p.T0 + dT], [5, p.T0 + dT - 5 * p.k]] },
          { code: 'LINAPP-RATE', message: '1 km ごとに下がる気温を確かめよう。', pts: [[0, p.T0], [5, p.T0 - 10 * p.k]] }
        ];
        return {
          ctx, diagram, given: `式は ${f} です。`, ask: `${M('0\\leqq x\\leqq5')} での ${X} と ${Y} の関係を表すグラフを、ア〜エから1つ選びなさい。`, answer: choiceAnswer(opts, p.perm, { xUnit: 'km', yUnit: '℃' }),
          hints: ['グラフが y 軸と交わる点（地上の気温）を確かめよう。', '直線が右上がりか右下がりか、x=5 のときの y の値を確かめよう。'],
          solution: `(0, ${p.T0}) を通り、右下がりで (5, ${p.T0 - 5 * p.k}) を通る直線。`,
          point: '傾きの符号と切片でグラフを選ぶ。', matchers: []
        };
      }
      const g = p.top + p.k * p.H;
      return {
        ctx, diagram, given: `別の日、高さ ${p.H} km の山頂の気温が ${p.top} ℃ でした。この日も、高さが 1 km 増すごとに気温は ${p.k} ℃ ずつ下がるものとします。`,
        ask: 'この日の地上の気温は何℃ですか。', answer: num(g, '℃', { lhs: 'y' }),
        hints: ['地上は山頂より低いので、気温は高い。', `${p.H} km 下がると、気温は何℃上がるかを考えよう。`],
        solution: `${M(`${p.top}+${p.k}\\times${p.H}=${g}`)}。答え ${g} ℃`,
        point: '逆算では、変化の向き（上がる・下がる）を確かめる。', matchers: [mN('LINAPP-RATE', p.top - p.k * p.H, '地上は山頂より低いので、気温は高くなるよ。')]
      };
    }
  };

  /* =====================================================================
   * 場面B
   * =================================================================== */

  /* ===== B1 配置：机・紙テープ（y=ax+b、最小の整数） ===== */
  const B1 = {
    id: 'B1', scene: 'B', name: '机・紙テープの配置',
    tags: { 1: 'linapp.table', 2: 'linapp.table', 3: 'linapp.story', 4: 'linapp.interpret', 5: 'linapp.integer_boundary' },
    gen(r) {
      const kind = r() < 0.5 ? 'desks' : 'tape';
      if (kind === 'desks') { const p = int(r, 2, 4); return { kind, p, L: 0, g: 0, n3: int(r, 6, 15), x4: int(r, 5, 20), N: int(r, 20, 80) }; }
      return { kind, p: 0, L: pick(r, [10, 12, 15, 18, 20, 25]), g: int(r, 1, 3), n3: int(r, 6, 15), x4: int(r, 5, 20), N: int(r, 60, 300) };
    },
    ab(p) { return p.kind === 'desks' ? [2 * p.p, 2] : [p.L - p.g, p.g]; },
    valid(p) {
      const [a, b] = this.ab(p);
      return p.n3 !== p.x4 && p.N > b + a && (p.N - b) % a !== 0 && Math.ceil((p.N - b) / a) >= 3;
    },
    safe: { kind: 'desks', p: 3, L: 0, g: 0, n3: 8, x4: 12, N: 47 },
    model(p) { const [a, b] = this.ab(p); return { f: [a, b], table: [1, 2, 3, 4].map(x => [x, a * x + b]) }; },
    build(p, step) {
      const [a, b] = this.ab(p), desks = p.kind === 'desks';
      const xs = [1, 2, 3, 4], ys = xs.map(x => a * x + b);
      const ctx = desks
        ? `長方形の机を、下の図のように短い辺どうしをくっつけて横一列に並べる。机1台のまわりには、長い辺に ${p.p} 人ずつ、短い辺に1人ずつ座れる。机を ${X} 台並べたときに座れる人数を ${Y} 人とする。`
        : `長さ ${p.L} cm の紙テープを、下の図のように、のりしろを ${p.g} cm にしてつないでいく。紙テープを ${X} 本つないだときの全体の長さを ${Y} cm とする。`;
      const fig = desks ? { kind: 'arrange', type: 'desks', n: 3, p: p.p, title: '机の並べ方', desc: `机を3台横一列に並べた図。長い辺に${p.p}人ずつ、両はしの短い辺に1人ずつ座る。` }
        : { kind: 'arrange', type: 'tape', n: 3, L: p.L, g: p.g, title: '紙テープのつなぎ方', desc: `長さ${p.L}cmの紙テープ3本を、のりしろ${p.g}cmでつないだ図。` };
      const diagram = { parts: [fig, { kind: 'table', caption: desks ? '机の数と座れる人数' : '本数と全体の長さ', xHead: `${X}（${desks ? '台' : '本'}）`, yHead: `${Y}（${desks ? '人' : 'cm'}）`, xs, ys, more: true }] };
      const uy = desks ? '人' : 'cm', ux = desks ? '台' : '本';
      const f = eqM(a, b);
      if (step === 1) return {
        ctx, diagram, ask: desks ? '机を1台増やすと、座れる人数は何人増えますか。' : '紙テープを1本増やすと、全体の長さは何 cm 長くなりますか。', answer: num(a, uy),
        hints: ['表で、x が 1 増えると y がいくつ増えているかを見よう。', desks ? '机をつなぐと、くっつけた短い辺には人が座れなくなる。1台増えると増えるのはどこの席かな。' : 'つなぐと、のりしろの分だけ重なる。1本増やすと実際にのびる長さを考えよう。'],
        solution: desks ? `1台増えると、長い辺の ${p.p} 人ずつ（上下で ${2 * p.p} 人）が増える。答え ${a} 人` : `1本増えると、${M(`${p.L}-${p.g}=${a}`)}（cm）長くなる。答え ${a} cm`,
        point: '1つ増えたときに増える量が、変化の割合になる。',
        matchers: [mN('LINAPP-RATE', desks ? 2 * p.p + 2 : p.L, desks ? 'くっつけた短い辺には座れないよ。' : 'のりしろの分だけ重なるよ。')]
      };
      if (step === 2) return {
        ctx, diagram, given: `${X} が 1 増えると、${Y} は ${a} 増えます。`, ask: `${Y} を ${X} の式で表しなさい。`, answer: eqn(a, b),
        hints: [`${M('y=ax+b')} の ${M('a')} は1つ増えたときの増え方。`, `${M(`y=${a}x+b`)} に表の1組（たとえば ${M(`x=1,\\ y=${ys[0]}`)}）を代入して ${M('b')} を求めよう。`],
        solution: `${M(`y=${a}x+b`)} に ${M(`x=1,\\ y=${ys[0]}`)} を代入して ${M(`b=${b}`)}。よって ${f}`,
        point: 'x=1 のときの値を、そのまま傾きにしない。',
        matchers: [mE('LINAPP-INITIAL', a + b, 0, `${M(`y=${a + b}x`)} だと、x=2 のときの値が表と合わないよ。`)]
      };
      if (step === 3) return {
        ctx, diagram, given: `式は ${f} です。`, ask: desks ? `机を ${p.n3} 台並べたとき、座れる人数は何人ですか。` : `紙テープを ${p.n3} 本つないだとき、全体の長さは何 cm ですか。`, answer: num(a * p.n3 + b, uy, { lhs: 'y' }),
        hints: [`わかっているのは ${X}（${ux}数）。`, `式の ${X} に ${p.n3} を代入しよう。`],
        solution: `${M(`y=${a}\\times${p.n3}+${b}=${a * p.n3 + b}`)}。答え ${a * p.n3 + b} ${uy}`,
        point: '式に代入して求める。', matchers: [mN('LINAPP-INITIAL', (a + b) * p.n3, '1つ分の量を何倍かしただけでは合わないよ。式を使おう。')]
      };
      if (step === 4) {
        const Y4 = a * p.x4 + b;
        return {
          ctx, diagram, given: `式は ${f} です。`, ask: desks ? `座れる人数がちょうど ${Y4} 人になるのは、机を何台並べたときですか。` : `全体の長さが ${Y4} cm になるのは、紙テープを何本つないだときですか。`, answer: num(p.x4, ux, { lhs: 'x' }),
          hints: [`わかっているのは ${Y}、求めたいのは ${X}。`, `式の ${Y} に ${Y4} を代入して方程式を解こう。`],
          solution: `${M(`${Y4}=${fmtLin(a, b)}`)} より ${M(`${a}x=${Y4 - b}`)}、${M(`x=${p.x4}`)}。答え ${p.x4} ${ux}`,
          point: '求めたいのが x か y かを確かめる。',
          matchers: Number.isInteger(Y4 / a) ? [mN('LINAPP-INITIAL', Y4 / a, `定数の ${b} を引くのを忘れていないかな。`)] : []
        };
      }
      const ans = Math.ceil((p.N - b) / a);
      return {
        ctx, diagram, given: `式は ${f} です。`, ask: desks ? `${p.N} 人全員が座れるようにするには、机は最も少なくて何台必要ですか。` : `全体の長さを ${p.N} cm 以上にするには、紙テープは最も少なくて何本必要ですか。`, answer: num(ans, ux, { lhs: 'x' }),
        hints: [desks ? `座れる人数が ${p.N} 人以上になればよい（${p.N} 人ちょうどでなくてよい）。` : `全体の長さが ${p.N} cm 以上になればよい。`, `${M(`${fmtLin(a, b)}=${p.N}`)} として ${X} を求め、整数でなければ、条件を満たす最小の整数を考えよう。`],
        solution: `${M(`${fmtLin(a, b)}=${p.N}`)} より ${M(`x=${fr(p.N - b, a)}`)}（${M(dec(p.N - b, a))}）。${Math.floor((p.N - b) / a)} ${ux}では ${a * Math.floor((p.N - b) / a) + b} で足りないので、答え ${ans} ${ux}`,
        point: '「以上」になる最小の整数は、等しくなる値を切り上げた整数。',
        matchers: [mN('LINAPP-DOMAIN', ans - 1, `${ans - 1} ${ux}だと ${a * (ans - 1) + b} で、足りないよ。`)]
      };
    }
  };

  /* ===== B2 配置：碁石の外周・タイルの周（最大の整数） ===== */
  const B2 = {
    id: 'B2', scene: 'B', name: '碁石・タイルの配置',
    tags: { 1: 'linapp.table', 2: 'linapp.table', 3: 'linapp.story', 4: 'linapp.interpret', 5: 'linapp.integer_boundary' },
    gen(r) {
      const kind = r() < 0.5 ? 'stones' : 'tiles';
      if (kind === 'stones') return { kind, s: pick(r, [3, 4]), t: 0, n3: int(r, 7, 20), x4: int(r, 6, 25), M: int(r, 30, 120) };
      return { kind, s: 0, t: int(r, 2, 6), n3: int(r, 7, 20), x4: int(r, 6, 25), M: int(r, 40, 200) };
    },
    ab(p) { return p.kind === 'stones' ? [p.s, -p.s] : [2 * p.t, 2 * p.t]; },
    valid(p) {
      const [a, b] = this.ab(p);
      return p.n3 !== p.x4 && (p.M - b) % a !== 0 && Math.floor((p.M - b) / a) >= 3;
    },
    safe: { kind: 'stones', s: 4, t: 0, n3: 9, x4: 14, M: 70 },
    model(p) { const [a, b] = this.ab(p); return { f: [a, b], table: (p.kind === 'stones' ? [2, 3, 4, 5] : [1, 2, 3, 4]).map(x => [x, a * x + b]) }; },
    build(p, step) {
      const [a, b] = this.ab(p), stones = p.kind === 'stones';
      const xs = stones ? [2, 3, 4, 5] : [1, 2, 3, 4], ys = xs.map(x => a * x + b);
      const shape = p.s === 4 ? '正方形' : '正三角形';
      const ctx = stones
        ? `碁石を、下の図のように${shape}の形にまわりだけ並べる。1辺に並ぶ碁石の数を ${X} 個、並んだ碁石全体の数を ${Y} 個とする（${M('x\\geqq2')}）。`
        : `1辺が ${p.t} cm の正方形のタイルを、下の図のように横一列にすきまなく並べる。タイルを ${X} 枚並べてできる長方形の周の長さを ${Y} cm とする。`;
      const fig = stones ? { kind: 'arrange', type: 'stones', n: 4, s: p.s, title: '碁石の並べ方', desc: `1辺に4個ずつ、${shape}の形にまわりだけ碁石を並べた図。` }
        : { kind: 'arrange', type: 'tiles', n: 3, t: p.t, title: 'タイルの並べ方', desc: `1辺${p.t}cmの正方形タイル3枚を横一列に並べた図。` };
      const diagram = { parts: [fig, { kind: 'table', caption: stones ? '1辺の個数と全体の個数' : '枚数と周の長さ', xHead: `${X}（${stones ? '個' : '枚'}）`, yHead: `${Y}（${stones ? '個' : 'cm'}）`, xs, ys, more: true }] };
      const uy = stones ? '個' : 'cm', ux = stones ? '個' : '枚';
      const f = eqM(a, b);
      if (step === 1) return {
        ctx, diagram, ask: `${X} が 1 増えると、${Y} はいくつ増えますか。`, answer: num(a, uy),
        hints: ['表で、x が 1 増えると y がいくつ増えているかを見よう。', stones ? '1辺の個数を1増やすと、どこに碁石が増えるか、図で数えよう。' : 'タイルを1枚増やすと、周がのびるのは上と下の辺だけ。'],
        solution: stones ? `1辺の個数が1増えると、${p.s} 本の辺にそれぞれ1個ずつ増える。答え ${a} 個` : `上と下の辺が ${p.t} cm ずつのびる。${M(`${p.t}\\times2=${a}`)}。答え ${a} cm`,
        point: '1つ増えたときに増える量が、変化の割合になる。',
        matchers: stones ? [] : [mN('LINAPP-RATE', 4 * p.t, 'くっついた辺は周に入らないよ。')]
      };
      if (step === 2) return {
        ctx, diagram, given: `${X} が 1 増えると、${Y} は ${a} 増えます。`, ask: `${Y} を ${X} の式で表しなさい。`, answer: eqn(a, b),
        hints: [stones ? `各辺に ${X} 個ずつ並ぶが、角の碁石は2つの辺で重なって数えられている。` : `${M('y=ax+b')} の ${M('a')} は1枚増えたときの増え方。`, `${M(`y=${a}x+b`)} に表の1組を代入して ${M('b')} を求めよう。`],
        solution: `${M(`y=${a}x+b`)} に ${M(`x=${xs[0]},\\ y=${ys[0]}`)} を代入して ${M(`b=${b}`)}。よって ${f}`,
        point: stones ? '重なって数えたもの（角）をひく。' : 'b は表の値から逆算する。',
        matchers: [stones ? mE('LINAPP-INITIAL', a, 0, '角の碁石を2回数えていないかな。') : mE('LINAPP-INITIAL', 4 * p.t, 0, 'くっついた辺は周に入らないよ。')]
      };
      if (step === 3) return {
        ctx, diagram, given: `式は ${f} です。`, ask: stones ? `1辺に ${p.n3} 個並べるとき、碁石は全部で何個必要ですか。` : `タイルを ${p.n3} 枚並べたとき、周の長さは何 cm ですか。`, answer: num(a * p.n3 + b, uy, { lhs: 'y' }),
        hints: [`わかっているのは ${X}。`, `式の ${X} に ${p.n3} を代入しよう。`],
        solution: `${M(`y=${a}\\times${p.n3}${b < 0 ? '' : '+'}${b}=${a * p.n3 + b}`)}。答え ${a * p.n3 + b} ${uy}`,
        point: '式に代入して求める。', matchers: stones ? [mN('LINAPP-INITIAL', a * p.n3, '角の碁石を2回数えていないかな。')] : [mN('LINAPP-RATE', 4 * p.t * p.n3, 'くっついた辺は周に入らないよ。')]
      };
      if (step === 4) {
        const Y4 = a * p.x4 + b;
        return {
          ctx, diagram, given: `式は ${f} です。`, ask: stones ? `碁石を全部で ${Y4} 個使ったとき、1辺には何個並んでいますか。` : `周の長さが ${Y4} cm のとき、タイルは何枚並んでいますか。`, answer: num(p.x4, ux, { lhs: 'x' }),
          hints: [`わかっているのは ${Y}、求めたいのは ${X}。`, `式の ${Y} に ${Y4} を代入して方程式を解こう。`],
          solution: `${M(`${Y4}=${fmtLin(a, b)}`)} より ${M(`${a}x=${Y4 - b}`)}、${M(`x=${p.x4}`)}。答え ${p.x4} ${ux}`,
          point: '求めたいのが x か y かを確かめる。',
          matchers: Number.isInteger(Y4 / a) ? [mN('LINAPP-INITIAL', Y4 / a, `定数の ${b} の分を考えよう。`)] : []
        };
      }
      const ans = Math.floor((p.M - b) / a);
      return {
        ctx, diagram, given: `式は ${f} です。`,
        ask: stones ? `碁石が ${p.M} 個あります。この碁石で同じように${shape}をつくるとき、1辺に並べる碁石の数を最も多くすると、何個になりますか。ただし、碁石はあまってもよいものとします。` : `周の長さを ${p.M} cm 以下にするとき、タイルは最も多くて何枚並べられますか。`,
        answer: num(ans, ux, { lhs: 'x' }),
        hints: [stones ? `使う碁石の数 ${Y} が ${p.M} 以下になればよい。` : `周の長さ ${Y} が ${p.M} 以下になればよい。`, `${M(`${fmtLin(a, b)}=${p.M}`)} として ${X} を求め、整数でなければ、条件を満たす最大の整数を考えよう。`],
        solution: `${M(`${fmtLin(a, b)}=${p.M}`)} より ${M(`x=${fr(p.M - b, a)}`)}（${M(dec(p.M - b, a))}）。${ans + 1} ${ux}では ${a * (ans + 1) + b} で多すぎるので、答え ${ans} ${ux}`,
        point: '「以下」になる最大の整数は、等しくなる値を切り捨てた整数。',
        matchers: [mN('LINAPP-DOMAIN', ans + 1, `${ans + 1} ${ux}だと ${a * (ans + 1) + b} で、${p.M} をこえてしまうよ。`)]
      };
    }
  };

  /* ===== B3 動点：長方形 A→B→C→D、△APD（増加→一定→減少） ===== */
  const B3 = {
    id: 'B3', scene: 'B', name: '長方形の周上の動点',
    tags: { 1: 'linapp.moving_area_linear', 2: 'linapp.moving_area_linear', 3: 'linapp.moving_area_linear', 4: 'linapp.interpret', '5g': 'linapp.graph' },
    gen(r) {
      const v = pick(r, [1, 2]), h = pick(r, [4, 6, 8, 10]), w = pick(r, [6, 8, 10, 12]);
      return { v, h, w, m: int(r, 1, Math.max(1, h / v - 1)), perm: int(r, 0, 23) };
    },
    valid(p) { return p.h !== p.w && p.h % p.v === 0 && p.w % p.v === 0 && p.h / p.v >= 2 && p.m >= 1 && p.m <= p.h / p.v - 1 && (p.w * p.v) % 2 === 0; },
    safe: { v: 2, h: 6, w: 14, m: 2, perm: 3 },
    // 面積 y を、点Pの位置から幾何で求める（式の正しさをテストで照合するため）
    area(p, x) {
      const s = p.v * x, h = p.h, w = p.w;
      let height;
      if (s <= h) height = s; else if (s <= h + w) height = h; else height = Math.max(0, 2 * h + w - s);
      return w * height / 2;
    },
    model(p) { const t1 = p.h / p.v, t2 = (p.h + p.w) / p.v, t3 = (2 * p.h + p.w) / p.v, top = p.w * p.h / 2; return { pieces: [[0, 0], [t1, top], [t2, top], [t3, 0]] }; },
    build(p, step, variant) {
      const t1 = p.h / p.v, t2 = (p.h + p.w) / p.v, t3 = (2 * p.h + p.w) / p.v, top = p.w * p.h / 2, k = p.w * p.v / 2;
      const ctx = `下の図のような長方形ABCDがある。点Pは A を出発し、辺上を A→B→C→D の順に毎秒 ${p.v} cm の速さで動き、D で止まる。点Pが A を出発してから ${X} 秒後の △APD の面積を ${Y} cm<sup>2</sup> とする。ただし、点Pが A、D にあるときは ${M('y=0')} とする。`;
      const fig = { kind: 'poly', points: [{ name: 'A', x: 0, y: p.h }, { name: 'B', x: 0, y: 0 }, { name: 'C', x: p.w, y: 0 }, { name: 'D', x: p.w, y: p.h }],
        sides: [{ from: 'A', to: 'B', text: `${p.h} cm` }, { from: 'B', to: 'C', text: `${p.w} cm` }], rightAngles: ['A', 'B', 'C', 'D'],
        extra: { P: { x: p.w * 0.7, y: 0 } }, shade: ['A', 'P', 'D'], route: 'A→B→C→D',
        title: '長方形ABCDと点P', desc: `AB=${p.h}cm、BC=${p.w}cmの長方形ABCD。点Pは辺上をAからB、C、Dへ動く。図は点PがBC上にある例で、△APDに色をつけている。` };
      const diagram = { parts: [fig] };
      if (step === 1) return {
        ctx, diagram, ask: '点Pが C に着くのは、A を出発してから何秒後ですか。', answer: num(t2, '秒後', { lhs: 'x' }),
        hints: ['A から C まで、点Pが動く道のりを考えよう。', '時間 ＝ 道のり ÷ 速さ。'],
        solution: `A→B→C の道のりは ${M(`${p.h}+${p.w}=${p.h + p.w}`)}（cm）。${M(`${p.h + p.w}\\div${p.v}=${t2}`)}。答え ${t2} 秒後`,
        point: '動点の問題は、各辺に着く時刻を先に求める。',
        matchers: [mN('LINAPP-SEGMENT', p.h + p.w, 'それは道のり（cm）だよ。速さでわって時間に直そう。'), mN('LINAPP-SEGMENT', p.w / p.v, 'A から B までの時間も入れよう。')]
      };
      if (step === 2) return {
        ctx, diagram, ask: `点Pが辺AB上にあるとき（${M(`0\\leqq x\\leqq${t1}`)}）、${Y} を ${X} の式で表しなさい。`, answer: eqn(k, 0),
        hints: [`△APD の底辺を AD（${p.w} cm）とすると、高さは AP。`, `${X} 秒後の AP の長さは ${M(fmtLin(p.v, 0))} cm（毎秒 ${p.v} cm）。三角形の面積は 底辺×高さ÷2。`],
        solution: `${M(`y=${p.w}\\times ${fmtLin(p.v, 0)}\\div2=${fmtLin(k, 0)}`)}。よって ${eqM(k, 0)}`,
        point: '動点の面積は、変わらない長さ（底辺）と変わる長さ（高さ）に分けて考える。',
        matchers: [mE('LINAPP-RATE', 2 * k, 0, '三角形の面積は ÷2 を忘れないで。'), mE('LINAPP-SEGMENT', p.h * p.v / 2, 0, '底辺は AD だよ。')]
      };
      if (step === 3) return {
        ctx, diagram, given: `点Pが C に着くのは ${t2} 秒後です。`, ask: `△APD の面積が変わらないのは、${X} がどんな範囲のときですか。`, answer: itv(t1, t2, ''),
        hints: ['点Pがどの辺の上にあるとき、AD を底辺とした高さが変わらないかを考えよう。', '高さが変わらないのは、点Pが AD と平行な辺の上を動くとき。その辺の両はしに着く時刻を使おう。'],
        solution: `点Pが辺BC上にあるとき、高さは AB＝${p.h} cm で一定。B に着くのが ${t1} 秒後、C に着くのが ${t2} 秒後なので ${M(`${t1}\\leqq x\\leqq${t2}`)}`,
        point: '一定になる区間は、その辺の両はしに着く時刻で表す。',
        matchers: p.v === 1 ? [] : [{ code: 'LINAPP-SEGMENT', type: 'interval', value: [String(p.h), String(p.h + p.w)], message: 'それは道のり（cm）だよ。時間に直そう。' }]
      };
      if (step === 4) {
        const S = k * p.m, x2 = t3 - p.m;
        return {
          ctx, diagram, given: `点Pは ${t1} 秒後に B、${t2} 秒後に C、${t3} 秒後に D に着きます。`, ask: `△APD の面積が ${S} cm<sup>2</sup> になるときは2回あります。2回目は、A を出発してから何秒後ですか。`, answer: num(x2, '秒後', { lhs: 'x' }),
          hints: ['1回目は点Pが辺AB上、2回目は辺CD上にあるとき。2回目は CD 上で高さ PD がどうなるかを考えよう。', `面積が ${S} cm<sup>2</sup> になる高さ PD をまず求めよう（底辺 AD＝${p.w} cm）。`],
          solution: `${M(`${p.w}\\times PD\\div2=${S}`)} より ${M(`PD=${2 * S / p.w}`)}（cm）。D に着く ${t3} 秒後より ${M(`${2 * S / p.w}\\div${p.v}=${p.m}`)}（秒）前なので、${M(`${t3}-${p.m}=${x2}`)}。答え ${x2} 秒後`,
          point: '面積が同じ値になる時刻が2つあるとき、どの区間の時刻かを確かめる。',
          matchers: [mN('LINAPP-SEGMENT', p.m, 'それは1回目（点Pが AB 上）の時刻だよ。')]
        };
      }
      const opts = [
        { code: '', pts: [[0, 0], [t1, top], [t2, top], [t3, 0]] },
        { code: 'LINAPP-SEGMENT', message: '点Pが BC 上にある間は面積が一定だよ。', pts: [[0, 0], [(p.h + p.w / 2) / p.v, top], [t3, 0]] },
        { code: 'LINAPP-SEGMENT', message: `点Pが B に着くのは ${t1} 秒後だよ（AB＝${p.h} cm）。`, pts: [[0, 0], [p.w / p.v, top], [(p.w + p.h) / p.v, top], [(2 * p.w + p.h) / p.v, 0]] },
        { code: 'LINAPP-SEGMENT', message: '点Pが CD 上にあると、高さ PD は短くなっていくよ。', pts: [[0, 0], [t1, top], [t3, top]] }
      ];
      return {
        ctx, diagram, given: `点Pは ${t1} 秒後に B、${t2} 秒後に C、${t3} 秒後に D に着きます。`,
        ask: `点Pが A を出発してから D に着くまでの、${X} と ${Y} の関係を表すグラフを、ア〜エから1つ選びなさい。`, answer: choiceAnswer(opts, p.perm, { xUnit: '秒', yUnit: 'cm²' }),
        hints: ['点Pが AB・BC・CD の上にあるとき、それぞれ面積は増える・一定・減るのどれかを考えよう。', 'グラフが折れ曲がる時刻（B・C に着く時刻）と、一番大きい面積を確かめよう。'],
        solution: `0〜${t1} 秒は増え、${t1}〜${t2} 秒は ${top} cm<sup>2</sup> で一定、${t2}〜${t3} 秒は減って 0 になるグラフ。`,
        point: '動点のグラフは、区間ごとの増減と、区切りの時刻で選ぶ。', matchers: []
      };
    }
  };

  /* ===== B4 動点：直角台形 B→C→D、△ABP（CD 上でも一次式） ===== */
  const B4 = {
    id: 'B4', scene: 'B', name: '台形の周上の動点',
    tags: { 1: 'linapp.moving_area_linear', 2: 'linapp.moving_area_linear', 3: 'linapp.interpret', 4: 'linapp.moving_area_linear', '5g': 'linapp.graph' },
    gen(r) {
      const base = pick(r, [[3, 4, 5], [4, 3, 5]]), k = pick(r, [2, 3]);
      const e = base[0] * k, h = base[1] * k, cd = base[2] * k;
      return { e0: base[0], h0: base[1], c0: base[2], k, e, h, cd, v: pick(r, [1, 2]), L: int(r, e + 2, 18), i: int(r, 1, k - 1), perm: int(r, 0, 23) };
    },
    valid(p) {
      return p.h <= 12 && p.L - p.e >= 2 && (p.h * p.v) % 2 === 0 && p.L % p.v === 0 && (p.L + p.c0 * p.i) % p.v === 0 && (p.h * (p.L - p.e)) % 2 === 0
        && (p.h * (p.L - p.e0 * p.i)) % 2 === 0 && p.i >= 1 && p.i <= p.k - 1 && (p.L + p.cd) % p.v === 0;
    },
    safe: { e0: 3, h0: 4, c0: 5, k: 2, e: 6, h: 8, cd: 10, v: 1, L: 12, i: 1, perm: 11 },
    // 面積 y を点Pの座標から幾何で求める（B を原点、BC を x 軸、BA を y 軸）
    area(p, x) {
      const s = p.v * x;
      let px;
      if (s <= p.L) px = s; else px = p.L - p.e * Math.min(s - p.L, p.cd) / p.cd;
      return p.h * px / 2;
    },
    model(p) { return { pieces: [[0, 0], [p.L / p.v, p.h * p.L / 2], [(p.L + p.cd) / p.v, p.h * (p.L - p.e) / 2]] }; },
    build(p, step) {
      const t1 = p.L / p.v, t2 = (p.L + p.cd) / p.v, top = p.h * p.L / 2, end = p.h * (p.L - p.e) / 2, k = p.h * p.v / 2;
      const ctx = `下の図のような、${M('AD\\parallel BC')}、${M('\\angle B=90^\\circ')} の台形ABCDがある。点Pは B を出発し、辺上を B→C→D の順に毎秒 ${p.v} cm の速さで動き、D で止まる。点Pが B を出発してから ${X} 秒後の △ABP の面積を ${Y} cm<sup>2</sup> とする。ただし、点Pが B にあるときは ${M('y=0')} とする。`;
      const fig = { kind: 'poly', points: [{ name: 'A', x: 0, y: p.h }, { name: 'B', x: 0, y: 0 }, { name: 'C', x: p.L, y: 0 }, { name: 'D', x: p.L - p.e, y: p.h }],
        sides: [{ from: 'A', to: 'B', text: `${p.h} cm` }, { from: 'B', to: 'C', text: `${p.L} cm` }, { from: 'C', to: 'D', text: `${p.cd} cm` }, { from: 'D', to: 'A', text: `${p.L - p.e} cm` }], rightAngles: ['A', 'B'],
        extra: { P: { x: p.L - 0.3 * p.e, y: 0.3 * p.h } }, shade: ['A', 'B', 'P'], route: 'B→C→D',
        title: '台形ABCDと点P', desc: `AD∥BC、∠B=90°の台形ABCD。AB=${p.h}cm、BC=${p.L}cm、CD=${p.cd}cm、AD=${p.L - p.e}cm。図は点PがCD上にある例で、△ABPに色をつけている。` };
      const diagram = { parts: [fig] };
      if (step === 1) return {
        ctx, diagram, ask: '点Pが C に着くのは、B を出発してから何秒後ですか。', answer: num(t1, '秒後', { lhs: 'x' }),
        hints: ['B から C までの道のりを図から読もう。', '時間 ＝ 道のり ÷ 速さ。'],
        solution: `${M(`${p.L}\\div${p.v}=${t1}`)}。答え ${t1} 秒後`,
        point: '動点の問題は、各頂点に着く時刻を先に求める。',
        matchers: p.v === 1 ? [] : [mN('LINAPP-SEGMENT', p.L, 'それは道のり（cm）だよ。速さでわって時間に直そう。')]
      };
      if (step === 2) return {
        ctx, diagram, given: `点Pは ${t1} 秒後に C に着きます。`, ask: `点Pが辺BC上にあるとき（${M(`0\\leqq x\\leqq${t1}`)}）、${Y} を ${X} の式で表しなさい。`, answer: eqn(k, 0),
        hints: [`△ABP の底辺を AB（${p.h} cm）とすると、高さは BP。`, `${X} 秒後の BP は ${M(fmtLin(p.v, 0))} cm。三角形の面積は 底辺×高さ÷2。`],
        solution: `${M(`y=${p.h}\\times ${fmtLin(p.v, 0)}\\div2=${fmtLin(k, 0)}`)}。よって ${eqM(k, 0)}`,
        point: '動点の面積は、変わらない長さ（底辺）と変わる長さ（高さ）に分けて考える。',
        matchers: [mE('LINAPP-RATE', 2 * k, 0, '三角形の面積は ÷2 を忘れないで。')]
      };
      if (step === 3) return {
        ctx, diagram, ask: '点Pが D に着いたとき、△ABP の面積は何 cm<sup>2</sup> ですか。', answer: num(end, 'cm²', { lhs: 'y' }),
        hints: ['点Pが D にあるとき、△ABP は △ABD になる。', `底辺を AB とすると、高さは AD（${p.L - p.e} cm）。`],
        solution: `${M(`${p.h}\\times${p.L - p.e}\\div2=${end}`)}。答え ${end} cm<sup>2</sup>`,
        point: '点Pが CD 上を動くと、AB からの距離（高さ）は BC から AD の長さへ変わる。',
        matchers: [mN('LINAPP-SEGMENT', top, 'それは点Pが C にあるときの面積だよ。'), mN('LINAPP-SEGMENT', 0, '点Pが D にあっても、△ABP はつぶれないよ。')]
      };
      if (step === 4) {
        const S = p.h * (p.L - p.e0 * p.i) / 2, x2 = (p.L + p.c0 * p.i) / p.v, x1 = (p.L - p.e0 * p.i) / p.v;
        return {
          ctx, diagram, given: `点Pは ${t1} 秒後に C、${t2} 秒後に D に着きます。`,
          ask: `△ABP の面積が ${S} cm<sup>2</sup> になるときは2回あります。2回目は、B を出発してから何秒後ですか。`, answer: num(x2, '秒後', { lhs: 'x' }),
          hints: ['1回目は点Pが辺BC上、2回目は辺CD上にあるとき。点Pが CD 上にあるとき、y は一定の割合で減る。', 'C に着いたときと D に着いたときの面積と時刻を使おう。'],
          solution: `点Pが CD 上にあるとき、${Y} は一定の割合で減る（一次関数）。${t1} 秒後（C）に ${top} cm<sup>2</sup>、${t2} 秒後（D）に ${end} cm<sup>2</sup> なので、${t2 - t1} 秒で ${top - end} 減る。${S} cm<sup>2</sup> になるのは ${top - S} 減ったときで、これは ${top - end} の ${M(fr(top - S, top - end))} にあたるから、C に着いてから ${M(`${t2 - t1}\\times${fr(top - S, top - end)}=${x2 - t1}`)}（秒後）。${M(`${t1}+${x2 - t1}=${x2}`)}。答え ${x2} 秒後`,
          point: '面積が同じ値になる時刻が2つあるとき、どの区間の時刻かを確かめる。',
          matchers: Number.isInteger(x1) ? [mN('LINAPP-SEGMENT', x1, 'それは1回目（点Pが BC 上）の時刻だよ。')] : []
        };
      }
      // CD を e cm とまちがえた終わりの時刻。小さいグラフで目もり1つ分より近いときは、1目もり手前にする
      const xs4 = R.niceStep(t2, 8), tE = (p.L + p.e) / p.v, tWrong = t2 - tE >= xs4 || t2 - xs4 <= t1 ? tE : t2 - xs4;
      const opts = [
        { code: '', pts: [[0, 0], [t1, top], [t2, end]] },
        { code: 'LINAPP-SEGMENT', message: '点Pが D にあっても面積は 0 にならないよ。', pts: [[0, 0], [t1, top], [t2, 0]] },
        { code: 'LINAPP-SEGMENT', message: '点Pが CD 上を動くと、AB からの距離は短くなるよ。', pts: [[0, 0], [t1, top], [t2, top]] },
        { code: 'LINAPP-SEGMENT', message: `CD の長さは ${p.cd} cm だよ。D に着く時刻を確かめよう。`, pts: [[0, 0], [t1, top], [tWrong, end]] }
      ];
      return {
        ctx, diagram, given: `点Pは ${t1} 秒後に C、${t2} 秒後に D に着きます。D に着いたときの面積は ${end} cm<sup>2</sup> です。`,
        ask: `点Pが B を出発してから D に着くまでの、${X} と ${Y} の関係を表すグラフを、ア〜エから1つ選びなさい。`, answer: choiceAnswer(opts, p.perm, { xUnit: '秒', yUnit: 'cm²' }),
        hints: ['点Pが BC 上・CD 上にあるとき、面積はそれぞれ増える・減るのどちらかを考えよう。', 'グラフの折れ曲がる時刻（C に着く時刻）と、終わりの時刻・面積を確かめよう。'],
        solution: `0〜${t1} 秒は増えて ${top} cm<sup>2</sup>、${t1}〜${t2} 秒は一定の割合で減って ${end} cm<sup>2</sup> になるグラフ。`,
        point: '動点のグラフは、区間ごとの増減と、区切りの時刻・値で選ぶ。', matchers: []
      };
    }
  };

  const TEMPLATES = [A1, A2, A3, A4, A5, B1, B2, B3, B4];
  const BY_ID = Object.fromEntries(TEMPLATES.map(t => [t.id, t]));

  /* ---------- 問題データにまとめる ---------- */
  function makeQ(tpl, params, step, variant, spec, sceneSeed) {
    const ans = spec.answer;
    const tagKey = variant === 'graph' ? '5g' : step;
    const tag = tpl.tags[tagKey];
    const answerSpec = ans.kind === 'interval' ? { kind: 'interval', canonicalValue: [ans.lo, ans.hi], unit: ans.unit }
      : ans.kind === 'choice' ? { kind: 'choice', canonicalValue: ans.correct }
        : ans.kind === 'linearExpression' ? { kind: 'linearExpression', canonicalValue: ans.latex, formPolicy: { form: 'y=ax+b', requireYEquals: true, allowSwap: false } }
          : { kind: 'integer', canonicalValue: ans.latex, unit: ans.unit, formPolicy: { requireReducedFraction: true, numericEquivalence: true } };
    // 正答と同じ値の見立て・重なる見立ては外す
    const seen = new Set();
    const matchers = (spec.matchers || []).filter(m => {
      const key = m.type + ':' + canonical(m.value);
      const same = (m.type === 'number' && ans.kind === 'integer' && Number(m.value) === ans.value)
        || (m.type === 'equation' && m.value === ans.latex)
        || (m.type === 'interval' && ans.kind === 'interval' && m.value[0] === ans.lo && m.value[1] === ans.hi);
      if (same || seen.has(key)) return false;
      seen.add(key); return true;
    });
    let answerHtml;
    if (ans.kind === 'choice') answerHtml = ans.correct;
    else if (ans.kind === 'interval') answerHtml = M(`${ans.lo}\\leqq x\\leqq${ans.hi}`);
    else if (ans.kind === 'linearExpression') answerHtml = M(ans.latex);
    else answerHtml = (ans.pre ? ans.pre + ' ' : '') + M(ans.latex) + (ans.unit ? ' ' + unitHtml(ans.unit) : '');
    const fpObj = { courseId: COURSE_ID, templateId: tpl.id, step, variant, generatedParams: params, answerSpec };
    const prompt = `<p class="ctx">${spec.ctx}</p>` + (spec.given ? `<p class="given">${spec.given}</p>` : '') + `<p class="ask">${spec.ask}</p>`;
    return {
      templateId: tpl.id, scene: tpl.scene, step, variant, slotKey: `${tpl.id}:${step}:${variant}`, courseId: COURSE_ID,
      subskillTag: tag, coverageGroup: TAG_GROUP[tag], difficulty: step <= 1 ? 1 : step <= 3 ? 2 : 3,
      responseMode: 'chain', generatedParams: params, fingerprint: fnvParts([canonical(fpObj)]).toString(36), sceneSeed,
      prompt, promptParts: [{ type: 'html', value: prompt }], diagramModel: spec.diagram, diagram: spec.diagram,
      answerSpec, answer: answerHtml, answerKind: ans.kind, answerLatex: ans.latex, ans, unit: ans.unit || '',
      misconceptionCodes: Array.from(new Set(matchers.map(m => m.code))), diagnosticMatchers: matchers,
      hints: [spec.hints[0], spec.hints[1], spec.solution], hintScope: 'question', solution: spec.solution, workedSolution: spec.solution,
      generalPoint: mathify(spec.point), eligibleBlueprintYears: ['R04', 'R05', 'R06', 'R07', 'R08'],
      provenance: { rngVersion: RNG_VERSION, origin: 'original', note: '沖縄県入試の出題構造だけを参考にした独自生成' }
    };
  }

  // 場面の中で、数で答える2つの問いの答えが同じにならないこと（同じ数を2回書かせない）
  function answersDistinct(tpl, params) {
    const seen = new Set();
    for (let s = 1; s <= 5; s++) {
      let spec; try { spec = tpl.build(params, s, 'main'); } catch (e) { return false; }
      const a = spec && spec.answer;
      if (!a || a.kind !== 'integer') continue;
      if (seen.has(a.value)) return false;
      seen.add(a.value);
    }
    return true;
  }
  // 4択のグラフどうしの違い：どの2つも、折れ点・はしの点のどこかで目もり1つ分以上ちがう（小さい図でも見分けられる）
  function choiceGap(a, b, spec) {
    const ev = (pts, x) => { for (let i = 0; i + 1 < pts.length; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[i + 1]; if (x >= x0 - 1e-9 && x <= x1 + 1e-9) return x1 === x0 ? y1 : y0 + (y1 - y0) * (x - x0) / (x1 - x0); } return null; };
    let g = Math.abs(a[a.length - 1][0] - b[b.length - 1][0]) / spec.xStep;
    a.concat(b).forEach(([x]) => { const ya = ev(a, x), yb = ev(b, x); if (ya != null && yb != null) g = Math.max(g, Math.abs(ya - yb) / spec.yStep); });
    // 同じ数の折れ点なら、対応する折れ点の横・たてのずれ
    if (a.length === b.length) a.forEach((pa, i) => { g = Math.max(g, Math.abs(pa[0] - b[i][0]) / spec.xStep, Math.abs(pa[1] - b[i][1]) / spec.yStep); });
    return g;
  }
  function choicesSpread(answer) {
    if (!answer || answer.kind !== 'choice') return Infinity;
    const g0 = answer.options[0].graph, spec = R.graphSpec({ xMax: g0.xMax, yMax: g0.yMax, yMin: g0.yMin, compact: true });
    let m = Infinity;
    for (let i = 0; i < answer.options.length; i++) for (let j = i + 1; j < answer.options.length; j++) m = Math.min(m, choiceGap(answer.options[i].graph.series[0].pts, answer.options[j].graph.series[0].pts, spec));
    return m;
  }
  function choicesOk(tpl, params) {
    if (!tpl.tags['5g'] && tpl.scene !== 'B') return true;
    let spec; try { spec = tpl.build(params, 5, 'graph'); } catch (e) { return false; }
    return !spec || !spec.answer || choicesSpread(spec.answer) >= 1;
  }
  function templateSeed(seed, mode, slot) { return fnvParts([seed >>> 0, mode, slot, COURSE_ID]); }
  // 場面のパラメータ（成立条件を満たすまで最大50回。だめなら予備）
  function makeScene(tid, tSeed, rejectFn) {
    const tpl = BY_ID[tid];
    if (!tpl) throw new Error('知らないテンプレート: ' + tid);
    for (let retry = 0; retry < MAX_RETRY; retry++) {
      const qSeed = fnvParts([tSeed >>> 0, tid, retry]);
      const params = tpl.gen(mulberry32(qSeed));
      if (!params || !tpl.valid(params) || !answersDistinct(tpl, params) || !choicesOk(tpl, params)) continue;
      if (rejectFn && rejectFn(tpl, params)) continue;
      return { tpl, params, seed: qSeed, retry, fallback: false };
    }
    // 予備：場面Aは「気温と高さ」、場面B・予備そのものは検証済みの固定値
    if (tpl.scene === 'A' && tid !== 'A5') { const s = makeScene('A5', tSeed, rejectFn); s.fallback = true; return s; }
    return { tpl, params: tpl.safe, seed: 0, retry: MAX_RETRY, fallback: true };
  }
  function buildQuestion(scene, step, variant) {
    const spec = scene.tpl.build(scene.params, step, variant);
    const q = makeQ(scene.tpl, scene.params, step, variant, spec, scene.seed);
    q.seed = scene.seed; q.retry = scene.retry;
    return q;
  }

  /* ---------- 1セット10問の配列 ----------
   * 場面B：動点（B3・B4）約2/3、配置（B1・B2）約1/3。
   * 動点のとき：場面Aは A1〜A4、グラフの4択は B⑤。配置のとき：場面Aは区分的な関係をふくむ A2・A3、グラフの4択は A⑤。
   * → どのセットも model・graph・compare・piecewise_or_moving の4群を満たす。 */
  function planSession(seed, mode) {
    const r = mulberry32(fnvParts([seed >>> 0, mode, 'plan', COURSE_ID]));
    const moving = r() < 2 / 3;
    const bId = moving ? pick(r, ['B3', 'B4']) : pick(r, ['B1', 'B2']);
    const aId = moving ? pick(r, ['A1', 'A2', 'A3', 'A4']) : pick(r, ['A2', 'A3']);
    const slots = [];
    for (let s = 1; s <= 5; s++) slots.push(`${aId}:${s}:${s === 5 && !moving ? 'graph' : 'main'}`);
    for (let s = 1; s <= 5; s++) slots.push(`${bId}:${s}:${s === 5 && moving ? 'graph' : 'main'}`);
    return slots;
  }
  function parseSlot(k) { const [tid, s, variant] = k.split(':'); return { tid, step: Number(s), variant }; }

  // slots を省くと通常の10問。復習では、まちがえた問題の slotKey の並びと、出題済みの fingerprint を渡す
  function makeSession(seed, slots, excludedFingerprints, mode) {
    const m = mode || (slots ? 'review' : 'normal');
    const excluded = new Set(excludedFingerprints || []);
    const out = [];
    if (!slots) {
      const plan = planSession(seed, m);
      const scenes = {};
      plan.forEach((key, i) => {
        const { tid, step, variant } = parseSlot(key);
        const sceneSlot = i < 5 ? 0 : 1;
        if (!scenes[sceneSlot]) scenes[sceneSlot] = makeScene(tid, templateSeed(seed, m, sceneSlot));
        const q = buildQuestion(scenes[sceneSlot], step, variant);
        q.slot = i; q.replayId = fnvParts([q.fingerprint, seed >>> 0]).toString(36);
        out.push(q);
      });
      return out;
    }
    slots.forEach((key, i) => {
      const { tid, step, variant } = parseSlot(key);
      const scene = makeScene(tid, templateSeed(seed, m, i), (tpl, params) => {
        const q = makeQ(tpl, params, step, variant, tpl.build(params, step, variant), 0);
        return excluded.has(q.fingerprint);
      });
      const q = buildQuestion(scene, step, variant);
      excluded.add(q.fingerprint);
      q.slot = i; q.replayId = fnvParts([q.fingerprint, seed >>> 0]).toString(36);
      out.push(q);
    });
    return out;
  }

  // 図（表・グラフ・図形）の HTML
  function figureHtml(q, idBase, opts) { return R.render(q.diagram, idBase, opts); }

  window.LinappQuestions = {
    COURSE_ID, RNG_VERSION, SCHEMA_VERSION, SET_SIZE, COVERAGE_REQUIRED_GROUPS, COVERAGE_GROUP_MAP, TAG_GROUP, TEMPLATES, BY_ID,
    planSession, makeSession, makeScene, buildQuestion, answersDistinct, choicesSpread, templateSeed, fnvParts, mulberry32, canonical, perm4, figureHtml, unitHtml
  };
})();
