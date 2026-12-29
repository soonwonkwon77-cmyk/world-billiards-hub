#!/usr/bin/env python3
"""
세계 당구 소식 (World Billiards Hub) 무료 자동 뉴스 업데이터

- 외부 유료 API / 별도 패키지 설치 없음 (Python 3 표준 라이브러리만 사용)
- Google 뉴스 공개 RSS 피드에서 종목별(캐롬·PBA·스누커·포켓볼) 최신 기사를 수집
- data.json의 news 목록과 대회 상태 배지(예정/진행중/종료)를 자동 갱신
- 각 종목의 피드 요청이 실패하면 기존 data.json 기사를 그대로 유지해 빈 화면을 방지
"""

from __future__ import annotations

import argparse
import datetime as dt
import email.utils
import hashlib
import html
import json
import re
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_PATH = ROOT_DIR / "data.json"
KST = dt.timezone(dt.timedelta(hours=9))
USER_AGENT = "Mozilla/5.0 (compatible; WorldBilliardsHubBot/1.0; +https://github.com/soonwonkwon77-cmyk/world-billiards-hub)"

MAX_ITEMS_PER_CATEGORY = 3
MAX_AGE_DAYS = 240

SOURCE_NAME_ALIASES = {
    "mkbn.mk.co.kr": "MK빌리어드",
    "programs.sbs.co.kr": "SBS",
    "www.xportsnews.com": "엑스포츠뉴스",
    "xportsnews.com": "엑스포츠뉴스",
    "thebilliards.kr": "빌리어즈",
    "www.thebilliards.kr": "빌리어즈",
    "www.wst.tv": "World Snooker Tour",
    "wst.tv": "World Snooker Tour",
    "www.umb-carom.org": "UMB (세계캐롬연맹)",
    "www.pbatour.org": "PBA (프로당구협회)",
    "worldnineballtour.com": "World Nineball Tour",
}

CATEGORY_CONFIGS: dict[str, dict[str, Any]] = {
    "carom": {
        "label": "캐롬",
        "feeds": [
            {
                "hl": "ko",
                "gl": "KR",
                "ceid": "KR:ko",
                "lang": "ko",
                "query": "3쿠션 월드컵 OR UMB 3쿠션 OR 조명우 당구",
            }
        ],
        "include": ["3쿠션", "캐롬", "umb", "월드컵", "조명우", "김행직", "허정한", "에디 멕스", "당구"],
        "exclude": ["볼링", "프로볼링", "kpba", "pba", "lpba", "팀리그", "야구", "축구", "주식", "vietnam.vn", "블로그", "게임"],
    },
    "pba": {
        "label": "PBA",
        "feeds": [
            {
                "hl": "ko",
                "gl": "KR",
                "ceid": "KR:ko",
                "lang": "ko",
                "query": "프로당구 PBA OR LPBA 챔피언십",
            }
        ],
        "include": ["pba", "lpba", "프로당구"],
        "exclude": ["볼링", "프로볼링", "kpba", "스톰컵", "퍼펙트게임", "레인", "vietnam.vn", "블로그"],
    },
    "snooker": {
        "label": "스누커",
        "feeds": [
            {
                "hl": "ko",
                "gl": "KR",
                "ceid": "KR:ko",
                "lang": "ko",
                "query": "스누커",
            },
            {
                "hl": "ko",
                "gl": "KR",
                "ceid": "KR:ko",
                "lang": "ko",
                "query": "스누커 OR 오설리번 OR 우이쩌 OR 자오신퉁",
            },
        ],
        "include": ["스누커", "오설리번", "헨드리", "우이쩌", "우이저", "자오신퉁", "당구 황제"],
        "exclude": ["셧다운", "미군", "대외 원조", "관세", "대통령", "vietnam.vn", "블로그", "게임", "치과", "복지관"],
    },
    "pool": {
        "label": "포켓볼",
        "feeds": [
            {
                "hl": "ko",
                "gl": "KR",
                "ceid": "KR:ko",
                "lang": "ko",
                "query": "포켓9볼 OR 포켓10볼 OR 서서아 당구 OR 포켓볼 선수권 OR 포켓볼 우승",
            },
            {
                "hl": "ko",
                "gl": "KR",
                "ceid": "KR:ko",
                "lang": "ko",
                "query": "포켓볼 당구",
            },
        ],
        "include": ["포켓볼", "포켓9볼", "포켓10볼", "9볼", "10볼", "모스코니컵", "서서아", "포켓당구"],
        "exclude": [
            "수영장", "pba", "lpba", "캐롬", "3쿠션", "vietnam.vn",
            "블로그", "게임", "frvr", "온라인", "3d", "치과", "복지관",
            "동호인", "주민자치", "어르신", "노인",
        ],
    },
}


