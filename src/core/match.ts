import { ROUNDS_TO_WIN, type CreateMatch, type MatchState, type RoundNumber, type RoundOutcome, type Side } from '../contracts'

export const createMatch: CreateMatch = (random) => {
  let state: MatchState = { round: 1, wins: [0, 0], winner: null, rounds: [] }
  /** The present round was already played once without a winner. */
  let again = false

  return {
    state: () => state,
    add(outcome: RoundOutcome) {
      if (state.winner !== null) return state
      if (outcome.winner === null && !again) {
        again = true
        return (state = { ...state })
      }
      const side: Side = outcome.winner ?? (random() < 0.5 ? 0 : 1)
      again = false
      const wins: MatchState['wins'] = [state.wins[0], state.wins[1]]
      wins[side]++
      const won = wins[side] >= ROUNDS_TO_WIN
      state = {
        round: won ? state.round : ((state.round + 1) as RoundNumber),
        wins,
        winner: won ? side : null,
        rounds: [...state.rounds, { ...outcome, winner: side }],
      }
      return state
    },
  }
}
