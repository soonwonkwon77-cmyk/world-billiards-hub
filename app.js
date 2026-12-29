'use strict';

/**
 * 세계 당구 소식 (World Billiards Hub)
 * 정적 data.json 기반 필터링, 실시간 검색, 테마 전환 스크립트
 */

const CATEGORY_META = {
  all: { label: '전체', order: ['carom', 'pba', 'snooker', 'pool'] },
  carom: {
    label: '캐롬',
    badgeClass:
      'bg-[#FDF1F1] text-[#9A2C2C] border-[#F2D5D5] dark:bg-[#321B1B] dark:text-[#F1A3A3] dark:border-[#532B2B]',
    dotClass: 'bg-[#B03A3A]',
    rankAccent: 'text-[#9A2C2C] dark:text-[#F1A3A3]',
  },
  pba: {
    label: 'PBA',
    badgeClass:
      'bg-[#FEF6E8] text-[#9A5B06] border-[#F1DCB5] dark:bg-[#2E2212] dark:text-[#F2C066] dark:border-[#4F3B1F]',
    dotClass: 'bg-[#C4760A] dark:bg-[#F2C066]',
    rankAccent: 'text-[#9A5B06] dark:text-[#F2C066]',
  },
  snooker: {
    label: '스누커',
    badgeClass:
      'bg-[#EEF6F3] text-[#0F5C43] border-[#CFE3DC] dark:bg-[#142A22] dark:text-[#6CD3B0] dark:border-[#244A3D]',
    dotClass: 'bg-[#0F5C43] dark:bg-[#45B08C]',
    rankAccent: 'text-[#0F5C43] dark:text-[#6CD3B0]',
  },
  pool: {
    label: '포켓볼',
    badgeClass:
      'bg-[#EFF5FA] text-[#1D4E78] border-[#CFE0EE] dark:bg-[#172636] dark:text-[#86BDF2] dark:border-[#29415A]',
    dotClass: 'bg-[#1D5B8C] dark:bg-[#60A5FA]',
    rankAccent: 'text-[#1D4E78] dark:text-[#86BDF2]',
  },
};

const STATUS_BADGE_MAP = {
  예정: 'bg-[#EFF5FA] text-[#1D4E78] border-[#CFE0EE] dark:bg-[#172636] dark:text-[#86BDF2] dark:border-[#29415A]',
  진행중: 'bg-[#E9F6F0] text-[#0B6647] border-[#BBE2D2] dark:bg-[#132E24] dark:text-[#6AE0B5] dark:border-[#245946]',
  종료: 'bg-[#F2F0EA] text-[#5C645E] border-[#E0DDD4] dark:bg-[#212724] dark:text-[#9CA8A1] dark:border-[#343E39]',
};

const state = {
  data: null,
  activeCategory: 'all',
  searchQuery: '',
};

const dom = {
  lastUpdated: document.getElementById('last-updated'),
  lastUpdatedMobile: document.getElementById('last-updated-mobile'),
  statNewsCount: document.getElementById('stat-news-count'),
  statTournamentCount: document.getElementById('stat-tournament-count'),
  statActiveCount: document.getElementById('stat-active-count'),
  siteNote: document.getElementById('site-note'),

  tabButtons: Array.from(document.querySelectorAll('.tab-btn')),
  searchInput: document.getElementById('search-input'),
  searchClear: document.getElementById('search-clear'),
  searchKbd: document.getElementById('search-kbd'),

  themeToggle: document.getElementById('theme-toggle'),
  iconSun: document.getElementById('icon-sun'),
  iconMoon: document.getElementById('icon-moon'),

  errorBanner: document.getElementById('error-banner'),
  errorMessage: document.getElementById('error-message'),
  retryBtn: document.getElementById('retry-btn'),
  copyCmdBtn: document.getElementById('copy-cmd-btn'),

  contentLayout: document.getElementById('content-layout'),
  newsSkeleton: document.getElementById('news-skeleton'),
  newsGrid: document.getElementById('news-grid'),
  newsResultMeta: document.getElementById('news-result-meta'),

  tournamentList: document.getElementById('tournament-list'),
  tournamentResultMeta: document.getElementById('tournament-result-meta'),

  rankingPanel: document.getElementById('ranking-panel'),
  rankingSubtitle: document.getElementById('ranking-subtitle'),
};

