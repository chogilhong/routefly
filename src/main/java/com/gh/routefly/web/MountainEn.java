package com.gh.routefly.web;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

/**
 * 영어 산 페이지(외국인 등산객 - 2026-10-15 홍TV님). {@code /en/m/} (100대 명산 목록) · {@code /en/m/seoraksan}.
 * MountainServlet 이 /en/m/* 도 받아 여기 순수 함수로 그립니다. 산 · 코스 이름은 {@link Roman} 로마자 + 한글(현지 표지판과 맞춰 보게).
 * 날씨 · 일출 · 일몰은 js/mountain-en.js. 앱 화면(3D · 따라가기)은 한국어 그대로.
 */
final class MountainEn {

    private MountainEn() {
    }

    /** /en/m/ 아래는 두 단계 - 앱 뿌리로 가는 상대 주소. */
    static final String REL = "../..";

    /**
     * 코스 이름에서 영어로 옮길 낱말(긴 것 먼저) - 나머지 한글은 로마자. 땅이름(봉 · 재 …)은 로마자 그대로.
     * course-kit.js EN_WORDS 와 같은 목록 · 차례(2026-11-07 전체 점검: 화면 쪽만 위험 · 시설 낱말이 늘어 같은 코스가 /en/m/ 과 따라가기에서 다르게 나왔음 -
     * MountainEnTest 가 두 목록이 같은지 봄). 앞에 빈칸이 붙은 값(" bike path")도 그대로 - 빈칸은 끝에서 하나로.
     */
    static final String[][] WORDS = {
        {"남동쪽", "southeast"}, {"남서쪽", "southwest"}, {"북동쪽", "northeast"}, {"북서쪽", "northwest"}, {"동쪽", "east"}, {"서쪽", "west"}, {"남쪽", "south"},
        {"북쪽", "north"}, {"들머리", "trailhead"}, {"날머리", "trail end"}, {"국립공원", "National Park"}, {"국림공원", "National Park"}, {"화장실", "restroom"},
        {"탐방지원센터", "visitor center"}, {"탐방안내소", "visitor center"}, {"공원지킴터", "ranger post"}, {"매표소", "ticket booth"}, {"주차장", "parking"},
        {"대피소", "shelter"}, {"휴게소", "rest area"}, {"삼거리", "junction"}, {"사거리", "crossroads"}, {"갈림길", "junction"}, {"탐방로", "trail"},
        {"등산로", "trail"}, {"입구", "entrance"}, {"정상", "summit"}, {"코스", "course"}, {"구간", "section"}, {"순환", "loop"}, {"왕복", "round trip"},
        {"분소", "office"}, {"급경사", "steep slope"}, {"낙석", "falling rocks"}, {"추락", "fall"}, {"미끄럼", "slippery"}, {"실족", "slip"}, {"주의", "caution"},
        {"위험", "danger"}, {"조망점", "viewpoint"}, {"전망대", "observatory"}, {"약수터", "spring"}, {"샘터", "spring"}, {"쉼터", "rest spot"}, {"헬기장", "helipad"},
        {"구급함", "first-aid box"}, {"정류장", "bus stop"}, {"자전거길", " bike path"}, {"관광안내소", " tourist info center"}, {"해수욕장", " beach"},
        {"계곡", " valley"}, {"아래", " below"}};

    /** 순수 함수 - 코스 이름 영어로: 정해진 낱말은 영어, 나머지는 로마자("오색탐방지원센터 - 대청봉" → "Osaek visitor center - Daecheongbong"). */
    static String courseName(String ko) {
        if (ko == null) return "";
        // 붙어 쓴 산 이름 + 봉우리 · 절 · 고개는 띄움("설악산대청봉" → "Seoraksan Daecheongbong" - 2026-10-17 PC: 긴 로마자 한 낱말). "남한산성" 은 그대로
        String s = ko.replaceAll("([가-힣]+산)([가-힣]{1,4}(?:봉|대|령|재|사|암|폭포|계곡))(?![가-힣])", "$1 $2");
        s = s.replaceAll("(^|\\s)위(?=\\s|\\d|$)", "$1above");   // 따로 쓴 '위'만("갈림길 위 250m") - course-kit.js enName 과 같음
        for (String[] w : WORDS) s = s.replace(w[0], " " + w[1] + " ");
        return Roman.of(s).replaceAll("([a-z])(\\d)", "$1 $2").replaceAll("\\s+", " ").replaceAll(" ([)\\],])", "$1").replaceAll("([(\\[]) ", "$1").trim();
    }

    /** 순수 함수 - 정상 이름: 산 이름이 앞에 붙어 있으면 띄움("북한산백운대" → "Bukhansan Baegundae"). */
    static String summitName(String summit, String mountain) {
        if (summit == null) return null;
        if (mountain != null && summit.startsWith(mountain) && summit.length() > mountain.length() && summit.charAt(mountain.length()) != ' ')
            summit = mountain + " " + summit.substring(mountain.length());
        return Roman.of(summit);
    }

