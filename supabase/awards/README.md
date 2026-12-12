# Award history (Awards Night)

`nominations.tsv` is every game nomination and win at The Game Awards (2014 on,
from each year's English Wikipedia article) and the Spike Video Game Awards
(2003–2013, from its Wikipedia article). Columns: show (`tga` / `spike`), year,
category (that year's name), award (one key across renames, e.g. `bestvrar` for
"Best VR Game" and "Best VR/AR Game": decoys and "which year" look across it;
aliases in `AWARD_ALIASES`), won (1/0), IGDB slug (from the article's Wikidata
item; empty when there is none: the name still keeps it from being dealt as "not
nominated"), title.

Each December, after The Game Awards:

```sh
python3 scripts/generate-awards.py fetch                # refresh the TSV
git diff supabase/awards/nominations.tsv                # check it
python3 scripts/generate-awards.py sql 0000NN_awards_YYYY.sql   # a NEW migration
```

The generated migration replaces the whole history; `igdb-proxy` matches any
new slugs to games on the next Awards Night visit. Fix a bad row in the TSV
(or upstream on Wikipedia), never in the SQL.
