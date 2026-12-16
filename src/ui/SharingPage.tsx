import { ArrowLeftIcon, AppMark, MoreIcon, PasteIcon, ShareIcon } from './icons/UiIcons';

export type Device = 'android' | 'ios' | 'desktop';

export function detectDevice(ua: string = navigator.userAgent, touchMac = navigator.maxTouchPoints > 1): Device {
  if (/Android/i.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && touchMac)) return 'ios';
  return 'desktop';
}

function isInstalled(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
}

/** "Set up sharing": only the steps for the device in use. */
export function SharingPage({ onBack }: { onBack(): void }) {
  const device = detectDevice();
  const installed = isInstalled();
  return (
    <div className="kz-screen sharing" data-testid="sharing" data-device={device}>
      <header className="kz-header">
        <div className="kz-header-row sharing-head">
          <button type="button" className="kz-icon-btn" onClick={onBack} aria-label="Back" data-testid="sharing-back">
            <ArrowLeftIcon />
          </button>
          <h1 className="sharing-heading">Set up sharing</h1>
          <span className="sharing-spacer" />
        </div>
      </header>
      <main className="sharing-main">
        <div className="sharing-hero" aria-hidden="true">
          <AppMark size={72} />
        </div>
        {device === 'android' && (
          <>
            <p className="sharing-lead">Send a finished game from chess.com straight to Kibitz. The review starts by itself.</p>
            <ol className="sharing-steps">
              <li className={installed ? 'is-done' : undefined}>
                <span className="sharing-num">1</span>
                <span>
                  {installed ? (
                    <>Kibitz is installed on this phone.</>
                  ) : (
                    <>
                      Install Kibitz: open the browser menu <span className="sharing-key"><MoreIcon size={16} /></span> and tap <b>Install app</b> or <b>Add to Home screen</b>.
                    </>
                  )}
                </span>
              </li>
              <li>
                <span className="sharing-num">2</span>
                <span>
                  In chess.com, open a finished game and tap <span className="sharing-key"><ShareIcon size={15} /></span> <b>Share</b>.
                </span>
              </li>
              <li>
                <span className="sharing-num">3</span>
                <span>
                  Choose <b>Kibitz</b> in the list. Your review opens right away.
                </span>
              </li>
            </ol>
          </>
        )}
        {device === 'desktop' && (
          <>
            <p className="sharing-lead">A browser extension with a Review button on chess.com comes later.</p>
            <ol className="sharing-steps">
              <li>
                <span className="sharing-num">1</span>
                <span>
                  On chess.com, open a finished game, click <b>Share</b> and copy the <b>PGN</b> or the link.
                </span>
              </li>
              <li>
                <span className="sharing-num">2</span>
                <span>
                  In Kibitz, click <span className="sharing-key"><PasteIcon size={15} /></span> <b>Paste</b>.
                </span>
              </li>
            </ol>
          </>
        )}
        {device === 'ios' && (
          <>
            <p className="sharing-lead">On iPhone and iPad, games come in by copy and paste.</p>
            <ol className="sharing-steps">
              <li>
                <span className="sharing-num">1</span>
                <span>
                  In chess.com, open a finished game, tap <b>Share</b> and copy the <b>PGN</b> or the link.
                </span>
              </li>
              <li>
                <span className="sharing-num">2</span>
                <span>
                  In Kibitz, tap <span className="sharing-key"><PasteIcon size={15} /></span> <b>Paste</b>.
                </span>
              </li>
            </ol>
          </>
        )}
        <p className="sharing-foot">Games from your saved accounts also appear by themselves a few minutes after they end.</p>
      </main>
    </div>
  );
}