    /** 순수 함수 - 산 영어 이름("백운산(광양)" → "Baegunsan (Gwangyang)"). */
    static String name(JsonObject peak) {
        return Roman.of(id(peak)).replace("(", " (");
    }

    static String id(JsonObject peak) {
        return str(peak, "id") != null ? str(peak, "id") : str(peak, "name");
    }

    /** 순수 함수 - 주소 이름으로 산 찾기(로마자 slug, 한글 id 도 받음). 없으면 null. */
    static JsonObject find(JsonArray peaks, String key) {
        String k = key.toLowerCase(Locale.ROOT);
        for (JsonElement e : peaks) {
            JsonObject o = e.getAsJsonObject();
            if (k.equals(Roman.slug(id(o))) || key.equals(id(o))) return o;
        }
        return null;
    }

    /** 순수 함수 - 예상 시간 "2 h 18 min"(MountainServlet.hoursOf 와 같은 어림 - 국립공원공단 기준 1km 34분, 2026-11-04 홍TV님). */
    static String hours(int distanceM) {
        long m = Math.round(MountainServlet.hoursOf(distanceM) * 60);
        return (m >= 60 ? m / 60 + " h " : "") + m % 60 + " min";
    }

    /** 순수 함수 - 영어 문답(있는 자료로만). */
    static List<String[]> faq(JsonObject peak, String name, List<JsonObject> all, Integer parking) {
        List<String[]> out = new ArrayList<>();
        List<JsonObject> courses = MountainServlet.toSummit(all);   // 정상에 안 가는 코스는 빼고(한국어 문답과 같게, 2026-11-21)
        String goal = MountainServlet.closed(peak) != null ? "the end point below the closed summit" : "the summit";   // 정상 통제 산(점봉산 · 대암산) - 한국어 goal 과 같은 뜻(2026-12-02)
        if (courses.isEmpty() && !all.isEmpty())
            out.add(new String[] {"How many hiking trails go up " + name + "?", "No trail to the summit has been found yet. The " + all.size() + " nearby trail" + (all.size() > 1 ? "s do" : " does")
                    + " not reach the summit - see the ⚠ marks in the trail list."});
        if (!courses.isEmpty()) {
            JsonObject lo = null, hi = null;
            double loH = Double.MAX_VALUE, hiH = -1;
            for (JsonObject c : courses) {
                double h = MountainServlet.minutesOf(c);
                if (h < loH) { loH = h; lo = c; }
                if (h > hiH) { hiH = h; hi = c; }
            }
            out.add(new String[] {"How many hiking trails go up " + name + "?", "This page lists " + courses.size() + " trail" + (courses.size() > 1 ? "s" : "")
                    + " to " + goal + ". The shortest is " + courseText(lo) + (courses.size() > 1 ? " and the longest is " + courseText(hi) : "") + "."});
            out.add(new String[] {"How long does it take to hike " + name + "?", "About " + MountainServlet.timeOf(lo, true)
                    + (courses.size() > 1 ? " to " + MountainServlet.timeOf(hi, true) : "")
                    + " one way to " + goal + ", or about " + MountainServlet.roundTrip(lo, true) + (courses.size() > 1 ? " to " + MountainServlet.roundTrip(hi, true) : "")
                    + " there and back on the same trail (" + RULE_EN + ")."});
        }
        if (MountainServlet.elev(peak) != null)
            out.add(new String[] {"How high is " + name + "?", (MountainServlet.topName(peak) != null ? "The summit, " + summitName(MountainServlet.topName(peak), str(peak, "name")) + "," : name)
                    + " is about " + String.format(Locale.US, "%,d", MountainServlet.elev(peak)) + " m above sea level (" + MountainServlet.elevSource(peak, true) + ")."});
        if (parking != null)
            out.add(new String[] {"Is there parking at " + name + "?", parking > 0 ? "There " + (parking == 1 ? "is 1 parking lot" : "are " + parking + " parking lots")
                    + " within 3 km of the nearest trailhead (Korea national parking data). Check fees and hours on site."
                    : "No registered parking lot within 3 km of the nearest trailhead. Consider public transport."});
        out.add(new String[] {"What is the weather on " + name + "?", "The 'Weather · Air quality · Sunrise' section on this page shows the Korea Meteorological Administration forecast "
                + "for the summit area and today's sunrise and sunset. It is colder and windier at the top."});
        return out;
    }

    private static String courseText(JsonObject c) {
        return courseName(str(c, "name")) + " (" + String.format(Locale.ROOT, "%.1f km", c.get("distance_m").getAsInt() / 1000.0) + ", about "
                + MountainServlet.timeOf(c, true) + ")";
    }

    private static Integer asc(JsonObject c) {
        return MountainServlet.asc(c);
    }

    /** 예상 시간 어림 기준 글(MountainServlet.RULE_KO 의 영어). */
    static final String RULE_EN = "Korea National Park Service pace: 34 min per km, rests included";