/**
 * XSS 방지용 HTML 이스케이프
 */
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * 외부 URL 검증 (http / https 만 허용)
 */
function safeUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl));
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch {
    // 잘못된 URL은 안전한 기본값 반환
  }
  return '#';
}

/**
 * YYYY-MM-DD 형식을 한국어 표기(2026.12.28)로 변환
 */
function formatDate(dateStr) {
  if (!dateStr) return '—';
  return String(dateStr).replace(/-/g, '.');
}

/**
 * 테마 아이콘 및 접근성 라벨 동기화
 */
function syncThemeUI() {
  const isDark = document.documentElement.classList.contains('dark');
  dom.iconSun.classList.toggle('hidden', !isDark);
  dom.iconMoon.classList.toggle('hidden', isDark);
  dom.themeToggle.setAttribute(
    'aria-label',
    isDark ? '라이트 모드로 전환' : '다크 모드로 전환'
  );
}

function toggleTheme() {
  const isDark = document.documentElement.classList.toggle('dark');
  try {
    localStorage.setItem('wbh-theme', isDark ? 'dark' : 'light');
  } catch {
    // 저장 불가 환경 무시
  }
  syncThemeUI();
}

/**
 * 종목 탭 활성 스타일 갱신
 */
function updateTabStyles() {
  dom.tabButtons.forEach((btn) => {
    const isActive = btn.dataset.category === state.activeCategory;
    btn.setAttribute('aria-selected', String(isActive));

    if (isActive) {
      btn.className =
        'tab-btn shrink-0 px-4 py-2 rounded-full text-sm font-semibold transition-all cursor-pointer border inline-flex items-center gap-2 bg-felt text-white border-felt dark:bg-felt-light dark:text-[#0B1410] dark:border-felt-light shadow-sm';
    } else {
      btn.className =
        'tab-btn shrink-0 px-4 py-2 rounded-full text-sm font-semibold transition-all cursor-pointer border inline-flex items-center gap-2 bg-white text-ink border-[#DDD8CC] hover:border-felt/50 hover:text-felt dark:bg-obsidian-surface dark:text-[#D5DDD8] dark:border-[#2A3530] dark:hover:border-felt-light/50 dark:hover:text-felt-light';
    }

    // 활성 탭 내부의 컬러 점 대비 보정
    const dot = btn.querySelector('span');
    if (dot) {
      if (isActive) {
        dot.classList.remove('bg-[#B03A3A]', 'bg-[#C4760A]', 'dark:bg-[#F2C066]', 'bg-[#0F5C43]', 'dark:bg-[#45B08C]', 'bg-[#1D5B8C]', 'dark:bg-[#60A5FA]');
        dot.classList.add('bg-white/90', 'dark:bg-[#0B1410]/80');
      } else {
        const cat = btn.dataset.category;
        dot.className = `w-2 h-2 rounded-full ${CATEGORY_META[cat]?.dotClass || 'bg-current'}`;
      }
    }
  });
}

/**
 * 검색창 보조 UI(지우기 버튼 / 단축키 힌트) 갱신
 */
function syncSearchUI() {
  const hasQuery = state.searchQuery.trim().length > 0;
  dom.searchClear.classList.toggle('hidden', !hasQuery);
  if (hasQuery) {
    dom.searchKbd.classList.add('hidden');
    dom.searchKbd.classList.remove('sm:inline-flex');
  } else {
    dom.searchKbd.classList.add('hidden', 'sm:inline-flex');
  }
}

/**
 * 필터 조건 적용
 */
function getFilteredData() {
  const rawNews = Array.isArray(state.data?.news) ? state.data.news : [];
  const rawTournaments = Array.isArray(state.data?.tournaments) ? state.data.tournaments : [];
  const query = state.searchQuery.trim().toLowerCase();

  const matchesCategory = (item) =>
    state.activeCategory === 'all' || item.category === state.activeCategory;

  const news = rawNews
    .filter(matchesCategory)
    .filter((item) => {
      if (!query) return true;
      const summaryText = Array.isArray(item.summary) ? item.summary.join(' ') : String(item.summary ?? '');
      const haystack = `${item.title ?? ''} ${summaryText} ${item.source ?? ''} ${item.categoryLabel ?? ''}`.toLowerCase();
      return haystack.includes(query);
    })
    .sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')));

  const tournaments = rawTournaments
    .filter(matchesCategory)
    .filter((item) => {
      if (!query) return true;
      const haystack = `${item.name ?? ''} ${item.location ?? ''} ${item.broadcast ?? ''} ${item.status ?? ''} ${item.categoryLabel ?? ''}`.toLowerCase();
      return haystack.includes(query);
    });

  return { news, tournaments };
}

