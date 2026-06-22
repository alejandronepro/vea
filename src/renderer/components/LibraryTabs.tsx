import type { CSSProperties } from 'react';
import type { LibraryTab } from '../App';

const DRAG = { WebkitAppRegion: 'drag' } as CSSProperties;
const NO_DRAG = { WebkitAppRegion: 'no-drag' } as CSSProperties;
import {
  FaMusic,
  FaBookBible,
  FaDownload,
  FaPalette,
  FaBullhorn,
  FaClock,
  FaGear,
  FaLayerGroup,
} from 'react-icons/fa6';
import type { IconType } from 'react-icons';
import { tr } from '../utils/i18n';
import type { AppSettings } from '../context/SettingsContext';
import { useSettings } from '../context/SettingsContext';

type Lang = AppSettings['appLanguage'];
type NavItem = { id: LibraryTab; icon: IconType; labelKey: string };

const PRIMARY: NavItem[] = [
  { id: 'hymnal',    icon: FaMusic,     labelKey: 'nav.hymnal'   },
  { id: 'bible',     icon: FaBookBible, labelKey: 'nav.bible'    },
  { id: 'assets',    icon: FaPalette,   labelKey: 'nav.assets'   },
  { id: 'messages',  icon: FaBullhorn,  labelKey: 'nav.messages' },
  { id: 'countdown', icon: FaClock,     labelKey: 'nav.timer'    },
  { id: 'media',     icon: FaDownload,  labelKey: 'nav.download' },
];

const UTILITY: NavItem[] = [];

interface Props {
  activeTab: LibraryTab;
  onSelect: (tab: LibraryTab) => void;
}

function Tab({
  item,
  active,
  onSelect,
  lang,
}: {
  item: NavItem;
  active: boolean;
  onSelect: (id: LibraryTab) => void;
  lang: Lang;
}) {
  const Icon = item.icon;
  const label = tr(item.labelKey, lang);
  return (
    <button
      onClick={() => onSelect(item.id)}
      title={label}
      style={NO_DRAG}
      className={`group relative flex w-16 flex-col items-center gap-1 rounded-xl px-1 py-2.5 text-[9.5px] font-medium leading-[1.1] transition-all ${
        active
          ? 'bg-vea-accent/15 text-vea-accent'
          : 'text-vea-muted hover:bg-vea-border/30 hover:text-vea-text'
      }`}
    >
      {active && (
        <span className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-r-full bg-vea-accent" />
      )}
      <Icon size={18} />
      <span className="w-full text-center leading-[1.1]">{label}</span>
    </button>
  );
}

export default function LibraryTabs({ activeTab, onSelect }: Props) {
  const { settings } = useSettings();
  const lang = settings.appLanguage;

  return (
    <aside style={DRAG} className="flex w-[76px] flex-shrink-0 flex-col items-center border-r border-vea-border bg-vea-surface pb-3 pt-9">
      {/* Logo */}
      <div className="mb-4 flex h-9 w-9 items-center justify-center rounded-xl bg-vea-accent shadow-lg shadow-vea-accent/20">
        <span className="text-xs font-extrabold tracking-wider text-white">V</span>
      </div>

      {/* Content browser tabs */}
      <nav className="flex flex-col items-center gap-0.5">
        {PRIMARY.map((item) => (
          <Tab key={item.id} item={item} active={activeTab === item.id} onSelect={onSelect} lang={lang} />
        ))}
      </nav>

      {/* Settings pinned to bottom */}
      <div className="mt-auto">
        <Tab
          item={{ id: 'settings', icon: FaGear, labelKey: 'nav.settings' }}
          active={activeTab === 'settings'}
          onSelect={onSelect}
          lang={lang}
        />
      </div>
    </aside>
  );
}
