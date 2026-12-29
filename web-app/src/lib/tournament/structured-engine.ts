import { Table } from "poker-ts";
import {
  botTemplates,
  defaultBotTemplate,
  type BotTemplate,
} from "@/lib/bots/templates";
import {
  chooseBotDecision,
  type BotLegalAction,
} from "@/lib/bots/policy";
import {
  emptyHeroTendencies,
  observeHeroAction,
} from "@/lib/bots/exploits";
import {
  allocateBotMix,
  type TournamentPreset,
} from "@/lib/tournament/structures";
import type {
  TournamentHandHistory,
  TournamentHistoryAction,
  TournamentStreet,
} from "@/lib/tournament/history";
import {
  assessDecision,
  DECISION_GRADER_VERSION,
  type DecisionAssessment,
  type DecisionSnapshot,
} from "@/lib/tournament/grader";
import { appendTraceStage, assertCompleteTrace, traceStage } from "@/lib/bots/trace";
import type {
  PublicCard,
  TournamentAction,
  TournamentHandResult,
  TournamentOptions,
  TournamentPotResult,
  TournamentSnapshot,
} from "@/lib/tournament/engine";
import {
  evaluateMadeHand,
  handRankingName,
} from "@/lib/tournament/hand-results";

type LiveTable = {
  id: string;
  table: InstanceType<typeof Table>;
  names: string[];
  templates: Array<BotTemplate | null>;
  entryCounts: number[];
  button: number;
  handStartChips: number;
  foldedSeats: Set<number>;
  heroDecisionStartedAt: number | null;
};

type PlayerRecord = {
  name: string;
  stack: number;
  template: BotTemplate | null;
  isHero: boolean;
  entryCount: number;
};

export type StructuredTournamentOptions = Omit<TournamentOptions,
  "startingStackBb" | "levelMinutes"> & {
  preset: TournamentPreset;
};

function cardToPublic(card: {
  rank: string;
  suit: "clubs" | "diamonds" | "hearts" | "spades";
}): PublicCard {
  return {
    rank: card.rank,
    suit: { clubs: "c", diamonds: "d", hearts: "h", spades: "s" }[card.suit],
  };
}

function xorshift(seed: number) {
  let value = seed || 0x9e3779b9;
  return () => {
    value ^= value << 13;
    value ^= value >>> 17;
    value ^= value << 5;
    return (value >>> 0) / 0x1_0000_0000;
  };
}

export function distributePotAwards(
  potAmount: number,
  winnerSeats: number[],
  buttonSeat: number,
  numSeats: number,
) {
  if (winnerSeats.length === 0) return new Map<number, number>();
  const baseAward = Math.floor(potAmount / winnerSeats.length);
  const awards = new Map(winnerSeats.map((seat) => [seat, baseAward]));
  const oddChipOrder = [...winnerSeats].sort((left, right) => {
    const leftDistance = (left - buttonSeat + numSeats) % numSeats || numSeats;
    const rightDistance = (right - buttonSeat + numSeats) % numSeats || numSeats;
    return leftDistance - rightDistance;
  });
  for (let oddChip = 0; oddChip < potAmount % winnerSeats.length; oddChip += 1) {
    const seat = oddChipOrder[oddChip];
    if (seat !== undefined) awards.set(seat, (awards.get(seat) ?? 0) + 1);
  }
  return awards;
}

export class StructuredTournamentEngine {
  readonly id: string;
  private readonly preset: TournamentPreset;
  private readonly random: () => number;
  private tables: LiveTable[] = [];
  private heroTableId: string | null;
  private heroSeat = -1;
  private bustedBots: PlayerRecord[] = [];
  private handNumber = 0;
  private level = 1;
  private levelEndsAt: number;
  private breakEndsAt: number | null = null;
  private currentNow: number;
  private lastAction: string | null = null;
  private handComplete = false;
  private activeHistories = new Map<string, TournamentHandHistory>();
  private completedHistories: TournamentHandHistory[] = [];
  private readonly heroTendencies = emptyHeroTendencies();
  private lastHandResult: TournamentHandResult | null = null;
  private status: "lobby" | "running" | "complete" = "lobby";

  constructor(options: StructuredTournamentOptions, now = Date.now()) {
    this.id = options.id ?? `tour-${crypto.randomUUID()}`;
    this.preset = options.preset;
    this.random = xorshift(options.seed ?? Date.now());
    this.currentNow = now;
    this.levelEndsAt = now + this.preset.levels[0].durationMinutes * 60_000;
    this.heroTableId = null;
    const templates = this.createTemplates(options.profileOverrides);
    this.createField(templates);
  }

  start(now = Date.now()) {
    this.status = "running";
    this.levelEndsAt = now + this.currentLevel().durationMinutes * 60_000;
    this.startNextHand(now);
    this.runBotsUntilHero(now);
  }

  act(action: TournamentAction, amount?: number, now = Date.now()) {
    const state = this.heroTable();
    if (this.status !== "running" || !state?.table.isHandInProgress()) {
      throw new Error("No active hand is available.");
    }
    if (state.table.playerToAct() !== this.heroSeat) {
      throw new Error("It is not the hero's turn.");
    }
    const requested = this.legalActions(state).find(
      (candidate) => candidate.type === action,
    );
    if (!requested) throw new Error(`${action} is not currently legal.`);
    const actionAmount = action === "fold" || action === "check" ||
      action === "call" || requested.minAmount === undefined ? undefined :
      Math.min(
        requested.maxAmount ?? requested.minAmount,
        Math.max(requested.minAmount, amount ?? requested.minAmount),
      );
    const street = state.table.roundOfBetting();
    const potBefore = this.livePot(state);
    const stackBefore = state.table.seats()[this.heroSeat]?.stack ?? 0;
    const decisionMs = state.heroDecisionStartedAt === null ? 0 :
      Math.max(0, now - state.heroDecisionStartedAt);
    const snapshot = this.captureDecisionSnapshot(state, street, potBefore, now);
    const assessment = assessDecision(snapshot, action, actionAmount);
    observeHeroAction(this.heroTendencies, snapshot, action);
    state.table.actionTaken(action, actionAmount);
    if (action === "fold") state.foldedSeats.add(this.heroSeat);
    this.recordAction(state, {
      sequence: 0,
      street,
      type: action,
      seat: this.heroSeat,
      player: "You",
      amount: actionAmount ?? (action === "call" ? requested.minAmount : undefined),
      potBefore,
      stackBefore,
      stackAfter: state.table.seats()[this.heroSeat]?.stack,
      actedAt: new Date(now).toISOString(),
      decisionMs,
      snapshot,
      assessment,
    });
    state.heroDecisionStartedAt = null;
    this.lastAction = `You ${action}${actionAmount === undefined ? "" : ` ${actionAmount}`}`;
    this.advanceUntilHero(now);
  }

