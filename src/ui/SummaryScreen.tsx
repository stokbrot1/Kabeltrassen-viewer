import { useId, useState } from 'react';
import type { Color, GameReport, Label, ParsedGame, PlayerInfo } from '../shared/types';
import { PRIMARY_LABELS, SECONDARY_LABELS } from '../shared/types';
import { AppHeader, type HeaderNav } from './AppHeader';
import { Avatar } from './Avatar';
import { LabelIcon } from './icons/LabelIcon';
import { ChevronIcon, CrownIcon, PlayIcon } from './icons/UiIcons';
import { LABEL_NAMES, labelPlural, SIDE_NAMES } from './labels';

export interface SummaryScreenProps {
  game: ParsedGame;
  /** The report so far; null until the first results arrive. */
  report: GameReport | null;
  /** 0..1, drives the thin progress line. */
  progress: number;
  /** True while analysis is running (shows the progress line). */
  analysing: boolean;
  /** One plain sentence when analysis failed, otherwise undefined. */
  problem?: string | undefined;
  /** Picture URLs, when known (accounts come in a later stage). */
  avatars?: Partial<Record<Color, string>>;
  onStartReview(): void;
  onOpenLabel(label: Label, color: Color): void;
  onPaste(): void;
  /** Account button and the Summary/Games switch (absent before any account exists). */
  nav?: HeaderNav | undefined;
}

const SIDES: readonly Color[] = ['white', 'black'];

function winnerOf(result: ParsedGame['result']): Color | null {
  return result === '1-0' ? 'white' : result === '0-1' ? 'black' : null;
}

export function SummaryScreen({ game, report, progress, analysing, problem, avatars, onStartReview, onOpenLabel, onPaste, nav }: SummaryScreenProps) {
  const [expanded, setExpanded] = useState(false);
  const extraId = useId();
  const winner = winnerOf(game.result);
  const finished = !!report && report.moves.length >= game.moves.length;
  const rows = expanded ? [...PRIMARY_LABELS, ...SECONDARY_LABELS] : PRIMARY_LABELS;

  return (
    <div className={`kz-screen summary${expanded ? ' is-expanded' : ''}`} data-testid="summary" data-complete={finished ? 'true' : 'false'}>
      <AppHeader onPaste={onPaste} progress={progress} busy={analysing} nav={nav} />
      <main className="sum-main">
        <h1 className="visually-hidden">Game summary</h1>
        <div className="sum-table" role="table" aria-label="Game summary">
          <div className="sum-row sum-players" role="row">
            <span className="sum-name" role="rowheader">Players</span>
            {SIDES.map((side) => (
              <Player key={side} side={side} info={game[side]} url={avatars?.[side] ?? game[side].avatarUrl} winner={winner === side} />
            ))}
          </div>

          <div className="sum-row sum-big" role="row">
            <span className="sum-name" role="rowheader">Accuracy</span>
            {SIDES.map((side) => (
              <BigValue key={side} side={side} testId={`acc-${side}`} value={finished && report ? (movesOf(report, side) === 0 ? '–' : report[side].accuracy.toFixed(1)) : null} />
            ))}
          </div>

          <div className="sum-rule" role="presentation" />

          {rows.map((label, i) => (
            <div
              key={label}
              className={`sum-row sum-count-row${i >= PRIMARY_LABELS.length ? ' is-extra' : ''}`}
              role="row"
              data-testid={`row-${label}`}
              id={i === PRIMARY_LABELS.length ? extraId : undefined}
            >
              <span className="sum-name" role="rowheader">{LABEL_NAMES[label]}</span>
              <Count label={label} side="white" n={report ? report.white.counts[label] : null} onOpen={onOpenLabel} />
              <span className="sum-icon" role="presentation">
                <LabelIcon label={label} size={28} />
              </span>
              <Count label={label} side="black" n={report ? report.black.counts[label] : null} onOpen={onOpenLabel} />
            </div>
          ))}

          <div className="sum-row sum-expand" role="presentation">
            <button
              type="button"
              className="sum-expand-btn"
              onClick={() => setExpanded((e) => !e)}
              aria-expanded={expanded}
              aria-controls={expanded ? extraId : undefined}
              aria-label={expanded ? 'Show fewer move types' : 'Show all move types'}
              data-testid="expand"
            >
              <ChevronIcon size={22} up={expanded} />
            </button>
          </div>

          <div className="sum-rule" role="presentation" />

          <div className="sum-row sum-big" role="row">
            <span className="sum-name" role="rowheader">Game Rating</span>
            {SIDES.map((side) => (
              <BigValue key={side} side={side} testId={`rating-${side}`} value={finished && report ? (movesOf(report, side) < MIN_MOVES_FOR_RATING ? '–' : String(report[side].gameRating)) : null} />
            ))}
          </div>
        </div>

        <div className="sum-foot">
          {problem && (
            <p className="sum-problem" role="alert">
              {problem}
            </p>
          )}
          <button type="button" className="kz-btn kz-btn-primary kz-btn-hero" onClick={onStartReview} data-testid="start-review">
            <PlayIcon size={16} />
            Start review
          </button>
        </div>
      </main>
    </div>
  );
}

function Player({ side, info, url, winner }: { side: Color; info: PlayerInfo; url: string | undefined; winner: boolean }) {
  return (
    <div className={`sum-player${winner ? ' is-winner' : ''}`} role="cell" data-testid={`player-${side}`} data-winner={winner ? 'true' : 'false'}>
      <span className="sum-avatar">
        <Avatar name={info.username} side={side} url={url} size={42} />
        {winner && (
          <span className="sum-crown" title="Winner">
            <CrownIcon size={12} />
          </span>
        )}
      </span>
      <span className="sum-player-name" title={info.username}>
        {info.username}
      </span>
      <span className="sum-player-rating">
        {info.rating ?? ' '}
        {winner && <span className="visually-hidden"> · winner</span>}
      </span>
    </div>
  );
}

/** Too few moves for a meaningful strength estimate. */
const MIN_MOVES_FOR_RATING = 3;
function movesOf(report: NonNullable<SummaryScreenProps['report']>, side: Color): number {
  return Object.values(report[side].counts).reduce((a, b) => a + b, 0);
}

function BigValue({ side, value, testId }: { side: Color; value: string | null; testId: string }) {
  return (
    <div className={`sum-box sum-box-${side}${value === null ? ' is-pending' : ''}`} role="cell" data-testid={testId}>
      {value === null ? <span className="sum-skel" aria-label="Not ready yet" /> : value}
    </div>
  );
}

function Count({ label, side, n, onOpen }: { label: Label; side: Color; n: number | null; onOpen(label: Label, color: Color): void }) {
  if (n === null) {
    return (
      <span role="cell" className="sum-cell">
        <span className="sum-count is-pending" data-testid={`count-${side}-${label}`} aria-label="Not ready yet">
          –
        </span>
      </span>
    );
  }
  return (
    <span role="cell" className="sum-cell">
      <button
        type="button"
        className={`sum-count${n === 0 ? ' is-zero' : ''}`}
        style={{ color: n === 0 ? undefined : `var(--l-${label})` }}
        disabled={n === 0}
        onClick={() => onOpen(label, side)}
        aria-label={`${SIDE_NAMES[side]}: ${n} ${labelPlural(label, n)}`}
        data-testid={`count-${side}-${label}`}
      >
        {n}
      </button>
    </span>
  );
}
