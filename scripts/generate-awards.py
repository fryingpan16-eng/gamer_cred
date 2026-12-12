#!/usr/bin/env python3
"""Award history for Awards Night (migration 000064).

    python3 scripts/generate-awards.py fetch
        Downloads every game nomination and win into supabase/awards/nominations.tsv:
          The Game Awards (2014 on)       from each year's English Wikipedia article
          Spike Video Game Awards (2003–13) from the Spike Video Game Awards article
                                           (facts only; credited in the app)
        Each game is matched to IGDB through its Wikidata "IGDB game ID" (a slug).
        Games without one keep their name (never dealt as "not nominated") and
        are listed at the end.

    python3 scripts/generate-awards.py sql <migration file name>
        Writes supabase/migrations/<name> from the TSV: a full replacement of
        private.award_nominations (new slugs reach public.award_games, which
        igdb-proxy turns into games). Run it with a NEW migration name after
        each December's ceremony (e.g. 000070_awards_2027.sql).

Review the TSV diff before generating: it is the source of truth.
"""

import json
import pathlib
import re
import sys
import time
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
TSV = ROOT / 'supabase' / 'awards' / 'nominations.tsv'
UA = 'gamercred-awards-script/1.0 (build-time data import)'

SPIKE_PAGE = 'Spike_Video_Game_Awards'

def get(url: str, data: dict | None = None) -> dict:
    body = urllib.parse.urlencode(data).encode() if data else None
    req = urllib.request.Request(url, data=body, headers={'User-Agent': UA, 'Accept': 'application/sparql-results+json, application/json'})
    for attempt in range(6):
        time.sleep(1)  # be gentle: the APIs rate limit bursts
        try:
            with urllib.request.urlopen(req, timeout=60) as res:
                return json.load(res)
        except Exception as e:  # noqa: BLE001 - retry any network hiccup
            if attempt == 5:
                raise
            wait = getattr(e, 'headers', None) and e.headers.get('Retry-After')
            time.sleep(int(wait) if wait and wait.isdigit() else 5 * (attempt + 1))
    raise RuntimeError('unreachable')


def wikitext(page: str) -> str:
    return get('https://en.wikipedia.org/w/api.php', {
        'action': 'parse', 'page': page, 'prop': 'wikitext', 'format': 'json', 'formatversion': '2'})['parse']['wikitext']


def strip_templates(text: str, keep_inner: tuple[str, ...] = ('color',)) -> str:
    """Drops {{templates}} (nested ones too), keeping the last argument of {{color|…|X}}."""
    out, i = [], 0
    while i < len(text):
        if text.startswith('{{', i):
            depth, j = 0, i
            while j < len(text):
                if text.startswith('{{', j):
                    depth, j = depth + 1, j + 2
                elif text.startswith('}}', j):
                    depth, j = depth - 1, j + 2
                    if depth == 0:
                        break
                else:
                    j += 1
            inner = strip_templates(text[i + 2:j - 2], keep_inner)  # nested ones ({{efn}} in {{color}}) first
            if inner.split('|', 1)[0].strip().lower() in keep_inner:
                out.append(inner.rsplit('|', 1)[-1])
            i = j
        else:
            out.append(text[i])
            i += 1
    return ''.join(out)


def clean_category(text: str) -> str:
    text = re.sub(r'\[\[(?:[^\]|]+\|)?([^\]]+)\]\]', r'\1', re.sub(r'<ref[^>]*/>|<ref.*?</ref>', '', text, flags=re.S))
    text = strip_templates(text)
    text = re.sub(r"'{2,}", '', text).replace('&nbsp;', ' ')
    # "Most Addictive Game (viewer's choice)", "Critic's Choice (released after …)".
    text = re.sub(r'\s*\(.*?\)\s*$', '', text)
    return re.sub(r'\s+', ' ', re.sub(r'\s*/\s*', '/', text)).strip()  # "Sports / Racing" = "Sports/Racing"


# The game in one nominee line: the first italic title, linked (''[[Article|Shown]]'')
# or not (''Name''). Performance lines name a person first, then the game.
# Two quotes open italics, five bold italics; three are bold only (a person's name).
ITALIC_LINK = re.compile(r"(?<!')(?:'{5}|'{2})(?!')\s*\[\[([^\]|]+)(?:\|[^\]]+)?\]\]\s*''")
ITALIC_TEXT = re.compile(r"(?<!')(?:'{5}|'{2})(?!')([^'\[\]{}<>|]+)''")


