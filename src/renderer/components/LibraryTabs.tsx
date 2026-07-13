import type { LibraryTab } from '../App';
import {
  FaMusic,
  FaBookBible,
  FaDownload,
  FaPalette,
  FaBullhorn,
  FaClock,
  FaGear,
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

interface Props {
  activeTab: LibraryTab;
  onSelect: (tab: LibraryTab) => void;
}

function Tab({
  item,
  active,
  onSelect,
  lang,
  iconOnly,
}: {
  item: NavItem;
  active: boolean;
  onSelect: (id: LibraryTab) => void;
  lang: Lang;
  iconOnly?: boolean;
}) {
  const Icon = item.icon;
  const label = tr(item.labelKey, lang);
  return (
    <button
      onClick={() => onSelect(item.id)}
      title={label}
      className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
        active
          ? 'bg-vea-accent text-white shadow-sm'
          : 'text-vea-muted hover:bg-vea-border/40 hover:text-vea-text'
      }`}
    >
      <Icon size={14} />
      {!iconOnly && <span>{label}</span>}
    </button>
  );
}

/** Horizontal content-source tab bar, mounted directly atop the content browser. */
export default function LibraryTabs({ activeTab, onSelect }: Props) {
  const { settings } = useSettings();
  const lang = settings.appLanguage;

  return (
    <div className="flex flex-shrink-0 items-center gap-1 border-b border-vea-border bg-vea-surface/40 px-3 py-2">
      <nav className="flex items-center gap-1">
        {PRIMARY.map((item) => (
          <Tab key={item.id} item={item} active={activeTab === item.id} onSelect={onSelect} lang={lang} />
        ))}
      </nav>

      <div className="flex-1" />

      <Tab
        item={{ id: 'settings', icon: FaGear, labelKey: 'nav.settings' }}
        active={activeTab === 'settings'}
        onSelect={onSelect}
        lang={lang}
        iconOnly
      />
    </div>
  );
}
