/**
 * Data models for Views, Groups, and service items.
 * "Views" = Playlists / Service rundowns.
 */

export interface ViewItem {
  id: string;
  type: 'hymn' | 'bible' | 'media' | 'message' | 'countdown' | 'background';
  label: string;
  displayName?: string;
  ref: string;
  hidden?: boolean;
  deleted?: boolean;
  deletedAt?: number;
}

export type ViewStatus = 'active' | 'archived' | 'deleted';

export type DayOfWeek = 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat';

export interface ViewSchedule {
  /** Recurring days (e.g. ['sat'] for weekly Sabbath) */
  days?: DayOfWeek[];
  /** Specific date (ISO string, e.g. "2026-03-15") */
  date?: string;
  /** Date range (ISO strings) */
  dateFrom?: string;
  dateTo?: string;
  /** Time of day (HH:MM) */
  time?: string;
}

export interface View {
  id: string;
  name: string;
  pinned: boolean;
  locked: boolean;
  status: ViewStatus;
  groupId?: string;
  items: ViewItem[];
  createdAt: string;
  deletedAt?: string;
  schedule?: ViewSchedule;
}

export interface ViewGroup {
  id: string;
  name: string;
  locked: boolean;
  createdAt: string;
}

export const DAY_LABELS: Record<DayOfWeek, string> = {
  sun: 'Sun',
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
  sat: 'Sat',
};

export const initialGroups: ViewGroup[] = [];

export const initialViews: View[] = [];