def build_rss_url(feed: dict[str, str]) -> str:
    params = urllib.parse.urlencode(
        {
            "q": feed["query"],
            "hl": feed["hl"],
            "gl": feed["gl"],
            "ceid": feed["ceid"],
        }
    )
    return f"https://news.google.com/rss/search?{params}"


def clean_html(raw: str) -> str:
    if not raw:
        return ""
    text = html.unescape(raw)
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def normalize_source(raw_source: str) -> str:
    s = raw_source.strip()
    if s.lower() in SOURCE_NAME_ALIASES:
        return SOURCE_NAME_ALIASES[s.lower()]
    # URL 형태로 들어오는 매체명 정리 (예: https://www.2news.co.kr/ -> 2news.co.kr)
    if re.match(r"^https?://", s, re.I):
        host = urllib.parse.urlparse(s).netloc
        s = re.sub(r"^www\.", "", host, flags=re.I)
    return SOURCE_NAME_ALIASES.get(s.lower(), s or "외부 매체")


def clean_title(raw_title: str, raw_source: str) -> str:
    title = clean_html(raw_title)
    if raw_source:
        suffix = f" - {raw_source.strip()}"
        if title.endswith(suffix):
            title = title[: -len(suffix)].strip()
    # 구글 뉴스 끝에 남은 "- 매체명" 패턴 추가 정리
    title = re.sub(r"\s+-\s+[^-]{2,30}$", "", title).strip() if " - " in title and not raw_source else title
    return title


def normalize_key(text: str) -> str:
    return re.sub(r"[^0-9a-z가-힣]+", "", text.lower())


def parse_pub_date(raw_date: str, today_kst: dt.date) -> dt.date | None:
    if not raw_date:
        return None
    try:
        parsed = email.utils.parsedate_to_datetime(raw_date)
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=dt.timezone.utc)
        d = parsed.astimezone(KST).date()
        # 미래 날짜 오표기는 오늘 날짜로 보정
        return min(d, today_kst)
    except Exception:
        return None


def is_valid_url(url: str) -> bool:
    try:
        parsed = urllib.parse.urlparse(url)
        return parsed.scheme in ("http", "https") and bool(parsed.netloc)
    except Exception:
        return False


def matches_keywords(text: str, include: list[str], exclude: list[str]) -> bool:
    low = text.lower()
    if any(kw.lower() in low for kw in exclude):
        return False
    return any(kw.lower() in low for kw in include)


def make_summary(title: str, raw_desc: str, source: str, cat_label: str, pub_date: dt.date, lang: str) -> list[str]:
    desc = clean_html(raw_desc)
    # Google News 기본 description은 보통 제목 + 출처 반복이므로 중복 제거
    desc_norm = normalize_key(desc)
    title_norm = normalize_key(title)
    source_norm = normalize_key(source)
    is_duplicate_desc = (
        not desc
        or desc_norm == title_norm
        or desc_norm == f"{title_norm}{source_norm}"
        or (title_norm and desc_norm.startswith(title_norm) and len(desc_norm) - len(title_norm) < len(source_norm) + 8)
    )

    lines: list[str] = []
    if not is_duplicate_desc and len(desc) >= 20:
        clipped = desc[:135].rstrip() + ("…" if len(desc) > 135 else "")
        lines.append(clipped)
    elif lang == "en":
        lines.append(f"{source}에서 전한 {cat_label} 해외 투어 최신 기사입니다. (영문 원문)")
    else:
        lines.append(f"{source}에서 보도한 {cat_label} 부문 최신 기사입니다.")

    lines.append(f"발행일 {pub_date.strftime('%Y.%m.%d')} · 상세 내용은 '원문 보기'에서 확인하세요.")
    return lines


