import { RATING_TIERS } from '@/constants/ratingRubric';
import {
  biggestDisagreement,
  clampScore,
  crowdVerdict,
  friendMatches,
  GUESS_TIERS,
  guessPoints,
  headToHead,
  HOME_CARD_BLURB,
  homeCardLine,
  guessVerdict,
  rankTier,
  tierRank,
  isHotTake,
  isRateRushGameId,
  isPlayableListSize,
  isRateRushTheme,
  listPlayLabel,
  mostDivisive,
  nextDailyIn,
  pickPlayedOn,
  RATE_RUSH_BADGES,
  RATE_RUSH_GAMES,
  RATE_RUSH_THEMES,
  rateRushBadge,
  roundKindLabel,
  scoreFromPosition,
  sourceFromParams,
  sourceKey,
  sourceParams,
  themeLabel,
  type FriendScore,
} from '@/utils/rateRush';

const PS4 = 48;
const SWITCH = 130;
const PC = 6;
const XBOX_ONE = 49;

describe('Rate Rush games', () => {
  it('three games, one per scale, in menu order', () => {
    expect(RATE_RUSH_GAMES.map((g) => [g.id, g.name])).toEqual([
      ['stars', 'Star Rush'],
      ['tier', 'Tier Rush'],
      ['numeric', 'Score Rush'],
    ]);
    expect(isRateRushGameId('tier')).toBe(true);
    expect(isRateRushGameId('rounded')).toBe(false);
  });
});

describe('pickPlayedOn', () => {
  const released = [PS4, XBOX_ONE, PC, SWITCH];
  it('your Main platform when the game came out on it', () => {
    expect(pickPlayedOn(released, [{ platform_id: PC }, { platform_id: SWITCH, is_main: true }])).toBe(SWITCH);
  });
  it('else the first of the game\'s platforms you have, in release order', () => {
    expect(pickPlayedOn(released, [{ platform_id: SWITCH }, { platform_id: PC }])).toBe(PC);
    expect(pickPlayedOn(released, [{ platform_id: 999, is_main: true }, { platform_id: SWITCH }])).toBe(SWITCH);
  });
  it('else the game\'s first release platform', () => {
    expect(pickPlayedOn(released, [])).toBe(PS4);
    expect(pickPlayedOn(undefined, [{ platform_id: PC }])).toBe(null);
  });
});

describe('the crowd', () => {
  it('a hot take is 30+ points (1.5 stars) off', () => {
    expect(isHotTake(90, 60)).toBe(true);
    expect(isHotTake(31, 61)).toBe(true);
    expect(isHotTake(80, 60)).toBe(false);
    expect(isHotTake(100, null)).toBe(false);
  });
  it('verdicts', () => {
    expect(crowdVerdict(95, 60)).toBe('Way above the crowd');
    expect(crowdVerdict(20, 60)).toBe('Way below the crowd');
    expect(crowdVerdict(75, 60)).toBe('A bit above the crowd');
    expect(crowdVerdict(48, 60)).toBe('A bit below the crowd');
    expect(crowdVerdict(65, 60)).toBe('Right with the crowd');
    expect(crowdVerdict(65, null)).toBe(null);
  });
});

describe('Score Rush slider', () => {
  it('maps the track to 1–100 and clamps', () => {
    expect(scoreFromPosition(0, 200)).toBe(1);
    expect(scoreFromPosition(200, 200)).toBe(100);
    expect(scoreFromPosition(100, 200)).toBe(51);
    expect(scoreFromPosition(-50, 200)).toBe(1);
    expect(scoreFromPosition(500, 200)).toBe(100);
    expect(scoreFromPosition(10, 0)).toBe(1);
    expect(clampScore(0)).toBe(1);
    expect(clampScore(101)).toBe(100);
    expect(clampScore(72.4)).toBe(72);
  });
});

