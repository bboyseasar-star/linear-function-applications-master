// ===== 採点の包み（DOM に触らない。回帰テストからも呼ぶ） =====
// 採点そのものは共通部品 GraderCore（数・y= の式・記号）に任せ、ここでは
//   ・単位（円・分・cm² など）を外す　・「y=」が無い式、x・y 以外の文字を使った答えを採点しない
//   ・部品が○にした式・数を NyushiCore で見直し、計算途中・書き方（×・1x・符号の重なり）を「あと一歩／書き方」にする
//   ・画面の見出し（kind）と一言・誤答の見立て（diagnosticMatchers）・生徒の答えの安全な LaTeX（NyushiCore で描き直す）
// だけを行う。部品の中身は直さない。
// gradeAnswer(question, raws) → { status, kind, reason, message, studentLatex, code, diagnosis }
//   status: correct / notReduced / negDenominator / wrong / unreadable / empty（empty・unreadable は採点しない）
var LINAPP_UNITS = {
  '円': ['円'], '分': ['分後', '分間', '分'], '分後': ['分後', '分間', '分'], '秒後': ['秒後', '秒間', '秒'],
  'L': ['リットル', 'L', 'l', 'ℓ'], 'm': ['メートル', 'm'], 'km': ['キロメートル', 'km'], 'cm': ['センチメートル', 'cm'],
  'cm²': ['cm^{2}', 'cm^2', 'cm²', 'cm2', '平方センチメートル'], '人': ['人'], '個': ['個'], '本': ['本'], '枚': ['枚'], '台': ['台'],
  '℃': ['^{\\circ}C', '^\\circ C', '^\\circ{C}', '^{\\circ}{C}', '°C', '℃', '\\degreeC', '\\degree{C}', '度']
};
var LINAPP_MSG = {
  empty: '答えを入力してから決定しよう。',
  noLhs: 'y= から書こう。',
  emptySide: '式を最後まで書いてから決定しよう。',
  incomplete: 'まだ入力していないところがあるよ。書き直してから決定しよう。',
  unreadable: '数や式として読み取れなかったよ。半角で書き直そう。',
  notSimplified: '式は合っています。y=ax+b の形に整理しよう。',
  swapped: '問題の指示に合わせて、y= の形（左に y）で書こう。',
  letter: 'x・y を使って書こう。',
  numberOnly: '答えの欄には数だけを書こう。',
  afterEquals: '= のあとに数を書こう。',
  intervalEmpty: '□ の両方に数を入れてから決定しよう。',
  choiceEmpty: 'ア〜エから1つ選んでから決定しよう。',
  otherLetter: '求めるのは ' + 'x' + ' の値だよ。',
  unreduced: 'あと一歩：約分しよう'
};
function linappToStr(v) { return v == null ? '' : String(v); }
// \text{ 円 } のような囲みと、全角・空白をそろえてから、末尾の単位を外す
function linappStripUnit(raw, unit, pre) {
  var s = linappToStr(raw);
  s = s.replace(/[！-～]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); }).replace(/　/g, ' ');
  s = s.replace(/\\(?:text|mathrm|textrm|operatorname|mathit)\{\s*([^{}]*?)\s*\}/g, function (m, u) { return /[0-9.+\-=]/.test(u) ? m : u; });
  s = s.replace(/\^\s*\{\s*2\s*\}/g, '^{2}').replace(/\^\s*2/g, '^{2}').replace(/\^\s*\{\s*\\circ\s*\}/g, '^{\\circ}').replace(/\^\s*\\circ/g, '^{\\circ}');
  s = s.replace(/\\[,;:! ]/g, ' ').replace(/\s+$/, '').replace(/^\s+/, '');
  if (pre) { var p = pre; if (s.slice(0, p.length) === p) s = s.slice(p.length).replace(/^\s+/, ''); }
  var cands = (LINAPP_UNITS[unit] || []).map(function (u) { return u.replace(/\s+/g, ''); });
  cands.sort(function (a, b) { return b.length - a.length; });
  for (var i = 0; i < cands.length; i++) {
    var c = cands[i], t = s.replace(/\s+/g, '');
    if (t.length > c.length && t.slice(-c.length) === c) return { s: t.slice(0, -c.length), unitOnly: false };
    if (t === c) return { s: '', unitOnly: true };
  }
  return { s: s, unitOnly: false };
}
// 生徒の答えを、NyushiCore の構文木から描き直した LaTeX にする（生の入力を MathJax に渡さない）
function linappSafeLatex(s) {
  try {
    var r = NyushiCore.gradeValue(s, 'x', { vars: ['x', 'y'] });
    return r && r.studentLatex ? r.studentLatex : '';
  } catch (e) { return ''; }
}
function linappEquationLatex(raw) {
  var s = linappToStr(raw);
  var i = s.indexOf('=');
  if (i < 0 || s.indexOf('=', i + 1) >= 0) return '';
  var L = linappSafeLatex(s.slice(0, i)), R = linappSafeLatex(s.slice(i + 1));
  return L && R ? L + '=' + R : '';
}
function linappKind(r) {
  if (r.status === 'correct') return 'correct';
  if (r.status === 'empty' || r.status === 'unreadable') return 'incomplete';
  if (r.status === 'negDenominator') return 'negDenominator';
  if (r.status === 'notReduced') return r.reason === 'doubleNegative' || r.reason === 'doubleSign' ? 'notation' : 'unfinished';
  return 'wrong';
}
function linappOut(r, extra) {
  var o = { status: r.status, kind: linappKind(r), reason: r.reason || '', message: '', studentLatex: '', code: '', diagnosis: '' };
  if (extra) for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) o[k] = extra[k];
  return o;
}
function linappIncompleteMsg(reason, raw, unit, pre) {
  if (reason === 'empty') return LINAPP_MSG.empty;
  if (reason === 'emptySlot' || reason === 'emptySide') return LINAPP_MSG.incomplete;
  if (reason === 'emptyPart' && /=\s*$/.test(linappToStr(raw))) return LINAPP_MSG.afterEquals;
  if (raw != null && /[^\x00-\x7F]|[a-zA-Z]/.test(linappToStr(raw).replace(/\\[a-zA-Z]+/g, ''))) return linappUnitMsg(raw, unit, pre);
  return LINAPP_MSG.unreadable;
}
// 単位や日本語をいっしょに書いたとき：内容に合った一言
function linappUnitMsg(raw, unit, pre) {
  var s = linappToStr(raw);
  if (/時間/.test(s) && /^分/.test(unit || '')) return '時間は分になおして、数だけを書こう（1時間 は 60 分）。';
  if (pre) return '「' + pre + ' □ ' + (unit || '') + '」の □ に入る数だけを書こう。';
  if (unit) return '答えの欄には数だけを書こう（単位の「' + unit + '」は書かなくてよいよ）。';
  var tail = s.replace(/^[\s0-9.+\-]+/, '').replace(/\s+/g, '');
  if (tail && tail.length <= 4 && /^[^\\{}=]+$/.test(tail)) return '答えの欄には数だけを書こう（「' + tail + '」は書かなくてよいよ）。';
  return '答えの欄には数だけを書こう（単位は書かなくてよいよ）。';
}
// x・y 以外の文字（大文字の X・Y、t など）を左辺に使った答えは採点しない
function linappBadLetterLhs(s) {
  var m = /^\s*([a-zA-Z]+)\s*=/.exec(linappToStr(s).replace(/\\(?:mathrm|mathit|text)\{([^{}]*)\}/g, '$1'));
  return !!(m && m[1] !== 'x' && m[1] !== 'y');
}
// 式の中の文字（LaTeX の命令をのぞく）が x・y だけか
function linappOnlyXY(s) {
  var t = linappToStr(s).replace(/\\(?:frac|dfrac|tfrac|times|cdot|div|left|right|sqrt|pm|mp)\b/g, ' ').replace(/\\[,;:! ]/g, ' ');
  if (/\\[a-zA-Z]+/.test(t)) return true; // ほかの命令は部品の判定にまかせる
  return !/[a-wzA-Z]/.test(t);
}
// 数（整数・分数・小数）
function linappGradeNumber(raw, answerLatex, unit, pre, lhs) {
  if (GraderCore.isBlank(raw)) return linappOut({ status: 'empty', reason: 'empty' }, { message: LINAPP_MSG.empty });
  var u = linappStripUnit(raw, unit, pre);
  if (u.unitOnly || GraderCore.isBlank(u.s)) return linappOut({ status: 'empty', reason: 'empty' }, { message: LINAPP_MSG.empty });
  if (linappBadLetterLhs(u.s)) return linappOut({ status: 'unreadable', reason: 'letter' }, { message: LINAPP_MSG.letter });
  var body = u.s.replace(/^\s*[xy]\s*=/, '');
  // 数のあとに文字（80min・50m/分 など）を書いたときは採点しない
  if (/[0-9}]\s*[a-zA-Z]/.test(body.replace(/\\[a-zA-Z]+/g, ' ')) && !/[=]/.test(body)) return linappOut({ status: 'unreadable', reason: 'unit' }, { message: linappUnitMsg(raw, unit, pre) });
  var r = GraderCore.gradeNumber(u.s, answerLatex, { lhs: lhs || undefined });
  // 計算が途中の数（8\times10 など）は、NyushiCore の見立てで「あと一歩」にする
  if (r.status === 'wrong' && r.reason === 'expression') {
    try {
      var nv = NyushiCore.gradeValue(body, answerLatex, {});
      if (nv && nv.status === 'notReduced') { var o2 = linappOut({ status: 'notReduced', reason: nv.reason }, { kind: nv.kind || 'unfinished', message: nv.message || '' }); o2.studentLatex = nv.studentLatex || ''; o2._s = u.s; return o2; }
    } catch (e) { /* 部品の判定のまま */ }
  }
  var out = linappOut(r);
  if (r.status === 'empty' || r.status === 'unreadable') { out.message = linappIncompleteMsg(r.reason, raw, unit, pre); return out; }
  out.studentLatex = linappSafeLatex(body) || '';
  if (r.status === 'notReduced') out.message = r.reason === 'unreduced' ? LINAPP_MSG.unreduced : GraderCore.message(r);
  else if (r.status === 'negDenominator') out.message = GraderCore.message(r);
  else if (r.reason === 'otherLetter') { out.message = '求める文字を確かめよう。'; out.code = 'LINAPP-XY'; out.diagnosis = '問題で求めているのが x か y かを確かめよう。'; }
  out._s = u.s;
  return out;
}
// y= の式（「yをxの式で表しなさい」なので左右入れ替えは×）
function linappGradeEquation(raw, answerLatex) {
  if (GraderCore.isBlank(raw)) return linappOut({ status: 'empty', reason: 'empty' }, { message: LINAPP_MSG.empty });
  var n = GraderCore.normalize(raw);
  if (n.empty) return linappOut({ status: 'empty', reason: 'empty' }, { message: LINAPP_MSG.empty });
  if (n.error) return linappOut({ status: 'unreadable', reason: n.error }, { message: linappIncompleteMsg(n.error) });
  // 大文字の Y・X や、問題にない文字（t など）を使った式は採点しない
  if (linappBadLetterLhs(raw) || !linappOnlyXY(raw)) return linappOut({ status: 'unreadable', reason: 'letter' }, { message: LINAPP_MSG.letter });
  // 「y=」が無い式は採点しない（消費しない）
  if (n.s.indexOf('=') < 0) return linappOut({ status: 'unreadable', reason: 'noLhs' }, { message: LINAPP_MSG.noLhs });
  var r = GraderCore.gradeEquation(raw, answerLatex, { mode: 'solved', allowSwap: false, vars: ['x', 'y'] });
  var out = linappOut(r);
  if (r.status === 'empty' || r.status === 'unreadable') {
    out.message = r.reason === 'noEquals' ? LINAPP_MSG.noLhs : linappIncompleteMsg(r.reason);
    return out;
  }
  out.studentLatex = linappEquationLatex(raw);
  // 部品が○にした式も、右辺を NyushiCore で見直す（計算途中の 1/2×12x、8×x、x×3、3x^1、-(-20x)、+-400 などは×）
  if (r.status === 'correct') {
    var raw2 = linappToStr(raw), eq = raw2.indexOf('='), ae = linappToStr(answerLatex).indexOf('=');
    try {
      var nv = NyushiCore.gradeValue(raw2.slice(eq + 1), linappToStr(answerLatex).slice(ae + 1), { vars: ['x', 'y'] });
      if (nv && nv.status === 'notReduced') return linappOut({ status: 'notReduced', reason: nv.reason }, { kind: nv.kind || 'unfinished', message: nv.message || LINAPP_MSG.notSimplified, studentLatex: out.studentLatex });
    } catch (e) { /* 部品の判定のまま */ }
  }
  if (r.status === 'notReduced') out.message = r.reason === 'doubleNegative' ? GraderCore.message(r) || LINAPP_MSG.notSimplified : LINAPP_MSG.notSimplified;
  else if (r.status === 'negDenominator') out.message = GraderCore.message(r);
  else if (r.reason === 'swapped') out.message = LINAPP_MSG.swapped;
  else if (r.reason === 'notSolved') out.message = LINAPP_MSG.swapped;
  return out;
}
function gradeAnswer(question, raws) {
  if (!question || !question.ans) throw new Error('gradeAnswer: 問題に ans がありません');
  var a = question.ans, list = Array.isArray(raws) ? raws : [raws];
  var raw = linappToStr(list[0]);
  var out, i, m;
  if (a.kind === 'choice') {
    var c = raw.replace(/\s+/g, '');
    if (!c) return linappOut({ status: 'empty', reason: 'empty' }, { message: LINAPP_MSG.choiceEmpty });
    var labels = a.options.map(function (o) { return o.label; });
    if (labels.indexOf(c) < 0) return linappOut({ status: 'unreadable', reason: 'choice' }, { message: LINAPP_MSG.choiceEmpty });
    var rc = GraderCore.gradeChoice(c, a.correct);
    out = linappOut(rc, { studentLatex: '' });
    if (rc.status !== 'correct') {
      var opt = a.options.filter(function (o) { return o.label === c; })[0];
      if (opt && opt.code) { out.code = opt.code; out.diagnosis = opt.message; }
    }
    return out;
  }
  if (a.kind === 'interval') {
    var rawHi = linappToStr(list[1]);
    if (GraderCore.isBlank(raw) && GraderCore.isBlank(rawHi)) return linappOut({ status: 'empty', reason: 'empty' }, { message: LINAPP_MSG.intervalEmpty });
    var lo = linappGradeNumber(raw, a.lo, a.unit, '', 'x'), hi = linappGradeNumber(rawHi, a.hi, a.unit, '', 'x');
    if (lo.status === 'empty' || hi.status === 'empty') return linappOut({ status: 'empty', reason: 'empty' }, { message: LINAPP_MSG.intervalEmpty });
    if (lo.status === 'unreadable') return lo;
    if (hi.status === 'unreadable') return hi;
    var sev = { correct: 0, negDenominator: 1, notReduced: 2, wrong: 3 };
    var worst = sev[lo.status] >= sev[hi.status] ? lo : hi;
    out = linappOut({ status: worst.status, reason: worst.reason }, { message: worst.message });
    out.studentLatex = (lo.studentLatex && hi.studentLatex) ? lo.studentLatex + '\\leqq x\\leqq ' + hi.studentLatex : '';
    if (out.status === 'wrong') {
      // 左右を逆に書いた（大きいほうを左）
      var swapLo = GraderCore.gradeNumber(lo._s, a.hi, {}), swapHi = GraderCore.gradeNumber(hi._s, a.lo, {});
      if (swapLo.status === 'correct' && swapHi.status === 'correct') { out.message = '小さいほうの数を左に書こう。'; }
      for (i = 0; i < (question.diagnosticMatchers || []).length; i++) {
        m = question.diagnosticMatchers[i];
        if (m.type !== 'interval') continue;
        if (GraderCore.gradeNumber(lo._s, m.value[0], {}).status !== 'wrong' && GraderCore.gradeNumber(hi._s, m.value[1], {}).status !== 'wrong') { out.code = m.code; out.diagnosis = m.message; break; }
      }
    }
    return out;
  }
  if (a.kind === 'linearExpression') {
    out = linappGradeEquation(raw, a.latex);
    if (out.status === 'wrong' && (out.reason === 'value')) {
      for (i = 0; i < (question.diagnosticMatchers || []).length; i++) {
        m = question.diagnosticMatchers[i];
        if (m.type !== 'equation') continue;
        var rm = GraderCore.gradeEquation(raw, m.value, { mode: 'solved', allowSwap: true, vars: ['x', 'y'] });
        if (rm.status !== 'wrong' && rm.status !== 'unreadable' && rm.status !== 'empty') { out.code = m.code; out.diagnosis = m.message; break; }
      }
    }
    return out;
  }
  out = linappGradeNumber(raw, a.latex, a.unit, a.pre, a.lhs);
  if (out.status === 'wrong' && out.reason === 'value') {
    for (i = 0; i < (question.diagnosticMatchers || []).length; i++) {
      m = question.diagnosticMatchers[i];
      if (m.type !== 'number') continue;
      var rn = GraderCore.gradeNumber(out._s, m.value, { lhs: a.lhs || undefined });
      if (rn.status !== 'wrong' && rn.status !== 'unreadable' && rn.status !== 'empty') { out.code = m.code; out.diagnosis = m.message; break; }
    }
  }
  delete out._s;
  return out;
}