def game_in(item: str) -> str | None:
    item = item.replace('&nbsp;', ' ')
    hits = [m for m in (ITALIC_LINK.search(item), ITALIC_TEXT.search(item)) if m]
    if not hits:
        return None
    m = min(hits, key=lambda h: h.start())
    return re.sub(r'\s+', ' ', m.group(1)).strip() or None


def items(cell: str) -> list[str]:
    parts = re.split(r'\n\s*\*+|<br\s*/?>', '\n' + cell)
    return [p.strip() for p in parts if p.strip() and not p.strip().startswith('{{')]


def table_rows(table: str):
    """Each row of a wikitable as (header cells, data cells)."""
    for row in table.split('\n|-')[1:]:
        heads, cells, cur = [], [], None
        for line in row.split('\n'):
            if line.startswith('!'):
                heads.extend(line[1:].split('!!'))
            elif line.startswith('|') and not line.startswith(('|-', '|}', '|+')):
                if cur is not None:
                    cells.append(cur)
                parts = line[1:].split('||')
                cells.extend(parts[:-1])
                cur = parts[-1]
            elif cur is not None:
                cur += '\n' + line
        if cur is not None:
            cells.append(cur)
        yield heads, cells


def cell_body(cell: str) -> str:
    """A cell without its attributes (valign="top" | …)."""
    m = re.match(r'^\s*(?:[\w-]+\s*=\s*("[^"]*"|\S+)\s*)+\|(?!\|)', cell)
    return cell[m.end():] if m else cell


# Categories that aren't about one game, even when a game turns up in them.
SKIP_CATEGORIES = {'Global Gaming Citizen', 'Industry Icon', 'Game Changer', 'Developer of the Year',
                   'Studio of the Year', 'Character of the Year', 'Best Adaptation', 'Chinese Fan Game Award',
                   'Best Fan Creation', 'Best User Creation', 'Content Creator of the Year', 'Trending Gamer',
                   'Gamer God', 'Best Student Game'}
SKIP_PATTERN = re.compile(r'Trailer|Publication|Web ?Site|Hall of Fame|Esports (?!Game)|Creator|Streamer|Moment|Vixen|Hero|Song|Character|Industry Icon|Global Gaming|Student|Badass', re.I)
# One award under its different names over the years (by name key), so "not
# nominated" and "which year" look across renames. Merging related awards is
# always safe: it only rules out more wrong answers.
AWARD_ALIASES = {
    'bestindie': 'bestindependent', 'bestindependentgamefueledbydew': 'bestindependent',
    'bestdebutindie': 'bestdebut', 'freshindie': 'bestdebut',
    'bestscoresoundtrack': 'bestscoremusic', 'bestscoreandmusic': 'bestscoremusic', 'bestmusicsounddesign': 'bestscoremusic',
    'bestvr': 'bestvrar', 'gamesforchange': 'gamesforimpact', 'esportsgameoftheyear': 'bestesports',
    'beststrategy': 'bestsimstrategy', 'bestonlineexperience': 'bestmultiplayer',
    'bestmobilehandheld': 'bestmobile', 'besthandheld': 'bestmobile', 'besthandheldmobile': 'bestmobile',
    'bestwireless': 'bestmobile', 'actiongameoftheyear': 'bestaction',
    'bestgamebasedonamovie': 'bestgamebasedonamovieortvshow', 'bestgamebasedonamovietvshow': 'bestgamebasedonamovieortvshow',
    'bestfirstperson': 'bestshooter', 'bestfirstpersonaction': 'bestshooter',
    'bestmusic': 'bestsoundtrack', 'bestrpg': 'bestroleplaying',
    'bestwiiwiiu': 'bestnintendo', 'bestwii': 'bestnintendo', 'bestps3': 'bestplaystation', 'bestxbox360': 'bestxbox',
}


def award_key(category: str) -> str:
    k = re.sub(r'[^a-z0-9]+', '', category.lower())
    k = re.sub(r'(?:of\d{4})$', '', k)
    k = re.sub(r'(?:videogame|game)$', '', k) if k != 'gameoftheyear' else k
    return AWARD_ALIASES.get(k, k)


