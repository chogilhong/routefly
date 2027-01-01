/*
 * 공통 메뉴 js/nav.js 순수 함수(2026-12-06 홍TV님 "1, A 로") - NavMenuTest 가 node 로 돌림.
 * 밝힐 탭(activeTab) · 탭 5칸(tabs - 2026-12-06 100대 명산 대신 산악회) · 더보기 묶음(moreGroups - 운영자 기기만 운영자 묶음).
 */
"use strict";
var assert = require("assert"), path = require("path");
var N = require(path.join(__dirname, "../../main/webapp/js/nav.js"));

// 밝힐 탭(2026-12-06 홍TV님 "100대 명산 빼고 더보기 바로 왼쪽에 산악회" - 산 페이지도 코스 찾기)
assert.strictEqual(N.activeTab("/routefly/m/", ""), "find", "코스 모음 = 코스 찾기");
assert.strictEqual(N.activeTab("/routefly/m/%EC%84%A4%EC%95%85%EC%82%B0", ""), "find", "산 페이지 = 코스 찾기");
assert.strictEqual(N.activeTab("/routefly/en/m/seoraksan", ""), "find", "영어 산 페이지");
assert.strictEqual(N.activeTab("/routefly/en/m/", ""), "find", "영어 산 모음");
assert.strictEqual(N.activeTab("/routefly/c/kmf-9900000003-14", ""), "find", "코스 페이지 = 코스 찾기");
assert.strictEqual(N.activeTab("/routefly/hike.html", ""), "hike");
assert.strictEqual(N.activeTab("/routefly/hike.html", "#rec"), "rec", "따라가기 #rec = 내 기록");
assert.strictEqual(N.activeTab("/routefly/trip.html", "", "?rec=1700000000000%7Cc1"), "rec", "내 기록에서 연 기록 보기 = 내 기록");
assert.strictEqual(N.activeTab("/routefly/trip.html", "", ""), "", "더보기 📂 GPX 열기 · 기록 보기는 탭을 밝히지 않음(2026-12-06)");
assert.strictEqual(N.activeTab("/routefly/trip.html", "", "?c=frst-1&title=x"), "", "코스 기록 보기도 밝히지 않음");
assert.strictEqual(N.activeTab("/routefly/series.html", ""), "rec", "🏅 도장 · 완주 화면 = 내 기록(2026-12-06)");
assert.strictEqual(N.activeTab("/routefly/tools.html", ""), "", "별거별거는 탭 없음(더보기)");
assert.strictEqual(N.activeTab("/routefly/m/a/b", ""), "", "m/ 아래 두 칸은 산 페이지 아님");
assert.strictEqual(N.activeTab("/routefly/party.html", ""), "party", "산악회 방");
assert.strictEqual(N.activeTab("/routefly/party-office.html", ""), "party", "회사 사무실");
assert.strictEqual(N.activeTab("/routefly/party-guide-en.html", ""), "party", "인솔자 사용법(영어)");
assert.strictEqual(N.activeTab(null, null), "");
// 위 줄 ‹ 갈 곳(전 화면이 우리 화면이 아닐 때, 2026-12-07)
assert.strictEqual(N.backHref("/routefly/m/%EA%B0%80%EB%A6%AC%EC%82%B0"), "./", "산 페이지 → 코스 모음");
assert.strictEqual(N.backHref("/routefly/en/m/garisan"), "./", "영어 산 페이지");
assert.strictEqual(N.backHref("/routefly/c/frst-1"), "../m/", "코스 페이지 → 코스 모음");
assert.strictEqual(N.backHref("/routefly/tide/x1"), "../tidefly.html", "출조 포인트 → 출조");
assert.strictEqual(N.backHref("/routefly/news/"), "../m/", "소식 → 코스 모음");
assert.strictEqual(N.backHref("/routefly/en/news/"), "../m/", "영어 소식 → 영어 코스 모음");
assert.strictEqual(N.backHref("/routefly/m/"), null, "코스 모음은 첫 화면 - 단추 없음");
assert.strictEqual(N.backHref("/routefly/series.html"), null);
// 지도 화면(메뉴만큼 줄인 고정 칸) - 따라가기는 아님(코스 목록일 때만 메뉴, 지도면 숨김)
assert.deepStrictEqual(["index", "park", "route", "studio", "trip", "record", "hike", "party", "tools"].map(function (f) { return N.mapPage("/routefly/" + f + ".html"); }),
    [true, true, true, true, true, true, false, false, false]);