/**
 * 뉴스 카드 렌더링
 */
function renderNews(newsItems) {
  dom.newsSkeleton.classList.add('hidden');
  dom.newsGrid.classList.remove('hidden');

  const label = CATEGORY_META[state.activeCategory]?.label || '전체';
  const query = state.searchQuery.trim();
  dom.newsResultMeta.textContent = query
    ? `"${query}" 검색 결과 ${newsItems.length}건`
    : `${label} · ${newsItems.length}건`;

  if (newsItems.length === 0) {
    dom.newsGrid.innerHTML = `
      <div class="md:col-span-2 rounded-2xl border border-dashed border-[#D6D1C5] dark:border-[#2C3732] bg-white/60 dark:bg-obsidian-surface/60 px-6 py-12 text-center">
        <p class="text-base font-semibold text-ink dark:text-[#F2F0EA]">일치하는 뉴스 소식이 없습니다</p>
        <p class="mt-1.5 text-sm text-ink-muted dark:text-[#9AA69F]">다른 키워드를 입력하거나 종목 필터를 초기화해 보세요.</p>
        <button
          type="button"
          data-action="reset-filters"
          class="mt-4 inline-flex items-center px-4 py-2 rounded-full bg-felt text-white dark:bg-felt-light dark:text-[#0B1410] text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
        >
          필터 초기화
        </button>
      </div>
    `;
    return;
  }

  dom.newsGrid.innerHTML = newsItems
    .map((item, idx) => {
      const catMeta = CATEGORY_META[item.category] || CATEGORY_META.carom;
      const categoryLabel = item.categoryLabel || catMeta.label;
      const summaryItems = Array.isArray(item.summary)
        ? item.summary.slice(0, 3)
        : [String(item.summary ?? '')].filter(Boolean);
      const url = safeUrl(item.url);

      return `
        <article
          class="animate-fade-up flex flex-col h-full rounded-2xl bg-white dark:bg-obsidian-surface border border-[#E3DFD4] dark:border-[#242F2A] p-5 sm:p-6 hover:border-felt/40 dark:hover:border-felt-light/40 hover:shadow-[0_6px_20px_rgba(22,27,24,0.05)] dark:hover:shadow-[0_6px_20px_rgba(0,0,0,0.28)] transition-all duration-200"
          style="animation-delay: ${Math.min(idx * 45, 220)}ms"
        >
          <div class="flex items-center justify-between gap-2 mb-3.5">
            <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${catMeta.badgeClass}">
              <span class="w-1.5 h-1.5 rounded-full ${catMeta.dotClass}" aria-hidden="true"></span>
              ${escapeHtml(categoryLabel)}
            </span>
            <time class="text-xs text-ink-muted dark:text-[#96A49C] tabular-nums" datetime="${escapeHtml(item.date)}">
              ${escapeHtml(formatDate(item.date))}
            </time>
          </div>

          <h3 class="text-[17px] sm:text-lg font-bold tracking-tight leading-[1.4] text-ink dark:text-[#F2F0EA]">
            ${escapeHtml(item.title)}
          </h3>

          <ul class="mt-3.5 space-y-2 text-[13.5px] sm:text-sm leading-relaxed text-[#434C46] dark:text-[#BAC4BE] flex-1">
            ${summaryItems
              .map(
                (line) => `
                <li class="flex items-start gap-2">
                  <span class="mt-2 w-1 h-1 rounded-full bg-felt/60 dark:bg-felt-light/70 shrink-0" aria-hidden="true"></span>
                  <span>${escapeHtml(line)}</span>
                </li>`
              )
              .join('')}
          </ul>

          <div class="mt-5 pt-4 border-t border-[#EEEAE1] dark:border-[#242F2A] flex items-center justify-between gap-3">
            <span class="text-xs font-medium text-ink-muted dark:text-[#96A49C] truncate">
              ${escapeHtml(item.source)}
            </span>
            <a
              href="${escapeHtml(url)}"
              target="_blank"
              rel="noopener noreferrer"
              class="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-[#DCD7CA] dark:border-[#2E3A34] bg-paper/70 dark:bg-obsidian-elevated text-xs font-semibold text-ink dark:text-[#ECEAE3] hover:bg-felt hover:text-white hover:border-felt dark:hover:bg-felt-light dark:hover:text-[#0B1410] dark:hover:border-felt-light transition-colors"
            >
              원문 보기
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M7 17 17 7"></path>
                <path d="M7 7h10v10"></path>
              </svg>
            </a>
          </div>
        </article>
      `;
    })
    .join('');
}

