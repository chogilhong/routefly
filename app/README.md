# routefly 안드로이드 앱 (Capacitor)

서버의 routefly 화면(`hike.html`)을 앱 안에 띄우고, 웹으로 안 되던 것을 앱 기능으로 붙입니다.
웹 코드(`src/main/webapp/js/hike.js`)가 앱 안인지(`window.Capacitor`) 보고 골라 쓰므로 브라우저에서는 그대로입니다.

| 앱 기능 | 플러그인 | 웹과 다른 점 |
|---|---|---|
| 백그라운드 위치 | @capacitor-community/background-geolocation | 화면을 끄거나 주머니에 넣어도 위치 기록 · 갈림길 · 코스 이탈 안내. 알림창에 "routefly - 산행 중" 이 떠 있는 동안 |
| 음성 안내 | @capacitor-community/text-to-speech | 화면이 꺼져도 말합니다 |
| 공유 | @capacitor/share · @capacitor/filesystem | SOS 위치 사진 · GPX 를 공유 창으로(앱 안 웹뷰는 내려받기 · navigator.share 가 안 됨) |
| NFC 스티커 쓰기 | RfNfcPlugin(앱 안 자바, 2026-10-27) | 인솔자가 산악회 방에서 "📶 NFC 스티커에 쓰기" - 앱 웹뷰에는 크롬의 Web NFC 가 없어 앱이 직접 씀(routefly.kr 참가 주소만, 30초 기다림) |
| 사진 갤러리 저장 | RfGalleryPlugin(앱 안 자바, 2026-11-01) | 📝 사진 · 메모에서 찍은 사진을 폰 갤러리 `Pictures/routefly` 앨범에도(MediaStore - 안드로이드 10 이상, 저장소 권한 없음). 사진 창의 "사진을 갤러리(routefly 앨범)에도 저장" 으로 끄고 켬(기본 켬). 앱을 다시 설치(`gradlew installDebug`)해야 들어가고, 옛 설치본은 그 칸이 안 보이고 아무것도 안 함 |
| 기압 높이 | RfBaroPlugin(앱 안 자바, 2026-12-23) | 따라가기 기록 중 폰 기압계(있는 폰만)로 점마다 기압 → 끝낼 때 높이로 바꿔 코스 지형 높이(없으면 GPS)로 맞춤(hike.js · course-kit.js RF.baroEle). 오르막 · 높이 그래프가 GPS 높이보다 매끄러움. 권한 없음 · 기압은 폰 안 기록(GPX rf:hpa)에만. 앱을 다시 설치해야 들어가고, 옛 설치본 · 브라우저는 GPS 높이 그대로 |
| 안전 알림 | @capacitor/local-notifications | 움직임 없음("괜찮으세요?") · 긴급 신고 화면을 연 때 알림창 + 진동 · 소리(화면이 꺼지면 웹뷰 navigator.vibrate 가 막힘, 2026-10-17) |

- 앱 이름 routefly, 앱 ID `kr.routefly.app`(스토어에 올린 뒤에는 바꿀 수 없습니다 - 바꾸려면 올리기 전에)
- 배터리(2026-10-08): 앱은 산행 중 화면을 켜 두지 않습니다(브라우저와 달리 화면이 꺼져도 위치 · 음성이 이어짐). 시작할 때 "화면을 꺼 두세요" 를 알립니다.
- 사진 · 메모(📝)의 사진은 `<input type=file capture>` 로 찍습니다 - 앱 안 웹뷰에서 카메라 · 사진 고르기 창이 뜨는지 시험할 것.
- 폰 절전(배터리 최적화)이 화면 꺼진 동안 위치를 끊을 수 있어, 처음 산행을 시작할 때 한 번 "배터리 제한 없음" 을 안내하고 앱 설정을 엽니다(2026-10-17).
- 위치 권한은 "앱 사용 중에만 허용" 이면 됩니다(앞쪽 서비스 + 알림 방식이라 "항상 허용" 이 필요 없음 - 구글 심사가 쉬움)
- 안드로이드 13+ 은 처음 열 때 알림 권한을 묻습니다("따라가는 중" 알림 · 안전 알림에 필요)
- 서버 주소(server.url)로 띄우는 앱이라 화면에는 네이티브 다리만 들어오고 `Capacitor.registerPlugin` 이 없습니다 - hike.js 는 `Capacitor.Plugins.<이름>` 으로 받습니다(2026-10-17)
- 플러그인을 더하면 `npm install` → `npx cap sync android` → 다시 설치해야 폰에 들어갑니다(서버 화면만 바꾼 것은 다시 설치 필요 없음)

