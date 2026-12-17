import { ArrowLeftIcon, MoreIcon, PasteIcon, ShareIcon } from './icons/UiIcons';

export type Device = 'android' | 'ios' | 'desktop';

export function detectDevice(ua: string = navigator.userAgent, touchMac = navigator.maxTouchPoints > 1): Device {
  if (/Android/i.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && touchMac)) return 'ios';
  return 'desktop';
}

function isInstalled(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
}

/** "Sharing": the steps for this device only (Android share sheet, desktop extension, iOS Paste). */
export function SharingPage({ onBack }: { onBack(): void }) {
  const device = detectDevice();
  const installed = isInstalled();
  const steps: React.ReactNode[] =
    device === 'android'
      ? [
          installed ? (
            <>Installed.</>
          ) : (
            <>
              Menu <span className="sharing-key"><MoreIcon size={16} /></span> → <b>Add to Home screen</b>
            </>
          ),
          <>
            chess.com game → <span className="sharing-key"><ShareIcon size={15} /></span> <b>Share</b>
          </>,
          <>
            Pick <b>Brotboard</b>
          </>,
        ]
      : device === 'desktop'
        ? [
            <>
              <a className="sharing-link" href="/kibitz-extension.zip" download data-testid="extension-download">
                Download the extension
              </a>{' '}
              → unzip
            </>,
            <>
              Chrome: <b>chrome://extensions</b> → <b>Developer mode</b> → <b>Load unpacked</b> → pick the folder
            </>,
            <>
              chess.com game → <b>Review</b>
            </>,
          ]
        : [
            <>
              chess.com game → <b>Share</b> → copy <b>PGN</b>
            </>,
            <>
              Here: <span className="sharing-key"><PasteIcon size={15} /></span> <b>Paste</b>
            </>,
        ];
  return (
    <div className="kz-screen sharing" data-testid="sharing" data-device={device}>
      <header className="kz-header">
        <div className="kz-header-row sharing-head">
          <button type="button" className="kz-icon-btn" onClick={onBack} aria-label="Back" data-testid="sharing-back">
            <ArrowLeftIcon />
          </button>
          <h1 className="sharing-heading">sharing</h1>
          <span className="sharing-spacer" />
        </div>
      </header>
      <main className="sharing-main">
        <ol className="sharing-steps">
          {steps.map((step, i) => (
            <li key={i} className={installed && i === 0 && device === 'android' ? 'is-done' : undefined}>
              <span className="sharing-num">{i + 1}</span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </main>
    </div>
  );
}
