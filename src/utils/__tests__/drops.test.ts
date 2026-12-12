import { DROP_PROGRESS, DROP_REASONS, dropTag, firstFreeSlot } from '@/utils/drops';

describe('dropped games', () => {
  it('tags a drop with its reason and how far, either alone, or just "Dropped"', () => {
    expect(dropTag('too_hard', 'partway')).toBe('Too hard · Partway');
    expect(dropTag('buggy', null)).toBe('Too buggy');
    expect(dropTag(null, 'nearly_done')).toBe('Nearly done');
    expect(dropTag(null, null)).toBe('Dropped');
  });

  it('offers exactly the choices the database accepts (000068)', () => {
    expect(DROP_REASONS.map((r) => r.id)).toEqual(['lost_interest', 'too_hard', 'buggy', 'no_time', 'not_for_me']);
    expect(DROP_PROGRESS.map((p) => p.id)).toEqual(['just_started', 'partway', 'nearly_done']);
  });

  it('picks a game back up into the first free slot, or nowhere when all four are full', () => {
    expect(firstFreeSlot([])).toBe(1);
    expect(firstFreeSlot([{ slot_index: 1 }, { slot_index: 3 }])).toBe(2);
    expect(firstFreeSlot([1, 2, 3, 4].map((s) => ({ slot_index: s as 1 | 2 | 3 | 4 })))).toBeNull();
  });
});