## 처음 한 번 (홍TV님 PC)

1. Android Studio 설치: https://developer.android.com/studio (기본 설정으로. SDK · 에뮬레이터가 함께 깔립니다)
2. Node.js 22 LTS 설치: https://nodejs.org (이미 있으면 생략. `node -v`)
3. 이 폴더에서
   ```
   cd C:\GH\workspace\routefly\app
   npm install
   ```

## 서버 주소 정하기

앱은 `capacitor.config.json` 의 `server.url` 을 띄웁니다. 2026-10-20 부터 저장소 값이 운영 서버 `https://routefly.kr/routefly/hike.html` 입니다
(PC 의 예전 로컬 수정본 - 터널 주소 - 은 `git checkout app/capacitor.config.json` 으로 버리고 `npx cap sync android`). 아래 터널은 PC 서버로 시험할 때만.
```
cloudflared tunnel --url http://localhost:8090        (다른 PowerShell 창에서 켜 둠 - nginx 의 터널 전용 입구, nginx 도 켜져 있어야 함)
npm run url -- https://abc-def.trycloudflare.com      (나온 주소 - 뒤에 /routefly/hike.html 이 붙고 안드로이드 프로젝트에 반영)
```
8090 은 홍TV님 PC nginx 가 127.0.0.1 에만 여는 입구입니다(2026-10-12 - 톰캣 8080 을 바로 내놓지 않고, 낯선 주소를 막을 수 있게). nginx 가 꺼져 있으면 터널이 502.
공개 서버가 생기면 그 주소를 한 번 넣으면 됩니다: `npm run url -- https://routefly.kr/routefly/hike.html`

## 핸드폰에 설치해 보기

1. 핸드폰: 설정 → 휴대전화 정보 → 소프트웨어 정보 → "빌드번호" 7번 누르기(개발자 모드) → 개발자 옵션 → "USB 디버깅" 켜기
2. 핸드폰을 USB 로 PC 에 연결(핸드폰에 뜨는 "USB 디버깅 허용" 에 확인)
3. `npm run open` → Android Studio 가 열립니다(처음에는 Gradle 준비로 몇 분)
4. 위쪽 기기 목록에서 핸드폰을 고르고 ▶(Run) → 핸드폰에 routefly 앱이 깔리고 열립니다

Android Studio 가 "Project update recommended(AGP 업그레이드)" · "Migrate to Gradle Daemon toolchain" 을 띄워도 누르지 않습니다(닫거나 Ignore).
명령 줄 빌드(`gradlew installDebug`)는 JAVA_HOME 을 JDK 21(`C:\GH\java\jdk-21`)로 둡니다. Android Studio 에 든 jbr 는 2026-10 기준 JDK 25 라
Gradle 8.14 가 "Unsupported class file major version 69" 로 멈춥니다(2026-10-17). Android Studio 안에서 빌드할 때도 Settings → Build Tools → Gradle → Gradle JDK 를 JDK 21 로.
AGP 8.13.0 · Gradle 8.14.3 은 Capacitor 8.5 가 맞춰 둔 판이라, 혼자 올리면 Capacitor · 플러그인과 어긋나 빌드가 깨질 수 있습니다.
올릴 때는 Capacitor 를 올리면서(`npx cap migrate`) 함께 올립니다.

APK 파일만 만들려면 Android Studio 메뉴 Build → Build App Bundle(s) / APK(s) → Build APK(s).
스토어용(.aab, 서명)은 Build → Generate Signed App Bundle - 서명 키(.jks)는 잃어버리면 앱을 고칠 수 없으니 따로 잘 보관합니다(저장소에 넣지 않음).

### 서명 키(.jks) 보관 (2026-10-15)

