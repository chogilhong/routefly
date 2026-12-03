# 로그 읽기 전용 열쇠 (2026-10-27 홍TV님)

밖에서도 운영 오류를 볼 수 있게, 서버 톰캣 로그를 읽기만 하는 계정(logview)과 열쇠를 따로 둡니다.
배포 전용 열쇠(docs/deploy-key.md)와 같은 방식이고, 메인 열쇠(ubuntu, `C:\GH\config\routefly\*.pem`)는 그대로 홍TV님만 씁니다.

## 무엇이 되고 무엇이 안 되나

- 이 열쇠로 들어오면 `/usr/local/bin/routefly-logs` 만 돕니다(authorized_keys 의 `restrict,command=`). 셸 · scp · 터널은 안 됩니다.
  2026-10-30 부터 sshd 설정(`/etc/ssh/sshd_config.d/routefly-logview.conf` 의 `Match User logview` · `ForceCommand`)으로도 한 번 더 막습니다 - setup.sh 가 `sshd -t` 로 검사한 뒤에만 켬.
  배치 로그(`batch …`)에 비밀값처럼 보이는 것(password= · key= · jdbc:)은 `***` 로 가리고, 그런 낱말은 찾지 않습니다.
- 받는 명령(보낸 글을 낱말로 나눌 뿐 셸로 돌리지 않음):

