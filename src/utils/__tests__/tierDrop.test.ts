import { allPlaced, emptyPlacements, placeGame, TIER_DROP_MAX, TIER_DROP_ROWS, tierDropScore, tierDropVerdict } from '@/utils/tierDrop';

describe('Tier Drop helpers', () => {
  it('rows run S to F', () => {
    expect(TIER_DROP_ROWS).toEqual([7, 6, 5, 4, 3, 2, 1]);
  });
  it('places, moves and takes back games', () => {
    let p = emptyPlacements(3);
    expect(allPlaced(p)).toBe(false);
    p = placeGame(p, 0, 7);
    p = placeGame(p, 1, 4);
    p = placeGame(p, 2, 1);
    expect(allPlaced(p)).toBe(true);
    p = placeGame(p, 1, null);
    expect(p).toEqual([7, null, 1]);
    expect(allPlaced(p)).toBe(false);
  });
  it('scores like the server: 100 right, 40 one off, else 0', () => {
    expect(tierDropScore([7, 6, 4, 1], [7, 7, 6, 1])).toBe(100 + 40 + 0 + 100);
    expect(tierDropScore([5, 5, 5, 5, 5, 5, 5, 5], [5, 5, 5, 5, 5, 5, 5, 5])).toBe(TIER_DROP_MAX);
    expect(tierDropVerdict(TIER_DROP_MAX)).toBe('Crowd whisperer');
    expect(tierDropVerdict(0)).toBe('Contrarian');
  });
});
