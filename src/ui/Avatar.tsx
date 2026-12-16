import { useState } from 'react';
import type { Color } from '../shared/types';

/** Player picture, or a calm initial-letter tile in the player's piece colour. */
export function Avatar({ name, side, url, size = 44 }: { name: string; side: Color; url?: string | undefined; size?: number }) {
  const [broken, setBroken] = useState(false);
  const initial = (name.trim()[0] ?? '?').toUpperCase();
  return (
    <span className={`avatar avatar-${side}`} style={{ width: size, height: size, fontSize: Math.round(size * 0.44) }} aria-hidden="true">
      {url && !broken ? <img src={url} alt="" width={size} height={size} onError={() => setBroken(true)} /> : initial}
    </span>
  );
}