  nextHand(now = Date.now()) {
    if (!this.handComplete) throw new Error("Finish the current hand first.");
    this.startNextHand(now);
    this.runBotsUntilHero(now);
  }

  snapshot(now = Date.now()): TournamentSnapshot {
    this.advanceClock(now);
    const displayState = this.displayTable();
    if (!displayState) throw new Error("Tournament has no active table.");
    const seats = displayState.table.seats() as Array<{
      totalChips: number;
      stack: number;
    } | null>;
    const holeCards = displayState.table.isHandInProgress() ?
      displayState.table.holeCards() : [];
    const currentPlayer = displayState.table.isHandInProgress() &&
      displayState.table.isBettingRoundInProgress() ?
      displayState.table.playerToAct() : null;
    const activeOnDisplay = this.activeSeats(displayState).length;
    const secondaryPlayers = this.remainingPlayers() - activeOnDisplay;
    const livePot = this.livePot(displayState);
    const chipsInPlay = this.tables.reduce(
      (tournamentTotal, state) => tournamentTotal +
        this.tableTotalChips(state),
      0,
    );
    const heroState = this.heroTable();
    const heroActive = !!heroState && heroState === displayState &&
      this.heroSeat >= 0;

    if (this.remainingPlayers() <= 1 && !displayState.table.isHandInProgress()) {
      this.status = "complete";
    }

    const players = seats.map((seat, seatIndex) => ({
      seat: seatIndex,
      name: displayState.names[seatIndex] ?? `Bot ${seatIndex + 1}`,
      isHero: displayState === heroState && seatIndex === this.heroSeat,
      templateId: displayState === heroState && seatIndex === this.heroSeat ?
        undefined : displayState.templates[seatIndex]?.id,
      botType: displayState === heroState && seatIndex === this.heroSeat ?
        undefined : displayState.templates[seatIndex]?.name,
      botSkill: displayState === heroState && seatIndex === this.heroSeat ?
        undefined : displayState.templates[seatIndex]?.skill,
      stack: seat?.stack ?? 0,
      contribution: seat ? seat.totalChips - seat.stack : 0,
      active: seat !== null && seat.totalChips > 0,
      folded: displayState.foldedSeats.has(seatIndex),
      eliminated: seat === null || seat.totalChips === 0,
      cards: ((displayState === heroState && seatIndex === this.heroSeat) ||
        this.handComplete) ? (holeCards[seatIndex] ?? []).map(cardToPublic) : null,
    }));
    const level = this.currentLevel();

    return {
      id: this.id,
      status: this.status,
      fieldSize: this.preset.fieldSize,
      remainingPlayers: this.remainingPlayers(),
      chipsInPlay,
      tableId: this.tables.length === 1 ? "final-table" : displayState.id,
      secondaryTablePlayers: secondaryPlayers,
      heroSeat: heroActive ? this.heroSeat : -1,
      buttonSeat: displayState.table.isHandInProgress() ?
        displayState.table.button() : displayState.button,
      handNumber: this.handNumber,
      level: this.level,
      levelSecondsRemaining: Math.max(0, Math.ceil(
        ((this.breakEndsAt ?? this.levelEndsAt) - now) / 1_000,
      )),
      smallBlind: level.smallBlind,
      bigBlind: level.bigBlind,
      ante: level.ante,
      board: displayState.table.isHandInProgress() ?
        displayState.table.communityCards().map(cardToPublic) : [],
      pot: livePot,
      players,
      currentPlayerSeat: currentPlayer,
      awaitingHero: heroActive && currentPlayer === this.heroSeat &&
        !this.handComplete,
      legalActions: heroActive && currentPlayer === this.heroSeat ?
        this.legalActions(displayState) : [],
      lastAction: this.lastAction,
      handComplete: this.handComplete,
      handResult: this.lastHandResult,
      handHistoryCount: this.completedHistories.length,
    };
  }

  private createTemplates(overrides?: Partial<BotTemplate["variables"]>) {
    const allocations = allocateBotMix(this.preset.botMix, this.preset.fieldSize);
    const queue = allocations.flatMap(({ templateId, count }) =>
      Array.from({ length: count }, () => templateId),
    );
    for (let index = queue.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(this.random() * (index + 1));
      [queue[index], queue[swapIndex]] = [queue[swapIndex], queue[index]];
    }
    return queue.map((id, index) => {
      const source = botTemplates.find((template) => template.id === id) ??
        defaultBotTemplate;
      return {
        ...source,
        id: `${source.id}-${index + 1}`,
        variables: { ...source.variables, ...(overrides ?? {}) },
      };
    });
  }

  private createField(templates: BotTemplate[]) {
    const players: PlayerRecord[] = [{
      name: "You",
      stack: this.preset.startingChips,
      template: null,
      isHero: true,
      entryCount: 1,
    }, ...templates.map((template, index) => ({
      name: `Bot ${index + 1}`,
      stack: this.preset.startingChips,
      template,
      isHero: false,
      entryCount: 1,
    }))];
    this.rebuildTables(players);
  }

