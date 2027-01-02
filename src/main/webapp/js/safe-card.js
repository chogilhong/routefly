/* safe-card { - 산행 안전 카드 한 벌(2027-01-02 홍TV님 "세 곳 한꺼번에"). AI 창구 hiking_safety 답 글 → 카드(맨 위 판단 띠 · 칸 · 시간대별 표 · 갖고 갈 것).
   쓰는 곳: 코스 모음 💬 물어보기(js/mountain.js) · AI 창구 카드(src/main/resources/mcp/safety-card.html 에 이 조각을 그대로 - SafeCardSyncTest 가 견줌, 고칠 때는 여기 먼저 고치고 복사).
   글은 textContent 로만(받은 글을 HTML 로 넣지 않음). 모양은 산 페이지 🕒 칸(NowBlock · SafeCard.html)과 같은 class(css/mountain.css 의 safe-card 조각). */
(function (root) {
  "use strict";
  var CLS = [[/^기상특보/, "scBan"], [/^전국 특보/, "t-map"], [/통제/, "t-close bad"], [/^레이더 비/, "t-rain"], [/^산불위험/, "t-fire"], [/^자외선/, "t-uv"], [/^가까운 응급실/, "t-er t-wide"]];
  var LABEL = { "레이더 비(15km 안 관측 지점)": "레이더 비", "산불위험(산림청)": "산불위험", "자외선 지수(하루 가장 높을 때)": "자외선", "가까운 응급실(직선 거리)": "가까운 응급실" };

  // 순수 함수 - 답 글 → { title, rows:[{label, val, subs[]}], page, note }
  function parse(text) {
    var out = { title: null, rows: [], page: null, note: null }, cur = null;
    String(text || "").split("\n").forEach(function (ln) {
      if (!ln.trim() || /^출처: 루트플라이/.test(ln)) return;
      var m;
      if ((m = /^산 페이지: (https:\/\/\S+)/.exec(ln))) { out.page = m[1]; return; }
      if ((m = /^- ([^:]+): ?(.*)$/.exec(ln))) { cur = { label: m[1], val: m[2], subs: [] }; out.rows.push(cur); return; }
      if (/^- /.test(ln)) { cur = { label: "", val: ln.slice(2), subs: [] }; out.rows.push(cur); return; }
      if (/^\s+\S/.test(ln) && cur) { cur.subs.push(ln.trim()); return; }
      if (!out.title) { out.title = ln.split(" - ")[0]; return; }
      out.note = (out.note ? out.note + " " : "") + ln.trim();
    });
    return out;
  }

  // 순수 함수 - 시간대별 한 줄 "01-02(토) 15시: 맑음 · -7°C(체감 -15°C) · 바람 8.6m/s · 강수확률 0%" → [시각, 하늘, 기온(체감), 바람, 강수확률]
  function hourCells(s) {
    var i = s.indexOf(": "), c = ["", "", "", "", ""];
    if (i < 0) return null;
    c[0] = s.slice(0, i).replace(/^\d{2}-\d{2}\((.)\)/, "$1").trim();
    s.slice(i + 2).split(" · ").forEach(function (p) {
      if (/°C/.test(p)) c[2] = p;
      else if (/^바람 /.test(p)) c[3] = p.slice(3);
      else if (/^강수확률 /.test(p)) c[4] = p.slice(5);
      else c[1] = p;
    });
    return c;
  }

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  // 글 속 https 주소를 링크로 - opt.link(url) 가 있으면 단추(AI 앱에 열어 달라고), 없으면 새 창 링크
  function withLinks(parent, s, opt) {
    var re = /https:\/\/[^\s)]+/g, last = 0, m;
    while ((m = re.exec(s))) {
      if (m.index > last) parent.appendChild(document.createTextNode(s.slice(last, m.index)));
      var name = /weather\.go\.kr/.test(m[0]) ? "기상청 특보 화면" : /knps\.or\.kr/.test(m[0]) ? "국립공원공단 통제 공지" : /jeju\.go\.kr/.test(m[0]) ? "한라산국립공원 누리집" : "열기", a;
      if (opt && opt.link) { a = el("button", "lk", name); a.type = "button"; (function (u) { a.onclick = function () { opt.link(u); }; })(m[0]); }
      else { a = el("a", null, name); a.href = m[0]; a.target = "_blank"; a.rel = "noopener"; }
      parent.appendChild(a);
      last = m.index + m[0].length;
    }
    if (last < s.length) parent.appendChild(document.createTextNode(s.slice(last)));
  }

  // 답 글 → 카드 DOM(칸이 하나도 없으면 null). opt.link(url) - 링크 열기(AI 앱 카드), opt.gearKey - 갖고 갈 것 체크를 이 기기에 남길 열쇠(없으면 남기지 않음)
  function build(text, opt) {
    var d = parse(text), box = el("div", "scCard"), ul = el("ul", "wl sc"), table = null, gear = null;
    if (!d.rows.length) return null;
    d.rows.forEach(function (r) {
      if (/^정상 시간대별 날씨/.test(r.label)) {
        table = el("table", "scHours");
        var cap = el("caption", null, "정상 시간대별 날씨");
        if (r.val) cap.appendChild(el("small", null, " " + r.val));
        table.appendChild(cap);
        var hr = el("tr");
        ["시각", "하늘", "기온(체감)", "바람", "강수확률"].forEach(function (h) { hr.appendChild(el("th", null, h)); });
        table.appendChild(hr);
        r.subs.forEach(function (s) {
          var c = hourCells(s);
          if (!c) return;
          var tr = el("tr");
          c.forEach(function (v, k) {
            var m = k === 2 && /^(.+?°C)\(체감 (.+)\)$/.exec(v), td = el("td", null, m ? m[1] : v);   // 기온(체감)은 산 페이지 표처럼 체감을 작게
            if (m) td.appendChild(el("small", null, "(" + m[2] + ")"));
            tr.appendChild(td);
          });
          table.appendChild(tr);
        });
        return;
      }
      if (/^갖고 갈 것/.test(r.label)) {
        gear = el("div", "scGear");
        gear.appendChild(el("b", null, "🎒 갖고 갈 것"));
        var gl = el("ul");
        r.subs.forEach(function (s) {
          var i = s.indexOf(" - "), li = el("li"), lb = el("label"), cb = el("input");
          cb.type = "checkbox";
          var sp = el("span", null, i < 0 ? s : s.slice(0, i));
          lb.appendChild(cb);
          if (i >= 0) sp.appendChild(el("small", null, " - " + s.slice(i + 3)));
          lb.appendChild(sp);
          li.appendChild(lb);
          gl.appendChild(li);
        });
        gear.appendChild(gl);
        return;
      }
      var cls = "", i;
      for (i = 0; i < CLS.length; i++) if (CLS[i][0].test(r.label)) { cls = CLS[i][1]; break; }
      if (cls === "scBan") cls += /^⚠/.test(r.val) ? " bad" : /확인하지 못함/.test(r.val) ? " unk" : " ok";
      else if (/^⚠/.test(r.val)) cls += " bad";
      var li = el("li", cls || "t-wide"), sp = el("span");
      if (r.label) sp.appendChild(el("b", null, (LABEL[r.label] || r.label) + " "));
      withLinks(sp, r.val, opt);
      r.subs.forEach(function (s) { var sub = el("small", "scSub"); withLinks(sub, s, opt); sp.appendChild(sub); });
      li.appendChild(sp);
      ul.appendChild(li);
    });
    box.appendChild(ul);
    if (table) { var w = el("div", "scWrap"); w.appendChild(table); box.appendChild(w); }
    if (gear) { box.appendChild(gear); if (opt && opt.gearKey) keepGear(gear, opt.gearKey); }
    return { el: box, title: d.title, page: d.page };
  }

  // 갖고 갈 것 체크를 이 기기 안에만(localStorage, 그날만 - 날이 바뀌면 새로). 산 페이지 🕒 칸(5분마다 새 글)도 같은 것을 씀
  function keepGear(gear, key) {
    var d = new Date(), k = "rf-gear-" + key + "-" + d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(), on = [];   // 이 기기 날짜(PC-450: 세계 표준시라 아침 9시에 지워졌음)
    try { on = JSON.parse(localStorage.getItem(k) || "[]"); } catch (e) { on = []; }
    [].forEach.call(gear.querySelectorAll("label"), function (lb) {
      var cb = lb.querySelector("input"), sp = lb.querySelector("span"), name = (sp && sp.firstChild ? sp.firstChild.textContent : lb.textContent).trim();
      cb.checked = on.indexOf(name) >= 0;
      cb.addEventListener("change", function () {
        var i = on.indexOf(name);
        if (cb.checked && i < 0) on.push(name);
        if (!cb.checked && i >= 0) on.splice(i, 1);
        try { localStorage.setItem(k, JSON.stringify(on)); } catch (e) { /* 막힘 - 이번 화면만 */ }
      });
    });
  }

  root.RFSafeCard = { parse: parse, hourCells: hourCells, build: build, keepGear: keepGear };
})(typeof window !== "undefined" ? window : this);
/* } safe-card */
