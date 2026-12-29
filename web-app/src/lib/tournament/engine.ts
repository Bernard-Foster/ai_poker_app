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
  type HeroActionObservation,
} from "@/lib/bots/exploits";
import {
  evaluateMadeHand,
  handRankingName,
} from "@/lib/tournament/hand-results";

export type TournamentAction = "fold" | "check" | "call" | "bet" | "raise";

export type PublicCard = {
  rank: string;
  suit: string;
};

type BlindLevel = {
  smallBlind: number;
  bigBlind: number;
  ante: number;
};

export type TournamentPlayer = {
  seat: number;
  name: string;
  isHero: boolean;
  templateId?: string;
  botType?: string;
  botSkill?: BotTemplate["skill"];
  stack: number;
  contribution: number;
  active: boolean;
  folded: boolean;
  eliminated: boolean;
  cards: PublicCard[] | null;
};

export type TournamentPotResult = {
  index: number;
  label: string;
  amount: number;
  winners: Array<{
    seat: number;
    name: string;
    amountWon: number;
    handName: string | null;
  }>;
};

export type TournamentHandResult = {
  handNumber: number;
  reason: "showdown" | "folded";
  board: PublicCard[];
  pots: TournamentPotResult[];
  winners: Array<{
    seat: number;
    name: string;
    amountWon?: number;
    handName: string | null;
  }>;
  players: Array<{
    seat: number;
    name: string;
    isHero: boolean;
    folded: boolean;
    winner: boolean;
    holeCards: PublicCard[];
    handName: string | null;
  }>;
};

export type TournamentSnapshot = {
  id: string;
  status: "lobby" | "running" | "complete";
  fieldSize: number;
  remainingPlayers: number;
  chipsInPlay: number;
  tableId: string;
  secondaryTablePlayers: number;
  heroSeat: number;
  buttonSeat: number;
  handNumber: number;
  level: number;
  levelSecondsRemaining: number;
  smallBlind: number;
  bigBlind: number;
  ante: number;
  board: PublicCard[];
  pot: number;
  players: TournamentPlayer[];
  currentPlayerSeat: number | null;
  awaitingHero: boolean;
  legalActions: Array<{
    type: TournamentAction;
    minAmount?: number;
    maxAmount?: number;
  }>;
  lastAction: string | null;
  handComplete: boolean;
  handResult: TournamentHandResult | null;
  handHistoryCount?: number;
};

export type TournamentOptions = {
  id?: string;
  seed?: number;
  startingStackBb: number;
  levelMinutes: number;
  templateId: string;
  profileOverrides?: Partial<BotTemplate["variables"]>;
};

const BLIND_LEVELS: BlindLevel[] = [
  { smallBlind: 25, bigBlind: 50, ante: 0 },
  { smallBlind: 50, bigBlind: 100, ante: 10 },
  { smallBlind: 75, bigBlind: 150, ante: 15 },
  { smallBlind: 100, bigBlind: 200, ante: 25 },
  { smallBlind: 150, bigBlind: 300, ante: 30 },
  { smallBlind: 200, bigBlind: 400, ante: 50 },
  { smallBlind: 300, bigBlind: 600, ante: 75 },
];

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

export class TournamentEngine {
  readonly id: string;
  private table: InstanceType<typeof Table>;
  private secondaryTable: InstanceType<typeof Table> | null;
  private readonly random: () => number;
  private heroSeat = 0;
  private playerNames: string[];
  private secondaryNames: string[];
  private templates: Array<BotTemplate | null>;
  private secondaryTemplates: Array<BotTemplate | null>;
  private handNumber = 0;
  private primaryHandStartChips = 0;
  private level = 1;
  private levelEndsAt: number;
  private lastAction: string | null = null;
  private handComplete = false;
  private button = 0;
  private secondaryButton = 0;
  private mergedIntoFinalTable = false;
  private foldedSeats = new Set<number>();
  private lastHandResult: TournamentHandResult | null = null;
  private readonly heroTendencies = emptyHeroTendencies();
  private heroPreflopAggressor = false;
  private heroActedOnFlop = false;
  private readonly startingStack: number;
  private readonly levelMilliseconds: number;
  private status: "lobby" | "running" | "complete" = "lobby";