  private rebuildTables(players: PlayerRecord[]) {
    const tableCount = Math.max(1, Math.ceil(
      players.length / this.preset.seatsPerTable,
    ));
    const groups = Array.from({ length: tableCount }, () => [] as PlayerRecord[]);
    players.forEach((player, index) => {
      groups[index % tableCount].push(player);
    });
    this.tables = groups.map((group, tableIndex) => {
      const table = new Table(this.currentLevel(), this.preset.seatsPerTable);
      group.forEach((record, seat) => table.sitDown(seat, record.stack));
      const heroSeat = group.findIndex((record) => record.isHero);
      if (heroSeat >= 0) {
        this.heroTableId = `table-${tableIndex + 1}`;
        this.heroSeat = heroSeat;
      }
      return {
        id: `table-${tableIndex + 1}`,
        table,
        names: group.map((record) => record.name),
        templates: group.map((record) => record.template),
        entryCounts: group.map((record) => record.entryCount),
        button: -1,
        handStartChips: 0,
        foldedSeats: new Set<number>(),
        heroDecisionStartedAt: null,
      };
    });
    if (!players.some((player) => player.isHero)) {
      this.heroTableId = null;
      this.heroSeat = -1;
    }
  }

  private currentLevel() {
    return this.preset.levels[Math.min(
      this.level - 1,
      this.preset.levels.length - 1,
    )];
  }

  private startNextHand(now: number) {
    this.advanceClock(now);
    if (this.breakEndsAt !== null) {
      this.handComplete = true;
      this.lastAction = "Tournament break";
      return;
    }
    this.tables.forEach((state) => this.removeBustedSeats(state));
    const reentered = this.processReentries();
    this.rebalanceIfNeeded();
    const remaining = this.remainingPlayers();
    if (remaining <= 1) {
      this.status = "complete";
      this.handComplete = true;
      return;
    }
    this.handNumber += 1;
    this.handComplete = false;
    this.lastHandResult = null;
    const blinds = this.currentLevel();
    for (const state of this.tables) {
      const active = this.activeSeats(state);
      if (active.length < 2) continue;
      state.button = this.nextButton(active, state.button);
      state.foldedSeats.clear();
      state.heroDecisionStartedAt = null;
      state.table.setForcedBets(blinds);
      state.handStartChips = this.tableChips(state).reduce(
        (total, chips) => total + chips,
        0,
      );
      state.table.startHand(state.button);
      this.beginHandHistory(state, now);
    }
    this.lastAction = reentered > 0 ?
      `Hand ${this.handNumber} started · ${reentered} bot re-entries` :
      `Hand ${this.handNumber} started across ${this.tables.length} tables`;
    this.simulateBotOnlyTables();
    if (!this.heroTable()) {
      this.handComplete = true;
      this.lastAction = `Bot-only hand ${this.handNumber} complete`;
    }
  }

  private advanceUntilHero(now: number) {
    this.advanceClock(now);
    const state = this.heroTable();
    if (state) this.resolveRoundBoundaries(state);
    this.runBotsUntilHero(now);
  }

  private captureDecisionSnapshot(
    state: LiveTable,
    street: TournamentStreet,
    potBefore: number,
    now: number,
  ): DecisionSnapshot {
    const seats = state.table.seats() as Array<{
      stack: number;
      totalChips: number;
    } | null>;
    const legalActions = this.legalActions(state);
    const history = this.activeHistories.get(state.id);
    const actionSequence = (history?.actions.length ?? 0) + 1;
    const solverActions = (history?.actions ?? []).flatMap((action) => {
      if (action.type === "deal" || action.type === "showdown" || action.seat === undefined) return [];
      const contribution = action.stackBefore !== undefined && action.stackAfter !== undefined
        ? Math.max(0, action.stackBefore - action.stackAfter)
        : action.amount ?? 0;
      return [{
        street: action.street,
        actor: action.seat === this.heroSeat ? 0 : 1,
        action: action.type === "post" ? "post" as const : action.type,
        amount: contribution,
      }];
    });
    const streetActions = solverActions.filter((action) => action.street === street);
    const streetContributions = [
      streetActions.filter((action) => action.actor === 0).reduce((total, action) => total + action.amount, 0),
      streetActions.filter((action) => action.actor === 1).reduce((total, action) => total + action.amount, 0),
    ];
    const aggressionCount = streetActions.filter((action) =>
      action.action === "bet" || action.action === "raise",
    ).length;
    const heroPosition = state.id === this.heroTableId && this.heroSeat === state.table.button()
      ? "SB"
      : "BB";
    const level = this.currentLevel();
    return {
      schemaVersion: 2,
      graderVersion: DECISION_GRADER_VERSION,
      tournamentId: this.id,
      tableId: state.id,
      handNumber: this.handNumber,
      actionSequence,
      street,
      board: state.table.communityCards().map(cardToPublic),
      heroCards: (state.table.holeCards()[this.heroSeat] ?? []).map(cardToPublic),
      heroSeat: this.heroSeat,
      buttonSeat: state.table.button(),
      heroPosition,
      smallBlind: level.smallBlind,
      bigBlind: level.bigBlind,
      ante: level.ante,
      activePlayers: state.table.numActivePlayers(),
      potBefore,
      amountToCall: legalActions.find((action) => action.type === "call")?.minAmount ?? 0,
      raisesThisStreet: Math.max(0, aggressionCount - 1),
      checkedThisStreet: streetActions.some((action) => action.action === "check"),
      actionHistory: solverActions,
      legalActions,
      players: seats.flatMap((seat, seatIndex) => {
        if (!seat || seat.totalChips <= 0) return [];
        return [{
          seat: seatIndex,
          name: state.names[seatIndex] ?? `Bot ${seatIndex + 1}`,
          isHero: seatIndex === this.heroSeat,
          stack: seat.stack,
          contribution: seat.totalChips - seat.stack,
          streetContribution: streetContributions[seatIndex === this.heroSeat ? 0 : 1] ?? 0,
          folded: state.foldedSeats.has(seatIndex),
          templateId: state.templates[seatIndex]?.id,
          botType: state.templates[seatIndex]?.name,
        }];
      }),
      startedAt: new Date(state.heroDecisionStartedAt ?? now).toISOString(),
    };
  }