def is_win(item: str) -> bool:
    return '{{double-dagger}}' in item or '‡' in item or item.lstrip().startswith("'''")


def tga(first: int = 2014) -> list[tuple]:
    """(year, category, won, title) from each year's "The Game Awards YYYY" article."""
    raw = []
    year = first
    while True:
        try:
            text = wikitext(f'The Game Awards {year}')
        except Exception:  # noqa: BLE001 - no article yet: done
            break
        # From "Winners and nominees" (or "Nominees", before the show) to the
        # multiple-nominations tables.
        start = re.search(r'^==\s*(?:[^=\n]*(?:Winners and nominees|Nominees)[^=\n]*|Awards)\s*==\s*$', text, flags=re.M)
        if not start:
            raise SystemExit(f'The Game Awards {year}: no "Winners and nominees" section (the page layout changed?)')
        end = re.search(r'^=+[^=\n]*(?:multiple|Presenters|References)[^=\n]*=+\s*$', text[start.end():], flags=re.M | re.I)
        section = text[start.end():start.end() + end.start()] if end else text[start.end():]
        for table in re.findall(r'\{\|.*?\n\|\}', section, flags=re.S):
            heads: list[str] = []
            for h, cells in table_rows(table):
                if h:
                    heads = [clean_category(cell_body(x)) for x in h]
                    continue
                for category, cell in zip(heads, cells):
                    if not category or category in SKIP_CATEGORIES or SKIP_PATTERN.search(category):
                        continue
                    for item in items(cell_body(cell)):
                        title = game_in(item)
                        if title:
                            raw.append((year, category, is_win(item), title))
        year += 1
    return raw


def spike() -> list[tuple]:
    """(year, category, won, title) from the Spike Video Game Awards article's yearly tables."""
    text = wikitext(SPIKE_PAGE)
    sections = re.split(r'^===\s*(\d{4}) awards\s*===\s*$', text, flags=re.M)
    raw = []
    for i in range(1, len(sections), 2):
        year = int(sections[i])
        body = sections[i + 1]
        table = body[body.find('{|'):body.find('\n|}')] if '{|' in body else ''
        for heads, cells in table_rows(table):
            if heads or len(cells) < 2:
                continue
            category = clean_category(cells[0])
            if not category or category in SKIP_CATEGORIES or SKIP_PATTERN.search(category):
                continue
            for won, cell in ((True, cells[1]), (False, cells[2] if len(cells) > 2 else '')):
                for item in items(cell):
                    title = game_in(item)
                    if title:
                        raw.append((year, category, won, title))
    return raw


# Nominees whose article isn't the game's own (the slug lookup then uses this title).
TITLE_FIXES = {'Soundtracks of Grand Theft Auto: San Andreas': 'Grand Theft Auto: San Andreas'}


def resolve(show: str, raw: list[tuple]) -> list[tuple]:
    raw = [(y, c, w, TITLE_FIXES.get(t, t)) for y, c, w, t in raw]
    slug = slugs_of(sorted({r[3] for r in raw}))
    # Links to a series page ("Assassin's Creed") or a bare name: try the game's own article.
    retry = {}
    for year, _c, _w, title in raw:
        if title not in slug:
            for alt in (f'{title} (video game)', f'{title} ({year} video game)', f'{title} ({year - 1} video game)'):
                retry[alt] = title
    for alt, s2 in slugs_of(sorted(retry)).items():
        slug.setdefault(retry[alt], s2)
    out, missing = [], []
    for year, category, won, title in raw:
        name = re.sub(r'\s*\((?:\d{4} )?video game\)$', '', title)
        out.append((show, year, category, won, slug.get(title, ''), name))
        if title not in slug:
            missing.append(f'{show} {year} {category}: {title}')
    for m in sorted(set(missing)):
        print('  no IGDB link:', m, file=sys.stderr)
    return out


