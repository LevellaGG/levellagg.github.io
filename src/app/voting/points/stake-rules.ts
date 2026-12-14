// Pure stake rules (no DOM or network). The database checks the same in place_stake(); these only keep the form honest.

// The first stake on a game is at least this many credits; a raise can be any amount.
export const MIN_STAKE = 3000;

// "10 000" -> 10000; anything that is not a whole number -> NaN
export function parseAmount(value: unknown): number {
  const s = String(value ?? '').replace(/\s+/g, '');
  return /^\d+$/.test(s) ? Number(s) : NaN;
}

// The error code place_stake() would answer with, or null. `current`: the viewer's stake on the game so far.
export function amountProblem(amount: number, ctx: { credits: number; current: number }): string | null {
  if (!Number.isInteger(amount) || amount <= 0) return 'bad_amount';
  if (ctx.current + amount < MIN_STAKE) return 'stake_too_small';
  if (amount > ctx.credits) return 'not_enough_credits';
  return null;
}

// What the amount field starts with
export function defaultAmount(credits: number, current: number): number {
  if (!current) return MIN_STAKE;
  return credits > 0 ? Math.min(1000, credits) : 1000;
}

// The one-click amounts of the stake card: the usual sizes the balance allows, then everything.
// A first stake starts at the minimum; a raise also offers 1000.
export function quickAmounts(credits: number, current: number): { amount: number; all: boolean }[] {
  const sizes = current ? [1000, 3000, 5000, 10000] : [MIN_STAKE, 5000, 10000];
  const out = sizes.filter(n => n < credits).map(amount => ({ amount, all: false }));
  if (credits > 0 && (current || credits >= MIN_STAKE)) out.push({ amount: credits, all: true });
  return out;
}

export type StakeActionKind = 'rejected' | 'mine' | 'other' | 'chosen' | 'choose';

// The button of a game in the search or the round list: choose it for the stake card.
// One game per viewer per round, so a stake elsewhere locks the others.
export function stakeAction(
  igdbId: number, ctx: { rejectedIds?: number[]; myVote?: number | null; chosen?: number | null },
): { kind: StakeActionKind; labelKey: string; disabled: boolean } {
  if ((ctx.rejectedIds || []).includes(igdbId)) return { kind: 'rejected', labelKey: 'voting.action.rejected', disabled: true };
  if (ctx.myVote === igdbId) return { kind: 'mine', labelKey: 'voting.action.mine', disabled: true };
  if (ctx.myVote != null) return { kind: 'other', labelKey: 'voting.action.other', disabled: true };
  if (ctx.chosen === igdbId) return { kind: 'chosen', labelKey: 'voting.action.chosen', disabled: true };
  return { kind: 'choose', labelKey: 'voting.action.choose', disabled: false };
}