def make_item_id(category: str, url: str) -> str:
    digest = hashlib.sha1(url.encode("utf-8")).hexdigest()[:8]
    return f"{category}-rss-{digest}"


def fetch_feed_items(
    category: str,
    cfg: dict[str, Any],
    feed: dict[str, str],
    today_kst: dt.date,
) -> list[dict[str, Any]]:
    url = build_rss_url(feed)
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=15) as resp:
        xml_bytes = resp.read()

    root = ET.fromstring(xml_bytes)
    results: list[dict[str, Any]] = []
    cutoff = today_kst - dt.timedelta(days=MAX_AGE_DAYS)

    for node in root.findall("./channel/item"):
        raw_title = node.findtext("title", "")
        raw_link = (node.findtext("link", "") or "").strip()
        raw_source = node.findtext("source", "") or ""
        raw_desc = node.findtext("description", "") or ""
        raw_pub = node.findtext("pubDate", "") or ""

        if not is_valid_url(raw_link):
            continue

        pub_date = parse_pub_date(raw_pub, today_kst)
        if pub_date is None or pub_date < cutoff:
            continue

        title = clean_title(raw_title, raw_source)
        if len(title) < 8:
            continue

        # 한국어 사이트이므로 제목에 한글이 없는 외신 기사는 제외
        if not re.search(r"[가-힣]", title):
            continue

        if not matches_keywords(f"{title} {raw_source}", cfg["include"], cfg["exclude"]):
            continue

        source = normalize_source(raw_source)
        results.append(
            {
                "id": make_item_id(category, raw_link),
                "category": category,
                "categoryLabel": cfg["label"],
                "date": pub_date.isoformat(),
                "title": title,
                "summary": make_summary(title, raw_desc, source, cfg["label"], pub_date, feed["lang"]),
                "source": source,
                "url": raw_link,
                "_lang": feed["lang"],
            }
        )

    return results


def fetch_category_news(
    category: str,
    cfg: dict[str, Any],
    existing_items: list[dict[str, Any]],
    today_kst: dt.date,
    global_seen_titles: set[str],
) -> list[dict[str, Any]]:
    collected: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    seen_titles: set[str] = set()
    had_success = False

    for feed in cfg["feeds"]:
        try:
            items = fetch_feed_items(category, cfg, feed, today_kst)
            had_success = True
            collected.extend(items)
        except Exception as exc:
            print(f"[WARN] {category} ({feed['lang']}) RSS 수집 실패: {exc}", file=sys.stderr)

    # 한국어 기사 우선 + 최신순 정렬
    collected.sort(key=lambda x: (x["date"], 1 if x.get("_lang") == "ko" else 0), reverse=True)

    # 만약 최근 60일 이내 한국어 기사가 있으면 그쪽을 우선 채우고, 부족하면 영문 기사로 보충
    recent_cutoff = (today_kst - dt.timedelta(days=60)).isoformat()
    ko_recent = [x for x in collected if x.get("_lang") == "ko" and x["date"] >= recent_cutoff]
    others = [x for x in collected if x not in ko_recent]
    ordered = ko_recent + sorted(others, key=lambda x: x["date"], reverse=True)

    picked: list[dict[str, Any]] = []
    for item in ordered:
        t_key = normalize_key(item["title"])
        u_key = item["url"]
        if not t_key or t_key in seen_titles or t_key in global_seen_titles or u_key in seen_urls:
            continue
        seen_titles.add(t_key)
        global_seen_titles.add(t_key)
        seen_urls.add(u_key)
        clean_item = {k: v for k, v in item.items() if not k.startswith("_")}
        picked.append(clean_item)
        if len(picked) >= MAX_ITEMS_PER_CATEGORY:
            break

    # 수집 결과가 없으면 기존 데이터를 보존 (빈 화면 방지)
    if not picked:
        fallback = [dict(x) for x in existing_items if x.get("category") == category]
        if not had_success:
            print(f"[INFO] {category}: 피드 오류로 기존 기사 {len(fallback)}건을 유지합니다.")
        else:
            print(f"[INFO] {category}: 필터 통과 기사가 없어 기존 기사 {len(fallback)}건을 유지합니다.")
        for item in fallback:
            t_key = normalize_key(item.get("title", ""))
            if t_key:
                global_seen_titles.add(t_key)
        return fallback

    return picked


