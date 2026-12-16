import { useState } from 'react';
import type { Account } from '../shared/types';
import { PersonIcon } from './icons/UiIcons';

/** Round account picture, or the first letter on a warm tile when there is none (or it fails to load). */
export function AccountPicture({ account, size = 40 }: { account: Pick<Account, 'username' | 'avatarUrl'>; size?: number }) {
  const [broken, setBroken] = useState(false);
  const initial = (account.username.trim()[0] ?? '?').toUpperCase();
  return (
    <span className="acct-pic" style={{ width: size, height: size, fontSize: Math.round(size * 0.44) }} aria-hidden="true">
      {account.avatarUrl && !broken ? <img src={account.avatarUrl} alt="" width={size} height={size} onError={() => setBroken(true)} /> : initial}
    </span>
  );
}

/** "All accounts": two pictures overlapping diagonally, or a neutral person when there are none. */
export function StackedPictures({ accounts, size = 40 }: { accounts: Account[]; size?: number }) {
  if (accounts.length === 0) {
    return (
      <span className="acct-pic acct-pic-empty" style={{ width: size, height: size }} aria-hidden="true">
        <PersonIcon size={Math.round(size * 0.55)} />
      </span>
    );
  }
  if (accounts.length === 1) return <AccountPicture account={accounts[0]!} size={size} />;
  const shown = accounts.slice(0, 2);
  const small = Math.round(size * 0.7);
  const step = size - small;
  return (
    <span className="acct-stack" style={{ width: size, height: size }} aria-hidden="true">
      {shown.map((a, i) => (
        <span key={a.id} className="acct-stack-item" style={{ left: i * step, top: i * step, zIndex: 2 - i }}>
          <AccountPicture account={a} size={small} />
        </span>
      ))}
    </span>
  );
}
