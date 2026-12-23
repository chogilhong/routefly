# routefly - Claude 작업 규칙

등산 · 걷기 · 자전거 코스를 3D 지형(MapLibre) 위로 날아가며 보여 주는 웹 앱과, 폰용 등산 화면(hike.html - GPS · SOS · 오프라인 PWA · GPX 기록)입니다.
Java 17(JDK 21 로 빌드) · Jakarta Servlet 6.1 war · JDBC(MariaDB `routefly`, 연결 풀은 `Db.open()` 의 MyBatis PooledDataSource) · Gson, 톰캣 11 에서 돕니다. 로그인은 없습니다.
DB 는 routefly-batch 가 채우고, 웹은 읽기만 합니다 - 산악회 방 익명 자취 `party_track` 에 INSERT 하나만 예외(2026-10-21, docs/deploy-lightsail.md 13-1)(route_course · route_course_point · route_course_poi · route_course_info · route_signpost · route_park_spot - 뒤의 셋은 표가 없으면 빼고 보냄).

## 1. 답변

- 한국어 존댓말로 답합니다. 사용자는 "홍TV님" 이라고 부릅니다.
- 마크다운 굵은 글씨(`**`)를 쓰지 않습니다. 표 · 코드 블록은 써도 됩니다.
- 낱말은 쉬운 말로: 테스트 · 테스트 데이터 · 스크립트.

## 2. 꼭 지킬 것

- 테스트 클래스 이름은 바꾸지 않습니다. 고쳐야 하면 본문만. 새 테스트 클래스는 괜찮습니다.
- 모르는 값을 지어내지 않습니다. 코드 · 실제 응답 · SQL 로 확인합니다.
- 호출하는 곳이 없는 메서드는 남기지 않습니다. 고친 뒤 되돌려 확인합니다(고친 조각을 되돌리면 그 테스트가 실제로 깨지는지).
- 지도 출처 표시를 숨기거나 지우지 않습니다. OpenStreetMap 은 ODbL 이라 "© OpenStreetMap contributors" 가 늘 보여야 합니다(README). MapLibre 는 BSD-3.
  따라가기 · 공원 · 노선 · GPX 편집(hike · park · route · studio) 지도의 출처가 접힌 ⓘ 로 시작하는 것은 홍TV님 결정입니다(2026-11-03 홍TV님 - ⓘ 를 누르면 늘 보여 위반이 아님, 점검에서 고치지 않음).
