import type { ThemeMode } from '@yomu/core/theme';
import type { DesktopComic, DownloadRecord } from '@shared/types';
import { coverUrl } from '../format';
import { Icon, type IconName } from './Icon';
import { SegmentedProgress } from './SegmentedProgress';

export type View = 'library' | 'search' | 'downloads';

const navigation: { view: View; label: string; icon: IconName }[] = [
  { view: 'library', label: 'Library', icon: 'library' },
  { view: 'search', label: 'Search', icon: 'search' },
  { view: 'downloads', label: 'Downloads', icon: 'download' },
];

const appearance: Record<
  ThemeMode,
  { next: ThemeMode; label: string; icon: IconName }
> = {
  system: { next: 'light', label: 'System appearance', icon: 'system' },
  light: { next: 'dark', label: 'Light appearance', icon: 'sun' },
  dark: { next: 'system', label: 'Dark appearance', icon: 'moon' },
};

export function Sidebar({
  view,
  comics,
  downloads,
  themeMode,
  onNavigate,
  onOpen,
  onHide,
  onThemeMode,
}: {
  view: View;
  comics: DesktopComic[];
  downloads: DownloadRecord[];
  themeMode: ThemeMode;
  onNavigate: (view: View) => void;
  onOpen: (id: string) => void;
  onHide: () => void;
  onThemeMode: (mode: ThemeMode) => void;
}) {
  const active = downloads.filter(
    (download) => download.state === 'downloading',
  );
  const transfer = active[0];
  const recent = comics
    .filter((comic) => comic.lastOpenedAt)
    .sort((a, b) => b.lastOpenedAt!.localeCompare(a.lastOpenedAt!))
    .slice(0, 4);
  const counts: Record<View, number | undefined> = {
    library: comics.length,
    search: undefined,
    downloads: active.length || undefined,
  };
  const theme = appearance[themeMode];

  return (
    <aside className="sidebar">
      <div className="sidebar-top drag">
        <span className="wordmark">
          読む <b>Yomu</b>
        </span>
        <button
          className="icon-button"
          onClick={onHide}
          title="Hide sidebar (⌘B)"
          aria-label="Hide sidebar"
        >
          <Icon name="sidebar" />
        </button>
      </div>
      <nav aria-label="Main navigation">
        {navigation.map((item) => (
          <button
            key={item.view}
            className="nav-item"
            aria-current={view === item.view ? 'page' : undefined}
            onClick={() => onNavigate(item.view)}
          >
            <Icon name={item.icon} />
            <span>{item.label}</span>
            {counts[item.view] ? <small>{counts[item.view]}</small> : null}
          </button>
        ))}
      </nav>
      {recent.length ? (
        <section className="sidebar-section">
          <p className="section-label">Recently opened</p>
          {recent.map((comic) => (
            <button
              key={comic.id}
              className="recent-item"
              onClick={() => onOpen(comic.id)}
            >
              <img src={coverUrl(comic)} alt="" />
              <span>{comic.seriesName}</span>
              {comic.issueLabel ? <small>{comic.issueLabel}</small> : null}
            </button>
          ))}
        </section>
      ) : null}
      <div className="sidebar-foot">
        {transfer ? (
          <button
            className="sidebar-transfer"
            onClick={() => onNavigate('downloads')}
          >
            <span className="transfer-dot" />
            <span>
              {transfer.title}
              <small>
                Downloading
                {transfer.totalBytes
                  ? ` · ${Math.round((transfer.receivedBytes / transfer.totalBytes) * 100)}%`
                  : '…'}
                {active.length > 1 ? ` · ${active.length - 1} more` : ''}
              </small>
            </span>
          </button>
        ) : null}
        {transfer ? (
          <SegmentedProgress
            className="sidebar-meter"
            label={`${transfer.title} download`}
            progress={
              transfer.totalBytes
                ? transfer.receivedBytes / transfer.totalBytes
                : 0
            }
          />
        ) : null}
        <div className="sidebar-bottom">
          <button
            className="theme-button"
            onClick={() => onThemeMode(theme.next)}
            title="Change appearance"
          >
            <Icon name={theme.icon} size={15} />
            {theme.label}
          </button>
        </div>
      </div>
    </aside>
  );
}
