/* 타이드플라이 - 고른 화면 모드 · 글자 크기를 그리기 전에(깜박임 없이). routefly 는 화면 안 스크립트를 막아(SecurityFilter CSP) 따로 파일로 */
// 고른 화면 모드 · 글자 크기를 그리기 전에(깜박임 없이) - 저장이 막힌 브라우저는 기본값
  // 2026-12-06 홍TV님 "다른 화면과 같이 기억" - 모드는 rf-theme, 글자 크기는 rf-text(1 · 1.2 · 1.4 = 보통 · 크게 · 아주 크게)를 다른 화면과 같이 씀.
  // 예전 이 화면만의 tf-theme · tf-size 는 새 값을 한 번도 안 고른 기기에서만 읽음
  try { var t = localStorage.getItem('rf-theme') || localStorage.getItem('tf-theme'), rz = localStorage.getItem('rf-text'),
            z = rz ? (rz === '1.4' ? 'xl' : rz === '1.2' ? 'l' : 'm') : localStorage.getItem('tf-size');
        document.documentElement.setAttribute('data-theme', t === 'light' ? 'light' : 'dark');   // 기본은 다크(2026-11-15 홍TV님) - 밝은 모드를 고른 때만 밝게
        if (z === 'l' || z === 'xl') document.documentElement.setAttribute('data-size', z); } catch (e) { document.documentElement.setAttribute('data-theme', 'dark'); }