describe('friend match', () => {
  const friend = (userId: string, gameId: number, numeric: number): FriendScore => ({
    gameId,
    userId,
    username: userId,
    avatarUrl: null,
    numeric,
    reviewId: null,
  });
  const mine = new Map([
    [1, 90],
    [2, 40],
    [3, 70],
  ]);

  it('100 minus the average gap on games you both rated; most shared games first', () => {
    const matches = friendMatches(mine, [
      friend('sam', 1, 80), // gap 10
      friend('sam', 2, 60), // gap 20
      friend('jo', 3, 70), // gap 0
      friend('jo', 9, 10), // you didn't rate game 9: ignored
      friend('al', 9, 50), // nothing shared: left out
    ]);
    expect(matches.map((m) => [m.userId, m.games, m.match])).toEqual([
      ['sam', 2, 85],
      ['jo', 1, 100],
    ]);
    expect(matches[0]!.biggest).toEqual({ gameId: 2, mine: 40, theirs: 60, gap: 20 });
    expect(matches[1]!.biggest).toBe(null); // the same score is no disagreement
  });

  it('the round\'s biggest disagreement across friends', () => {
    const matches = friendMatches(mine, [friend('sam', 1, 80), friend('jo', 2, 100), friend('al', 3, 65)]);
    expect(biggestDisagreement(matches)).toEqual({ gameId: 2, mine: 40, theirs: 100, gap: 60, userId: 'jo', username: 'jo' });
    expect(biggestDisagreement([])).toBe(null);
  });
});

describe('round sources (000056)', () => {
  it('reads route params, falling back to a quick round', () => {
    expect(sourceFromParams({})).toEqual({ kind: 'quick' });
    expect(sourceFromParams({ mode: 'daily' })).toEqual({ kind: 'daily' });
    expect(sourceFromParams({ mode: 'theme', theme: '6' })).toEqual({ kind: 'theme', theme: '6' });
    expect(sourceFromParams({ mode: 'theme', theme: 'mobile' })).toEqual({ kind: 'quick' });
    expect(sourceFromParams({ mode: 'challenge', challenge: 'abc' })).toEqual({ kind: 'challenge', challengeId: 'abc' });
    expect(sourceFromParams({ mode: 'challenge' })).toEqual({ kind: 'quick' });
  });

  it('round-trips params and keys each source', () => {
    for (const source of [
      { kind: 'quick' },
      { kind: 'daily' },
      { kind: 'theme', theme: 'pc' },
      { kind: 'challenge', challengeId: 'x' },
      { kind: 'list', listId: 'l' },
    ] as const) {
      expect(sourceFromParams(sourceParams(source))).toEqual(source);
    }
    expect(sourceKey('stars', { kind: 'daily' })).toBe(sourceKey('tier', { kind: 'daily' })); // one Daily, any game
    expect(sourceKey('stars', { kind: 'quick' })).not.toBe(sourceKey('tier', { kind: 'quick' }));
    expect(roundKindLabel('theme', '6')).toBe('Gen 6 round');
    expect(roundKindLabel('theme', 'pc')).toBe('PC round');
    expect(roundKindLabel('quick', null)).toBeNull();
    expect(themeLabel('9')).toBe('Gen 9');
    expect(isRateRushTheme('2')).toBe(false);
    expect(roundKindLabel('list', null)).toBe('Community game');
    expect(sourceKey('stars', { kind: 'list', listId: 'l' })).toBe(sourceKey('tier', { kind: 'list', listId: 'l' })); // the list picks the game
  });
});

describe('community games (000057)', () => {
  it('plays lists of 1 to 100 games', () => {
    expect([0, 1, 100, 101].map(isPlayableListSize)).toEqual([false, true, true, false]);
  });

  it('labels the play button by progress', () => {
    expect(listPlayLabel({ answered: 0, gameCount: 25, openRoundId: null })).toBe('▶ Play in Rate Rush');
    expect(listPlayLabel({ answered: 0, gameCount: 25, openRoundId: 'r' })).toBe('▶ Resume · 0/25');
    expect(listPlayLabel({ answered: 12, gameCount: 25, openRoundId: null })).toBe('▶ Resume · 12/25');
    expect(listPlayLabel({ answered: 25, gameCount: 25, openRoundId: null })).toBe('Played ✓ · Results');
  });

  it('finds the most divisive game among games enough players rated', () => {
    const rows = [
      { gameId: 1, players: 2, spread: 40 }, // too few players
      { gameId: 2, players: 5, spread: 12 },
      { gameId: 3, players: 3, spread: 25 },
      { gameId: 4, players: null, spread: null }, // not answered yet
    ];
    expect(mostDivisive(rows)?.gameId).toBe(3);
    expect(mostDivisive([])).toBeNull();
  });
});

