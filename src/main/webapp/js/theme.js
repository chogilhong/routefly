/**
 * 밝은 · 어두운 화면 바꾸기(2026-12-02 홍TV님 "웹, 설치프로그램 모두 별, 달을 달아줘") - 웹 src/main/webapp/js/theme.js 와 글자 하나까지 같음(테스트).
 * <head> 에서 읽어 그리기 전에 html[data-theme] 를 둠(처음은 어두운 화면). [data-theme-btn] 단추가 ☀ / 🌙 - 누르면 바꾸고 기억(localStorage).
 * 목소리 만들기 화면은 위 줄(이름 옆)에 단추 - 프로그램 안 칸(iframe)에서는 단추를 숨기고 바깥 화면을 따라감(storage 알림).
 */
(function () {
  var KEY = 'clipfly.theme', root = document.documentElement;
  function read() { try { return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark'; } catch (e) { return 'dark'; } }
  function paint(btn) {
    var light = root.dataset.theme === 'light';
    btn.textContent = light ? '🌙' : '☀';
    btn.title = light ? '어두운 화면으로' : '밝은 화면으로';
    btn.setAttribute('aria-label', btn.title);
  }
  function apply(t) {
    root.dataset.theme = t;
    [].forEach.call(document.querySelectorAll('[data-theme-btn]'), paint);
  }
  function toggle() {
    var t = root.dataset.theme === 'light' ? 'dark' : 'light';
    try { localStorage.setItem(KEY, t); } catch (e) { /* 기억 못 해도 이번 화면은 바꿈 */ }
    apply(t);
  }
  apply(read());
  window.addEventListener('storage', function (e) { if (e.key === KEY) apply(read()); });
  document.addEventListener('DOMContentLoaded', function () {
    var inner = window.top !== window;   // 프로그램 안 칸(iframe) - 단추는 바깥 위 줄에만
    [].forEach.call(document.querySelectorAll('[data-theme-btn]'), function (b) { if (inner) { b.hidden = true; return; } b.addEventListener('click', toggle); paint(b); });
  });
})();
