#!/usr/bin/env python3
"""Industry quiz data (migrations 000066 / 000067).

    python3 scripts/generate-industry.py fetch
        Downloads into supabase/industry/:
          owners.tsv     Who Owns Them Now?: game studios and who owns them today,
                         from Wikidata's current "parent organization" statements
                         (no end date), walked up to the top of the chain.
          sales.tsv      Best-Seller Showdown: Wikipedia's "List of best-selling
                         video games" and "List of best-selling game consoles".
          credits.tsv    Who Scored It?: composers and directors of notable games
                         (Wikidata), each game with its IGDB slug.
          countries.tsv  ISO 3166-1 numeric codes → names (Made Where?; IGDB gives
                         studios' countries as these codes), from the system's
                         iso-codes package.

    python3 scripts/generate-industry.py sql <migration file name>
        Writes supabase/migrations/<name> from the TSVs: a full replacement of
        the private.industry_* tables (new slugs reach public.award_games, which
        igdb-proxy turns into games). Rerun now and then with a NEW migration
        name (studios change hands, sales go up).

Review the TSV diffs before generating: they are the source of truth. Owners
are the riskiest (Wikidata can lag a takeover): check the printed list, and
fix mistakes in OWNER_FIXES below rather than in the TSV.
"""

import importlib.util
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIR = ROOT / 'supabase' / 'industry'

# The Wikipedia / Wikidata helpers are shared with the Awards Night importer.
_spec = importlib.util.spec_from_file_location('awards', ROOT / 'scripts' / 'generate-awards.py')
aw = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(aw)  # type: ignore[union-attr]
aw.UA = 'gamercred-industry-script/1.0 (build-time data import)'

SPARQL = 'https://query.wikidata.org/sparql'


def sparql(query: str) -> list[dict]:
    rows = aw.get(SPARQL, {'query': query, 'format': 'json'})['results']['bindings']
    return [{k: v['value'] for k, v in r.items()} for r in rows]


def qid(uri: str) -> str:
    return uri.rsplit('/', 1)[-1]


def entities(ids: list[str], props: str = 'claims|labels|sitelinks') -> dict[str, dict]:
    out: dict[str, dict] = {}
    ids = sorted(set(ids))
    for n in range(0, len(ids), 50):
        out.update(aw.get('https://www.wikidata.org/w/api.php', {
            'action': 'wbgetentities', 'props': props, 'languages': 'en', 'sitefilter': 'enwiki', 'format': 'json',
            'ids': '|'.join(ids[n:n + 50])})['entities'])
    return out


def label(e: dict) -> str | None:
    """The English label, else the English Wikipedia article's title (labels do go missing)."""
    return e.get('labels', {}).get('en', {}).get('value') or e.get('sitelinks', {}).get('enwiki', {}).get('title')


def year_of(time: str | None) -> int | None:
    m = re.match(r'[+-]?(\d{4})', time or '')
    return int(m.group(1)) if m else None


# ---- owners ---------------------------------------------------------------------------------------

# The owners a question may name, as players know them: Wikidata item → name.
# A studio counts when every current parent chain from it reaches the same one.
OWNERS = {
    'Q2283': 'Microsoft', 'Q41187': 'Sony', 'Q8093': 'Nintendo', 'Q860580': 'Tencent',
    'Q173941': 'Electronic Arts', 'Q94933': 'Take-Two Interactive', 'Q65083539': 'Embracer Group',
    'Q1457152': 'Sega Sammy', 'Q806259': 'Bandai Namco', 'Q11311474': 'Square Enix', 'Q17224985': 'Kadokawa',
    'Q107074885': 'Warner Bros. Discovery', 'Q45700': 'Konami', 'Q1576915': 'Koei Tecmo', 'Q196259': 'NetEase',
    'Q859575': 'Nacon', 'Q110695495': 'Savvy Games Group', 'Q188273': 'Ubisoft', 'Q739711': 'Epic Games',
    'Q217493': 'Paradox Interactive', 'Q4035237': 'Krafton', 'Q5618753': 'GungHo Online Entertainment',
    'Q753684': 'Atari',
}