  private runBotsUntilHero(now = Date.now()) {
    const state = this.heroTable();
    if (!state || !state.table.isHandInProgress() || this.handComplete) return;
    let safety = 0;
    while (state.table.isHandInProgress() && safety < 1_000) {
      safety += 1;
      this.resolveRoundBoundaries(state);
      if (this.handComplete || !state.table.isHandInProgress()) break;
      if (!state.table.isBettingRoundInProgress()) continue;
      const seat = state.table.playerToAct();
      if (seat === this.heroSeat) {
        state.heroDecisionStartedAt ??= now;
        return;
      }
      this.takeBotAction(state, seat, true);
    }
  }

  private simulateBotOnlyTables() {
    const hero = this.heroTable();
    for (const state of this.tables) {
      if (state === hero) continue;
      let safety = 0;
      while (state.table.isHandInProgress() && safety < 1_000) {
        safety += 1;
        if (state.table.isBettingRoundInProgress()) {
          this.takeBotAction(state, state.table.playerToAct(), false);
        } else if (state.table.areBettingRoundsCompleted()) {
          this.completeShowdown(state);
        } else {
          state.table.endBettingRound();
          this.recordBoardDeal(state);
        }
      }
    }
  }

  private takeBotAction(state: LiveTable, seat: number, announce: boolean) {
    const table = state.table;
    const legal = table.legalActions();
    const template = state.templates[seat] ?? defaultBotTemplate;
    const seatState = table.seats()[seat];
    const holeCards = table.holeCards()[seat] ?? [];
    const board = table.communityCards();
    const currentBets = table.seats().reduce(
      (total, player) => total + (player?.betSize ?? 0),
      0,
    );
    const biggestBet = Math.max(
      0,
      ...table.seats().map((player) => player?.betSize ?? 0),
    );
    const amountToCall = seatState ? Math.max(
      0,
      Math.min(seatState.stack, biggestBet - seatState.betSize),
    ) : 0;
    const street = table.roundOfBetting();
    const preflopRaises = (this.activeHistories.get(state.id)?.actions ?? []).filter(
      (action) => action.street === "preflop" &&
        (action.type === "bet" || action.type === "raise"),
    ).length;
    const activeStacks = this.tables.flatMap((candidate) =>
      (candidate.table.seats() as Array<{ totalChips: number } | null>)
        .flatMap((player) => player && player.totalChips > 0 ? [player.totalChips] : []),
    );
    const averageStackBb = activeStacks.reduce((sum, stack) => sum + stack, 0)
      / Math.max(1, activeStacks.length)
      / Math.max(1, this.currentLevel().bigBlind);
    const decision = chooseBotDecision({
      template,
      holeCards: holeCards.map(cardToPublic),
      board: board.map(cardToPublic),
      street,
      seat,
      buttonSeat: table.button(),
      activePlayers: table.numActivePlayers(),
      activeSeats: this.activeSeats(state),
      numSeats: table.numSeats(),
      preflopRaises,
      stack: seatState?.stack ?? 0,
      potBeforeAction: table.pots().reduce(
        (total, pot) => total + pot.size,
        0,
      ) + currentBets,
      amountToCall,
      legalActions: legal.actions as BotLegalAction[],
      minimumBet: legal.chipRange?.min ?? table.forcedBets().bigBlind,
      maximumBet: legal.chipRange?.max ?? seatState?.stack ?? 0,
      heroTendencies: this.heroTendencies,
      tournament: {
        remainingPlayers: this.remainingPlayers(),
        fieldSize: this.preset.fieldSize,
        paidPlaces: Math.max(1, Math.min(Math.floor(this.preset.fieldSize / 2), Math.ceil(this.preset.fieldSize * 0.15))),
        stackBb: (seatState?.stack ?? 0) / Math.max(1, this.currentLevel().bigBlind),
        averageStackBb,
      },
    }, this.random);
    const potBefore = this.livePot(state);
    const stackBefore = seatState?.stack ?? 0;
    if (decision.trace) {
      const seats = table.seats() as Array<{
        stack: number;
        totalChips: number;
        betSize: number;
      } | null>;
      appendTraceStage(decision.trace, traceStage(0, "raw-context", "Raw engine snapshot", {
        handNumber: this.handNumber,
        tableId: state.id,
        level: this.level,
        blinds: {
          smallBlind: this.currentLevel().smallBlind,
          bigBlind: this.currentLevel().bigBlind,
          ante: this.currentLevel().ante,
        },
        street,
        holeCards: holeCards.map(cardToPublic),
        board: board.map(cardToPublic),
        buttonSeat: table.button(),
        playerToAct: table.playerToAct(),
        activePlayers: table.numActivePlayers(),
        seats: seats.flatMap((player, playerSeat) => player ? [{
          seat: playerSeat,
          name: state.names[playerSeat],
          isHero: playerSeat === this.heroSeat,
          templateId: state.templates[playerSeat]?.id ?? null,
          stack: player.stack,
          totalChips: player.totalChips,
          streetContribution: player.betSize,
          folded: state.foldedSeats.has(playerSeat),
        }] : []),
        pots: table.pots(),
        currentBets,
        potBefore,
        legalActions: legal.actions,
        legalChipRange: legal.chipRange ? {
          min: legal.chipRange.min,
          max: legal.chipRange.max,
        } : null,
      }, {}, {}));
    }
    table.actionTaken(decision.action, decision.amount);
    const executedAmount = decision.amount ?? (decision.action === "call"
      ? amountToCall
      : null);
    const stackAfter = table.seats()[seat]?.stack ?? 0;
    const potAfter = this.livePot(state);
    if (decision.trace) {
      appendTraceStage(decision.trace, traceStage(9, "execution", "Engine execution", {
        requestedAction: decision.action,
        requestedAmount: decision.amount ?? null,
        legalActions: legal.actions,
        minimumAmount: legal.chipRange?.min ?? null,
        maximumAmount: legal.chipRange?.max ?? null,
        potBefore,
        stackBefore,
      }, {
        engineCall: `${decision.action}${decision.amount === undefined ? "" : `(${decision.amount})`}`,
        foldedSetUpdated: decision.action === "fold",
      }, {
        executedAction: decision.action,
        executedAmount,
        stackAfter,
        stackDelta: stackBefore - stackAfter,
        potAfter,
        potDelta: potAfter - potBefore,
      }));
    }
    if (decision.action === "fold") state.foldedSeats.add(seat);
    this.recordAction(state, {
      sequence: 0,
      street,
      type: decision.action,
      seat,
      player: state.names[seat],
      amount: executedAmount ?? undefined,
      potBefore,
      stackBefore,
      stackAfter,
      botRange: decision.range,
      botPostflop: decision.postflop,
      botSizing: decision.sizing,
      botExploit: decision.exploit,
      botIcm: decision.icm,
      botTrace: decision.trace,
    });
    if (announce) {
      this.lastAction = `${state.names[seat]} ${decision.action}${
        decision.amount === undefined ? "" : ` ${decision.amount}`
      } (${template.shortName})`;
    }
  }