    /** 순수 함수 - 영어 산 페이지. */
    static String page(JsonObject peak, List<JsonObject> courses, List<Object[]> nearby, Integer parking, String base) {
        courses = MountainServlet.upward(courses, peak);   // 정상에서 시작하게 적힌 코스는 들머리부터(한국어 페이지와 같게)
        String ko = id(peak), name = name(peak), slug = Roman.slug(ko), summit = str(peak, "summit");
        String url = base + "/en/m/" + slug, koUrl = base + "/m/" + MountainServlet.enc(ko);
        Integer height = MountainServlet.elev(peak);
        String desc = name + " (" + ko + ") hiking trails in Korea: " + courses.size() + " routes with distance, ascent and estimated time, "
                + "weather forecast, air quality, sunrise and sunset. Preview each trail in 3D and follow it on your phone.";
        StringBuilder b = new StringBuilder(head(name + " Hiking Trails, Weather & Sunrise", desc, url, koUrl, base, base + "/og/en/" + slug + ".png"));
        b.append("<main><p class=\"crumb\"><a href=\"").append(REL).append("/en/m/\">‹ 100 Famous Mountains</a></p>");
        b.append("<h1").append(peak.has("closePark") ? " data-park=\"" + esc(ko) + "\"" : "").append(">").append(esc(name)).append(" Hiking Trails <small lang=\"ko\">").append(esc(ko)).append("</small></h1>");   // data-park - 한국어 페이지와 같게 공원 산만(16차 K5 두 벌)
        b.append(MountainServlet.jsonLd(peak, name, url, desc));
        b.append("<p class=\"lead\">One of Korea's 100 Famous Mountains (Korea Forest Service)");
        String topNm = MountainServlet.topName(peak);   // 정상 자리가 꼭대기가 아니면(점봉산 곰배령 등) 높이와 이름을 붙이지 않음
        String climb = MountainServlet.climbName(peak);   // 한국어 "최고봉 · 오를 수 있는 정상" 과 같게(도봉산 - 2026-11-27)
        if (topNm != null) b.append(climb != null ? " · Highest peak " : " · Summit ").append(esc(summitName(topNm, str(peak, "name")))).append(" <span lang=\"ko\">(").append(esc(topNm)).append(")</span>");
        else if (height != null) b.append(" · Elevation");
        if (height != null) b.append(String.format(Locale.US, " %,d m", height));
        if (climb != null) b.append(" · Accessible summit ").append(esc(summitName(climb, str(peak, "name")))).append(" <span lang=\"ko\">(").append(esc(climb)).append(")</span>");
        b.append("</p>");
        if (MountainServlet.closed(peak) != null)   // 대암산 - 한국어 페이지의 ⛔ 와 같은 뜻(2026-10-18)
            b.append("<p class=\"closedNote\">⛔ The summit area is a restricted zone. Trails go only as far as the marked point below the summit (Korea Forest Service).</p>");
        b.append(MountainServlet.heroBlock(peak, REL, true));   // 대표 사진(한국어 페이지와 같게, 2026-11-21)
        // 설명 바로 아래 - 날씨 칸 위(한국어 페이지와 같은 자리, 2026-11-03 홍TV님 점검: 날씨 칸 뒤라 첫 화면 밖이었음)
        b.append(MountainServlet.shortsBlock(peak, true));   // ▶ 이 산 이야기(한국어 쇼츠) - 한국어 페이지와 같게 "See the n trails" 바로 위(2026-11-20)
        b.append(MountainServlet.flightBlock(peak, true));   // 🛩 3D traverse video(2026-11-23)
        if (!courses.isEmpty()) b.append("<p class=\"jump\"><a href=\"#trails\">🥾 See the ").append(courses.size()).append(courses.size() == 1 ? " trail" : " trails").append(" ↓</a></p>");
        b.append("<section id=\"wx\" data-lat=\"").append(peak.get("lat").getAsDouble()).append("\" data-lon=\"").append(peak.get("lon").getAsDouble())
                .append("\"><h2>Weather · Air quality · Sunrise &amp; Sunset</h2><div class=\"days\" role=\"group\" aria-label=\"Pick a day\"></div><p class=\"dim\" id=\"wxBody\">Weather, air quality, sunrise and sunset (KMA · AirKorea) for today and the next few days appear here.</p></section>");
        // ⛑️ Today's hiking safety(api/safety - 한국어 산 페이지와 같게, 2026-10-18) - js/mountain-en.js 가 채움
        b.append("<section id=\"safe\"><h2>⛑️ Today's hiking safety</h2><ul class=\"wl sfl\" id=\"sfList\"><li><span>Weather warnings, radar rain, wildfire risk, UV and the nearest emergency room appear here.</span></li></ul>")
                // 레이더 비구름(15차 A10 - 한국어 글에는 있고 영어에는 빠졌음)
                .append("<h3>🏥 Nearest emergency rooms</h3><ul class=\"wl\" id=\"sfEr\"></ul><p class=\"dim\">Weather warnings, radar rain (stations within 15 km, every 10 min) and UV: Korea Meteorological Administration. Wildfire risk: Korea Forest Service. Emergency rooms: National Medical Center (region from the nearest ER's address). In an emergency call <b>119</b>.</p></section>");
        b.append(Shelters.block(Shelters.current(), Shelters.ofPark(Shelters.current(), ko), REL, true));   // 🏠 국립공원 대피소(한국어 페이지와 같게, 2026-11-19)
        b.append(MountainServlet.staysBlock(peak, true));   // 🏨 모든 산을 위로(한국어 페이지와 같게, 2026-11-21 홍TV님)
        b.append(MountainServlet.fishLine(peak, true));   // 바다 가까운 산 → tidefly(점검 10차 E5, 한국어와 같게)
        int trails0 = b.length();   // 코스 칸 접기 - 한국어 페이지와 같게(MountainServlet.foldSec, 2026-11-20)
        b.append("<section id=\"trails\"><h2>").append(courses.size()).append(courses.size() == 1 ? " trail" : " trails").append("</h2>");
        if (courses.isEmpty()) b.append("<p class=\"dim\">No trail to the summit was found in our data.</p>");
        else {
            b.append("<ul class=\"cs\">");
            for (JsonObject c : courses) {
                String id = str(c, "course_id");
                int dist = c.get("distance_m").getAsInt();
                Integer asc = asc(c), down = MountainServlet.desc(c);
                Double steep = MountainServlet.steep(c);
                b.append("<li data-id=\"").append(esc(id)).append("\" data-name=\"").append(esc(str(c, "name"))).append("\" data-dist=\"").append(dist).append(asc != null ? "\" data-asc=\"" + asc : "")
                        .append(down != null ? "\" data-desc=\"" + down : "").append(steep != null ? "\" data-steep=\"" + steep : "")
                        .append(CoursePageServlet.officialMin(c, dist) != null ? "\" data-min=\"" + CoursePageServlet.officialMin(c, dist) : "").append("\"><b>")
                        .append(esc(courseName(str(c, "name")))).append(" ").append(MountainServlet.chipFor(c, dist, asc, steep, true)).append(" <small lang=\"ko\">").append(esc(str(c, "name"))).append("</small></b>").append(MountainServlet.madeLine(id, true)).append("<span>")
                        .append(String.format(Locale.ROOT, "%.2f km", dist / 1000.0))
                        .append(asc != null ? String.format(Locale.US, " · %,d m ascent", asc) : "")
                        .append(" · about ").append(MountainServlet.timeOf(c, true))
                        // 이름의 정상까지 안 가는 선 - 한국어 산 페이지와 같은 경고(2026-11-07 전체 점검: 영어 페이지에만 빠져 있었음)
                        .append(str(c, "summit_miss") != null ? " · ⚠ does not reach " + esc(courseName(str(c, "summit_miss"))) + " (" + esc(str(c, "summit_miss")) + ")" : "")
                        .append(str(c, "summit_off") != null ? " · ⚠ does not reach the summit of " + esc(name) : "")   // 한국어 "정상에 안 감" 과 같게(2026-11-20)
                        // 한국어와 같은 줄 정리(2026-11-21): 따라가기 하나 + "More", 각도 · 경사는 코스 페이지에
                        .append("</span><div class=\"go\">")
                        .append("<a class=\"main\" href=\"").append(REL).append("/hike.html?lang=en#c=").append(esc(id)).append(MountainServlet.revArg(c)).append("&amp;m=").append(esc(MountainServlet.enc(id(peak)))).append("\">Follow (GPS)</a>")   // 따라가기 영어 · ‹ 는 이 페이지로
                        .append("<details class=\"more\"><summary>More</summary><div class=\"mo\">")
                        .append("<a href=\"").append(REL).append("/index.html?lang=en#c=").append(esc(id)).append("&amp;m=").append(esc(MountainServlet.enc(id(peak)))).append("\">3D fly-through</a>");   // m= - 3D 의 ‹ 가 이 페이지로(한국어와 같게, 2026-11-07)
                double[] th = MountainServlet.trailhead(c, peak);
                if (th != null) b.append("<a class=\"way\" href=\"").append(esc(googleTo(th))).append("\" target=\"_blank\" rel=\"noopener\">🚌 Directions</a>");
                b.append("</div></details></div></li>");
            }
            b.append("</ul>");
            b.append("<p class=\"stays\" id=\"esim\" hidden></p>");   // 📶 Korea eSIM 한 줄(설정 partner.airalo.url 이 있을 때 mountain-en.js 가 채움, 2026-11-03)
        }
        b.append("<p class=\"dim\">Times are start-to-finish estimates at the Korea National Park Service pace (34 min per km, rests included; the official time where the park service gives one). Trail data is for reference - always follow signs and closures on site. "
                + "The 3D and GPS screens are in English too. 🚌 Directions opens Google Maps transit directions from where you are to the trailhead. "
                + "Difficulty (Very easy to Very hard) is routefly's estimate from distance and ascent, not an official grade; 📈 Elevation shows the slope of each section like the park trail boards.</p></section>");
        String trails = b.substring(trails0);
        b.setLength(trails0);
        b.append(MountainServlet.foldSec(trails));
        b.append(Ads.rails(REL));   // PC 넓은 화면 양옆 광고 - 한국어 산 페이지와 같이(2026-11-24), 주소는 /en/m/ 깊이(../..)
        b.append(Ads.box("m", true));   // 광고 - 영어 산 페이지에도(설정이 있을 때만, 2026-10-29), 한국어처럼 FAQ 앞(2026-11-07)
        List<String[]> qa = faq(peak, name, courses, parking);
        StringBuilder f = new StringBuilder("<section class=\"faq\"><h2>").append(esc(name)).append(" FAQ</h2><dl>");
        for (String[] x : qa) f.append("<dt>").append(esc(x[0])).append("</dt><dd>").append(esc(x[1])).append("</dd>");
        b.append(MountainServlet.foldSec(f.append("</dl></section>").toString())).append(MountainServlet.faqLd(qa));
        b.append(MountainServlet.foldSec(tips()));
        if (!nearby.isEmpty()) {
            b.append("<section><h2>Nearby famous mountains</h2><ul class=\"ms\">");
            for (Object[] n : nearby) {
                JsonObject o = (JsonObject) n[0];
                b.append("<li><a href=\"").append(esc(Roman.slug(id(o)))).append("\">").append(esc(name(o)))
                        .append(" <small>").append(Math.round((Double) n[1] / 1000)).append(" km</small></a></li>");
            }
            b.append("</ul></section>");
        }
        return b.append(foot(REL + "/m/" + MountainServlet.enc(ko))).toString();
    }

