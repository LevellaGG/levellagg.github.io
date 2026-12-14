import type { SearchGame } from '../../shared/igdb-search.ts';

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

// A row of the round_tally view
export interface TallyRow extends SearchGame {
  round_id: number;
  vote_count: number;
  // credits staked on the game (0 in rounds from before the stakes)
  points: number;
  first_name: string | null;
  first_avatar: string | null;
  first_at: string;
  // the author: whoever staked on the game first
  first_user_id: string | null;
}

export interface HistoryEntry {
  round: Round;
  winner: SearchGame | null;
}