def slugs_of(titles: list[str]) -> dict[str, str]:
    """Wikipedia titles → Wikidata items → IGDB slugs (titles without one are left out)."""
    qid: dict[str, str] = {}
    for n in range(0, len(titles), 50):
        page = titles[n:n + 50]
        res = get('https://en.wikipedia.org/w/api.php', {
            'action': 'query', 'prop': 'pageprops', 'ppprop': 'wikibase_item', 'redirects': '1',
            'format': 'json', 'formatversion': '2', 'titles': '|'.join(page)})['query']
        alias = {t: t for t in page}
        for key in ('normalized', 'redirects'):
            for r in res.get(key, []):
                for t, a in list(alias.items()):
                    if a == r['from']:
                        alias[t] = r['to']
        by_title = {p['title']: p.get('pageprops', {}).get('wikibase_item') for p in res.get('pages', [])}
        for t in page:
            if by_title.get(alias[t]):
                qid[t] = by_title[alias[t]]
    ids = sorted(set(qid.values()))
    slug: dict[str, str] = {}
    for n in range(0, len(ids), 50):
        ents = get('https://www.wikidata.org/w/api.php', {
            'action': 'wbgetentities', 'props': 'claims', 'format': 'json', 'ids': '|'.join(ids[n:n + 50])})['entities']
        for q, e in ents.items():
            claims = e.get('claims', {}).get('P5794', [])
            values = [c['mainsnak'].get('datavalue', {}).get('value') for c in claims if c.get('rank') != 'deprecated']
            if values and values[0]:
                slug[q] = values[0]
    return {t: slug[q] for t, q in qid.items() if q in slug}


def fetch() -> None:
    rows = resolve('tga', tga()) + resolve('spike', spike())
    # One row per (show, year, category, game); a win beats a nomination.
    best: dict[tuple, tuple] = {}
    for r in rows:
        k = (r[0], r[1], r[2], r[4] or r[5].lower())
        if k not in best or (r[3] and not best[k][3]):
            best[k] = r
    final = sorted(best.values(), key=lambda r: (r[0], r[1], r[2], not r[3], r[4]))
    TSV.parent.mkdir(parents=True, exist_ok=True)
    with TSV.open('w', encoding='utf-8') as f:
        f.write('show\tyear\tcategory\taward\twon\tslug\ttitle\n')
        for show, year, category, won, s, title in final:
            f.write(f'{show}\t{year}\t{category}\t{award_key(category)}\t{int(won)}\t{s}\t{title}\n')
    shows = {}
    for r in final:
        shows.setdefault((r[0], r[1]), set()).add(r[2])
    print(f'{len(final)} nominations, {len({r[4] for r in final})} games, {len(shows)} ceremonies → {TSV.relative_to(ROOT)}')


def q(text: str) -> str:
    return "'" + text.replace("'", "''") + "'"


def sql(name: str) -> None:
    lines = TSV.read_text(encoding='utf-8').splitlines()[1:]
    rows = [l.split('\t') for l in lines if l.strip()]
    for r in rows:
        if (len(r) != 7 or r[0] not in ('tga', 'spike') or not r[1].isdigit() or not re.fullmatch(r'[a-z0-9]+', r[3])
                or r[4] not in ('0', '1') or not re.fullmatch(r'[a-z0-9-]*', r[5]) or not r[6].strip()):
            raise SystemExit(f'bad row: {r}')
    values = ',\n  '.join(
        f"({q(r[0])}, {r[1]}, {q(r[2])}, {q(r[3])}, {'true' if r[4] == '1' else 'false'}, {q(r[5]) if r[5] else 'null'}, {q(r[6])})"
        for r in rows)
    linked = sum(1 for r in rows if r[5])
    out = ROOT / 'supabase' / 'migrations' / name
    out.write_text(f"""-- =============================================================================
-- gamer_cred — Awards Night data (generated by scripts/generate-awards.py from
-- supabase/awards/nominations.tsv — edit that, not this file)
--
-- {len(rows)} game nominations ({linked} linked to IGDB): The Game Awards
-- and the Spike Video Game Awards (Wikipedia; slugs from Wikidata). A full replacement;
-- igdb-proxy matches new slugs to games.
-- =============================================================================

delete from private.award_nominations;

insert into private.award_nominations (show, year, category, award, won, slug, title)
values
  {values};

insert into public.award_games (slug)
select distinct n.slug from private.award_nominations n where n.slug is not null
on conflict (slug) do nothing;
""", encoding='utf-8')
    print(f'{len(rows)} rows → {out.relative_to(ROOT)}')


if __name__ == '__main__':
    if len(sys.argv) >= 2 and sys.argv[1] == 'fetch':
        fetch()
    elif len(sys.argv) == 3 and sys.argv[1] == 'sql':
        sql(sys.argv[2])
    else:
        raise SystemExit(__doc__)
