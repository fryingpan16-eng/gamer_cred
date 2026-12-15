import { useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';

import { CoverTile } from '@/components/profile/CoverTile';
import { RetroGamingPCBadge, RetroGamingPCButton } from '@/components/ui';
import { platformInfo } from '@/constants/platforms';
import type { QuizAnswer, QuizGameRef, QuizQuestion, QuizReveal } from '@/services/quiz';
import type { Json } from '@/types/database.types';
import { igdbImageUrl, type IgdbGameResult } from '@/types/igdb';
import { cn } from '@/utils/cn';
import { toggleInOrder, ZOOM_MAX_HINTS, zoomOffset, zoomPoints, zoomScale } from '@/utils/quiz';

/**
 * One question of each quiz (migration 000062). Picks stay on this card until
 * Lock in; once answered, `answer.reveal` holds the right answer and the card
 * shows it. Every card is keyed by question, so picks never carry over.
 */

type Games = ReadonlyMap<number, IgdbGameResult> | undefined;
type Common = { answer: QuizAnswer | undefined; busy: boolean; onAnswer: (value: Json) => void };

export const LockIn = ({ disabled, onPress }: { disabled: boolean; onPress: () => void }) => (
  <View className="flex-row">
    <RetroGamingPCButton variant="save" label="Lock in" disabled={disabled} onPress={onPress} />
  </View>
);

export function Result({ answer, extra }: { answer: QuizAnswer; extra?: string }) {
  return (
    <View className="flex-row flex-wrap items-center gap-2" accessibilityLiveRegion="polite">
      <RetroGamingPCBadge label={`${answer.correct ? 'Right!' : 'Not quite'} · +${answer.points ?? 0}`} variant={answer.correct ? 'published' : 'neutral'} />
      {extra ? <Text className="flex-1 text-retrogamingpc-sm text-retrogamingpc-text">{extra}</Text> : null}
    </View>
  );
}

export const mark = (right: boolean, picked: boolean) => (right ? '✓ ' : picked ? '✗ ' : '');

/** A choice button that shows ✓ / ✗ once answered. */
export function Choice({ label, selected, right, done, onPress, busy }: { label: string; selected: boolean; right: boolean; done: boolean; onPress: () => void; busy: boolean }) {
  return (
    <RetroGamingPCButton
      variant={done ? (right ? 'save' : 'default') : selected ? 'primary' : 'default'}
      label={done ? `${mark(right, selected)}${label}` : label}
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled: done || busy }}
      disabled={done || busy}
      onPress={onPress}
    />
  );
}

// ---- Zoom Out ---------------------------------------------------------------------------------------

const ZOOM_WIDTH = 210;
const ZOOM_HEIGHT = 280;

export function ZoomQuestion({ question, answer, busy, onAnswer, onHint }: Common & { question: QuizQuestion<'zoom'>; onHint: () => void }) {
  const [picked, setPicked] = useState<number | null>(null);
  const reveal = (answer?.reveal ?? undefined) as QuizReveal<'zoom'> | undefined; // a zoomed-out question has a row before it's answered
  const hints = answer?.hints ?? 0;
  const done = reveal !== undefined;
  const scale = done ? 1 : zoomScale(hints);
  const offset = zoomOffset(question, scale, { width: ZOOM_WIDTH, height: ZOOM_HEIGHT });
  const chosen = done ? Number(answer?.answer) : picked;
  return (
    <View className="gap-3">
      <View className="retrogamingpc-bevel-inset self-center overflow-hidden bg-retrogamingpc-dark" style={{ width: ZOOM_WIDTH, height: ZOOM_HEIGHT }}>
        <Image
          source={{ uri: igdbImageUrl(question.cover, 'cover_big', true) }}
          resizeMode="cover"
          accessibilityLabel={done ? `${reveal.name} cover art` : 'A close-up of a game cover'}
          style={{ width: ZOOM_WIDTH, height: ZOOM_HEIGHT, transform: [{ translateX: offset.translateX }, { translateY: offset.translateY }, { scale }] }}
        />
      </View>
      {done ? null : (
        <View className="flex-row flex-wrap items-center justify-center gap-2">
          <RetroGamingPCButton
            label={hints >= ZOOM_MAX_HINTS ? 'Fully zoomed out' : `Zoom out (−25)`}
            disabled={busy || hints >= ZOOM_MAX_HINTS}
            onPress={onHint}
          />
          <Text className="font-mono text-retrogamingpc-sm text-retrogamingpc-text-muted">Worth {zoomPoints(hints)}</Text>
        </View>
      )}
      <View className="gap-2" accessibilityRole="radiogroup" accessibilityLabel="Which game is it?">
        {question.choices.map((c) => (
          <Choice key={c.id} label={c.name} selected={chosen === c.id} right={done && c.id === reveal.id} done={done} busy={busy} onPress={() => setPicked(c.id)} />
        ))}
      </View>
      {answer && done ? <Result answer={answer} /> : <LockIn disabled={picked === null || busy} onPress={() => onAnswer(picked)} />}
    </View>
  );
}

