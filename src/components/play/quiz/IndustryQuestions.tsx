import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { CoverTile } from '@/components/profile/CoverTile';
import { RetroGamingPCBadge, RetroGamingPCButton } from '@/components/ui';
import { platformInfo } from '@/constants/platforms';
import type { IndustryQuestion as Question, IndustryReveal, QuizAnswer } from '@/services/quiz';
import type { Json } from '@/types/database.types';
import type { IgdbGameResult } from '@/types/igdb';
import { cn } from '@/utils/cn';
import { millionsLabel } from '@/utils/quiz';

/**
 * The Industry quizzes' cards (migration 000066). Every type but Dev or
 * Publisher is "pick one of the choices"; once answered, `answer.reveal`
 * holds the right answer(s) and the card marks them.
 */

type Games = ReadonlyMap<number, IgdbGameResult> | undefined;
type Props = { question: Question; answer: QuizAnswer | undefined; busy: boolean; onAnswer: (value: Json) => void; games: Games; loading: boolean };

const mark = (right: boolean, picked: boolean) => (right ? '✓ ' : picked ? '✗ ' : '');

function Result({ answer, extra }: { answer: QuizAnswer; extra?: string | null }) {
  return (
    <View className="flex-row flex-wrap items-center gap-2" accessibilityLiveRegion="polite">
      <RetroGamingPCBadge label={`${answer.correct ? 'Right!' : 'Not quite'} · +${answer.points ?? 0}`} variant={answer.correct ? 'published' : 'neutral'} />
      {extra ? <Text className="flex-1 text-retrogamingpc-sm text-retrogamingpc-text">{extra}</Text> : null}
    </View>
  );
}

function Header({ gameId, title, detail, games, loading }: { gameId: number | null; title: string; detail: string | null; games: Games; loading: boolean }) {
  return (
    <View className="flex-row items-center gap-3">
      {gameId !== null ? (
        <View className="w-20">
          <CoverTile game={games?.get(gameId)} gameId={gameId} loading={loading} />
        </View>
      ) : null}
      <View className="flex-1">
        <Text className="text-retrogamingpc-lg font-bold text-retrogamingpc-text-bright">{title}</Text>
        {detail ? <Text className="text-retrogamingpc-sm text-retrogamingpc-text-muted">{detail}</Text> : null}
      </View>
    </View>
  );
}

const yearText = (year: number | null) => (year ? String(year) : null);

/** The card's header and question line, by type. */
function intro(q: Question): { gameId: number | null; title: string; detail: string | null; ask: string } {
  switch (q.type) {
    case 'owner':
      return { gameId: null, title: q.studio, detail: q.known_for ? `Made ${q.known_for}` : null, ask: 'Who owns this studio today?' };
    case 'engine':
      return { gameId: q.game, title: q.name, detail: yearText(q.year), ask: 'Which engine was it built on?' };
    case 'country':
      return { gameId: q.game, title: q.studio, detail: `Made ${q.name}`, ask: 'Which country is this studio from?' };
    case 'first':
      return { gameId: q.game, title: q.name, detail: yearText(q.year), ask: 'It came out on all of these. Which one got it first?' };
    case 'devpub':
      return { gameId: q.game, title: q.name, detail: yearText(q.year), ask: 'Which company made it, and which one published it?' };
    case 'credits':
      return {
        gameId: q.game,
        title: q.name,
        detail: yearText(q.year),
        ask: q.role === 'composer' ? 'Who composed the music?' : 'Who directed it?',
      };
    case 'sales':
      return { gameId: null, title: q.kind === 'game' ? 'Which game sold more?' : 'Which console sold more?', detail: null, ask: '' };
  }
}

/** A line under the result: what the answer was, when the buttons alone don't say. */
function revealNote(q: Question, reveal: IndustryReveal): string | null {
  const answers = (reveal.answers ?? []).map(String);
  switch (q.type) {
    case 'owner':
      return ownerNote(reveal.chain, reveal.since ?? null);
    case 'engine':
      return answers.length > 1 ? `Built on ${answers.join(', ')}.` : null;
    case 'first': {
      const launch = (reveal.answers ?? []).map(Number);
      const later = reveal.later ?? [];
      return `First out on ${launch.map((id) => platformInfo(id).name).join(', ')}${later.length > 0 ? `, later ${later.map((id) => platformInfo(id).name).join(', ')}` : ''}.`;
    }
    case 'credits':
      return answers.length > 1 ? `${q.role === 'composer' ? 'Music by' : 'Directed by'} ${answers.join(', ')}.` : null;
    case 'sales':
      return (reveal.figures ?? []).map((f) => `${f.name}: ${millionsLabel(f.millions)}`).join(' · ') || null;
    default:
      return null;
  }
}

/** "Owned through ZeniMax Media → Microsoft. Joined ZeniMax Media in 2009." (A direct owner needs no "through".) */
export function ownerNote(chain: string | undefined, since: number | null): string | null {
  if (!chain) return null;
  const steps = chain.split(' → ');
  const joined = since ? ` Joined ${steps[0]} in ${since}.` : '';
  return steps.length > 1 ? `Owned through ${chain}.${joined}` : joined.trim() || null;
}

export function IndustryQuestion(props: Props) {
  return props.question.type === 'devpub' ? <DevPubCard {...props} question={props.question} /> : <PickCard {...props} />;
}

