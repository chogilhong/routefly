/*
 * 점검 15 · 16차 서버 쪽 화면 조각(2026-11-29) - 산악회 방 · 사무실 판번호(rev)가 같을 때 지난 답에 흐른 초를 더하는 ticked(15차 D1 · D12).
 * Checkup16ServerTest 가 부름(node 가 없으면 건너뜀). 사용: node src/test/js/checkup16-server.test.js
 */
"use strict";
var fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
var web = path.join(__dirname, "../../main/webapp");
function read(f) { return fs.readFileSync(path.join(web, f), "utf8").replace(/\r\n/g, "\n"); }
var n = 0;
function eq(name, a, b) { assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b, name); n++; }
function fn(js, name) {
    var m = new RegExp("\\n    function " + name + "\\([^)]*\\) \\{[\\s\\S]*?\\n    \\}\\n").exec(js);
    assert(m, name + " 를 찾지 못함");
    return m[0];
}
// 방(party.js) - 회원 ago · seen 에 흐른 초, now 바꿈, 지난 답은 그대로
var ctx = {};
vm.runInNewContext(fn(read("js/party.js"), "ticked") + " this.t = ticked;", ctx);
var room = { code: "AB", now: 100000, rev: "W/\"x\"", members: [{ id: 1, ago: 5, seen: 2 }, { id: 2 }] };
eq("방 - 12초 뒤", ctx.t(room, 112000), { code: "AB", now: 112000, rev: "W/\"x\"", members: [{ id: 1, ago: 17, seen: 14 }, { id: 2 }] });
eq("지난 답은 그대로", room.members[0].ago, 5);
// 사무실(party-office.js) - 방 lastAgo
var ctx2 = {};
vm.runInNewContext(fn(read("js/party-office.js"), "ticked") + " this.t = ticked;", ctx2);
eq("사무실 - 60초 뒤", ctx2.t({ now: 0, key: "k", rooms: [{ code: "A", lastAgo: 30 }, { code: "B" }] }, 60000), { now: 60000, key: "k", rooms: [{ code: "A", lastAgo: 90 }, { code: "B" }] });
console.log("OK checkup16-server.test.js " + n + "개");
