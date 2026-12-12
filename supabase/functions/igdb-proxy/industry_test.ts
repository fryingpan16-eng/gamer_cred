import { assertEquals } from '@std/assert';

import { industryFacts } from './industry.ts';

Deno.test('industryFacts: engines and publishers once each, developers with a real country', () => {
  const facts = industryFacts({
    game_engines: [{ name: 'Unreal Engine 4' }, { name: 'Unreal Engine 4' }, {}, { name: ' ' }],
    involved_companies: [
      { developer: true, company: { id: 1, name: 'Studio A', country: 392 } },
      { developer: true, publisher: true, company: { id: 2, name: 'Studio B', country: 840 } },
      { developer: true, company: { id: 3, name: 'Studio C' } }, // no country
      { developer: true, company: { id: 4, name: 'Studio D', country: 0 } },
      { publisher: true, company: { id: 5, name: 'Pub', country: 250 } }, // publishers' countries aren't asked
      { publisher: true, company: { id: 5, name: 'Pub' } },
      { developer: true, company: { id: 1, name: 'Studio A', country: 392 } },
    ],
  });
  assertEquals(facts, {
    engineNames: ['Unreal Engine 4'],
    publisherNames: ['Studio B', 'Pub'],
    studioCountries: [{ name: 'Studio A', country: 392 }, { name: 'Studio B', country: 840 }],
  });
  assertEquals(industryFacts({}), { engineNames: [], publisherNames: [], studioCountries: [] });
});

Deno.test('industryFacts: remasters and other versions fold in, so their engines count (the original first)', () => {
  const facts = industryFacts({
    game_engines: [{ name: 'Blam!' }],
    remasters: [7, { game_engines: [{ name: 'Saber3D' }, { name: 'Blam!' }] }, {}],
    expanded_games: [{ game_engines: [{ name: 'Havok' }] }],
  });
  assertEquals(facts.engineNames, ['Blam!', 'Saber3D', 'Havok']);
});