// ---- Studio Match / Platform Detective: one game, then choices ---------------------------------------

function GameHeader({ gameId, name, year, games, loading }: { gameId: number; name: string; year: number | null; games: Games; loading: boolean }) {
  return (
    <View className="flex-row items-center gap-3">
      <View className="w-20">
        <CoverTile game={games?.get(gameId)} gameId={gameId} loading={loading} />
      </View>
      <View className="flex-1">
        <Text className="text-retrogamingpc-lg font-bold text-retrogamingpc-text-bright">{name}</Text>
        {year ? <Text className="text-retrogamingpc-sm text-retrogamingpc-text-muted">{year}</Text> : null}
      </View>
    </View>
  );
}

export function StudioQuestion({ question, answer, busy, onAnswer, games, loading }: Common & { question: QuizQuestion<'studio'>; games: Games; loading: boolean }) {
  const [picked, setPicked] = useState<string | null>(null);
  const reveal = (answer?.reveal ?? undefined) as QuizReveal<'studio'> | undefined;
  const done = reveal !== undefined;
  const chosen = done ? String(answer?.answer) : picked;
  return (
    <View className="gap-3">
      <GameHeader gameId={question.game} name={question.name} year={question.year} games={games} loading={loading} />
      <Text className="text-retrogamingpc-sm text-retrogamingpc-text">Which studio made it?</Text>
      <View className="gap-2" accessibilityRole="radiogroup" accessibilityLabel="Studio">
        {question.choices.map((c) => (
          <Choice key={c} label={c} selected={chosen === c} right={done && reveal.developers.includes(c)} done={done} busy={busy} onPress={() => setPicked(c)} />
        ))}
      </View>
      {answer && done ? (
        <Result answer={answer} extra={reveal.developers.length > 1 ? `Made by ${reveal.developers.join(', ')}.` : undefined} />
      ) : (
        <LockIn disabled={picked === null || busy} onPress={() => onAnswer(picked)} />
      )}
    </View>
  );
}

export function PlatformQuestion({ question, answer, busy, onAnswer, games, loading }: Common & { question: QuizQuestion<'platform'>; games: Games; loading: boolean }) {
  const [picked, setPicked] = useState<number[]>([]);
  const reveal = (answer?.reveal ?? undefined) as QuizReveal<'platform'> | undefined;
  const done = reveal !== undefined;
  const chosen = done && Array.isArray(answer?.answer) ? answer.answer.map(Number) : picked;
  const toggle = (id: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const missed = done ? reveal.launch.filter((id) => !chosen.includes(id)) : [];
  return (
    <View className="gap-3">
      <GameHeader gameId={question.game} name={question.name} year={question.year} games={games} loading={loading} />
      <Text className="text-retrogamingpc-sm text-retrogamingpc-text">Which of these did it launch on? Pick all that apply.</Text>
      <View className="flex-row flex-wrap gap-2" accessibilityLabel="Consoles">
        {question.choices.map((id) => {
          const selected = chosen.includes(id);
          const right = done && reveal.launch.includes(id);
          return (
            <RetroGamingPCButton
              key={id}
              variant={done ? (right ? 'save' : 'default') : selected ? 'primary' : 'default'}
              label={`${done ? mark(right, selected) : selected ? '☑ ' : '☐ '}${platformInfo(id).name}`}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: selected, disabled: done || busy }}
              disabled={done || busy}
              onPress={() => toggle(id)}
            />
          );
        })}
      </View>
      {answer && done ? (
        <Result answer={answer} extra={missed.length > 0 ? `Also launched on ${missed.map((id) => platformInfo(id).name).join(', ')}.` : undefined} />
      ) : (
        <LockIn disabled={picked.length === 0 || busy} onPress={() => onAnswer(picked)} />
      )}
    </View>
  );
}

// ---- Odd One Out -----------------------------------------------------------------------------------