describe('badges (000058)', () => {
  it('describes every badge the database awards', () => {
    expect(RATE_RUSH_BADGES.map((b) => b.id)).toEqual(['century', 'generation_sweep', 'completionist', 'harsh_critic', 'softie']);
    expect(rateRushBadge('generation_sweep').how).toContain(`${RATE_RUSH_THEMES.length}`);
  });
});

describe('Guess the Crowd', () => {
  it('scores like the server: 100 spot on, 2 off per point', () => {
    // Guess the tier (000069): ranks 1 F … 7 S.
    expect(guessPoints(5, 5)).toBe(100); // A
    expect(guessPoints(6, 5)).toBe(40); // A+: one tier off
    expect(guessPoints(4, 5)).toBe(40);
    expect(guessPoints(7, 5)).toBe(0);
    expect(guessPoints(7, tierRank(100))).toBe(100); // the perfect S is the S
    expect(guessPoints(1, tierRank(12))).toBe(100); // F
    expect(guessVerdict(100)).toBe('Spot on!');
    expect(guessVerdict(40)).toBe('One tier off');
    expect(guessVerdict(0)).toBe('Missed it');
    expect(rankTier(7)).toBe('S');
    expect(rankTier(1)).toBe('F');
  });

  it('uses the rubric\'s tier ranges (the SQL rate_rush_tier_rank mirrors them, test-enforced there)', () => {
    for (const t of RATING_TIERS.filter((t) => t.tier !== 'S**')) {
      expect(rankTier(tierRank(t.min))).toBe(t.tier);
      expect(rankTier(tierRank(t.max))).toBe(t.tier);
    }
    expect(GUESS_TIERS).toHaveLength(7);
    // The SQL edges (000069): 96 S, 90 A+, 80 A, 70 B, 60 C, 50 D, else F.
    expect([96, 90, 80, 70, 60, 50, 1].map(tierRank)).toEqual([7, 6, 5, 4, 3, 2, 1]);
  });

  it('counts down to midnight UTC', () => {
    expect(nextDailyIn(new Date(Date.UTC(2026, 11, 7, 18, 48, 0)))).toBe('5h 12m');
    expect(nextDailyIn(new Date(Date.UTC(2026, 11, 7, 23, 30, 0)))).toBe('30m');
    expect(nextDailyIn(new Date(Date.UTC(2026, 11, 31, 23, 59, 30)))).toBe('1m');
  });
});

describe('headToHead', () => {
  it('compares the games both players rated', () => {
    expect(headToHead([{ gameId: 1, mine: 80, theirs: null }])).toEqual({ games: 0, match: null, biggest: null });
    expect(
      headToHead([
        { gameId: 1, mine: 80, theirs: 70 },
        { gameId: 2, mine: 40, theirs: 90 },
        { gameId: 3, mine: null, theirs: 50 },
      ]),
    ).toEqual({ games: 2, match: 70, biggest: { gameId: 2, mine: 40, theirs: 90, gap: 50 } });
  });
});

describe('homeCardLine', () => {
  const base = {
    day: '2026-12-07',
    dailySize: 10,
    dailyRoundId: null,
    dailyGame: null,
    dailyAnswered: 0,
    dailyFinished: false,
    guessed: 0,
    guessPoints: 0,
    challengesWaiting: 0,
    listSendsWaiting: 0,
  };
  it('tells you what is waiting', () => {
    expect(homeCardLine(undefined)).toBe(HOME_CARD_BLURB);
    expect(homeCardLine({ ...base, dailySize: 0 })).toBe(HOME_CARD_BLURB);
    expect(homeCardLine(base)).toBe("Today's Daily Round is ready");
    expect(homeCardLine({ ...base, dailyRoundId: 'r', dailyGame: 'stars', dailyAnswered: 3, challengesWaiting: 2 })).toBe(
      'Daily Round 3/10 · 2 challenges waiting',
    );
    expect(homeCardLine({ ...base, dailyRoundId: 'r', dailyFinished: true })).toBe('Daily done ✓ · Guess the Crowd next');
    expect(homeCardLine({ ...base, dailyRoundId: 'r', dailyFinished: true, guessed: 10 })).toBe('Daily done ✓');
    expect(homeCardLine({ ...base, dailySize: 0, listSendsWaiting: 1 })).toBe('1 game from friends');
  });
});