    /** 순수 함수 - 구글 지도 대중교통 길찾기(도착 = 들머리, 출발은 내 위치). 외국인은 카카오맵보다 구글 지도에 익숙. */
    static String googleTo(double[] p) {
        return String.format(Locale.ROOT, "https://www.google.com/maps/dir/?api=1&destination=%.6f,%.6f&travelmode=transit", p[0], p[1]);
    }

    /** 안전 안내 - 외국인 등산객용(응급 119 · 관광 안내 1330 · 산불조심기간). */
    static String tips() {
        return "<section><h2>Safety tips</h2><ul class=\"tips\">"
                + "<li>Emergency (fire &amp; rescue): call <b>119</b> - interpretation is available. Tell them the number on the nearest trail post (국가지점번호 / 다목적위치표지판).</li>"
                + "<li>Korea Travel Hotline (24 h, English): <b>1330</b>.</li>"
                + "<li>Some trails close during the wildfire prevention seasons (about Feb 1 - May 15 and Nov 1 - Dec 15) and in bad weather.</li>"
                + "<li>Start early and plan to be off the mountain before sunset. Carry water, a rain jacket and a headlamp.</li>"
                + "<li>Hiking alone? Tell someone your route and return time - on the GPS screen, Share → 📨 Text my hike plan to family opens a text with the trail, start and finish times.</li></ul></section>";
    }

