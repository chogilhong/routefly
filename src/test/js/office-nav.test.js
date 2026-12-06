/*
 * 사무실 · 방 사이 "뒤로"(2026-11-02 홍TV님: 사무실 → 열기 → ‹ 사무실 → ‹ 뒤로 → 방 … 이 끝없이 돌았음).
 * party-kit 의 officeNav 를 진짜로 돌리고, 가짜 브라우저 기록(쌓기 · 바꾸기 · 뒤로)으로 그 순서를 따라가 봄.
 * PartyOfficeBackTest 가 부름(node 가 없으면 건너뜀). 사용: node src/test/js/office-nav.test.js
 */
"use strict";
var fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
var web = path.join(__dirname, "../../main/webapp");
var KIT = fs.readFileSync(path.join(web, "js/party-kit.js"), "utf8");
var win = { location: { pathname: "/routefly/party.html", search: "" } };
vm.runInNewContext(KIT, { window: win, location: win.location, sessionStorage: { getItem: function () { return null; } }, localStorage: { getItem: function () { return null; } } });
var nav = win.RFParty.officeNav, O = "https://routefly.kr", n = 0;
function eq(name, a, b) { assert.deepStrictEqual(a, b, name); n++; }

// 2026-12-06 홍TV님 "그렇게 해" - 사무실의 ‹ 뒤로 · 방의 ‹ 뒤로 는 뺌(공통 메뉴 탭), 방의 ‹ 사무실 만 남음
eq("방 ‹ 사무실: 앞이 사무실이면 뒤로", nav(O + "/routefly/party-office.html", O, 3), "back");
eq("방 ‹ 사무실: 앞이 사무실(?lang=en)", nav(O + "/routefly/party-office.html?lang=en", O, 3), "back");
eq("방 ‹ 사무실: 새로 고침 등 앞이 없으면 바꾸기", nav("", O, 1), "replace");
eq("방 ‹ 사무실: 다른 곳에서 왔으면 바꾸기", nav(O + "/routefly/m/", O, 4), "replace");
eq("방 ‹ 사무실: 남의 사이트", nav("https://evil.example/routefly/party-office.html", O, 4), "replace");

// 가짜 브라우저 기록으로 그 순서 - 사무실 → 열기(방) → ‹ 사무실 → 사무실, 방 기록이 남지 않아 폰 뒤로 가기가 방으로 돌아오지 않음
function browser() {
    var st = [], i = -1;
    function go(url, ref, replace) { var e = { url: url, ref: ref }; if (replace) st[i] = e; else { st = st.slice(0, i + 1); st.push(e); i++; } }
    return {
        open: function (url) { go(url, i >= 0 ? st[i].url : "", false); },
        replace: function (url) { go(url, st[i].url, true); },
        back: function () { i--; },
        cur: function () { return st[i]; },
        len: function () { return st.length; },
        all: function () { return st.slice(0, i + 1).map(function (e) { return e.url.replace(O + "/routefly/", ""); }); }
    };
}
function roomBack(b) { if (nav(b.cur().ref, O, b.len()) === "back") b.back(); else b.replace(O + "/routefly/party-office.html"); }

var b = browser();
b.open(O + "/routefly/m/");
b.open(O + "/routefly/party-office.html");
b.open(O + "/routefly/party.html");            // 열기 → 방
roomBack(b);
eq("‹ 사무실 → 사무실, 앞은 코스 모음(방 기록 없음)", b.all(), ["m/", "party-office.html"]);

var c = browser();                              // 카톡 링크로 방을 연 탭(사무실 자리)
c.open(O + "/routefly/party.html");
roomBack(c);
eq("앞이 없으면 방 기록을 사무실로 바꿈(쌓지 않음)", c.all(), ["party-office.html"]);

console.log("OK " + n);