  private resolveRoundBoundaries(state: LiveTable) {
    const isHeroTable = state.id === this.heroTableId;
    if (!state.table.isHandInProgress()) {
      if (isHeroTable) {
        this.finishUncontestedHand(state);
        this.handComplete = true;
      }
      return;
    }
    if (state.table.isBettingRoundInProgress()) return;
    if (state.table.areBettingRoundsCompleted()) {
      this.completeShowdown(state);
      if (isHeroTable) {
        this.handComplete = true;
        this.lastAction = this.lastHandResult?.reason === "folded"
          ? `${this.lastHandResult.winners.map((winner) => winner.name).join(" and ")} ${this.lastHandResult.winners.length > 1 ? "win" : this.lastHandResult.winners[0]?.name === "You" ? "win" : "wins"} the pot`
          : "Showdown complete";
        this.simulateBotOnlyTables();
      }
      return;
    }
    state.table.endBettingRound();
    this.recordBoardDeal(state);
  }

  private completeShowdown(state: LiveTable) {
    const pots = state.table.pots().map((pot) => ({
      size: pot.size,
      eligiblePlayers: [...pot.eligiblePlayers],
    }));
    const beforeShowdown = (state.table.seats() as Array<{
      totalChips: number;
    } | null>).map((seat) => seat?.totalChips ?? 0);
    const finalBoard = state.table.communityCards().map(cardToPublic);
    state.table.showdown();
    const winners = state.table.winners();
    state.table = this.reconcileShowdown(
      state.table,
      state.handStartChips,
      pots,
    );
    this.finishHandHistory(state, beforeShowdown, pots, winners, finalBoard);
    this.removeBustedSeats(state);
  }

  history() {
    return structuredClone(this.completedHistories);
  }

  latestHeroDecision() {
    const histories = [
      ...this.activeHistories.values(),
      ...this.completedHistories.slice().reverse(),
    ];
    for (const history of histories.slice().reverse()) {
      const action = history.actions.findLast((candidate) =>
        candidate.player === "You" && candidate.snapshot && candidate.assessment,
      );
      if (action?.snapshot && action.assessment) {
        return structuredClone({
          historyId: history.id,
          sequence: action.sequence,
          snapshot: action.snapshot,
          assessment: action.assessment,
          action: action.type as TournamentAction,
          amount: action.amount,
        });
      }
    }
    return null;
  }

  updateHeroDecisionAssessment(
    historyId: string,
    sequence: number,
    assessment: DecisionAssessment,
  ) {
    const histories = [
      ...this.activeHistories.values(),
      ...this.completedHistories,
    ];
    const history = histories.find((candidate) => candidate.id === historyId);
    const action = history?.actions.find((candidate) =>
      candidate.player === "You" && candidate.sequence === sequence,
    );
    if (!action?.snapshot) return false;
    action.assessment = structuredClone(assessment);
    return true;
  }

  private beginHandHistory(state: LiveTable, now: number) {
    const seats = state.table.seats() as Array<{
      stack: number;
      totalChips: number;
    } | null>;
    const holeCards = state.table.holeCards();
    const history: TournamentHandHistory = {
      id: `${this.id}-${this.handNumber}-${state.id}`,
      tournamentId: this.id,
      tableId: state.id,
      handNumber: this.handNumber,
      level: this.level,
      buttonSeat: state.button,
      smallBlind: this.currentLevel().smallBlind,
      bigBlind: this.currentLevel().bigBlind,
      ante: this.currentLevel().ante,
      startedAt: new Date(now).toISOString(),
      players: seats.flatMap((seat, seatIndex) => {
        if (!seat || seat.totalChips <= 0) return [];
        return [{
          seat: seatIndex,
          name: state.names[seatIndex] ?? `Bot ${seatIndex + 1}`,
          isHero: state.id === this.heroTableId && seatIndex === this.heroSeat,
          templateId: state.templates[seatIndex]?.id,
          botType: state.templates[seatIndex]?.name,
          startingStack: state.handStartChips > 0 ?
            seat.totalChips : seat.stack,
          holeCards: (holeCards[seatIndex] ?? []).map(cardToPublic),
          entryNumber: state.entryCounts[seatIndex] ?? 1,
        }];
      }),
      actions: [],
      finalBoard: [],
      winners: [],
    };
    seats.forEach((seat, seatIndex) => {
      if (!seat) return;
      const posted = seat.totalChips - seat.stack;
      if (posted <= 0) return;
      this.appendHistoryAction(history, {
        sequence: 0,
        street: "preflop",
        type: "post",
        seat: seatIndex,
        player: state.names[seatIndex],
        amount: posted,
        potBefore: 0,
        stackBefore: seat.totalChips,
        stackAfter: seat.stack,
      });
    });
    this.activeHistories.set(state.id, history);
  }