  constructor(options: TournamentOptions, now = Date.now()) {
    this.id = options.id ?? `tour-${crypto.randomUUID()}`;
    this.random = xorshift(options.seed ?? Date.now());
    this.startingStack = BLIND_LEVELS[0].bigBlind * options.startingStackBb;
    this.levelMilliseconds = options.levelMinutes * 60_000;
    this.levelEndsAt = now + this.levelMilliseconds;
    const selected =
      botTemplates.find((template) => template.id === options.templateId) ??
      defaultBotTemplate;
    const fieldTemplates = this.createMixedFieldTemplates(selected, options.profileOverrides);
    this.templates = [null, ...fieldTemplates.slice(0, 11)];
    this.playerNames = [
      "You",
      "RiverRose",
      "ChipTheory",
      "NightShift",
      "Maverick",
      "SeatSeven",
      "FoldEquity",
      "StackFox",
      "BlindSteal",
      "TurnPilot",
      "RangeRider",
      "TheLimp",
    ];
    this.secondaryTemplates = fieldTemplates.slice(11, 23);
    this.secondaryNames = [
      "OakStreet",
      "StackTheory",
      "ButtonBoss",
      "CBetKid",
      "ShowdownSam",
      "PotPressure",
      "DeepStack",
      "RiverRat",
      "AceHunter",
      "FlopDoctor",
      "RangeFinder",
      "TableTalk",
    ];
    this.table = this.createTable();
    this.secondaryTable = this.createTable();
  }

  private createTable() {
    const blinds = this.currentBlinds();
    const table = new Table(blinds, 12);
    for (let seat = 0; seat < 12; seat += 1) {
      table.sitDown(seat, this.startingStack);
    }
    return table;
  }

  private createMixedFieldTemplates(
    selected: BotTemplate,
    overrides?: Partial<BotTemplate["variables"]>,
  ): BotTemplate[] {
    const sequence = [
      "nit",
      "tight-passive",
      "calling-station",
      "loose-passive",
      "loose-aggressive",
      "loose-dunce",
    ];
    const weightedSequence = [selected.id, selected.id, ...sequence];

    return Array.from({ length: 23 }, (_, index) => {
      const sourceId = weightedSequence[index % weightedSequence.length];
      const source = botTemplates.find((template) => template.id === sourceId) ?? selected;
      return {
        ...source,
        id: `${source.id}-${index + 1}`,
        variables: {
          ...source.variables,
          ...(source.id === selected.id ? overrides : {}),
        },
      };
    });
  }

  private currentBlinds(): BlindLevel {
    return BLIND_LEVELS[Math.min(this.level - 1, BLIND_LEVELS.length - 1)];
  }

  start(now = Date.now()) {
    this.status = "running";
    this.levelEndsAt = now + this.levelMilliseconds;
    this.startNextHand(now);
    this.runBotsUntilHero();
  }

