import { assertEquals, assertThrows } from '@std/assert';

import { awardSlugQuery, cleanSlugs, matchSlugs } from './awards.ts';

Deno.test('cleanSlugs: only well-formed slugs, once each', () => {
  assertEquals(cleanSlugs(['god-of-war--1', 'god-of-war--1', 'x"; fields *', 'Upper', '', 7, null]), ['god-of-war--1']);
});

Deno.test('awardSlugQuery: quoted slugs, never a stray quote', () => {
  assertEquals(awardSlugQuery('fields name;', ['celeste', 'a"b', 'hades']), 'fields name; where slug = ("celeste","hades"); limit 500;');
  assertThrows(() => awardSlugQuery('fields name;', ['"']));
});

Deno.test('matchSlugs: editions fold into their original; unknown and dropped slugs are null', () => {
  const found = [
    { id: 10, slug: 'mortal-kombat-11-ultimate' }, // an edition of 9
    { id: 9, slug: 'mortal-kombat-11' },
    { id: 20, slug: 'blood-and-wine' }, // DLC: curation dropped it
    { id: 30 }, // no slug back
  ];
  assertEquals(matchSlugs(['mortal-kombat-11-ultimate', 'mortal-kombat-11', 'blood-and-wine', 'nope'], found, new Map([[10, 9]]), new Set([9]))
    , [
      { slug: 'mortal-kombat-11-ultimate', igdbId: 9 },
      { slug: 'mortal-kombat-11', igdbId: 9 },
      { slug: 'blood-and-wine', igdbId: null },
      { slug: 'nope', igdbId: null },
    ]);
});