/**
 * 다가오는 대회 일정 렌더링
 */
function renderTournaments(tournaments) {
  dom.tournamentResultMeta.textContent = `총 ${tournaments.length}개 대회`;

  if (tournaments.length === 0) {
    dom.tournamentList.innerHTML = `
      <div class="rounded-2xl border border-dashed border-[#D6D1C5] dark:border-[#2C3732] bg-white/60 dark:bg-obsidian-surface/60 px-6 py-10 text-center">
        <p class="text-sm font-semibold text-ink dark:text-[#F2F0EA]">조건에 맞는 대회 일정이 없습니다</p>
        <p class="mt-1 text-xs text-ink-muted dark:text-[#9AA69F]">다른 종목 탭을 선택하거나 검색어를 지워 확인해 주세요.</p>
      </div>
    `;
    return;
  }

  dom.tournamentList.innerHTML = tournaments
    .map((event, idx) => {
      const catMeta = CATEGORY_META[event.category] || CATEGORY_META.carom;
      const statusClass = STATUS_BADGE_MAP[event.status] || STATUS_BADGE_MAP['예정'];
      const officialUrl = safeUrl(event.officialUrl);
      const isLive = event.status === '진행중';

      return `
        <article
          class="animate-fade-up rounded-2xl bg-white dark:bg-obsidian-surface border border-[#E3DFD4] dark:border-[#242F2A] p-4 sm:p-5 hover:border-felt/35 dark:hover:border-felt-light/35 transition-colors"
          style="animation-delay: ${Math.min(idx * 45, 220)}ms"
        >
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2 mb-2">
                <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${statusClass}">
                  ${
                    isLive
                      ? '<span class="w-1.5 h-1.5 rounded-full bg-[#0F9D6C] dark:bg-[#5AE0B1]" aria-hidden="true"></span>'
                      : ''
                  }
                  ${escapeHtml(event.status)}
                </span>
                <span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${catMeta.badgeClass}">
                  ${escapeHtml(event.categoryLabel || catMeta.label)}
                </span>
                <span class="text-xs font-medium text-ink-muted dark:text-[#9AA69F] tabular-nums">
                  ${escapeHtml(event.dateRange)}
                </span>
              </div>

              <h3 class="text-base sm:text-[17px] font-bold tracking-tight text-ink dark:text-[#F2F0EA]">
                ${escapeHtml(event.name)}
              </h3>

              <div class="mt-2.5 flex flex-wrap gap-x-5 gap-y-1.5 text-xs sm:text-[13px] text-ink-muted dark:text-[#A3B0A8]">
                <span class="inline-flex items-center gap-1.5">
                  <svg class="w-3.5 h-3.5 shrink-0 opacity-75" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"></path>
                    <circle cx="12" cy="10" r="3"></circle>
                  </svg>
                  ${escapeHtml(event.location)}
                </span>
                <span class="inline-flex items-center gap-1.5">
                  <svg class="w-3.5 h-3.5 shrink-0 opacity-75" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <rect width="20" height="15" x="2" y="7" rx="2" ry="2"></rect>
                    <polyline points="17 2 12 7 7 2"></polyline>
                  </svg>
                  중계: ${escapeHtml(event.broadcast)}
                </span>
              </div>
            </div>

            <div class="shrink-0 flex sm:flex-col items-center sm:items-end justify-end">
              <a
                href="${escapeHtml(officialUrl)}"
                target="_blank"
                rel="noopener noreferrer"
                class="w-full sm:w-auto inline-flex items-center justify-center gap-1 px-3.5 py-2 rounded-xl border border-[#DDD8CC] dark:border-[#2E3A34] bg-paper/70 dark:bg-obsidian-elevated text-xs font-semibold text-ink dark:text-[#ECEAE3] hover:bg-felt hover:text-white hover:border-felt dark:hover:bg-felt-light dark:hover:text-[#0B1410] dark:hover:border-felt-light transition-colors"
              >
                공식 사이트
                <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M7 17 17 7"></path>
                  <path d="M7 7h10v10"></path>
                </svg>
              </a>
            </div>
          </div>
        </article>
      `;
    })
    .join('');
}

