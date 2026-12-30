// The Aurora Cup: a three-skip championship ladder under the northern
// lights, plus the match statistics card. Each rival skip has a name, a
// strength and a voice — they call their shots, react when you steal shot
// rock, and get harder as you climb from the lantern-lit club rink to the
// champion's sheet. Pure data and helpers; main.js runs the flow, render.js
// draws the ladder, the speech bubble and the stats.

export const OPPONENTS = [
  {
    name: 'Maren Holt',
    epithet: 'the Lantern Keeper',
    difficulty: 0, // Club
    lines: {
      intro: 'Welcome to my rink. Mind the lanterns — and my guards.',
      rivalShotRock: 'That is how we sit shot rock up north.',
      playerShotRock: 'Hm. Closer than I like.',
      playerScores: 'Take the end. The night is young.',
      rivalScores: 'The lanterns favour me tonight.',
      surge: 'The aurora answers you? Interesting.',
      beaten: 'You sweep like the lights themselves. Go on, then.',
      wins: 'Come back when your broom is faster.',
    },
  },
  {
    name: 'Soren Vale',
    epithet: 'the Signal Caller',
    difficulty: 1, // Pro
    lines: {
      intro: 'I call every stone two shots ahead. Try to keep up.',
      rivalShotRock: 'Called it. Shot rock, exactly where I pointed.',
      playerShotRock: 'A lucky line. I will take it back.',
      playerScores: 'Points noted. The signal changes now.',
      rivalScores: 'As planned, down to the centimetre.',
      surge: 'Charging the aurora? Bold. Dangerous.',
      beaten: 'Out-called and out-swept. The champion awaits you.',
      wins: 'The house was mine from the first guard.',
    },
  },
  {
    name: 'Ylva Brandt',
    epithet: 'Aurora Champion',
    difficulty: 2, // Elite
    lines: {
      intro: 'Three winters unbeaten under these lights. Your move.',
      rivalShotRock: 'Shot rock. The button knows my name.',
      playerShotRock: 'Enjoy it. Champions steal it back.',
      playerScores: 'You scored on the champion. Savour it.',
      rivalScores: 'That is why the cup stays with me.',
      surge: 'The lights themselves sweep for you now.',
      beaten: 'The aurora has a new champion. Well played.',
      wins: 'The cup remains under my lights.',
    },
  },
];

/** The rival skip for a cup stage (0-based), clamped to the ladder. */
export function opponentForStage(stage) {
  return OPPONENTS[Math.min(OPPONENTS.length - 1, Math.max(0, stage))];
}

/** Fresh match statistics for the stats card. */
export function createStats() {
  return {
    stones: 0, // player stones delivered
    inHouse: 0, // of those, finishing in the house
    shotRocks: 0, // player stones finishing as shot rock
    takeouts: 0, // rival stones knocked out of play by player shots
    sweepSeconds: 0, // time spent sweeping
    surges: 0, // aurora surges triggered
    bestEnd: 0, // most points scored in one end
  };
}

/** One-line stats summary for the result screen. */
export function statsLine(stats) {
  const pct = stats.stones ? Math.round((stats.inHouse / stats.stones) * 100) : 0;
  return (
    `${stats.inHouse}/${stats.stones} stones in the house (${pct}%) · ` +
    `${stats.shotRocks} shot rocks · ${stats.takeouts} takeouts · ` +
    `${stats.surges} aurora surges`
  );
}
