(() => {
  'use strict';
  const Q = window.LinappQuestions;
  const R = window.LinappRenderer;
  const KEYS = { course: `nyushi-series:v2:course:${Q.COURSE_ID}`, history: `nyushi-series:v2:history:${Q.COURSE_ID}` };
  const TOTAL = Q.SET_SIZE;      // 10問（2場面×5問）
  const CLEAR_SCORE = 9;         // 10問中9問以上でクリア
  const NEXT_GUARD_MS = 500;
  const HISTORY_MAX = 20;
  const app = document.querySelector('#app');
  const handwriting = window.SquareRootsHandwriting; // 兄弟アプリと同じ手書き部品
  const memory = new Map();
  let state = { screen: 'HOME' };

  const CLEAR_MESSAGES = ['クリア！ 表・式・グラフを行き来して考えられたね。', 'クリア！ 条件の変わり目をしっかり読めたね。', 'クリア！ この調子で入試本番も落ち着いていこう。'];

  /* ---------- 保存（すべて try-catch。使えない端末ではメモリに置く） ---------- */
  const store = {
    get(k) { try { const v = localStorage.getItem(k); return v === null && memory.has(k) ? memory.get(k) : v; } catch { return memory.has(k) ? memory.get(k) : null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { memory.set(k, v); } },
    del(k) { try { localStorage.removeItem(k); } catch { /* 使えない環境 */ } memory.delete(k); }
  };
  function readJSON(key, fallback) {
    try {
      const v = JSON.parse(store.get(key));
      return v && v.schemaVersion === Q.SCHEMA_VERSION ? v : fallback;
    } catch { return fallback; }
  }
  const courseData = () => readJSON(KEYS.course, { schemaVersion: Q.SCHEMA_VERSION, rngVersion: Q.RNG_VERSION, highest: 0, failed: [] });
  const historyItems = () => { const h = readJSON(KEYS.history, null); return h && Array.isArray(h.items) ? h.items : []; };
  function saveCourse(patch) { store.set(KEYS.course, JSON.stringify({ ...courseData(), ...patch, schemaVersion: Q.SCHEMA_VERSION, rngVersion: Q.RNG_VERSION })); }
  function addHistory(score, status) {
    const items = [{ when: new Date().toLocaleString('ja-JP'), score, total: TOTAL, status }, ...historyItems()].slice(0, HISTORY_MAX);
    store.set(KEYS.history, JSON.stringify({ schemaVersion: Q.SCHEMA_VERSION, rngVersion: Q.RNG_VERSION, items }));
  }

  /* ---------- 表示の小物 ---------- */
  function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  let mathJaxWarned = false;
  function typeset(root) {
    const mj = window.MathJax;
    if (mj && mj.typesetPromise) return mj.typesetPromise([root || app]).catch(() => {});
    return Promise.resolve();
  }
  function watchMathJax() {
    setTimeout(() => {
      if (window.MathJax && window.MathJax.typesetPromise) { typeset(); return; }
      if (mathJaxWarned) return;
      mathJaxWarned = true;
      document.documentElement.classList.add('no-mathjax');
      const bar = document.createElement('div');
      bar.className = 'mj-warning'; bar.setAttribute('role', 'alert');
      bar.innerHTML = '数式を表示する部品を読みこめませんでした。インターネットにつながっているか確かめて、<button type="button" class="ghost" id="mj-reload">ページを読みこみ直す</button>';
      document.body.append(bar);
      bar.querySelector('#mj-reload').onclick = () => location.reload();
    }, 10000);
  }
  const dfrac = html => String(html).replace(/\\frac(?![A-Za-z])/g, '\\dfrac');
  // 数式のすぐあとの句読点だけが次の行へ行かないように、数式と句読点をひとまとめにする
  const keepPunct = html => String(html).replace(/(\\\((?:(?!\\\)).)*\\\))([。、，．）」]+)/g, '<span class="nw">$1$2</span>');
  // 生徒の答え。生の入力は MathJax に渡さず、部品が描き直した studentLatex だけを数式にする
  function answerView(a) {
    if (a.input === 'GIVE_UP') return '（ヒント3を使用）';
    if (a.q.answerKind === 'choice') return esc(a.input);
    if (a.studentLatex) return `\\(${esc(dfrac(a.studentLatex))}\\)`;
    const raw = Array.isArray(a.input) ? a.input.join(' ／ ') : a.input;
    return `<span class="tex2jax_ignore mathjax_ignore">${esc(raw)}</span>`;
  }
  function confetti(big) {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const layer = document.createElement('div');
    layer.className = 'confetti'; layer.setAttribute('aria-hidden', 'true');
    const palettes = [['#1d4ed8', '#f59e0b', '#16a34a', '#db2777'], ['#4f46e5', '#facc15', '#0ea5e9', '#f97316'], ['#7c3aed', '#14b8a6', '#f43f5e', '#eab308']];
    const colors = palettes[Date.now() % palettes.length];
    const n = big ? 90 : 26;
    for (let i = 0; i < n; i++) {
      const p = document.createElement('i');
      p.style.left = `${(i * 37) % 100}%`;
      p.style.background = colors[i % colors.length];
      p.style.animationDelay = `${(i % 10) * 60}ms`;
      p.style.setProperty('--drift', `${((i * 53) % 120) - 60}px`);
      layer.append(p);
    }
    document.body.append(layer);
    setTimeout(() => layer.remove(), 2600);
  }
  // 確認のモーダル（modal-dialog.js）が開いている間は、決定・ヒント・ホーム・次へを受け付けない
  const modalOpen = () => !!window.AppModal?.isOpen?.();

  /* ---------- HOME ---------- */
  function home() {
    state = { screen: 'HOME' };
    handwriting?.reset(false);
    const h = historyItems();
    const statusText = x => (x.status === 'clear' ? 'クリア' : x.status === 'interrupted' ? '中断' : '挑戦中');
    app.innerHTML = `<section class="home"><div class="start"><div class="start-in"><h1 class="title"><span class="emoji-icon">👹</span>高校入試対策シリーズ<br>〜一次関数の活用〜</h1><button class="primary" id="start">▶ スタート！</button><a class="about" href="legal.html">このアプリについて</a></div></div><aside class="history-card"><h2>学習の履歴</h2><div class="history-list">${h.length ? h.map(x => `<div class="history-item"><strong>${Number(x.score) || 0} / ${Number(x.total) || TOTAL}</strong>　${statusText(x)}<br><small>${esc(x.when)}</small></div>`).join('') : '<p class="notice">まだ記録はありません。</p>'}</div><hr><button class="ghost danger" id="reset">この端末の記録を消す</button></aside></section>`;
    document.querySelector('#start').onclick = () => begin('normal');
    document.querySelector('#reset').onclick = async () => {
      if (modalOpen()) return;
      const ok = await AppModal.confirm('このアプリの記録だけを消します。\nよろしいですか？', { title: '記録を消す？', okLabel: '消す', cancelLabel: 'やめる', tone: 'danger' });
      if (!ok || state.screen !== 'HOME') return;
      store.del(KEYS.course); store.del(KEYS.history); home();
    };
  }

  /* ---------- QUESTION ---------- */
  function begin(mode, slots, excluded) {
    const seed = Date.now() >>> 0;
    state = { screen: 'QUESTION', mode, seed, qs: Q.makeSession(seed, slots, excluded, mode), i: 0, answers: [], hints: 0, locked: false, choice: '' };
    renderQuestion();
  }

  // 入力欄の「決定」を、実キーの Enter と、仮想キーボードの ↵（MathLive の change）の両方で受ける（兄弟アプリと同じ）
  function bindMathFieldSubmit(mf, onSubmit) {
    if (!mf || mf.dataset.submitBound) return;
    mf.dataset.submitBound = '1';
    let last = 0;
    const fire = () => { const now = Date.now(); if (now - last < 400) return; last = now; onSubmit(); };
    GraderCore.setupMathField(mf, { onEnter: event => { if (!event.repeat) fire(); } });
    mf.addEventListener('change', () => {
      const focused = typeof mf.hasFocus === 'function' ? mf.hasFocus() : document.activeElement === mf;
      if (focused) fire();
    });
    mf.addEventListener('input', e => { if (e && e.inputType === 'insertLineBreak') fire(); });
  }
  // 仮想キーボードが出ている間は <html> に vk-open を付けて高さ固定をゆるめ、入力欄・判定・決定をキーボードの上へ（兄弟アプリと同じ）
  function followVirtualKeyboard(getTargets) {
    const vk = window.mathVirtualKeyboard;
    followVirtualKeyboard.getTargets = getTargets;
    if (!vk || followVirtualKeyboard.bound) return;
    followVirtualKeyboard.bound = true;
    const update = () => {
      const h = Math.round(vk.boundingRect?.height || 0), open = vk.visible !== false && h > 0, root = document.documentElement;
      const was = root.classList.contains('vk-open');
      root.classList.toggle('vk-open', open);
      root.style.setProperty('--vk-height', `${open ? h : 0}px`);
      if (!open) { if (was) window.scrollTo(0, 0); return; }
      measure(h);
      if (!was) setTimeout(() => { if (document.documentElement.classList.contains('vk-open')) measure(Math.round(vk.boundingRect?.height || 0)); }, 300);
    };
    const measure = h => {
      requestAnimationFrame(() => {
        const rects = (followVirtualKeyboard.getTargets() || []).filter(Boolean).map(e => e.getBoundingClientRect())
          .filter(r => r.width > 0 || r.height > 0 || r.top !== 0 || r.left !== 0);
        if (!rects.length) return;
        const top = Math.min(...rects.map(r => r.top)), bottom = Math.max(...rects.map(r => r.bottom));
        const visibleBottom = window.innerHeight - h - 8;
        let dy = 0;
        if (bottom > visibleBottom) dy = bottom - visibleBottom;
        if (top - dy < 8) dy = top - 8;
        if (dy) window.scrollBy(0, dy);
      });
    };
    vk.addEventListener('geometrychange', update);
    vk.addEventListener('virtual-keyboard-toggle', update);
    window.addEventListener('resize', update);
    followVirtualKeyboard.update = update;
  }

  function fieldHtml(id, label) { return `<div class="input-wrap"><math-field id="${id}" inputmode="latin" aria-label="${label}"></math-field></div>`; }
  function answerRowHtml(q) {
    const a = q.ans;
    const unit = a.unit ? `<span class="unit" aria-label="単位">${Q.unitHtml(a.unit)}</span>` : '';
    if (a.kind === 'choice') return `<div class="answer-row choice-row"><span class="chosen" id="chosen" aria-live="polite">ア〜エから選んでね</span><button class="primary" id="submit">決定</button></div>`;
    if (a.kind === 'interval') return `<div class="answer-row interval-row">${fieldHtml('answer', '変域の左はしの数')}<span class="rel">\\(\\leqq x\\leqq\\)</span>${fieldHtml('answer2', '変域の右はしの数')}${unit}<button class="primary" id="submit">決定</button></div>`;
    const pre = a.pre ? `<span class="unit pre">${esc(a.pre)}</span>` : '';
    return `<div class="answer-row">${pre}${fieldHtml('answer', a.kind === 'linearExpression' ? '式を入力（y= から）' : '答えを入力')}${unit}<button class="primary" id="submit">決定</button></div>`;
  }
  function helpText(q) {
    const k = q.ans.kind;
    if (k === 'choice') return '※ グラフをタップして選び、決定を押そう。';
    if (k === 'interval') return '※ 半角の数字で、左に小さいほう・右に大きいほうを入れよう。';
    if (k === 'linearExpression') return '※ 半角で、y= から書こう（例：y=3x+5）。';
    return '※ 半角の数字で入力。単位は書かなくてよい。';
  }
  // スマホ幅（700px 以下。style.css の @media (max-width:700px) と同じ境目）では、図を文字の大きい形で描く
  const NARROW_MQ = window.matchMedia ? window.matchMedia('(max-width:700px)') : null;
  const isNarrow = () => !!(NARROW_MQ && NARROW_MQ.matches);
  function choicesHtml(q, narrow) {
    return `<div class="choices" role="group" aria-label="グラフの選択肢">${q.ans.options.map(o => `<button type="button" class="choice" data-choice="${o.label}" aria-pressed="false"><span class="choice-label">${o.label}</span>${R.choiceSvg(o.graph, `c${state.i}-${o.label}`, { narrow })}</button>`).join('')}</div>`;
  }
  // 画面の幅が境目をまたいだら（回転・ウィンドウの大きさの変更）、図だけを描き直す。入力・選んだもの・○×の札はそのまま
  function refreshFigures() {
    if (!state || state.screen !== 'QUESTION') return;
    const q = state.qs[state.i];
    if (!q) return;
    const narrow = isNarrow();
    if (narrow === state.figNarrow) return; // 境目をまたいでいなければ何もしない
    state.figNarrow = narrow;
    const isChoice = q.ans.kind === 'choice';
    const parts = document.querySelector('.figure-wrap > .fig-parts');
    if (parts && q.diagram) {
      const tmp = document.createElement('div');
      tmp.innerHTML = Q.figureHtml(q, `fig${state.i}`, isChoice ? { compact: true, narrow } : { narrow });
      const fresh = tmp.firstElementChild;
      if (fresh) { parts.replaceWith(fresh); typeset(fresh); } // 表の見出しの数式（x・y）を整える
    }
    if (isChoice) {
      document.querySelectorAll('.choice[data-choice]').forEach(b => {
        const o = q.ans.options.find(x => x.label === b.dataset.choice), old = b.querySelector('svg');
        if (!o || !old) return;
        const tmp = document.createElement('div');
        tmp.innerHTML = R.choiceSvg(o.graph, `c${state.i}-${o.label}`, { narrow });
        if (tmp.firstElementChild) old.replaceWith(tmp.firstElementChild);
      });
    }
  }
  // matchMedia の change が届かない環境もあるので、resize でも確かめる（またいだときだけ描き直す）
  if (NARROW_MQ) {
    if (NARROW_MQ.addEventListener) NARROW_MQ.addEventListener('change', refreshFigures);
    else if (NARROW_MQ.addListener) NARROW_MQ.addListener(refreshFigures);
  }
  window.addEventListener('resize', refreshFigures);

  function renderQuestion() {
    const q = state.qs[state.i], total = state.qs.length;
    const score = state.answers.filter(a => a.ok).length;
    state.choice = '';
    const isChoice = q.ans.kind === 'choice';
    const narrow = isNarrow();
    state.figNarrow = narrow;
    const fig = isChoice ? (q.diagram ? Q.figureHtml(q, `fig${state.i}`, { compact: true, narrow }) : '') + choicesHtml(q, narrow) : Q.figureHtml(q, `fig${state.i}`, { narrow });
    app.innerHTML = `<section class="screen"><header class="top"><button class="ghost" id="quit">ホームへ</button><b>${state.mode === 'review' ? '復習 ' : ''}Q ${state.i + 1} / ${total}</b><b class="now-score">得点 ${score}</b></header><div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${state.i}"><i style="width:${state.i / total * 100}%"></i></div>`
      + `<div class="problem work-layout"><article class="question-card"><div class="prompt">${keepPunct(q.prompt)}</div><div class="figure-wrap${isChoice ? ' has-choices' : ''}${fig ? '' : ' empty'}">${fig}</div>`
      + answerRowHtml(q)
      + `<div class="msg-row"><div class="input-msg" id="inputmsg" role="status" aria-live="polite"></div><span class="help">${helpText(q)}</span></div></article>`
      + `<aside class="support-card"><h3>ヒント・解説</h3><button class="secondary hint-button" id="hint">ヒント</button><div class="support-scroll" id="supportscroll"><div id="hintbox"></div></div></aside></div></section>`;
    const fields = ['#answer', '#answer2'].map(s => document.querySelector(s)).filter(Boolean);
    fields.forEach((mf, k) => {
      bindMathFieldSubmit(mf, () => {
        if (state.locked) { document.querySelector('#next')?.click(); return; }
        // 変域の左の欄で決定したとき、右が空なら右の欄へ
        if (k === 0 && fields[1] && GraderCore.isBlank(fields[1].value)) { fields[1].focus(); return; }
        submit();
      });
      try { mf.mathModeSpace = '\\:'; } catch { /* 古い版では設定できない */ }
      mf.addEventListener('input', e => { if (e && e.inputType === 'insertLineBreak') return; if (currentValues().join('|') === state.msgValue) return; showInputMessage(''); });
    });
    document.querySelectorAll('[data-choice]').forEach(b => {
      b.onclick = () => {
        if (state.locked || modalOpen()) return;
        state.choice = b.dataset.choice;
        document.querySelectorAll('[data-choice]').forEach(x => { const on = x === b; x.setAttribute('aria-pressed', String(on)); x.classList.toggle('is-selected', on); });
        const c = document.querySelector('#chosen'); if (c) c.textContent = `選んだもの：${state.choice}`;
        showInputMessage('');
      };
    });
    followVirtualKeyboard(() => [document.querySelector('.answer-row'), document.querySelector('#inputmsg'), document.querySelector('#submit'), document.querySelector('.feedback'), document.querySelector('#next')]);
    document.querySelector('#quit').onclick = quit;
    document.querySelector('#hint').onclick = showHint;
    document.querySelector('#submit').onclick = submit;
    let mount = document.querySelector('#handwriting-fixed-mount');
    if (!mount) { mount = document.createElement('div'); mount.id = 'handwriting-fixed-mount'; document.body.append(mount); handwriting?.mount(mount); }
    handwriting?.reset(true);
    typeset();
    window.scrollTo(0, 0);
    followVirtualKeyboard.update?.();
  }
  function currentValues() {
    const q = state.qs[state.i];
    if (q.ans.kind === 'choice') return [state.choice || ''];
    return ['#answer', '#answer2'].map(s => document.querySelector(s)).filter(Boolean).map(mf => String(mf.value || ''));
  }

  function updateMore() {
    const el = document.querySelector('#supportscroll');
    if (!el) return;
    if (!el.dataset.moreBound) { el.dataset.moreBound = '1'; el.addEventListener('scroll', updateMore, { passive: true }); }
    el.classList.toggle('has-more', el.scrollHeight - el.scrollTop - el.clientHeight > 6);
    el.classList.toggle('has-above', el.scrollTop > 6);
  }
  window.addEventListener('resize', () => updateMore());
  function showInputMessage(text) {
    const box = document.querySelector('#inputmsg');
    if (!box) return;
    box.textContent = text;
    state.msgValue = text ? currentValues().join('|') : null;
    box.classList.remove('flash');
    if (text) { void box.offsetWidth; box.classList.add('flash'); }
  }

  function addHint(html, n) {
    const box = document.querySelector('#hintbox');
    box.insertAdjacentHTML('beforeend', `<div class="hint hint-step"><span class="hint-step-badge">${n}</span>${keepPunct(html)}</div>`);
    typeset(box).then(() => { box.lastElementChild?.scrollIntoView?.({ block: 'nearest' }); updateMore(); });
    updateMore();
  }
  async function showHint() {
    if (modalOpen()) return;
    const q = state.qs[state.i];
    if (state.locked) return;
    if (state.hints < 2) {
      state.hints++;
      addHint(q.hints[state.hints - 1], state.hints);
      if (state.hints === 2) document.querySelector('#hint').textContent = 'ヒント（答え）';
      return;
    }
    const at = state.i;
    const ok = await AppModal.confirm('答えを見ると、この問題は不正解で確定します。', { title: '⚠️ 次のヒントは答えだよ！', okLabel: '答えを見る', cancelLabel: 'やめる', tone: 'warn' });
    // 待っている間に画面や問題が変わっていたら何もしない（ギブアップは1回だけ）
    if (ok && state.screen === 'QUESTION' && state.i === at && state.qs[at] === q && !state.locked && state.hints === 2) {
      state.hints = 3;
      addHint(q.hints[2], 3);
      lock({ status: 'wrong', kind: 'wrong', reason: 'giveUp', message: '' }, 'GIVE_UP');
    }
  }

  function submit() {
    if (modalOpen() || state.locked) return;
    const q = state.qs[state.i];
    const raws = currentValues();
    let r;
    try { r = gradeAnswer(q, raws); }
    catch { r = { status: 'unreadable', kind: 'incomplete', reason: 'error', message: '読み取れませんでした。答えを確かめて、もう一度決定しよう。' }; }
    // 空欄・書きかけ・y= のない式は採点しない・消費しない・記録しない
    if (r.status === 'empty' || r.status === 'unreadable') {
      showInputMessage(r.message || '答えを入力してから決定しよう。');
      followVirtualKeyboard.update?.();
      if (q.ans.kind !== 'choice') document.querySelector('#answer')?.focus?.();
      return;
    }
    lock(r, q.ans.kind === 'choice' ? raws[0] : (raws.length > 1 ? raws : raws[0]));
  }

  function verdictOf(r) {
    if (r.status === 'correct') return { cls: 'good', title: '○ 正解' };
    if (r.status === 'negDenominator') return { cls: 'neg', title: '△ 書き直そう', note: '値は合っているけど、分母にマイナスがあるので正解には数えないよ。' };
    if (r.status === 'notReduced' && r.kind === 'notation') return { cls: 'notation', title: '× 不正解（書き方）' };
    if (r.status === 'notReduced') return { cls: 'unfinished', title: '× 不正解（あと一歩）' };
    return { cls: 'bad', title: '× 不正解' };
  }

  function lock(r, input) {
    if (state.locked) return;
    state.locked = true;
    state.lockedAt = Date.now();
    const q = state.qs[state.i];
    const ok = r.status === 'correct';
    const entry = { q, ok, status: r.status, kind: r.kind, input, studentLatex: r.studentLatex || '', hints: state.hints };
    state.answers.push(entry);
    showInputMessage('');
    document.querySelectorAll('math-field').forEach(mf => { mf.setAttribute('readonly', ''); mf.readOnly = true; });
    // 4択：正答に「○ 正答」、選んだまちがいに「× あなた」（色だけに頼らず文字でも示す）
    document.querySelectorAll('[data-choice]').forEach(b => {
      b.disabled = true;
      const right = b.dataset.choice === q.ans.correct, mine = b.dataset.choice === state.choice;
      b.classList.remove('is-selected');
      if (right) { b.classList.add('is-answer'); b.insertAdjacentHTML('beforeend', '<span class="choice-tag good">○ 正答</span>'); }
      else if (mine) { b.classList.add('is-wrong'); b.insertAdjacentHTML('beforeend', '<span class="choice-tag bad">× あなた</span>'); }
    });
    document.querySelector('#hint').disabled = true;
    document.querySelector('#submit').disabled = true;
    const v = verdictOf(r);
    let detail = '';
    if (!ok) {
      const note = v.note || String(r.message || '');
      const cause = r.diagnosis || (input === 'GIVE_UP' ? '' : q.generalPoint);
      detail = (note ? `<p class="feedback-msg">${esc(note)}</p>` : '')
        + (input === 'GIVE_UP' ? '' : `<p>あなたの答え：${answerView(entry)}</p>`)
        + `<p>正しい答え：${dfrac(q.answer)}</p>`
        + (cause ? `<p class="cause"><b>確かめよう：</b>${cause === q.generalPoint ? keepPunct(cause) : esc(cause)}</p>` : '')
        + (input === 'GIVE_UP' ? '' : `<div class="solution">${keepPunct(q.solution)}</div>`)
        + (cause === q.generalPoint ? '' : `<p class="next-point"><b>次に気をつけること：</b>${keepPunct(q.generalPoint)}</p>`);
    }
    const support = document.querySelector('.support-card');
    const scroller = document.querySelector('#supportscroll');
    scroller.insertAdjacentHTML('beforeend', `<div class="feedback ${v.cls === 'good' || v.cls === 'bad' ? v.cls : 'bad ' + v.cls}"><b>${v.title}</b>${detail}</div>`);
    support.insertAdjacentHTML('beforeend', `<button class="primary" id="next">${state.i + 1 === state.qs.length ? '結果を見る' : '次へ'}</button>`);
    if (ok) confetti(false);
    const top = document.querySelector('.now-score');
    if (top) top.textContent = `得点 ${state.answers.filter(a => a.ok).length}`;
    document.querySelector('#next').onclick = () => {
      if (modalOpen()) return;
      if (Date.now() - (state.lockedAt || 0) < NEXT_GUARD_MS) return; // 採点直後の Enter・↵ で読み飛ばさない
      state.i++;
      state.locked = false;
      state.hints = 0;
      state.i === state.qs.length ? result() : renderQuestion();
    };
    const showFeedback = () => { const fb = scroller.querySelector('.feedback'); if (fb && !document.documentElement.classList.contains('vk-open')) scroller.scrollTop = Math.max(0, fb.offsetTop - 4); updateMore(); };
    showFeedback();
    typeset(support).then(showFeedback);
    followVirtualKeyboard.update?.();
    setTimeout(() => { if (!document.documentElement.classList.contains('vk-open')) document.querySelector('#next')?.focus({ preventScroll: false }); }, NEXT_GUARD_MS);
  }

  async function quit() {
    if (modalOpen()) return;
    const s = state;
    if (s.mode === 'normal') {
      const ok = await AppModal.confirm('ここまでの記録は「中断」として残ります。', { title: 'ホームへ戻る？', okLabel: 'ホームへ戻る', cancelLabel: '続ける' });
      if (!ok || state !== s || s.screen !== 'QUESTION') return;
      addHistory(s.answers.filter(a => a.ok).length, 'interrupted');
    } else {
      const ok = await AppModal.confirm('復習をやめて、ホームへ戻ります。', { title: 'ホームへ戻る？', okLabel: 'ホームへ戻る', cancelLabel: '続ける' });
      if (!ok || state !== s || s.screen !== 'QUESTION') return;
    }
    home();
  }

  /* ---------- RESULT ---------- */
  function markOf(a) {
    if (a.status === 'correct') return '○';
    if (a.status === 'negDenominator') return '△（書き直そう）';
    if (a.status === 'notReduced') return a.kind === 'notation' ? '×（書き方）' : '×（あと一歩）';
    return '×';
  }
  function result() {
    state.screen = 'RESULT';
    handwriting?.reset(false);
    const score = state.answers.filter(a => a.ok).length, normal = state.mode === 'normal';
    const failures = state.answers.filter(a => !a.ok);
    let message;
    if (normal) {
      const failed = failures.map(a => ({ templateId: a.q.templateId, subskillTag: a.q.subskillTag, seed: a.q.seed, slotKey: a.q.slotKey }));
      saveCourse({ highest: Math.max(courseData().highest || 0, score), failed });
      const clear = score >= CLEAR_SCORE;
      addHistory(score, clear ? 'clear' : 'challenging');
      message = clear ? CLEAR_MESSAGES[state.seed % CLEAR_MESSAGES.length] : `あと少し！ ${CLEAR_SCORE}問以上でクリアです。まちがえた問題を復習しよう。`;
      if (clear) confetti(true);
    } else message = failures.length ? 'もう一度、まちがえた問題を直そう。' : '復習できました！ 全問正解です。';
    app.innerHTML = `<section class="screen result-screen"><div class="top"><button class="ghost" id="home">ホームへ</button><b>${normal ? '結果' : '復習の結果'}</b><span></span></div><p class="result-msg">${esc(message)}</p><div class="score">${score} / ${state.qs.length}</div><div class="result-list">${state.answers.map((a, i) => `<div class="review" title="問題の再現ID：${esc(a.q.replayId)}"><b>Q${i + 1} ${markOf(a)}</b>　あなたの答え：${answerView(a)}　／　正答：${dfrac(a.q.answer)}</div>`).join('')}</div><div class="actions result-actions">${failures.length ? '<button class="primary" id="review">まちがいだけ復習</button>' : ''}<button class="secondary" id="again">もう一度</button><button class="secondary" id="home2">ホームへ</button></div></section>`;
    document.querySelector('#home').onclick = home;
    document.querySelector('#home2').onclick = home;
    document.querySelector('#again').onclick = () => begin('normal');
    const rv = document.querySelector('#review');
    if (rv) rv.onclick = () => begin('review', failures.map(a => a.q.slotKey), state.answers.map(a => a.q.fingerprint));
    typeset();
  }

  home();
  watchMathJax();
})();
