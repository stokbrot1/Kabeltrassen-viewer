import type { AccountStatus } from '../app/library';
import { boardSide, myAccountIn } from '../app/library';
import type { Account, AccountSelection, GameRecord } from '../shared/types';
import { AccountPicture } from './AccountPicture';
import { AppHeader, type HeaderNav } from './AppHeader';
import { Avatar } from './Avatar';
import { formatGameDate, formatTimeControl, OUTCOME_TEXT, outcomeFor } from './format';
import { OfflineIcon, PasteIcon, RefreshIcon } from './icons/UiIcons';
import { syncSentence } from './messages';

export interface GamesScreenProps {
  accounts: Account[];
  selection: AccountSelection;
  statuses: AccountStatus[];
  games: GameRecord[];
  reviewed: Map<string, { white: number; black: number }>;
  syncing: boolean;
  online: boolean;
  nav: HeaderNav;
  /** The game currently open in the Summary, highlighted in the list. */
  currentId?: string | undefined;
  onOpen(game: GameRecord): void;
  onPaste(): void;
  onRetry(): void;
  /** Shown instead of the list when no account exists yet. */
  onAddAccount(): void;
}

/** Recent games for the selection, newest first. */
export function GamesScreen(props: GamesScreenProps) {
  const { accounts, selection, statuses, games, syncing, online, nav, onPaste, onRetry } = props;
  const inView = selection.kind === 'all' ? accounts : accounts.filter((a) => a.id === selection.accountId);
  const failed = statuses.filter((s) => s.state === 'error' && inView.some((a) => a.id === s.accountId));
  const allFailed = inView.length > 0 && failed.length === inView.length;
  const loading = games.length === 0 && (syncing || (inView.length > 0 && statuses.filter((s) => inView.some((a) => a.id === s.accountId)).length === 0));

  let body;
  if (accounts.length === 0) {
    body = (
      <State
        testId="games-no-account"
        title="Add your chess.com account"
        text="Your recent games show up here, ready to review."
        action={
          <button type="button" className="kz-btn kz-btn-primary" onClick={props.onAddAccount}>
            Add account
          </button>
        }
      />
    );
  } else if (games.length === 0 && !online) {
    body = <State testId="games-offline" icon={<OfflineIcon size={30} />} title="You are offline" text="Your games will appear as soon as you are back online. Pasted games can still be reviewed." />;
  } else if (loading) {
    body = <Skeleton />;
  } else if (games.length === 0 && allFailed) {
    body = (
      <State
        testId="games-error"
        title="Your games couldn’t load"
        text={failed.length === 1 ? syncSentence(failed[0]!.error, nameOf(accounts, failed[0]!.accountId)) : 'chess.com can’t be reached right now.'}
        action={
          <button type="button" className="kz-btn kz-btn-quiet" onClick={onRetry} data-testid="games-retry">
            <RefreshIcon size={18} />
            Try again
          </button>
        }
      />
    );
  } else if (games.length === 0) {
    body = <State testId="games-empty" title="No games this month yet" text="Play a game on chess.com and it shows up here, ready to review." />;
  } else {
    body = (
      <ul className="games-list" role="list" data-testid="games-list">
        {games.map((g) => (
          <GameRow key={g.id} game={g} {...props} />
        ))}
      </ul>
    );
  }

  return (
    <div className="kz-screen games" data-testid="games">
      <AppHeader onPaste={onPaste} nav={nav} />
      <main className="games-main">
        <h1 className="visually-hidden">Recent games</h1>
        {(failed.length > 0 && !allFailed) || (!online && games.length > 0) || (allFailed && games.length > 0) ? (
          <div className="games-banner" role="status" data-testid="games-banner">
            <span>{!online ? 'You are offline. These are the games already loaded.' : failed.map((f) => syncSentence(f.error, nameOf(accounts, f.accountId))).join(' ')}</span>
            {online && (
              <button type="button" className="kz-btn kz-btn-quiet games-banner-btn" onClick={onRetry}>
                Retry
              </button>
            )}
          </div>
        ) : null}
        {body}
      </main>
      <div className="games-foot">
        <button type="button" className="kz-btn kz-btn-quiet games-paste" onClick={onPaste} data-testid="games-paste">
          <PasteIcon size={18} />
          Paste a game
        </button>
      </div>
    </div>
  );
}

