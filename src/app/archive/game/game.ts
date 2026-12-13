export type GameStatus = 'completed' | 'in_progress' | 'dropped' | 'planned';

export interface GameLink {
  url: string;
  label?: string;
}

// One archive entry (public/data.json)
export interface Game {
  id: string;
  title: string;
  altTitles?: string;
  year: number;
  month?: number | null;
  endYear?: number | null;
  endMonth?: number | null;
  status: GameStatus;
  tags: string[];
  links: GameLink[];
  cover?: string;
  notes?: string;
  rating?: number | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface Settings {
  theme?: string;
  updatedAt?: string;
}

export interface ArchiveData {
  settings: Settings;
  games: Game[];
}

export interface ArchiveFilter {
  year: number | 'all';
  tags: ReadonlySet<string>;
  status: string;
  rec: '' | 'yes' | 'no';
  q: string;
}


// Display order of statuses; labels are the `status.<id>` translation keys
export const STATUSES: readonly GameStatus[] = ['completed', 'in_progress', 'dropped', 'planned'];

export const hasRec = (g: Game): boolean => !!g.links && g.links.length > 0;