# Takeovers Wikidata hasn't caught up with: company QID → (its parent today, since).
PARENT_FIXES: dict[str, tuple[str, int]] = {
    'Q189557': ('Q2283', 2021),  # ZeniMax Media → Microsoft
}

# Wikidata mistakes found on review: studio QID → owner name (None drops the studio).
OWNER_FIXES: dict[str, str | None] = {
    'Q846383': None,   # Epic Records Japan: a record label
    'Q4746762': None,  # Project Siren: closed
    'Q287168': None,   # iQue: folded into Nintendo
    'Q1692707': None,  # Eidos Interactive: became Square Enix Europe; its studios went to Embracer
    'Q527336': None,   # Atari, Inc. → Atari: no question
}


def gives_it_away(studio: str, owner: str) -> bool:
    """"Ubisoft Montreal", "EA Vancouver", "Bandai Namco Studios": the name is the answer."""
    words = set(re.findall(r'\w+', studio.lower()))
    return owner.lower().split()[0] in words or (owner == 'Electronic Arts' and 'ea' in words)


def current_parents(e: dict) -> list[tuple[str, int | None]]:
    """A company's parent organizations today: no end date (preferred rank first)."""
    if e.get('id') in PARENT_FIXES:
        return [PARENT_FIXES[e['id']]]
    claims = [c for c in e.get('claims', {}).get('P749', []) if c.get('rank') != 'deprecated']
    if any(c.get('rank') == 'preferred' for c in claims):
        claims = [c for c in claims if c.get('rank') == 'preferred']
    out = []
    for c in claims:
        if c.get('qualifiers', {}).get('P582'):
            continue
        v = c['mainsnak'].get('datavalue', {}).get('value')
        if isinstance(v, dict) and v.get('id'):
            start = c.get('qualifiers', {}).get('P580', [{}])[0].get('datavalue', {}).get('value', {}).get('time')
            out.append((v['id'], year_of(start)))
    return out


def owner_graph() -> tuple[dict[str, int], dict[str, dict]]:
    """Well-known game companies still trading, and every company above them (fetched level by level)."""
    studios = sparql("""
      SELECT DISTINCT ?s ?links WHERE {
        VALUES ?type { wd:Q210167 wd:Q1137109 }
        ?s wdt:P31 ?type ; wikibase:sitelinks ?links . FILTER(?links >= 8)
        FILTER NOT EXISTS { ?s wdt:P576 ?gone }
        FILTER NOT EXISTS { ?s wdt:P582 ?ended }
        ?s wdt:P749 ?p .
      }""")
    links = {qid(r['s']): int(r['links']) for r in studios}
    known: dict[str, dict] = {}
    todo = set(links)
    while todo:
        known.update(entities(sorted(todo)))
        todo = {p for q in todo if q in known for p, _ in current_parents(known[q])} - set(known)
    return links, known


def owners_of(s: str, known: dict[str, dict], seen: tuple[str, ...] = ()) -> list[list[str]]:
    """Every chain from s up to an owner in OWNERS (or to a top without one)."""
    if s in OWNERS and seen:
        return [[s]]
    parents = current_parents(known.get(s, {})) if len(seen) < 7 else []
    chains = [[s] + rest for p, _ in parents if p not in seen for rest in owners_of(p, known, seen + (s,))]
    return chains or [[s]]