  private recordAction(
    state: LiveTable,
    action: TournamentHistoryAction,
  ) {
    const history = this.activeHistories.get(state.id);
    if (history) this.appendHistoryAction(history, action);
  }

  private appendBotOutcomeTraces(
    history: TournamentHandHistory,
    state: LiveTable,
    reason: "showdown" | "folded",
  ) {
    history.actions.forEach((action) => {
      if (!action.botTrace || action.seat === undefined) return;
      const nextResponse = history.actions.find((candidate) =>
        candidate.sequence > action.sequence &&
        candidate.type !== "deal" &&
        candidate.type !== "post" &&
        candidate.type !== "showdown",
      );
      const player = history.players.find((candidate) => candidate.seat === action.seat);
      const winner = history.winners.find((candidate) => candidate.seat === action.seat);
      const startingStack = player?.startingStack ?? action.stackBefore ?? 0;
      const endingStack = player?.endingStack ?? state.table.seats()[action.seat]?.totalChips ?? 0;
      appendTraceStage(action.botTrace, traceStage(10, "outcome", "Completed hand outcome", {
        decisionStreet: action.street,
        decisionAction: action.type,
        decisionAmount: action.amount ?? null,
        startingStack,
        nextResponsePlayer: nextResponse?.player ?? null,
        nextResponseStreet: nextResponse?.street ?? null,
        nextResponseAction: nextResponse?.type ?? null,
        nextResponseAmount: nextResponse?.amount ?? null,
      }, {
        completionReason: reason,
        playerFolded: state.foldedSeats.has(action.seat),
        finalBoard: history.finalBoard.map((card) => `${card.rank}${card.suit}`),
      }, {
        endingStack,
        netChipChange: endingStack - startingStack,
        wonHand: winner !== undefined,
        amountWon: winner?.amountWon ?? 0,
        totalPot: history.totalPot ?? 0,
        winnerSeats: history.winners.map((candidate) => candidate.seat),
      }));
      assertCompleteTrace(action.botTrace);
    });
  }

  private recordBoardDeal(state: LiveTable) {
    const history = this.activeHistories.get(state.id);
    if (!history) return;
    const board = state.table.communityCards().map(cardToPublic);
    if (board.length <= history.finalBoard.length) return;
    const street = state.table.roundOfBetting();
    history.finalBoard = board;
    this.appendHistoryAction(history, {
      sequence: 0,
      street,
      type: "deal",
      board,
    });
  }

  private finishHandHistory(
    state: LiveTable,
    beforeShowdown: number[],
    pots: Array<{ size: number; eligiblePlayers: number[] }>,
    winnerGroups: ReturnType<InstanceType<typeof Table>["winners"]>,
    finalBoard: PublicCard[],
  ) {
    const history = this.activeHistories.get(state.id);
    if (!history) return;
    const finalSeats = (state.table.seats() as Array<{
      totalChips: number;
    } | null>);
    history.completedAt = new Date(this.currentNow).toISOString();
    history.finalBoard = finalBoard;
    history.players = history.players.map((player) => ({
      ...player,
      endingStack: finalSeats[player.seat]?.totalChips ?? 0,
    }));
    const showdownWinners = winnerGroups.flat();
    const showdownWinnerSeats = showdownWinners.map((winner) => winner[0]);
    const rankingBySeat = new Map(showdownWinners.map((winner) => [
      winner[0],
      handRankingName(winner[1].ranking),
    ]));
    const fallbackWinner = history.players.find((player) =>
      !state.foldedSeats.has(player.seat) && finalSeats[player.seat],
    );
    const winningSeats = new Set(
      showdownWinnerSeats.length > 0 ? showdownWinnerSeats :
        fallbackWinner ? [fallbackWinner.seat] : [],
    );
    const potResults = this.potResults(state, pots, winnerGroups);
    history.potResults = potResults.map((pot) => ({
      ...pot,
      winners: pot.winners.map((winner) => ({
        ...winner,
        handName: winner.handName ?? undefined,
      })),
    }));
    history.winners = [...winningSeats].map((seat) => ({
      seat,
      name: state.names[seat] ?? `Bot ${seat + 1}`,
      amountWon: Math.max(0,
        (finalSeats[seat]?.totalChips ?? 0) - (beforeShowdown[seat] ?? 0),
      ),
      handName: rankingBySeat.get(seat),
    })).filter((winner) => winner.amountWon > 0 || showdownWinnerSeats.length === 0);
    history.totalPot = history.winners.reduce(
      (total, winner) => total + winner.amountWon,
      0,
    );
    this.appendBotOutcomeTraces(history, state, showdownWinnerSeats.length > 0 ? "showdown" : "folded");
    if (showdownWinnerSeats.length > 0) {
      this.appendHistoryAction(history, {
        sequence: 0,
        street: "river",
        type: "showdown",
        board: history.finalBoard,
      });
    }
    this.completedHistories.push(history);
    this.activeHistories.delete(state.id);
    if (state.id === this.heroTableId) {
      const rankingBySeat = new Map(
        winnerGroups.flat().map((winner) => [
          winner[0],
          handRankingName(winner[1].ranking),
        ]),
      );
      this.lastHandResult = {
        handNumber: this.handNumber,
        reason: showdownWinnerSeats.length > 0 ? "showdown" : "folded",
        board: history.finalBoard,
        pots: potResults,
        winners: history.winners.map((winner) => ({
          ...winner,
          handName: rankingBySeat.get(winner.seat) ?? null,
        })),
        players: history.players.map((player) => ({
          seat: player.seat,
          name: player.name,
          isHero: player.isHero,
          folded: state.foldedSeats.has(player.seat),
          winner: winningSeats.has(player.seat),
          holeCards: player.holeCards ?? [],
          handName: state.foldedSeats.has(player.seat)
            ? null
            : evaluateMadeHand(player.holeCards ?? [], history.finalBoard),
        })),
      };
    }
  }