    /** 길 이름에서 영어로 옮길 낱말(긴 것 먼저) - 나머지는 로마자. */
    private static final String[][] ROUTE_WORDS = {
        {"평화의 길", "Peace Trail"}, {"자전거길", "Bike Path"}, {"둘레길", "Dulle-gil"}, {"숲길", "Forest Trail"}, {"트레일", "Trail"}, {"정맥", "Jeongmaek"}};

    /** 순수 함수 - 걷기 · 자전거 길 영어 이름("지리산둘레길" → "Jirisan Dulle-gil", "해파랑길" → "Haeparang Trail", "한강 자전거길(서울)" → "Hangang Bike Path (Seoul)"). */
    static String routeName(String ko) {
        if (ko == null) return "";
        String s = ko;
        for (String[] w : ROUTE_WORDS) s = s.replace(w[0], " " + w[1] + " ");
        s = s.replaceAll("길(?=$|[\\s(])", " Trail ");   // 끝의 "길"(해파랑길 · 남파랑길)
        return Roman.of(s).replace("(", " (").replaceAll("\\s+", " ").replaceAll("\\( ", "(").replaceAll(" \\)", ")").trim();
    }

    /** 순수 함수 - 묶음 제목 영어(series.json groups 의 title). 모르는 것은 로마자. */
    static String groupName(String ko) {
        if (ko == null) return "";
        switch (ko) {
            case "국토종주 자전거길": return "Cross-country bike paths";
            case "국가숲길": return "National forest trails";
            case "코리아둘레길": return "Korea Dulle-gil";
            case "백두대간 · 정맥": return "Baekdudaegan & Jeongmaek ridges";
            case "100대 명산": return "100 Famous Mountains";
            default: return routeName(ko);
        }
    }