function PickCard({ question, answer, busy, onAnswer, games, loading }: Props) {
  const [picked, setPicked] = useState<string | number | null>(null);
  const reveal = (answer?.reveal ?? undefined) as IndustryReveal | undefined;
  const done = reveal !== undefined;
  const chosen = done ? (answer?.answer as string | number | null) : picked;
  const isRight = (c: string | number) => done && (reveal.answers ?? []).some((a) => String(a) === String(c));
  const head = intro(question);
  const label = (c: string | number) => (question.type === 'first' ? platformInfo(Number(c)).name : String(c));

  return (
    <View className="gap-3">
      <Header gameId={head.gameId} title={head.title} detail={head.detail} games={games} loading={loading} />
      {head.ask ? <Text className="text-retrogamingpc-sm text-retrogamingpc-text">{head.ask}</Text> : null}
      {question.type === 'sales' ? (
        <View className="flex-row flex-wrap justify-center gap-2" accessibilityRole="radiogroup" accessibilityLabel="Best-sellers">
          {question.items.map((item) => {
            const selected = chosen === item.name;
            const right = isRight(item.name);
            return (
              <Pressable
                key={item.name}
                accessibilityRole="radio"
                accessibilityLabel={`${item.name}${done && right ? ', sold more' : ''}`}
                accessibilityState={{ selected, disabled: done || busy }}
                disabled={done || busy}
                onPress={() => setPicked(item.name)}
                className={cn('w-[46%] max-w-[180px] items-center gap-1 border-2 p-1.5', selected ? 'border-retrogamingpc-highlight' : 'border-transparent')}
              >
                {item.game !== null ? <CoverTile game={games?.get(item.game)} gameId={item.game} loading={loading} /> : null}
                <Text className="text-center text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright" numberOfLines={3}>
                  {done ? mark(right, selected) : ''}
                  {item.name}
                </Text>
                {item.year ? <Text className="text-retrogamingpc-xs text-retrogamingpc-text-muted">{item.year}</Text> : null}
              </Pressable>
            );
          })}
        </View>
      ) : (
        <View className="gap-2" accessibilityRole="radiogroup" accessibilityLabel={head.ask}>
          {question.choices.map((c) => {
            const selected = chosen === c;
            const right = isRight(c);
            return (
              <RetroGamingPCButton
                key={String(c)}
                variant={done ? (right ? 'save' : 'default') : selected ? 'primary' : 'default'}
                label={`${done ? mark(right, selected) : ''}${label(c)}`}
                accessibilityRole="radio"
                accessibilityState={{ selected, disabled: done || busy }}
                disabled={done || busy}
                onPress={() => setPicked(c)}
              />
            );
          })}
        </View>
      )}
      {answer && done ? (
        <Result answer={answer} extra={revealNote(question, reveal)} />
      ) : (
        <View className="flex-row">
          <RetroGamingPCButton variant="save" label="Lock in" disabled={picked === null || busy} onPress={() => onAnswer(picked)} />
        </View>
      )}
    </View>
  );
}

const ROLES = [
  { id: 'dev', label: 'Made it' },
  { id: 'pub', label: 'Published it' },
] as const;
type Role = (typeof ROLES)[number]['id'];

function DevPubCard({ question, answer, busy, onAnswer, games, loading }: Props & { question: Extract<Question, { type: 'devpub' }> }) {
  const [picks, setPicks] = useState<Partial<Record<Role, string>>>({});
  const reveal = (answer?.reveal ?? undefined) as IndustryReveal | undefined;
  const done = reveal !== undefined;
  const saved = done && answer?.answer && typeof answer.answer === 'object' && !Array.isArray(answer.answer) ? (answer.answer as Partial<Record<Role, string>>) : picks;
  const head = intro(question);
  const ready = picks.dev !== undefined && picks.pub !== undefined;
  return (
    <View className="gap-3">
      <Header gameId={head.gameId} title={head.title} detail={head.detail} games={games} loading={loading} />
      <Text className="text-retrogamingpc-sm text-retrogamingpc-text">{head.ask}</Text>
      {ROLES.map((role) => (
        <View key={role.id} className="gap-1">
          <Text className="text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright">{role.label}</Text>
          <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel={role.label}>
            {question.choices.map((c) => {
              const selected = saved[role.id] === c;
              const right = done && (reveal.roles?.[role.id] ?? []).includes(c);
              return (
                <RetroGamingPCButton
                  key={c}
                  variant={done ? (right ? 'save' : 'default') : selected ? 'primary' : 'default'}
                  label={`${done ? mark(right, selected) : ''}${c}`}
                  accessibilityRole="radio"
                  accessibilityLabel={`${role.label}: ${c}`}
                  accessibilityState={{ selected, disabled: done || busy }}
                  disabled={done || busy}
                  onPress={() => setPicks((p) => ({ ...p, [role.id]: c }))}
                />
              );
            })}
          </View>
        </View>
      ))}
      {answer && done ? (
        <Result
          answer={answer}
          extra={`Made by ${(reveal.roles?.dev ?? []).join(', ')}; published by ${(reveal.roles?.pub ?? []).join(', ')}.`}
        />
      ) : (
        <View className="flex-row">
          <RetroGamingPCButton variant="save" label="Lock in" disabled={!ready || busy} onPress={() => onAnswer({ dev: picks.dev!, pub: picks.pub! })} />
        </View>
      )}
    </View>
  );
}