def owners() -> list[tuple]:
    links, known = owner_graph()
    out = []
    for s in sorted(links, key=lambda x: -links[x]):
        if s in OWNERS:
            continue
        chains = owners_of(s, known)
        tops = {c[-1] for c in chains}
        if s in OWNER_FIXES:
            if OWNER_FIXES[s] is None:
                continue
            out.append((s, label(known[s]) or s, OWNER_FIXES[s], OWNER_FIXES[s], None, links[s]))
            continue
        # Every chain must reach the same owner (two owners: a joint venture, or stale data).
        if len(tops) != 1 or next(iter(tops)) not in OWNERS:
            continue
        chain = min(chains, key=len)
        names = [label(known[c]) or c for c in chain]
        if any(re.fullmatch(r'Q\d+', n) for n in names) or gives_it_away(names[0], OWNERS[chain[-1]]):
            continue
        since = next((y for p, y in current_parents(known[s]) if p == chain[1]), None)
        out.append((s, names[0], OWNERS[chain[-1]], ' → '.join(names[1:-1] + [OWNERS[chain[-1]]]), since, links[s]))
    # The best-known game each studio made (context on the question card).
    best: dict[str, tuple[int, str]] = {}
    for n in range(0, len(out), 100):
        ids = ' '.join(f'wd:{r[0]}' for r in out[n:n + 100])
        for r in sparql(f"""
          SELECT ?s ?gLabel ?l WHERE {{
            VALUES ?s {{ {ids} }}
            ?g wdt:P178 ?s ; wdt:P31 wd:Q7889 ; wikibase:sitelinks ?l .
            SERVICE wikibase:label {{ bd:serviceParam wikibase:language "en". }}
          }}"""):
            s, l, name = qid(r['s']), int(r['l']), r.get('gLabel', '')
            if not re.fullmatch(r'Q\d+', name) and (s not in best or l > best[s][0]):
                best[s] = (l, name)
    return [(s, studio, owner, chain, since, best.get(s, (0, ''))[1], n) for s, studio, owner, chain, since, n in out]


def discover() -> None:
    """Prints where the chains end (to pick OWNERS)."""
    import collections
    links, known = owner_graph()
    tops = collections.Counter()
    for s in links:
        for t in {c[-1] for c in owners_of(s, known)}:
            tops[t] += 1
    for t, n in tops.most_common(80):
        print(n, t, label(known.get(t, {})), '(listed)' if t in OWNERS else '')


# ---- sales ----------------------------------------------------------------------------------------

def plain(cell: str) -> str:
    cell = re.sub(r'<ref[^>]*/>|<ref.*?</ref>', '', aw.cell_body(cell), flags=re.S)
    cell = re.sub(r'\[\[(?:[^\]|]+\|)?([^\]]+)\]\]', r'\1', aw.strip_templates(cell))
    return re.sub(r'\s+', ' ', re.sub(r"'{2,}", '', cell).replace('&nbsp;', ' ')).strip()


def ordered_rows(table: str):
    """Each row's cells in order, header cells (!) included."""
    for row in table.split('\n|-')[1:]:
        cells, cur = [], None
        for line in row.split('\n'):
            if line.startswith(('!', '|')) and not line.startswith(('|-', '|}', '|+')):
                if cur is not None:
                    cells.append(cur)
                sep = '!!' if line.startswith('!') else '||'
                parts = [('!' if line.startswith('!') else '|') + p for p in line[1:].split(sep)]
                cells.extend(parts[:-1])
                cur = parts[-1]
            elif cur is not None:
                cur += '\n' + line
        if cur is not None:
            cells.append(cur)
        yield cells


def first_table(text: str) -> str:
    start = text.index('{|')
    return text[start:text.index('\n|}', start)]


def sales() -> list[tuple]:
    out = []
    games = first_table(aw.wikitext('List_of_best-selling_video_games'))
    for cells in ordered_rows(games):
        at = next((i for i, c in enumerate(cells) if c.startswith('!')), None)
        if at is None or len(cells) < at + 5 or 'Dispute' in ''.join(cells[:at]):
            continue  # Tetris: every version ever, a disputed count
        title = aw.game_in(cells[at][1:]) or plain(cells[at][1:])
        m = re.match(r'^([\d.]+)', plain(cells[at + 1][1:]))
        y = re.match(r'^(\d{4})', plain(cells[at + 4][1:]))
        if m and title:
            out.append(['game', title, float(m.group(1)), int(y.group(1)) if y else None])
    consoles = first_table(aw.wikitext('List_of_best-selling_game_consoles'))
    for cells in ordered_rows(consoles):
        if len(cells) < 5 or not cells[0].startswith('!'):
            continue
        name = plain(cells[0][1:]).replace(' & ', ' and ')
        y = re.match(r'^(\d{4})', plain(cells[3][1:]))
        m = re.match(r'^([\d.,]+)\s*million', plain(cells[4][1:]))
        # Ten million or more, and only consoles (no clones, regional variants or kids' learning toys).
        if m and name and float(m.group(1).replace(',', '')) >= 10 and not re.search(r'clone|variants|V\.Smile|Leapster|Pico', name):
            out.append(['console', name, float(m.group(1).replace(',', '')), int(y.group(1)) if y else None])
    slugs = aw.slugs_of(sorted({r[1] for r in out if r[0] == 'game'}))
    slugs = {n: s for n, s in slugs.items() if re.fullmatch(r'[a-z0-9-]+', s)}
    rows = [(k, re.sub(r'\s*\((?:\d{4} )?video game\)$', '', n), m, y, slugs.get(n, '') if k == 'game' else '') for k, n, m, y in out]
    # One row per name (a remake listed twice keeps its higher count).
    best: dict[tuple, tuple] = {}
    for r in rows:
        if (r[0], r[1]) not in best or r[2] > best[(r[0], r[1])][2]:
            best[(r[0], r[1])] = r
    return sorted(best.values(), key=lambda r: (r[0], -r[2]))