    /** 순수 함수 - 영어 목록(/en/m/): 로마자 차례, 한글 이름 · 좌표(내 근처 찾기 - js/mountain-en.js), 아래에 걷기 · 자전거 길(groups - data/series.json). */
    /** steep - 🧗 Steepest mountains(SteepRank.html, 없으면 ""). */
    static String indexPage(JsonArray peaks, JsonArray groups, String base, String steep) {
        String desc = "Hiking trails, weather and sunrise for all " + peaks.size() + " of Korea's 100 Famous Mountains (Korea Forest Service) - "
                + "Seoraksan, Jirisan, Hallasan, Bukhansan and more. Preview trails in 3D and follow them on your phone.";
        StringBuilder b = new StringBuilder(head("Korea's 100 Famous Mountains - Hiking Trails", desc, base + "/en/m/", base + "/m/", base));
        b.append(MountainServlet.orgLd(base));   // 공식 계정(페이스북) - 한국어 코스 모음과 같게(2026-11-24)
        // 로고 옆 "Follow a trail ›" - 한국어 코스 모음의 "🥾 따라가기 ›" 와 같게(2026-10-17 홍TV님)
        b.append("<main><div class=\"logoRow\"><a class=\"logo\" href=\"").append(REL).append("/hike.html?lang=en\"><img src=\"").append(REL)
                .append("/img/logo-dark.svg\" alt=\"routefly\" width=\"256\" height=\"80\"></a>")
                .append("<a class=\"goHike\" href=\"").append(REL).append("/hike.html?lang=en\" title=\"Pick a trail and follow it on your phone - GPS, voice guide, SOS\">🥾 Follow a trail ›</a></div>")
                .append("<h1 class=\"idx\">Hiking · Walking · Cycling</h1>")   // 한국어 제목과 같게(2026-10-17 홍TV님)
                .append("<p class=\"lead\">Pick a mountain to see its trails to the summit, the weather, air quality and sunrise time - or pick a walking trail or bike path to see its route map.</p>")
                .append(MountainServlet.searchForm(true))
                .append("<section id=\"near\"><details class=\"fold kind\" name=\"kind\" id=\"nearFold\"><summary><span class=\"ft\">📍 Near me</span>")
                .append("<span class=\"fs\">8 closest famous mountains</span><span class=\"fa\">▾</span></summary><div class=\"fb\"><div id=\"nearList\"></div></div></details></section>")
                .append("<div class=\"folds\">");
        // 접고 펴는 칸(2026-10-15 홍TV님 - /m/ 과 같게): ⛰️ Hiking(100 Famous Mountains · 백두대간) · 🥾 Walking · 🚴 Cycling
        List<JsonObject> list = new ArrayList<>();
        for (JsonElement e : peaks) list.add(e.getAsJsonObject());
        list.sort(Comparator.comparing(MountainEn::name));
        StringBuilder pl = new StringBuilder("<ul class=\"ms\" id=\"peakList\">");
        for (JsonObject o : list) {
            pl.append("<li><a href=\"").append(esc(Roman.slug(id(o)))).append("\" data-lat=\"").append(o.get("lat").getAsDouble()).append("\" data-lon=\"")
                    .append(o.get("lon").getAsDouble()).append("\">").append(esc(name(o))).append(" <small lang=\"ko\">").append(esc(id(o))).append("</small></a></li>");
        }
        pl.append("</ul>");
        String[][] kinds = {{"hike", "⛰️ Hiking"}, {"walk", "🥾 Walking"}, {"bike", "🚴 Cycling"}};
        for (String[] k : kinds) {
            List<String[]> gs = new ArrayList<>();   // [제목(그림 붙음), 수, 목록 html, 제목]
            if (k[0].equals("hike") && !list.isEmpty()) gs.add(new String[] {"⛰️ 100 Famous Mountains", list.size() + "", pl.toString(), "100 Famous Mountains"});
            for (JsonElement e : groups) {
                JsonObject g = e.getAsJsonObject();
                String kind = str(g, "kind") != null ? str(g, "kind") : "walk";
                if (!kind.equals(k[0]) || !g.has("series")) continue;
                StringBuilder ul = new StringBuilder("<ul class=\"ms\">");
                int n = 0;
                for (JsonElement se : g.getAsJsonArray("series")) {
                    JsonObject sr = se.getAsJsonObject();
                    if (sr.has("summits") || str(sr, "name") == null) continue;   // 100대 명산은 위 목록
                    if (sr.has("fixed")) {   // 손으로 고른 종주 - 코스마다 코스 화면으로(한국어 /m/ 과 같은 MountainServlet.fixedItems, 2026-11-27)
                        ul.append(MountainServlet.fixedItems(sr, REL, true));
                        n += sr.getAsJsonArray("fixed").size();
                        continue;
                    }
                    String q = str(sr, "prefix") != null ? "prefix=" + MountainServlet.enc(str(sr, "prefix"))
                            : "trail=" + MountainServlet.enc(str(sr, "match") != null ? str(sr, "match") : str(sr, "name"));
                    String en = routeName(str(sr, "name"));
                    ul.append("<li><a href=\"").append(REL).append("/route.html?").append(esc(q)).append("&amp;name=").append(esc(MountainServlet.enc(en)))
                            .append("&amp;back=en&amp;lang=en\">").append(esc(en)).append(sr.has("km") ? " <small>" + sr.get("km").getAsInt() + " km</small>" : "")
                            .append(" <small lang=\"ko\">").append(esc(str(sr, "name"))).append("</small></a></li>");
                    n++;
                }
                if (n > 0) gs.add(new String[] {(str(g, "icon") != null ? str(g, "icon") + " " : "") + groupName(str(g, "title")), n + "", ul.append("</ul>").toString(), groupName(str(g, "title"))});
            }
            if (gs.isEmpty()) continue;
            List<String> titles = new ArrayList<>();
            for (String[] g : gs) titles.add(g[3].replaceFirst(" · .*$", ""));   // 접힌 줄은 짧게(한국어와 같게, 2026-11-03)
            b.append("<details class=\"fold kind\" name=\"kind\"><summary><span class=\"ft\">").append(esc(k[1])).append("</span><span class=\"fs\">")
                    .append(esc(String.join(" · ", titles))).append("</span><span class=\"fa\">▾</span></summary><div class=\"fb\">");
            for (String[] g : gs) {
                b.append("<details class=\"fold group\" name=\"group\"><summary><span class=\"ft\">").append(esc(g[0])).append("</span><span class=\"fs\">").append(g[1])
                        .append("</span><span class=\"fa\">▾</span></summary>").append(g[2]).append("</details>");
            }
            b.append("</div></details>");
        }
        b.append(MountainServlet.tideflyRow(true)).append(MountainServlet.droneflyRow(true));   // 🎣 tidefly - 자전거 아래(한국어 /m/ 과 같게, 2026-11-15)
        // 🏨 Find lodging near a place(펴 둔 채, 2026-10-30) · ☀️ Good weather this weekend(js/mountain-en.js · api/weekend)은 목록 아래(한국어 /m/ 과 같게, 2026-11-03 홍TV님 점검 - CLS)
        b.append("</div>").append(MountainServlet.staySearchBox(null, true)).append("<section id=\"weekend\" hidden></section>").append(steep);
        b.append("<p class=\"dim\">Trail and bike path maps show every section with checkpoints; place names on the map are in Korean.</p>");
        b.append(tips());
        return b.append("<section id=\"fun\" class=\"fun\" hidden></section>")
                .append(PartyServlet.enabled() ? "<a class=\"anbuLink partyLink\" href=\"" + REL + "/party.html?lang=en\">🧑‍🤝‍🧑 Hiking club room <small>For guided hiking groups · seats · boarding check · leader sees members on the map · SOS · multiple buses · bus plate numbers</small> ›</a>" : "")   // 2026-10-20 홍TV님 - 켜졌을 때만
                .append(PartyServlet.enabled() ? "<a class=\"anbuLink partyLink\" href=\"" + REL + "/party-office.html?lang=en\">🏢 Company office <small>Guided hiking clubs · travel agencies - many rooms on one screen · company code · approval · Excel download</small> ›</a>" : "")   // 2026-10-29 영어 사무실
                .append("<a class=\"anbuLink\" href=\"" + REL + "/anbu.html?lang=en\">🏠 Daily check-in <small>Tap \"I'm fine\" once a day · text your guardian · daily reminder</small> ›</a>")
                .append("<a class=\"anbuLink toolLink\" href=\"" + REL + "/tools.html?lang=en\">🧰 Handy tools <small>Postcode · exchange rates · lunar calendar · weather · timer · ladder game · subway maps · holidays · fuel prices · tides · magnifier · medicine reminder · hiking safety and more (32)</small> ›</a>")
                .append("<a class=\"anbuLink gameLink\" href=\"" + REL + "/games.html?lang=en\">🎮 Mini games <small>Block stack · Space shooter · Snake · 2048 · Brick breaker · Mine finder · Mountain run · Sudoku · Five in a row and more (15)</small> ›</a>")   // 2026-10-21 홍TV님   // 🔮 just for fun(js/mountain-en.js - 2026-10-17)
                .append(Ads.box("m", true))
                .append(Ads.rails(REL))   // PC 넓은 화면 양옆 광고(2026-11-24), 주소는 /en/m/ 깊이(../..)
                .append(foot(REL + "/m/")).toString();
    }

