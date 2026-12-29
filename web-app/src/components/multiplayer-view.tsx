"use client";

import {
  Copy,
  DoorOpen,
  Download,
  LogIn,
  Play,
  Plus,
  Send,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import {
  createMultiplayerSession,
  getMultiplayerActions,
  getMultiplayerSession,
  joinMultiplayerSession,
  startMultiplayerSession,
  submitMultiplayerMove,
  subscribeMultiplayerCards,
  subscribeMultiplayerGame,
} from "@/client/gameClient";
import { createMultiplayerHandExport } from "@/lib/multiplayer/export";
import type {
  MultiplayerActionRecord,
  MultiplayerActionType,
  MultiplayerPrivatePlayer,
  MultiplayerPublicGame,
  PublicCard,
} from "@/types/multiplayer";

function friendlyError(error: unknown) {
  const code = (error as {code?: string})?.code?.replace("functions/", "");
  const messages: Record<string, string> = {
    "unauthenticated": "Sign in before entering a multiplayer room.",
    "permission-denied": "You do not have access to this room.",
    "not-found": "That room could not be found. Check the game ID.",
    "aborted": "The table changed. Review the latest state and try again.",
    "failed-precondition": "That action is not available in the current state.",
    "resource-exhausted": "That room is full.",
    "unavailable": "Multiplayer is temporarily unavailable. Try again.",
  };
  return (code && messages[code]) ||
    (error instanceof Error && error.message) ||
    "The multiplayer request failed. Try again.";
}

function cardText(card: PublicCard) {
  const suits: Record<string, string> = {
    c: "clubs",
    d: "diamonds",
    h: "hearts",
    s: "spades",
  };
  return `${card.rank} ${suits[card.suit] ?? card.suit}`;
}

export function MultiplayerView({ onSignIn }: { onSignIn: () => void }) {
  const { user } = useAuth();
  const [gameId, setGameId] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [game, setGame] = useState<MultiplayerPublicGame | null>(null);
  const [privatePlayer, setPrivatePlayer] =
    useState<MultiplayerPrivatePlayer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [completedActions, setCompletedActions] =
    useState<MultiplayerActionRecord[] | null>(null);

  useEffect(() => {
    const sharedGame = new URLSearchParams(window.location.search).get("game");
    const timer = sharedGame ?
      window.setTimeout(() => setGameId(sharedGame), 0) : 0;
    return () => window.clearTimeout(timer);
  }, []);

  const activeGameId = game?.gameId;

  useEffect(() => {
    if (!user || activeGameId) return;
    const savedGameId = window.sessionStorage.getItem(
      "riverlab-multiplayer-game",
    );
    const inviteGameId = new URLSearchParams(window.location.search).get("game");
    const restoreGameId = inviteGameId || savedGameId;
    if (!restoreGameId) return;
    let cancelled = false;
    void getMultiplayerSession({gameId: restoreGameId})
      .then((restored) => {
        if (cancelled) return;
        setGame(restored);
        setGameId(restored.gameId);
        window.sessionStorage.setItem(
          "riverlab-multiplayer-game",
          restored.gameId,
        );
      })
      .catch(() => {
        if (!cancelled && savedGameId === restoreGameId) {
          window.sessionStorage.removeItem("riverlab-multiplayer-game");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeGameId, user]);

  useEffect(() => {
    if (!activeGameId || !user) return;
    const unsubscribeGame = subscribeMultiplayerGame(
      activeGameId,
      setGame,
      (subscriptionError) => setError(friendlyError(subscriptionError)),
    );
    const unsubscribeCards = subscribeMultiplayerCards(
      activeGameId,
      user.uid,
      setPrivatePlayer,
      (subscriptionError) => setError(friendlyError(subscriptionError)),
    );
    return () => {
      unsubscribeGame();
      unsubscribeCards();
    };
  }, [activeGameId, user]);

  useEffect(() => {
    if (!game || game.status !== "complete") return;
    let cancelled = false;
    void getMultiplayerActions(game.gameId, game.handNumber)
      .then((actions) => {
        if (!cancelled) setCompletedActions(actions);
      })
      .catch((actionError) => {
        if (!cancelled) setError(friendlyError(actionError));
      });
    return () => {
      cancelled = true;
    };
  }, [game]);

  const isHost = Boolean(user && game?.hostUid === user.uid);
  const isTurn = Boolean(user && game?.currentPlayerUid === user.uid);
  const currentPlayer = game?.players.find(
    (player) => player.uid === game.currentPlayerUid,
  );
  const me = game?.players.find((player) => player.uid === user?.uid);
  const amountAction = useMemo(
    () => game?.legalActions.find((action) =>
      action.type === "bet" || action.type === "raise",
    ),
    [game?.legalActions],
  );

  const copyInvite = async () => {
    if (!game) return;
    const url = new URL(window.location.href);
    url.searchParams.set("view", "multiplayer");
    url.searchParams.set("game", game.gameId);
    await navigator.clipboard.writeText(url.toString());
  };

  const createGame = async () => {
    if (!user) {
      onSignIn();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await createMultiplayerSession({
        displayName: displayName.trim() || user.displayName || "Player",
        maxPlayers: 6,
        startingStack: 10_000,
        smallBlind: 50,
        bigBlind: 100,
      });
      setGame(created);
      setGameId(created.gameId);
      window.sessionStorage.setItem(
        "riverlab-multiplayer-game",
        created.gameId,
      );
    } catch (requestError) {
      setError(friendlyError(requestError));
    } finally {
      setBusy(false);
    }
  };

  const joinGame = async () => {
    if (!user) {
      onSignIn();
      return;
    }
    if (!gameId.trim()) {
      setError("Enter a game ID before joining.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const joined = await joinMultiplayerSession({
        gameId: gameId.trim(),
        displayName: displayName.trim() || user.displayName || "Player",
      });
      setGame(joined);
      setGameId(joined.gameId);
      window.sessionStorage.setItem(
        "riverlab-multiplayer-game",
        joined.gameId,
      );
    } catch (requestError) {
      setError(friendlyError(requestError));
    } finally {
      setBusy(false);
    }
  };

  const leaveRoomView = () => {
    window.sessionStorage.removeItem("riverlab-multiplayer-game");
    setGame(null);
    setPrivatePlayer(null);
    setCompletedActions(null);
    setGameId("");
    setAmount("");
    setError(null);
    const url = new URL(window.location.href);
    url.searchParams.delete("game");
    window.history.replaceState({}, "", url);
  };

  const startGame = async () => {
    if (!game) return;
    setBusy(true);
    setError(null);
    try {
      setGame(await startMultiplayerSession({gameId: game.gameId}));
    } catch (requestError) {
      setError(friendlyError(requestError));
    } finally {
      setBusy(false);
    }
  };

  const exportHand = () => {
    if (!game || !user || !privatePlayer || !completedActions) return;
    setError(null);
    try {
      const exported = createMultiplayerHandExport({
        game,
        actions: completedActions,
        viewerUid: user.uid,
        privatePlayer,
      });
      const url = URL.createObjectURL(new Blob([exported.text], {
        type: "text/plain;charset=utf-8",
      }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = exported.filename;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (exportError) {
      setError(friendlyError(exportError));
    }
  };

  const move = async (action: MultiplayerActionType) => {
    if (!game) return;
    setBusy(true);
    setError(null);
    try {
      const numericAmount = action === "bet" || action === "raise"
        ? Number(amount || amountAction?.minAmount)
        : undefined;
      setGame(await submitMultiplayerMove({
        gameId: game.gameId,
        expectedRevision: game.revision,
        action,
        ...(numericAmount === undefined ? {} : {amount: numericAmount}),
      }));
      setAmount("");
    } catch (requestError) {
      setError(friendlyError(requestError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="view-shell multiplayer-view">
      <div className="view-heading">
        <div>
          <span className="eyebrow">Live tables</span>
          <h2>Multiplayer</h2>
          <p>Create a room, invite a player, and play a server-authoritative hand.</p>
        </div>
        {game && (
          <div className="multiplayer-heading-actions">
            <button className="secondary-button" type="button" onClick={() => void copyInvite()}>
              <Copy size={15} /> Copy invite
            </button>
            <button className="icon-button" type="button" onClick={leaveRoomView} aria-label="Leave room view" title="Leave room view">
              <DoorOpen size={16} />
            </button>
          </div>
        )}
      </div>

      {!user && (
        <section className="multiplayer-signin">
          <Users size={22} />
          <div>
            <h3>Sign in to enter a room</h3>
            <p>Firebase Authentication identifies every player and secures private cards.</p>
          </div>
          <button className="primary-button" type="button" onClick={onSignIn}>
            <LogIn size={15} /> Sign in
          </button>
        </section>
      )}

      {!game && user && (
        <section className="multiplayer-entry">
          <label className="auth-field">
            <span>Display name</span>
            <input
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              maxLength={32}
              placeholder={user.displayName || "Player"}
            />
          </label>
          <div className="multiplayer-entry-actions">
            <div>
              <h3>Create a room</h3>
              <p>Start a six-seat table with 10,000-chip stacks.</p>
              <button className="primary-button" type="button" disabled={busy} onClick={() => void createGame()}>
                <Plus size={15} /> {busy ? "Working" : "Create room"}
              </button>
            </div>
            <div>
              <h3>Join a room</h3>
              <label className="auth-field">
                <span>Game ID</span>
                <input
                  value={gameId}
                  onChange={(event) => setGameId(event.target.value.trim())}
                  placeholder="Paste game ID"
                />
              </label>
              <button className="secondary-button" type="button" disabled={busy} onClick={() => void joinGame()}>
                <LogIn size={15} /> {busy ? "Working" : "Join room"}
              </button>
            </div>
          </div>
        </section>
      )}

      {game && (
        <section className="multiplayer-room">
          <div className="multiplayer-room-header">
            <div>
              <span className="eyebrow">Room</span>
              <strong>{game.gameId}</strong>
            </div>
            <span className={`status-pill status-pill--${game.status}`}>
              {game.status}
            </span>
          </div>

          <div className="multiplayer-table-summary">
            <article><span>Blinds</span><strong>{game.smallBlind}/{game.bigBlind}</strong></article>
            <article><span>Pot</span><strong>{game.pot.toLocaleString()}</strong></article>
            <article><span>Street</span><strong>{game.street}</strong></article>
            <article><span>To act</span><strong>{currentPlayer?.displayName ?? "-"}</strong></article>
          </div>

          <div className="multiplayer-board" aria-label="Community cards">
            {game.board.length === 0
              ? <span>No community cards yet</span>
              : game.board.map((card, index) => (
                <div className="playing-card" key={`${card.rank}${card.suit}-${index}`}>
                  {cardText(card)}
                </div>
              ))}
          </div>

          <div className="multiplayer-players">
            {game.players.map((player) => (
              <article className={player.uid === user?.uid ? "is-you" : ""} key={player.uid}>
                <div>
                  <strong>{player.displayName}{player.uid === user?.uid ? " (you)" : ""}</strong>
                  <small>Seat {player.seat + 1}{player.uid === game.hostUid ? " · Host" : ""}</small>
                </div>
                <span>{player.folded ? "Folded" : player.allIn ? "All in" : `${player.stack.toLocaleString()} chips`}</span>
              </article>
            ))}
          </div>

          {privatePlayer && privatePlayer.handNumber === game.handNumber && (
            <div className="multiplayer-hole-cards">
              <span>Your cards</span>
              <div>
                {privatePlayer.holeCards.map((card, index) => (
                  <div className="playing-card playing-card--hero" key={`${card.rank}${card.suit}-${index}`}>
                    {cardText(card)}
                  </div>
                ))}
              </div>
            </div>
          )}

          {game.status === "waiting" && isHost && (
            <button
              className="primary-button multiplayer-start"
              type="button"
              disabled={busy || game.players.length < 2}
              onClick={() => void startGame()}
            >
              <Play size={15} /> {game.players.length < 2 ? "Waiting for player" : "Deal hand"}
            </button>
          )}

          {game.status === "running" && isTurn && (
            <div className="multiplayer-actions">
              <span>Your turn · {me?.stack.toLocaleString()} chips</span>
              <div>
                {game.legalActions.map((action) => (
                  <button
                    className={action.type === "fold" ? "secondary-button" : "primary-button"}
                    type="button"
                    disabled={busy}
                    onClick={() => void move(action.type)}
                    key={action.type}
                  >
                    <Send size={14} />
                    {action.type}{action.minAmount ? ` ${action.minAmount}` : ""}
                  </button>
                ))}
              </div>
              {amountAction && (
                <label className="auth-field">
                  <span>Bet or raise amount</span>
                  <input
                    type="number"
                    min={amountAction.minAmount}
                    max={amountAction.maxAmount}
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                    placeholder={String(amountAction.minAmount ?? 0)}
                  />
                </label>
              )}
            </div>
          )}

          {game.status === "complete" && (
            <div className="multiplayer-complete">
              <p>Hand complete. Review the result or export it to RiverLab history.</p>
              <button
                className="secondary-button"
                type="button"
                disabled={
                  !game.handResult ||
                  !completedActions ||
                  !privatePlayer
                }
                onClick={exportHand}
              >
                <Download size={15} />
                {!game.handResult
                  ? "Export unavailable"
                  : completedActions ? "Export .txt" : "Preparing export"}
              </button>
            </div>
          )}
        </section>
      )}

      {error && <p className="multiplayer-error" role="alert">{error}</p>}
    </div>
  );
}