  act(action: TournamentAction, amount?: number, now = Date.now()) {
    if (this.status !== "running" || !this.table.isHandInProgress()) {
      throw new Error("No active hand is available.");
    }
    if (this.table.playerToAct() !== this.heroSeat) {
      throw new Error("It is not the hero's turn.");
    }

    const legal = this.legalActions();
    const requested = legal.find(
      (candidate: TournamentSnapshot["legalActions"][number]) => candidate.type === action,
    );
    if (!requested) throw new Error(`${action} is not currently legal.`);
    const actionAmount = action === "fold" || action === "check" ||
      action === "call" || requested.minAmount === undefined
        ? undefined
        : Math.min(
            requested.maxAmount ?? requested.minAmount,
            Math.max(requested.minAmount, amount ?? requested.minAmount),
          );

    const street = this.table.roundOfBetting();
    const heroHistory: HeroActionObservation["actionHistory"] = [];
    if (this.heroPreflopAggressor) {
      heroHistory.push({ street: "preflop", actor: 0, action: "raise", amount: 0 });
    }
    if (street === "flop" && this.heroActedOnFlop) {
      heroHistory.push({ street: "flop", actor: 0, action: "check", amount: 0 });
    }
    observeHeroAction(this.heroTendencies, {
      street,
      amountToCall: requested.minAmount ?? 0,
      heroPosition: this.heroSeat === this.table.button() ? "button" : "non-button",
      actionHistory: heroHistory,
    }, action);
    if (street === "preflop" && (action === "bet" || action === "raise")) {
      this.heroPreflopAggressor = true;
    }
    if (street === "flop") this.heroActedOnFlop = true;
    this.table.actionTaken(action, actionAmount);
    if (action === "fold") this.foldedSeats.add(this.heroSeat);
    this.lastAction = `You ${action}${actionAmount === undefined ? "" : ` ${actionAmount}`}`;
    this.advanceUntilHero(now);
  }

  nextHand(now = Date.now()) {
    if (!this.handComplete) throw new Error("Finish the current hand first.");
    this.startNextHand(now);
    this.runBotsUntilHero();
  }

  snapshot(now = Date.now()): TournamentSnapshot {
    this.advanceClock(now);
    const seats = this.table.seats() as Array<{
      totalChips: number;
      stack: number;
      betSize: number;
    } | null>;
    const holeCards = this.table.isHandInProgress() ? this.table.holeCards() : [];
    const currentPlayer = this.table.isHandInProgress() && this.table.isBettingRoundInProgress()
      ? this.table.playerToAct()
      : null;
    const blinds = this.currentBlinds();
    const activeHeroTable = seats.filter((seat) => seat !== null && seat.totalChips > 0).length;
    const secondaryPlayers = this.secondaryActiveSeats().length;
    const remainingPlayers = activeHeroTable + secondaryPlayers;
    const collectedPot = this.table.isHandInProgress()
      ? this.table.pots().reduce(
          (total: number, pot: { size: number; eligiblePlayers: number[] }) =>
            total + pot.size,
          0,
        )
      : 0;
    const currentContributions = seats.reduce(
      (total, seat) => total + (seat ? seat.totalChips - seat.stack : 0),
      0,
    );
    const visibleCommitted = collectedPot + currentContributions;
    const availableStacks = seats.reduce((total, seat) => total + (seat?.stack ?? 0), 0);
    const hiddenCommitment = this.table.isHandInProgress()
      ? Math.max(0, this.primaryHandStartChips - availableStacks - visibleCommitted)
      : 0;
    const livePot = visibleCommitted + hiddenCommitment;
    const primaryChips = this.table.isHandInProgress()
      ? availableStacks + livePot
      : seats.reduce((total, seat) => total + (seat?.totalChips ?? 0), 0);
    const chipsInPlay = primaryChips
      + (this.secondaryTable?.seats() ?? []).reduce(
        (total: number, seat: { totalChips: number } | null) => total + (seat?.totalChips ?? 0),
        0,
      );

    if (remainingPlayers <= 1 && !this.table.isHandInProgress()) this.status = "complete";

    const players: TournamentPlayer[] = seats.map((seat, seatIndex) => ({
      seat: seatIndex,
      name: this.playerNames[seatIndex],
      isHero: seatIndex === this.heroSeat,
      templateId: seatIndex === this.heroSeat ? undefined : this.templates[seatIndex]?.id,
      botType: seatIndex === this.heroSeat ? undefined : this.templates[seatIndex]?.name,
      botSkill: seatIndex === this.heroSeat ? undefined : this.templates[seatIndex]?.skill,
      stack: seat?.stack ?? 0,
      contribution: seat ? seat.totalChips - seat.stack : 0,
      active: seat !== null && seat.totalChips > 0,
      folded: this.foldedSeats.has(seatIndex),
      eliminated: seat === null || seat.totalChips === 0,
      cards:
        seatIndex === this.heroSeat || this.handComplete
          ? (holeCards[seatIndex] ?? []).map(cardToPublic)
          : null,
    }));

    return {
      id: this.id,
      status: this.status,
      fieldSize: 24,
      remainingPlayers,
      chipsInPlay,
      tableId: this.mergedIntoFinalTable ? "final-table" : "table-a",
      secondaryTablePlayers: secondaryPlayers,
      heroSeat: this.heroSeat,
      buttonSeat: this.table.isHandInProgress() ? this.table.button() : this.button,
      handNumber: this.handNumber,
      level: this.level,
      levelSecondsRemaining: Math.max(0, Math.ceil((this.levelEndsAt - now) / 1_000)),
      smallBlind: blinds.smallBlind,
      bigBlind: blinds.bigBlind,
      ante: blinds.ante,
      board: this.table.isHandInProgress()
        ? this.table.communityCards().map(cardToPublic)
        : [],
      pot: livePot,
      players,
      currentPlayerSeat: currentPlayer,
      awaitingHero: currentPlayer === this.heroSeat && !this.handComplete,
      legalActions: currentPlayer === this.heroSeat ? this.legalActions() : [],
      lastAction: this.lastAction,
      handComplete: this.handComplete,
      handResult: this.lastHandResult,
    };
  }

