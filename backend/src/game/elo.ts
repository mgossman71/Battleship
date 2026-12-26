/** Standard Elo. K is larger for a player's first games so ratings settle quickly. */
export function expected(a: number, b: number): number {
  return 1 / (1 + Math.pow(10, (b - a) / 400));
}

export function kFactor(gamesPlayed: number): number {
  return gamesPlayed < 10 ? 40 : 24;
}

/** New ratings after a decisive game (naval battles have no draws). */
export function eloUpdate(winner: number, loser: number, kWin = 24, kLose = 24): { winner: number; loser: number } {
  const e = expected(winner, loser);
  return {
    winner: Math.round(winner + kWin * (1 - e)),
    loser: Math.round(loser - kLose * (1 - e)),
  };
}