/**
 * 선택된 종목의 상위 랭킹 요약 렌더링
 */
function renderRankings() {
  const rankings = state.data?.rankings || {};
  const keysToRender =
    state.activeCategory === 'all'
      ? CATEGORY_META.all.order.filter((k) => rankings[k])
      : rankings[state.activeCategory]
        ? [state.activeCategory]
        : [];

  dom.rankingSubtitle.textContent =
    state.activeCategory === 'all'
      ? '전 종목 상위 랭커 한눈에 보기'
      : `${CATEGORY_META[state.activeCategory]?.label || ''} 부문 최신 순위`;

  if (keysToRender.length === 0) {
    dom.rankingPanel.innerHTML =
      '<div class="p-5 text-sm text-ink-muted dark:text-[#9AA69F]">랭킹 데이터가 없습니다.</div>';
    return;
  }

  dom.rankingPanel.innerHTML = keysToRender
    .map((key) => {
      const group = rankings[key];
      const catMeta = CATEGORY_META[key] || CATEGORY_META.carom;
      const players = Array.isArray(group.players) ? group.players.slice(0, 3) : [];
      const officialUrl = safeUrl(group.officialUrl);

      return `
        <div class="p-5">
          <div class="flex items-start justify-between gap-2 mb-3">
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <span class="w-2 h-2 rounded-full ${catMeta.dotClass} shrink-0" aria-hidden="true"></span>
                <h3 class="text-sm font-bold text-ink dark:text-[#F2F0EA] truncate">${escapeHtml(group.label)}</h3>
              </div>
              <p class="text-[11px] text-ink-muted dark:text-[#8E9B93] mt-0.5 tabular-nums">${escapeHtml(group.updatedAt)}</p>
            </div>
            <a
              href="${escapeHtml(officialUrl)}"
              target="_blank"
              rel="noopener noreferrer"
              class="shrink-0 text-[11px] font-semibold ${catMeta.rankAccent} hover:underline"
            >
              전체 ↗
            </a>
          </div>

          <ol class="space-y-2">
            ${players
              .map(
                (player) => `
                <li class="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-paper/75 dark:bg-obsidian-elevated/75 border border-[#ECE8DE] dark:border-[#26322D]">
                  <div class="flex items-center gap-3 min-w-0">
                    <span class="w-5 text-center font-serif font-bold text-base tabular-nums ${
                      player.rank === 1
                        ? 'text-felt dark:text-felt-light'
                        : 'text-ink-muted dark:text-[#8E9B93]'
                    }">
                      ${escapeHtml(player.rank)}
                    </span>
                    <div class="min-w-0">
                      <div class="text-sm font-semibold text-ink dark:text-[#F2F0EA] truncate">
                        ${escapeHtml(player.name)}
                      </div>
                      <div class="text-[11px] text-ink-muted dark:text-[#8E9B93] font-medium">
                        ${escapeHtml(player.country)}
                      </div>
                    </div>
                  </div>
                  <span class="shrink-0 text-xs font-semibold text-ink dark:text-[#E2E6E3] tabular-nums">
                    ${escapeHtml(player.score)}
                  </span>
                </li>`
              )
              .join('')}
          </ol>
        </div>
      `;
    })
    .join('');
}

/**
 * 상단 요약 지표 갱신
 */
function updateStats(filteredNews, filteredTournaments) {
  dom.statNewsCount.textContent = String(filteredNews.length);
  dom.statTournamentCount.textContent = String(filteredTournaments.length);
  const activeCount = filteredTournaments.filter(
    (t) => t.status === '예정' || t.status === '진행중'
  ).length;
  dom.statActiveCount.textContent = String(activeCount);
}

/**
 * 전체 화면 재렌더링
 */
function renderAll() {
  if (!state.data) return;
  updateTabStyles();
  syncSearchUI();
  const { news, tournaments } = getFilteredData();
  updateStats(news, tournaments);
  renderNews(news);
  renderTournaments(tournaments);
  renderRankings();
}

