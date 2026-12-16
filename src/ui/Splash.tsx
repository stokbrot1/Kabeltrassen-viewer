import { AppMark } from './icons/UiIcons';

/** App start, while saved accounts and games load: looks like the installed app's splash. */
export function Splash() {
  return (
    <div className="splash" data-testid="splash" aria-label="Kibitz is starting" role="status">
      <AppMark size={112} />
    </div>
  );
}
