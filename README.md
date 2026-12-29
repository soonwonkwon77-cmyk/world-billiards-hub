# 세계 당구 소식 (World Billiards Hub)

캐롬(3쿠션), PBA·LPBA(프로당구), 스누커, 포켓볼(9볼)의 최신 뉴스, 국제 대회 일정, 세계 랭킹을 한눈에 모아보는 한국어 정적 큐레이션 웹사이트입니다. 외부 유료 API나 백엔드 없이 정적 파일만으로 **Cloudflare Pages**에 바로 배포할 수 있습니다.

## 파일 구조

- `index.html` — Tailwind CSS CDN 기반 스포츠 매거진 메인 페이지
- `data.json` — 뉴스, 대회 일정, 종목별 랭킹 데이터
- `app.js` — `data.json` fetch, 종목 필터, 실시간 검색, 랭킹 요약 연동, 라이트/다크 모드

## 로컬 실행 방법

브라우저 보안 정책(CORS) 때문에 `index.html`을 직접(`file://`) 열면 `data.json` 로드가 차단될 수 있습니다. 아래 방법 중 하나로 실행하세요.

- **VS Code Live Server**: `index.html` 우클릭 → `Open with Live Server`
- **Python 간단 서버**:
  ```bash
  python3 -m http.server 8000
  ```
  실행 후 `http://localhost:8000` 접속

## 무료 자동 업데이트 (GitHub Actions)

별도 서버나 유료 API 키 없이 [`.github/workflows/update-news.yml`](.github/workflows/update-news.yml)과 [`scripts/update_news.py`](scripts/update_news.py)로 뉴스를 자동 갱신합니다.

- **실행 주기**: 매일 오전 **9:00 KST** (`0 0 * * *` UTC) 자동 실행
- **수집 방식**: Google 뉴스 공개 RSS 피드 (캐롬 · PBA · 스누커 · 포켓볼, 종목당 최신 3건)
- **대회 상태 자동 전환**: `data.json`의 `startDate`/`endDate` 기준으로 `예정` → `진행중` → `종료` 배지를 자동 갱신
- **장애 안전장치**: 특정 피드 수집이 실패해도 기존 `data.json` 기사를 유지해 빈 화면을 방지
- **수동 실행**: GitHub 저장소 **Actions** 탭 → **Update Billiards News** → **Run workflow**

> 랭킹(`rankings`)과 신규 대회 일정(`tournaments`)은 공식 투어 발표 기준으로 필요할 때 `data.json`만 수정하면 됩니다.

## Cloudflare Pages 배포 방법

1. Cloudflare 대시보드 → **Workers & Pages** → **Create** → **Pages** → **Import an existing Git repository**
2. 이 저장소(`world-billiards-hub`) 선택
3. 빌드 설정:
   - **Framework preset**: `None`
   - **Build command**: *(비워 두기)*
   - **Build output directory**: `/`
4. **Save and Deploy** 클릭 → 자동 발급된 `https://<프로젝트명>.pages.dev` 주소로 접속

이후에는 `data.json` 파일만 수정(또는 자동 업데이트 실행)해 `main` 브랜치에 푸시하면 자동 재배포됩니다.
