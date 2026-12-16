import { useEffect, useState } from 'react';
import type { AccountStatus, AddAccountResult } from '../app/library';
import type { Account, AccountSelection } from '../shared/types';
import { AccountPicture, StackedPictures } from './AccountPicture';
import { ArrowRightIcon, CheckIcon, CloseIcon, PlusIcon, ShareIcon, TrashIcon } from './icons/UiIcons';
import { syncSentence } from './messages';
import { UsernameForm } from './UsernameForm';

export interface AccountSheetProps {
  accounts: Account[];
  selection: AccountSelection;
  statuses: AccountStatus[];
  addAccount(username: string): Promise<AddAccountResult>;
  removeAccount(accountId: string): Promise<void>;
  onSelect(selection: AccountSelection): void;
  onSharing(): void;
  onClose(): void;
}

/** The account button in the header: the selected account's picture, or stacked pictures for "All". */
export function AccountButton({ accounts, selection, statuses, onOpen }: { accounts: Account[]; selection: AccountSelection; statuses: AccountStatus[]; onOpen(): void }) {
  const one = selection.kind === 'one' ? accounts.find((a) => a.id === selection.accountId) : undefined;
  const failed = statuses.some((s) => s.state === 'error' && (!one || s.accountId === one.id));
  const label = accounts.length === 0 ? 'Add your chess.com account' : one ? `Account: ${one.username}. Switch account` : 'All accounts. Switch account';
  return (
    <button type="button" className="acct-btn" onClick={onOpen} aria-label={label} aria-haspopup="dialog" data-testid="account-button" data-selected={one ? one.id : 'all'}>
      {one ? <AccountPicture account={one} size={36} /> : <StackedPictures accounts={accounts} size={36} />}
      {failed && <span className="acct-warn-dot" aria-hidden="true" />}
    </button>
  );
}

/**
 * Account menu as a bottom sheet: "All accounts" first, then each account (picture, name, rating,
 * a check on the selected one), "Add account" inline, a quiet remove per account, "Set up sharing".
 */
export function AccountSheet({ accounts, selection, statuses, addAccount, removeAccount, onSelect, onSharing, onClose }: AccountSheetProps) {
  const [adding, setAdding] = useState(accounts.length === 0);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const statusOf = (id: string) => statuses.find((s) => s.accountId === id);
  const isSel = (s: AccountSelection) => (s.kind === 'all' ? selection.kind === 'all' : selection.kind === 'one' && selection.accountId === s.accountId);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet acct-sheet" role="dialog" aria-modal="true" aria-labelledby="acct-title" data-testid="account-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grip" aria-hidden="true" />
        <div className="sheet-head">
          <h2 id="acct-title">{accounts.length === 0 ? 'Add your account' : 'Accounts'}</h2>
          <button type="button" className="kz-icon-btn" onClick={onClose} aria-label="Close">
            <CloseIcon />
          </button>
        </div>

        {accounts.length > 0 && (
          <ul className="acct-list" role="list">
            <li>
              <button type="button" className={`acct-row${isSel({ kind: 'all' }) ? ' is-selected' : ''}`} onClick={() => onSelect({ kind: 'all' })} aria-pressed={isSel({ kind: 'all' })} data-testid="account-all">
                <StackedPictures accounts={accounts} size={44} />
                <span className="acct-text">
                  <span className="acct-name">All accounts</span>
                  <span className="acct-sub">{accounts.length === 1 ? 'Your newest games' : `Newest games from all ${accounts.length}`}</span>
                </span>
                <span className="acct-check">{isSel({ kind: 'all' }) && <CheckIcon size={22} />}</span>
              </button>
            </li>
            {accounts.map((a) => {
              const st = statusOf(a.id);
              const failed = st?.state === 'error';
              const sel = isSel({ kind: 'one', accountId: a.id });
              return (
                <li key={a.id} className="acct-item">
                  {confirmRemove === a.id ? (
                    <div className="acct-confirm" role="group" aria-label={`Remove ${a.username}`} data-testid={`remove-confirm-${a.id}`}>
                      <p>
                        Remove <b>{a.username}</b> from this device? Reviews you have already opened stay.
                      </p>
                      <div className="acct-confirm-actions">
                        <button type="button" className="kz-btn kz-btn-quiet" onClick={() => setConfirmRemove(null)}>
                          Keep
                        </button>
                        <button
                          type="button"
                          className="kz-btn kz-btn-danger"
                          disabled={removing}
                          onClick={() => {
                            setRemoving(true);
                            void removeAccount(a.id).finally(() => {
                              setRemoving(false);
                              setConfirmRemove(null);
                            });
                          }}
                          data-testid={`remove-yes-${a.id}`}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="acct-row-wrap">
                      <button type="button" className={`acct-row${sel ? ' is-selected' : ''}`} onClick={() => onSelect({ kind: 'one', accountId: a.id })} aria-pressed={sel} data-testid={`account-${a.id}`}>
                        <span className="acct-pic-wrap">
                          <AccountPicture account={a} size={44} />
                          {failed && <span className="acct-warn-dot" aria-hidden="true" />}
                        </span>
                        <span className="acct-text">
                          <span className="acct-name">{a.username}</span>
                          {failed ? (
                            <span className="acct-sub acct-sub-warn" data-testid={`account-warning-${a.id}`}>
                              {syncSentence(st?.error, a.username)}
                            </span>
                          ) : (
                            <span className="acct-sub">{a.rating !== undefined ? `Rating ${a.rating}` : 'chess.com'}</span>
                          )}
                        </span>
                        <span className="acct-check">{sel && <CheckIcon size={22} />}</span>
                      </button>
                      <button type="button" className="kz-icon-btn acct-remove" onClick={() => setConfirmRemove(a.id)} aria-label={`Remove ${a.username}`} data-testid={`remove-${a.id}`}>
                        <TrashIcon size={19} />
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {adding ? (
          <div className="acct-add-form" data-testid="add-account-form">
            <UsernameForm addAccount={addAccount} onAdded={(a) => {
              setAdding(false);
              onSelect({ kind: 'one', accountId: a.id });
            }} submitLabel="Add account" testIdPrefix="add-account" autoFocus />
          </div>
        ) : (
          <button type="button" className="acct-action" onClick={() => setAdding(true)} data-testid="add-account">
            <span className="acct-action-icon">
              <PlusIcon size={20} />
            </span>
            Add account
          </button>
        )}
        <button type="button" className="acct-action" onClick={onSharing} data-testid="sharing-link">
          <span className="acct-action-icon">
            <ShareIcon size={19} />
          </span>
          Set up sharing
          <span className="acct-action-end">
            <ArrowRightIcon />
          </span>
        </button>
      </div>
    </div>
  );
}
