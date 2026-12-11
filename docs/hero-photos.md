# 산 페이지 대표 사진 · 공유 그림 (2026-11-21)

홍TV님 "고급지게" 1번(맨 위 대표 사진) · 5번(공유 그림에 사진 + 이름 + 높이). 코드는 끝났고, 사진 파일만 PC 가 넣으면 보입니다.

## 어디에 쓰나

- 산 페이지(/m/<산> · /en/m/<slug>) 설명 줄 바로 아래 큰 사진 + 오른쪽 아래 작은 출처 줄(`MountainServlet.heroBlock`).
- 공유 그림(/og/m/<산>.png - 카톡 · 밴드에 링크를 붙이면 뜨는 그림): 사진을 꽉 차게 자르고 아래쪽을 어둡게, 흰 글로 산 이름 · 높이, 오른쪽 아래 출처(`OgServlet.photoPng`).
- 사진이 없는 산은 지금 그대로(사진 칸 없음 · 예전 공유 그림).

## 넣는 법(PC)

1. 바탕 사진은 `docs/youtube/v2/썸네일.md` 표의 사진에서 고릅니다(이미 영상에 쓰고 출처를 적은 사진). 가로 사진이 좋습니다(세로 사진은 가운데만 보임).
2. 쓸 수 있는 사진: 공공누리 제1유형(`kogl1`) · CC0(`cc0`)만. 페이지와 공유 그림이 사진을 자르므로 CC BY-SA(그대로만)는 넣지 않습니다(코드가 막음). "AI 사용 금지" 사진도 넣지 않습니다.
3. 가로 1600px 안팎 jpg(품질 80 · 200KB 안팎)로 줄여 `src/main/webapp/img/hero/<영문 소문자 · 숫자 · ->.jpg` 로 저장(예: `dutasan.jpg`). 색은 바꾸지 않습니다.
   가로가 800px 넘으면 같은 이름으로 가로 800px 판도 `src/main/webapp/img/hero/800/` 에(크기만 줄임 · 자르지 않음, jpg 품질 80 - 15차 D3 2026-11-29: 폰은 이 판을 받음, srcset).
   예: 파이썬 PIL `ImageOps.exif_transpose(im).convert("RGB").resize((800, round(h * 800 / w)), Image.LANCZOS).save(…, quality=80, optimize=True, progressive=True)`. Checkup16ServerTest 가 파일이 있는지 봄.
4. `src/main/webapp/data/hero.json` 의 heroes 에 한 줄:
   ```
   "두타산": {"src": "img/hero/dutasan.jpg", "w": 1600, "h": 1067, "credit": "ⓒ한국관광콘텐츠랩 - 손명권 (공공누리 제1유형)", "license": "kogl1", "alt": "두타산 능선"}
   ```
   - 산 이름은 mountains100.json 의 id(shorts.json 과 같은 이름).
   - 여러 장(2026-11-21 홍TV님 "3~5개를 놓고 랜덤으로"): 값을 목록으로 - `"두타산": [{…첫 장…}, {…}, {…}]`. 산 페이지는 열 때마다 서버가 하나를 무작위로 고르고
     출처 줄도 그 사진 것, 공유 그림(카톡 · 밴드)은 첫 장 고정. 한 산에 1 ~ 5장(MountainHeroTest), 같은 장면이 겹치지 않게(능선 · 계곡 · 절 · 정상부 · 철 다른 것).
     파일 이름은 <영문>-2.jpg · -3.jpg 처럼.
   - w · h 는 줄인 뒤 실제 크기. credit 은 올리기 파일의 출처 글을 그대로.
5. 테스트(MountainHeroTest 가 규칙과 파일이 있는지 봄) → 커밋 · push. 공유 그림은 서버가 하루 담아 두므로 배포 뒤 다시 띄워야 새 그림.

## 나머지 산 한꺼번에(2026-12-11 홍TV님 "아직 사진이 없는 산들이 많아. 이제 많은 산들에서 사진을 가지고 있잖아. 이거 해줘")

- tools `video/youtube/shorts/make_hero.py`(tools f8cb363): 처음 18곳은 그대로, 나머지 산(mountains100 · mountains-more 에 있고 hero.json 에 없는 산)은 썸네일 바탕 → 쇼츠 2판 대본(docs/v2/<산>.md)에 나온 차례 → photos.tsv · extra.tsv 에 PC 비고가 있는 나머지 순서로, kogl1 · cc0 · 가로 사진만 산마다 4장까지. 비고에 "아님 · 뺌 · 얼굴 · 사람" 이 있으면 뺌.
- 파일 이름은 routefly Roman.slug(영어 주소와 같은 규칙) - tools v2/_hero/slugs.tsv.
- 순서: `python shorts/make_hero.py sheet` → v2/_hero/sheet.html 로 봄 → 뺄 것은 make_hero.py SKIP 에 → 다시 sheet → `write`(hero.json 에 있던 산은 건드리지 않고 새 산만, 가로 800 넘으면 img/hero/800/ 판도) → routefly 테스트.
- 2026-12-11 웹 셈(tsv 만 보고 - 가로 · 세로는 PC 가 파일로 가림): 나머지 215곳 가운데 쓸 수 있는 사진(kogl1 · cc0)이 있는 산 97곳(4장 82곳), 사진이 아예 없거나 CC BY-SA 뿐인 산 118곳(산림청 민원 답을 기다리는 산 포함).
- 콘텐츠랩 사진은 받아 둔 것이 720x480(it11) - 원본(it20)을 새로 받으려면 `--fetch`(사진 받기라 홍TV님 허락 뒤).