export function OddQuestion({ question, answer, busy, onAnswer, games, loading }: Common & { question: QuizQuestion<'odd'>; games: Games; loading: boolean }) {
  const [picked, setPicked] = useState<number | null>(null);
  const reveal = (answer?.reveal ?? undefined) as QuizReveal<'odd'> | undefined;
  const done = reveal !== undefined;
  const chosen = done ? Number(answer?.answer) : picked;
  return (
    <View className="gap-3">
      <Text className="text-retrogamingpc-sm text-retrogamingpc-text">Three of these share a studio, a series or a release year. Which one doesn&apos;t?</Text>
      <View className="flex-row flex-wrap justify-center gap-2" accessibilityRole="radiogroup" accessibilityLabel="Games">
        {question.games.map((g) => {
          const selected = chosen === g.id;
          const right = done && g.id === reveal.odd;
          return (
            <Pressable
              key={g.id}
              accessibilityRole="radio"
              accessibilityLabel={`${g.name}${done ? (right ? ', the odd one out' : '') : ''}`}
              accessibilityState={{ selected, disabled: done || busy }}
              disabled={done || busy}
              onPress={() => setPicked(g.id)}
              className={cn('w-[46%] max-w-[170px] gap-1 border-2 p-1', selected ? 'border-retrogamingpc-highlight' : 'border-transparent')}
            >
              <CoverTile game={games?.get(g.id)} gameId={g.id} loading={loading} />
              <Text className="text-center text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright" numberOfLines={2}>
                {done ? mark(right, selected) : ''}
                {g.name}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {answer && done ? <Result answer={answer} extra={`${reveal.link}.`} /> : <LockIn disabled={picked === null || busy} onPress={() => onAnswer(picked)} />}
    </View>
  );
}

// ---- Timeline / Series Order -----------------------------------------------------------------------

export function OrderQuestion({
  question,
  answer,
  busy,
  onAnswer,
  games,
  loading,
}: Common & { question: QuizQuestion<'timeline'> | QuizQuestion<'series'>; games: Games; loading: boolean }) {
  const [order, setOrder] = useState<number[]>([]);
  const reveal = (answer?.reveal ?? undefined) as QuizReveal<'timeline'> | undefined;
  const done = reveal !== undefined;
  const byId = new Map(question.games.map((g) => [g.id, g]));
  const yours = done && Array.isArray(answer?.answer) ? answer.answer.map(Number) : order;

  if (done) {
    return (
      <View className="gap-2">
        <Text className="text-retrogamingpc-sm text-retrogamingpc-text">Release order:</Text>
        {reveal.order.map((id, i) => (
          <OrderRow
            key={id}
            game={byId.get(id)}
            gameId={id}
            games={games}
            loading={loading}
            position={i + 1}
            detail={`${reveal.years[i] ?? ''}${yours.indexOf(id) === i ? ' · ✓' : ` · you #${yours.indexOf(id) + 1}`}`}
          />
        ))}
        {answer ? <Result answer={answer} /> : null}
      </View>
    );
  }
  return (
    <View className="gap-2">
      <Text className="text-retrogamingpc-sm text-retrogamingpc-text">Tap them oldest first. Tap a numbered one to take it (and the ones after it) back.</Text>
      {question.games.map((g) => {
        const at = order.indexOf(g.id);
        return (
          <Pressable
            key={g.id}
            accessibilityRole="button"
            accessibilityLabel={`${g.name}${at === -1 ? '' : `, number ${at + 1}`}`}
            accessibilityHint={at === -1 ? 'Puts it next in the order' : 'Takes it back out of the order'}
            disabled={busy}
            onPress={() => setOrder((o) => toggleInOrder(o, g.id))}
          >
            <OrderRow game={g} gameId={g.id} games={games} loading={loading} position={at === -1 ? null : at + 1} />
          </Pressable>
        );
      })}
      <View className="flex-row flex-wrap gap-2">
        <RetroGamingPCButton variant="save" label="Lock in" disabled={order.length !== question.games.length || busy} onPress={() => onAnswer(order)} />
        <RetroGamingPCButton label="Clear" disabled={order.length === 0 || busy} onPress={() => setOrder([])} />
      </View>
    </View>
  );
}

function OrderRow({
  game,
  gameId,
  games,
  loading,
  position,
  detail,
}: {
  game: QuizGameRef | undefined;
  gameId: number;
  games: Games;
  loading: boolean;
  position: number | null;
  detail?: string;
}) {
  return (
    <View className="retrogamingpc-bevel-inset flex-row items-center gap-2 bg-retrogamingpc-dark p-1.5">
      <Text className="w-7 text-center font-mono text-retrogamingpc-lg font-bold text-retrogamingpc-text-bright">{position ?? '·'}</Text>
      <View className="w-10">
        <CoverTile game={games?.get(gameId)} gameId={gameId} loading={loading} />
      </View>
      <Text className="flex-1 text-retrogamingpc-sm font-bold text-retrogamingpc-text-bright" numberOfLines={2}>
        {game?.name ?? `Game #${gameId}`}
      </Text>
      {detail ? <Text className="font-mono text-retrogamingpc-sm text-retrogamingpc-text">{detail}</Text> : null}
    </View>
  );
}