    static String notFoundPage(String key, String base) {
        return head("Mountain not found", "Korea's 100 Famous Mountains - hiking trails", base + "/en/m/", base + "/m/", base)
                + "<main><h1>Mountain not found</h1><p>“" + esc(key) + "” is not in the list of Korea's 100 Famous Mountains. <a href=\"" + REL
                + "/en/m/\">See all mountains</a></p>" + foot(REL + "/m/");
    }

    private static String head(String title, String desc, String url, String koUrl, String base) {
        return head(title, desc, url, koUrl, base, null);
    }

    /** og - 공유 그림 주소(산마다 OgServlet, null 이면 기본 img/og.jpg). */
    private static String head(String title, String desc, String url, String koUrl, String base, String og) {
        String t = esc(title) + " - routefly", d = esc(desc);
        return "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"UTF-8\">"
                + "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">"
                + Ads.accountMeta()   // 애드센스 사이트 확인(2026-12-02, 설정 adsense.client 가 있을 때만)
                + "<title>" + t + "</title><meta name=\"description\" content=\"" + d + "\">"
                + "<link rel=\"canonical\" href=\"" + esc(url) + "\">"
                + "<link rel=\"alternate\" hreflang=\"en\" href=\"" + esc(url) + "\"><link rel=\"alternate\" hreflang=\"ko\" href=\"" + esc(koUrl) + "\">"
                + "<link rel=\"alternate\" hreflang=\"x-default\" href=\"" + esc(koUrl) + "\">"
                + "<meta property=\"og:type\" content=\"website\"><meta property=\"og:site_name\" content=\"routefly\"><meta property=\"og:locale\" content=\"en_US\">"
                + "<meta property=\"og:title\" content=\"" + t + "\"><meta property=\"og:description\" content=\"" + d + "\">"
                + "<meta property=\"og:url\" content=\"" + esc(url) + "\"><meta property=\"og:image\" content=\"" + esc(og != null ? og : base + "/img/og.jpg?v=3") + "\">"
                + "<meta property=\"og:image:width\" content=\"1200\"><meta property=\"og:image:height\" content=\"630\">"
                + "<meta name=\"twitter:card\" content=\"summary_large_image\">"   // 15차 E9 - 한국어 산 페이지와 같게
                + MountainServlet.icons(REL)
                + "<script src=\"" + REL + "/" + AssetVersion.of("js/rf-theme.js") + "\"></script>"   // 밝은 · 다크 모드를 그리기 전에(2026-11-21 홍TV님)
                + "<link rel=\"stylesheet\" href=\"" + REL + "/" + AssetVersion.of("css/course-kit.css") + "\"><link rel=\"stylesheet\" href=\"" + REL + "/" + AssetVersion.of("css/mountain.css") + "\"></head><body>";   // ?v= 판(war 에서만, 2026-11-01)
    }