  private finishUncontestedHand(state: LiveTable) {
    const history = this.activeHistories.get(state.id);
    if (!history || state.id !== this.heroTableId) return;
    const winner = history.players.find((player) =>
      !state.foldedSeats.has(player.seat),
    );
    if (!winner) return;
    history.completedAt = new Date(this.currentNow).toISOString();
    history.finalBoard = state.table.communityCards().map(cardToPublic);
    history.winners = [{
      seat: winner.seat,
      name: winner.name,
      amountWon: 0,
    }];
    history.totalPot = 0;
    history.players = history.players.map((player) => ({
      ...player,
      endingStack: state.table.seats()[player.seat]?.totalChips ?? 0,
    }));
    this.appendBotOutcomeTraces(history, state, "folded");
    this.completedHistories.push(history);
    this.activeHistories.delete(state.id);
    this.lastHandResult = {
      handNumber: this.handNumber,
      reason: "folded",
      board: history.finalBoard,
      pots: [{
        index: 0,
        label: "Main pot",
        amount: history.totalPot ?? 0,
        winners: [{
          seat: winner.seat,
          name: winner.name,
          amountWon: history.totalPot ?? 0,
          handName: null,
        }],
      }],
      winners: [{
        seat: winner.seat,
        name: winner.name,
        handName: null,
      }],
      players: history.players.map((player) => ({
        seat: player.seat,
        name: player.name,
        isHero: player.isHero,
        folded: state.foldedSeats.has(player.seat),
        winner: player.seat === winner.seat,
        holeCards: player.holeCards ?? [],
        handName: null,
      })),
    };
  }

  private potResults(
    state: LiveTable,
    pots: Array<{ size: number; eligiblePlayers: number[] }>,
    winnerGroups: ReturnType<InstanceType<typeof Table>["winners"]>,
  ): TournamentPotResult[] {
    return pots.map((pot, index) => {
      const winners = winnerGroups[index] ?? [];
      const awards = distributePotAwards(
        pot.size,
        winners.map((winner) => winner[0]),
        state.button,
        state.table.numSeats(),
      );
      return {
        index,
        label: index === 0 ? "Main pot" : `Side pot ${index}`,
        amount: pot.size,
        winners: winners.map((winner) => ({
          seat: winner[0],
          name: state.names[winner[0]] ?? `Bot ${winner[0] + 1}`,
          amountWon: awards.get(winner[0]) ?? 0,
          handName: handRankingName(winner[1].ranking),
        })),
      };
    });
  }

  private appendHistoryAction(
    history: TournamentHandHistory,
    action: TournamentHistoryAction,
  ) {
    history.actions.push({
      ...action,
      sequence: history.actions.length + 1,
    });
  }

  private legalActions(state: LiveTable) {
    if (!state.table.isHandInProgress() ||
      !state.table.isBettingRoundInProgress()) return [];
    const legal = state.table.legalActions();
    const seats = state.table.seats() as Array<{
      stack: number;
      betSize: number;
    } | null>;
    const hero = seats[this.heroSeat];
    const stack = hero?.stack ?? 0;
    const amountToCall = hero ? Math.max(0,
      Math.max(...seats.map((seat) => seat?.betSize ?? 0)) - hero.betSize,
    ) : 0;
    return legal.actions
      .filter((type: TournamentAction) => stack > 0 ||
        type === "check" || type === "call")
      .map((type: TournamentAction) => ({
        type,
        minAmount: type === "call" ? Math.min(stack, amountToCall) :
          type === "bet" || type === "raise" ? legal.chipRange?.min : undefined,
        maxAmount: type === "call" ? Math.min(stack, amountToCall) :
          type === "bet" || type === "raise" ? legal.chipRange?.max : undefined,
      }));
  }

  private rebalanceIfNeeded() {
    const records = this.tables.flatMap((state) =>
      this.activeRecords(state),
    );
    const idealCount = Math.max(1, Math.ceil(
      records.length / this.preset.seatsPerTable,
    ));
    const sizes = this.tables.map((state) => this.activeSeats(state).length);
    const imbalance = Math.max(...sizes, 0) - Math.min(...sizes, Infinity);
    if (this.tables.length !== idealCount ||
      (records.length > this.preset.seatsPerTable && imbalance > 1)) {
      this.rebuildTables(records);
    }
  }

  private activeRecords(state: LiveTable): PlayerRecord[] {
    return (state.table.seats() as Array<{ totalChips: number } | null>)
      .map((seat, index) => ({
        name: state.names[index] ?? `Bot ${index + 1}`,
        stack: seat?.totalChips ?? 0,
        template: state.templates[index],
        isHero: state.id === this.heroTableId && index === this.heroSeat,
        entryCount: state.entryCounts[index] ?? 1,
      }))
      .filter((record) => record.stack > 0);
  }

