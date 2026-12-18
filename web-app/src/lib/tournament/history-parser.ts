import type {
  PublicCard,
} from "@/lib/tournament/engine";
import type {
  TournamentHandHistory,
  TournamentHistoryAction,
  TournamentHistoryPlayer,
  TournamentStreet,
} from "@/lib/tournament/history";

export type TournamentImportResult = {
  hands: TournamentHandHistory[];
  errors: string[];
  ignoredHands: number;
};

const streets = new Set<TournamentStreet>([
  "preflop",
  "flop",
  "turn",
  "river",
]);

function parseCard(value: string): PublicCard | null {
  const match = value.trim().match(/^([2-9TJQKA])([shdc])$/);
  if (!match) return null;
  return { rank: match[1], suit: match[2] };
}

function parseCards(value: string) {
  const tokens = value.trim().split(/\s+/).filter(Boolean);
  const cards = tokens.flatMap((token) => {
    const matches = token.match(/[2-9TJQKA][shdc]/g) ?? [];
    return matches.map(parseCard).filter((card): card is PublicCard => !!card);
  });
  return cards;
}

function parseHand(lines: string[], importIndex: number) {
  const header = lines[0]?.match(/^RiverLab Hand #(\d+)-(.+)$/);
  if (!header) throw new Error(`Hand ${importIndex + 1}: invalid RiverLab header.`);

  const tableLine = lines.find((line) => line.startsWith("Table "));
  const tableMatch = tableLine?.match(/^Table (.+) \| Level (\d+) \| (\d+)\/(\d+) ante (\d+)$/);
  if (!tableMatch) throw new Error(`Hand ${header[1]}: invalid table metadata.`);

  const buttonLine = lines.find((line) => line.startsWith("Button: Seat "));
  const buttonSeat = buttonLine?.match(/Seat (\d+)/)?.[1];
  if (!buttonSeat) throw new Error(`Hand ${header[1]}: missing button.`);
  const explicitStartedAt = lines.find((line) => line.startsWith("Started: "))?.slice(9);
  const explicitCompletedAt = lines.find((line) => line.startsWith("Completed: "))?.slice(11);

  const players: TournamentHistoryPlayer[] = [];
  for (const line of lines) {
    const match = line.match(/^Seat (\d+): (.+) \((\d+) chips\)(?: \[([2-9TJQKAshdc]+)\])?$/);
    if (!match) continue;
    const holeCards = match[4] ? parseCards(match[4]) : undefined;
    players.push({
      seat: Number(match[1]) - 1,
      name: match[2],
      isHero: match[2] === "You" || !!holeCards?.length,
      startingStack: Number(match[3]),
      holeCards,
      entryNumber: 1,
    });
  }
  for (const line of lines) {
    const match = line.match(/^HoleCards: Seat (\d+) (.+) \[([2-9TJQKAshdc]+)\]$/);
    if (!match) continue;
    const player = players.find((candidate) =>
      candidate.seat === Number(match[1]) - 1 && candidate.name === match[2],
    );
    if (player) player.holeCards = parseCards(match[3]);
  }
  const actions: TournamentHistoryAction[] = [];
  let currentStreet: TournamentStreet = "preflop";
  let finalBoard: PublicCard[] = [];
  let totalPot: number | undefined;
  const potResults: NonNullable<TournamentHandHistory["potResults"]> = [];
  const winners: TournamentHandHistory["winners"] = [];

  for (const line of lines) {
    const deal = line.match(/^\*\*\* (PREFLOP|FLOP|TURN|RIVER)(.*) \*\*\*$/i);
    if (deal) {
      const street = deal[1].toLowerCase() as TournamentStreet;
      if (!streets.has(street)) continue;
      currentStreet = street;
      const board = parseCards(deal[2].trim());
      if (board.length > 0) finalBoard = board;
      actions.push({
        sequence: actions.length + 1,
        street,
        type: "deal",
        board,
      });
      continue;
    }
    if (line === "*** SHOWDOWN ***") {
      actions.push({
        sequence: actions.length + 1,
        street: "river",
        type: "showdown",
        board: finalBoard,
      });
      continue;
    }
    const totalPotLine = line.match(/^Total pot: (\d+)$/);
    if (totalPotLine) {
      totalPot = Number(totalPotLine[1]);
      continue;
    }
    const potResultLine = line.match(/^Pot (\d+) \(([^)]+)\): (\d+) -> (.+)$/);
    if (potResultLine) {
      const potWinners = potResultLine[4].split(" and ").flatMap((award) => {
        const match = award.match(/^(.+) (\d+)(?: \(([^)]+)\))?$/);
        if (!match) return [];
        const player = players.find((candidate) => candidate.name === match[1]);
        if (!player) return [];
        return [{
          seat: player.seat,
          name: player.name,
          amountWon: Number(match[2]),
          handName: match[3],
        }];
      });
      potResults.push({
        index: Number(potResultLine[1]) - 1,
        label: potResultLine[2],
        amount: Number(potResultLine[3]),
        winners: potWinners,
      });
      continue;
    }
    const shownCards = line.match(/^(.+): shows ([2-9TJQKAshdc]+)(?: \(([^)]+)\))?$/);
    if (shownCards) {
      const player = players.find((candidate) => candidate.name === shownCards[1]);
      if (player) {
        player.holeCards = parseCards(shownCards[2]);
        player.showdownHandName = shownCards[3];
      }
      continue;
    }
    const botRange = line.match(/^BotRange: (.+)$/);
    if (botRange) {
      const previous = actions.at(-1);
      if (previous) {
        try {
          previous.botRange = JSON.parse(decodeURIComponent(botRange[1]));
        } catch {
          // Backward-compatible replay ignores malformed optional bot metadata.
        }
      }
      continue;
    }
    const botPostflop = line.match(/^BotPostflop: (.+)$/);
    if (botPostflop) {
      const previous = actions.at(-1);
      if (previous) {
        try {
          previous.botPostflop = JSON.parse(decodeURIComponent(botPostflop[1]));
        } catch {
          // Backward-compatible replay ignores malformed optional bot metadata.
        }
      }
      continue;
    }
    const botSizing = line.match(/^BotSizing: (.+)$/);
    if (botSizing) {
      const previous = actions.at(-1);
      if (previous) {
        try {
          previous.botSizing = JSON.parse(decodeURIComponent(botSizing[1]));
        } catch {
          // Backward-compatible replay ignores malformed optional bot metadata.
        }
      }
      continue;
    }
    const botExploit = line.match(/^BotExploit: (.+)$/);
    if (botExploit) {
      const previous = actions.at(-1);
      if (previous) {
        try {
          previous.botExploit = JSON.parse(decodeURIComponent(botExploit[1]));
        } catch {
          // Backward-compatible replay ignores malformed optional bot metadata.
        }
      }
      continue;
    }
    const botIcm = line.match(/^BotIcm: (.+)$/);
    if (botIcm) {
      const previous = actions.at(-1);
      if (previous) {
        try {
          previous.botIcm = JSON.parse(decodeURIComponent(botIcm[1]));
        } catch {
          // Backward-compatible replay ignores malformed optional bot metadata.
        }
      }
      continue;
    }
    const botTrace = line.match(/^BotTrace: (.+)$/);
    if (botTrace) {
      const previous = actions.at(-1);
      if (previous) {
        try {
          previous.botTrace = JSON.parse(decodeURIComponent(botTrace[1]));
        } catch {
          // Backward-compatible replay ignores malformed optional bot metadata.
        }
      }
      continue;
    }
    const decision = line.match(/^Decision: (.+)$/);
    if (decision) {
      const previous = actions.at(-1);
      if (previous) {
        try {
          const parsed = JSON.parse(decodeURIComponent(decision[1])) as {
            snapshot?: TournamentHistoryAction["snapshot"];
            assessment?: TournamentHistoryAction["assessment"];
          };
          previous.snapshot = parsed.snapshot;
          previous.assessment = parsed.assessment;
        } catch {
          // Backward-compatible replay ignores malformed optional grader metadata.
        }
      }
      continue;
    }
    const action = line.match(/^(.+): (fold|check|call|bet|raise)(?: (\d+))?(?: \[pot (\d+)\])?(?: \[time (\d+)ms\])?(?: \[at ([^\]]+)\])?$/i);
    if (action) {
      const player = action[1];
      const seat = players.find((candidate) => candidate.name === player)?.seat;
      actions.push({
        sequence: actions.length + 1,
        street: currentStreet,
        type: action[2].toLowerCase() as TournamentHistoryAction["type"],
        seat,
        player,
        amount: action[3] ? Number(action[3]) : undefined,
        potBefore: action[4] ? Number(action[4]) : undefined,
        decisionMs: action[5] ? Number(action[5]) : undefined,
        actedAt: action[6],
      });
      continue;
    }
    const winner = line.match(/^(.+) (?:win|wins) (\d+)(?: \(([^)]+)\))?$/);
    if (winner) {
      const seat = players.find((player) => player.name === winner[1])?.seat;
      if (seat !== undefined) {
        winners.push({
          seat,
          name: winner[1],
          amountWon: Number(winner[2]),
          handName: winner[3],
        });
      }
    }
  }

  if (finalBoard.length < 3 && finalBoard.length !== 0) {
    throw new Error(`Hand ${header[1]}: incomplete board.`);
  }
  const actionTimestamps = actions.flatMap((action) =>
    action.actedAt ? [action.actedAt] : [],
  ).sort();
  return {
    id: `import-${header[1]}-${importIndex}`,
    tournamentId: "imported-riverlab-history",
    tableId: tableMatch[1],
    handNumber: Number(header[1]),
    level: Number(tableMatch[2]),
    buttonSeat: Number(buttonSeat) - 1,
    smallBlind: Number(tableMatch[3]),
    bigBlind: Number(tableMatch[4]),
    ante: Number(tableMatch[5]),
    startedAt: explicitStartedAt ?? actionTimestamps[0] ?? "",
    completedAt: explicitCompletedAt ?? actionTimestamps.at(-1),
    players,
    actions,
    finalBoard,
    totalPot: totalPot ?? winners.reduce(
      (total, winner) => total + winner.amountWon,
      0,
    ),
    potResults: potResults.length > 0 ? potResults : undefined,
    winners,
  } satisfies TournamentHandHistory;
}

export function parseRiverLabHistory(text: string): TournamentImportResult {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return { hands: [], errors: ["The file is empty."], ignoredHands: 0 };
  const starts = [...normalized.matchAll(/^RiverLab Hand #/gm)].map((match) => match.index ?? 0);
  if (starts.length === 0) {
    return {
      hands: [],
      errors: ["No RiverLab hand histories were found. Export hands from Tournament Lab first."],
      ignoredHands: 0,
    };
  }

  const hands: TournamentHandHistory[] = [];
  const errors: string[] = [];
  starts.forEach((start, index) => {
    const end = starts[index + 1] ?? normalized.length;
    const lines = normalized.slice(start, end).split("\n").map((line) => line.trim()).filter(Boolean);
    try {
      hands.push(parseHand(lines, index));
    } catch (error) {
      errors.push(error instanceof Error ? error.message : `Hand ${index + 1}: parse failed.`);
    }
  });
  return {
    hands,
    errors,
    ignoredHands: starts.length - hands.length,
  };
}