## 먼저 할 15곳

영상이 있는 산(shorts.json): 계룡산 · 공작산 · 금산 · 가리왕산 · 명성산 · 용문산 · 강천산 · 오봉산 · 칠갑산 · 오대산 · 적상산 · 지리산 · 두타산 · 주왕산 · 백운산(정선).

## 사진은 war 밖 서버 폴더(2026-12-11 홍TV님 "사진 war 밖으로" - 전달 PC-24 ~ 26)

대표 사진 336장(약 110MB)을 넣자 war 가 117MB 로 서버 deploy 한도(100MB)를 넘어, 사진은 war 에서 빼고 서버 폴더에 따로 둡니다. 화면 · hero.json · 테스트의 주소(img/hero/…)는 그대로입니다.

| 어디 | 사진이 있는 곳 |
|---|---|
| 저장소 · PC 로컬(이클립스 · robocopy 복사 배포) | `src/main/webapp/img/hero/` 그대로 - 로컬은 바뀌는 것 없음 |
| war | 없음 - `.claude/build-war.ps1` 이 빼고 `target\routefly-hero.zip`(<영문>.jpg · 800/<영문>.jpg)을 따로 만듦. hero.json 은 war 안 |
| 운영 서버 | `/var/www/routefly/hero`(바로 가기 → `hero.d/<판>`) - nginx 가 `/routefly/img/hero/` 로 내줌, 공유 그림(OgServlet)은 war 에 없으면 이 폴더에서 읽음(설정 hero.dir, 비우면 이 자리) |
| 서비스워커 | /img/hero/ 는 캐시에 담지 않고 늘 서버로(같은 이름으로 바꾼 사진도 바로) |

### 서버에 한 번(홍TV님 - 메인 열쇠)

1. 배포 전용 열쇠 스크립트를 다시 설치 - `docs/deploy-key.md` 「서버에 설치」 세 줄 그대로(hero-deploy · hero-rollback · hero-status 가 생김).
2. nginx - `/etc/nginx/sites-available/routefly` 의 443 server 블록 안, 바탕 지도 `location /routefly/tiles/ { … }` 바로 아래에:

```nginx
    # 산 페이지 대표 사진(2026-12-11 - war 밖, docs/hero-photos.md). hero 는 hero.d/<판> 을 가리키는 바로 가기(hero-deploy 가 바꿈)
    location /routefly/img/hero/ {
        alias /var/www/routefly/hero/;
        add_header Cache-Control "public, max-age=86400" always;
        # location 에 add_header 를 쓰면 server 쪽 add_header(HSTS)가 이어지지 않으니 여기 다시 적음
        add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
        add_header X-Content-Type-Options nosniff always;
    }
```

```bash
sudo cp /etc/nginx/sites-available/routefly ~/nginx-site.bak-20261211
sudo nano /etc/nginx/sites-available/routefly
sudo nginx -t && sudo systemctl reload nginx
```

순서: 1(스크립트 설치) → 아래 3 · 4(PC 가 사진 올리기) → 2(nginx) → 5(war). nginx 를 사진보다 먼저 바꾸면 사진을 올릴 때까지 사진 주소가 404(지금 운영 war 의 18곳 사진도 잠시 안 보임).

### 올리기(PC - 홍TV님 "배포해" 뒤)

3. `.claude\build-war.ps1` → `target\routefly.war`(사진 없음, 30MB 밑) · `target\routefly-hero.zip`
4. 사진 먼저: `cmd /c "ssh -i C:\GH\workspace\.deploy-key\routefly_deploy deploy@routefly.kr hero-deploy < C:\GH\workspace\routefly\target\routefly-hero.zip"` → "사진 판 <이름> N장"
5. war: 늘 하던 `deploy`
6. 확인: `curl -sI -A routefly-check https://routefly.kr/routefly/img/hero/dutasan.jpg`(200 · image/jpeg · HSTS · nosniff) · /m/ 여러 산 · 공유 그림 /routefly/og/m/<산>.png

- hero-deploy 는 zip 을 통째로 새 판으로 바꿉니다(늘 img/hero 전체를 올림 - 빠진 사진은 서버에서도 없어짐). 600MB · 5,000개 안, 이름은 `<영문>.jpg` · `800/<영문>.jpg` 만, 장당 1KB ~ 3MB, JPEG 머리(FF D8 FF)가 아니면 통째로 거절.
  새 폴더에 다 쓴 뒤 바로 가기만 바꾸므로 반쯤 바뀐 묶음은 보이지 않고, 지금 판 · 바로 앞 판만 남깁니다(`hero-rollback` 으로 앞 판, `hero-status`).
- 사진만 바뀌면 war 는 다시 올리지 않아도 됩니다. hero.json 이 바뀌면(새 산 · 새 장) war 도 - 사진을 먼저 올리고 war.