/**
 * 필터 및 검색 초기화
 */
function resetFilters() {
  state.activeCategory = 'all';
  state.searchQuery = '';
  dom.searchInput.value = '';
  renderAll();
}

/**
 * fetch 오류 배너 표시 (file:// CORS 안내 등)
 */
function showError(err) {
  dom.newsSkeleton.classList.add('hidden');
  dom.contentLayout.classList.add('opacity-40', 'pointer-events-none', 'select-none');
  dom.errorBanner.classList.remove('hidden');

  const isFileProtocol = window.location.protocol === 'file:';
  if (isFileProtocol) {
    dom.errorMessage.innerHTML =
      '현재 <code class="px-1.5 py-0.5 rounded bg-[#F0E2CA] dark:bg-[#33281A] text-xs font-mono">file://</code> 경로에서 직접 열려 브라우저 보안 정책(CORS)으로 <code class="px-1.5 py-0.5 rounded bg-[#F0E2CA] dark:bg-[#33281A] text-xs font-mono">data.json</code> 로드가 차단되었습니다. 아래 방법 중 하나로 로컬 서버를 실행해 주세요.';
  } else {
    dom.errorMessage.textContent = `데이터를 가져오는 중 문제가 발생했습니다 (${err?.message || '알 수 없는 오류'}). data.json 파일 위치와 JSON 형식을 확인해 주세요.`;
  }

  dom.newsResultMeta.textContent = '로드 실패';
  dom.tournamentResultMeta.textContent = '';
}

function hideError() {
  dom.errorBanner.classList.add('hidden');
  dom.contentLayout.classList.remove('opacity-40', 'pointer-events-none', 'select-none');
}

/**
 * data.json 불러오기
 */
async function loadData() {
  hideError();
  dom.newsSkeleton.classList.remove('hidden');
  dom.newsGrid.classList.add('hidden');

  try {
    const response = await fetch('./data.json', { cache: 'no-cache' });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`);
    }
    const json = await response.json();
    state.data = json;

    const updatedText = formatDate(json.lastUpdated);
    dom.lastUpdated.textContent = updatedText;
    dom.lastUpdated.setAttribute('datetime', String(json.lastUpdated ?? ''));
    if (dom.lastUpdatedMobile) {
      dom.lastUpdatedMobile.textContent = `업데이트 ${updatedText}`;
    }
    if (json.siteNote && dom.siteNote) {
      dom.siteNote.textContent = json.siteNote;
    }

    renderAll();
  } catch (err) {
    console.error('[World Billiards Hub] data.json 로드 실패:', err);
    showError(err);
  }
}

/**
 * 이벤트 리스너 등록
 */
function bindEvents() {
  dom.themeToggle.addEventListener('click', toggleTheme);

  dom.tabButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.category || 'all';
      if (state.activeCategory === next) return;
      state.activeCategory = next;
      renderAll();
    });
  });

  dom.searchInput.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderAll();
  });

  dom.searchClear.addEventListener('click', () => {
    state.searchQuery = '';
    dom.searchInput.value = '';
    dom.searchInput.focus();
    renderAll();
  });

  // 키보드 단축키: '/' 검색 포커스, 'Escape' 검색 초기화
  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA') {
      e.preventDefault();
      dom.searchInput.focus();
    } else if (e.key === 'Escape' && document.activeElement === dom.searchInput) {
      if (state.searchQuery) {
        state.searchQuery = '';
        dom.searchInput.value = '';
        renderAll();
      } else {
        dom.searchInput.blur();
      }
    }
  });

  // 빈 상태의 필터 초기화 버튼 위임 처리
  dom.newsGrid.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-action="reset-filters"]');
    if (trigger) resetFilters();
  });

  dom.retryBtn.addEventListener('click', loadData);

  dom.copyCmdBtn.addEventListener('click', async () => {
    const cmd = 'python3 -m http.server 8000';
    try {
      await navigator.clipboard.writeText(cmd);
      dom.copyCmdBtn.textContent = '복사됨';
      setTimeout(() => {
        dom.copyCmdBtn.textContent = '복사';
      }, 1800);
    } catch {
      dom.copyCmdBtn.textContent = '직접 복사';
    }
  });
}

// 초기화 실행
syncThemeUI();
updateTabStyles();
bindEvents();
loadData();