// 탭 5칸 - 순서 · 주소(산악회는 더보기 바로 왼쪽)
assert.deepStrictEqual(N.tabs(false).map(function (t) { return t[0] + "=" + t[3]; }),
    ["find=m/", "hike=hike.html", "rec=hike.html#rec", "party=party.html", "more="]);
assert.deepStrictEqual(N.tabs(false).map(function (t) { return t[1]; }), ["코스 찾기", "따라가기", "내 기록", "산악회", "더보기"]);
assert.deepStrictEqual(N.tabs(true).map(function (t) { return t[3]; }), ["en/m/", "hike.html?lang=en", "hike.html?lang=en#rec", "party.html?lang=en", ""]);

// 더보기 - 지금 있는 화면이 모두(시안 "화면 빠짐 확인", 2026-12-06), 운영자 묶음은 운영자 기기만
var all = function (gs) { var o = []; gs.forEach(function (g) { g[2].forEach(function (it) { o.push(it[2]); }); }); return o; };
var guest = all(N.moreGroups(false, false));
["trip.html", "party-office.html", "tidefly.html", "dronefly.html", "tools.html", "anbu.html", "games.html",
 "feedback.html", "about.html", "terms.html", "privacy.html", "lbs-terms.html"].forEach(function (u) { assert.ok(guest.indexOf(u) >= 0, "더보기에 " + u); });
assert.deepStrictEqual(N.moreGroups(false, false).map(function (g) { return g[0]; }), ["기록", "함께", "바다 · 하늘", "생활", "안내"]);
["m/?open=peaks", "park.html", "series.html", "party-guide.html"].forEach(function (u) { assert.ok(guest.indexOf(u) < 0, "더보기에서 뺌(2026-12-06 홍TV님 \"빼줘\") " + u); });
assert.ok(guest.indexOf("m/#vids") < 0, "사용자 매뉴얼 영상은 더보기에서 뺌(2026-12-06 홍TV님 \"여기서 빼줘\") - 코스 모음 #vids 칸에 그대로");
assert.ok(guest.indexOf("party.html") < 0, "산악회 방은 탭에 있어 더보기에 또 두지 않음");
assert.ok(all(N.moreGroups(true, false)).indexOf("en/m/?open=peaks") < 0, "영어도 100대 명산 뺌");
assert.ok(guest.indexOf("studio.html") < 0 && guest.indexOf("stats") < 0, "손님은 운영자 묶음 없음");
assert.deepStrictEqual(N.moreGroups(false, true, true).pop()[2].map(function (it) { return it[2]; }), ["studio.html", "stats?login=1", "stats?login=1&to=voice"]);
assert.deepStrictEqual(N.moreGroups(false, true, false).pop()[2].map(function (it) { return it[2]; }), ["studio.html", "stats?login=1"], "목소리 만들기는 PC 에서만(앱 · 폰 폭은 뺌, 2026-12-06 홍TV님)");
assert.ok(all(N.moreGroups(true, false)).indexOf("about-en.html") >= 0 && all(N.moreGroups(true, false)).indexOf("tools.html?lang=en") >= 0, "영어 화면은 영어 주소");
// 위 줄 글자 단추 · EN / 한 주소(2026-12-06 위 줄 통일)
assert.deepStrictEqual([1, 1.2, 1.4].map(function (v) { return N.textLabel(v, false); }), ["가", "가+", "가++"]);
assert.strictEqual(N.textLabel(1.4, true), "A++");
assert.strictEqual(N.langHref("about-en.html", "/r/about.html", "", "", false), "about-en.html", "짝 문서");
assert.strictEqual(N.langHref("query", "/r/tools.html", "?lang=en&open=t-x", "#a", true), "/r/tools.html?open=t-x&lang=ko#a", "같은 화면 ?lang= 만 바꿈");
assert.strictEqual(N.langHref("query", "/r/feedback.html", "", "", false), "/r/feedback.html?lang=en");
console.log("OK nav");
