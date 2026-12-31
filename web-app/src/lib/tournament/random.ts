export type TournamentRandom = (() => number) & { state: number };

export function tournamentRandom(seed: number): TournamentRandom {
  const random: TournamentRandom = () => {
    let value = random.state;
    value ^= value << 13;
    value ^= value >>> 17;
    value ^= value << 5;
    random.state = value;
    return (value >>> 0) / 0x1_0000_0000;
  };
  random.state = seed || 0x9e3779b9;
  return random;
}