  private legalActions() {
    if (!this.table.isHandInProgress() || !this.table.isBettingRoundInProgress()) return [];
    const legal = this.table.legalActions();
    const seats = this.table.seats() as Array<{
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
        type: type as TournamentAction,
        minAmount: type === "call" ? Math.min(stack, amountToCall) :
          type === "bet" || type === "raise" ? legal.chipRange?.min : undefined,
        maxAmount: type === "call" ? Math.min(stack, amountToCall) :
          type === "bet" || type === "raise" ? legal.chipRange?.max : undefined,
      }));
  }

  private advanceUntilHero(now = Date.now()) {
    this.advanceClock(now);
    this.resolveRoundBoundaries();
    this.runBotsUntilHero();
  }

  private runBotsUntilHero() {
    if (!this.table.isHandInProgress() || this.handComplete) return;
    let safety = 0;
    while (
      this.table.isHandInProgress() &&
      !this.handComplete &&
      safety < 500
    ) {
      safety += 1;
      this.resolveRoundBoundaries();
      if (!this.table.isHandInProgress() || this.handComplete) break;
      if (!this.table.isBettingRoundInProgress()) continue;
      const seat = this.table.playerToAct();
      if (seat === this.heroSeat) break;
      this.takeBotAction(this.table, seat, this.playerNames, this.templates, true);
    }
  }

  private takeBotAction(
    table: InstanceType<typeof Table>,
    seat: number,
    names: string[],
    templates: Array<BotTemplate | null>,
    announce: boolean,
  ) {
    const legal = table.legalActions();
    const template = templates[seat] ?? defaultBotTemplate;
    const seatState = table.seats()[seat];
    const holeCards = table.holeCards()[seat] ?? [];
    const board = table.communityCards();
    const biggestBet = Math.max(
      0,
      ...table.seats().map((player) => player?.betSize ?? 0),
    );
    const amountToCall = seatState
      ? Math.max(0, Math.min(
        seatState.stack,
        biggestBet - seatState.betSize,
      ))
      : 0;
    const collectedPot = table.pots().reduce((total, pot) => total + pot.size, 0);
    const currentBets = table.seats().reduce(
      (total, player) => total + (player?.betSize ?? 0),
      0,
    );
    const allStacks = [...this.table.seats(), ...(this.secondaryTable?.seats() ?? [])]
      .flatMap((player) => player && player.totalChips > 0 ? [player.totalChips] : []);
    const fieldSize = 24;
    const averageStackBb = allStacks.reduce((sum, stack) => sum + stack, 0)
      / Math.max(1, allStacks.length)
      / Math.max(1, this.currentBlinds().bigBlind);
    const decision = chooseBotDecision(
      {
        template,
        holeCards: holeCards.map(cardToPublic),
        board: board.map(cardToPublic),
        street: table.roundOfBetting(),
        seat,
        buttonSeat: table.button(),
        activePlayers: table.numActivePlayers(),
        activeSeats: (table.seats() as Array<{ totalChips: number } | null>)
          .map((player, index) => player && player.totalChips > 0 ? index : -1)
          .filter((activeSeat) => activeSeat >= 0),
        numSeats: table.numSeats(),
        preflopRaises: 0,
        stack: seatState?.stack ?? 0,
        potBeforeAction: collectedPot + currentBets,
        amountToCall,
        legalActions: legal.actions as BotLegalAction[],
        minimumBet: legal.chipRange?.min ?? table.forcedBets().bigBlind,
        maximumBet: legal.chipRange?.max ?? seatState?.stack ?? 0,
        heroTendencies: this.heroTendencies,
        tournament: {
          remainingPlayers: allStacks.length,
          fieldSize: Math.max(allStacks.length, fieldSize),
          paidPlaces: Math.max(1, Math.ceil(Math.max(allStacks.length, fieldSize) * 0.15)),
          stackBb: (seatState?.stack ?? 0) / Math.max(1, this.currentBlinds().bigBlind),
          averageStackBb,
        },
      },
      this.random,
    );

    table.actionTaken(decision.action, decision.amount);
    if (decision.action === "fold" && table === this.table) {
      this.foldedSeats.add(seat);
    }
    if (announce) {
      this.lastAction = `${names[seat]} ${decision.action}${decision.amount === undefined ? "" : ` ${decision.amount}`} (${template.shortName})`;
    }
  }

  private resolveRoundBoundaries() {
    if (this.handComplete) return;
    if (!this.table.isHandInProgress()) {
      this.finishUncontestedHand();
      return;
    }
    if (this.table.isBettingRoundInProgress()) return;
    if (this.table.areBettingRoundsCompleted()) {
      const potsBeforeShowdown = this.table.pots().map((pot) => ({
        size: pot.size,
        eligiblePlayers: [...pot.eligiblePlayers],
      }));
      const board = this.table.communityCards().map(cardToPublic);
      const holeCards = this.table.holeCards().map((cards) =>
        (cards ?? []).map(cardToPublic),
      );
      const beforeShowdown = (this.table.seats() as Array<{
        totalChips: number;
      } | null>).map((seat) => seat?.totalChips ?? 0);
      this.table.showdown();
      const winners = this.table.winners();
      const rankingBySeat = new Map(winners.flat().map((winner) => [
        winner[0],
        handRankingName(winner[1].ranking),
      ]));
      this.table = this.reconcileShowdown(
        this.table,
        this.primaryHandStartChips,
        potsBeforeShowdown,
      );
      const finalSeats = this.table.seats() as Array<{
        totalChips: number;
      } | null>;
      const showdownWinnerSeats = winners.flat().map((winner) => winner[0]);
      const fallbackWinner = this.playerNames.findIndex((_, seat) =>
        !this.foldedSeats.has(seat) && (finalSeats[seat]?.totalChips ?? 0) > 0,
      );
      const winningSeats = new Set(
        showdownWinnerSeats.length > 0 ? showdownWinnerSeats :
          fallbackWinner >= 0 ? [fallbackWinner] : [],
      );
      this.lastHandResult = {
        handNumber: this.handNumber,
        reason: showdownWinnerSeats.length > 0 ? "showdown" : "folded",
        board,
        pots: potsBeforeShowdown.map((pot, index) => ({
          index,
          label: index === 0 ? "Main pot" : `Side pot ${index}`,
          amount: pot.size,
          winners: (winners[index] ?? []).map((winner) => ({
            seat: winner[0],
            name: this.playerNames[winner[0]],
            amountWon: Math.floor(pot.size / Math.max(1, winners[index].length)),
            handName: handRankingName(winner[1].ranking),
          })),
        })),
        winners: [...winningSeats].map((seat) => ({
          seat,
          name: this.playerNames[seat],
          amountWon: Math.max(0,
            (finalSeats[seat]?.totalChips ?? 0) - beforeShowdown[seat],
          ),
          handName: rankingBySeat.get(seat) ?? null,
        })),
        players: this.playerNames.map((name, seat) => ({
          seat,
          name,
          isHero: seat === this.heroSeat,
          folded: this.foldedSeats.has(seat),
          winner: winningSeats.has(seat),
          holeCards: holeCards[seat] ?? [],
          handName: this.foldedSeats.has(seat) || showdownWinnerSeats.length === 0
            ? null
            : evaluateMadeHand(holeCards[seat] ?? [], board),
        })),
      };
      this.handComplete = true;
      this.lastAction = showdownWinnerSeats.length > 0
        ? "Showdown complete"
        : `${this.lastHandResult.winners.map((winner) => winner.name).join(" and ")} ${this.lastHandResult.winners.length > 1 ? "win" : this.lastHandResult.winners[0]?.name === "You" ? "win" : "wins"} the pot`;
      this.simulateSecondaryTableHand();
      return;
    }
    this.table.endBettingRound();
  }

  private finishUncontestedHand() {
    if (this.handComplete) return;
    const winnerSeat = this.playerNames.findIndex((_, seat) =>
      !this.foldedSeats.has(seat) && (this.table.seats()[seat]?.totalChips ?? 0) > 0,
    );
    if (winnerSeat < 0) return;
    this.lastHandResult = {
      handNumber: this.handNumber,
      reason: "folded",
      board: this.table.communityCards().map(cardToPublic),
      pots: [{
        index: 0,
        label: "Main pot",
        amount: 0,
        winners: [],
      }],
      winners: [{
        seat: winnerSeat,
        name: this.playerNames[winnerSeat],
        handName: null,
      }],
      players: this.playerNames.map((name, seat) => ({
        seat,
        name,
        isHero: seat === this.heroSeat,
        folded: this.foldedSeats.has(seat),
        winner: seat === winnerSeat,
        holeCards: this.table.holeCards()[seat]?.map(cardToPublic) ?? [],
        handName: null,
      })),
    };
    this.handComplete = true;
    this.lastAction = `${this.playerNames[winnerSeat]} ${winnerSeat === this.heroSeat ? "win" : "wins"} the pot`;
  }

  private startNextHand(now: number) {
    this.advanceClock(now);
    this.removeBustedSeats(this.table);
    if (this.secondaryTable) this.removeBustedSeats(this.secondaryTable);
    this.mergeIntoFinalTableIfNeeded();

    const remaining = this.activeSeats().length + this.secondaryActiveSeats().length;
    if (remaining <= 1) {
      this.status = "complete";
      this.handComplete = true;
      return;
    }

    const activeSeats = this.activeSeats();
    this.handNumber += 1;
    this.handComplete = false;
    this.heroPreflopAggressor = false;
    this.heroActedOnFlop = false;
    this.foldedSeats.clear();
    this.lastHandResult = null;

    if (activeSeats.length >= 2) {
      this.button = (this.button + 1) % 12;
      while (!activeSeats.includes(this.button)) this.button = (this.button + 1) % 12;
      this.lastAction = `Hand ${this.handNumber} started`;
      this.table.setForcedBets(this.currentBlinds());
      this.primaryHandStartChips = this.table
        .seats()
        .reduce((total, seat) => total + (seat?.totalChips ?? 0), 0);
      this.table.startHand(this.button);
      return;
    }

    this.handComplete = true;
    this.lastAction = `Table A waiting while ${remaining} players remain`;
    this.simulateSecondaryTableHand();
  }

  private simulateSecondaryTableHand() {
    const table = this.secondaryTable;
    if (!table || this.mergedIntoFinalTable) return;
    const activeSeats = this.activeSeatsFor(table);
    if (activeSeats.length < 2) return;
    const chipsBefore = (table.seats() as Array<{ totalChips: number } | null>)
      .reduce((total, seat) => total + (seat?.totalChips ?? 0), 0);
    const potsBeforeShowdown: Array<{ size: number; eligiblePlayers: number[] }> = [];

    this.secondaryButton = (this.secondaryButton + 1) % 12;
    while (!activeSeats.includes(this.secondaryButton)) this.secondaryButton = (this.secondaryButton + 1) % 12;
    table.setForcedBets(this.currentBlinds());
    table.startHand(this.secondaryButton);

    let safety = 0;
    while (table.isHandInProgress() && safety < 500) {
      safety += 1;
      if (table.isBettingRoundInProgress()) {
        this.takeBotAction(
          table,
          table.playerToAct(),
          this.secondaryNames,
          this.secondaryTemplates,
          false,
        );
      } else if (table.areBettingRoundsCompleted()) {
        potsBeforeShowdown.splice(0, potsBeforeShowdown.length, ...table.pots().map((pot) => ({ size: pot.size, eligiblePlayers: [...pot.eligiblePlayers] })));
        table.showdown();
      } else {
        table.endBettingRound();
      }
    }

    this.secondaryTable = this.reconcileShowdown(table, chipsBefore, potsBeforeShowdown);
    this.removeBustedSeats(this.secondaryTable);
    this.mergeIntoFinalTableIfNeeded();
  }

  private mergeIntoFinalTableIfNeeded() {
    if (this.mergedIntoFinalTable || !this.secondaryTable) return;
    const primary = this.activeRecords(this.table, this.playerNames, this.templates);
    const secondary = this.activeRecords(
      this.secondaryTable,
      this.secondaryNames,
      this.secondaryTemplates,
    );
    const combined = [...primary, ...secondary];
    if (combined.length > 12) return;
    const chipsBefore = primary.reduce((total, record) => total + record.stack, 0)
      + secondary.reduce((total, record) => total + record.stack, 0);

    const finalTable = new Table(this.currentBlinds(), 12);
    const ordered = combined.sort((left, right) => {
      if (left.isHero !== right.isHero) return left.isHero ? -1 : 1;
      return right.stack - left.stack;
    });
    this.playerNames = [];
    this.templates = [];
    ordered.forEach((record, seat) => {
      finalTable.sitDown(seat, record.stack);
      this.playerNames[seat] = record.name;
      this.templates[seat] = record.isHero ? null : record.template;
      if (record.isHero) this.heroSeat = seat;
    });
    if (!ordered.some((record) => record.isHero)) this.heroSeat = -1;
    const chipsAfter = (finalTable.seats() as Array<{ totalChips: number } | null>)
      .reduce((total, seat) => total + (seat?.totalChips ?? 0), 0);
    if (chipsAfter !== chipsBefore) {
      throw new Error(`Final-table merge lost chips: ${chipsBefore} -> ${chipsAfter}`);
    }

    this.table = finalTable;
    this.secondaryTable = null;
    this.mergedIntoFinalTable = true;
    this.secondaryNames = [];
    this.secondaryTemplates = [];
    this.button = 0;
    this.lastAction = `Final table formed with ${ordered.length} players`;
  }

  private reconcileShowdown(
    table: InstanceType<typeof Table>,
    expectedChips: number,
    potsBeforeShowdown: Array<{ size: number; eligiblePlayers: number[] }>,
  ) {
    const correctedStacks = (table.seats() as Array<{ totalChips: number } | null>)
      .map((seat) => seat?.totalChips ?? 0);
    const actualChips = correctedStacks.reduce((total, stack) => total + stack, 0);
    const missing = expectedChips - actualChips;
    if (missing < 0) {
      throw new Error(`Showdown created chips: ${actualChips} > ${expectedChips}`);
    }

    if (missing > 0) {
      const winnerGroups = table.winners();
      const recipients: Array<{ seat: number; weight: number }> = [];
      potsBeforeShowdown.forEach((pot, potIndex) => {
        const solvedWinners = winnerGroups[potIndex]?.map((winner) => winner[0]) ?? [];
        const winners = solvedWinners.length > 0
          ? solvedWinners
          : pot.eligiblePlayers.slice(0, 1);
        for (const seat of winners) {
          recipients.push({ seat, weight: pot.size / Math.max(1, winners.length) });
        }
      });

      const totalWeight = recipients.reduce((total, recipient) => total + recipient.weight, 0);
      const fallbackSeat = correctedStacks.findIndex((stack) => stack > 0);
      if (recipients.length === 0 || totalWeight === 0) {
        if (fallbackSeat < 0) throw new Error("No recipient exists for missing showdown chips.");
        correctedStacks[fallbackSeat] += missing;
      } else {
        let distributed = 0;
        recipients.forEach((recipient, index) => {
          const share = index === recipients.length - 1
            ? missing - distributed
            : Math.floor((missing * recipient.weight) / totalWeight);
          correctedStacks[recipient.seat] += share;
          distributed += share;
        });
      }
    }

    const rebuilt = new Table(table.forcedBets(), table.numSeats());
    correctedStacks.forEach((stack, seat) => {
      if (stack > 0) rebuilt.sitDown(seat, stack);
    });
    const rebuiltChips = (rebuilt.seats() as Array<{ totalChips: number } | null>)
      .reduce((total, seat) => total + (seat?.totalChips ?? 0), 0);
    if (rebuiltChips !== expectedChips) {
      throw new Error(`Showdown reconciliation failed: ${rebuiltChips} != ${expectedChips}`);
    }
    return rebuilt;
  }

  private activeRecords(
    table: InstanceType<typeof Table>,
    names: string[],
    templates: Array<BotTemplate | null>,
  ) {
    return (table.seats() as Array<{ totalChips: number } | null>)
      .map((seat, index) => ({
        name: names[index] ?? `Bot ${index + 1}`,
        stack: seat?.totalChips ?? 0,
        template: templates[index] ?? defaultBotTemplate,
        isHero: table === this.table && index === this.heroSeat,
      }))
      .filter((record) => record.stack > 0);
  }

  private removeBustedSeats(table: InstanceType<typeof Table>) {
    if (table.isHandInProgress()) return;
    (table.seats() as Array<{ totalChips: number } | null>).forEach((seat, index) => {
      if (seat !== null && seat.totalChips === 0) table.standUp(index);
    });
  }

  private advanceClock(now: number) {
    if (this.table.isHandInProgress() && !this.handComplete) return;
    while (now >= this.levelEndsAt && this.level < BLIND_LEVELS.length) {
      this.level += 1;
      this.levelEndsAt += this.levelMilliseconds;
    }
  }

  private activeSeats() {
    return this.activeSeatsFor(this.table);
  }

  private secondaryActiveSeats() {
    return this.secondaryTable ? this.activeSeatsFor(this.secondaryTable) : [];
  }

  private activeSeatsFor(table: InstanceType<typeof Table>) {
    return (table.seats() as Array<{ totalChips: number } | null>)
      .map((seat, index) => (seat !== null && seat.totalChips > 0 ? index : -1))
      .filter((seat: number) => seat >= 0);
  }

  private heroStack() {
    if (this.heroSeat < 0) return 0;
    return this.table.seats()[this.heroSeat]?.totalChips ?? 0;
  }
}