def update_tournament_statuses(tournaments: list[dict[str, Any]], today_kst: dt.date) -> int:
    changed = 0
    for event in tournaments:
        start_raw = event.get("startDate")
        end_raw = event.get("endDate")
        if not start_raw or not end_raw:
            continue
        try:
            start_d = dt.date.fromisoformat(start_raw)
            end_d = dt.date.fromisoformat(end_raw)
        except ValueError:
            continue

        if today_kst < start_d:
            new_status = "예정"
        elif start_d <= today_kst <= end_d:
            new_status = "진행중"
        else:
            new_status = "종료"

        if event.get("status") != new_status:
            event["status"] = new_status
            changed += 1
    return changed


def main() -> int:
    parser = argparse.ArgumentParser(description="Update World Billiards Hub data.json from free RSS feeds.")
    parser.add_argument("--dry-run", action="store_true", help="파일을 저장하지 않고 결과만 출력")
    args = parser.parse_args()

    if not DATA_PATH.exists():
        print(f"[ERROR] {DATA_PATH} 파일이 없습니다.", file=sys.stderr)
        return 1

    original_text = DATA_PATH.read_text(encoding="utf-8")
    data = json.loads(original_text)
    today_kst = dt.datetime.now(KST).date()

    old_news = data.get("news", [])
    old_tournaments = data.get("tournaments", [])

    # 기존 뉴스 비교용 (id 제외 제목/URL/날짜 기준)
    def news_signature(items: list[dict[str, Any]]) -> list[tuple[str, str, str, str]]:
        return sorted(
            (i.get("category", ""), i.get("date", ""), i.get("title", ""), i.get("url", ""))
            for i in items
        )

    global_seen_titles: set[str] = set()
    new_news: list[dict[str, Any]] = []
    for cat, cfg in CATEGORY_CONFIGS.items():
        cat_items = fetch_category_news(cat, cfg, old_news, today_kst, global_seen_titles)
        new_news.extend(cat_items)

    # 전체 뉴스 날짜 최신순 정렬
    new_news.sort(key=lambda x: x.get("date", ""), reverse=True)

    status_changes = update_tournament_statuses(old_tournaments, today_kst)
    news_changed = news_signature(old_news) != news_signature(new_news)

    new_site_note = (
        "매일 오전 9시(KST) GitHub Actions가 공개 뉴스 RSS에서 최신 기사를 자동 수집해 갱신합니다. "
        "대회 일정과 랭킹은 공식 투어 발표 기준으로 관리됩니다."
    )
    note_changed = data.get("siteNote") != new_site_note

    if not news_changed and status_changes == 0 and not note_changed:
        print(f"[INFO] 변경 사항 없음 ({today_kst.isoformat()} KST) — data.json 유지")
        return 0

    data["news"] = new_news
    data["tournaments"] = old_tournaments
    data["siteNote"] = new_site_note
    data["lastUpdated"] = today_kst.isoformat()

    counts = {cat: sum(1 for n in new_news if n["category"] == cat) for cat in CATEGORY_CONFIGS}
    print(f"[OK] 뉴스 갱신 완료 ({today_kst.isoformat()} KST): 총 {len(new_news)}건 {counts}, 대회 상태 변경 {status_changes}건")

    if args.dry_run:
        print(json.dumps(new_news, ensure_ascii=False, indent=2))
        return 0

    updated_text = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    DATA_PATH.write_text(updated_text, encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
