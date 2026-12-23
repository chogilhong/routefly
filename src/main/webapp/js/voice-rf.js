/*
 * routefly 연결(2026-12-11 홍TV님 "clipfly 를 참조해서 동일하게 소스 동기화 해줘"):
 * 목소리 만들기 화면은 clipfly 의 js/voice-core.js · js/voice-page.js · css/voice.css · js/theme.js 를 글자 하나까지 그대로 씀(VoiceClipflySyncTest 가 clipfly 와 같은지 봄 - 고칠 때는 clipfly 에서 고치고 여기로 베낌).
 * 다른 것은 서버뿐 - voice-page.js 는 window.VoiceApi 가 있으면 그것으로 서버를 부름(clipfly 설치 프로그램과 같은 길). 여기서 routefly 운영자 서버(/check/voice, 운영자 쿠키)로 이어 줌.
 *   me()     - 운영자 쿠키로 이 화면이 열렸으니 늘 됨(쿠키가 없으면 서버가 화면부터 404)
 *   voices() - GET voice?list=1 → { voices, usage: { used: 이번 달 글자, limit: 한 달 상한(voice.monthMax) } }
 *   tts()    - POST voice { text, voice, rate } → { ok, status, error, wav(ArrayBuffer), billed(서버가 센 글자 X-Billed-Chars) }
 *   cost()   - 만들기 전 "이번 작업" 전체 어림 - 서버 셈(VoiceServlet.billed)과 같은 voice-core.js billedGuess(clipfly 서버는 글 길이라 clipfly 에는 없음)
 */
(function () {
  'use strict';
  window.VoiceApi = {
    me: function () { return Promise.resolve({ ok: true, loginId: 'routefly 운영자' }); },
    voices: function () {
      return fetch('voice?list=1', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (j) {
        return j.error ? { error: j.error } : { voices: j.voices || [], usage: { used: j.monthChars || 0, limit: j.monthMax || 0 } };
      });
    },
    tts: function (text, voice, rate) {
      return fetch('voice', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: text, voice: voice, rate: rate }) })
        .then(function (r) {
          if (r.ok) return r.arrayBuffer().then(function (b) { return { ok: true, status: r.status, wav: b, billed: +r.headers.get('X-Billed-Chars') || 0 }; });
          return r.json().then(function (j) { return { ok: false, status: r.status, error: j.error }; }, function () { return { ok: false, status: r.status }; });
        });
    },
    // Google 목소리(…-Chirp3-HD-…, 2026-12-23 PC-225)는 서버가 보낸 글 글자 수로 셈 - 그 밖(Azure)은 SSML 셈
    cost: function (text, voice, rate) { return /-Chirp3-HD-/.test(String(voice || '')) ? Array.from(String(text || '').trim()).length : window.VC.billedGuess(text, voice, rate); },
  };
})();
