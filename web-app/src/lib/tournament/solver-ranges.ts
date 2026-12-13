const rangesByTemplate: Record<string, string> = {
  nit: "77+,AJs+,KQs,AQo+",
  "tight-passive": "55+,ATs+,KJs+,QJs,AJo+,KQo",
  "calling-station": "22+,A2s+,K2s+,Q5s+,J7s+,T7s+,97s+,87s,76s,A5o+,K9o+,Q9o+,JTo",
  "loose-passive": "22+,A2s+,K2s+,Q2s+,J4s+,T6s+,96s+,85s+,75s+,64s+,A2o+,K7o+,Q8o+,J8o+,T8o+",
  "loose-aggressive": "22+,A2s+,K2s+,Q2s+,J2s+,T4s+,94s+,84s+,73s+,62s+,52s+,A2o+,K4o+,Q6o+,J7o+,T8o+,98o",
  "loose-dunce": "22+,A2s+,K2s+,Q2s+,J2s+,T2s+,92s+,82s+,72s+,62s+,52s+,42s+,32s,A2o+,K2o+,Q4o+,J6o+,T7o+,97o+,86o+",
};

export const DEFAULT_SOLVER_OPPONENT_RANGE = "22+,A2s+,K5s+,Q7s+,J8s+,T8s+,98s,87s,A7o+,KTo+,QTo+,JTo";

export function solverRangeForBot(templateId?: string) {
  const profileId = templateId?.replace(/-\d+$/, "") ?? "";
  return {
    range: rangesByTemplate[profileId] ?? DEFAULT_SOLVER_OPPONENT_RANGE,
    source: rangesByTemplate[profileId]
      ? `RiverLab neutral profile range (${profileId})`
      : "RiverLab neutral heads-up baseline range",
  };
}
