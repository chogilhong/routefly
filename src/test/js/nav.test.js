/*
 * 공통 메뉴 js/nav.js 순수 함수(2026-12-06 홍TV님 "1, A 로") - NavMenuTest 가 node 로 돌림.
 * 밝힐 탭(activeTab) · 탭 5칸(tabs) · 더보기 묶음(moreGroups - 운영자 기기만 운영자 묶음).
 */
"use strict";
var assert = require("assert"), path = require("path");
var N = require(path.join(__dirname, "../../main/webapp/js/nav.js"));

// 밝힐 탭
assert.strictEqual(N.activeTab("/routefly/m/", "", ""), "find", "코스 모음 = 코스 찾기");
assert.strictEqual(N.activeTab("/routefly/m/", "?open=peaks", ""), "peaks", "100대 명산 펼침");
assert.strictEqual(N.activeTab("/routefly/m/%EC%84%A4%EC%95%85%EC%82%B0", "", ""), "peaks", "산 페이지 = 100대 명산");
assert.strictEqual(N.activeTab("/routefly/en/m/seoraksan", "", ""), "peaks", "영어 산 페이지");
assert.strictEqual(N.activeTab("/routefly/en/m/", "", ""), "find", "영어 산 모음");
assert.strictEqual(N.activeTab("/routefly/c/kmf-9900000003-14", "", ""), "find", "코스 페이지 = 코스 찾기");
assert.strictEqual(N.activeTab("/routefly/hike.html", "?lang=ko", ""), "hike");
assert.strictEqual(N.activeTab("/routefly/hike.html", "", "#rec"), "rec", "따라가기 #rec = 내 기록");
assert.strictEqual(N.activeTab("/routefly/trip.html", "", ""), "rec", "기록 보기 = 내 기록");
assert.strictEqual(N.activeTab("/routefly/tools.html", "", ""), "", "별거별거는 탭 없음(더보기)");
assert.strictEqual(N.activeTab(null, null, null), "");

// 탭 5칸 - 순서 · 주소
assert.deepStrictEqual(N.tabs(false).map(function (t) { return t[0] + "=" + t[3]; }),
    ["find=m/", "peaks=m/?open=peaks", "hike=hike.html", "rec=hike.html#rec", "more="]);
assert.deepStrictEqual(N.tabs(false).map(function (t) { return t[1]; }), ["코스 찾기", "100대 명산", "따라가기", "내 기록", "더보기"]);
assert.deepStrictEqual(N.tabs(true).map(function (t) { return t[3]; }), ["en/m/", "en/m/?open=peaks", "hike.html?lang=en", "hike.html?lang=en#rec", ""]);

// 더보기 - 지금 있는 화면이 모두(시안 "화면 빠짐 확인", 2026-12-06), 운영자 묶음은 운영자 기기만
var all = function (gs) { var o = []; gs.forEach(function (g) { g[2].forEach(function (it) { o.push(it[2]); }); }); return o; };
var guest = all(N.moreGroups(false, false));
["park.html", "trip.html", "series.html", "party.html", "party-office.html", "party-guide.html", "tidefly.html", "dronefly.html", "tools.html", "anbu.html", "games.html",
 "m/#vids", "feedback.html", "about.html", "terms.html", "privacy.html", "lbs-terms.html"].forEach(function (u) { assert.ok(guest.indexOf(u) >= 0, "더보기에 " + u); });
assert.deepStrictEqual(N.moreGroups(false, false).map(function (g) { return g[0]; }), ["지도 · 코스", "함께", "바다 · 하늘", "생활", "안내"]);
assert.ok(guest.indexOf("studio.html") < 0 && guest.indexOf("stats") < 0, "손님은 운영자 묶음 없음");
assert.deepStrictEqual(N.moreGroups(false, true).pop()[2].map(function (it) { return it[2]; }), ["studio.html", "stats", "check/voice"]);
assert.ok(all(N.moreGroups(true, false)).indexOf("about-en.html") >= 0 && all(N.moreGroups(true, false)).indexOf("tools.html?lang=en") >= 0, "영어 화면은 영어 주소");
console.log("OK nav");