function nameOf(accounts: Account[], id: string): string {
  return accounts.find((a) => a.id === id)?.username ?? id;
}

function GameRow({ game, accounts, selection, reviewed, currentId, onOpen }: GamesScreenProps & { game: GameRecord }) {
  const side = boardSide(game, accounts, selection);
  const mine = myAccountIn(game, accounts);
  const me = game[side];
  const oppSide = side === 'white' ? 'black' : 'white';
  const opp = game[oppSide];
  const outcome = outcomeFor(game.result, side);
  const acc = reviewed.get(game.id)?.[side];
  const tc = formatTimeControl(game.timeControl);
  const date = formatGameDate(game.endTime);
  const meAccount = accounts.find((a) => a.id === me.username.toLowerCase()) ?? mine;
  return (
    <li>
      <button
        type="button"
        className={`game-row${currentId === game.id ? ' is-current' : ''}`}
        onClick={() => onOpen(game)}
        data-testid="game-row"
        data-game-id={game.id}
        data-outcome={outcome}
        aria-label={`${OUTCOME_TEXT[outcome] || 'Game'} against ${opp.username}${tc ? `, ${tc}` : ''}${date ? `, ${date}` : ''}${acc !== undefined ? `, accuracy ${acc.toFixed(1)}` : ''}`}
      >
        <span className="game-opp-pic">
          <Avatar name={opp.username} side={oppSide} url={opp.avatarUrl} size={40} />
        </span>
        <span className="game-main">
          <span className="game-opp">
            <span className="game-opp-name" data-testid="game-opponent">
              {opp.username}
            </span>
            {opp.rating !== undefined && <span className="game-opp-rating">{opp.rating}</span>}
          </span>
          <span className="game-meta">
            {selection.kind === 'all' && accounts.length > 1 && meAccount && (
              <span className="game-me" data-testid="game-account">
                <AccountPicture account={meAccount} size={16} />
                {meAccount.username}
              </span>
            )}
            <span className={`game-side game-side-${side}`} aria-hidden="true" title={`Played ${side}`} />
            {tc && <span data-testid="game-tc">{tc}</span>}
            {date && <span data-testid="game-date">{date}</span>}
          </span>
        </span>
        <span className="game-end">
          {outcome !== 'unknown' && (
            <span className={`game-result is-${outcome}`} data-testid="game-result">
              {OUTCOME_TEXT[outcome]}
            </span>
          )}
          <span className="game-acc" data-testid="game-accuracy">
            {acc !== undefined ? acc.toFixed(1) : ''}
          </span>
        </span>
      </button>
    </li>
  );
}

function State({ title, text, icon, action, testId }: { title: string; text: string; icon?: React.ReactNode; action?: React.ReactNode; testId: string }) {
  return (
    <div className="games-state" data-testid={testId}>
      <div className="games-state-art" aria-hidden="true">
        {icon ?? <span className="games-state-board" />}
      </div>
      <h2>{title}</h2>
      <p>{text}</p>
      {action}
    </div>
  );
}

function Skeleton() {
  return (
    <ul className="games-list is-loading" aria-label="Loading your games" data-testid="games-loading">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <li key={i} className="game-row game-skel" style={{ animationDelay: `${i * 90}ms` }}>
          <span className="game-skel-pic" />
          <span className="game-main">
            <span className="game-skel-line" style={{ width: `${48 + ((i * 17) % 30)}%` }} />
            <span className="game-skel-line is-small" style={{ width: `${30 + ((i * 11) % 20)}%` }} />
          </span>
          <span className="game-skel-pill" />
        </li>
      ))}
    </ul>
  );
}