    /** koHref - 한국어 페이지 상대 주소(터널 https 에서 http 절대 주소가 막혔음 - 화면의 한/EN 단추도 이 링크를 씀). */
    private static String foot(String koHref) {
        return "<p class=\"dim\">Data: Korea Forest Service (100 Famous Mountains, hiking trails), Korea National Park Service, Korea Meteorological Administration, "
                + "AirKorea, Durunubi (data.go.kr), © OpenStreetMap contributors. Names follow the Revised Romanization of Korean. "
                + "<a href=\"" + esc(koHref) + "\" hreflang=\"ko\" lang=\"ko\">한국어</a> · <a href=\"" + REL + "/about-en.html\">Safety · sources</a> · <a href=\"" + REL + "/terms-en.html\">Terms</a> · <a href=\"" + REL + "/privacy-en.html\">Privacy</a> · <a href=\"" + REL + "/lbs-terms-en.html\">Location terms</a></p>"
                + "<p class=\"support\" id=\"support\" hidden></p>"   // ☕ Support(설정 donate.en.url 이 있을 때만 mountain-en.js 가 보임)
                + "<p class=\"brand\"><a href=\"" + REL + "/hike.html?lang=en\"><img src=\"" + REL + "/img/logo-dark.svg\" alt=\"routefly\" width=\"160\" height=\"50\"> 🥾 Follow a trail ›</a></p>"   // 위쪽 단추와 같은 말(2026-11-03 홍TV님)
                + "<p class=\"copy\">© 2026 홍TV (HongTV) · routefly. Trail and map data belong to the sources above.</p></main>"
                + "<script src=\"" + REL + "/" + AssetVersion.of("js/nav.js") + "\"></script>" + "<script src=\"" + REL + "/" + AssetVersion.of("js/kit-m.js") + "\"></script><script src=\"" + REL + "/" + AssetVersion.of("js/mountain-en.js") + "\"></script><script src=\"" + REL + "/" + AssetVersion.of("js/app-perm.js") + "\"></script><script src=\"" + REL + "/" + AssetVersion.of("js/seen.js") + "\"></script></body></html>";
    }

    private static String esc(String s) {
        return ShareServlet.esc(s == null ? "" : s);
    }

    private static String str(JsonObject o, String k) {
        JsonElement e = o.get(k);
        return e == null || e.isJsonNull() ? null : e.getAsString();
    }
}
