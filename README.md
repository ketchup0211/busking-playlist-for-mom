# 엄마의 버스킹

부를 수 있는 노래를 등록하면 오늘 공연에 맞는 선곡과 순서를 제안하는 웹앱입니다. 설치할 패키지가 없습니다.

- 배포 주소: https://ketchup0211.github.io/busking-playlist-for-mom/
- 바로 열기: `index.html` 더블클릭
- 서버로 열기: `python3 -m http.server 4321` 실행 후 http://localhost:4321
- 추천 로직 테스트: `node --test test/*.js`

| 파일 | 역할 |
|---|---|
| `recommend.js` | 점수 계산, 곡 고르기, 순서 짜기. 점수 비중은 `WEIGHTS`에서 조절 |
| `app.js` | 화면, 끌어서 옮기기, 저장 |
| `sw.js`, `manifest.webmanifest` | 홈 화면 추가, 오프라인 실행 (HTTPS 주소로 올렸을 때 동작) |

데이터는 브라우저의 localStorage에만 저장됩니다. 주소가 바뀌면(파일로 열기 → 인터넷 주소) 데이터가 따라가지 않으니 `내 노래 > 백업과 복원`을 이용하세요.
