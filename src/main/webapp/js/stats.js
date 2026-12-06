/* 통계 화면 - 주소의 ? 뒤(?login=1 등)를 지움(새로 고침 · 화면 공유가 깔끔하게). 열쇠는 POST 로만 받음(점검 17차 S5) */
(function () {
    // 열쇠 칸에서 POST 로 연 화면도 늘 바꿈 - 5분마다 새로 고침(location.reload)이 POST 를 다시 보내려 "양식 다시 제출" 을 묻지 않게(점검 17차 S5)
    if (history.replaceState) history.replaceState(null, "", location.pathname + location.hash);
    // 이 기기는 운영자 기기일 수 있음 - 화면(RF.ownerDevice)이 이 표시가 있을 때만 서버에 물음(점검 16차 K4). 비밀이 아니고 판정은 서버가 함
    try { localStorage.setItem("rf-own-hint", "1"); } catch (e) { /* 저장소를 못 쓰면 GPX 편집 고리가 안 보일 뿐 */ }
    // 접는 칸은 하나만 펴짐(2026-10-22 홍TV님) - details name="st" 를 모르는 옛 브라우저용
    var all = document.querySelectorAll('details[name="st"]');
    Array.prototype.forEach.call(all, function (d) {
        d.addEventListener("toggle", function () {
            if (!d.open) return;
            Array.prototype.forEach.call(all, function (o) { if (o !== d && o.open) o.open = false; });
        });
    });
    // 5분마다 저절로 새로(2026-10-29 홍TV님) - 화면을 안 볼 때는 쉬고, 다시 보면 5분 넘었을 때 바로
    var loaded = Date.now(), EVERY = 5 * 60000;
    function again() { if (!document.hidden && Date.now() - loaded >= EVERY) location.reload(); }
    setInterval(again, 30000);
    document.addEventListener("visibilitychange", again);
})();
