/*
 * 목소리 만들기 웹 화면(clipfly /check/voice/, 2026-11-29 홍TV님 "그것을 clipfly 에도 만들어줘") - routefly js/voice.js 의 화면 부분을 옮김.
 * 바뀐 것: 운영자 열쇠 대신 clipfly 로그인(토큰은 이 브라우저 localStorage), 서버는 ../../api/voices · tts(회원 한 달 한도), 순수 함수는 voice-core.js(프로그램과 같은 파일).
 * 설치 프로그램 안에서도 이 파일 그대로(2026-11-30 홍TV님 "웹 화면에 있는 이것을 그대로 설치 파일에"): window.VoiceApi 가 있으면 서버는 그것으로
 * (프로그램의 app/renderer/voice/bridge.js - 토큰은 프로그램 main 에만), 없으면 웹처럼 fetch. app/src/voice-page.js 는 이 파일과 글자 하나까지 같음(테스트).
 */
(function () {
  'use strict';
  var V = window.VC;
  var lines = V.lines, lineNumbers = V.lineNumbers, spoken = V.spoken, shown = V.shown, playSig = V.playSig, clock = V.clock, cacheKey = V.cacheKey, parseWav = V.parseWav,
    joinWav = V.joinWav, srt = V.srt, enSrt = V.enSrt, lineAt = V.lineAt, lineStart = V.lineStart, voiceLabel = V.voiceLabel, isGoogle = V.isGoogle, voiceGroups = V.voiceGroups, favToggle = V.favToggle, resumeFrom = V.resumeFrom, usageText = V.usageText,
    fromFile = V.fromFile, projKeys = V.projKeys, projFile = V.projFile, billedGuess = V.billedGuess;
  var API = '../../api/', LIMIT = 0, loadVoices = function () {};

  // ---------- 로그인(clipfly 회원 - /api/login 토큰) ----------
  function token() { try { return localStorage.getItem('clipfly-token') || ''; } catch (e) { return ''; } }
  function setToken(t, id) { try { if (t) { localStorage.setItem('clipfly-token', t); localStorage.setItem('clipfly-id', id); } else { localStorage.removeItem('clipfly-token'); localStorage.removeItem('clipfly-id'); } } catch (e) { /* 저장 못 해도 됨 */ } }
  function needLogin(msg) {
    setToken(null);
    document.getElementById('vcLogin').hidden = false;
    document.getElementById('vcWho').hidden = true;
    if (msg) document.getElementById('vcLMsg').textContent = msg;
  }
  function loggedIn(id) {
    document.getElementById('vcLogin').hidden = true;
    document.getElementById('vcWho').hidden = false;
    document.getElementById('vcWhoName').textContent = id;
    loadVoices();
  }
  function startLogin() {
    if (window.VoiceApi) {   // 프로그램 안 - 로그인은 프로그램이 함(이 화면의 로그인 · 로그아웃은 숨김)
      document.getElementById('vcOut').hidden = true;
      window.VoiceApi.me().then(function (r) {
        if (r && r.ok) loggedIn(r.loginId);
        else { document.getElementById('vcWho').hidden = true; info('clipfly 프로그램에 다시 로그인해 주세요'); }
      });
      return;
    }
    document.getElementById('vcLoginForm').addEventListener('submit', function (e) {
      e.preventDefault();
      fetch(API + 'login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ loginId: document.getElementById('vcLId').value, password: document.getElementById('vcLPw').value }) })
        .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (x) {
          if (!x.ok) { document.getElementById('vcLMsg').textContent = x.j.error || '로그인하지 못했습니다'; return; }
          document.getElementById('vcLPw').value = '';
          setToken(x.j.token, x.j.loginId);
          loggedIn(x.j.loginId);
        }).catch(function () { document.getElementById('vcLMsg').textContent = '서버에 연결할 수 없습니다'; });
    });
    document.getElementById('vcOut').onclick = function () {
      fetch(API + 'logout', { method: 'POST', headers: { Authorization: 'Bearer ' + token() } }).catch(function () { /* 그대로 */ });
      needLogin('로그아웃했습니다');
    };
    var id = null;
    try { id = localStorage.getItem('clipfly-id'); } catch (e) { /* 없음 */ }
    if (token()) loggedIn(id || ''); else needLogin('');
  }

  // ---------------- 화면 ----------------
  var $ = function (id) { return document.getElementById(id); };
  var cache = {}, sent = 0, monthChars = null, busy = false, jobSent = 0, jobTotal = 0;   // jobSent · jobTotal - 이번 작업(▶ 바뀐 줄만 만들기 한 번)
  var SP = V.space(window.VoiceApi ? location.search : '');   // 설치 프로그램은 아이디마다 저장소를 따로(웹은 예전 그대로)
  function save(k, v) { try { localStorage.setItem('clipfly-voice-' + SP.ns + k, v); } catch (e) { /* 저장 못 해도 됨 */ } }
  function load(k) { try { return localStorage.getItem('clipfly-voice-' + SP.ns + k); } catch (e) { return null; } }
  function opts() { return { voice: $('vcVoice').value || load('vcVoice') || '',   // 목소리 목록을 아직 못 받았으면(로그인 전) 연 파일 · 지난번 목소리 - 소리 열쇠가 맞아야 💾 · 저절로 남기기에 소리가 들어감(2026-12-02 PC)
 rate: Math.max(-50, Math.min(50, parseInt($('vcRate').value, 10) || 0)), gap: Math.max(0, Math.min(2000, parseInt($('vcGap').value, 10) || 0)) }; }
  function info(msg) {
    // monthChars - 화면을 열 때 서버가 준 이번 달 글자(서버가 파일에 남김), sent - 이 창에서 보낸 것(이번 작업 포함)
    $('vcInfo').textContent = (msg ? msg + ' · ' : '') + (monthChars != null ? usageText(monthChars + sent - jobSent, jobSent, jobTotal, LIMIT) : '이 창에서 보낸 글자 ' + sent.toLocaleString() + '자');
  }

  function render() {
    var o = opts(), ul = $('vcLines');
    ul.innerHTML = '';
    var xs = lines($('vcText').value), done = 0, secs = 0, chars = 0, bill = 0, billSeen = {}, cast = V.castOf($('vcText').value).cast, warned = 0;
    castPaint();
    xs.forEach(function (x, i) {
      var li = document.createElement('li'), no = document.createElement('span'), sp = document.createElement('div'), sm = document.createElement('small'), bt = document.createElement('div'), play = document.createElement('button'), redo = document.createElement('button');
      var L = V.voiced(x, cast, o.voice, o.rate), say = spoken(L.text), c = cache[cacheKey(L.voice, L.rate, say)];   // 화자 줄은 그 화자 목소리(2026-12-13)
      no.className = 'no'; no.textContent = i + 1;
      sp.className = 'tx'; sp.textContent = (L.who ? L.who + ': ' : '') + shown(L.text);
      if (L.who) sp.title = L.who + ' - ' + (L.voice || '작업 목소리') + ' · ' + L.rate + '%';
      if (say !== shown(L.text)) { var rd = document.createElement('span'); rd.className = 'rd'; rd.textContent = say; sp.appendChild(rd); }   // 읽는 말이 다르면 아래에 작게
      var d = c && !c.err ? c.wav.pcm.length / (c.wav.rate * c.wav.channels * c.wav.bits / 8) : 0;
      if (c && !c.err && c.chk === undefined) c.chk = V.crackCheck(c.wav);   // 깨진 소리 찾기(2027-01-01 홍TV님 "자동 찾기 넣기" - PC-355) - 한 번만 재어 둠
      var ck = c && !c.err && c.chk && c.chk.bad ? c.chk : null;
      if (ck) warned++;
      sm.className = 'st'; sm.textContent = c && c.err ? V.failText(c.why) : c ? d.toFixed(1) + '초 · 만듦' + (ck ? ' · ⚠ 깨진 소리 의심 ' + ck.at.toFixed(1) + '초쯤(' + ck.why + ') - 🔊 로 들어 보고 ↻ 로 다시' : '') : say.length + '자 · 아직';
      li.className = c && c.err ? 'bad' : ck ? 'ok warn' : c ? 'ok' : '';
      if (c && !c.err) { done++; secs += d; }
      chars += say.length;
      var bk = cacheKey(L.voice, L.rate, say);   // 쓰는 글자 - 서버가 세는 대로(Azure 꼬리표 포함, PC-269), 같은 줄은 한 번만 만드니 한 번만(PC-270 - make() 의 seen 과 같게)
      if (!billSeen[bk]) { billSeen[bk] = 1; bill += cost(say, L.voice, L.rate); }
      bt.className = 'bt';
      play.textContent = '🔊'; play.title = '이 줄 듣기'; play.disabled = !c || !!c.err;
      play.onclick = function () { playParts([c.wav]); };
      redo.textContent = '↻'; redo.title = '이 줄 다시 만들기';
      redo.onclick = function () { delete cache[cacheKey(L.voice, L.rate, say)]; make([x]); };
      // 견줘 듣기(2026-11-25 홍TV님 "목소리를 바꿔서 한~두 줄만 들어 볼 수 있도록 … 기존 것은 그대로") - 고른 목소리 · 만든 소리는 그대로
      var tr = document.createElement('button');
      tr.textContent = '🎧'; tr.title = '견줄 목소리로 이 줄만 들어 보기';
      tr.disabled = !$('vcTry').value || $('vcTry').value === o.voice;
      tr.onclick = function () { tryLine(say, L.rate); };
      bt.appendChild(play); bt.appendChild(redo); bt.appendChild(tr);
      li.appendChild(no); li.appendChild(sp); li.appendChild(bt); li.appendChild(sm);
      ul.appendChild(li);
    });
    if (nowLine >= 0 && ul.children[nowLine]) ul.children[nowLine].classList.add('now');   // 다시 그려도 읽는 줄 밝힘은 그대로
    // 줄 요약 - 만든 줄 · 글(읽는 글 길이) · 쓰는 글자(한도에서 빠지는 셈 - "이번 작업" 과 같음) · 길이(만든 것은 실제, 남은 것은 1초 약 6.9글자로 어림)
    $('vcSum').innerHTML = '';
    [['줄', xs.length], ['만듦', done + ' / ' + xs.length], ['글', chars.toLocaleString() + '자'], ['쓰는 글자', bill.toLocaleString()], [done === xs.length && xs.length ? '길이' : '길이(어림)', clock(done === xs.length ? secs + (xs.length - 1) * o.gap / 1000 : chars / 6.9 + (xs.length - 1) * o.gap / 1000)]].concat(warned ? [['⚠ 깨진 소리 의심', warned + '줄']] : [])
      .forEach(function (p) { var s2 = document.createElement('span'), b = document.createElement('b'); s2.textContent = p[0] + ' '; b.textContent = p[1]; s2.appendChild(b); $('vcSum').appendChild(s2); });
    $('vcProg').style.width = xs.length ? Math.round(done / xs.length * 100) + '%' : '0';
  }

  /**
   * 이 줄을 만들면 서버가 셀 글자 어림 - 서버 잇기가 셈을 주면(routefly voice-rf.js cost) 그것, 아니면 clipfly 서버 셈과 같게(2026-12-24 홍TV님 "모두 Azure 셈"):
   * Azure 는 SSML 꼬리표까지(billedGuess - 서버 VoiceServlet.billed 와 같은 셈), Google 은 글 길이.
   */
  function cost(x, voice, rate) { return window.VoiceApi && window.VoiceApi.cost ? window.VoiceApi.cost(x, voice, rate) : isGoogle(voice) ? String(x).trim().length : billedGuess(x, voice, rate); }

  /** 한 줄을 서버에서 받아 cache 에 넣음(promise). */
  function fetchLine(x, voice, rate) {
    var k = cacheKey(voice, rate, x);
    var req = window.VoiceApi ? window.VoiceApi.tts(x, voice, rate).then(function (r) {   // 프로그램 안 - { ok, status, error, wav(ArrayBuffer) }
      if (r.status === 401) throw new Error('로그인이 끝났습니다. clipfly 프로그램에 다시 로그인해 주세요.');
      if (!r.ok) throw new Error(r.error || 'HTTP ' + r.status);
      return { wav: r.wav, billed: r.billed };
    }) : fetch(API + 'tts', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() }, body: JSON.stringify({ text: x, voice: voice, rate: rate }) })
      .then(function (r) {
        if (r.status === 401) { needLogin('로그인이 끝났습니다. 다시 로그인해 주세요.'); throw new Error('로그인이 필요합니다'); }
        if (!r.ok) return r.json().then(function (j) { throw new Error(j.error || 'HTTP ' + r.status); }, function () { throw new Error('HTTP ' + r.status); });
        return r.arrayBuffer().then(function (wav) { return { wav: wav, billed: +r.headers.get('X-Billed-Chars') }; });
      });
    return req
      .then(function (got) {
        var w = parseWav(got.wav), billed = got.billed || cost(x, voice, rate);   // 서버가 센 글자(X-Billed-Chars - 두 서버 모두 Azure 가 세는 대로), 없으면(예전 서버) 같은 셈의 어림
        if (!w) throw new Error('wav 모양이 아닙니다');
        cache[k] = { wav: w };
        sent += billed; jobSent += billed;
        return w;
      });
  }

  /** 견줄 목소리로 한 줄 듣기 - 이미 만든 것이면 바로, 아니면 그 줄만 만들어 들음(빠르기는 같음). */
  function tryLine(say, lrate) {
    var o = opts(), v = $('vcTry').value;
    if (lrate != null) o.rate = lrate;   // 화자 줄은 그 화자 빠르기로 견줌
    if (!v || busy) return;
    var c = cache[cacheKey(v, o.rate, say)];
    if (c && !c.err) { playParts([c.wav]); return; }
    busy = true;
    info('견줄 목소리로 만드는 중');
    fetchLine(say, v, o.rate).then(function (w) { busy = false; info('견줄 목소리 ' + $('vcTry').selectedOptions[0].textContent); playParts([w]); })
      .catch(function (e) { busy = false; info('멈춤: ' + e.message); });
  }

  function make(only) {
    if (busy) return;
    var o = opts();
    if (!o.voice) { info('목소리를 먼저 고르세요'); return; }
    // 숫자가 남은 줄이 있으면 만들지 않음(2026-12-13 홍TV님 "1 + 2 로 만들고" - 여러 언어 목소리가 "1편" 을 한편으로 읽은 일). 한자어 단위는 spoken() 이 이미 한글로 바꿈.
    var dl = V.digitLines($('vcText').value).filter(function (d) { return !only || only.some(function (x) { return spoken(V.voiced(x, V.castOf($('vcText').value).cast, '', 0).text) === d.say; }); });
    if (dl.length) { info('숫자가 남은 줄 ' + dl.length + '곳 - 읽는 말 { } 을 붙여 주세요(예: 23대{스물세 대}): ' + dl.slice(0, 5).map(function (d) { return d.n + '번 "' + d.say + '"'; }).join(' · ')); showLine(dl[0].say); return; }
    var cast = V.castOf($('vcText').value).cast, seen = {};
    var todo = (only || lines($('vcText').value)).map(function (x) { var L = V.voiced(x, cast, o.voice, o.rate); return { say: spoken(L.text), voice: L.voice, rate: L.rate }; })
      .filter(function (t) { var k = cacheKey(t.voice, t.rate, t.say), c = cache[k]; if (seen[k]) return false; seen[k] = 1; return !c || c.err; });   // 화자마다 그 목소리 · 빠르기(2026-12-13)
    if (!todo.length) { render(); info('바뀐 줄이 없습니다'); return; }
    busy = true;
    jobSent = 0; jobTotal = todo.reduce(function (s, t) { return s + cost(t.say, t.voice, t.rate); }, 0);
    var i = 0;
    (function next() {
      if (i >= todo.length) { busy = false; render(); autoKeep(); info('다 만들었습니다 - 이 브라우저에 저절로 남김(새로고침해도 소리가 그대로)'); return; }
      var t = todo[i++], x = t.say, k = cacheKey(t.voice, t.rate, x);
      info(i + ' / ' + todo.length + ' 줄 만드는 중');
      fetchLine(x, t.voice, t.rate)
        .then(function () { render(); if (i % 10 === 0) autoKeep(); next(); })   // 10줄마다 이 브라우저에 남김
        .catch(function (e) { cache[k] = { err: true, why: e && e.message }; busy = false; render(); autoKeep(); info('멈춤: ' + e.message); showLine(x); });
    })();
  }

  /** 그 말(읽는 말)의 줄을 화면 가운데로 - 만들다 실패해 멈추면 그 줄로(2026-12-05 홍TV님 "실패가 났을 때 그 부분으로 스크롤 해줘", routefly voice.js 와 같음). */
  function showLine(say) {
    var cast = V.castOf($('vcText').value).cast, i = lines($('vcText').value).map(function (x) { return spoken(V.voiced(x, cast, '', 0).text); }).indexOf(say), li = $('vcLines').children[i];
    if (li) li.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  /**
   * 화자 목소리 칸(2026-12-13 홍TV님 "해" - 화자 3명 목소리는 홍TV님이 고름): 글에 "@이름: …" 줄이 있으면 목소리 칸 아래 화자마다 목소리 · 빠르기 고르기.
   * 고르면 글의 그 "@" 줄을 고쳐 씀(글 · .rfvoice 에 함께 남음). 화자 표가 없으면 칸을 숨김.
   */
  /**
   * 견줘 듣기 · 화자 목소리 칸은 위 목소리 칸 너비만큼(2026-12-23 홍TV님 "목소리 넓이 만큼만 해. 길게 하지 말고").
   * 견줘 듣기 = 목소리 칸 전체(☆ 까지), 화자 줄 목소리 고르기 = 목소리 고르기 칸(--vw).
   */
  function fitWidths() {
    var f = $('vcVoice').closest('.vc-f'), w = f.getBoundingClientRect().width, sw = $('vcVoice').getBoundingClientRect().width, t = $('vcTry').closest('.vc-f');
    if (!w) return;
    // 견줘 듣기 글자는 옆(이름 칸 자리)에, 고르기 칸은 목소리 칸과 세로로 맞춤(2026-12-23 홍TV님 "견줘 듣기(줄마다 🎧) 옆으로 옮겨. 목소리와 세로로 정렬하고") - 좁은 화면(목소리가 맨 왼쪽)은 위아래 그대로
    var dx = Math.round(f.getBoundingClientRect().left - t.getBoundingClientRect().left), side = dx > 60, tl = t.querySelector('.vc-tl'), u = t.querySelector('.vc-unit');
    t.style.flex = 'none'; t.style.flexDirection = side ? 'row' : ''; t.style.alignItems = side ? 'center' : ''; t.style.gap = side ? '0' : '';
    tl.style.width = side ? dx + 'px' : ''; tl.style.flex = 'none'; u.style.width = Math.round(w) + 'px';
    if ($('vcCast')) { $('vcCast').style.setProperty('--vw', Math.round(sw) + 'px'); $('vcCast').style.setProperty('--nw', (side ? dx - 8 : 110) + 'px'); }   // 화자 줄 목소리 칸도 목소리 칸과 세로로
  }
  window.addEventListener('resize', function () { fitWidths(); });
  function castPaint() {
    var box = $('vcCast');
    if (!box) { box = document.createElement('div'); box.id = 'vcCast'; box.className = 'vc-cast'; box.style.cssText = 'grid-column:1/-1;flex-basis:100%;display:flex;flex-direction:column;gap:8px;margin:12px 0 0;padding-top:12px;border-top:1px dashed var(--ln)'; var at = $('vcTry').closest('.vc-try'); at.parentNode.insertBefore(box, at.nextSibling); }   // 견줘 듣기 아래(2026-12-23 홍TV님 "견줘 듣기를 화자 목소리 위로 올려")
    var c = V.castOf($('vcText').value);
    fitWidths();
    if (!c.names.length) { box.hidden = true; box.innerHTML = ''; box.dataset.sig = ''; return; }
    var sig = JSON.stringify(c) + '|' + $('vcTry').options.length;
    box.hidden = false; if (box.dataset.sig === sig) return; box.dataset.sig = sig; box.innerHTML = '';
    // 제목은 따로 한 줄, 화자는 줄마다 같은 칸 너비로 위아래 맞춤(2026-12-23 홍TV님 "뜻은 뭐야? … 위, 아래 정렬 좀 하자" - 제목 옆 첫 화자 이름이 제목처럼 읽혔음)
    var hd = document.createElement('div'), COLS = 'display:grid;grid-template-columns:var(--nw,110px) var(--vw,260px) 80px 14px 120px;justify-content:start;gap:8px;align-items:center';
    hd.innerHTML = '<b>화자 목소리</b> <span class="dim" style="font-size:12.5px">- 대본의 "@이름:" 줄마다 · 목소리 · 빠르기 · 성별</span>'; box.appendChild(hd);
    c.names.forEach(function (name) {
      var row = document.createElement('label'), sel = document.createElement('select'), rate = document.createElement('input'), sx = document.createElement('select'), v = c.cast[name];
      var who = document.createElement('span'); who.textContent = name; who.title = '대본의 "@' + name + ':" 줄'; who.style.cssText = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600';
      row.style.cssText = COLS; row.appendChild(who);
      sel.appendChild(new Option('작업 목소리 그대로', ''));
      [].forEach.call($('vcTry').querySelectorAll('option'), function (op) { if (op.value && ![].some.call(sel.options, function (o) { return o.value === op.value; })) sel.appendChild(new Option(op.textContent, op.value)); });   // 서비스 체크와 상관없이 모든 목소리(견줘 듣기 목록 - 찜이 겹치면 한 번)
      if (v.voice && ![].some.call(sel.options, function (op) { return op.value === v.voice; })) sel.appendChild(new Option(v.voice, v.voice));   // 목록에 없는 이름(로그인 전)도 그대로
      sel.value = v.voice; rate.type = 'number'; rate.min = -50; rate.max = 50; rate.step = 5; rate.placeholder = '빠르기'; rate.title = '빠르기 %(비우면 작업 빠르기)'; rate.style.width = '100%'; rate.value = v.rate == null ? '' : v.rate;
      var put = function () {   // 글의 "@이름:" 줄을 고쳐 씀
        var re = new RegExp('^\\s*@' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*[:：].*$', 'm');
        $('vcText').value = $('vcText').value.replace(re, V.castLine(name, sel.value, rate.value === '' ? null : rate.value, sx.value));
        save('vcText', $('vcText').value); setDirty(true); render();
      };
      [['', '성별 모름'], ['F', '여'], ['M', '남']].forEach(function (o) { sx.appendChild(new Option(o[1], o[0])); });   // 화자 성별(2026-12-22) - 편집기 화자 캐릭터 머리
      sx.value = v.sex || ''; sx.title = '성별 - 편집기가 화자 캐릭터를 그릴 때 씀(모르면 목소리 이름으로)';
      sel.onchange = put; rate.onchange = put; sx.onchange = put;
      row.appendChild(sel); row.appendChild(rate); row.appendChild(document.createTextNode('%')); row.appendChild(sx); box.appendChild(row);
    });
  }

  /** 지금 줄 차례대로, 다 만들어졌으면 이어 붙인 것. 아니면 null. */
  function joined() {
    var o = opts(), xs = lines($('vcText').value), parts = [], cast = V.castOf($('vcText').value).cast;
    for (var i = 0; i < xs.length; i++) {
      var L = V.voiced(xs[i], cast, o.voice, o.rate), c = cache[cacheKey(L.voice, L.rate, spoken(L.text))];
      if (!c || c.err) { info((i + 1) + '번 줄이 아직입니다 - 먼저 만들기'); return null; }
      parts.push(c.wav);
    }
    var j = parts.length ? joinWav(parts, o.gap) : null;
    if (!j) { info(parts.length ? '줄마다 wav 모양이 다릅니다' : '줄이 없습니다'); return null; }
    j.texts = xs.map(function (x) { return shown(V.voiced(x, cast, o.voice, o.rate).text); });   // 자막은 { } 앞 낱말 그대로, 화자 이름은 뺌(2026-12-13)
    return j;
  }

  // 전체 듣기(audio)와 한 줄 듣기(one)는 따로 - 한 줄을 들어도 멈춘 전체 자리는 남음
  var audio = null, audioSig = null, audioTimes = null, one = null, nowLine = -1;
  var PLAY_FAIL = '소리를 틀지 못했습니다 - 화면을 한 번 누른 뒤 다시 눌러 보세요';   // 자동 재생 차단 등(routefly 점검 15차 C8)
  /**
   * 전체 듣기 중 읽는 줄을 밝히고 화면 가운데로(2026-11-26 홍TV님 "6까지 읽었어. 그럼 스크롤을 올려서 다음 줄부터 볼 수 있도록") -
   * 줄이 바뀔 때만 옮김. i 가 -1 이면 밝힘만 지움.
   */
  function markLine(i) {
    if (i === nowLine) return;
    nowLine = i;
    var lis = $('vcLines').children;
    for (var k = 0; k < lis.length; k++) lis[k].classList.toggle('now', k === i);
    if (i >= 0 && lis[i]) lis[i].scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  /** 전체 듣기를 끝냄(처음부터로) - 다 들었거나 글 · 목소리가 바뀌었을 때. */
  function stop() {
    if (audio) { audio.pause(); URL.revokeObjectURL(audio.src); audio = null; }
    audioTimes = null;
    audioSig = null;
    markLine(-1);
    $('vcPlay').textContent = '🔊 전체 듣기';
    $('vcRestart').hidden = true;
  }
  /** 멈춤 - 자리는 남겨 두고 단추는 "▶ 이어 듣기 (1:23)"(2026-11-25 홍TV님 "이어서 듣게"), 옆에 ⏮ 처음부터. */
  function pause() {
    audio.pause();
    $('vcPlay').textContent = '▶ 이어 듣기 (' + clock(audio.currentTime) + ')';
    $('vcRestart').hidden = false;
  }
  function resume() {
    if (one) one.pause();
    var a = audio;
    playOr(a, function () { if (audio === a) { pause(); info(PLAY_FAIL); } });
    $('vcPlay').textContent = '⏹ 멈춤';
    $('vcRestart').hidden = true;
  }
  function playAll(wav, sig, times, from) {
    stop();
    if (one) one.pause();
    audio = new Audio(URL.createObjectURL(new Blob([wav], { type: 'audio/wav' })));
    var a = audio;
    audioSig = sig; audioTimes = times;
    // 자리는 길이를 안 뒤에 맞춤 - 사파리는 metadata 전에 넣은 currentTime 을 버려 처음부터 나옴(routefly 점검 15차 C8, 2026-12-11 홍TV님 "clipfly 에도 넣어서 두 곳 똑같이")
    if (from > 0) a.addEventListener('loadedmetadata', function () { if (audio === a) a.currentTime = from; });
    audio.onended = stop;
    audio.ontimeupdate = function () { if (audio) markLine(lineAt(times, audio.currentTime)); };
    $('vcPlay').textContent = '⏹ 멈춤';
    playOr(a, function () { if (audio === a) { stop(); info(PLAY_FAIL); } });
  }
  /** play() 가 막히면(자동 재생 차단 등) 단추를 "⏹ 멈춤" 으로 둔 채 소리 없이 있지 않게 - 실패를 받음(routefly 점검 15차 C8). */
  function playOr(a, fail) {
    var p = a.play();
    if (p && p.catch) p.catch(fail);
  }
  function playParts(parts) {
    var j = joinWav(parts, 0);
    if (!j) return;
    if (audio && !audio.paused) pause();
    if (one) { one.pause(); URL.revokeObjectURL(one.src); }
    one = new Audio(URL.createObjectURL(new Blob([j.wav], { type: 'audio/wav' })));
    playOr(one, function () { info(PLAY_FAIL); });
  }

  function download(data, type, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: type }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  /**
   * 해설 칸 왼쪽 줄 번호 - 같은 넓이 · 모양의 숨은 textarea(ta 를 복제)에 앞 줄들만 넣어 높이를 재어, 꺾인 줄도 그 줄의 첫 줄에 번호.
   * 숨은 div 로 재면 textarea 와 줄 꺾임이 달라 번호가 밀렸음(2026-11-26 확인).
   */
  var gutterTa = null, gutterKey = '', gutterTops = [], gutterTimer = 0;
  /** 줄마다 위치(위에서 px) - 글 · 넓이가 바뀔 때만 다시 잼(값을 줄마다 넣어 재므로 무거움). */
  function gutterMeasure() {
    var ta = $('vcText');
    if (!gutterTa) {
      gutterTa = ta.cloneNode(false);
      gutterTa.removeAttribute('id');
      gutterTa.setAttribute('aria-hidden', 'true'); gutterTa.tabIndex = -1; gutterTa.spellcheck = false;
      gutterTa.style.cssText = 'position:absolute;visibility:hidden;left:0;top:0;height:0;min-height:0;overflow:hidden;resize:none';
      ta.parentNode.appendChild(gutterTa);
    }
    // 넓이는 스크롤 막대를 뺀 것(clientWidth + 테두리) - 숨은 칸은 막대가 없어, offsetWidth 로 재면 덜 꺾여 아래로 갈수록 번호가 위로 밀렸음(2026-11-26 PC: 94줄에서 52 가 54번째 줄 옆)
    var cs = getComputedStyle(ta), w = ta.clientWidth + (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0);
    var key = w + '|' + ta.value;   // 막대가 생기고 없어질 때도 다시 잼
    if (key === gutterKey) return;
    gutterKey = key;
    gutterTa.style.width = w + 'px';
    var padT = parseFloat(cs.paddingTop) || 0, padB = parseFloat(cs.paddingBottom) || 0;
    var raw = ta.value.split(/\r?\n/), nums = lineNumbers(ta.value);
    gutterTops = [];
    for (var i = 0; i < raw.length; i++) {
      if (nums[i] == null) continue;
      var y = padT;
      if (i > 0) { gutterTa.value = raw.slice(0, i).join('\n'); y = gutterTa.scrollHeight - padB; }
      gutterTops.push([nums[i], y]);
    }
  }
  /** 해설 칸 왼쪽 번호를 지금 스크롤에 맞춰 그림(잰 위치는 그대로 씀). */
  function gutterPaint() {
    var ta = $('vcText'), no = $('vcNo');
    no.innerHTML = '';
    gutterTops.forEach(function (g) {
      var y = g[1] - ta.scrollTop;
      if (y < -30 || y > ta.clientHeight) return;
      var sp = document.createElement('span'); sp.textContent = g[0]; sp.style.top = (y + 4) + 'px'; no.appendChild(sp);
    });
  }
  /** 글 · 크기가 바뀌면 잠깐 뒤(쳐 넣는 동안은 한 번만) 다시 재고 그림. 스크롤은 바로 그림. */
  function gutter(now) {
    if (!$('vcText') || !$('vcNo')) return;
    clearTimeout(gutterTimer);
    if (now === true) { gutterMeasure(); gutterPaint(); return; }
    gutterTimer = setTimeout(function () { gutterMeasure(); gutterPaint(); }, 150);
  }
  // 작업 보관은 💾 .rfvoice 파일만, 이 브라우저에는 "지금 작업" 하나만(2026-12-02 홍TV님 - 예전 📚 이름마다 저장은 이름이 섞여 주흘산에 불암산 글이 들어갔음).
  // 지금 글 · 설정은 localStorage(vcText · vcName …), 만든 소리는 IndexedDB 열쇠 KEEP 하나 - 새로고침 · 창을 닫아도 돌아옴.
  var KEEP = 'current', dirty = false;   // dirty - 💾 파일로 저장하지 않은 고친 글 · 만든 소리가 있음
  function setDirty(v) { dirty = !!v; save('dirty', dirty ? '1' : ''); }
  // IndexedDB clipfly-voice / proj - 열쇠 KEEP 하나에 {name, text, voice, rate, gap, t, snd: {소리 열쇠: {rate, channels, bits, pcm}}} - 이 브라우저에만(서버로 안 감)
  function idbDo(mode, fn) {
    return new Promise(function (res, rej) {
      if (!window.indexedDB) { rej(new Error('이 브라우저는 저장소가 없습니다')); return; }
      var r = indexedDB.open(SP.db, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('proj'); };
      r.onerror = function () { rej(r.error || new Error('저장소를 열지 못했습니다')); };
      r.onsuccess = function () {
        var db = r.result, tx, q;
        try { tx = db.transaction('proj', mode); q = fn(tx.objectStore('proj')); } catch (e) { db.close(); rej(e); return; }
        tx.oncomplete = function () { db.close(); res(q ? q.result : undefined); };
        tx.onerror = tx.onabort = function () { db.close(); rej(tx.error || new Error('저장하지 못했습니다')); };
      };
    });
  }
  /** 💾 저장 · 저절로 남기기가 같이 쓰는 지금 작업 { p, k(소리 줄 수) } - 글이 없으면 null. */
  function projNow() {
    var n = $('vcName').value.trim(), t = $('vcText').value, o = opts();
    if (!t.trim()) return null;
    var snd = {}, k = 0;
    projKeys(t, o.voice, o.rate).forEach(function (key) { var c = cache[key]; if (c && !c.err) { snd[key] = c.wav; k++; } });
    return { p: { name: n, text: t, voice: o.voice, try: $('vcTry').value || load('vcTry') || '', en: $('vcEn').value, rate: o.rate, gap: o.gap, t: Date.now(), snd: snd }, k: k };
  }
  /**
   * 만든 소리를 저절로 이 브라우저(IndexedDB 열쇠 KEEP 하나)에 남김(2026-12-01 홍TV님 "다 만들고 새로고침 했더니 목소리가 없어지네") - 💾 를 누르지 않아도.
   * 다 만들었을 때 · 멈췄을 때 · 10줄마다. 화면을 다시 열면 되살림(start). 💾 파일로 저장하기 전까지는 고친 것(dirty).
   */
  function autoKeep() {
    var q = projNow();
    if (!q || !q.k) return;
    setDirty(true);
    idbDo('readwrite', function (st) { return st.put(q.p, KEEP); }).catch(function () { /* 저장소를 못 씀 - 💾 파일 저장은 그대로 */ });
  }
  /** 예전 📚 저장한 작업(이름마다 글 · 소리) 지움(2026-12-02 홍TV님 "저장한 작업은 전부 지워줘") - 지금 이름의 소리만 KEEP 으로 옮김. 한 번만(names 열쇠가 있을 때). */
  function dropOld() {
    var pre = 'clipfly-voice-' + SP.ns, hadNames = load('names') != null, old = function (k) { return k === pre + 'names' || k === pre + 'cur' || k.indexOf(pre + 'text:') === 0 || k.indexOf(pre + 'en:') === 0; };
    var keys = [];
    try { keys = Object.keys(localStorage).filter(old); } catch (e) { /* 저장소를 못 씀 */ }
    if (!keys.length) return Promise.resolve();   // 예전 자료가 하나라도 남았으면 지움(2026-12-02 PC - names 만 보고 en:* 가 남았음)
    var en = load('en:' + fileName());   // 영어 글도 이름마다 남기던 것 - 지금 이름 것만 지금 작업(vcEn)으로
    if (en != null && load('vcEn') == null) { save('vcEn', en); $('vcEn').value = en; }
    keys.forEach(function (k) { try { localStorage.removeItem(k); } catch (e) { /* 그대로 */ } });
    if (!hadNames) return Promise.resolve();   // 이름마다 소리(IndexedDB)는 names 가 있던 때만 - 이미 정리했으면 current 그대로
    return getProj($('vcName').value.trim()).then(function (p) {
      return idbDo('readwrite', function (st) { st.clear(); if (p) return st.put(p, KEEP); });
    }).catch(function () { /* 그대로 */ });
  }
  /** 저장해 둔 소리만 cache 에(글 · 설정은 localStorage 쪽이 더 새것) - 넣은 줄 수. */
  function putSnd(p) {
    var n = 0;
    Object.keys((p && p.snd) || {}).forEach(function (k) { var w = p.snd[k]; if (w && w.pcm && !cache[k]) { cache[k] = { wav: w }; n++; } });
    render();
    return n;
  }
  var restored = '';   // 다시 열 때 되살린 안내(목소리 목록을 받은 뒤에도 보이게)
  function getProj(n) { return idbDo('readonly', function (st) { return st.get(n); }).catch(function () { return null; }); }
  /** 저장한 목소리 · 빠르기 · 줄 사이로 맞추고 소리를 cache 에 넣음(이미 만든 줄은 그대로) - 넣은 줄 수. */
  function applyProj(p) {
    if (!p) return 0;
    $('vcRate').value = p.rate; save('vcRate', String(p.rate));
    $('vcGap').value = p.gap; save('vcGap', String(p.gap));
    save('vcVoice', p.voice);   // 목록이 아직이면 받은 뒤 이 목소리로
    if ([].some.call($('vcVoice').options, function (op) { return op.value === p.voice; })) $('vcVoice').value = p.voice;
    if (p.try) { save('vcTry', p.try); if ([].some.call($('vcTry').options, function (op) { return op.value === p.try; })) $('vcTry').value = p.try; }   // 견줘 듣기 목소리도 파일에(2026-11-30)
    var n = 0;
    Object.keys(p.snd || {}).forEach(function (k) { var w = p.snd[k]; if (w && w.pcm) { cache[k] = { wav: w }; n++; } });
    render();
    return n;
  }
  /** 새 글 - 멈춰 둔 이어 듣기 자리 · 「n 번」 칸을 비움(2026-11-30 홍TV님). */
  function newText() { stop(); $('vcFromNo').value = ''; }
  /** 해설 칸 · 산 이름을 바꿈(📂 열기 · 저장한 산 고르기) - 듣던 것은 멈춤. */
  function setText(name, text, msg) {
    newText();
    $('vcName').value = name; save('vcName', name);
    $('vcText').value = text; save('vcText', text); lastText = text;
    var ta = $('vcText');
    ta.scrollTop = 0;   // 새로 연 글은 1번 줄부터 보이게(2026-11-28 홍TV님 "열기로 새롭게 문서를 열면 해설 부분을 1번 줄 제일 위로" - 보던 자리(아래쪽)에 머물렀음)
    try { ta.setSelectionRange(0, 0); } catch (e) { /* 고를 수 없는 칸 */ }
    render();
    gutter(true);
    info(msg);
  }
  /** 만들기 화면 "목소리 만들기로 →" 가 맡긴 대본을 해설 칸에(한 번 읽고 지움) - 저장 안 한 다른 글이 있으면 먼저 물음. */
  function takeHandoff() {
    var raw = null;
    try { raw = localStorage.getItem('clipfly-voice-handoff'); localStorage.removeItem('clipfly-voice-handoff'); } catch (e) { return; }
    var h = V.handoff(raw, Date.now());
    if (!h || h.text === $('vcText').value) return;
    if (dirty && $('vcText').value.trim() && !window.confirm('💾 파일로 저장하지 않은 고친 글 · 만든 소리가 있습니다.\n만들기 화면에서 넘긴 대본(' + lines(h.text).length + '줄)으로 바꿀까요?')) { info('넘긴 대본은 넣지 않았습니다 - 클립보드에 있으니 붙여 넣어도 됩니다'); return; }
    setText(h.name, h.text, '만들기 화면에서 대본 ' + lines(h.text).length + '줄을 받았습니다 - 목소리 · 빠르기를 고르고 만드세요');
    setDirty(true);
  }
  function fileName() { return ($('vcName').value.trim() || 'voice').replace(/[\\/:*?"<>|]/g, ''); }

  /** ❓ 쓰는 법 - 누르면 팝업(2026-12-23 홍TV님 "쓰는 법은 클릭하면 팝업으로 보이게 하고" - 전에는 넓으면 처음부터 오른쪽 칸). 처음엔 닫힘, ✕ · Esc · 바깥 누르기로 닫음. */
  function helpSetup() {
    var main = document.querySelector('main.vc'), btn = $('vcHelpBtn'), box = $('vcHelp');
    if (!main || !btn || !box) return;
    var isOn = function () { return main.classList.contains('help-on'); };
    var show = function (on) { main.classList.toggle('help-on', on); btn.setAttribute('aria-expanded', on ? 'true' : 'false'); if (on) $('vcHelpX').focus(); };
    show(false);
    btn.onclick = function (e) { e.stopPropagation(); show(!isOn()); };
    $('vcHelpX').onclick = function () { show(false); btn.focus(); };
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && isOn()) { show(false); btn.focus(); } });
    document.addEventListener('click', function (e) { if (isOn() && !box.contains(e.target)) show(false); });   // 어두운 바깥을 누르면 닫힘
  }
  /** 🎬 내 영상(2026-12-08 홍TV님 "만든 영상을 빼고 '내 영상' 으로 뉴 탭에 열리도록") - 웹 player/ 를 새 탭으로. 프로그램은 왼쪽 🎬 칸이 따로라 숨김. */
  function mineSetup() { var a = $('vcMine'); if (a && !window.VoiceApi) a.hidden = false; }
  var lastText = '';   // 새 글인지 견줄 앞 글(불러온 글도 - setText)
  function start() {
    dirty = load('dirty') === '1';
    helpSetup();
    mineSetup();
    ['vcName', 'vcRate', 'vcGap', 'vcText', 'vcEn', 'vcDict'].forEach(function (id) {
      var v = load(id);
      if (v != null) $(id).value = v;
      if (id === 'vcText') lastText = $(id).value;
      $(id).addEventListener('input', function () {
        if (id === 'vcText' && V.isNewText(lastText, $(id).value)) newText();   // 새 글을 붙여 넣음 - 이어 듣기는 처음부터
        if (id === 'vcText') lastText = $(id).value;
        if (id === 'vcDict') V.setDict(V.parseDict($(id).value));   // 읽기 사전(2026-12-11) - 바뀐 줄은 다시 만들 줄로
        save(id, $(id).value); setDirty(true); render(); if (id === 'vcText') gutter();
      });
    });
    V.setDict(V.parseDict($('vcDict').value));
    takeHandoff();
    dropOld().then(function () { return getProj(KEEP); }).then(function (p) {   // 다시 열면 만들어 둔 소리를 되살림
      var k = putSnd(p);
      if (k) { restored = '만들어 둔 소리 ' + k + '줄을 되살렸습니다'; info(restored); }
    });
    if (!window.VoiceApi) window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });   // 웹 - 💾 안 한 것이 있으면 닫기 전에 물음(프로그램은 바깥 화면이 닫음)
    $('vcSave').onclick = function () {
      var n = $('vcName').value.trim(), t = $('vcText').value;
      if (!n) { info('이름을 먼저 적으세요(파일 이름)'); return; }
      if (!t.trim()) { info('해설이 비었습니다'); return; }
      var q = projNow(), p = q.p, k = q.k;
      // 저장할 곳을 고르는 창(크롬 showSaveFilePicker - 단추를 누른 그 자리에서 불러야 열림), 없는 브라우저는 내려받기
      var data = projFile(p), fname = fileName() + '.rfvoice', what = '글 ' + lines(t).length + '줄 · 소리 ' + k + '줄';
      if (window.showSaveFilePicker) {
        window.showSaveFilePicker({ suggestedName: fname, types: [{ description: 'clipfly 목소리 작업', accept: { 'application/json': ['.rfvoice'] } }] })
          .then(function (h) { return h.createWritable().then(function (w) { return w.write(data).then(function () { return w.close(); }); }).then(function () { return h.name; }); })
          .then(function (saved) { setDirty(false); info(saved + ' 저장 - ' + what + ' · 📂 열기로 이 파일을 열면 소리까지 돌아옵니다'); })
          .catch(function (e) { info(e && e.name === 'AbortError' ? '파일 저장을 그만뒀습니다' : '파일로 저장하지 못했습니다: ' + (e && e.message || e)); });
      } else {
        download(data, 'application/json', fname);
        setDirty(false);
        info(fname + ' 을(를) 내려받기 폴더에 저장 - ' + what);
      }
    };
    $('vcOpen').onclick = function () { $('vcFile').click(); };
    $('vcFile').addEventListener('change', function () {
      var f = this.files && this.files[0], input = this;
      if (!f) return;
      if (dirty && $('vcText').value.trim() && !window.confirm('💾 파일로 저장하지 않은 고친 글 · 만든 소리가 있습니다.\n저장하지 않고 ' + f.name + ' 을(를) 열까요?')) { input.value = ''; info('열기를 그만뒀습니다 - 💾 저장 뒤 다시 여세요'); return; }
      f.text().then(function (txt) {
        var r = fromFile(f.name, txt);
        input.value = '';
        if (!r.text) { info(r.note || '파일에서 글을 찾지 못했습니다'); return; }
        var msg = f.name + ' 을(를) 열었습니다(' + lines(r.text).length + '줄)' + (r.note ? ' · ' + r.note : '');
        setText(r.name, r.text, msg);
        $('vcEn').value = (r.proj && r.proj.en) || ''; save('vcEn', $('vcEn').value);   // 영어 글도 그 파일 것(없으면 비움)
        setDirty(false);
        if (r.proj) { var kp = applyProj(r.proj); autoKeep(); setDirty(false); info(msg + ' · 목소리 · 빠르기 · 소리 ' + kp + '줄을 되살렸습니다'); }   // 💾 로 저장한 파일 - 소리까지
      }).catch(function () { input.value = ''; info('파일을 읽지 못했습니다'); });
    });
    $('vcText').addEventListener('scroll', function () { if ($('vcNo')) gutterPaint(); });
    window.addEventListener('resize', function () { gutter(); });
    if (window.ResizeObserver) new ResizeObserver(function () { gutter(); }).observe($('vcText'));   // 칸 크기를 끌어 바꿀 때
    gutter(true);
    $('vcVoice').addEventListener('change', function () { save('vcVoice', $('vcVoice').value); save('vcVoiceKeep', ''); setDirty(true); favPaint(); render(); });   // 손으로 고르면 되돌릴 목소리는 잊음
    // 목소리 서비스 고르기(2026-12-23 홍TV님 "목소리 (Azure, Google) 체크박스로 선택하게 하고 선택하면 목소리에 그 것만 보여줘") - 하나는 늘 켜 둠, 이 브라우저에 남음
    ['vcSrcA', 'vcSrcG'].forEach(function (id) {
      $(id).addEventListener('change', function () {
        if (!$('vcSrcA').checked && !$('vcSrcG').checked) $(id === 'vcSrcA' ? 'vcSrcG' : 'vcSrcA').checked = true;   // 둘 다 끄면 다른 쪽을 켬
        save('vcSrc', ($('vcSrcA').checked ? 'a' : '') + ($('vcSrcG').checked ? 'g' : ''));
        // 숨겨져 바뀐 목소리는 기억했다가 그 서비스를 다시 켜면 되돌림(2026-12-23 PC-251 "다시 켜도 첫 목소리로 남음")
        var was = $('vcVoice').value, keep = load('vcVoiceKeep') || '', back = !!keep && (isGoogle(keep) ? $('vcSrcG').checked : $('vcSrcA').checked);
        fillVoices(back ? keep : was, $('vcTry').value);
        var now = $('vcVoice').value, name = function (v) { return voiceLabel(voiceList.filter(function (x) { return x.name === v; })[0] || { name: v }); };
        if (back && now === keep) save('vcVoiceKeep', ''); else if (now !== was && !keep) save('vcVoiceKeep', was);
        if (now !== was) { save('vcVoice', now); setDirty(true); render(); info(back && now === keep ? '목소리를 ' + name(now) + ' 로 되돌렸습니다' : '목소리를 ' + name(now) + ' 로 바꿨습니다(고른 서비스에 없던 목소리 - 그 서비스를 다시 켜면 되돌림)'); }
      });
    });
    $('vcTry').addEventListener('change', function () { save('vcTry', $('vcTry').value); favPaint(); render(); });
    // ☆ 찜하기(2026-12-09 홍TV님 "목소리를 찜할 수 있도록") - 찜한 목소리는 두 목록 맨 위 "★ 찜한 목소리" 묶음, 이 브라우저에 남음
    function favFlip(id) {
      var v = $(id).value;
      if (!v) return;
      var f = favToggle(favs(), v), on = f.indexOf(v) >= 0;
      save('vcFavs', JSON.stringify(f));
      fillVoices($('vcVoice').value, $('vcTry').value);
      info(on ? '찜했습니다 - 목록 맨 위 "★ 찜한 목소리" 에 있습니다' : '찜을 뺐습니다');
    }
    $('vcFav').onclick = function () { favFlip('vcVoice'); };
    $('vcTryFav').onclick = function () { favFlip('vcTry'); };
    // 들어 보고 마음에 들면 바꿈 - 원래 목소리로 만든 소리는 이 창에 남아 다시 돌아가도 새로 안 만듦
    $('vcUse').onclick = function () {
      var v = $('vcTry').value;
      if (!v || v === $('vcVoice').value) return;
      $('vcTry').value = $('vcVoice').value;
      $('vcVoice').value = v;
      save('vcVoice', v); save('vcTry', $('vcTry').value);
      render();
      info('목소리를 바꿨습니다 - ▶ 바뀐 줄만 만들기를 누르세요(원래 목소리는 견줘 듣기 칸으로)');
    };
    $('vcMake').onclick = function () { make(); };
    $('vcPlay').onclick = function () {
      if (audio && !audio.paused) { pause(); return; }
      var o = opts(), sig = playSig(o.voice, o.rate, o.gap, lines($('vcText').value), V.castOf($('vcText').value).cast);
      if (audio && audioSig === sig) { resume(); return; }   // 멈춘 자리에서 이어 들음
      var j = joined();
      if (!j) return;
      if (audio && audio.paused && audioTimes) {   // 멈춘 뒤 글 · 목소리를 바꿈 → 새로 이어 붙이되 멈춘 줄의 처음부터(⏮ 처음부터는 audio 를 지운 뒤라 여기 안 옴)
        var from = resumeFrom(audioTimes, audio.currentTime, j.times);
        playAll(j.wav, sig, j.times, from);
        info('고친 글로 ' + (lineAt(j.times, from) + 1) + '번 줄부터 이어 들음');
        return;
      }
      playAll(j.wav, sig, j.times);
      info('전체 ' + j.times[j.times.length - 1][1].toFixed(1) + '초');
    };
    $('vcRestart').onclick = function () { stop(); $('vcPlay').onclick(); };
    // ▶ 이어 듣기 [n]번 - 적은 번호 줄부터. 같은 글 · 목소리로 듣던(멈춘) 소리가 있으면 그 자리만 옮기고, 아니면 새로 이어 붙여 그 줄부터
    $('vcFrom').onclick = function () {
      var n = Number($('vcFromNo').value), o = opts(), sig = playSig(o.voice, o.rate, o.gap, lines($('vcText').value), V.castOf($('vcText').value).cast);
      var same = audio && audioSig === sig, j = same ? null : joined();
      if (!same && !j) return;
      var times = same ? audioTimes : j.times, from = lineStart(times, n);
      if (from < 0) { info('1 ~ ' + times.length + ' 사이 번호를 적으세요'); $('vcFromNo').focus(); return; }
      if (same) { audio.currentTime = from; resume(); } else playAll(j.wav, sig, j.times, from);
      info(n + '번 줄부터 들음');
    };
    // ✎ 해설로 - 아래 단추 줄에서 위 해설 칸으로(2026-11-30 홍TV님) - 칸을 화면 가운데에 두고 바로 고칠 수 있게
    $('vcToText').onclick = function () {
      var ta = $('vcText');
      ta.scrollIntoView({ block: 'center', behavior: 'smooth' });
      ta.focus({ preventScroll: true });
    };
    $('vcFromNo').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); $('vcFrom').onclick(); } });
    $('vcWav').onclick = function () { var j = joined(); if (j) download(j.wav, 'audio/wav', fileName() + '.wav'); };
    $('vcSrt').onclick = function () { var j = joined(); if (j) download(srt(j.texts, j.times), 'application/x-subrip', fileName() + '.srt'); };
    // ⬇ 영어 srt - 같은 줄 시각에 영어 글(소리는 새로 안 만듦). 영어 글은 지금 작업의 것(vcEn) - 💾 .rfvoice 에도 들어감
    $('vcSrtEn').onclick = function () {
      var j = joined();
      if (!j) return;
      var r = enSrt($('vcEn').value, j.times);
      if (r.error) { $('vcEnBox').open = true; $('vcEn').focus(); info(r.error); return; }
      download(r.srt, 'application/x-subrip', fileName() + '.en.srt');
      info('영어 srt ' + j.times.length + '줄 - YouTube Studio → 언어 → 영어 → 수동 자막 → 파일 업로드(타이밍 포함)');
    };
    var voiceList = null;   // 서버 목소리 목록(찜 목록을 다시 그릴 때 씀)
    function favs() { try { var f = JSON.parse(load('vcFavs') || '[]'); return Array.isArray(f) ? f : []; } catch (e) { return []; } }
    function favPaint() {
      var f = favs();
      [['vcVoice', 'vcFav'], ['vcTry', 'vcTryFav']].forEach(function (p) {
        var on = !!$(p[0]).value && f.indexOf($(p[0]).value) >= 0, b = $(p[1]);
        b.textContent = on ? '★' : '☆'; b.classList.toggle('on', on); b.title = on ? '찜 빼기' : '이 목소리 찜하기 - 찜한 목소리는 목록 맨 위(★ 찜한 목소리)';
      });
    }
    /** 두 목록을 "★ 찜한 목소리" · "모든 목소리" 묶음으로 다시 채우고, 고른 값(want · tw)을 되살림 */
    function fillVoices(want, tw) {
      if (!voiceList) return;
      var sel = $('vcVoice'), tsel = $('vcTry'), hasG = voiceList.some(function (x) { return isGoogle(x.name); }), src = load('vcSrc') || 'ag';
      $('vcSrc').hidden = !hasG;   // 서버에 Google 키가 없으면 고르기 칸을 숨기고 Azure 만(예전 그대로)
      $('vcSrcA').checked = !hasG || src.indexOf('a') >= 0; $('vcSrcG').checked = hasG && src.indexOf('g') >= 0;
      if (!$('vcSrcA').checked && !$('vcSrcG').checked) $('vcSrcA').checked = true;
      var shown = voiceList.filter(function (x) { return isGoogle(x.name) ? $('vcSrcG').checked : $('vcSrcA').checked; });   // 목소리 칸은 고른 서비스만, 견줘 듣기는 모두
      [[sel, shown], [tsel, voiceList]].forEach(function (pair) {
        var s = pair[0];
        s.innerHTML = '';
        if (s === tsel) s.appendChild(new Option('고르기', ''));
        voiceGroups(pair[1], favs()).forEach(function (g) {
          var box = document.createElement('optgroup');
          box.label = g[0]; s.appendChild(box);
          g[1].forEach(function (x) { var o = new Option(g[2] + voiceLabel(x), x.name); o.title = x.name; box.appendChild(o); });   // 마우스를 올리면 긴 Azure 이름(2026-12-11)
        });
      });
      if (want && [].some.call(sel.options, function (op) { return op.value === want; })) sel.value = want;
      if (tw && [].some.call(tsel.options, function (op) { return op.value === tw; })) tsel.value = tw;
      favPaint();
    }
    loadVoices = function () { (window.VoiceApi ? window.VoiceApi.voices() : fetch(API + 'voices', { headers: { Authorization: 'Bearer ' + token() } }).then(function (r) { if (r.status === 401) { needLogin('로그인해 주세요'); return null; } return r.json(); })).then(function (j) {
      if (!j) return;
      var sel = $('vcVoice'), tsel = $('vcTry');
      sel.innerHTML = '';
      tsel.innerHTML = '';
      tsel.appendChild(new Option('고르기', ''));
      if (j.error) { sel.appendChild(new Option('목소리 없음', '')); info(j.error); return; }
      voiceList = j.voices || [];
      fillVoices(load('vcVoice'), load('vcTry'));
      monthChars = j.usage ? j.usage.used : null;
      LIMIT = j.usage ? j.usage.limit : 0;
      render();
      info(LIMIT > 0 ? restored : '이 계정은 아직 목소리 글자 한도가 없습니다(운영자가 정함)');   // 되살린 안내를 목록 받은 뒤에도 남김
    }).catch(function () { info('목소리 목록을 받지 못했습니다'); }); };
    startLogin();
    render();
    // 프로그램이 "목소리 → 영상으로" 할 때 지금 작업(글 · 목소리 · 빠르기 · 줄 사이 · 만든 소리)을 .rfvoice 글로 꺼내 감
    window.VoicePage = {
      project: function () {
        var t = $('vcText').value, o = opts(), snd = {};
        projKeys(t, o.voice, o.rate).forEach(function (key) { var c = cache[key]; if (c && !c.err) snd[key] = c.wav; });
        return { name: $('vcName').value.trim(), file: projFile({ name: $('vcName').value.trim(), text: t, voice: o.voice, try: $('vcTry').value, rate: o.rate, gap: o.gap, t: Date.now(), snd: snd }), en: $('vcEn').value };
      },
    };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();

})();