| 명령 | 하는 일 |
|---|---|
| `files` | `/opt/tomcat/logs` 파일 목록(크기 · 시각, 한국 시간) |
| `tail [N]` | catalina.out 끝 N줄(기본 200, 많아야 3000) |
| `log 이름 [N]` | 그 폴더의 `.log` · `.out` · `.txt` 파일 끝 N줄(경로 · `..` 안 됨, 압축된 옛 로그는 안 됨) |
| `grep 낱말 [N]` | catalina.out 끝 5만 줄에서 그 낱말(글자 그대로, 영문 · 숫자 · `[ ] _ . : = -` 2~60자)이 든 줄의 마지막 N줄 |
| `batch files` · `batch log 이름 [N]` · `batch grep 낱말 [N]` · `batch timer` | 서버 배치 로그(`/app/routefly/batch/logs/batch`, 2026-10-30): 목록 · 끝 N줄(`foresttrail.log` 처럼) · 오늘 로그들에서 낱말 · 배치 타이머 상태. **routefly 계정으로** 읽어 설정(`deploy/conf`) · DB 는 못 읽음 |
| `health` | 서버 정기 점검(2026-10-31): 켜진 시간 · 메모리 · 디스크 · 서비스(톰캣 · nginx · DB · 배치 타이머) · 배치 마지막 회차 · 보안 업데이트 대기 · 재부팅 필요 · 인증서 남은 날. 끝 줄 `HEALTH OK` / `HEALTH WARN …`(디스크 85% · 남은 메모리 300MB · 꺼진 서비스 · 배치 실패 · 재부팅 · 보안 업데이트 · 인증서 20일 · 드론 공역 자료 3일 넘게 옛것 `airspace=Nd` · 한 번도 못 받음 `airspace=none` - 2026-11-18, /api/airspace 의 date 를 127.0.0.1:8080 으로 봄). logview 계정 그대로 읽기만. PC 받아 오기(21:00)가 매일 돌려 `routefly-batch\work\health\` 에 남김 |
| `wv 날짜 [부터 까지]` | 안드로이드 앱 웹뷰(UA "; wv)") 요청만 시각 순으로(2026-11-10): 시각 · 곳 해시 · 경로(공유 · 옮기기 번호는 "…") · 상태 · Android · Chrome 판. IP · 쿼리 없음 |
| `access 날짜 [부터 까지]` | 그 날(`YYYY-MM-DD`) 톰캣 접속 기록 요약(2026-10-28): 화면 수 · 경로 묶음 · 15분별 · 브라우저 종류(사람 · 검색 로봇 · AI 수집 · 프로그램 · Headless · 오래된 크롬) · 많이 연 곳 상위 10. 주소는 내보내지 않고, 돌릴 때마다 바뀌는 무작위 값과 섞은 해시 8글자만. 2026-11-06: `부터 까지`(HH:MM, 까지는 빼고 - 예 `access 2026-11-06 02:00 11:00`)로 그 시각만, 종류별 곳 수 · 그중 화면 js 가 돈 곳(/api/seen), js 를 안 낸 사람 쪽 곳의 브라우저 글 상위 10. 2026-11-08: 넘김 · 오류 응답(3xx · 4xx · 5xx, 304 빼고) 상태 · 경로 묶음별 합계 · 그중 검색 로봇 · 구글봇 수(코스 번호 · 주소 없이 - 없어진 코스 주소 301 확인, 경로 묶음에 없는 주소는 "그 밖"). 2026-12-03: 로봇 브라우저 글 상위 12(AI 수집 · 그 밖의 로봇 - 화면 · 곳, robots.txt 로 막은 수집기가 줄었는지), /api 이름별 요청 · 곳 · 그중 js 없는 사람 쪽 요청 · 429 수(/api/seen 빼고, 이름은 /api/이름(/짧은 낱말) 꼴만 · /api/xfer 뒤 번호는 가림 - 꾸민 수집기가 /api 를 긁는지) |

- 한 줄은 400자까지 자르고 제어 글자(색 바꾸기 등)는 지웁니다. 읽는 부분은 `/usr/local/sbin/routefly-logs-read` 하나이고, sudoers 는 logview 에 그 파일만 **tomcat 계정으로** 허용합니다
  (2026-10-28 점검 - 예전엔 root 로 돌아, 로그 폴더 주인인 tomcat 이 파일을 바로 가기로 바꿔치기하면 다른 파일까지 읽힐 수 있었음. 바꾼 뒤 설치 세 줄을 다시 돌림).
- `access` 의 주소 칸은 X-Forwarded-For 맨 뒤 값(nginx 가 붙인 실제 주소)만 쓰고, 경로는 `이름.html` 꼴만 셉니다(남이 만든 주소 글이 요약에 나오지 않게).
- 읽기만 합니다 - 로그 · 설정 · war 를 바꾸거나 지우지 못하고, `/opt/tomcat/logs` 밖(설정 파일 · DB)은 읽지 못합니다.
- 로그에는 접속 IP · 방 번호 같은 값이 들어 있을 수 있습니다. 보고 · 대화에는 필요한 오류 줄만 옮기고 IP · 토큰 · 개인정보는 빼거나 가립니다.

## 열쇠 두는 곳

- PC: `C:\GH\workspace\.deploy-key\routefly_logs`(비밀 열쇠, 저장소 밖) · `routefly_logs.pub`
- 새로 만들려면: `ssh-keygen -t ed25519 -N "" -C routefly-logs-pc -f C:\GH\workspace\.deploy-key\routefly_logs` 후 설치를 다시 합니다.

## 서버에 설치 (홍TV님 - 메인 열쇠가 필요, 한 번만)

PowerShell 에서 차례로:

```
scp -i "C:\GH\config\routefly\LightsailDefaultKey-ap-northeast-2.pem" -r C:\GH\workspace\routefly\tools\log-key ubuntu@routefly.kr:~/
scp -i "C:\GH\config\routefly\LightsailDefaultKey-ap-northeast-2.pem" C:\GH\workspace\.deploy-key\routefly_logs.pub ubuntu@routefly.kr:~/log-key/
ssh -i "C:\GH\config\routefly\LightsailDefaultKey-ap-northeast-2.pem" ubuntu@routefly.kr 'sudo bash ~/log-key/setup.sh && rm -rf ~/log-key'
```

마지막에 "로그 읽기 전용 계정 준비 끝" 이 나오면 됩니다.

읽기 명령을 늘렸을 때(예: 2026-10-28 `access`, 2026-10-30 `batch …`)도 같은 세 줄을 다시 돌리면 됩니다 - setup.sh 는 여러 번 돌려도 같은 결과이고, 열쇠는 그대로입니다.
`access` 는 서버의 python3 를 씁니다(Ubuntu 기본).

## 쓰기 (PC Claude - 언제든, 읽기만이라 "배포해" 같은 허락 없이)

```
C:\Windows\System32\OpenSSH\ssh.exe -i C:\GH\workspace\.deploy-key\routefly_logs -o BatchMode=yes logview@routefly.kr "grep [PARTY] 50"
C:\Windows\System32\OpenSSH\ssh.exe -i C:\GH\workspace\.deploy-key\routefly_logs -o BatchMode=yes logview@routefly.kr "access 2026-10-29"
```

## 없애기 (홍TV님, 메인 열쇠로)

```
ssh -i "C:\GH\config\routefly\LightsailDefaultKey-ap-northeast-2.pem" ubuntu@routefly.kr 'sudo deluser --remove-home logview; sudo rm -f /etc/sudoers.d/routefly-logs /usr/local/bin/routefly-logs /usr/local/sbin/routefly-logs-read'
```