- 지금 키: 2026-11-09 처음 만듦(별칭 routefly, 25년). PC `C:\GH\workspace\.app-key\routefly-release.jks`(저장소 밖) + 백업 한 곳. SHA-256 `16:F9:50:98:CA:4D:A7:38:54:F2:E5:37:6B:96:AE:51:EE:0A:86:16:A4:65:A3:46:35:D5:94:1A:A0:52:7B:FA`(서버 app.sha256 에 쉼표로)
- 키 파일과 비밀번호(키 저장소 · 키 별칭 둘 다)는 저장소 · 클라우드 세션 · 대화에 넣지 않습니다.
- 두 곳 이상에 둡니다: 예) PC 의 저장소 밖 폴더 + USB 메모리(또는 암호를 건 개인 클라우드 폴더). 비밀번호는 비밀번호 관리 앱에.
- Play 스토어에 올릴 때는 "Play 앱 서명(Play App Signing)" 을 켭니다. 그러면 구글이 진짜 서명 키를 보관하고, 우리 키는 올리기용(업로드 키)이 되어
  잃어버려도 Play Console 에서 업로드 키를 바꿀 수 있습니다.
- 한 해에 한 번쯤 두 곳의 키 파일이 열리는지(비밀번호가 맞는지) 확인합니다.

## 시험할 것

- 산행 시작 → 위치 권한 · 알림 권한 허용 → 알림창에 "routefly - 산행 중"
- 화면을 끄고 걸어도: 갈림길 · 1km · 코스 이탈 음성이 나오는지, 다시 켰을 때 진행 거리가 늘어 있는지
- SOS → 📷 위치 사진 보내기 → 공유 창 → 메시지(시험은 내 번호로)
- 끝내기 → GPX → 공유 창
- 산행 중 📝 → 📷 사진 찍기 → 남기기 → 갤러리 앱에 routefly 앨범 · 그 사진(2026-11-01 - 다시 설치한 앱에서)

## 파일

| 자리 | 내용 |
|---|---|
| `capacitor.config.json` | 앱 ID · 이름 · 서버 주소(`server.url`) · `android.useLegacyBridge`(백그라운드에서 5분 뒤 위치가 멈추지 않게) |
| `scripts/set-url.js` | `npm run url` - 서버 주소 바꾸고 `cap sync` |
| `www/index.html` | 서버에 닿지 못할 때만 보이는 화면 |
| `android/` | 안드로이드 프로젝트(`npx cap add android` 로 만든 것). 고친 곳: `MainActivity.java`(알림 권한), `res/values/strings.xml`(알림 이름 · 아이콘), `res/drawable/ic_tracking.xml`(알림 아이콘), 앱 아이콘 · 시작 화면 그림 |

## 앱 링크 - 산악회 방 참가 링크를 앱으로 열기 (2026-10-20)

카톡 · 문자 · QR · NFC 의 `https://routefly.kr/routefly/party.html?c=방코드` 를 누르면 앱이 깔린 폰에서는 앱이 열리고 그 방 참가 화면으로 갑니다
(AndroidManifest 의 intent-filter autoVerify + MainActivity.openLink). 앱 안에서 참가해야 화면을 꺼도 위치가 갑니다(party.js - BackgroundGeolocation, 알림창 "routefly - 산악회 방").

"항상 앱으로" 열리려면 서버가 이 앱의 서명 지문을 알려 줘야 합니다(없으면 "어느 앱으로 열까요" 창).
1. 지문 읽기(PC Claude 가 지문 줄만 - 키 파일 · 비밀번호는 대화에 적지 않음):
   - 시험판(USB 로 깐 debug): `keytool -list -v -keystore %USERPROFILE%\.android\debug.keystore -alias androiddebugkey -storepass android -keypass android` 의 `SHA256:` 줄
   - 스토어: Play Console → 앱 무결성 → 앱 서명 키 인증서의 SHA-256(Play 가 다시 서명하므로 이 값이 꼭 필요), 업로드 키 것도 함께
2. 서버 `/opt/routefly/config.properties` 에 `app.sha256=AA:BB:…,CC:DD:…`(쉼표로 여럿) → 톰캣 재시작 (홍TV님)
3. nginx 에 사이트 뿌리 주소를 넘기는 줄(docs/deploy-lightsail.md 15번) → `https://routefly.kr/.well-known/assetlinks.json` 이 JSON 으로 보이면 됨
4. 앱을 다시 깔고(설치 때 안드로이드가 확인), 폰 설정 → 앱 → routefly → 기본으로 열기 → "지원되는 링크 열기"가 켜졌는지 · routefly.kr 이 "확인됨"인지
