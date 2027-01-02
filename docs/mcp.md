# 🤖 routefly AI 창구 (MCP) - /api/mcp

2026-12-14 홍TV님 "모두의 AI 가 우리 루트플라이와 접목 시켜볼 것이 있는지 알아봐" → "routefly 에 접목할 만한 것 작업 해".
참고: 홍TV님 유튜브 「모두의 AI 쓰는 법 - 에이닷올 · 톡톡박사 · 이음큐브, 앱 없이 전화 한 통으로」(https://youtu.be/fhYS6ohOyHs - totonian 세션이 만듦, 대본 tools video/youtube/ai/modu-ai/대본.md).

## 1. 왜

- 모두의 AI(12월 15일 시작)의 세 창구에는 등산 · 날씨 · 관광 기능이 없음(기사 · 공식 안내 기준, 2026-12-14 웹 확인).
- 카카오는 MCP 플랫폼 PlayMCP 로 다른 회사의 도구를 붙이고, 외부 회사가 에이전트를 내놓을 마켓플레이스를 만든다고 함(톡톡박사 = 카카오 쪽 모두의 AI).
  PlayMCP 는 개발자가 자기 MCP 서버를 개발자 콘솔에 등록 → 심사 → 사용자에게 보임(playmcp.kakao.com/llms.txt). ChatGPT · Claude 에서도 PlayMCP 도구함을 붙여 씀.
- 과기정통부 · NIA AI 에이전트 마켓플레이스(2026-12-04 열림, 운영 카카오)도 에이전트 · MCP · 스킬을 심사 뒤 등록.
- 톡톡박사가 PlayMCP 일반 도구까지 부르는지는 확인하지 못함 - 그래도 PlayMCP · ChatGPT · Claude 에서 바로 쓰임.
- 2026-12-15 홍TV님 "톡톡박사 외에 다른 쪽에는 루트플라이가 할 것은 없어?" → "알아 봐" (기사 기준, 웹 확인):
  - KT 이음큐브: "이음 인사이드" - 오픈 MCP 로 바깥 서비스와 양방향 연결, 컨소시엄 밖 기업도 참여 신청하면 SDK · 검색엔진 지원. 다만 "회사와 회사 간 파트너십"(필요하면 MOU), 추가 파트너 7곳 남짓 협의 중 · 일부는 2027년 2 ~ 3월 합류. 신청 곳 · 기준 · 기술 문서는 기사에 없음 → PC-130: 모두의 AI 누리집(ai4all.go.kr) · 이음큐브(ai.daum.net/moai)에 파트너 신청 · SDK · MCP 문서 없음, 닿을 수 있는 공식 곳은 KT Enterprise(enterprise.kt.com) "문의하기"(일반 기업 문의) 뿐 - 2026-12-15 홍TV님 "지금은 두기"(문의 안 보냄).
  - SKT 에이닷올: 컨소시엄 참여사 · 공식 협의한 범위의 API 로만 연계(코레일 · 라이너 등), 단계적 확대 예정. 개인 개발자 등록 길은 못 찾음(에이닷 콘솔은 SK 오픈API 확장, 바깥 에이전트 등록은 기사에 없음 · PC-130: console.adot.ai 503) - 지켜봄.

## 2. 무엇을 주나 (읽기만)

| 도구 | 받는 값 | 돌려주는 것 |
|---|---|---|
| find_mountain | query(산 이름 일부) | 산 이름 · 지역 · 공식 높이 · 산 페이지 주소(최대 10, 100대 명산 먼저) |
| mountain_info | mountain(이름 · id) | 공식 높이와 출처(정상석 · 국토지리정보원 · 산림청), 최고봉 · 오를 수 있는 정상, ⛔ 통제, 산 페이지 주소, 산 이야기 쇼츠 · 「우리나라 산」 긴 영상 · 블로그 |
| toilet_near_mountain | mountain | 정상 10km 안 화장실 가까운 순 10곳 - 방향 · 거리 · 해발 · 개방시간(아는 곳만) · 장애인 칸 · 유료 · 손님만 · 위경도 · 출처 · 카카오맵 링크(map, 2026-12-14 "두 개 진행해"). 셈은 Toilets.near(산 페이지 🚻 칸과 같음). 자료 data/toilets.json(web.ToiletData - 국립공원공단 국립공원 화장실 15003468(2014) + OpenStreetMap amenity=toilets(ODbL, 50m 안 겹치면 공원 것) + 행안부 공중화장실정보 개방시간(지번 · 이름이 맞을 때만)). 자료가 없으면 오류로 "준비하지 못함". 2026-12-14 홍TV님 "화장실 도구 진행해" |
| mountain_weather · 산 날씨 | mountain | /api/wx(정상 좌표) - 단기예보 · 중기예보 · 미세먼지 |
| hiking_safety · 오늘의 산행 안전 | mountain | /api/safety - 기상특보 · 레이더 비 · 산불위험 · 자외선 · 가까운 응급실 |
| mountain_courses · 등산 코스 | mountain | /api/courses(정상 ±5km 사각형, kind=hike, DB 읽기) - 가까운 출발점 15개 · 거리 · 오르막 · 최고 높이 · /c/코스?from=mcp |
| parking_near_mountain · 들머리 주차장 | mountain | 코스 출발점 가운데 1km 넘게 떨어진 들머리 3곳 → /api/parking |
| lodging_near_mountain · 들머리 숙소 | mountain | 첫 들머리 → /api/stays(TourAPI, 제휴 링크 아님) |
| restaurants_near_mountain · 들머리 식당 | mountain | 첫 들머리 → /api/stays?kind=food |
| tv_restaurants_near_mountain · TV 맛집 | mountain | /api/food(정상 30km) |
| mountain_shelters · 국립공원 대피소 | mountain | data/knps-shelters.json(Shelters) - 이름 · 예약 받음 · 공단 예약시스템 |
| bloom_foliage_season · 꽃 · 단풍 시기 | mountain | data/season.json - 산 페이지 철 칸 글(지난 관측, 올해 예측 아님) |
| wildfire_closures · 산불예방 통제 | mountain | data/knps-close.json - 해마다 통제된 구간(공단 기록) · 오늘 상태 링크 |
| nearby_mountains · 가까운 산 | mountain | 60km 안 100대 · 이름난 산(MountainServlet.nearbyBoth) |
| weekend_good_mountains · 이번 주말 날씨 좋은 산 | (없음) | /api/weekend |
| fishing_tide · 출조 물때 | place | tidefly 포인트 384곳 - 7일 음력 · 물때 · 일출몰(계산) + 오늘 만조 · 간조 /api/tide |
| rain_near_summit | mountain | 정상 둘레 15km 기상청 레이더 지점 관측(10분, 예보 아님) - 비 오는 지점 수 · 방향 · 거리 · 세기. 못 받았으면 "비 없음" 이라 하지 않음 |

- 자료: 웹앱 안 mountains100 · mountains-more · peak-elev · shorts.json + 서버가 이미 받아 둔 레이더(Radar.at - 바깥에 새로 묻지 않음).
- 2026-12-15 홍TV님 "얼마나 사람들이 몰리겠어? 최대로 많이 넣어 줘" - 도구 4 → 17(McpMore). 날씨 · 안전 · 코스 · 주차 · 숙소 · 식당 · TV 맛집 · 주말 · 만조 간조는 화면이 쓰는 우리 /api 를 서버 안에서 부름(McpApi - RequestDispatcher.include, 같은 담아 두기라 바깥 호출이 크게 늘지 않음). 코스는 DB 읽기. 답 글은 머리 줄 + 줄 글(6,000자까지 - 날씨 · 안전 · TV 맛집 · 주말도 2026-12-15 홍TV님 "그래 그렇게 해" 로 JSON 대신 줄 글, McpMore wxText · safetyText · foodText · weekendText, structuredContent 는 받은 JSON 그대로), 못 받으면 오류(지어내지 않음). 안전은 공공데이터 키가 없어도 레이더 비가 있으면 그것만 답함(화면과 같음).
- 요청 제한(2027-01-01 코드로 다시 봄 - 전에 "분당 120번 남짓" 으로 적은 것은 틀림): SecurityFilter.LIMITER = RateLimiter(120, 20) - 한 곳(IP)에서 한꺼번에 120번, 그 뒤 1초에 20번씩 다시 채워짐(1분 꾸준히 약 1,200번). /api/mcp 한 번 = 1번(도구가 안에서 부르는 /api 는 include 라 안 셈). PlayMCP 가 한 곳에서 부른다 해도 1초 20번은 지금 쓰임(누적 5번)보다 아주 넉넉해, 전체 공개 전에 바꿀 것 없음. 바깥 자료(기상청 등)는 산 이름 → 정상 자리로 묻고 /api 가 자리마다 담아 두어 같은 산은 다시 안 나감. 몰리면 그때 /stats "AI 도구(MCP) 질문" 수와 로그 열쇠 access 요약의 /api 429 를 보고 /api/mcp 몫을 따로 정함.
- 위치 · 기록 · 개인정보는 받지 않음(산 이름만). 요청 제한 · gzip 은 /api 와 같음(SecurityFilter · GzipFilter). 브라우저 Origin 이 우리 이름이 아니면 403.
- 규약: MCP Streamable HTTP, POST 한 곳에 JSON-RPC 2.0 한 건, 답은 application/json(SSE · 세션 없음), GET 405. 판 2025-11-25 · 2025-06-18 · 2025-03-26(PlayMCP 가 받는 범위 2025-03-26 ~ 2025-11-25). 공식 SDK 를 쓰지 않고 손으로 만든 서블릿 - MCP 공식 명세(modelcontextprotocol.io specification)의 Streamable HTTP 규칙(stateless · JSON 답)을 따름. PlayMCP 가이드 "활발한 SDK 를 쓰거나 참조" 는 심사 때 Inspector 점검 결과로 보임(SDK 로 바꿀지는 반려되면 정함). 운영 점검 결과는 6장.
- 산 페이지 주소에 꼬리표 ?from=mcp(2026-12-14 홍TV님 "지금 해도 되겠어") - AI 답의 링크로 들어온 사람은 /stats 들어온 곳 "AI 도구(MCP)" 로 따로 셈.
- 질문 수(2026-12-14 홍TV님 "진행해"): /stats "AI 도구(MCP) 질문 - 도구별"(늘 펼침, 그중 답을 못 준 수) · "산별"(답을 준 산) - Stats.mcp, 숫자만(IP · 질문 글 없음), 질문 수이지 사람 수 아님, PC 확인용(routefly-check)은 뺌.
- 코드 `web.McpServlet`, 테스트 `McpServletTest`(진짜 웹앱 자료로).

## 3. 확인 (PC)

```bash
curl -s -A "routefly-check" -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' http://localhost:8080/routefly/api/mcp
```

```bash
curl -s -A "routefly-check" -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"mountain_info","arguments":{"mountain":"설악산"}}}' http://localhost:8080/routefly/api/mcp
```

## 4. 남은 것

1. ✅ 운영 배포 2026-12-14 22:14(PC-109, 홍TV님 "배포해") - https://routefly.kr/routefly/api/mcp
2. ✅ 운영 주소로 MCP Inspector 점검 - 6장.
3. ✅ PlayMCP 심사 완료(2026-12-22 홍TV님 콘솔 화면 - 심사 완료 · Online · Tools 3 · Tool call 2 · 누적 사용자 1). 2026-12-14 심사 요청(PC-112, 홍TV님 "바로 심사 요청") - 심사 중 · Online · Tools 3, 결과는 홍TV님 카카오 대표 이메일로. 거절 사유가 오면 웹이 고치고 PC 가 배포 · 다시 요청. (등록 때: 로그인 · 개발자 콘솔 입력 · 심사 신청은 홍TV님 카카오 계정으로(PC 가 화면을 열고 아래 값을 칸에 맞춰 알려 드림). 콘솔의 실제 칸 이름은 PC 가 화면에서 확인.)
4. 그 뒤 AI 에이전트 마켓플레이스 등록 가능 여부(개인 · 작은 사업자 자격은 아직 확인 못함).

- 2026-12-15 홍TV님 "이걸로 하자" - 심사 중 도구 3 → 17 을 PlayMCP 에 알리고 지금 판으로 심사해 달라고 문의(웹-119) → 2026-12-15 02:08 PlayMCP 디스코드 1:1 문의(Ticket Tool 비공개 방)로 보냄(PC-129, 홍TV님 "보내") - 답 기다림.
- 도구 17개(줄 글 판)는 2026-12-15 01:35 운영에 올림(PC-126, 홍TV님 "배포해", war a934625b6efb) - tools/list 17 · 14개 불러 모두 줄 글 · 오류 없음. PlayMCP 상세 페이지는 아직 3 - 재심사는 PC 세션에서 홍TV님께 여쭘.
- 2026-12-22 심사 완료를 확인 - 다음은 콘솔 수정 > 정보 불러오기(도구 17) > 5-1 값으로 수정 심사(계정 일이라 홍TV님 말씀 뒤 PC 세션에서).
- 2026-12-22 홍TV님 "17개로 수정 심사" → PC-221: 수정 심사 요청 끝 - 콘솔 "임시 등록된 MCP" 에 심사 중 · Tools 17. 예시 질문 칸은 3개뿐이라 3개만, 한 줄 · 영문 설명 칸은 콘솔에 없음(5-1 표의 그 두 줄은 쓰지 않음). 결과는 카카오 대표 이메일로.
- 2027-01-01 홍TV님 콘솔 화면: 심사 완료 · Online · Tools 17 · Tool call 5 · 적용 사용자 0 · 누적 사용자 2, 공개 상태는 "나에게만 공개"(화면 글 "공개 상태는 해당 화면에서 변경하시면 MCP 서버에 바로 적용됩니다"). 전체 공개로 바꾸는 것은 홍TV님 계정 일. 요청 제한은 위 "요청 제한" 줄대로 넉넉함(2027-01-01 확인).
- 2027-01-01 홍TV님 "전체 공개 로 바꿨어" - PlayMCP 공개 상태 전체 공개(홍TV님 계정에서). 카카오톡 게시물 광고 글은 "PlayMCP 등록 · PlayMCP · ChatGPT · Claude 에서 씀" 까지만(모두의 AI 톡톡박사가 PlayMCP 도구를 부르는지는 확인 못 함 - 1장).
- 사용자 잇는 길(2027-01-01 홍TV님이 보낸 PlayMCP 도구함 화면 · 공식 안내): 도구함 URL 은 누구나 https://playmcp.kakao.com/mcp(카카오 로그인으로 나뉨) · 도구함 "+ MCP 추가하기" 로 담음(0/10). 가장 쉬운 길은 PlayMCP "▶ AI 채팅" - 도구함이 저절로 이어짐. Claude(Free · Pro · Max): 설정 > 커넥터 > 탐색 > PlayMCP > 연결 > 카카오 로그인. ChatGPT: Plugins > + > Name PlayMCP · MCP server URL 도구함 URL · Authentication OAuth > Create > 카카오 로그인(Enterprise · Edu · Business 는 Owner 만 추가). 카카오톡 게시물 그림 7장 · 연하장은 웹 세션이 만들어 홍TV님께 보냄(저장소에 안 넣음).
- 2027-01-01 홍TV님 PlayMCP AI 채팅 시험: "지리산 오늘 산행 안전해?" → hiking_safety(mountain 지리산) 한 번 불림 → 강풍주의보 · 산불위험 높음(경남 평균 지수 46) · 레이더 비 없음 · 자외선 낮음으로 답함. AI 채팅은 질문 수 한도가 있음(화면 "남은 질문 49개 · 04:40 후 1개 충전").
- PlayMCP 루트플라이 상세 페이지: https://playmcp.kakao.com/mcp/125955745366802560 (2027-01-01 홍TV님 화면 주소창).
- PlayMCP 심사 중 수정(PC-125, 2026-12-15 콘솔 · 도움말 확인): 심사 중에는 콘솔에 수정 · 정보 불러오기 · 취소 단추가 없음. 상세 페이지 도구 목록은 수정 > 정보 불러오기 > 재심사 통과 뒤에만 바뀌고, AI 채팅은 부를 때마다 운영 서버의 최신 도구를 실시간으로 씀. 심사 정책은 도구 3 ~ 20개 권장.
- 화장실 도구는 2026-12-15 00:08 운영에 올림(PC-120, 홍TV님 "운영에도 배포해"). PlayMCP 콘솔은 아직 Tools 3 - 심사 결과 뒤 콘솔 "정보 불러오기" → 수정 심사(홍TV님께 여쭘).

## 5. PlayMCP 등록에 넣을 값 (칸 이름은 콘솔 화면을 따름)

| 값 | 넣을 것 |
|---|---|
| MCP 이름(30자) | routefly(루트플라이) - "kakao" 없음 |
| MCP 식별자(16자 영문 · 숫자, 툴 이름 앞) | routefly |
| 대표 이미지 | docs/mcp/playmcp-icon-1024.png(favicon.svg 를 1024x1024 로 - 권장 600x600 넘게) |
| 주소(Streamable HTTP) | https://routefly.kr/routefly/api/mcp |
| 인증 | 없음(로그인 · 개인정보 없음, 산 이름만 받음) |
| 한 줄 설명 | 우리나라 산의 공식 높이 · 통제 · 산 페이지와 정상 둘레 기상청 레이더 비 소식을 알려 주는 등산 도구 |
| 영문 설명 | Korean mountain info from routefly(루트플라이): official summit heights, closures, trail pages and live KMA radar rain near the summit. |
| 도구 | find_mountain · mountain_info · rain_near_summit(모두 읽기만) |
| 예시 질문 | "설악산 높이가 얼마야?" · "무등산 지금 정상 둘레에 비 와?" · "백운산이 어디 어디 있어?" |
| MCP 설명(500자, 아래 글) | 6장 앞 "MCP 설명" |
| 만든 이 · 연락 | 홍TV님 계정 정보(PC 가 적지 않음) |


MCP 설명(369자):

```
routefly(루트플라이)는 우리나라 산의 등산 · 걷기 코스를 3D 지형으로 보여 주는 서비스입니다. 이 MCP 는 산 이름 하나로 세 가지를 알려 줍니다.
1) 산 찾기: 이름 일부로 100대 명산과 이름난 산을 찾아 지역 · 높이 · 산 페이지 주소를 줍니다(같은 이름 산이 여럿이면 모두).
2) 산 안내: 정상석 · 국토지리정보원 · 산림청 자료로 확인한 공식 높이와 출처, 최고봉과 오를 수 있는 정상, 출입 통제, 산 이야기 영상 · 글 주소를 줍니다.
3) 정상 둘레 비: 기상청 레이더 10분 관측으로 정상 15km 안 비 오는 지점의 방향 · 거리 · 세기를 줍니다(예보가 아닌 지난 관측).
읽기만 하며 위치 · 개인정보는 받지 않습니다.
```

### 5-1. 재심사 때 바꿀 값 (도구 17개 - 2026-12-15 웹-118, PC-127 "설명이 세 가지라 새 글 필요")

콘솔에 수정 단추가 생기면(심사 결과 뒤) 정보 불러오기로 도구 17개를 읽게 한 뒤 아래 칸만 바꿈. 이름 · 식별자 · 이미지 · 주소 · 인증은 그대로.

| 값 | 넣을 것 |
|---|---|
| 한 줄 설명 | 산 이름 하나로 공식 높이 · 날씨 · 안전 · 코스 · 들머리 주차 숙소 식당 · 화장실까지 알려 주는 우리나라 등산 도구 |
| 영문 설명 | Korean hiking helper from routefly(루트플라이): official summit heights, KMA weather and safety, trails, trailhead parking, lodging, food, restrooms, shelters, seasons and fishing tides. |
| 도구 | 17개(2장 표 · 운영 tools/list 그대로, 모두 읽기만) |
| 예시 질문 | "설악산 이번 주말 정상 날씨 어때?" · "지리산 오늘 산행 안전 알려 줘" · "북한산 등산 코스 추천해 줘" · "한라산 들머리 주차장 어디야?" · "이번 주말 날씨 좋은 산 어디야?" |

MCP 설명(436자):

```
routefly(루트플라이)는 우리나라 산의 등산 · 걷기 코스를 3D 지형으로 보여 주는 서비스입니다. 이 MCP 는 산 이름 하나로 산행 준비에 필요한 것을 알려 줍니다(도구 17개, 모두 읽기만).
1) 산 찾기 · 안내: 공식 높이와 출처, 출입 통제, 가까운 산, 산 페이지 주소
2) 날씨 · 안전: 정상 자리 단기 · 중기예보와 미세먼지, 기상특보 · 레이더 비 · 산불위험 · 자외선 · 가까운 응급실
3) 코스: 정상 둘레 등산 코스의 거리 · 오르막 · 코스 페이지(지도 · 3D)
4) 둘레: 들머리 주차장 · 숙소 · 식당, TV 맛집, 산 둘레 화장실, 국립공원 대피소
5) 철: 꽃 · 단풍 지난 관측일, 국립공원 산불예방 통제 구간, 이번 주말 날씨 좋은 산
6) 바다낚시: 출조 포인트 · 항구의 물때 · 만조 간조
위치 · 개인정보는 받지 않습니다.
```

## 6. 운영 점검 (2026-12-14 PC-109)

- MCP Inspector(@modelcontextprotocol/inspector 2.19.0 --cli, transport http, https://routefly.kr/routefly/api/mcp): tools/list 세 툴 · mountain_info 월출산(천황봉 809m · 산 페이지 · 쇼츠) · find_mountain 설악 · rain_near_summit 한라산(레이더 22:00 관측, 비 없음) 모두 정상.
- curl: initialize 2025-11-25 → 2025-11-25 · annotations 다섯 값 · 영문 설명에 routefly · GET 405 · 남의 Origin 403.
- 2027-01-02 홍TV님 지리산 답 화면 "아직 루트플라이에서 답하지 않네" → 값은 루트플라이 것(특보 전남 · 전북 · 레이더 17:10 · 산불 다소 높음이 같음)인데 AI 가 출처를 "기상청 · 산림청" 으로만 적고 루트플라이 · 산 페이지를 뺌 → "넣어줘": 도구 답 첫 줄 McpServlet.SOURCE(루트플라이 출처 · 산 페이지 주소를 함께 보여 달라) · initialize instructions 에도 같은 말. 못 찾음 · 묻는 말 틀림(isError)에는 안 붙임, 물어보기 칸(/api/ask)은 Ask.text 가 뺌. 따를지는 AI 가 정함(McpSourceTest).
- 2027-01-02 홍TV님 "안내 한 줄 넣기"(웹-528 - 실시간 탐방로 통제 공개 자료 없음): hiking_safety 답에 이 산 시도 특보가 있으면 "- 탐방로 통제: …국립공원공단 출입통제 공지(knps-close.json list · detail)" 한 줄, 국립공원 밖은 "- 입산 통제: …지자체 · 산림청 공지". 통제 여부 값은 넣지 않음(McpMore.closeLine · SafetyCloseLineTest).
- 2027-01-02 홍TV님 "한라산 주소 달기"(PC-424): 한라산은 공단 자료에 없어(제주특별자치도 관리) 통제 안내 줄을 "한라산국립공원(제주특별자치도) 한라산탐방 누리집 https://visithalla.jeju.go.kr/" 로(첫 화면만 - park-notes.json 에 있는 누리집, 통제 세부 화면은 확인 못 함). McpMore.HALLA · closeLine.
- 2027-01-02 PC-426 · 427: 한라산 주소를 visithalla(예약 화면이라 통제가 안 보임)에서 https://www.jeju.go.kr/hallasan/index.htm(한라산국립공원 누리집 첫 화면 - 탐방로별 오늘 통제)로, 홍TV님 PC 창 "그래".

## 산행 안전 카드(MCP Apps, 2027-01-02 홍TV님 "안전 카드 만들기")

- 2027-01-02 홍TV님 "세 곳 한꺼번에": 카드 모양을 Google AI Studio 화면처럼(맨 위 판단 띠 · 칸 · 정상 시간대별 표 · 🎒 갖고 갈 것). hiking_safety 답 글 끝에 "- 정상 시간대별 날씨:" · "- 갖고 갈 것:" 줄(SafeCard.text, /api/wx 를 같은 담아 두기로 한 번 더 부름). 카드 그리기는 js/safe-card.js 조각을 그대로(SafeCardSyncTest). 칸 이름에는 쌍점을 넣지 않음(카드가 첫 쌍점으로 나눔).

- MCP 첫 공식 확장 MCP Apps. 이름은 @modelcontextprotocol/ext-apps 2.2.0(npm) 그대로 - 문서 사이트는 이 환경에서 못 열어 패키지의 형 정의(spec.types.d.ts · constants.d.ts)로 확인.
- hiking_safety 도구에 `_meta.ui.resourceUri = "ui://routefly/safety-card.html"`. initialize capabilities 에 resources. resources/list · resources/templates/list(빈 것) · resources/read(mimeType `text/html;profile=mcp-app`, `_meta.ui.prefersBorder` true).
- 카드(src/main/resources/mcp/safety-card.html): ui/initialize(protocolVersion 2026-01-26) → ui/notifications/initialized → ui/notifications/tool-result 의 content 글을 줄마다 칸으로. ⚠ 특보 줄은 빨간 칸. 링크는 ui/open-link. 크기는 ui/notifications/size-changed. hostContext.theme 로 밝은 · 어두운.
- 바깥 요청 없음 · innerHTML 없음(받은 글은 textContent 로만). 값은 도구 글 그대로 - 카드가 새 값을 만들지 않음.
- 못 그리는 앱(지금 Gemini 일반 앱 · PlayMCP 는 모름)은 지금처럼 글만 씀. 글 · structuredContent 는 바뀌지 않음.
- AI 창구 답이 한국어만이라 카드도 한국어만(영어 도구 답이 생기면 함께).
- 2027-01-02 PC-440(진짜 Claude 에서 카드가 안 뜸) 뒤: hiking_safety _meta 에 옛 이름 `ui/resourceUri` 도(ext-apps 2.2.0 registerAppTool 이 새 · 옛 둘 다 씀). initialize 의 capabilities.extensions["io.modelcontextprotocol/ui"] 는 앱이 먼저 알렸을 때만(mimeTypes 에 카드 꼴이 있을 때) 같은 꼴로 답함 - 알리지 않은 앱(PlayMCP 등)에는 지금 꼴 그대로. 규격 문서는 "앱(호스트)이 알리고 서버가 봄" 이라 서버 쪽 알림은 꼭 필요한지 확실하지 않음.