# ---- credits --------------------------------------------------------------------------------------

def credits() -> list[tuple]:
    out = []
    for prop, role in (('P86', 'composer'), ('P57', 'director')):
        for r in sparql(f"""
          SELECT ?g ?slug ?links ?p ?gLabel ?pLabel (YEAR(MIN(?d)) AS ?y) WHERE {{
            ?g wdt:{prop} ?p ; wdt:P5794 ?slug ; wdt:P31 wd:Q7889 ; wikibase:sitelinks ?links .
            FILTER(?links >= 15)
            OPTIONAL {{ ?g wdt:P577 ?d }}
            SERVICE wikibase:label {{ bd:serviceParam wikibase:language "en". }}
          }} GROUP BY ?g ?slug ?links ?p ?gLabel ?pLabel"""):
            game, person = r.get('gLabel', ''), r.get('pLabel', '')
            # (A few IGDB slugs hold other characters; igdb-proxy only looks up plain ones.)
            if re.fullmatch(r'Q\d+', game) or re.fullmatch(r'Q\d+', person) or not r.get('y') or not re.fullmatch(r'[a-z0-9-]+', r['slug']):
                continue
            out.append((qid(r['g'])[1:], r['slug'], game, int(r['y']), role, person, int(r['links'])))
    # One row per game, job and person (a game with two IGDB slugs keeps the first).
    one = {}
    for r in sorted(set(out), key=lambda r: (-r[6], r[2], r[4], r[5], r[1])):
        one.setdefault((r[0], r[4], r[5]), r)
    return list(one.values())


# ---- countries ------------------------------------------------------------------------------------

COUNTRY_NAMES = {840: 'United States', 826: 'United Kingdom', 410: 'South Korea', 408: 'North Korea', 643: 'Russia',
                 158: 'Taiwan', 203: 'Czechia', 704: 'Vietnam', 862: 'Venezuela', 68: 'Bolivia', 364: 'Iran',
                 498: 'Moldova', 834: 'Tanzania', 760: 'Syria', 418: 'Laos', 275: 'Palestine', 792: 'Türkiye'}


def countries() -> list[tuple]:
    data = json.loads(pathlib.Path('/usr/share/iso-codes/json/iso_3166-1.json').read_text(encoding='utf-8'))['3166-1']
    return sorted((int(c['numeric']), COUNTRY_NAMES.get(int(c['numeric']), c.get('common_name', c['name']))) for c in data)


# ---- files ----------------------------------------------------------------------------------------

FILES = {
    'owners': ('studio_qid\tstudio\towner\tchain\tsince\tknown_for\tlinks', 7),
    'sales': ('kind\tname\tmillions\tyear\tslug', 5),
    'credits': ('game_qid\tslug\tgame\tyear\trole\tperson\tlinks', 7),
    'countries': ('code\tname', 2),
}


def write(name: str, rows: list[tuple]) -> None:
    DIR.mkdir(parents=True, exist_ok=True)
    with (DIR / f'{name}.tsv').open('w', encoding='utf-8') as f:
        f.write(FILES[name][0] + '\n')
        for r in rows:
            f.write('\t'.join('' if v is None else (f'{v:g}' if isinstance(v, float) else str(v)) for v in r) + '\n')
    print(f'{len(rows)} rows → supabase/industry/{name}.tsv')


