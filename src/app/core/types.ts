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
  siteTitle?: string;
  subtitle?: string;
  about?: string;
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

export interface Round {
  id: number;
  title: string | null;
  status: 'open' | 'closed' | 'done';
  opened_at: string;
  closed_at: string | null;
  winner_igdb_id: number | null;
  spun_at: string | null;
  created_by: string | null;
}

// A game as stored in public.games / returned by the igdb-search function
export interface SearchGame {
  igdb_id: number;
  name: string;
  cover_url: string | null;
  release_year: number | null;
  platforms: string[] | null;
}

// A row of the round_tally view
export interface TallyRow extends SearchGame {
  round_id: number;
  vote_count: number;
  first_name: string | null;
  first_avatar: string | null;
  first_at: string;
}

export interface HistoryEntry {
  round: Round;
  winner: SearchGame | null;
}
