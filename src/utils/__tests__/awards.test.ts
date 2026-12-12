import { awardPrompt, awardsVerdict, ceremonyName, ceremonyParam, parseCeremony, showName } from '../awards';

describe('Awards Night helpers', () => {
  it('round-trips ceremonies through the route', () => {
    expect(parseCeremony(ceremonyParam({ show: 'tga', year: 2018 }))).toEqual({ show: 'tga', year: 2018 });
    expect(parseCeremony(ceremonyParam('mix'))).toBe('mix');
    for (const bad of ['oscars-2018', 'tga-18', 'tga-1999', 'tga-2018x', undefined, 7]) expect(parseCeremony(bad)).toBeNull();
  });

  it('names the shows as they were', () => {
    expect(showName('spike', 2013)).toBe('VGX');
    expect(ceremonyName({ show: 'spike', year: 2007 })).toBe('Spike Video Game Awards 2007');
    expect(ceremonyName({ show: 'tga', year: 2018 })).toBe('The Game Awards 2018');
    expect(ceremonyName('mix')).toBe('All-time mix');
  });

  it('asks each kind of question', () => {
    expect(awardPrompt({ type: 'snub', category: 'Best Indie', show: 'tga' })).toBe('Which of these was NOT nominated for Best Indie?');
    expect(awardPrompt({ type: 'winner', category: 'Game of the Year', show: 'tga' })).toBe('And the Game of the Year goes to…');
    expect(awardPrompt({ type: 'year', category: 'Best RPG', show: 'spike', game: { name: 'Mass Effect' } })).toBe(
      'In which year did Mass Effect win Best RPG at the Spike Video Game Awards?',
    );
  });

  it('gives a verdict', () => {
    expect(awardsVerdict(1000, 10)).toBe('Hall of Famer');
    expect(awardsVerdict(0, 10)).toBe('Snubbed');
  });
});