  private reconcileShowdown(
    table: InstanceType<typeof Table>,
    expectedChips: number,
    pots: Array<{ size: number; eligiblePlayers: number[] }>,
  ) {
    const stacks = (table.seats() as Array<{ totalChips: number } | null>)
      .map((seat) => seat?.totalChips ?? 0);
    const actual = stacks.reduce((total, stack) => total + stack, 0);
    const missing = expectedChips - actual;
    if (missing < 0) throw new Error(`Showdown created ${-missing} chips.`);
    if (missing > 0) {
      const winnerGroups = table.winners();
      const recipients: Array<{ seat: number; weight: number }> = [];
      pots.forEach((pot, index) => {
        const winners = winnerGroups[index]?.map((winner) => winner[0]) ?? [];
        const resolved = winners.length > 0 ? winners : pot.eligiblePlayers.slice(0, 1);
        resolved.forEach((seat) => recipients.push({
          seat,
          weight: pot.size / Math.max(1, resolved.length),
        }));
      });
      const totalWeight = recipients.reduce(
        (total, recipient) => total + recipient.weight,
        0,
      );
      const fallback = stacks.findIndex((stack) => stack > 0);
      if (recipients.length === 0 || totalWeight === 0) {
        if (fallback < 0) throw new Error("No showdown recipient.");
        stacks[fallback] += missing;
      } else {
        let distributed = 0;
        recipients.forEach((recipient, index) => {
          const share = index === recipients.length - 1 ?
            missing - distributed :
            Math.floor(missing * recipient.weight / totalWeight);
          stacks[recipient.seat] += share;
          distributed += share;
        });
      }
    }
    const rebuilt = new Table(table.forcedBets(), table.numSeats());
    stacks.forEach((stack, seat) => {
      if (stack > 0) rebuilt.sitDown(seat, stack);
    });
    return rebuilt;
  }

  private advanceClock(now: number) {
    this.currentNow = now;
    if (this.breakEndsAt !== null) {
      if (now < this.breakEndsAt) return;
      const nextLevel = Math.min(this.level + 1, this.preset.levels.length);
      this.level = nextLevel;
      this.levelEndsAt = this.breakEndsAt +
        this.currentLevel().durationMinutes * 60_000;
      this.breakEndsAt = null;
    }
    while (now >= this.levelEndsAt && this.level < this.preset.levels.length) {
      const durationBreak = this.preset.breaks.find(
        (eventBreak) => eventBreak.afterLevel === this.level,
      );
      if (durationBreak) {
        this.breakEndsAt = this.levelEndsAt + durationBreak.durationMinutes * 60_000;
        if (now < this.breakEndsAt) return;
        this.level += 1;
        this.levelEndsAt = this.breakEndsAt +
          this.currentLevel().durationMinutes * 60_000;
        this.breakEndsAt = null;
        continue;
      }
      this.level += 1;
      this.levelEndsAt += this.currentLevel().durationMinutes * 60_000;
    }
  }

  private nextButton(active: number[], button: number) {
    let next = (button + 1) % this.preset.seatsPerTable;
    while (!active.includes(next)) {
      next = (next + 1) % this.preset.seatsPerTable;
    }
    return next;
  }

  private activeSeats(state: LiveTable) {
    return (state.table.seats() as Array<{ totalChips: number } | null>)
      .map((seat, index) => seat && seat.totalChips > 0 ? index : -1)
      .filter((seat) => seat >= 0);
  }

  private removeBustedSeats(state: LiveTable) {
    if (state.table.isHandInProgress()) return;
    (state.table.seats() as Array<{ totalChips: number } | null>)
      .forEach((seat, index) => {
        if (seat === null || seat.totalChips > 0) return;
        const template = state.templates[index] ?? null;
        const isHero = state.id === this.heroTableId && index === this.heroSeat;
        if (!isHero && template) {
          this.bustedBots.push({
            name: state.names[index],
            stack: 0,
            template,
            isHero: false,
            entryCount: state.entryCounts[index] ?? 1,
          });
        }
        state.table.standUp(index);
      });
  }

  private processReentries() {
    if (!this.preset.reentry.enabled || this.bustedBots.length === 0) {
      return 0;
    }
    const cutoff = this.preset.reentry.allowedThroughLevel ?? 0;
    if (this.level > cutoff) {
      this.bustedBots = [];
      return 0;
    }
    const reentries = this.bustedBots.filter((record) => {
      const limit = this.preset.reentry.limit;
      if (limit !== "unlimited" && record.entryCount >= limit) return false;
      return this.random() < (record.template?.reentryChance ?? 0.4);
    }).map((record) => ({
      ...record,
      stack: this.preset.startingChips,
      entryCount: record.entryCount + 1,
    }));
    this.bustedBots = [];
    if (reentries.length > 0) {
      this.rebuildTables([
        ...this.tables.flatMap((state) => this.activeRecords(state)),
        ...reentries,
      ]);
    }
    return reentries.length;
  }

  private tableChips(state: LiveTable) {
    return (state.table.seats() as Array<{ totalChips: number } | null>)
      .map((seat) => seat?.totalChips ?? 0);
  }

  private tableTotalChips(state: LiveTable) {
    if (!state.table.isHandInProgress()) {
      return this.tableChips(state).reduce((total, chips) => total + chips, 0);
    }
    const availableStacks = (state.table.seats() as Array<{ stack: number } | null>)
      .reduce((total, seat) => total + (seat?.stack ?? 0), 0);
    return availableStacks + this.livePot(state);
  }

  private livePot(state: LiveTable) {
    if (!state.table.isHandInProgress()) return 0;
    const collected = state.table.pots().reduce(
      (total, pot) => total + pot.size,
      0,
    );
    const contributions = (state.table.seats() as Array<{
      totalChips: number;
      stack: number;
    } | null>).reduce(
      (total, seat) => total + (seat ? seat.totalChips - seat.stack : 0),
      0,
    );
    const available = (state.table.seats() as Array<{ stack: number } | null>)
      .reduce((total, seat) => total + (seat?.stack ?? 0), 0);
    return collected + contributions + Math.max(
      0,
      state.handStartChips - available - collected - contributions,
    );
  }

  private remainingPlayers() {
    return this.tables.reduce(
      (total, state) => total + this.activeSeats(state).length,
      0,
    );
  }

  private heroTable() {
    const state = this.tables.find((candidate) => candidate.id === this.heroTableId);
    if (!state || this.heroSeat < 0) return null;
    if (state.table.isHandInProgress()) return state;
    const seat = state.table.seats()[this.heroSeat];
    return seat && seat.totalChips > 0 ? state : null;
  }

  private displayTable() {
    return this.heroTable() ?? this.tables.find(
      (state) => this.activeSeats(state).length > 0,
    ) ?? this.tables[0] ?? null;
  }
}
