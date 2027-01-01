/*
 * 목소리 순수 함수(2026-11-29, routefly /check/voice 의 js/voice.js 에서 옮김 - 화면 부분은 renderer/voice-ui.js 에 새로).
 * 해설 한 줄 = 한 장면. 읽는 말 { } · 쉼표, wav 읽기 · 이어 붙이기, srt · 영어 srt, 📂 열기(md 해설 블록 · srt · txt · .rfvoice), 💾 .rfvoice 저장.
 * 프로그램 렌더러(window.VC) · 웹 목소리 화면(src/main/webapp/js/voice-core.js - 이 파일과 똑같은 사본, 테스트가 같은지 봄) · node 테스트(test/voice-core.test.js)에서 씀.
 */
(function (root) {
  'use strict';

  /** 순수 함수 - 붙여 넣은 글 → 줄(앞뒤 빈칸 · 빈 줄 · ``` 줄 · 화자 표 줄 "@이름: …" 뺌). */
  function lines(text) {
    return String(text || '').split(/\r?\n/).map(function (s) { return s.trim(); }).filter(function (s) { return s && !/^```/.test(s) && !CAST_LINE.test(s); });
  }

  // ---------- 화자별 목소리(2026-12-13 홍TV님 "해" - investing 세션 부탁: 선생님 · 학생 대화형 강의) ----------
  // 대본 글 안 화자 표: "@선생님: ko-KR-InJoonNeural +10"(목소리 · 빠르기 % - 둘 다 없어도 됨, 빈 목소리는 작업 목소리). 대사 줄: "선생님: 안녕하세요".
  // 표에 있는 이름만 화자로 읽음(표에 없는 "주의: …" 같은 줄은 그대로 대사). 자막 · srt 에는 이름을 빼고 대사만. 표가 없으면 예전과 같음.
  var CAST_LINE = /^@([^:：@]{1,20})\s*[:：](.*)$/;
  /** 순수 함수 - 글 → 화자 표 { 이름: { voice, rate(null = 작업 빠르기) } } (줄 차례 = names). */
  function castOf(text) {
    var cast = {}, names = [];
    String(text || '').split(/\r?\n/).forEach(function (s) {
      var m = CAST_LINE.exec(s.trim()); if (!m) return;
      var name = m[1].trim(), rest = m[2].trim().split(/\s+/).filter(Boolean), voice = '', rate = null, sex = '';
      rest.forEach(function (w) { if (/^[+-]?\d{1,2}%?$/.test(w)) rate = Math.max(-50, Math.min(50, parseInt(w, 10))); else if (SEX_WORD[w]) sex = SEX_WORD[w]; else if (!voice) voice = w; });
      if (!cast[name]) names.push(name);
      cast[name] = { voice: voice, rate: rate };
      if (sex) cast[name].sex = sex;   // 성별(2026-12-22) - 편집기가 화자 캐릭터 머리를 그 성별로(목소리 표에 없는 목소리도)
    });
    return { cast: cast, names: names };
  }
  /** 화자 표 줄의 성별 낱말("@민서: ko-KR-SunHiNeural 여") - F 여자 · M 남자. */
  var SEX_WORD = { '여': 'F', '여자': 'F', '남': 'M', '남자': 'M' };
  /** 순수 함수 - 화자 표 줄 하나("@이름: 목소리 +빠르기 여|남"). sex = 'F' · 'M' · 없음. */
  function castLine(name, voice, rate, sex) { return '@' + name + ':' + (voice ? ' ' + voice : '') + (rate != null && rate !== '' ? ' ' + (+rate > 0 ? '+' : '') + (+rate) : '') + (sex === 'F' ? ' 여' : sex === 'M' ? ' 남' : ''); }
  /** 순수 함수 - 대사 줄 하나 → { who(화자 이름 또는 ''), text(이름 뺀 대사), voice, rate }. cast = castOf(…).cast. */
  function voiced(x, cast, voice, rate) {
    var m = /^([^:：\s][^:：]{0,19})[:：]\s*(.+)$/.exec(String(x)), c = m && cast && Object.prototype.hasOwnProperty.call(cast, m[1].trim()) ? cast[m[1].trim()] : null;
    if (!c) return { who: '', text: String(x), voice: voice, rate: rate };
    return { who: m[1].trim(), text: m[2].trim(), voice: c.voice || voice, rate: c.rate != null ? c.rate : rate };
  }

  /**
   * 순수 함수 - 읽는 말 · 자막 말 나누기(2026-11-25 홍TV님 가야산 "대가야" 발음): "대가야{대 가야}" 처럼 낱말 바로 뒤 { } 에 읽는 말을 적으면
   * 소리는 { } 안(spoken), 자막 · srt 는 앞 낱말(shown). { } 가 없으면 둘 다 그대로.
   */
  // 띄어 쓴 여러 낱말은 [ ] 로 묶음(2026-11-25 홍TV님 "켜 두어야{켜두어야} → 켜 켜두어야 로 읽히네"): [켜 두어야]{켜두어야} - { } 는 바로 앞 낱말 하나만 바꿈(붙여 읽기만이면 2026-11-26 부터 [ ] 없이도 - 아래)
  /**
   * 읽기 사전(2026-12-11 홍TV님 "작업 모두 진행해" - 자주 틀리는 낱말을 한 번 적어 두면 모든 대본에): "낱말=읽는 말" 한 줄에 하나, # 은 메모.
   * spoken() 이 { } · [ ] 밖 글에서 바꿈(긴 낱말 먼저) - 대본에 { } 로 따로 적은 곳이 이김. 자막(shown)은 그대로.
   */
  var DICT = [];
  function parseDict(t) {
    return String(t || '').split(/\r?\n/).map(function (l) { var i = l.indexOf('='); return l.trim().charAt(0) === '#' || i <= 0 ? null : [l.slice(0, i).trim(), l.slice(i + 1).trim()]; })
      .filter(function (p) { return p && p[0] && p[1] && !/[{}\[\]]/.test(p[0] + p[1]); }).sort(function (a, b) { return b[0].length - a[0].length; }).slice(0, 500);
  }
  function setDict(list) { DICT = Array.isArray(list) ? list : []; }
  function dictOn(s) {
    if (!DICT.length) return s;
    return s.replace(/(\[[^\[\]]*\]\{[^{}]*\}|[^\s{}\[\]]+\{[^{}]*\}|\{[^{}]*\})|([^{}\[\]]+)/g, function (m, keep, plain) {   // { } 를 단 낱말 · [ ] { } 묶음은 그대로
      if (keep) return keep;
      var o = '', rest = plain;   // 긴 낱말부터 한 번 훑어 바꿈(바꾼 글을 다시 바꾸지 않게)
      while (rest) {
        var hit = null, at = rest.length;
        DICT.forEach(function (p) { var k = rest.indexOf(p[0]); if (k >= 0 && (k < at || (k === at && hit && p[0].length > hit[0].length))) { at = k; hit = p; } });
        if (!hit) { o += rest; break; }
        o += rest.slice(0, at) + hit[1]; rest = rest.slice(at + hit[0].length);
      }
      return o;
    });
  }
  function spoken(x) {
    var s = dictOn(String(x)).replace(/\[([^\[\]{}]+)\]\{([^{}]*)\}/g, function (m, w, r) { return r.trim() || w; });
    // 띄어 쓴 낱말을 붙여 읽는 것은 [ ] 없이도(2026-11-26 홍TV님 "리만 가설{리만가설} 이건 안 돼네. 리만이 두 번 읽혀") -
    // { } 안 말에서 띄어쓰기를 뺀 것이 바로 앞 낱말 몇 개(4개까지)를 붙인 것과 같으면 그 낱말들을 함께 바꿈
    s = s.replace(/\{[^{}]*\}/g, function (m) { return m.replace(/ /g, '\u0001'); });   // { } 안 띄어쓰기는 잠시 감춤(낱말로 나누지 않게)
    var p = s.split(/( +)/);   // 짝수 칸 = 낱말, 홀수 칸 = 띄어쓰기
    for (var i = 0; i < p.length; i += 2) {
      // 쉼만 넣기(2026-11-28 홍TV님 "하산까지{하산까지,} 또는 하산까지 {,}"): { } 안이 쉼표 · 마침표 같은 부호뿐이면 앞 낱말 뒤에 붙임 - 소리만 쉬고 자막은 그대로
      var pm = /^\{([,.!?…]+)\}(.*)$/.exec(p[i]);
      if (pm && i >= 2) { p[i - 1] = ''; p[i] = pm[1] + pm[2]; continue; }   // 띄어 쓴 "하산까지 {,}"
      var m = /^([^\s{}\[\]]+)\{([^{}]*)\}(.*)$/.exec(p[i]);
      if (!m) continue;
      if (/^[,.!?…]+$/.test(m[2])) { p[i] = m[1] + m[2] + m[3]; continue; }   // 붙여 쓴 "하산까지{,}" - 낱말을 바꾸지 않고 뒤에 붙임(전에는 낱말이 "," 로 바뀌었음)
      var r = m[2].replace(/\u0001/g, ' ').trim(), flat = r.replace(/\s+/g, ''), k = 0, w = m[1];
      for (var j = 1; j <= 3 && i - 2 * j >= 0 && r; j++) {
        w = p[i - 2 * j] + w;
        if (w === flat) { k = j; break; }
      }
      p[i] = (r || m[1]) + m[3];
      for (var q = 1; q <= k; q++) { p[i - 2 * q] = ''; p[i - 2 * q + 1] = ''; }
    }
    // 띄어 쓴 가운뎃점 " · " 은 소리에서 뺌(2027-01-01 홍TV님 "규칙으로 넣어" - top-pay 29번 "은행 · 보험사" 에서 서준 Algieba 가 군소리를 냄, PC-354). 자막 · srt 는 그대로. 붙여 쓴 6·25 같은 것은 그대로
    return autoNum(p.join('').replace(/\u0001/g, ' ').replace(/ +· +/g, ' '));   // { } · 사전으로 바꾼 뒤 남은 숫자만 자동으로(2026-12-13)
  }
  // ---------- 숫자 자동 읽기(2026-12-13 홍TV님 "1 + 2 로 만들고 기존 것은 놔두자") ----------
  // 여러 언어 HD 목소리는 <lang ko-KR> 안에서도 숫자를 제 식으로 읽음("1편" → 한편, "2026년" → 이공이육년). 그래서
  // ① 늘 한자어로 읽는 단위 앞 숫자는 spoken() 끝에서 한글로 바꿔 보냄(자막 · srt 는 숫자 그대로) ② 그래도 숫자가 남은 줄은 digitLines() 로 찾아 만들기 전에 멈춤.
  // 명 · 개 · 대 · 시 · 살 · 번 · 마리처럼 "한 명 / 일 명" 이 갈리는 단위는 바꾸지 않음 - ② 에 걸려 대본에 { } 를 적게 함.
  var NUM_D = '영일이삼사오육칠팔구';
  function sino4(g) {   // 0 ~ 9999 → 한자어(십 · 백 · 천 앞 "일" 은 뺌)
    g = ('0000' + g).slice(-4); var pos = ['천', '백', '십', ''], o = '';
    for (var i = 0; i < 4; i++) { var d = +g.charAt(i); if (d) o += (d === 1 && i < 3 ? '' : NUM_D.charAt(d)) + pos[i]; }
    return o;
  }
  /** 순수 함수 - "2026" → "이천이십육", "11.78" → "십일 점 칠팔"(쉼표는 뺌). */
  function sinoNum(t) {
    var m = /^(\d+)(?:\.(\d+))?$/.exec(String(t).replace(/,/g, '')); if (!m) return String(t);
    var n = m[1].replace(/^0+(?=\d)/, ''), units = ['', '만', '억', '조', '경'], gs = [], o = '';
    for (var i = n.length; i > 0; i -= 4) gs.unshift(n.slice(Math.max(0, i - 4), i));
    gs.forEach(function (g, gi) { var u = units[gs.length - 1 - gi], w = sino4(g); if (!w) return; o += (w === '일' && u === '만' ? '' : w) + u; });
    if (!o) o = '영';
    if (m[2]) o += ' 점 ' + m[2].split('').map(function (d) { return NUM_D.charAt(+d); }).join('');
    return o;
  }
  var NUM_UNIT = { '년대': '년대', '킬로와트시': '킬로와트시', '킬로미터': '킬로미터', '테라플롭스': '테라플롭스', '페타플롭스': '페타플롭스', '퍼센트': '퍼센트', '세기': '세기',
    '마일': '마일', '달러': '달러', '유로': '유로', '미터': '미터', '와트': '와트', '년': '년', '월': '월', '일': '일', '편': '편', '등': '등', '위': '위', '회': '회', '층': '층',
    '호': '호', '원': '원', '엔': '엔', '초': '초', '분': '분', '배': '배', '도': '도', '%': '퍼센트', 'km': '킬로미터' };
  var NUM_RE = new RegExp('(\\d{1,3}(?:,\\d{3})+|\\d+)(\\.\\d+)?\\s?(' + Object.keys(NUM_UNIT).sort(function (a, b) { return b.length - a.length; }).join('|') + ')', 'g');
  /** 순수 함수 - 글 속 "숫자 + 한자어 단위" 를 한글 읽기로(6월 → 유월, 10월 → 시월). */
  function autoNum(s) {
    return String(s).replace(NUM_RE, function (m, n, dec, u) {
      var v = n.replace(/,/g, '') + (dec || '');
      if (u === '월' && !dec && (v === '6' || v === '10')) return v === '6' ? '유월' : '시월';
      return sinoNum(v) + ' ' + NUM_UNIT[u];
    });
  }
  /** 순수 함수 - 목소리로 갈 글(spoken)에 숫자가 남은 줄 [{ n(1부터), say }] - 만들기 전에 멈추고 대본에 { } 를 적게. */
  function digitLines(text) {
    var cast = castOf(text).cast;
    return lines(text).map(function (x, i) { return { n: i + 1, say: spoken(voiced(x, cast, '', 0).text) }; }).filter(function (o) { return /[0-9]/.test(o.say); });
  }
  function shown(x) { return String(x).replace(/\[([^\[\]{}]+)\]\{[^{}]*\}/g, '$1').replace(/ +\{[,.!?…]+\}/g, '').replace(/\{[^{}]*\}/g, ''); }   // 띄어 쓴 쉼 "하산까지 {,}" 는 앞 띄어쓰기까지 뺌

  /** 순수 함수 - 초 → "1:05". */
  function clock(sec) { var t = Math.max(0, Math.floor(sec || 0)); return Math.floor(t / 60) + ':' + ('0' + t % 60).slice(-2); }

  /** 순수 함수 - 캐시 열쇠. */
  function cacheKey(voice, rate, text) { return voice + '|' + rate + '|' + text; }

  function str4(v, o) { return String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3)); }

  /** 순수 함수 - wav(ArrayBuffer) → {rate, channels, bits, pcm: Uint8Array}. PCM(형식 1)만, 아니면 null. data 크기가 남은 길이보다 크면 남은 만큼. */
  function parseWav(buf) {
    var v = new DataView(buf);
    if (buf.byteLength < 12 || str4(v, 0) !== 'RIFF' || str4(v, 8) !== 'WAVE') return null;
    var o = 12, fmt = null;
    while (o + 8 <= buf.byteLength) {
      var id = str4(v, o), size = v.getUint32(o + 4, true), body = o + 8;
      if (id === 'fmt ') {
        fmt = { format: v.getUint16(body, true), channels: v.getUint16(body + 2, true), rate: v.getUint32(body + 4, true), bits: v.getUint16(body + 14, true) };
      } else if (id === 'data') {
        if (!fmt || fmt.format !== 1) return null;
        var end = Math.min(buf.byteLength, body + size);
        return { rate: fmt.rate, channels: fmt.channels, bits: fmt.bits, pcm: new Uint8Array(buf.slice(body, end)) };
      }
      o = body + size + (size % 2);
    }
    return null;
  }

  /** 순수 함수 - 같은 모양의 wav 들을 줄 사이 gapMs 씩 띄워 이어 붙임 → {wav: ArrayBuffer, times: [[시작초, 끝초]]}. 모양이 다르면 null. */
  function joinWav(parts, gapMs) {
    if (!parts.length) return null;
    var f = parts[0];
    for (var i = 1; i < parts.length; i++) if (parts[i].rate !== f.rate || parts[i].channels !== f.channels || parts[i].bits !== f.bits) return null;
    var block = f.channels * f.bits / 8, perSec = f.rate * block;
    var gap = Math.round((gapMs || 0) / 1000 * f.rate) * block, total = 0, times = [], t = 0;
    parts.forEach(function (p, k) { total += p.pcm.length + (k < parts.length - 1 ? gap : 0); });
    var out = new ArrayBuffer(44 + total), v = new DataView(out), b = new Uint8Array(out), o = 44;
    function w4(at, s) { for (var j = 0; j < 4; j++) v.setUint8(at + j, s.charCodeAt(j)); }
    w4(0, 'RIFF'); v.setUint32(4, 36 + total, true); w4(8, 'WAVE'); w4(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
    v.setUint16(22, f.channels, true); v.setUint32(24, f.rate, true); v.setUint32(28, perSec, true); v.setUint16(32, block, true); v.setUint16(34, f.bits, true);
    w4(36, 'data'); v.setUint32(40, total, true);
    parts.forEach(function (p, k) {
      b.set(p.pcm, o);
      o += p.pcm.length;
      var d = p.pcm.length / perSec;
      times.push([t, t + d]);
      t += d;
      if (k < parts.length - 1) { o += gap; t += gap / perSec; }   // 사이는 0(조용함) 그대로
    });
    return { wav: out, times: times };
  }

  /**
   * 순수 함수 - 깨진 소리 찾기(2027-01-01 홍TV님 "자동 찾기 넣기" - top-pay 18번 "대통령" 첫소리가 Azure 가 준 소리부터 찢어져 있었는데
   * 받아쓰기 · 줄 평균 크기로는 안 드러남, PC-355). 16비트 소리만(아니면 null). 20ms 조각마다 크기(RMS)를 재어
   * ① 가장 큰 조각이 소리 나는 조각 평균의 CRACK.ratio 배를 넘거나 ② 한계(0.995)에 닿은 점이 CRACK.clip 개 넘거나 ③ 이웃 점 사이 튐이 CRACK.jump 를 넘으면 의심.
   * → { bad, at(그 줄 안 초), ratio, clip, jump, why }. 기준은 PC-355 가 잰 것(깨진 18번 3.3배 · 다시 만든 것 2.1배).
   */
  var CRACK = { ratio: 3, clip: 2, jump: 1.2 };
  function crackCheck(w) {
    if (!w || w.bits !== 16 || !w.pcm || w.pcm.length < 4) return null;
    var ch = w.channels || 1, n = Math.floor(w.pcm.length / 2), dv = new DataView(w.pcm.buffer, w.pcm.byteOffset, n * 2);
    var per = Math.max(1, Math.round(w.rate * ch * 0.02)), wins = [], sum = 0, cnt = 0, clip = 0, clipAt = -1, jump = 0, jumpAt = 0;
    for (var i = 0; i < n; i++) {
      var x = dv.getInt16(i * 2, true) / 32768, a = x < 0 ? -x : x;
      if (a >= 0.995) { clip++; if (clipAt < 0) clipAt = i; }
      if (i >= ch) { var d = Math.abs(x - dv.getInt16((i - ch) * 2, true) / 32768); if (d > jump) { jump = d; jumpAt = i; } }
      sum += x * x; cnt++;
      if (cnt === per || i === n - 1) { wins.push(Math.sqrt(sum / cnt)); sum = 0; cnt = 0; }
    }
    var loud = wins.filter(function (r) { return r > 0.01; }), base = loud.length ? loud.reduce(function (t, r) { return t + r; }, 0) / loud.length : 0, peak = 0, peakAt = 0;
    wins.forEach(function (r, k) { if (r > peak) { peak = r; peakAt = k; } });
    var ratio = base ? peak / base : 0, why = [], at = -1, sec = function (smp) { return Math.round(smp / ch / w.rate * 10) / 10; };
    if (ratio > CRACK.ratio) { why.push('크기가 평균의 ' + ratio.toFixed(1) + '배'); at = sec(peakAt * per); }
    if (clip > CRACK.clip) { why.push('한계에 닿은 점 ' + clip + '개'); if (at < 0) at = sec(clipAt); }
    if (jump > CRACK.jump) { why.push('튐 ' + jump.toFixed(2)); if (at < 0) at = sec(jumpAt); }
    return { bad: why.length > 0, at: at < 0 ? 0 : at, ratio: Math.round(ratio * 10) / 10, clip: clip, jump: Math.round(jump * 100) / 100, why: why.join(' · ') };
  }

  /** 순수 함수 - 초 → srt 시각 "00:01:02,345". */
  function srtTime(sec) {   // 음수는 0(cut-core srtTime 과 같게 - 2026-12-26 점검: "-1:-1:-1,000" 이었음)
    var ms = Math.max(0, Math.round((+sec || 0) * 1000)), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60, r = ms % 1000;
    function p(n, w) { n = String(n); while (n.length < w) n = '0' + n; return n; }
    return p(h, 2) + ':' + p(m, 2) + ':' + p(s, 2) + ',' + p(r, 3);
  }

  /** 순수 함수 - 줄 · 시각 → srt 글(한 줄 = 한 자막). */
  function srt(texts, times) {
    return texts.map(function (x, i) { return (i + 1) + '\n' + srtTime(times[i][0]) + ' --> ' + srtTime(times[i][1]) + '\n' + x + '\n'; }).join('\n');
  }

  /**
   * 순수 함수 - 영어 srt(2026-11-28 홍TV님 "목소리 만들기 화면에 ⬇ 영어 srt 단추"): 영어 줄글(한 줄 = 한 장면) · 지금 소리의 줄 시각 → {srt} 또는 {error}.
   * 줄 수가 다르면 만들지 않음(시각이 어긋남). 영상에 한국어 자막이 박혀 있어 한국어 srt 는 YouTube 에 올리지 않고 이것만 올림(docs/youtube/검색-잘되게.md 자막 b 방식).
   */
  function enSrt(enText, times) {
    var en = lines(enText), n = times ? times.length : 0;
    if (!en.length) return { error: '영어 자막 글 칸이 비었습니다(1 대본)' };
    if (en.length !== n) return { error: '영어 ' + en.length + '줄 · 해설 ' + n + '줄 - 줄 수가 같아야 합니다' };
    return { srt: srt(en, times) };
  }

  /** 순수 함수 - 전체 듣기에서 t 초에 읽는 줄 번호(0부터, 줄 사이 쉼은 앞 줄) - times 는 joinWav 의 [시작, 끝]. 처음 줄 앞이면 0. */
  function lineAt(times, t) {
    var i = 0;
    while (i + 1 < times.length && times[i + 1][0] <= t) i++;
    return i;
  }
  /**
   * 순수 함수 - 목소리 고르기 글 "선희 HD (ko-KR)", 여러 언어 목소리는 "🌐 Ava Multilingual (en-US)"(2026-11-28 홍TV님 "목소리 더 추가").
   * 2026-12-11 홍TV님 "이름에 남 뒤에 여러 언어 ~ 이 부분이 필요해?" → "수정해": 남 · 여는 묶음 제목(voiceGroups)이, 여러 언어는 🌐 가 말하므로 뺌. 괄호는 나라 표시만, 긴 Azure 이름은 마우스를 올리면(option title).
   */
  /** 보이는 한글 이름 - Microsoft 목록의 LocalName 이 우리말과 다른 것만 고침(2026-12-11 홍TV님 "선희" - 목록에는 "선히"). */
  var NAME_KO = { 'ko-KR-SunHiNeural': '선희', 'ko-KR-HyunsuNeural': '현수' };   // 현수: 보통 목소리 LocalName(실제 목록) - HD 목록에는 "Hyunsu Dragon HD Latest" 로 옴(PC-28)
  /** HD 목소리(2026-12-11 - 이름 가운데 ":모델", 예 ko-KR-SunHi:DragonHDLatestNeural): 같은 사람 보통 목소리 이름으로 한글 이름을 찾음 */
  function voiceBase(n) { var i = String(n || '').indexOf(':'); return i < 0 ? n : n.slice(0, i) + 'Neural'; }
  function voiceName(x) { var b = voiceBase(x.name); return NAME_KO[b] || (b !== x.name ? String(x.local || x.name).replace(/\s*(Dragon\s*HD|MAI).*$/i, '') : x.local || x.name); }   // HD 는 이름 뒤 "Dragon HD …" · "MAI …" 를 떼고 뒤 표시 한 번만(PC-28 · PC-150)
  /** 이름 뒤 표시 - HD 는 " HD", MAI 목소리(ko-KR-Haena:MAI-Voice-2.1 · …-Flash, 2026-12-18 PC-150)는 판이 여럿이라 " MAI 2.1" · " MAI 2.1 Flash" 처럼 판까지. */
  function voiceTag(n) {
    if (isGoogle(n)) return ' Google';   // Google Chirp 3 HD(2026-12-23 홍TV님 "애저와 구분해서 붙여") - 찜 묶음에서도 Azure 와 나뉘어 보이게
    var m = /:MAI-Voice-(.+)$/.exec(String(n));
    if (m) return ' MAI ' + m[1].replace(/-/g, ' ');
    return String(n).indexOf(':') > 0 ? ' HD' : '';
  }
  /** Google 목소리 이름(…-Chirp3-HD-이름, 서버 VoiceServlet.google 의 표) - 모양만 봄. */
  function isGoogle(n) { return /^[a-z]{2,3}-[A-Z]{2}-Chirp3-HD-[A-Za-z]+$/.test(String(n || '')); }
  function voiceLabel(x) {
    return (x.multi ? '🌐 ' : '') + voiceName(x) + voiceTag(x.name) + ' (' + String(x.name).split('-').slice(0, 2).join('-') + ')';
  }
  /**
   * 순수 함수 - 찜한 목소리(2026-12-09 홍TV님 "목소리를 찜할 수 있도록 … 내가 선택한 것을 좀 더 빠르게 찾을 수 있도록").
   * favSplit: 목록을 찜한 것(찜한 차례)과 나머지(원래 차례)로 나눔 - 목록에 없는 찜(사라진 목소리)은 뺌.
   * favToggle: 찜 목록에 넣거나 뺀 새 배열(원래 배열은 그대로).
   */
  /**
   * 순수 함수 - 목소리 고르기 칸의 묶음(2026-12-11 홍TV님 "목소리를 남자, 여자 로 분리해 줘" · "찜한 목소리도 남,여, 소팅 해줘. 그런데 소팅은 한글 - 영문- 중국 등 기타 로").
   * [[묶음 이름, 목소리들, 앞에 붙일 글]] - 찜(남 · 여 · 그 밖, 있는 것만) 다음 남자 · 여자 · 그 밖(성별 모름 · 중성), 그 뒤 Google 남자 · 여자(2026-12-23 "애저와 구분해서").
   * 묶음 안은 보이는 이름(voiceName) 한글 가나다 → 영문 abc → 그 밖(중국어 등) 순.
   */
  function voiceGroups(voices, favs) {
    var sp = favSplit(voices, favs), out = [];
    function bySex(list, pre, label) {
      [['Male', '남자'], ['Female', '여자'], [null, '그 밖']].forEach(function (g) {
        var l = list.filter(function (x) { return g[0] ? x.gender === g[0] : x.gender !== 'Male' && x.gender !== 'Female'; });
        if (l.length) out.push([label(g[1]), voiceSort(l), pre]);
      });
    }
    bySex(sp.fav, '★ ', function (k) { return '★ 찜한 ' + k + ' 목소리'; });
    bySex(sp.rest.filter(function (x) { return !isGoogle(x.name); }), '', function (k) { return k + ' 목소리'; });
    bySex(sp.rest.filter(function (x) { return isGoogle(x.name); }), '', function (k) { return 'Google ' + k + ' 목소리'; });   // Azure 묶음 뒤에 따로(2026-12-23)
    return out;
  }
  function voiceSort(list) {
    function key(x) { var n = String(voiceName(x) || ''); return [/^[가-힣]/.test(n) ? 0 : /^[A-Za-z]/.test(n) ? 1 : 2, n.toLowerCase(), String(x.name || '')]; }
    return list.slice().sort(function (a, b) {
      var p = key(a), q = key(b);
      if (p[0] !== q[0]) return p[0] - q[0];
      return p[1] < q[1] ? -1 : p[1] > q[1] ? 1 : p[2] < q[2] ? -1 : p[2] > q[2] ? 1 : 0;
    });
  }
  function favSplit(voices, favs) {
    var by = {}, fav = [], rest = [], on = {};
    (voices || []).forEach(function (x) { by[x.name] = x; });
    (favs || []).forEach(function (n) { if (by[n] && !on[n]) { on[n] = 1; fav.push(by[n]); } });
    (voices || []).forEach(function (x) { if (!on[x.name]) rest.push(x); });
    return { fav: fav, rest: rest };
  }
  function favToggle(favs, name) {
    var f = (favs || []).slice();
    if (!name) return f;
    var i = f.indexOf(name);
    if (i >= 0) f.splice(i, 1); else f.push(name);
    return f;
  }
  /**
   * 순수 함수 - "이어 듣기 [17]번"(2026-11-28 홍TV님 "17을 적고 클릭 시 그 항목부터 이어 듣게"): 줄 번호 n(1부터)의 시작 초.
   * 번호가 없거나 줄 밖이면 -1.
   */
  function lineStart(times, n) {
    if (!times || !times.length || !(n >= 1 && n <= times.length) || n !== Math.floor(n)) return -1;
    return times[n - 1][0];
  }

  /**
   * 순수 함수 - 📂 열기(2026-11-27 홍TV님 "작업해줘"): 파일 이름 · 글 → {name, text, note}. 못 읽으면 text 가 ''.
   * 대본 md 는 "## 해설…" 아래 첫 ``` 블록(해설 제목이 없으면 맨 끝 ``` 블록), srt 는 번호 · 시각 줄을 빼고 자막 글만(한 자막 = 한 줄 - 읽는 말 { } 은 srt 에 없음), 그 밖(txt)은 그대로.
   * name - 파일 이름에서 확장자를 뺀 것(월악산.md → 월악산).
   */
  function fromFile(fname, text) {
    var f = String(fname || ''), t = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    var name = f.replace(/^.*[\\/]/, '').replace(/\.[^.]*$/, ''), ext = (/\.([^.]+)$/.exec(f) || [])[1];
    ext = ext ? ext.toLowerCase() : '';
    if (ext === 'rfvoice') {
      var pj = readProj(t);
      if (!pj) return { name: name, text: '', note: '목소리 작업 파일(.rfvoice) 모양이 아닙니다' };
      return { name: pj.name || name, text: pj.text, note: '', proj: pj };
    }
    if (ext === 'srt') {
      var out = t.split(/\n\s*\n/).map(function (b) {
        return b.split('\n').map(function (x) { return x.trim(); }).filter(function (x) { return x && !/^\d+$/.test(x) && !/-->/.test(x); }).join(' ');
      }).filter(Boolean);
      return { name: name, text: out.join('\n'), note: out.length ? 'srt 에는 읽는 말 { } 이 없습니다 - 발음을 고친 줄이 있으면 대본 md 를 여세요' : 'srt 에서 자막을 찾지 못했습니다' };
    }
    if (ext === 'md') {
      var ls = t.split('\n'), from = -1, blocks = [], open = -1;
      ls.forEach(function (x, i) { if (from < 0 && /^##\s*해설/.test(x)) from = i; });
      ls.forEach(function (x, i) {
        if (!/^```/.test(x.trim())) return;
        if (open < 0) open = i; else { blocks.push([open, i]); open = -1; }
      });
      var pick = from >= 0 ? blocks.filter(function (k) { return k[0] > from; })[0] : blocks[blocks.length - 1];
      if (!pick) return { name: name, text: '', note: '대본에서 해설 블록(``` … ```)을 찾지 못했습니다' };
      return { name: name, text: ls.slice(pick[0] + 1, pick[1]).join('\n').trim(), note: from >= 0 ? '' : '"## 해설" 제목이 없어 맨 끝 블록을 넣었습니다' };
    }
    return { name: name, text: t.trim(), note: '' };
  }
  /** 순수 함수 - 💾 저장할 소리 열쇠(2026-11-27 홍TV님 "저장하고 열면 소리까지"): 지금 글의 줄마다 읽는 말 · 목소리 · 빠르기 열쇠(같은 줄은 하나). */
  function projKeys(text, voice, rate) {
    var out = [], cast = castOf(text).cast;
    lines(text).forEach(function (x) { var L = voiced(x, cast, voice, rate), k = cacheKey(L.voice, L.rate, spoken(L.text)); if (out.indexOf(k) < 0) out.push(k); });   // 화자마다 그 목소리 열쇠
    return out;
  }
  /** base64 ↔ 바이트(목소리 작업 파일 속 소리). */
  function b64(u8) { var s = '', CH = 0x8000; for (var i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH)); return btoa(s); }
  function unb64(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  /**
   * 순수 함수 - 💾 목소리 작업 파일(.rfvoice, 2026-11-27 홍TV님 "탐색기가 뜨고 어디에 저장할 지 정하면 그리고 저장해야지"): 글 · 목소리 · 빠르기 · 줄 사이 · 줄마다 소리(pcm base64) JSON.
   * p = {name, text, voice, rate, gap, try(견줘 듣기 목소리 - 2026-11-30 홍TV님, 없으면 안 적음), snd: {열쇠: {rate, channels, bits, pcm: Uint8Array}}}.
   */
  function projFile(p) {
    var snd = {};
    Object.keys(p.snd || {}).forEach(function (k) { var w = p.snd[k]; snd[k] = { rate: w.rate, channels: w.channels, bits: w.bits, pcm: b64(w.pcm) }; });
    var o = { kind: 'rf-voice', v: 1, name: p.name, text: p.text, voice: p.voice, rate: p.rate, gap: p.gap };
    if (p.try) o.try = p.try;
    if (p.en) o.en = p.en;   // 영어 자막 글도 작업 파일에(2026-12-02 - 예전엔 이 브라우저에 이름마다 따로 남겨 이름을 바꾸면 섞였음)
    o.t = p.t || 0; o.snd = snd;
    return JSON.stringify(o);
  }
  /** 순수 함수 - 목소리 작업 파일 글 → p(소리는 Uint8Array), 이 모양이 아니면 null. */
  function readProj(str) {
    var j;
    try { j = JSON.parse(String(str || '').replace(/^\uFEFF/, '')); } catch (e) { return null; }
    if (!j || j.kind !== 'rf-voice' || typeof j.text !== 'string') return null;
    var snd = {};
    Object.keys(j.snd || {}).forEach(function (k) {
      var w = j.snd[k];
      if (!w || typeof w.pcm !== 'string' || !(w.rate > 0) || !(w.channels > 0) || !(w.bits > 0)) return;
      try { snd[k] = { rate: w.rate, channels: w.channels, bits: w.bits, pcm: unb64(w.pcm) }; } catch (e) { /* 그 줄만 뺌 */ }
    });
    return { name: String(j.name || ''), text: j.text, voice: String(j.voice || ''), try: String(j.try || ''), en: typeof j.en === 'string' ? j.en : '', rate: +j.rate || 0, gap: +j.gap || 0, t: +j.t || 0, snd: snd };
  }
  /** 순수 함수 - 해설 칸 줄마다 번호(lines() 와 같은 차례, 빈 줄 · ``` 줄은 null) - 해설 칸 왼쪽 번호(2026-11-26 홍TV님). */
  function lineNumbers(text) {
    var n = 0;
    return String(text || '').split(/\r?\n/).map(function (s) { s = s.trim(); return s && !/^```/.test(s) && !CAST_LINE.test(s) ? ++n : null; });   // 화자 표 줄은 번호 없음(lines 와 같게)
  }

  /**
   * 순수 함수 - 새 글을 올렸는지(2026-11-30 홍TV님 "글을 새롭게 올리면 이어 듣기를 초기화") - 예전 글이 비었거나, 새 글 줄의 절반 넘게가 예전 글에 없으면 새 글.
   * 한두 줄 고치기 · 줄 끼워 넣기는 새 글이 아님(이어 듣기는 그 줄부터 - resumeFrom).
   */
  function isNewText(oldText, newText) {
    var a = lines(oldText), b = lines(newText);
    if (!b.length) return false;
    if (!a.length) return true;
    var had = {}, same = 0;
    a.forEach(function (x) { had[x] = 1; });
    b.forEach(function (x) { if (had[x]) same++; });
    return same * 2 < b.length;
  }
  /**
   * 순수 함수 - 목소리 칸 저장소 이름(2026-12-01 아이디마다 작업을 따로) - 설치 프로그램은 목소리 칸 주소에 ?u=<아이디> 가 붙으면 그 아이디 것만.
   * u 가 없으면(웹 · 이 PC 의 예전 주인) 예전 그대로. → { ns(localStorage 열쇠 앞에), db(IndexedDB 이름) }.
   */
  /**
   * 만들기 화면이 맡긴 대본(localStorage 'clipfly-voice-handoff' = {name, text, at}) → {name, text}, 아니면 null.
   * 글이 비었거나 · 깨졌거나 · 10분이 지났으면(예전에 맡기고 안 연 것) null(2026-12-17 "목소리 만들기로 →" 바로 채우기).
   */
  var HANDOFF_MS = 10 * 60 * 1000;
  function handoff(raw, now) {
    var j = null;
    try { j = JSON.parse(raw || 'null'); } catch (e) { return null; }
    if (!j || typeof j.text !== 'string' || !j.text.trim() || !(now - j.at >= 0 && now - j.at <= HANDOFF_MS)) return null;
    return { name: String(j.name || '').trim().slice(0, 40) || '대본', text: j.text };
  }
  function space(search) {
    var m = /[?&]u=([^&#]*)/.exec(String(search || '')), u = m ? decodeURIComponent(m[1]).toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 40) : '';
    return u ? { ns: 'u:' + u + ':', db: 'clipfly-voice-' + u } : { ns: '', db: 'clipfly-voice' };
  }
  /** 순수 함수 - 이어 듣기 표(2026-11-25 홍TV님 "멈췄다 다시 들으려니 처음부터"): 목소리 · 빠르기 · 줄 사이 · 읽는 말이 같을 때만 멈춘 자리에서 이어 들음. */
  function playSig(voice, rate, gap, texts, cast) { return voice + '|' + rate + '|' + gap + '|' + texts.map(function (x) { var L = voiced(x, cast, voice, rate); return (L.who ? L.voice + '/' + L.rate + '/' : '') + spoken(L.text); }).join('\n'); }   // 화자 목소리가 바뀌어도 다시 이어 붙임

  /**
   * 순수 함수 - 글을 고친 뒤 이어 듣기는 멈춘 줄의 처음부터(2026-11-26 홍TV님 "1번을 수정하고 그것만 듣고 확인하고 이어 듣기를 했는데 다시 1번부터"):
   * 옛 줄 시각 oldTimes 에서 멈춘 t 가 몇 번 줄인지 보고, 새 줄 시각 newTimes 의 그 줄 시작 초. 줄이 줄었으면 마지막 줄.
   */
  function resumeFrom(oldTimes, t, newTimes) {
    if (!oldTimes || !oldTimes.length || !newTimes || !newTimes.length) return 0;
    return newTimes[Math.min(lineAt(oldTimes, t), newTimes.length - 1)][0];
  }

  /**
   * 순수 함수 - 이 줄을 만들 때 Azure 가 세는 글자 수 어림(routefly 서버 VoiceServlet.billed 와 같은 셈 - routefly 점검 16차 H3, 2026-12-11 clipfly 로 옮김).
   * 글은 XML 이스케이프 뒤, &lt;prosody&gt; · 여러 언어 목소리의 &lt;lang&gt; 태그 몫, 한자 2자. routefly 화면이 "이번 작업" 전체 어림에 씀(js/voice-rf.js cost).
   */
  function billedGuess(text, voice, rate) {
    var t = String(text || '').trim(), esc = t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
    var r = Math.round(+rate || 0), body = '<prosody rate="' + (r >= 0 ? '+' : '') + r + '%">' + esc + '</prosody>';
    if (!/^ko-KR-/.test(String(voice || ''))) body = '<lang xml:lang="ko-KR">' + body + '</lang>';
    var n = Array.from(body).length, han = body.match(/\p{Script=Han}/gu);
    return n + (han ? han.length : 0);
  }

  /**
   * 순수 함수 - 한 달 양 표시 - 웹 목소리 화면(src/main/webapp/check/voice)이 씀(2026-11-26 홍TV님 "50만자 중 기존 얼마를 사용했고 현재 작업은 얼마고").
   * before - 이번 작업 전까지 이번 달에 쓴 글자, job - 이번 작업에서 보낸 글자, jobTotal - 이번 작업 전체(만들 줄 글자 합), limit - 한 달 무료 양.
   */
  function usageText(before, job, jobTotal, limit) {
    var n = function (v) { return Math.round(v).toLocaleString('ko-KR'); }, left = Math.max(0, limit - before - job);
    return '이번 달 ' + (limit >= 10000 && limit % 10000 === 0 ? n(limit / 10000) + '만' : n(limit)) + ' 자 중 · 전에 쓴 것 ' + n(before) + '자 · 이번 작업 ' + n(job) + (jobTotal ? ' / ' + n(jobTotal) : '') + '자 · 남은 것 ' + n(left) + '자';
  }
  /** 순수 함수 - 이번 달 사용량 글 "이번 달 1,234 / 500,000자 · 남은 것 498,766자". */
  function usageLine(u) {
    if (!u) return '';
    var n = function (v) { return Math.round(v).toLocaleString('ko-KR'); };
    return '이번 달 ' + n(u.used) + ' / ' + n(u.limit) + '자 · 남은 것 ' + n(Math.max(0, u.limit - u.used)) + '자';
  }

  /**
   * 순수 함수 - 줄 옆 실패 글(2026-12-03 홍TV님 "실패 옆에 원인을 써줘, 원인이 불분명할 때만 ↻ 로 다시").
   * 서버가 이유를 말했으면 그 이유만(다시 눌러도 같음 - 예: 이번 달 글자를 다 씀), 연결이 끊김 · 서버 오류(HTTP 5xx) · 이유 없음이면 "↻ 로 다시"를 붙임.
   */
  function failText(msg) {
    var m = String(msg == null ? '' : msg).replace(/\s+/g, ' ').trim();
    if (!m) return '실패 - 원인을 모름 · ↻ 로 다시';
    var h = /^HTTP (\d+)$/.exec(m);
    if (h) return '실패 - ' + (+h[1] >= 500 ? '서버 오류' : '요청 오류') + '(' + h[1] + ') · ↻ 로 다시';
    if (/failed to fetch|fetch failed|networkerror|network|net::|load failed|timeout|timed out|econn|enotfound|socket/i.test(m)) return '실패 - 서버에 닿지 못함(인터넷 연결 확인) · ↻ 로 다시';
    return '실패 - ' + m;
  }

  var api = { failText: failText, lines: lines, castOf: castOf, castLine: castLine, voiced: voiced, spoken: spoken, shown: shown, clock: clock, cacheKey: cacheKey, parseWav: parseWav, joinWav: joinWav, crackCheck: crackCheck, CRACK: CRACK, srtTime: srtTime, srt: srt, enSrt: enSrt,
    sinoNum: sinoNum, autoNum: autoNum, digitLines: digitLines, lineAt: lineAt, lineStart: lineStart, voiceLabel: voiceLabel, isGoogle: isGoogle, parseDict: parseDict, setDict: setDict, fromFile: fromFile, projKeys: projKeys, projFile: projFile, readProj: readProj, usageLine: usageLine, b64: b64, unb64: unb64,
    lineNumbers: lineNumbers, isNewText: isNewText, handoff: handoff, space: space, playSig: playSig, resumeFrom: resumeFrom, usageText: usageText, billedGuess: billedGuess, favSplit: favSplit, favToggle: favToggle, voiceGroups: voiceGroups };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VC = api;
})(this);