def fetch() -> None:
    write('countries', countries())
    rows = owners()
    for r in rows:
        print(f'  {r[1]} → {r[3]}' + (f' (since {r[4]})' if r[4] else ''), file=sys.stderr)
    write('owners', rows)
    write('sales', sales())
    write('credits', credits())


def read(name: str) -> list[list[str]]:
    head, cols = FILES[name]
    lines = (DIR / f'{name}.tsv').read_text(encoding='utf-8').splitlines()
    if lines[0] != head:
        raise SystemExit(f'{name}.tsv: unexpected header')
    rows = [l.split('\t') for l in lines[1:] if l.strip()]
    for r in rows:
        if len(r) != cols or any('\t' in v or '\n' in v for v in r):
            raise SystemExit(f'{name}.tsv: bad row {r}')
    return rows


def num(v: str) -> str:
    if v == '':
        return 'null'
    if not re.fullmatch(r'\d+(\.\d+)?', v):
        raise SystemExit(f'not a number: {v}')
    return v


def sql(name: str) -> None:
    q = aw.q
    owners_, sales_, credits_, countries_ = read('owners'), read('sales'), read('credits'), read('countries')
    for r in sales_:
        if r[0] not in ('game', 'console') or not re.fullmatch(r'[a-z0-9-]*', r[4]):
            raise SystemExit(f'sales.tsv: bad row {r}')
    for r in credits_:
        if r[4] not in ('composer', 'director') or not re.fullmatch(r'[a-z0-9-]+', r[1]):
            raise SystemExit(f'credits.tsv: bad row {r}')
    for r in owners_:
        if not re.fullmatch(r'Q\d+', r[0]):
            raise SystemExit(f'owners.tsv: bad row {r}')
    join = ',\n  '.join
    out = ROOT / 'supabase' / 'migrations' / name
    out.write_text(f"""-- =============================================================================
-- gamer_cred — Industry quiz data (generated by scripts/generate-industry.py from
-- supabase/industry/*.tsv — edit those, not this file)
--
-- {len(owners_)} studios and who owns them (Wikidata), {len(sales_)} best-sellers (Wikipedia),
-- {len(credits_)} composer / director credits (Wikidata), {len(countries_)} country names (ISO 3166-1).
-- A full replacement; igdb-proxy matches new slugs to games.
-- =============================================================================

delete from private.industry_owners;
delete from private.industry_sales;
delete from private.industry_credits;
delete from private.country_names;

insert into private.country_names (code, name)
values
  {join(f"({num(r[0])}, {q(r[1])})" for r in countries_)};

insert into private.industry_owners (studio_qid, studio, owner, chain, since, known_for, links)
values
  {join(f"({num(r[0][1:])}, {q(r[1])}, {q(r[2])}, {q(r[3])}, {num(r[4])}, {q(r[5]) if r[5] else 'null'}, {num(r[6])})" for r in owners_)};

insert into private.industry_sales (kind, name, millions, year, slug)
values
  {join(f"({q(r[0])}, {q(r[1])}, {num(r[2])}, {num(r[3])}, {q(r[4]) if r[4] else 'null'})" for r in sales_)};

insert into private.industry_credits (game_qid, slug, game, year, role, person, links)
values
  {join(f"({num(r[0])}, {q(r[1])}, {q(r[2])}, {num(r[3])}, {q(r[4])}, {q(r[5])}, {num(r[6])})" for r in credits_)};

insert into public.award_games (slug)
select s.slug from private.industry_sales s where s.slug is not null
union
select c.slug from private.industry_credits c
on conflict (slug) do nothing;
""", encoding='utf-8')
    print(f'→ {out.relative_to(ROOT)}')


if __name__ == '__main__':
    if len(sys.argv) >= 2 and sys.argv[1] == 'fetch':
        fetch()
    elif len(sys.argv) >= 2 and sys.argv[1] == 'owners':
        discover()
    elif len(sys.argv) == 3 and sys.argv[1] == 'sql':
        sql(sys.argv[2])
    else:
        raise SystemExit(__doc__)