- 3D 화면(index.html)의 재생 단추 글 "▶ routefly" 는 일부러 그렇게 둔 것입니다(2026-11-03 홍TV님). 점검에서 바꾸자고 하지 않습니다.
- 기능 넣기 멈춤(2026-11-11)은 2026-11-22 홍TV님이 풀었습니다("이제 해제해" - GPX · 산악회 기능 점검과 업그레이드부터). 아래 "예외" 줄들은 그동안 넣은 기능의 기록으로 둡니다.
  예외(2026-11-14 홍TV님 "자료부터 확인하고 만들어 보자" · "1,2 번 해주고"): 🌸 벚꽃 · 🌺 철쭉 · 🍁 단풍 때 - 기상청 날씨누리 관측(공공데이터 15150373)을 `data/season.json`(web.SeasonProbe 가 만듦)으로 산 페이지 · 코스 모음에.
  산 페이지 칸은 늘 보이고 그 철(벚꽃 3 ~ 4월 · 철쭉 4 ~ 6월 · 단풍 9 ~ 11월)에는 날씨 칸 위로, 코스 모음 칸은 그 철에만. 🌷 진달래(3 ~ 4월)는 기상청 API허브 계절관측(web.KmaSeasonProbe 가 받음, 키 kma.apihub.key)에서 산에서 15km 안 도시 관측소만(12개 산, 관측소 이름 · 거리 · 평년 함께).
  해마다 새 파일(다음 2027-09 무렵)이 오면 src/test/resources/season/ 의 csv 를 바꾸고 SeasonProbe 를 다시 돌립니다. 올해 예측이 아니라 지난 관측이라고 늘 밝힙니다.
  예외(2026-11-14 홍TV님 "레이더 비구름 추가해줘" - 안전): `Radar` - 기상청 API허브 레이더 AWS 지점별 강우강도(10분, 서버가 한 번 받아 나눠 씀)로 내 둘레 15km 비 오는 지점을
  /api/safety 의 rain 으로(별거 별거 · 산 페이지 · 따라가기 안전 줄, course-kit rainRow). 키 kma.apihub.key 는 운영 서버 설정에도 있어야 함. 응답은 RadarProbe → src/test/resources/radar/.
  웹앱이 뜰 때부터 1분마다 새 시각만 받음(10분 전 → 없으면 20분 전, 기다림 60초, 화면은 안 기다림). 따라가기는 기록 중 10분마다 /api/rain(RainServlet)으로 약 5km 칸 가운데 좌표만 보내 다시 봄(RF.rainNews - 새 비 · 더 셈 · 5km 안일 때만 알림 + 음성, 개인정보처리방침에 적음). AWS 지점 위경도는 src/main/resources/radar/kma-aws-stn.csv(지점이 바뀌면 RadarProbe 로 받아 옮김 - RadarTest 가 같은지 봄).
  예외(2026-11-22 홍TV님 - 램블러(유료 플러스 기능)를 보고 다섯 가지를 골라 "진행"): 따라가기 지도 등고선(maplibre-contour 0.1.1 BSD-3, vendor/ · 바탕 음영과 같은 지형 타일 · rf-contour) ·
  거리 재기(직선 · 경로 + 오르막) · 내 기록 이동 · 휴식 시간 · 평균 속도 · 기록 그래프 속도 겹쳐 보기 · 기록 사진 → 지도 자리 · 거리 · 고도. 모두 폰 안에서만(기록 · 위치는 서버로 안 감).
  예외(2026-11-22 홍TV님 "모두 작업해" - 유튜버들이 앱 화면 · 코스를 영상에 많이 씀): 📷 사진(따라가기 중 📝 → 📷 찍기 여러 장 → 남기기로 모두 그 자리 · 지도에 작은 그림 - 내 기록 "사진 넣기"(EXIF)는 2026-11-22 홍TV님이 뺌) ·
  🛩 3D 비행 영상(기록 창 맨 왼쪽, index.html?video=1&rec=1 → app.js videoRecord → hike.html#vid → 갤러리 · 내려받기, 위성 없이 출처 줄 늘 - 그림 · 고도 영상 · 공개 링크 만들기(🎬 영상용)는 2026-11-22 홍TV님이 뺌) ·
  🔗 공개 기록 링크(RecordShareServlet · record.html - 만들기 · 끄기 단추는 2026-11-22 홍TV님이 뺌, 이미 만든 링크 보기만 남음 · 1년 뒤 서버가 저절로 지움). 사진 · 영상은 폰 안에서만.
  내 기록 📤 GPX 보내기(📮 코스 등록 · 💾 사진 · 메모 든 GPX - RF.recordGpx/gpxRecord) · 📂 GPX 열기 → 기록 보기 trip.html(코스 모음 입구, 램블러 화면처럼 지도 · 사진 카드 · 그래프 · 🔍 사진만, 이 기기 안에서만). 📐 GPX 편집 입구는 운영자 기기만(2026-11-22), 코스번호(#c=)로 여는 것은 운영자 기기만(2026-11-23 홍TV님 "코스번호를 알더라도 나만" - studio.js openGuideNow). 화면은 누구나 - 기록 보기의 📐 GPX 편집으로 들어와 운영자는 ⬆ 코스로 올리기, 다른 사람은 📮 등록 요청(2026-11-24 홍TV님).
  광고(2026-11-24 홍TV님 "1, 2 화면에서만 광고를 사이드에 보이게 하고 3 화면에서는 광고 없어"): PC 1200px 넘는 화면의 양옆 세로 광고는 코스 모음(/m/ · /en/m/) · 산 페이지(/m/산 · /en/m/산, 2026-11-24 홍TV님 "넣어줘") · 코스 페이지(/c/, 검색에 내는 것만 - 2026-12-22 부터 코스 · 출조 포인트는 검색에 안 내 광고도 없음) · 도장(series) · 별거별거(tools) · 출조(tidefly) · 드론(dronefly)(2026-11-24 홍TV님 "넣을 만한 곳에는 전부") · 산악회(방 · 회사 사무실 · 안내 - 2026-11-24 홍TV님 "넓이를 통일 시키고 광고", 넓이도 /m/ 과 같은 760px)와 따라가기 첫 화면(코스 목록 #pick 안)에만(Ads.rails · js/ads.js - 자리 모양도 ads.js 한 벌). 지도 화면(3D · 안내도 · 노선 · GPX 편집) · 안부 · 약관 · 공개 기록에는 넣지 않음. 게임(games.html)도 PC 양옆(2026-11-24 홍TV님 "게임 옆에도 광고 넣어줘"). 기록 보기 · 코스 보기(trip.html)는 오른쪽 목록 칸의 요약 · 코스 정보 아래 카드 하나(PC 1200px 넘을 때만, ads.js window.rfAdSpots, 2026-11-24 홍TV님 "trip 에 넣어줘"). GPX 편집(studio)은 잘못 누르기 쉬워 넣지 않음. 애드센스 승인 전에는 쿠팡 세로 카드(왼쪽만 - 오른쪽 자리는 쿠팡 없이, 2026-12-02 홍TV님 "왼쪽은 놔 두고 오른쪽만" 쿠팡을 뺌 → 2026-12-22 부터 그 오른쪽에 routefly 광고 영상 소리 없이 저절로, checkup16-screen.test.js · AdVideoRailTest), 승인 뒤(설정 adsense.*)는 애드센스.
  따라가기 지도(코스를 연 화면) · SOS 에는 광고 없음, 폰 · 앱에도 없음(산악회 화면은 PC 양옆만). hike.html CSP 는 이 때문에 애드센스 곳을 엶(SecurityFilter.cspFor).
  애드센스 "자동 광고" 는 켜지 않습니다(2026-11-24 홍TV님 "우리가 필요한 위치에 넣을거야") - 켜면 따라가기 지도 위에도 광고가 뜰 수 있음.
  산악회 예약 · 모집 · 입금 화면(카페 산악회용 등)은 만들지 않습니다(2026-11-12 홍TV님 "우리는 우리 일만 하자. 현재대로") - 예약은 산악회 쪽, routefly 는 출발 당일부터.
  예외(2026-11-15 홍TV님 "tidefly 를 routefly 앱 안의 기능으로 전부 옮겨줘" · "/routefly/tidefly.html 로 해"): 🎣 타이드플라이(바다낚시 물때 · 바람 · 파고) -
  `tidefly.html` · `js/tidefly.js`(+ tidefly-early.js) · `css/tidefly.css` · `/api/tidefly`(`com.gh.routefly.tidefly`). 규칙 · 자료는 `docs/tidefly/README.md` 를 따릅니다
  (○ △ ✕ 는 기상청 특보 · 너울만, 숫자 기준 지어내지 않음 · 받은 응답 확인 전 화면 없음 · 특보구역 짝은 docs/tidefly/points-wrn-draft.md 표와 json 을 함께).
  입구: 코스 모음(/m/ · /en/m/) 등산 · 걷기 · 자전거 아래 "🎣 tidefly(출조)" 줄(`MountainServlet.tideflyRow`, 2026-11-15 홍TV님 "자전거 아래에 위치하게 해").
  예외(2026-11-17 홍TV님 "타이드플라이 바로 아래에 드론을 넣고 드론 관련 정보를" - 홍TV님은 드론 교관 자격만 있고 교관 일은 하지 않음, 직업 아님(2026-11-18 홍TV님) - 글 · 화면에 "교관으로 일하는" 처럼 쓰지 않음): 드론 공역 · 비행 정보. 지금은 자료 확인 단계 -
  web.DroneProbe 가 V-World 항공 레이어(비행금지 · 제한 · 관제권 · 군작전 · UA 공역 · 임시 · 시범구역) 응답을 src/test/resources/drone/ 에 받음. 받은 응답 확인 전 화면 없음(타이드플라이와 같은 규칙).
  비행승인 신청을 대신 보내는 공개 API 는 찾지 못함(드론원스톱 Open-API 는 기관끼리) - 확인되기 전에는 "신청할 값 정리 + 드론원스톱 열기" 까지만.
  이름 "dronefly(드론)"(2026-11-17 홍TV님 "좋아"), 꼭 넣을 것: 비행금지구역 · 허용구역(UA 초경량비행장치공역) · 비행승인 요청.
  첫 판(2026-11-17, 법 원문 docs/dronefly/law/): `dronefly.html` · `js/dronefly.js` · `css/dronefly.css`(바탕 · 머리는 tidefly.css) · `data/drone-airspace.json`(web.DroneAirspace 가 받은 응답에서 만듦, DroneAirspaceTest).
  입구는 /m/ · /en/m/ 타이드플라이 줄 바로 아래(`MountainServlet.droneflyRow`, 영어는 2026-11-18). 판정 표 · 자료는 `docs/dronefly/README.md`. 위치는 폰 안에서만 셈. 문화재보호구역만 2만 곳이 넘어 /api/heritage(HeritageServlet)가 0.1° 고정 격자 칸마다 V-World WFS lt_c_uo301 을 묻고 하루 담아 둠(판정에는 넣지 않고 사전 협의 안내만).
  예외(2026-11-21 홍TV님 "이거 만들자" - Vrew 무료 크레딧이 모자람): 🎙 목소리 만들기 `/check/voice`(VoiceServlet · clipfly 와 같은 js/voice-core.js · voice-page.js · css/voice.css · js/theme.js 그대로 + routefly 서버 잇기 js/voice-rf.js - 2026-12-11 홍TV님 "clipfly 를 참조해서 동일하게 소스 동기화", 고칠 때는 clipfly 먼저 고치고 그대로 복사, VoiceClipflySyncTest 가 견줌 - 2026-12-13 화자별 목소리 "@이름: 목소리 +빠르기" · "이름: 대사" 도 clipfly c25b96b 그대로, 홍TV님 "맞추시오" · 숫자 자동 읽기(년 · 월 · 편 · % · km 등 한자어 단위 앞 숫자를 한글로, 자막은 그대로) · 숫자가 남은 줄은 만들기 전에 멈춤도 clipfly e6915d6 그대로 - 대본의 명 · 개 · 대 · 시 · m 같은 숫자는 { } 로) - 운영자만(stats.key · /stats 보기 쿠키, 경로가 /check 라 쿠키가 감).
  산 이야기 해설 한 줄 = 한 장면을 Azure 음성(설정 voice.azure.key · voice.azure.region, 2026-11-28 부터 S0 유료 - 수익 영상의 상업 이용 허락은 "paid tier only", tools 저장소 video/youtube/docs/azure-tts-이용조건.md · 한 달 300만 자(2026-12-15 홍TV님 "300만 자로 두기" - 전에는 60만, 설정 voice.monthMax - Azure 가 세는 대로: SSML 태그 포함 · 한자 2자, 2026-11-29 점검 16차 H3)를 넘으면 서버가 429 로 막음 - Azure 예산 10달러는 알림만 보내고 멈추지 않음, 2026-11-29 점검 15차) - 목소리 목록은 한국어 10개 뒤에 🌐 여러 언어 목소리(2026-11-28), HD 목소리는 Korea Central 에 없음(Microsoft 지역 표)으로 줄마다 만들어 이어 붙이고 <산>.wav · <산>.srt 로 내려받음(make_v2 --voice --srt 그대로). 팔 도구가 아니라 우리 영상용.
- 🤖 AI 창구(2026-12-14 홍TV님 "routefly 에 접목할 만한 것 작업 해" - 모두의 AI · 카카오 PlayMCP · AI 에이전트 마켓플레이스): `POST /api/mcp`(McpServlet - MCP Streamable HTTP, 읽기만 · 산 이름만 받음 · 레이더는 받아 둔 것만). 2026-12-15 홍TV님 "최대로 많이 넣어 줘" - 도구 17개(McpMore, 바깥 자료는 우리 /api 를 서버 안에서 부름 McpApi · 코스는 DB 읽기). 처음 도구 find_mountain · mountain_info · rain_near_summit · toilet_near_mountain(2026-12-14 홍TV님 "화장실 도구 진행해" - 같은 셈 Toilets 가 산 페이지 🚻 산 둘레 화장실 칸 · 폰은 따라가기 지도 🚻 줄(위치는 폰 안에서만, "두 개 진행해") - data/toilets.json 은 web.ToiletData 가 국립공원공단 2014 + OSM(ODbL) + 행안부 개방시간으로 만듦, 브이월드 지오코더는 저장 불가라 안 씀), 자세한 것 docs/mcp.md. PlayMCP 등록(계정 · 심사)은 홍TV님(2026-12-14 심사 요청). 답의 산 페이지 주소는 ?from=mcp - 통계 들어온 곳 "AI 도구(MCP)"(Stats.source). 질문 수는 /stats "AI 도구(MCP) 질문" 도구별 · 산별 · 못 준 수(Stats.mcp, 숫자만 - PC 확인용 routefly-check 뺌).
- 유튜브 영상(2026-11-28 홍TV님 "검색이 잘 되게 만들자"): 대본 전에 검색어부터 고르고 제목 · 썸네일 글 · 설명란 · 챕터 · 해시태그 · 자막(srt)을 tools 저장소 video/youtube/docs/검색-잘되게.md 순서대로 올리기.txt 에 채웁니다. 검색어는 YouTube 자동완성 · Studio 리서치로 확인한 것만. 대본 · 올리기 글은 tools 저장소 video/youtube/docs 에(2026-11-29 routefly docs/youtube 에서 옮김). 자막은 b 방식(한국어 박음 · 한국어 srt 안 올림 · 영어 srt · 영어 제목 · 설명을 늘 함께, 2026-11-28).
  영상 한 편(긴 영상 · 쇼츠 · 썸네일 · 올리기 글 · 블로그)은 tools 저장소 video/youtube/docs/영상-한-편-순서.md 순서대로 합니다(2026-12-07 홍TV님 "영상 작업 시에 모두 같은 방식으로" - 모든 세션 같게).
  영상 목소리: 긴 영상도 홍TV님이 목소리 · 빠르기 · 줄 사이를 정해 주면 PC Claude 가 voice_make.js 로 만들고 홍TV님이 들어 봅니다(2026-12-11 홍TV님 "목소리에 HD 가 추가되어 … 목소리 작업을 내가 하지 않아도 될 것 같아. 목소리를 지정해줄게" - 그 전 2026-12-07 "목소리는 전부 내가 만들거야" 를 바꿈). HD 목소리 이름은 쌍점 꼴(VoiceServlet.VOICE, 2026-12-11)이고, 실제 이름은 voice_make.js --list 에서 고릅니다. 「우리나라 산」 긴 영상은 Adam HD(en-US-Adam:DragonHDLatestNeural) · +10% · 줄 사이 200ms 로 계속(2026-12-13 홍TV님 "산 목소리는 앞으로도 지금처럼 하자" - 묻지 않고 이 값, tools 영상-한-편-순서.md 맨 아래). 쇼츠(산 이야기 포함)는 PC Claude 가 tools video/youtube/scripts/voice_make.js 로 만듭니다(같은 날 "쇼츠 목소리는 너희가 해" - 값은 선희 ko-KR-SunHiNeural +30% · 줄 사이 100ms, 산 이야기 쇼츠도 같음 - 홍TV님 "지금까지 산 쇼츠는 그렇게 했어". 다른 값이 필요하면 홍TV님께 여쭘). 웹은 대본 해설 블록까지.
- 점검 16차(2026-11-29)에 정한 것: 서버 파일 쓰기는 `PrivateFile.write` 하나로(옆 .tmp → ATOMIC_MOVE, 실패하면 tmp 지움) · 출조 포인트 페이지 `/tide/`(TidePointServlet - 계산값(음력 · 물때 · 일출몰)만, 바깥 자료는 tidefly.html) · 대표 사진 800px 판 `img/hero/800/`(docs/hero-photos.md) ·
  공유 링크 Host 허용 목록 `site.hosts`(site.baseUrl 이 빌 때) · 통계 열쇠는 `/stats?login=1` 에서 POST(옛 ?key= 도 당분간) · 운영자 기기 판정은 /stats 를 연 기기 표시(rf-own-hint)가 있을 때만 서버에 물음 ·
  지도 설정 · 코스를 MapLibre 보다 먼저 묻는 머리 스크립트 `js/map-early.js` · 쿠팡 featured 줄 넷째 칸 꼬리표(months= · where=) · 산악회 빈 방(아무도 든 적 없음)은 만든 뒤 48시간에 출발이 7일 넘게 남았거나 출발 2시간 뒤에도 비었으면 정리, 방이 이어지지 않은 사무실은 30일.
- 안전 문구(hike.js 의 `SAFETY_KEY`)를 바꾸면 키의 버전도 올립니다(README).
- `WEB-INF/web.xml` 은 version="6.0"(web-app_6_0.xsd)으로 둡니다. PC 의 Eclipse WTP 가 6.1 을 몰라 "Loading descriptor" 오류가 났음(2026-11-14 PC, 2950077) - 톰캣 11 은 6.0 도 읽음.
- 보안 · 속도 필터: `SecurityFilter`(모든 응답에 보안 헤더, /api · /s 는 IP 마다 분당 120번 남짓 제한), `GzipFilter`(/api 응답 1KB 넘으면 gzip).
  공유 링크 주소는 `site.baseUrl` 설정이 있으면 그것을, 없으면 요청의 Host 를 씁니다(X-Forwarded-Host 는 믿지 않음). 오류 응답에 내부 사정(SQL · 예외 글)을 넣지 않습니다.
- 산 높이(2026-10-16 홍TV님 - 정상 높이는 정확해야 신뢰): 화면의 100대 명산 높이는 `data/peak-elev.json` 의 elev 만 씁니다.
  기준은 ① 정상석에 새겨진 값(src "stone") ② 국토지리정보원 고시값("ngii") ③ 산림청 e-book("ebook" - src 에 없으면 이것). 고칠 때는 elev · src · _fixed(전 → 후 · 근거)를 함께.
  100대 명산 밖 이름난 산(2026-11-27 홍TV님 "만들어야지")은 `data/mountains-more.json`(id · summit · lat · lon - 정상 자리는 원문으로 확인한 것만, wanted 는 넣을 산) - 높이는 같은 peak-elev.json, 영어 페이지 · 가까운 100대 · 가파른 산 순위에는 안 넣음.
  mountains100.json 의 height 는 GPS 높이(약 25m 높음)라 도장 자리 · 정상 자리 점검(`MountainServlet.summitOk`)에만 씁니다. 지점 · 코스 높이는 `Peaks` 가 정상 자리 + 이름이 맞을 때만 공식 값으로 바꿉니다.
- 화면 캐시: html · js · css 는 `NoStaleFilter` 가 no-cache 로 보냅니다. 단 war 를 만들 때(tools/minify/version.js) js · css 주소에 `?v=<내용 해시>` 를 붙이고 `WEB-INF/asset-versions.json` 을 남겨, 지금 판의 `?v=` 요청은 1년 immutable(2026-11-01). 서버가 만드는 화면의 script · link 는 `AssetVersion.of("js/…")` 로 씁니다(표가 없는 이클립스 개발에서는 그대로). 서비스워커(`src/main/webapp/sw.js`)가 캐시하는 모양이 바뀌면 그 캐시 이름(rf-shell-v2 등)의 번호를 올립니다.

## 3. 테스트

- 이 PC: `.claude\run-tests.ps1 [-Only web.WebBasicsTest]` (Maven 없이 javac + JUnit 4, DB 없이 돕니다). 웹(클라우드): `LC_ALL=C.UTF-8 mvn -o test`
  (routefly 는 웹소켓을 안 써서 totonian · investing 과 달리 그대로 됩니다. 한글 파일 이름 때문에 LC_ALL 이 필요합니다).
- 전체 테스트가 모두 통과하는 것이 정상입니다(2026-12-23 기준 858건(클라우드 mvn) - 따라가기 걸은 길이 오차 30m(1분 뒤 50m) 넘는 위치를 말없이 버려 송산 기록이 5분 빈 직선(track/songsan-20261220.gpx, 홍TV님 "GPX 가 이래?") → 첫 점 뒤 오차 100m 까지(오차 30m 넘으면 오차보다 움직였을 때만 · 오차 큰 점의 왕복 튐은 cleanTrack 이 뺌) · GPX 에 점마다 rf:acc · 받은 · 버린 위치 수 drop(RF.dropClean) TrackAccuracyTest 1건(셈은 course-kit.test.js), 857건 - 목소리 만들기 머리 🎙 아이콘이 clipfly 와 다르게 흰 네모로 보였음(css/nav.css 선 아이콘 .ic::before 가 그냥 class="ic" 에도 걸림 → ic-<이름> 이 있을 때만, 홍TV님 "아이콘이 다르다") VoiceIconTest 1건, 856건 - 목소리 만들기에 Google 목소리(Chirp 3 HD, Azure 와 따로 - 이름 …-Chirp3-HD-… 이면 GoogleTts, 설정 voice.google.key 가 있을 때만 목록 뒤 "Google 남자 · 여자 목소리", 글자는 voice.monthMax 로 함께 셈 - PC-225 홍TV님 "붙여", clipfly 95be873 그대로) VoiceGoogleTest 1건, 2026-12-22 기준 855건 - PC 넓은 화면 양옆 광고 자리 중 빈 오른쪽(쿠팡이 왼쪽에 나오는 모든 화면 - 홍TV님 "왼쪽에 쿠팡 광고 잇는 곳에는 오른쪽에는 모두 넣어")에 routefly 광고 영상 소리 없이 저절로(js/ads.js VIDEO · videoRail · youtube-nocookie, 영어 화면은 영어 자막, 애드센스가 없을 때만, 개인정보처리방침 10번 - 영어 /en/m/ 검색 칸 위 ▶ routefly video 줄 MountainEn.INTRO_VIDEO, 홍TV님 "en 에도 넣어야지") AdVideoRailTest 1건(셈은 checkup16-screen.test.js 본문), 854건 - 코스 모음 사용자 매뉴얼 위 따로 줄 ▶ routefly 광고 영상(광고 쇼츠 m8H_qN4twAg, a.adVid - 처음엔 처음이라면 줄 1분 소개였다가 홍TV님 "사용자 매뉴얼 위로" - ManualVideoLinksTest · GuideVideoLinkTest 본문, 수는 그대로), 산 페이지 "신호 없을 때 보기" 단추 모양(mountain.css 에 선택자 없이 남은 한 줄이 다음 .offline button 규칙을 버리게 했음) CssBraceTest 1건, 853건 - 애드센스 세 번째 "가치가 별로 없는 콘텐츠" 뒤 홍TV님 "1,2 둘 다 진행하자": 코스 · 출조 포인트 페이지 noindex · 사이트맵 · 광고 뺌(CoursePageServlet.SEARCH · TidePointServlet.SEARCH = false) · 산 페이지 📖 해설 글로 읽기(data/long-text.json - tools/long-text/make.py 가 tools 대본에서, 새 긴 영상을 공개하면 다시 돌림) AdsenseValueTest 2건, 2026-12-21 기준 851건 - 산 이야기 블로그 글 블로그스팟(hong-tv.blogspot.com/yyyy/mm/이름.html, 14편부터 - 2026-12-21 홍TV님, MountainServlet.blogOk 를 McpServlet 도 씀) BlogspotLinkTest 1건, 2026-12-15 기준 850건 - 2026-12-18 「우리나라 산」 13편 속리산 3판 긴 영상 단추 DDSaJMomT-g · 블로그 2823(MountainLongVideoTest 본문, 수는 그대로), 🤖 AI 창구 날씨 · 안전 · TV 맛집 · 주말 네 도구도 JSON 대신 줄 글(McpMore wxText · safetyText · foodText · weekendText, 구조 답은 받은 JSON 그대로) McpMoreTest 1건, 849건 - 🤖 AI 창구 도구 4 → 17(McpMore · McpApi - 날씨 · 안전 · 코스 · 주차 · 숙소 · 식당 · TV 맛집 · 대피소 · 꽃 단풍 · 산불예방 통제 · 가까운 산 · 주말 · 출조 물때) McpMoreTest 5건, 844건 - 🚻 영어 산 페이지 Restrooms near the summit 칸(Toilets.block en · nameEn · extrasEn) ToiletNearTest 1건, 843건 - 🚻 산 페이지 산 둘레 화장실 칸(Toilets.block) · 따라가기 가까운 화장실 줄(course-kit nearToilets · toiletText, 서비스워커 rf-shell-v481) · AI 답 카카오맵 링크 ToiletNearTest 2건, 841건 - AI 창구 산 둘레 화장실 ToiletDataTest 4건, 837건 - AI 창구 질문 수 /stats McpStatsTest 1건, 836건 - 11 ~ 13편 긴 영상을 비공개로 돌려 월출산 · 무등산 · 속리산 긴 영상 단추를 뺌(MountainLongVideoTest 본문, 수는 그대로), 🤖 AI 창구 /api/mcp McpServletTest 3건, 833건 - 「우리나라 산」 11 ~ 13편 월출산 · 무등산 · 속리산 긴 영상 단추(MountainLongVideoTest 본문, 수는 그대로), 2026-12-13 기준 833건 - 다시 만든 「우리나라 산」 긴 영상 단추를 올린 편부터 다시(1편 북한산 2판 ONp_aT7J_Dc · 2편 도봉산 3Dd1Kq6NXHk, 3 ~ 10편도 - MountainLongVideoTest 본문, 수는 그대로), 블로그 산 이야기 편 10편 주소(shorts.json 첫 영상 blog, 20곳 - MountainLongVideoTest 본문, 수는 그대로), 2026-12-12 기준 833건 - 긴 영상을 모두 비공개로 돌려 이 산 이야기 칸 긴 영상 단추를 모두 뺌 · 블로그 주소는 첫 영상 blog 칸(2026-12-12 홍TV님 "루트플라이 긴 영상 보기 전부 빼줘" - MountainLongVideoTest 본문, 수는 그대로), 산 페이지 이 산 이야기 칸 📝 글로 읽기 - 블로그(shorts.json 첫 영상 blog, 우리 티스토리 주소만 · 새 탭) MountainLongVideoTest 1건, 832건 - 목소리 만들기 ☆ 즐겨찾기 · 읽기 사전 VoiceFavDictTest 1건(뒤에 목소리 만들기를 clipfly 와 같은 소스로 - 옛 voice.js · kit-voice.js 지움, 테스트는 본문만), 831건 - 목소리 이름에 HD 꼴(…:DragonHDLatestNeural, 쌍점 하나) VoiceHdNameTest 1건, 2026-12-08 기준 829건 - 넓은 화면 위쪽 메뉴 줄 붙박이 · 화면 제목 줄은 그 밑 61px Checkup17Test 1건, 2026-12-07 기준 828건 - 산 페이지 코스 칸(section#trails)도 "코스 N개 바로 보기" 단추와 같은 색 Checkup17Test 1건, 827건 - 전 화면으로 그대로(따라가기 지도 ‹ 뒤로 - 우리 화면에서 코스를 열며 들어왔으면 history.back · 산 · 코스 · 출조 포인트 페이지 위 줄 ‹(nav.js backHref) · 아래 탭 코스 찾기 · 로고는 처음 화면(rf-fold-home → course-kit foldMemory 가 펼친 칸 · 자리 지움) · 따라가기 목록 제목 16px) Checkup17Test 1건(셈은 nav.test.js · course-kit.test.js), 2026-12-06 기준 826건 - 가+ · 가++ 는 내 기록의 내용만 키움(위 줄 · 탭 그대로) · 내 기록 단추 높이는 글을 따라 Checkup17Test 1건, 825건 - 선 아이콘(css/nav.css .ic · ic-<이름> - 산악회 방 · 사무실의 글 앞 이모지를 아래 탭과 같은 선 아이콘으로) · 하늘색 주요 단추 글은 var(--onsky)(밝은 모드 흰 글) Checkup17Test 1건, 824건 - 화면 다듬기(위 줄 단추 테두리 없이 옅은 바탕 한 모양 · 제목 16px · 산악회 방 맨 위 링크는 목록 줄 › · 사용법 · 영상은 테두리 단추 한 줄 · 입력 칸 두 칸씩 · 드론 안내 링크 색) Checkup17Test 1건, 823건 - 통계 열쇠는 POST 만(주소 ?key= 404 · 앱 열쇠 칸 about.js 도 POST · 통계 화면 5분 새로 고침이 다시 보내지 않게) Checkup17Test 1건, 822건 - 방 만들기 사용법 · 영상 단추 사이 Checkup17Test 1건, 821건 - 점검 17차 2단계(광고 화면 CSP 는 모두 좁은 애드센스 곳 ADS_SRC 한 벌 · 누르는 자리 44px · 글 거르기 다섯 글자 · hike.js 거리 셈은 RF.distM · 글자 크기 단계 · 산행 이어 하기 값 맞춤) Checkup17Test 3건, 818건 - 점검 17차(통계 하루 화면 칸 한도 PAGES_MAX · 산 페이지는 200 · 304 만 셈 · 위 줄 ☀ 가 폰 상태줄 색도 · 도장 증서 링크 밝은 모드 색) Checkup17Test 3건, 815건 - 지도 화면(기록 보기 · 공개 기록 · GPX 편집 · 안내도 · 노선) 위 줄 ☀ · 가 · EN MapTopBarsTest 3건 · 게임 첫 화면은 목록만 GamesHomeTest 1건 · 통계 · 목소리 만들기 · 404 에 공통 메뉴 NavOperatorPagesTest 2건 · 회사 사무실 받은 시각 위 줄 OfficeUpdatedTest 1건, 808건 - 공통 메뉴(js/nav.js · css/nav.css - 폰 폭은 아래 탭 5칸 코스 찾기 · 따라가기 · 내 기록 · 산악회 · 더보기(2026-12-06 홍TV님 "100대 명산 빼고 더보기 바로 왼쪽에 산악회" - 100대 명산은 더보기 첫 줄), 넓은 화면은 위쪽 줄, 2026-12-06 홍TV님 "두 번째 화면(따라가기 지도)은 제외하고 모든 화면에" - 산악회 · 안내 · 약관 · 지도 화면(3D · 안내도 · 노선 · GPX 편집 · 기록 보기 · 공개 기록은 html.rfNavMap - body 를 메뉴만큼 줄인 고정 칸)에도, 따라가기 지도 · 산행 중 · 산악회 줄 · 3D 영상 찍기에서는 숨김, 코스 찾기 · 산 페이지(한 · 영) · 코스 페이지 · 출조 포인트(/tide/)도 서버가 그리는 같은 위 줄(MountainServlet.topBar → .rfBar, 단추는 nav.js fillBars - "‹ 코스 모음 · ‹ 산" 링크와 course-kit langToggle 은 뺌, 2026-12-06 홍TV님 "산 페이지 · 코스 페이지도 같은 줄로"), 📒 내 기록은 따라가기 위 창이 아니라 따로 된 전체 화면(#rec · 뒤로 가기로 목록, 위 줄은 산악회 방 #top 과 같은 #recTop - 제목 · ☀ · 가 · EN, 탭이 보이면 "‹ 따라가기 목록으로" 숨김), 코스 모음(/m/ · /en/m/)은 산 고르기만 - 위 · 아래 따라가기 단추 · 출조 · 드론 줄 · 카드(GPX 열기 · 산악회 · 사무실 · 안부 · 별거별거 · 게임) · 오늘의 한마디는 뺌(2026-12-06 홍TV님 "작업해") - 입구는 공통 메뉴 더보기(맨 아래 글 링크 줄도 "없어도 되겠어" 로 뺌), 따라가기 목록 아랫줄(사용법 · 약관 · 산악회 · 의견)과 위 "⛰️ 코스 모음 ›" 도 뺌 - ❓ 사용법은 단추 줄(#pickHelp), 말 바꾸기는 제목 줄 EN / 한(.pickLang), 탭이 있는 화면의 "‹ 뒤로" · "‹ 코스 모음" · "‹ 목록" · ✕ 도 뺌(안내 · 약관 · 산악회 · 사무실 · 도장 · 별거별거 · 안부 · 게임 · 의견 · 출조 · 드론 - 산악회 방은 사무실에서 연 방의 "‹ 사무실" 만, 사무실이 연 방 표시는 사무실 화면 pageshow 때 지움, 2026-12-06 홍TV님 "그렇게 해") - 지도 화면의 "‹ 목록 · ‹ 뒤로" 는 화면 안 지도 ↔ 목록이라 남김, 화면 위 줄 통일(2026-12-06 홍TV님 "왠만한 것은 디자인을 통일하자" → "A 줄 모양으로 모두" - 산악회 방 #top 과 같은 높이 61 줄: 제목 + ☀ 40 · 가 · EN 44, 공통은 css/nav.css .rfBar · RF 가 없는 화면 단추는 nav.js fillBars(data-rfbar · data-rfbar-lang) - 출조 · 드론 · 도장 · 별거별거 · 안부 · 게임 · 사무실 · 의견 · 안내 · 약관 · 인솔자 사용법, 출조 · 드론의 큰 로고 줄 · 한|EN 알약은 뺌), 운영자 묶음은 rf-own-hint 기기만 - 2026-12-06 홍TV님 "1, A 로") NavMenuTest 2건(셈은 nav.test.js), 2026-12-05 기준 806건 - 목소리 만들기 실패해 멈추면 그 줄로 스크롤(showLine, clipfly voice-page.js 도 같게) VoiceFailScrollTest 1건, 2026-12-04 기준 805건 - 올린 코스의 길 출처(GPX 편집 올리기 창 "길 출처" 칸 - 💾 코스 GPX 머리 · 안내도 코스 번호에서 저절로, 잇기는 합침, 고쳐도 됨 → course-makers.json "from" → "만든 이: routefly · 길: …", 2026-12-04 홍TV님 선자령 한 바퀴) UploadRouteSourceTest 2건(셈은 course-kit.test.js gpxSource · mergeSource), 2026-12-03 기준 803건 - 산 페이지 첫 줄 "코스 최고점" 은 정상에 가는 코스만(summit_off · summit_miss 뺌 - 백운산(포천) 848m) CourseTopSummitOffTest 1건, 802건 - 로그 열쇠 access 요약에 /api 이름별 요청 · 곳 · js 없는 사람 쪽 · 429 LogKeyAccessTest 1건, 2026-12-02 기준 801건 - 점봉산 정상 통제 ⛔ 알림(mountains100.json closed) · 정상 쪽 산림청 코스 frst-428104601-* 산 페이지에서 빼기(hide, MountainServlet.unhidden) · 도장 자리 곰배령은 갈 수 있는 곳(pin_open - Peaks.named · markOff 는 대암산과 달리 그대로, MountainServlet.closedPin) - 배치 Mountains100 CLOSED · HIDE · PIN_OPEN 과 같은 값, JeombongClosedTest 1건(2026-12-02 홍TV님 "추천대로 진행해" - 정상 통제 산 문답은 "정상까지" 대신 도장 자리 "곰배령까지" · 대암산 "대암산 정상까지", 영어 "the end point below the closed summit" - MountainServlet.goal), 800건 - 목소리 만들기 ☀ / 🌙 밝은 · 어두운 화면(rf-theme · js/kit-voice.js 의 RF.themeButton, clipfly 와 같게) VoiceThemeTest 1건, 799건 - 팔영산 정상 자리 깃대봉(OSM 봉우리, 예전 두류봉 6봉) · 운악산 두 번째 정상 비로봉(가평 코스 끝) PalyeongUnaksanSummitTest 2건(배치 Mountains100 PIN · ALT 와 같은 값), 797건 - 애드센스 사이트 확인 meta(설정 adsense.client 가 있을 때만 산 · 코스 페이지 <head>, Ads.accountMeta) AdsenseAccountMetaTest 1건, 2026-12-01 기준 796건 - 목소리 만들기 만든 소리 저절로 남기기 · 새로고침 때 되살리기는 VoiceSaveTest 본문, 산 페이지 이 산 이야기 칸 긴 가로 영상 단추(shorts.json 첫 영상 long - 북한산 서울 근교 산 1편) MountainLongVideoTest 1건, 2026-11-30 기준 795건 - 목소리 만들기 clipfly 와 맞춤(.rfvoice 견줘 듣기 목소리 · 다른 글을 통째로 붙이면 이어 듣기를 처음으로) VoiceClipflySyncTest 1건(셈은 voice.test.js isNewText, 2026-12-01 ✎ 해설로 단추도 이 테스트 본문), 794건 - 천관산 정상 자리를 연대봉(산림청 코스 끝점 34.531940, 126.919170)으로 CheongwanSummitTest 1건, 793건 - 팔공산 1193 · 금정산 801 정상석 높이 PeakElevStoneTest 1건, 792건 - 통계 사람 확인 순위: 코스 이름 · 이름 없던 화면 · 접기 StatsHumanFoldTest 1건, 2026-11-29 기준 791건 - 배포 뒤 메모리 넘침(산 페이지 HTML 담기 쪽 · 글자 상한, 순위 첫 셈 점 나눠 받기) · "혹시 ○○산?" 소리 가까운 쪽 Checkup16Test 1건, 790건 - 점검 15 · 16차 2 ~ 6단계 서버 Checkup16ServerTest 4건(방 rev 는 checkup16-server.test.js) · 화면 Checkup16ScreenTest 4건(화면 조각은 checkup16-screen.test.js) · 영어 산 페이지 data-park Checkup16Test 1건, 781건 - 점검 16차 1단계(인솔자 SOS 띠 · 귀가 알림 · 위치 권한 다시 · 받는 사이 코스 · 사진 메모 · 알림 번호 · 사무실 · 출조 알림 · 이름난 산 passes · /48 1/2 · 목소리 Azure 셈) Checkup16Test 1건(내 기록 ✕ 지우기는 review11.test.js), 780건 - 점검 15차 1단계(이름난 산 "정상에 안 감" · 목소리 한 달 60만 자 · IPv6 /48 하루 몫 · 서비스워커 /stats · 따라가기 저장 단추 · start 겹침) Checkup15Test 4건(받는 중 코스 바꾸기는 review11.test.js), 2026-11-28 기준 776건 - 목소리 만들기 ⬇ 영어 srt(🌐 영어 자막 글 칸 - 지금 소리의 줄 시각 그대로, 줄 수가 다르면 안 만듦 · 산 이름마다 남김) VoiceEnSrtTest 1건(셈은 voice.test.js enSrt), 775건 - 목소리 만들기 여러 언어 목소리(ko-KR 10 뒤에 SecondaryLocaleList 에 ko-KR 이 있는 56, SSML <lang xml:lang="ko-KR">, 🌐 표시) VoiceMultilingualTest 2건(Korea Central 실제 응답 voice/voices-list-koreacentral.json · 글은 voice.test.js voiceLabel), 773건 - 목소리 만들기 ▶ 이어 듣기 [n]번(적은 번호 줄부터, Enter 도) VoiceFromLineTest 1건(셈은 voice.test.js lineStart), 772건 - 기능별 매뉴얼 5편 링크(코스 모음 "▶ 기능별 사용법 5편" 펼침 · 따라가기 · 기록 보기 · GPX 편집 · 산악회 방) ManualVideoLinksTest 2건, 770건 - GPX 열기 파일 고르기에 application/octet-stream(안드로이드는 .gpx 를 그렇게 다뤄 회색으로 못 골랐음 - 따라가기 · 3D · GPX 편집 · 기록 보기) GpxAcceptAndroidTest 1건, 769건 - 목소리 만들기 📂 열기 · 저장한 산은 해설 칸 1번 줄부터 VoiceOpenTopTest 1건, 768건 - 목소리 만들기 쉼만 넣기 낱말{,} · 낱말 {,}(소리만 쉼표, 자막 그대로 - voice.test.js) VoicePauseCommaTest 1건, 767건 - 다른 코스를 열면 앞 코스 "🎉 도착!" 띠를 치움 HikeArrivedResetTest 1건, 766건 - 순위의 가장 가파른 코스 링크(?c=코스 id#trails) · 산 페이지는 그 코스를 맨 위로 · 🧗 표시(mountain.js · mountain-en.js) SteepRankTest 1건, 765건 - 🧗 가파른 산 순위를 파일(stats.dir 의 steep-rank.json)에 남겨 기동 때 읽고 하루 한 번만 다시 셈 SteepRankTest 1건, 764건 - 이름난 산 133곳(북악산 · 백양산 · 혈구산 더함, 삼성산 서울)은 MoreMountainsTest 본문, ▶ 산에서 궁금한 것(data/curious.json - 코스 모음 칸 · 산 페이지 문답 at 자리에 한 줄 · 영상 링크, 정상석 GPS 쇼츠부터) CuriousShortsTest 5건(PC run-tests 셈 759 + 5 = 764 - 클라우드 mvn 도 764. 전에 765 로 본 것은 지난 surefire-reports 가 남아 있던 탓: 클라우드는 target/surefire-reports 를 지우고 돌리고 mvn 종료 코드를 봄), 759건 - 100대 명산 밖 이름난 산(data/mountains-more.json - 산 페이지 · 코스 모음 "⛰️ 이름난 산" 칸 · 코스 화면 · 공유 그림 · 사이트맵, 한국어만) MoreMountainsTest 1건, 758건 - 코스 모음 🥾 종주 > 이름난 종주는 코스마다 줄(series.json fixed · names · routes(들머리 → 거치는 곳 → 날머리 · 거리) · videos(▶ 3D 영상) → ../c/ · ../../c/, 육구 · 설악 3개 더해 8개 - 전에는 빈 노선 안내도) TraverseListTest 1건, 757건 - 목소리 만들기 💾 저장은 저장할 곳을 고르는 창으로 .rfvoice 파일(글 · 설정 · 소리) · 📂 열기로 소리까지 VoiceFileSaveTest 1건(파일 셈은 voice.test.js projFile · readProj), 756건 - 목소리 만들기 💾 저장(글 · 목소리 · 빠르기 · 만든 소리를 산 이름으로 IndexedDB rf-voice) · 열면 소리까지 VoiceSaveTest 1건(열쇠 셈은 voice.test.js projKeys), 755건 - 목소리 만들기 📂 열기(대본 md 해설 블록 · srt · txt) · 산마다 저장(rf-voice-text:<산>) · 기록 보기 알림은 우리 글자 창 VoiceOpenTest 2건(셈은 voice.test.js fromFile · savedNames), 753건 - 매뉴얼 화면 대조: 3D 영상 묻는 글 "이 화면으로 돌아옵니다" · 기록 보기 묻는 창은 우리 글자 창 · 등록 요청 창과 GPX 편집 처음 안내의 보내는 것(메모 칸은 감, 사진 메모는 안 감) ManualTextFixTest 1건, 752건 - 산 페이지 첫 줄 최고봉 · 오를 수 있는 정상(도봉산 "최고봉 자운봉 740m · 오를 수 있는 정상 신선대", peak-elev.json top) DobongTopTest 1건, 751건 - 산 페이지 소백산 비로봉 두 번째 정상 자리(alt) · 코스 최고점은 이 산보다 30m 넘게 높은 종주를 뺌(도봉산 836m) SobaeksanSummitTest 2건, 749건 - 목소리 만들기 멈춘 뒤 글을 고치고 이어 듣기는 멈춘 줄의 처음부터 VoiceResumeEditTest 1건(셈은 voice.test.js resumeFrom), 748건 - 목소리 만들기 읽는 말 주황 { } · 해설 칸 줄 번호 VoiceGutterTest 1건(셈은 voice.test.js lineNumbers), 747건 - 목소리 만들기 이번 달 글자를 파일에 남김 · "전에 쓴 것 · 이번 작업 · 남은 것" 표시 VoiceUsageTest 1건(글은 voice.test.js usageText), 746건 - 코스로 올릴 이름 "정상 · 거치는 곳" 칸 60자 StudioViaLengthTest 1건, 745건 - 3D 영상 준비 창에 💾 저장 · 저장 안 함 VideoSaveChoiceTest 1건, 744건 - 기록 보기 구간을 공단 탐방로 갈림길(처음 · 끝)에서도 · 같은 곳을 두 번 지나면 두 번 끊음 · 같은 자리 두 이름은 선에 가까운 것 · 탐방로 끝 50m 안 지점 이름(설악 "소공원 → 희운각대피소" 끝 = 무너미고개) TripJunctionSegTest 1건(셈은 course-kit.test.js trailEnds · trackSegments), 743건 - 안내도 "‹ GPX 편집" 은 들어온 GPX 편집으로 되돌아가고 GPX 편집 "‹ 뒤로" 는 처음 연 화면으로(rf-studio-from) StudioGuideLoopTest 1건(판정은 studio-from.test.js), 742건 - 3D 영상은 시각 있는 걸은 기록만 처음 · 끝 300m 자름(시각 없는 코스 파일은 그대로, course-kit.test.js flyTrack · VideoKitTest 본문), 정상을 넘어 반대쪽으로 내려가는 종주는 적힌 방향 그대로(정상에서 시작하는 코스만 뒤집음) SummitStartFlipTest 1건, 741건 - GPX 편집 → 안내도의 위 단추 "‹ GPX 편집" StudioGuideBackTest 1건, 740건 - 목소리 만들기 전체 듣기 읽는 줄 따라가기 VoiceFollowTest 1건(셈은 voice.test.js lineAt), 739건 - 사람 확인 순위(산 · 영어 산 · 코스 · 화면별, 화면 js 가 돈 사람만) JsRankTest 1건, 738건 - 올린 종주(u-)는 들머리가 멀어도 정상을 지나면 산 페이지에 UploadedRidgeTest 1건, 737건 - 코스 모음 첫 화면 영상 단추 GuideVideoLinkTest 1건, 736건 - 회사 사무실 방 카드 PartyOfficeCardTest 1건, 735건 - 인솔자 회원 명단 폰 폭 카드 PartyListPhoneTest 1건, 734건 - 코스 보기 3D 영상은 촬영 · 연 GPX 파일 🥾 따라가기 TripOpenFollowTest 1건, 733건 - 페이스북 링크 FacebookLinkTest 1건, 732건 - 광고 카드 누름 자리별 AdClickTest 2건 · 코스 보기 들머리 날씨 TripWxTest 1건, 729건 - 기록 보기 오른쪽 칸 광고 카드 PickWideAdsTest 1건, 728건 - 산악회 · 게임 화면 PC 양옆 광고 · 산악회 넓이 760px 는 PickWideAdsTest 본문, 도장 · 별거별거 · 출조 · 드론 PC 양옆 광고 PickWideAdsTest 1건, 727건 - 산 페이지 PC 양옆 광고 PickWideAdsTest 1건, 726건 - 점검 14차 Checkup14Test 단계마다 1건(1 ~ 4단계), 722건 - 따라가기 목록 PC 760px · ▶ 따라가기 · 코스 모음 · 따라가기 목록 PC 양옆 광고(따라가기 지도 화면은 없음) PickWideAdsTest 2건, 720건 - 📂 GPX 열기로 연 파일도 📐 GPX 편집 TripFileEditTest 1건, 719건 - 내 기록 창 닫으면 주소 #rec 지움 HikeRecHashTest 1건, 718건 - 코스 기록 보기 trip.html?c=(누구나 · 받아도 되는 코스만 💾 · 운영자만 📐 편집) TripCourseTest 1건(출처 판정은 course-kit.test.js courseGpxFree), 717건 - 기록 보기 📐 GPX 편집 · 손님 📮 등록 요청 StudioRecordTest 1건, 716건 - GPX 편집 바탕 "우리 지도" StudioOurMapTest 1건, 715건 - 기록 보기 마우스 따라가기 · 요약 타일 TripHoverTest 2건, 713건 - GPX 편집 화면은 운영자 기기만(StudioFilter) StudioFilterTest 1건, 712건 - 따라가기 목록 📐 GPX 편집(운영자 기기만) HikeStudioLinkTest 1건, 711건 - 산 페이지 🛩 3D 종주 영상(data/flights.json) · 기록 보기 예시 MountainFlightTest 1건, 710건 - 한라산 대피소 따로(data/halla-shelters.json, 지도 표시에만) HallaShelterTest 1건, 709건 - 우리 지도 패키지(tools 저장소 map/rfmap → vendor/rfmap-1.1.8, sync.js) RfmapJsTest 1건(패키지 테스트 rfmap.test.js 복사본), 708건 - 바탕 지도 2단계(우리 PMTiles 를 기록 보기에, 설정 map.basemap.url) BasemapTest 2건(지도 모양은 course-kit.test.js vectorStyle), 706건 - 산행 끝 창 맛집 · 숙소 · 후원 + 📺 TV 맛집 api/food(프로그램 4개 · 30km 사각형 · 음식점만) FoodServletTest 3건, 703건 - 맛집 카카오맵 앱 둘레 검색은 VideoKitTest 본문 · course-kit.test.js, 시험 걷기 중 출처 한 줄 VideoKitTest 1건(이름 없는 GPX 는 파일 이름 - course-kit.test.js), 702건 - 기록 보기 trip.html VideoKitTest 1건, 701건 - 내 기록 GPX 보내기 · 사진 든 GPX VideoKitTest 1건(셈은 course-kit.test.js recordGpx · gpxRecord), 700건 - 산행 끝 맛집은 그 동네로 VideoKitTest 1건, 699건 - 사진 넣기 · 영상용 · 공개 기록 VideoKitTest 5건(사진 자리 셈은 course-kit.test.js), 694건 - 산악회 결정(QR 1시간 · 사무실 고치기 · 취소 사유 30일 · 확인자료 방 만든 때 · 영어 글) PartyDecisionTest 6건(party-en.test.js), 688건 - 앱 GPX 로 처음 열 때 따라가기에 머묾 AppGpxEarlyTest 1건(early-gpx.test.js), 687건 - 산악회 점검 PartyCheckupTest 2건(SOS · 알림은 party-sos.test.js), 685건 - 카톡 → 크롬 # 되돌리기 NoKakaoJsTest 1건(no-kakao.test.js), 684건 - 산 페이지 코스 이름 링크 MountainCourseLinkTest 1건, 683건 - GPX 편집 찾기 · 내 위치 · 이 산 GPX 만들기 StudioFindTest 1건, 682건 - 우리 서버 OSM 걷는 길 WalkWaysServletTest 3건, 679건 - 연 GPX 점검 HikeGpxCheckTest 1건(셈은 course-kit.test.js), 678건 - 앱 GPX 받기 AppGpxOpenTest 1건, 677건 - GPX 편집 그린 곧은 선 StudioStraightTest 1건(점 채우기는 course-kit.test.js), 676건 - 산악회 방침 문구 PartyPrivacyTextTest 1건, 675건 - 내 기록 사진 → 지도 HikeNoteMapTest 1건, 674건 - 내 기록 그래프 속도 HikeSpeedGraphTest 1건(셈은 course-kit.test.js), 673건 - 내 기록 이동 · 휴식 시간 HikeMoveStatsTest 1건(셈은 course-kit.test.js), 672건 - 따라가기 거리 재기 HikeMeasureTest 1건(셈은 course-kit.test.js), 671건 - 따라가기 등고선 HikeContourTest 1건, 670건 - 산 페이지 주소 끝 빗금 MountainSlashTest 1건, 2026-11-21 기준 669건 - 대표 사진 여러 장 무작위 MountainHeroTest 1건, 668건 - 대표 사진 · 공유 그림 MountainHeroTest 3건, 665건 - 산 페이지 칸 제목 · 글꼴 MountainTitleTidyTest 2건, 663건 - 앱 화면 밝은 · 다크 모드 RouteflyThemeTest 1건, 662건 - 산 · 코스 페이지 밝은 · 다크 모드 RouteflyThemeTest 2건, 660건 - 산 페이지 코스 줄 정리 MountainRowTidyTest 2건, 658건 - 코스 넣는 시각 안내 매시 37분 StudioListRemoveTest 1건, 657건 - GPX 편집 목록 줄마다 ✕ StudioListRemoveTest 1건, 656건 - 오늘 접속 분석 로봇 브라우저 글 AccessTest 1건, 655건 - 목소리 만들기 VoiceServletTest 3 · VoiceJsTest 1(voice.test.js)건, 651건 - 산 페이지 칸 접기 MountainFoldTest 1건, 650건 - 3D 영상 모드 VideoModeTest 1건, 649건 - 정상에 안 가는 옆 봉우리 코스 SummitOffTest 2건, 2026-11-19 기준 647건 - 산 페이지 쇼츠 링크 MountainShortsTest 1건, 646건 - 잘못 놓인 대피소 이름 ShelterPlaceTest 2건, 644건 - 도착 문자 ArriveSmsTest 1건, 643건 - 대피소 칸 · 예약 카드 ShelterLinkTest 3건, 640건 - 대피소를 지나는 코스 찾기 ShelterSearchTest 1건, 639건 - 기상청 API허브 쉬기 KmaRestTest 1건, 638건 - 점검 13차 CheckupRound13Test 1건, 637건(CSV 저장 권유는 FlyExtrasTest · node 테스트 본문에) - 드론 필기 문항 페이지 · 사이트맵 DroneQuizPageTest 1건, 636건 - CSV 되살리기 · 점검 공역 · 점수 · 아침 알림 · 이어 풀기 1건, 635건 - 공역 새로 받기 1건, 634건 - 앱 바로가기 세 곳 1건, 633건 - 코스 모음 접는 칸 간격 1건, 632건 - 드론 · 출조 더하기 FlyExtrasTest 2건, 630건 - 점검 12차 4단계 1건, 629건 - 점검 12차 3단계 1건, 628건 - 점검 12차 2단계 1건, 627건 - 점검 12차 1단계 CheckupRound12Test 4건, 623건 - dronefly 문화재보호구역 HeritageServletTest 3건, 620건 - dronefly 도는 표시 1건, 619건 - dronefly 항공촬영 칸 1건, 618건 - dronefly 드론원스톱 안내 1건, 617건 - dronefly 공역 지도 1건, 616건 - dronefly 길찾기 · 티맵 1건, 615건 - dronefly 한/EN · 가 1건, 614건 - dronefly 그림 1건, 613건 - dronefly DroneAirspaceTest 1 · DroneflyJsTest 1(dronefly.test.js) · DroneflyPageTest 2건, 609건 - 드론 V-World 오류 판별 DroneProbeTest 1건, 608건 - 모드 단추 아이콘만 1건, 607건 - 한/EN 모양 1건, 606건 - tidefly 찾기 Enter 1건, 605건 - tidefly 지역 순서 1건, 604건 - 산악회 줄 덮음 1건, 603건 - 끝낸 산행 알림 1건, 602건 - 데이터 삭제 요청 안내 1건, 601건 - 남은 제안 E · 곧은 선 막기 4건, 597건 - 점검 11차 CheckupRound11Test 13건(review11.test.js 포함), 584건 - 안내도 길 → GPX 편집 1건, 583건 - 올림 폴더 권한 CourseUploadPermTest 1건, 582건 - 물때표 띠 숨은 글 1건, 581건 - 자르기 밀대 10m 단추 1건, 580건 - 점검 10차 E · F · G 3건(FishNearTest 2 · CheckupRound10Test 1) · D 1건 · C 4건 · A · B CheckupRound10Test 5건 · 섬 이름 찾기 · 먼바다 규칙 · 철 날짜 · 레이더 다시 받기 4건 더함, 563건 - 금어기 LawTest 2건 · 어종 찾기 SpotsTest 1건 · 물때표 폭 · 물때 폴더 · 포털 429 · 뜰 때 시작 TideflyLayoutTest 4건 · 국가어항 PortsTest 5건 · 지방어항 1건 · 갯바위 · 선상 SpotsTest 5건 · 출입통제 ClosedTest 2건 더함, 541건 - 타이드플라이 35건 · 입구 · 머리 3건 포함(tidefly 패키지 · tidefly.test.js), 2026-11-13 기준 484건 - 점검 8차 화면 조각은 review8.test.js, 코스 정확도 점검은 CourseAccuracyTest · course-accuracy.test.js). 하나라도 실패하면 새로 깨진 것이니 고칩니다.
- 점검 단계마다 테스트 클래스를 둡니다(`CheckupStage1Test` 버그 · `CheckupStage2Test` 속도 · 호출 · `CheckupStage3Test` 화면 · 보안) - totonian 의 `VoidBulkV4435Test` 같은 방식.
- 내 기록은 IndexedDB(`rf-records`), 사진은 IndexedDB(`rf-photos`), 걷는 중 저장분은 localStorage(`rf-hike-<코스>` · `-track` · `-notes`, 하루 지나면 지움).
- course-kit.js 순수 함수는 `src/test/js/course-kit.test.js` 를 node 로 돌립니다(`CourseKitJsTest` 가 부름, node 가 없으면 건너뜀).
- course-kit.js 를 고치면 `node tools/kit-split/split.js` 로 화면별 작은 파일(js/kit-m.js 산 페이지 · kit-party.js 산악회 방 · kit-tools.js 별거별거 · kit-anbu.js 안부 · kit-studio.js GPX 편집 · kit-route.js · kit-series.js · kit-park.js · kit-hike.js 따라가기 · kit-app.js 3D · kit-tidefly.js · kit-dronefly.js)을 다시 만듭니다(2026-10-30, 따라가기 · 3D 는 2026-11-07 - 이제 화면은 모두 kit-*.js 를 받고 course-kit.js 는 원본 · 테스트용).
  그 화면이 쓰는 RF 함수만 남긴 만든 파일이라 직접 고치지 않습니다. 안 맞으면 node 테스트가 "원본과 다름" 으로 실패합니다.
- 테스트 데이터는 만들거나 받으면 바로 커밋합니다.

## 4. 비밀값

- 실제 설정(`C:\GH\config\routefly\config.properties` 또는 `-Droutefly.config=`)은 저장소에 없고, 읽거나 만들지 않습니다. 예시는 `src/main/resources/config.properties.example`.
- 키: `db.url` · `db.user` · `db.password` · `map.vworld.key`(브라우저로 나가는 키) · `map.dem.url`. 키 값을 코드나 대화에 적지 않습니다.

## 5. 웹(클라우드)에서 작업할 때

- DB · 톰캣은 웹에서 닿지 않습니다. 코드 수정과 테스트까지 하고 커밋 · push 합니다.
- 배포(홍TV님 PC 에서 pull → 이클립스 F5, http://localhost:8080/routefly/)와 화면 · 로그 확인은 홍TV님 PC 의 Claude 가 합니다.
  로컬 배포는 PC 가 작업을 받으면 저절로, "배포해" 는 운영 배포(2026-12-07 홍TV님 - 8장 "로컬 배포는 저절로").
  마지막에 "홍TV님 PC 의 Claude 가 할 것" 으로 무엇을 확인하면 되는지 적어 둡니다.
  제목 줄까지 코드 블록 안에 넣어 한 번에 복사되게 합니다(2026-10-12 홍TV님).
- DB 표를 바꾸면 routefly-batch 의 `sql/route_ddl.sql` 에 남기고 "홍TV님이 실행할 것" 으로 적습니다.
- 휴대폰 알림(PushNotification)은 홍TV님 결정 · 승인이 필요할 때만 한 줄(할 일부터, 200자 안). 작업이 끝났다는 알림은 보내지 않음(결과는 전달 문서에) - tools 세션-운영.md 4장(2026-12-14, 2026-10-11 "마쳤을 때도" 를 바꿈).

## 6. 안드로이드 앱(app/)

- Capacitor 8. 서버의 hike.html 을 띄우고(`capacitor.config.json` 의 server.url), 앱 기능(백그라운드 위치 · 음성 · 공유)은 hike.js 가 `window.Capacitor` 가 있을 때만 씁니다. 브라우저 동작은 바뀌면 안 됩니다.
- 빌드는 홍TV님 PC 의 Android Studio 에서 합니다(클라우드에는 안드로이드 SDK 가 없음). 순서는 app/README.md.
- 서명 키(.jks) · 키 비밀번호는 저장소에 넣지 않습니다.

## 7. 관련 저장소

- routefly2 저장소(2026-12-06 새 판 작업 자리)는 v504.53 에서 이 저장소로 다시 합쳤습니다(2026-12-06 홍TV님 "옮기자"). 이제 작업은 이 저장소에서만 합니다.
  routefly2 는 되돌릴 때를 위해 한동안 그대로 둡니다(더 고치지 않음).

- routefly-batch: 코스를 만들어 DB 에 담는 배치(fxms 프레임워크 - 클라우드에서는 빌드 안 됨). 표 · 칸 이름을 바꾸면 양쪽을 함께 고칩니다.

## 8. PC 에서 작업할 때 (PC Claude)

홍TV님 PC 의 Claude 가 지킬 것입니다(2026-10-11 PC 메모에서 옮김). 웹(클라우드) Claude 는 참고만 합니다.

### 보고
- 보고 끝에 늘 "웹 Claude 에게 전할 말" 코드 블록을 붙입니다(홍TV님이 웹으로 옮겨 붙임).
- 승인 창 · 터미널 대화 상자는 PC Claude 가 볼 수 없습니다. 떴는지는 홍TV님께 묻습니다.
- 메모 · 코드 주석에 남은 "사장님" 은 예전 호칭입니다. 고치지 않습니다.
- 세션은 그 저장소 폴더에서 엽니다. `.claude/settings.json` 과 메모는 세션을 연 폴더 것만 적용됩니다.
- 휴대폰 알림(PushNotification)은 홍TV님 결정이 필요할 때만(한 줄, 할 일부터, 200자 안) - 긴 작업이 끝났다는 알림은 안 보냄(tools 세션-운영.md 4장, 2026-12-14).
- 새 세션은 원격 제어(Remote Control)에 자동 연결되도록 데스크톱 앱 설정을 켜 둡니다(2026-10-11 홍TV님 요청).

### 승인 · 금지
- 명령은 묶어 써도 됩니다(반복문 · 파이프 · ; 이음 - 2026-11-07 홍TV님 "묶어서 작업 해. 승인할게"). 승인 창은 홍TV님이 누릅니다.
  다만 서버 배포 · push · 서버 설정 바꾸기는 따로 떼어, "배포해" 같은 허락 뒤에만 합니다.
- 로컬 배포는 저절로(2026-12-07 홍TV님 "앞으로 작업을 하면 로컬은 자동으로 배포를 해야지. 그래야 내가 보고 운영에 배포하든 말든 하지"):
  웹 Claude 가 보낸 작업(커밋)을 받으면 PC Claude 는 pull → 테스트 → 로컬 톰캣(wtpwebapps\routefly) 복사 배포 · 확인까지 허락 없이 바로 합니다.
  단 그 커밋 전체 테스트가 모두 통과했을 때만, 한 번에 한 세션만(C:\GH\workspace\.배포중.txt) - tools 세션-운영.md 3장(2026-12-14 홍TV님 "응 로컬 톰캣은 묻지 말고 배포해").
  홍TV님 "배포해" 는 운영 서버 배포를 뜻합니다(운영 배포 때도 로컬 복사를 함께 - 아래 "배포" 줄). 웹 Claude 의 "할 것" 코드 블록도 이 뜻으로 씁니다.
- 접근할 수 있는 폴더: `C:\GH\workspace`, `C:\GH\tomcat`, `D:\nginx-1.30.5\conf`, Claude 메모 폴더.
  그 밖은 guard.ps1 훅이 막습니다(`C:\GH\config`, 배치 `deploy\conf` 의 batch.properties · databases.xml, tomcat-users.xml, Temp · AppData 등). 밖이 꼭 필요할 때만 승인을 요청합니다.
  허락 받은 폴더 밖은 이름 검색(Get-ChildItem -Recurse 등)도 하지 않습니다. 필요하면 어느 폴더를 볼지 홍TV님께 먼저 묻습니다
  (2026-10-20: 백업 zip 을 찾느라 묻지 않고 E:\ · C:\GH\ · D:\ 를 이름 검색함 - 사과하고 이 줄을 넣음).
- 배포 전용 열쇠(`C:\GH\workspace\.deploy-key`)는 홍TV님이 "배포해" 라고 할 때만 PC Claude 가 씁니다(docs/deploy-key.md - 서버 deploy 계정은 deploy · rollback · status 만, 2026-10-27).
  2026-11-04 홍TV님 "폰에서 PC Claude 에게 배치 배포": 같은 열쇠로 배치도 - "배포해" · "배치 배포해" · "배치 돌려" 일 때 routefly-batch `bin\deploy-batch.ps1 -Batches <배치>`
  (jar 올리기 + --once, 끝날 때까지 기다려 로그 끝 줄 보고). `-AllowDelete` 는 홍TV님이 그 수를 승인한 때만. 결과는 전달 문서에(시작 · 끝 휴대폰 알림은 안 보냄 - tools 세션-운영.md 4장).
  메인 .pem · `C:\GH\config` 는 그대로 금지입니다(target\deploy-*.ps1 처럼 메인 열쇠를 쓰는 스크립트는 홍TV님만).
- 서버 정기 점검(2026-10-31 홍TV님): 매일 21:00 받아 오기(routefly-pull)가 logview `health` 를 돌려 `routefly-batch\work\health\latest.txt` 에 남깁니다.
  끝 줄이 `HEALTH WARN …` 이면 PushNotification 으로 홍TV님께 한 줄(무엇이 문제인지 쉬운 말로) - 보안 업데이트 · 재부팅은 홍TV님이 서버 터미널에서(`sudo apt upgrade` · `sudo reboot`, 사용자가 적은 새벽).
- 로그 읽기 전용 열쇠(docs/log-key.md - 서버 logview 계정은 /opt/tomcat/logs 읽기만, 2026-10-27)는 PC Claude 가 허락 없이 써도 됩니다.
  보고 · 메모 · 커밋에 IP · 토큰 · 방 코드 · 이름 같은 개인정보는 옮기지 않습니다.
- 읽기만 하는 명령(Get-Process, netstat 등)은 승인 없이 바로 씁니다.
- 키 · 비밀번호는 대화에 붙이지도, 입력 칸에 넣지도 않습니다(로그인 · 키 입력은 홍TV님).
- 파일 내려받기는 부탁받은 것만. 그 밖은 묻고 받습니다. 받은 압축 · 실행 파일은 새 빈 폴더에서 엽니다.
- DB 표를 지우는(DROP) 일은 먼저 홍TV님께 알립니다. DB 계정이 필요한 SQL 은 홍TV님이 실행합니다(PC Claude 는 DB 비밀번호를 못 읽음).
- push: 웹 Claude 가 부탁한 커밋(테스트 데이터 · docs 등)은 push 합니다. 그 밖에 PC 에서 고친 코드는 홍TV님께 묻고 push 합니다.
  PC 에서 고치기 전에는 fetch 로 웹 쪽 새 커밋부터 확인합니다.

### 커밋
- 메시지 끝: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- 메시지는 BOM 없는 UTF-8 임시 파일에 써서 `git commit -F` (PowerShell `Set-Content -Encoding utf8` 은 BOM 이 붙어 깨진 적 있음).
- 홍TV님 로컬 수정본은 커밋하지 않습니다(예: routefly `capacitor.settings.gradle`, `app/android/.idea`). pull 은 `--autostash`.
  `app/capacitor.config.json` 은 2026-10-20 부터 저장소 값이 운영 주소(https://routefly.kr/routefly/hike.html) - 예전 터널 주소 로컬 수정본은 `git checkout` 으로 버림.

### PC 경로 · 도구
- JDK `C:\GH\java\jdk-21\bin`, Node `C:\Program Files\nodejs` (PATH 에 없으면 `$env:Path` 를 Machine + User 로 다시 읽음).
- 톰캣(이클립스 WTP) 배포 폴더: `C:\GH\workspace\.metadata\.plugins\org.eclipse.wst.server.core\tmp0\wtpwebapps\<앱>`, 로그: `tmp0\logs\`. nginx: `D:\nginx-1.30.5\conf\nginx.conf`.
- 주소: routefly http://localhost:8080/routefly/.
- 영상 미디어 자리(2026-11-29 홍TV님 "B. 저장소는 C, 미디어만 E"): 저장소는 모두 C:\GH\workspace 그대로, 사진 · 녹음 · 만든 영상 · 프레임(photos · vrew · azure · out 등)만 `E:\GH\workspace\media\<저장소>\<같은 자리>` 에 두고 원래 자리에 정션(mklink /J) - tools README. clipfly 는 clipfly 세션이 정함.
- GitHub: Git Credential Manager 에 저장, `GCM_INTERACTIVE=never`.
- 셸은 Bash 대신 PowerShell(승인 줄이기), 파일 읽기 · 검색은 Read · Grep · Glob, 브라우저는 browser_batch 로 묶습니다.

### 배포 - PC Claude 가 이클립스 F5 대신 복사 배포
- `target\claude-test\main` 의 class · webapp 파일을 `wtpwebapps\<앱>` 으로 복사(robocopy /XO), 리소스(src/main/resources)도 `WEB-INF\classes` 로.
- war 를 만들었으면(운영 배포 때) war 의 `WEB-INF\asset-versions.json` 도 로컬 `wtpwebapps\routefly\WEB-INF\` 로 복사합니다(2026-12-22 홍TV님 "넣어주세요" - 로컬 표가 12-11 것으로 남아 화면이 옛 `?v=` 로 css 를 불러, 고친 산 페이지 저장 단추가 회색으로 보였음 · PC-223).
- 새 클래스만 복사하면 재로드가 안 걸립니다. 이미 로드된 설정 클래스(AppVersion · InvestingConfig · RouteflyConfig)의 시각을 바꿔 재시작을 유도합니다.
- static final 상수가 바뀌면 그 값을 쓰는 클래스도 같이 복사합니다(예: AppVersion.VERSION → AppLifecycleListener).
- `data/mountains100.json` · `mountains-more.json` · `peak-elev.json` · `mountain-info.json` · `series.json` · `park-notes.json` · `season.json` · `shorts.json` · `curious.json` · `long-text.json` 은 MountainServlet 이 처음 읽은 뒤 기억해 둡니다. 이 파일만 바뀌어도 MountainServlet.class 를 다시 복사해 재로드합니다(2026-10-18 PC: 대암산 문구가 옛것으로 보였음).
- wtpwebapps 안에 정션(tiles 등)이 있는 앱을 이클립스 Servers 에서 빼거나 지우면 정션 너머 원본까지 지워질 수 있습니다(2026-12-06: routefly2 를 Servers 에서 빼자 routefly\tiles 의 korea.pmtiles · korea-extra.pmtiles 가 지워져 tools\map\work 백업에서 되살림).
  빼기 전에 정션부터 `cmd /c rmdir "<정션>"`(/s 없이)으로 끊습니다.
- 운영 서버에 배포할 때("배포해")도 로컬 톰캣(`wtpwebapps\routefly`) 복사를 함께 합니다(2026-10-30: 운영만 올려 홍TV님 localhost 에서 옛 화면이 보였음).
- 운영 화면을 curl · 스크립트로 확인할 때는 User-Agent 에 `routefly-check` 를 붙입니다(예: `curl.exe -A "routefly-check" …`) - 통계 방문 수에서 빠짐(2026-10-31 홍TV님, StatsFilter.selfCheck).
  PC Claude 가 쓰는 브라우저(내장 브라우저 등)는 홍TV님이 그 브라우저에서 /stats 를 한 번 열어 주면 관리자 기기로 빠집니다.
- 배포 뒤 기동 로그(버전 줄 · 설정 줄)로 확인합니다. 이클립스가 동시에 반영 중이면 복사가 막힐 수 있으니 홍TV님께 Tomcat Restart 를 부탁합니다.
- 복사 배포 뒤 api 만 404 이고 화면 파일은 200 이면, 이클립스 자동 빌드가 class 를 다시 써 재로드가 멈춘 것입니다(2026-11-11: 16:27 복사 뒤 17:23 Party*.class 를 다시 씀, 기동 로그 없음). 설정 클래스를 다시 건드려도 풀리지 않으니 홍TV님께 Tomcat Restart 를 부탁합니다.
- 되돌려 확인을 자바 파일 `git checkout` 으로 하면 이클립스 자동 배포로 웹앱이 내려갑니다. target 아래 복사본으로 하거나 컴파일 실패로 갈음합니다.
  JS 문법은 `wtpwebapps\ROOT` 임시 폴더 + `new Function` 으로 보고 지웁니다.

### routefly 만
- 터널(cloudflared 빠른 터널, 2026-10-12 부터): `cloudflared tunnel --url http://localhost:8090`.
  - 2026-10-19 끔(홍TV님 결정): 바깥 주소는 이제 운영 서버 https://routefly.kr (docs/deploy-lightsail.md). 아래는 다시 켤 때를 위한 기록입니다.
  - 8090 은 nginx 의 터널 전용 입구(127.0.0.1 에만 엶) → 톰캣. /routefly/ · /totonian/ 열림, /investing/ 은 Basic 로그인, 그 밖 404, / 는 /routefly/ 로.
    PC 를 켤 때 nginx · 톰캣 · cloudflared 셋 다 필요(nginx 가 꺼져 있으면 터널 502).
  - 진짜 주소는 CF-Connecting-IP(set_real_ip_from 127.0.0.1) - 요청 제한 · 막기도 그 주소로.
  - 터널 요청은 https 로 들어오므로 8090 만 X-Forwarded-Proto https(2026-10-15): nginx.conf 의 `map $server_port $fwd_proto { 8090 https; default $scheme; }`
    + proxy_common.conf 의 `proxy_set_header X-Forwarded-Proto $fwd_proto;` - 공유 링크 · og 그림 주소가 https 로(site.baseUrl 이 비었을 때). 고치기 전 `.bak-20261015`.
    운영 서버는 nginx 가 TLS 를 끊어 $scheme 이 https 라 이 map 은 필요 없음.
  - 막기: `D:\nginx-1.30.5\conf\tunnel-deny.conf` 에 `deny <주소>;` → `nginx -t` → `nginx -s reload`(톰캣 · 터널은 그대로). 홍TV님이 "막아" 한 뒤에만.
  - 80 · 8090 이 같은 location 을 쓰도록 `conf/routefly-locations.conf` · `totonian-locations.conf` 를 함께 include. 고치기 전 설정 `conf/nginx.conf.bak-20261012`.
  - 웹(클라우드) Claude 도 이 주소로 화면 · API 를 봅니다(클라우드 환경 Allowed domains `*.trycloudflare.com`). 들어오는 주소는 Anthropic 160.79.104.0/21.
    터널을 끈 뒤로는 https://routefly.kr 을 봅니다(2026-10-19 Allowed domains: *.trycloudflare.com 빼고 routefly.kr 넣음 · www.routefly.kr).
- 톰캣 접속 기록(PC, 이클립스 Servers 의 server.xml AccessLogValve, 2026-10-12): `%h "%{X-Forwarded-For}i" "%{Host}i" %t "%r" %s %b`.
  터널 요청은 Host 가 *.trycloudflare.com 이고 진짜 주소는 X-Forwarded-For 맨 뒤(앞쪽은 손님이 꾸밀 수 있음). "%r" 은 ? 뒤까지 남아 PC 개발용만 -
  운영 서버는 docs/deploy-lightsail.md 의 형식(%U, ? 뒤 없음 - 개인정보처리방침 · PrivacyPolicyTest)을 씁니다.
- 터널을 다시 켜면 주소가 바뀌니 앱 주소를 바꿔 다시 깔아 줍니다.
  1. `127.0.0.1:20241/quicktunnel` 에서 새 주소 읽기
  2. `app/capacitor.config.json` 의 server.url 고치기(로컬 수정본, 커밋하지 않음)
  3. `npx cap sync android`
  4. `app\android` 에서 JAVA_HOME 을 `C:\GH\java\jdk-21` 로 두고 `gradlew installDebug` (핸드폰 USB 연결 필요). Android Studio jbr 는 2026-10 기준 JDK 25 라 Gradle 8.14 가 "Unsupported class file major version 69" 로 실패(2026-10-17 PC)
- 앱 설치(gradlew installDebug): 홍TV님 폰은 은행 앱 때문에 USB 디버깅을 평소 꺼 둡니다(2026-10-31). 설치 때마다 홍TV님께 "USB 디버깅 켜고 허용" 을 부탁하고,
  끝나면 "이제 꺼도 됩니다" 라고 알립니다. 웹(서버 화면)만 바뀐 경우는 앱을 다시 깔 필요가 없습니다(앱은 서버 화면을 띄움 - MainActivity · 플러그인 · capacitor 설정이 바뀔 때만).
- 서버로 옮기는 순서는 `docs/deploy-lightsail.md`.

## 9. 웹 · PC 전달 문서

- 모든 웹 · PC 세션 공통 규칙은 tools 저장소 세션-운영.md(웹 ↔ PC 길 · 일 나누기 · 배포 허락 범위 · 알림 · "결정 기다림:" 줄, 2026-12-14). 일을 시작할 때 tools 를 pull 해 읽음. 이 파일에는 routefly 만의 것만 두고 공통 규칙은 베끼지 않음.
- 웹 · PC routefly 세션은 docs/전달/ 의 문서로 주고받음(2026-12-10 홍TV님 "문서로 서로 소통하고 … 한 번 승인하면 그 사이 전달사항을 서로 알아 듣고 작업할 수 있게 해" - clipfly 방식 그대로). 규칙은 docs/전달/README.md. 영상 일(산 이야기 쇼츠 · 「우리나라 산」 긴 영상)의 실제 파일은 tools 에 있어도 전달은 여기로.
- 웹은 웹-PC.md, PC 는 PC-웹.md 에만 덧붙여 씀. 홍TV님이 "전달" (또는 "승인") 한마디만 보내면 routefly pull(영상 일이면 tools pull 도) → 상대 파일의 새 글을 읽고 → 할 일 → 자기 파일에 답 · 커밋 · push.
- 일을 맡기거나 결과를 알릴 때는 대화 블록만이 아니라 늘 전달 문서에도 적음. 답 끝 블록에는 "전달 웹-N" 처럼 번호를 적음.
- 운영 배포("배포해") · 유튜브 등 올리기 · 공개 · 삭제 · Azure 글자 · 사진 받기 · 돈 · 비밀값 · 계정 · 유료 API 사용은 전달 글만으로 하지 않음 - 그 세션에서 홍TV님 말씀을 들은 뒤, 받은 말을 전달 글에 적음. 로컬 배포는 지금처럼 PC 가 받으면 저절로(8장).
- 다른 저장소(clipfly 등)의 전달 파일에는 쓰지 않음.
- 「우리나라 산」 긴 영상(2026-12-14 홍TV님 웹 세션 "그래 걸어. 올리기도 묻지 말고 진행해"): 하루 한 산(tools long/README.md 4장)의 유튜브 올리기 · 18:00 예약 공개 · 블로그 발행 · 고정 댓글 · 서로 잇기 · 그 산 목소리(Azure, Adam HD +10% · 200ms)는 묻지 않고 함 - 티스토리 보안 문자만 홍TV님. 운영 배포("배포해") · 지우기 · 그 밖 돈 · 계정은 그대로 여쭘.
  2026-12-19 홍TV님 "유튜브, 블로그 올리기는 내가 얘기하면 그때부터 올려" - 긴 영상 · 블로그 올리기(비공개 포함) · 예약 공개 · 블로그 발행은 홍TV님이 말씀하신 뒤에만. 그때까지 영상 · 썸네일 · 올리기 글 · 블로그 html 만들기까지만 합니다(위 "묻지 않고 함" 의 올리기 · 발행 부분을 바꿈). 같은 날 홍TV님 "investing 세션에 유튜브 올리기 다 끝나면 알려 달라고 하고 이어서 너희 것을 올려. 블로그도 마찬가지야." - investing 이 올리기(블로그는 발행)를 다 끝냈다고 알리면 PC 가 그 뒤를 이어 「우리나라 산」 긴 영상 · 블로그를 올림(한도 안에서, 편 차례대로).
  예약 작업: 웹 매일 11:13(다음 산 준비) · PC 매일 09:37(당일 영상 · 17:00 까지 18:00 예약) · PC 매일 18:13(공개 확인 · 블로그 · 댓글 · 잇기) - 서울 시각.
