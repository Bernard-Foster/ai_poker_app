"use client";

import {
  Activity,
  BarChart3,
  BookOpen,
  Bot,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clock3,
  Flame,
  History,
  Layers3,
  Menu,
  Play,
  Plus,
  RotateCcw,
  Settings,
  Sparkles,
  Trophy,
  Upload,
  Users,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AdSlot } from "@/components/ad-slot";
import { AuthDialog } from "@/components/auth-dialog";
import { useAuth } from "@/components/auth-provider";
import { authenticatedFetch } from "@/lib/firebase/authenticated-fetch";
import { MultiplayerView } from "@/components/multiplayer-view";
import { RangeMatrix } from "@/components/range-matrix";
import { botTemplates, defaultBotTemplate } from "@/lib/bots/templates";
import {
  allocateBotMix,
  tournamentPresets,
} from "@/lib/tournament/structures";
import {
  parseEquityResponse,
  reviewEquityRequest,
} from "@/lib/reviews/equity";
import {
  rangeCategoryCount,
  rangeComboCount,
  rangeRows,
} from "@/lib/reviews/range-heatmap";
import {
  branchScore,
  chooseBranchAction,
  getBranchNode,
  startBranchSession,
} from "@/lib/reviews/branch-engine";
import { visibleBoard } from "@/lib/reviews/practice";
import {
  reviewTemplates,
  type ReviewTemplate,
} from "@/lib/reviews/templates";
import {
  tournamentHistoryToText,
  type TournamentHandHistory,
} from "@/lib/tournament/history";
import { parseRiverLabHistory } from "@/lib/tournament/history-parser";
import { historyToReviewTemplates } from "@/lib/tournament/history-review";
import { replayBotActions } from "@/lib/tournament/bot-replay";
import { recommendBotDrill } from "@/lib/tournament/bot-drills";
import {
  cachedTournamentHistory,
  loadTournamentHistory,
  saveTournamentHistory,
  subscribeTournamentHistory,
  tournamentHistoryStorageStatus,
  tournamentProgress,
} from "@/lib/tournament/progress";
import type {
  TournamentAction,
  TournamentSnapshot,
} from "@/lib/tournament/engine";

type View = "review" | "dojo" | "tournament" | "multiplayer" | "history" | "ranges" | "progress";

type NavItem = {
  id: View;
  label: string;
  icon: typeof BookOpen;
};

function formatStorageBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function tournamentResponseBody(response: Response) {
  const text = await response.text();
  if (!text) {
    throw new Error(`Tournament server returned an empty response (${response.status}).`);
  }
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(`Tournament server returned an invalid response (${response.status}). Restart the tournament if it continues.`);
  }
}

async function fetchTournamentHistory(tournamentId: string) {
  const response = await authenticatedFetch(`/api/tournament?tournamentId=${encodeURIComponent(tournamentId)}&history=true`, {
    cache: "no-store",
  });
  const body = await tournamentResponseBody(response);
  if (!response.ok) {
    throw new Error(String(body.message ?? body.error ?? "Unable to load tournament history."));
  }
  if (!Array.isArray(body.history)) {
    throw new Error("Tournament server returned invalid hand history.");
  }
  return body.history as TournamentHandHistory[];
}

function downloadTournamentHistory(hands: TournamentHandHistory[], filename: string) {
  const text = hands.map(tournamentHistoryToText).join("\n\n");
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

const navItems: NavItem[] = [
  { id: "review", label: "Hand Review", icon: BookOpen },
  { id: "dojo", label: "Dojo", icon: Sparkles },
  { id: "tournament", label: "Tournament Lab", icon: Trophy },
  { id: "multiplayer", label: "Multiplayer", icon: Users },
  { id: "history", label: "History", icon: History },
  { id: "ranges", label: "Ranges", icon: Layers3 },
];

export function PokerDashboard() {
  const { user, loading: authLoading } = useAuth();
  const [authOpen, setAuthOpen] = useState(false);
  const [view, setView] = useState<View>("review");
  const [menuOpen, setMenuOpen] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  const [reviewIndex, setReviewIndex] = useState(0);
  const [importedFile, setImportedFile] = useState<{ name: string; hands: number; errors: number } | null>(null);
  const [importedReviews, setImportedReviews] = useState<ReviewTemplate[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const currentLabel = view === "progress" ? "Progress" :
    navItems.find((item) => item.id === view)?.label ?? "Dashboard";
  const accountName = user?.displayName || user?.email?.split("@")[0] || "Guest";
  const accountInitials = accountName
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "R";

  useEffect(() => {
    const readView = () => {
      const candidate = new URLSearchParams(window.location.search).get("view");
      if (candidate === "progress" || navItems.some((item) => item.id === candidate)) {
        setView(candidate as View);
      }
    };
    readView();
    window.addEventListener("popstate", readView);
    return () => window.removeEventListener("popstate", readView);
  }, []);

  const navigate = (nextView: View) => {
    setView(nextView);
    const url = new URL(window.location.href);
    url.searchParams.set("view", nextView);
    window.history.pushState({}, "", url);
    setMenuOpen(false);
  };

  const importHistory = async (file?: File) => {
    if (!file) return;
    const text = await file.text();
    const parsed = parseRiverLabHistory(text);
    const converted = historyToReviewTemplates(parsed.hands);
    const errors = [...parsed.errors, ...converted.errors];
    setImportedFile({
      name: file.name,
      hands: converted.templates.length,
      errors: errors.length,
    });
    await saveTournamentHistory(parsed.hands, user?.uid);
    setImportedReviews(converted.templates);
    setReviewIndex(0);
    setAnswer(null);
    setView("review");
  };

  return (
    <>
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen ? "sidebar--open" : ""}`}>
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">P</div>
          <div>
            <strong>RiverLab</strong>
            <span>AI poker dojo</span>
          </div>
          <button className="icon-button mobile-close" onClick={() => setMenuOpen(false)} aria-label="Close menu">
            <X size={18} />
          </button>
        </div>

        <nav className="primary-nav" aria-label="Primary navigation">
          <p className="nav-label">Study</p>
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                className={`nav-item ${view === item.id ? "nav-item--active" : ""}`}
                onClick={() => navigate(item.id)}
              >
                <Icon size={18} />
                <span>{item.label}</span>
                {item.id === "dojo" && <span className="nav-count">4</span>}
              </button>
            );
          })}

          <p className="nav-label nav-label--spaced">Workspace</p>
          <button className={`nav-item ${view === "tournament" ? "nav-item--active" : ""}`} type="button" onClick={() => navigate("tournament")}>
            <Bot size={18} />
            <span>Bot profiles</span>
          </button>
          <button className={`nav-item ${view === "progress" ? "nav-item--active" : ""}`} type="button" onClick={() => navigate("progress")}>
            <BarChart3 size={18} />
            <span>Progress</span>
          </button>
        </nav>

        <div className="sidebar-bottom">
          <button className="nav-item" type="button" onClick={() => navigate("review")}>
            <CircleHelp size={18} />
            <span>Help center</span>
          </button>
          <button className="profile-button" type="button" onClick={() => setAuthOpen(true)} aria-label={user ? "Open account" : "Sign in to RiverLab"}>
            <span className="avatar">{accountInitials}</span>
            <span className="profile-copy">
              <strong>{authLoading ? "Loading" : accountName}</strong>
              <small>{user ? user.email : "Sign in"}</small>
            </span>
            <Settings size={16} />
          </button>
        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="topbar-title">
            <button className="icon-button mobile-menu" onClick={() => setMenuOpen(true)} aria-label="Open menu">
              <Menu size={20} />
            </button>
            <div>
              <span>Study room</span>
              <h1>{currentLabel}</h1>
            </div>
          </div>
          <div className="topbar-actions">
            {view === "review" && (!importedFile || importedReviews.length > 1) && (
              <button
                className="secondary-button"
                type="button"
                aria-label="New hand"
                title="New hand"
                onClick={() => {
                  setReviewIndex((current) => current + 1);
                  setAnswer(null);
                  navigate("review");
                }}
              >
                <Plus size={16} />
                New hand
              </button>
            )}
            <button className="primary-button" type="button" onClick={() => fileInputRef.current?.click()}>
              <Upload size={16} />
              Import history
            </button>
            <input
              ref={fileInputRef}
              className="visually-hidden"
              type="file"
              accept=".txt,text/plain"
              onChange={(event) => void importHistory(event.target.files?.[0])}
            />
          </div>
        </header>

        <main className="main-content">
          {view === "review" && (
            <ReviewWorkspace
              key={`${reviewIndex}-${importedFile?.name ?? "demo"}`}
              answer={answer}
              onAnswer={setAnswer}
              onReset={() => setAnswer(null)}
              scenarioIndex={reviewIndex}
              importedFile={importedFile}
              importedReviews={importedReviews}
              onSignIn={() => setAuthOpen(true)}
              onOpenRanges={() => navigate("ranges")}
              onReviewChange={(nextIndex) => {
                setReviewIndex(nextIndex);
                setAnswer(null);
              }}
            />
          )}
          {view === "dojo" && <DojoView onSignIn={() => setAuthOpen(true)} />}
          {view === "tournament" && <TournamentView key={user?.uid ?? "guest"} onSignIn={() => setAuthOpen(true)} />}
          {view === "multiplayer" && <MultiplayerView onSignIn={() => setAuthOpen(true)} />}
          {view === "history" && <HistoryView key={user?.uid ?? "guest"} ownerId={user?.uid} />}
          {view === "ranges" && <RangeCalculatorView onSignIn={() => setAuthOpen(true)} />}
          {view === "progress" && <ProgressView key={user?.uid ?? "guest"} ownerId={user?.uid} />}
        </main>
      </div>
    </div>
    <AuthDialog open={authOpen} onClose={() => setAuthOpen(false)} />
    </>
  );
}

function ReviewWorkspace({
  answer,
  onAnswer,
  onReset,
  scenarioIndex,
  importedFile,
  importedReviews,
  onSignIn,
  onOpenRanges,
  onReviewChange,
}: {
  answer: string | null;
  onAnswer: (answer: string) => void;
  onReset: () => void;
  scenarioIndex: number;
  importedFile: { name: string; hands: number; errors: number } | null;
  importedReviews: ReviewTemplate[];
  onSignIn: () => void;
  onOpenRanges: () => void;
  onReviewChange: (index: number) => void;
}) {
  const { user, loading: authLoading } = useAuth();
  const canAnalyze = !!user && !user.isAnonymous;
  const availableReviews = importedReviews.length > 0 ? importedReviews : reviewTemplates;
  const scenario = availableReviews[scenarioIndex % availableReviews.length];
  const streets = ["Preflop", "Flop", "Turn", "River"] as const;
  const [street, setStreet] = useState(streets.indexOf(scenario.street));
  const [practiceMode, setPracticeMode] = useState<"replay" | "branch">("replay");
  const [branchSession, setBranchSession] = useState(() =>
    scenario.branchGraph ? startBranchSession(scenario.branchGraph) : null,
  );
  const [coachExpanded, setCoachExpanded] = useState(false);
  const [equityState, setEquityState] = useState<{
    requestKey: string;
    status: "ready" | "error";
    heroEquity?: number;
  } | null>(null);
  const [coachLoading, setCoachLoading] = useState(false);
  const [coachExplanation, setCoachExplanation] = useState("");
  const [coachError, setCoachError] = useState("");
  const visibleBoardCount = [0, 3, 4, 5][street];
  const currentDecision = scenario.decisions[streets[street]] ??
    scenario.decisions[scenario.street];
  const branchNode = scenario.branchGraph && branchSession &&
    practiceMode === "branch" ?
    getBranchNode(scenario.branchGraph, branchSession) : null;
  const branchRecommendedAction = branchNode?.actions.find(
    (action) => action.assessment === "recommended",
  )?.label ?? "";
  const activeDecision = branchNode ? {
    street: branchNode.street,
    pot: branchNode.pot,
    amountToCall: branchNode.amountToCall,
    prompt: branchNode.prompt,
    heroEquity: branchNode.heroEquity,
    requiredEquity: branchNode.requiredEquity,
    actions: branchNode.actions.map((action) => action.label),
    recommendedAction: branchRecommendedAction,
    coach: {
      lede: branchNode.coachNote.lede,
      summary: branchNode.coachNote.concept,
    },
  } : currentDecision ? {
    ...currentDecision,
    street: streets[street],
  } : null;
  const activeBoard = branchNode ?
    visibleBoard({ board: scenario.board }, branchNode) :
    scenario.board.slice(0, visibleBoardCount);
  const lastBranchStep = branchSession?.history.at(-1);
  const canVerifyRange = practiceMode === "replay" &&
    !!activeDecision && activeDecision.street === scenario.street &&
    scenario.range.value.length + scenario.range.call.length +
      scenario.range.bluff.length > 0;
  const equityRequest = canVerifyRange && activeDecision ?
    reviewEquityRequest(scenario.heroCards, activeBoard, scenario.range) : null;
  const equityRequestKey = equityRequest ? JSON.stringify(equityRequest) : "";

  useEffect(() => {
    if (!equityRequestKey || !user || user.isAnonymous) return;
    const controller = new AbortController();
    authenticatedFetch("/api/equity", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: equityRequestKey,
      signal: controller.signal,
    })
      .then((response) => response.json().then((body) => ({ response, body })))
      .then(({ response, body }) => {
        if (!response.ok) throw new Error(
          typeof body.message === "string" ? body.message : "PokerKit calculation failed.",
        );
        const result = parseEquityResponse(body);
        setEquityState({
          requestKey: equityRequestKey,
          status: "ready",
          heroEquity: result.heroEquity,
        });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setEquityState({
          requestKey: equityRequestKey,
          status: "error",
        });
      });
    return () => controller.abort();
  }, [equityRequestKey, user]);

  if (!activeDecision) return null;
  if (importedFile && importedReviews.length === 0) {
    return (
      <div className="view-shell">
        <div className="field-error tournament-error">
          No RiverLab hands could be imported from {importedFile.name}. {importedFile.errors} invalid hand record{importedFile.errors === 1 ? " was" : "s were"} rejected.
        </div>
      </div>
    );
  }

  const verifiedHeroEquity = equityState?.requestKey === equityRequestKey &&
    equityState.status === "ready" ?
    equityState.heroEquity ?? activeDecision.heroEquity : activeDecision.heroEquity;
  const requiredEquity = activeDecision.amountToCall === 0 ? 0 :
    activeDecision.amountToCall /
      (activeDecision.pot + activeDecision.amountToCall) * 100;
  const activeStreetIndex = streets.indexOf(activeDecision.street);
  const isBranchComplete = practiceMode === "branch" &&
    branchSession?.status !== "active";
  const isCorrect = practiceMode === "branch" ?
    lastBranchStep?.assessment === "recommended" :
    answer === activeDecision.recommendedAction;

  const selectMode = (mode: "replay" | "branch") => {
    setPracticeMode(mode);
    setCoachExpanded(false);
    setCoachExplanation("");
    setCoachError("");
    onReset();
    if (scenario.branchGraph) {
      setBranchSession(startBranchSession(scenario.branchGraph));
    }
  };

  const selectAction = (label: string) => {
    if (practiceMode !== "branch" || !scenario.branchGraph ||
      !branchSession || !branchNode) {
      onAnswer(label);
      return;
    }
    const action = branchNode.actions.find((candidate) => candidate.label === label);
    if (!action) return;
    setBranchSession(chooseBranchAction(
      scenario.branchGraph,
      branchSession,
      action.id,
    ));
    setCoachExpanded(false);
    setCoachExplanation("");
    setCoachError("");
  };

  const loadCoachExplanation = async () => {
    if (!user || user.isAnonymous || importedFile) return;
    setCoachExpanded(true);
    if (coachLoading || coachExplanation) return;

    setCoachLoading(true);
    setCoachError("");
    const equity = verifiedHeroEquity / 100;
    const callEv = equity * activeDecision.pot -
      (1 - equity) * activeDecision.amountToCall;
    const facts = {
      street: activeDecision.street,
      heroCards: scenario.heroCards.map((card) => `${card.rank}${card.suit}`),
      board: activeBoard.map((card) => `${card.rank}${card.suit}`),
      heroAction: lastBranchStep?.actionLabel ?? answer ?? "No action selected",
      recommendedAction: activeDecision.recommendedAction,
      grade: answer ? (isCorrect ? "Good" : "Reconsider") : null,
      confidence: {
        level: verifiedHeroEquity - requiredEquity > 8 ?
          "high" : "medium",
        reasons: ["Equity and threshold come from the review calculation."],
      },
      pot: activeDecision.pot,
      amountToCall: activeDecision.amountToCall,
      effectiveStack: scenario.effectiveStack,
      potOdds: (activeDecision.amountToCall /
        (activeDecision.pot + activeDecision.amountToCall)) * 100,
      requiredEquity,
      heroEquity: verifiedHeroEquity,
      equityAdvantage: verifiedHeroEquity - requiredEquity,
      spr: scenario.effectiveStack / Math.max(activeDecision.pot, 1),
      actions: [
        {
          action: activeDecision.recommendedAction,
          estimatedEv: callEv,
          evLoss: Math.max(0, -callEv),
        },
        {
          action: "Fold",
          estimatedEv: 0,
          evLoss: Math.max(0, callEv),
        },
      ],
      rangeSummary: {
        base: scenario.range.summary,
        source: scenario.range.source,
        isRangeSensitive: scenario.range.isRangeSensitive,
      },
      keyFactors: [
        `Hero equity exceeds required equity by ${(verifiedHeroEquity - requiredEquity).toFixed(1)} points.`,
        `Practice focus: ${scenario.practiceFocus}`,
      ],
    };

    try {
      const token = await user.getIdToken();
      const response = await fetch("/api/coach", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ facts }),
      });
      if (!response.ok || !response.body) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.message ?? "Coach explanation is unavailable.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        setCoachExplanation((current) => current + decoder.decode(value, { stream: true }));
      }
      setCoachExplanation((current) => current + decoder.decode());
    } catch (error) {
      setCoachError(error instanceof Error ? error.message : "Coach explanation failed.");
    } finally {
      setCoachLoading(false);
    }
  };

  return (
    <div className="dashboard-grid">
      <section className="content-column">
        <div className="section-heading">
          <div>
            <span className="eyebrow">{importedFile ? "Imported review" : "Tonight's review"}</span>
            <h2>{scenario.title}</h2>
            <p>{importedFile ? `${importedFile.name} · ${importedFile.hands} detected hands` : `${scenario.tableLabel} · ${scenario.handLabel}`}</p>
            <div className="review-brief">
              <span>{scenario.topic}</span>
              <span>{scenario.difficulty}</span>
              <p><strong>Goal</strong>{scenario.goal}</p>
            </div>
          </div>
          <div className="review-mode" aria-label="Review mode">
            <button
              className={practiceMode === "replay" ? "active" : ""}
              type="button"
              onClick={() => selectMode("replay")}
            >Replay</button>
            <button
              className={practiceMode === "branch" ? "active" : ""}
              type="button"
              disabled={!scenario.branchGraph}
              onClick={() => selectMode("branch")}
            >What-if</button>
          </div>
          <div className="review-navigation">
            {importedFile && importedReviews.length > 1 && (
              <>
                <button
                  className="icon-button"
                  type="button"
                  aria-label="Previous imported hand"
                  title="Previous hand"
                  onClick={() => onReviewChange((scenarioIndex - 1 + importedReviews.length) % importedReviews.length)}
                >
                  <ChevronLeft size={17} />
                </button>
                <span>{scenarioIndex % importedReviews.length + 1} / {importedReviews.length}</span>
                <button
                  className="icon-button"
                  type="button"
                  aria-label="Next imported hand"
                  title="Next hand"
                  onClick={() => onReviewChange((scenarioIndex + 1) % importedReviews.length)}
                >
                  <ChevronRight size={17} />
                </button>
              </>
            )}
            <button className="icon-button" type="button" aria-label="Reset hand" onClick={() => {
              setStreet(streets.indexOf(scenario.street));
              if (scenario.branchGraph) {
                setBranchSession(startBranchSession(scenario.branchGraph));
              }
              setCoachExpanded(false);
              setCoachExplanation("");
              onReset();
            }}>
              <RotateCcw size={17} />
            </button>
          </div>
        </div>

        <div className="poker-table-card">
          <div className="table-toolbar">
            <div className="table-stat"><span>Pot</span><strong>{activeDecision.pot.toLocaleString()}</strong></div>
            <div className="table-stat"><span>Effective stack</span><strong>{scenario.effectiveStack.toLocaleString()}</strong></div>
            <div className="table-stat"><span>Street</span><strong>{activeDecision.street}</strong></div>
          </div>

          <div className={`poker-table ${scenario.seats.length >= 8 ? "poker-table--full" : ""}`}>
            {scenario.seats.map((seat, seatIndex) => {
              const heroIndex = scenario.seats.findIndex((candidate) => candidate.isHero);
              const stepsBeforeHero = (heroIndex - seatIndex + scenario.seats.length) % scenario.seats.length;
              const angle = (90 - stepsBeforeHero * (360 / scenario.seats.length)) * (Math.PI / 180);
              const style = {
                left: `${50 + Math.cos(angle) * 40}%`,
                top: `${50 + Math.sin(angle) * 39}%`,
              };
              const folded = !!seat.foldedOn &&
                streets.indexOf(seat.foldedOn) <= activeStreetIndex;
              return (
                <div
                  className={`player table-seat ${seat.isHero ? "table-seat--hero" : ""} ${folded ? "table-seat--folded" : ""}`}
                  key={`${seat.position}-${seat.name}`}
                  style={style}
                  title={`${seat.position}: ${seat.name}, ${seat.stackBb} BB${folded ? ", folded" : ""}`}
                  aria-label={`${seat.position}, ${seat.name}, ${seat.stackBb} big blinds${folded ? ", folded" : ", active"}`}
                >
                  <span className="player-tag">{seat.position}</span>
                  {seat.position === "BTN" && <span className="dealer-button" aria-label="Dealer button">D</span>}
                  {seat.isHero ? (
                    <>
                      <div className="hero-cards">
                        {scenario.heroCards.length > 0 ? scenario.heroCards.map((card) => <PokerCard key={`${card.rank}${card.suit}`} {...card} />) : <div className="hidden-cards" aria-label={`${seat.name} hole cards hidden`}><i /><i /></div>}
                      </div>
                      <div className="hero-label"><strong>{seat.name} · {seat.position}</strong><span>{seat.stackBb} BB</span></div>
                    </>
                  ) : (
                    <>
                      <strong>{seat.name}</strong>
                      <small>{seat.stackBb} BB</small>
                      <div className="hidden-cards"><i /><i /></div>
                      {folded && <span className="folded-badge">Folded</span>}
                    </>
                  )}
                </div>
              );
            })}

            <div className="board">
              {activeBoard.map((card) => <PokerCard key={`${card.rank}${card.suit}`} {...card} />)}
              {activeBoard.length === 0 && <span className="board-waiting">Hole cards only</span>}
            </div>
            <div className="pot-chip"><span>POT</span><strong>{activeDecision.pot.toLocaleString()}</strong></div>
          </div>

          <div className="street-progress" aria-label="Replay progress">
            {streets.map((label, index) => (
              <button
                key={label}
                className={`progress-step ${index < activeStreetIndex ? "progress-step--done" : ""} ${index === activeStreetIndex ? "progress-step--active" : ""}`}
                onClick={() => {
                  setStreet(index);
                  setCoachExpanded(false);
                  setCoachExplanation("");
                  setCoachError("");
                  onReset();
                }}
                disabled={practiceMode === "branch" || !scenario.decisions[label]}
                type="button"
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {scenario.decisionsRecorded && scenario.decisionsRecorded.length > 0 && (
          <section className="decision-ledger" aria-label="Decision grade ledger">
            <div className="panel-heading"><strong>Decision ledger</strong><span>Versioned RiverLab evidence</span></div>
            {scenario.decisionsRecorded.map((decision) => (
              <article className={`decision-ledger-row decision-ledger-row--${decision.grade}`} key={decision.id}>
                <div className="decision-ledger-main">
                  <span>{decision.street}</span>
                  <strong>{decision.action}{decision.amount !== undefined ? ` ${decision.amount}` : ""}</strong>
                  <em>{decision.grade}</em>
                  <small>{decision.gradeSource === "solver"
                    ? `Solver v${decision.solverVersion ?? "?"} · high confidence`
                    : decision.gradeSource === "solver-provisional"
                      ? `Solver v${decision.solverVersion ?? "?"} · provisional`
                      : "Heuristic · low confidence"}</small>
                </div>
                <p>{decision.referenceAction
                  ? `Reference: ${decision.referenceAction}${decision.referenceAmount !== undefined ? ` ${decision.referenceAmount}` : ""}${decision.evLoss !== undefined ? ` · EV loss ${decision.evLoss.toFixed(3)}` : ""}`
                  : "Reference unavailable"}</p>
                <ul>{decision.evidence.map((reason) => <li key={reason}>{reason}</li>)}</ul>
              </article>
            ))}
          </section>
        )}

        {scenario.result && activeDecision.street === scenario.street && (
          <section className="hand-result review-hand-result" aria-label="Imported hand result">
            <div className="hand-result-heading">
              <div>
                <span className="eyebrow">Completed hand</span>
                <h4>{scenario.result.showdown ? "Showdown result" : "Pot awarded"}</h4>
              </div>
              <strong>{scenario.result.totalPot.toLocaleString()} pot</strong>
            </div>
            <p className="hand-result-summary">
              {scenario.result.pots.length > 0
                ? scenario.result.pots.flatMap((pot) => pot.winners.map((winner) =>
                  `${pot.label}: ${winner.name === "You" ? "You win" : `${winner.name} wins`} ${winner.amountWon.toLocaleString()}${winner.handName ? ` with ${winner.handName}` : ""}`,
                )).join("; ")
                : scenario.result.winners.map((winner) =>
                  `${winner.name === "You" ? "You win" : `${winner.name} wins`} ${winner.amountWon.toLocaleString()}${winner.handName ? ` with ${winner.handName}` : ""}`,
                ).join("; ") || "No winner data was included in this export."}
            </p>
            {scenario.result.board.length > 0 && (
              <div className="hand-result-board" aria-label="Final community cards">
                <span>Board</span>
                <div>
                  {scenario.result.board.map((card) => (
                    <PokerCard key={`${card.rank}${card.suit}`} {...card} />
                  ))}
                </div>
              </div>
            )}
            <div className="hand-result-players">
              {scenario.result.players.map((player) => {
                const winner = scenario.result?.winners.find((candidate) =>
                  candidate.seat === player.seat,
                );
                return (
                  <div className={`hand-result-player ${winner ? "hand-result-player--winner" : ""} ${player.folded ? "hand-result-player--folded" : ""}`} key={player.seat}>
                    <strong>{player.name}</strong>
                    <span>{player.folded
                      ? "Folded"
                      : winner
                        ? `Winner${player.handName ? ` · ${player.handName}` : ""}`
                        : player.handName
                          ? `Showed ${player.handName}`
                          : scenario.result?.showdown
                            ? "Reached showdown"
                            : "Active at pot award"}</span>
                    {player.holeCards.length === 2 && !player.folded ? (
                      <div className="result-hole-cards" aria-label={`${player.name} shown cards`}>
                        {player.holeCards.map((card) => <PokerCard key={`${card.rank}${card.suit}`} {...card} />)}
                      </div>
                    ) : !player.folded ? <small>Cards not included in export</small> : null}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {!importedFile && <div className="decision-panel">
          <div className="decision-copy">
            <span className="eyebrow">Decision point · {activeDecision.street}</span>
            <h3>{activeDecision.prompt}</h3>
            <p>Required equity: <strong>{requiredEquity.toFixed(1)}%</strong> · Hero equity vs range: <strong>{verifiedHeroEquity.toFixed(1)}%</strong></p>
          </div>
          <div className="decision-actions">
            {activeDecision.actions.map((label) => (
              <button
                key={label}
                className={`decision-button ${answer === label ? "decision-button--selected" : ""}`}
                onClick={() => selectAction(label)}
                disabled={isBranchComplete}
                type="button"
              >
                {label}
              </button>
            ))}
          </div>
          {(answer || (practiceMode === "branch" && lastBranchStep)) && (
            <div className={`feedback ${isCorrect ? "feedback--good" : lastBranchStep?.assessment === "acceptable" ? "feedback--neutral" : "feedback--warning"}`}>
              <strong>{practiceMode === "branch" ?
                `${lastBranchStep?.actionLabel}: ${lastBranchStep?.assessment === "recommended" ? "Strong line" : lastBranchStep?.assessment === "acceptable" ? "Playable alternative" : "Reconsider"}` :
                isCorrect ? "Correct action" : "Reconsider the line"}</strong>
              <p>
                {practiceMode === "branch" ? lastBranchStep?.feedback :
                  isCorrect ?
                    `${activeDecision.recommendedAction} reaches the profitable branch with ${verifiedHeroEquity.toFixed(1)}% equity against the displayed range.` :
                    `Against this range, ${activeDecision.recommendedAction.toLowerCase()} performs best. Compare the EV of continuing with ${verifiedHeroEquity.toFixed(1)}% equity against the ${requiredEquity.toFixed(1)}% threshold.`}
              </p>
              {practiceMode === "branch" && isBranchComplete && branchSession && (
                <strong className="branch-score">Branch score: {branchScore(branchSession)}%</strong>
              )}
            </div>
          )}
        </div>}
      </section>

      <aside className="right-column" aria-label="Hand review analysis">
        <section className="coach-panel">
          <div className="coach-title">
            <span className="coach-icon"><Sparkles size={17} /></span>
            <div><strong>Coach note</strong><small>{importedFile ? "Recorded hand" : "Calculated context"}</small></div>
          </div>
          {importedFile ? (
            <>
              <p className="coach-lede">Analysis not yet available</p>
              <p>Imported hands need an opponent range estimate and verified analysis before AI coaching, even after signing in.</p>
            </>
          ) : (
            <>
              <p className="coach-lede">{activeDecision.coach.lede}</p>
              <p>{activeDecision.coach.summary}</p>
              {coachExpanded && canAnalyze && (
                <div className="coach-expanded">
                  <p>The recommendation assumes the villain range shown below. Tightening it materially can change which action is best.</p>
                  {coachLoading && <p className="coach-status">Coach is reading the verified facts...</p>}
                  {coachExplanation && <p className="coach-ai-response">{coachExplanation}</p>}
                  {coachError && <p className="coach-error">{coachError}</p>}
                </div>
              )}
              <div className="coach-metric"><span>{practiceMode === "branch" ? "Branch path" : "Confidence"}</span><strong>{practiceMode === "branch" ? `${branchSession?.history.length ?? 0} ${(branchSession?.history.length ?? 0) === 1 ? "decision" : "decisions"}` : verifiedHeroEquity - requiredEquity > 8 ? "High" : "Medium"}</strong></div>
            </>
          )}
          {!canAnalyze ? (
            <button className="primary-button review-signin" type="button" disabled={authLoading} onClick={onSignIn}>
              <Sparkles size={15} />Sign in to analyze
            </button>
          ) : !importedFile && (
            <button className="coach-link" type="button" onClick={() => {
              if (coachExpanded) setCoachExpanded(false);
              else void loadCoachExplanation();
            }} disabled={coachLoading}>{coachExpanded ? "Hide details" : "Open full explanation"} <ChevronRight size={15} /></button>
          )}
        </section>

        {!importedFile && <section className="metric-row">
          <div><Flame size={17} /><span>Review streak</span><strong>6 hands</strong></div>
          <div><Activity size={17} /><span>Decision score</span><strong>78</strong></div>
        </section>}

        <section className="range-panel">
          <div className="panel-heading"><strong>Villain range</strong><span>{importedFile ? "Not calculated" : `${rangeComboCount(scenario.range, [...scenario.heroCards, ...activeBoard])} of ${rangeComboCount(scenario.range)} combos`}</span></div>
          {importedFile ? (
            <>
              <p className="range-summary">No opponent range was estimated for this hand. Enter your own assumptions in the equity calculator.</p>
              <button className="coach-link" type="button" onClick={onOpenRanges}>Open equity calculator <ChevronRight size={15} /></button>
            </>
          ) : (
            <>
              <p className="range-summary">{scenario.range.summary}</p>
              <div className="range-matrix range-matrix--review" aria-label="Opponent range matrix">
                {rangeRows(scenario.range, [...scenario.heroCards, ...activeBoard]).flat().map((cell) => (
                  <span
                    className={`range-matrix-cell ${cell.category ? `range-matrix-cell--${cell.category}` : ""} ${cell.blocked ? "range-matrix-cell--blocked" : ""} ${cell.partiallyBlocked ? "range-matrix-cell--partial" : ""}`}
                    key={cell.label}
                    title={cell.blocked ? `${cell.label}: impossible from known cards` : cell.category ? `${cell.label}: ${cell.combos} available combos, ${cell.category}` : `${cell.label}: ${cell.combos} available combos, outside modeled range`}
                    aria-label={cell.blocked ? `${cell.label}, blocked by known cards` : cell.category ? `${cell.label}, ${cell.combos} combos, ${cell.category}` : `${cell.label}, ${cell.combos} combos, outside modeled range`}
                  >{cell.label}</span>
                ))}
              </div>
              <div className="range-legend">
                <span><i className="raise" />Value {rangeCategoryCount(scenario.range, "value", [...scenario.heroCards, ...activeBoard])}</span>
                <span><i className="call" />Call {rangeCategoryCount(scenario.range, "call", [...scenario.heroCards, ...activeBoard])}</span>
                <span><i className="bluff" />Bluff {rangeCategoryCount(scenario.range, "bluff", [...scenario.heroCards, ...activeBoard])}</span>
                <span><i className="known" />Removed / blocked</span>
              </div>
              <p className="range-removal-note">Striped cells lose known-card combos. Dark cells are impossible.</p>
              <div className="range-context">
                <span>{scenario.range.confidence} confidence</span>
                <span>{scenario.range.isRangeSensitive ? "Range-sensitive" : "Stable range"}</span>
                <span>{scenario.range.source}</span>
              </div>
              <ul className="range-rationale">
                {scenario.range.rationale.map((reason) => <li key={reason}>{reason}</li>)}
              </ul>
            </>
          )}
        </section>

        <AdSlot placement="sidebar" />

        {!importedFile && <section className="next-drill">
          <div className="next-drill-icon"><Play size={16} /></div>
          <div><span>Next drill</span><strong>River bluff catching</strong><small>8 min · 10 decisions</small></div>
          <ChevronRight size={17} />
        </section>}
      </aside>
    </div>
  );
}

function ProgressView({ ownerId }: { ownerId?: string }) {
  const [history, setHistory] = useState<TournamentHandHistory[]>(() =>
    cachedTournamentHistory(ownerId),
  );
  const [storageStatus, setStorageStatus] = useState(() => tournamentHistoryStorageStatus(ownerId));
  useEffect(() => {
    const refresh = () => {
      setHistory(cachedTournamentHistory(ownerId));
      setStorageStatus(tournamentHistoryStorageStatus(ownerId));
      void loadTournamentHistory(ownerId).then((hands) => {
        setHistory(hands);
        setStorageStatus(tournamentHistoryStorageStatus(ownerId));
      });
    };
    refresh();
    return subscribeTournamentHistory(refresh, ownerId);
  }, [ownerId]);
  const stats = tournamentProgress(history);
  const botDrill = recommendBotDrill(stats.botAnalytics);
  const maxDayHands = Math.max(1, ...stats.days.map((day) => day.hands));
  const maxNetChips = Math.max(1, ...stats.days.map((day) => Math.abs(day.netChips ?? 0)));
  const formatNetChips = (chips: number | null) => chips === null
    ? "No samples" : `${chips > 0 ? "+" : ""}${chips.toLocaleString()}`;
  const formatTime = (milliseconds: number | null) => milliseconds === null
    ? "No samples" : milliseconds < 1_000
      ? `${milliseconds} ms` : `${(milliseconds / 1_000).toFixed(milliseconds < 10_000 ? 1 : 0)} s`;

  return (
    <div className="view-shell progress-view">
      <div className="view-heading">
        <div>
          <span className="eyebrow">Player data over time</span>
          <h2>Progress</h2>
          <p>Tracked locally from completed RiverLab tournament hands.</p>
        </div>
        <span className="streak-chip"><Activity size={15} /> {storageStatus.handCount}/{storageStatus.handLimit} hands · {formatStorageBytes(storageStatus.bytesUsed)}</span>
      </div>

      {storageStatus.lastError && <div className="field-error">History storage error: {storageStatus.lastError}</div>}
      {storageStatus.evictedHands > 0 && <div className="storage-notice">Oldest {storageStatus.evictedHands} hand{storageStatus.evictedHands === 1 ? "" : "s"} evicted by the 500-hand or 100 MB retention limit.</div>}
      {stats.hands === 0 ? (
        <section className="progress-empty">
          <BarChart3 size={30} />
          <h3>No tournament history yet</h3>
          <p>Complete a hand in Tournament Lab or import a RiverLab history file to begin tracking.</p>
        </section>
      ) : (
        <>
          <section className="progress-metrics" aria-label="Player summary metrics">
            <article><span>Hands tracked</span><strong>{stats.hands}</strong><small>{stats.decisions} timed decisions</small></article>
            <article><span>Hands won</span><strong>{stats.winRate}%</strong><small>{stats.wins} wins</small></article>
            <article><span>Net chips</span><strong className={stats.netChips === null || stats.netChips >= 0 ? "progress-positive" : "progress-negative"}>{formatNetChips(stats.netChips)}</strong><small>{stats.chipSamples > 0 ? `${stats.chipSamples} hands with stack data` : "No ending-stack data"}</small></article>
            <article><span>Average decision</span><strong>{formatTime(stats.averageDecisionMs)}</strong><small>{stats.fastestDecisionMs === null ? "No timing data" : `${formatTime(stats.fastestDecisionMs)} fastest`}</small></article>
          </section>

          <div className="progress-grid">
            <section className="progress-panel progress-panel--wide">
              <div className="panel-heading"><strong>Daily results</strong><span>Older to newer</span></div>
              <div className="progress-chart" aria-label="Daily hands and win rate">
                {stats.days.slice(-21).map((day) => (
                  <div className="progress-day" key={day.day} title={`${day.day}: ${day.hands} hands, ${day.winRate}% win rate`}>
                    <div className="progress-day-bars">
                      <span className="progress-day-volume" style={{ height: `${Math.max(6, day.hands / maxDayHands * 100)}%` }} />
                      <span className="progress-day-net" style={{ height: `${Math.max(day.netChips === null ? 0 : 4, Math.abs(day.netChips ?? 0) / maxNetChips * 100)}%` }} data-negative={(day.netChips ?? 0) < 0} />
                    </div>
                    <strong>{day.winRate}%</strong>
                    <small>{day.day === "Unknown" ? "N/A" : day.day.slice(5)}</small>
                  </div>
                ))}
              </div>
              <div className="progress-legend"><span><i className="progress-volume-key" />Hands</span><span><i className="progress-net-key" />Net chips magnitude</span></div>
            </section>

            <section className="progress-panel">
              <div className="panel-heading"><strong>Decision quality</strong><span>RiverLab reference · {stats.gradedDecisions} graded</span></div>
              <div className="progress-grade-summary">
                <div className="progress-grade progress-grade--good"><span>Good</span><strong>{stats.gradeRates.good}</strong></div>
                <div className="progress-grade progress-grade--acceptable"><span>Acceptable</span><strong>{stats.gradeRates.acceptable}</strong></div>
                <div className="progress-grade progress-grade--poor"><span>Poor</span><strong>{stats.gradeRates.poor}</strong></div>
                <div className="progress-grade"><span>Ungraded</span><strong>{stats.gradeRates.ungraded}</strong></div>
              </div>
              <div className="progress-stat-list progress-stat-list--compact">
                <div><span>Verified solver</span><strong>{stats.gradeSources.solver}</strong></div>
                <div><span>Provisional solver</span><strong>{stats.gradeSources.solverProvisional}</strong></div>
                <div><span>Heuristic</span><strong>{stats.gradeSources.heuristic}</strong></div>
                <div><span>Average solver EV loss</span><strong>{stats.averageSolverEvLoss === null ? "N/A" : stats.averageSolverEvLoss.toFixed(2)}</strong></div>
              </div>
              <div className="progress-evidence-context">
                <div className="progress-evidence-heading">
                  <span>Evidence context</span>
                  <strong>{stats.solverCoverage}% solver-backed</strong>
                </div>
                <div className="progress-evidence-track" aria-label={`${stats.solverCoverage}% of graded decisions are solver-backed`}>
                  <span style={{ width: `${stats.verifiedSolverCoverage}%` }} data-level="verified" />
                  <span style={{ width: `${Math.max(0, stats.solverCoverage - stats.verifiedSolverCoverage)}%` }} data-level="provisional" />
                </div>
                <dl>
                  <div>
                    <dt><i data-level="verified" />Verified solver</dt>
                    <dd>Convergence checks passed; suitable for verified coaching and Gemini input.</dd>
                  </div>
                  <div>
                    <dt><i data-level="provisional" />Provisional solver</dt>
                    <dd>EV data is available, but quality thresholds did not pass. Treat as directional only.</dd>
                  </div>
                  <div>
                    <dt><i data-level="heuristic" />Heuristic</dt>
                    <dd>Deterministic hand-strength, position, and pot-odds reference where solver evidence was unavailable.</dd>
                  </div>
                </dl>
                <p>EV loss is the chip difference between the best solver action and the action taken. Lower is better; zero means no modeled EV was lost.</p>
              </div>
              <div className="progress-grade-streets">
                {stats.gradeByStreet.map((street) => (
                  <div key={street.street}>
                    <strong>{street.street[0].toUpperCase() + street.street.slice(1)}</strong>
                    <span>G {street.good}</span><span>A {street.acceptable}</span><span>P {street.poor}</span><span>U {street.ungraded}</span>
                  </div>
                ))}
              </div>
              <p className="progress-grade-note">Solver grades require converged, range-explicit evidence. Other decisions retain the deterministic heuristic source.</p>
            </section>

            <section className="progress-panel">
              <div className="panel-heading"><strong>Decision pace</strong><span>Human actions only</span></div>
              <div className="progress-stat-list">
                <div><span>Average</span><strong>{formatTime(stats.averageDecisionMs)}</strong></div>
                <div><span>Fastest</span><strong>{formatTime(stats.fastestDecisionMs)}</strong></div>
                <div><span>Slowest</span><strong>{formatTime(stats.slowestDecisionMs)}</strong></div>
                <div><span>Timed decisions</span><strong>{stats.decisions}</strong></div>
                {stats.gradePace.map((entry) => (
                  <div key={entry.grade}><span>{entry.grade[0].toUpperCase() + entry.grade.slice(1)} grade pace</span><strong>{formatTime(entry.averageDecisionMs)}</strong></div>
                ))}
              </div>
            </section>

            <section className="progress-panel">
              <div className="panel-heading"><strong>Street pace</strong><span>Actions and decision timing</span></div>
              <StreetPaceChart series={stats.decisionSeries} formatTime={formatTime} />
              <div className="progress-street-list">
                {stats.streetPace.map((street) => (
                  <article key={street.street}>
                    <div className="progress-street-heading">
                      <div><strong>{street.street[0].toUpperCase() + street.street.slice(1)}</strong><small>{street.actions} actions · {street.decisions} timed</small></div>
                      <span className={street.deltaPercent !== null && street.deltaPercent > 0 ? "progress-slower" : "progress-faster"}>
                        {street.deltaPercent === null ? "No timing samples" : `${street.deltaPercent > 0 ? "+" : ""}${street.deltaPercent}% vs average`}
                      </span>
                    </div>
                    <div className="progress-street-metrics">
                      <span>Average <strong>{formatTime(street.averageMs)}</strong></span>
                      <span>Median <strong>{formatTime(street.medianMs)}</strong></span>
                      <span>P90 <strong>{formatTime(street.p90Ms)}</strong></span>
                      <span>Range <strong>{street.fastestMs === null ? "No samples" : `${formatTime(street.fastestMs)}–${formatTime(street.slowestMs)}`}</strong></span>
                    </div>
                  </article>
                ))}
                <div className="progress-showdown-count"><span>Showdowns reached</span><strong>{stats.showdowns}</strong></div>
              </div>
            </section>

            {botDrill && (
              <section className="progress-panel progress-panel--wide progress-drill-callout">
                <div className="progress-drill-icon"><Play size={18} /></div>
                <div>
                  <span className="eyebrow">Next opponent drill</span>
                  <h3>{botDrill.title}</h3>
                  <p>{botDrill.reason}</p>
                  <small>{botDrill.focus} · {botDrill.samples} observations · RiverLab profiles only</small>
                </div>
                <a className="primary-button" href="/?view=dojo">Open Dojo <ChevronRight size={16} /></a>
              </section>
            )}

            <section className="progress-panel progress-panel--wide">
              <div className="panel-heading"><strong>Bot tells</strong><span>Observed tendencies · sample-aware</span></div>
              {stats.botAnalytics.length === 0 ? (
                <p className="progress-grade-note">Complete tournament hands with diagnostic bot actions to populate profile tendencies.</p>
              ) : (
                <div className="progress-bot-grid">
                  {stats.botAnalytics.map((profile) => (
                    <article className="progress-bot-profile" key={profile.profileId}>
                      <div className="progress-bot-heading">
                        <div><strong>{profile.profileId.replaceAll("-", " ")}</strong><small>{profile.hands} hands · {profile.preflopDecisions} preflop decisions</small></div>
                        <span>{profile.vpip}% VPIP</span>
                      </div>
                      <div className="progress-bot-stats">
                        <div><span>PFR</span><strong>{profile.pfr}%</strong></div>
                        <div><span>3-bet</span><strong>{profile.threeBet}%</strong></div>
                        <div><span>Fold to 3-bet <small>{profile.foldToThreeBetOpportunities} opp.</small></span><strong>{profile.foldToThreeBet}%</strong></div>
                        <div><span>C-bet <small>{profile.cBetOpportunities} opp.</small></span><strong>{profile.cBet}%</strong></div>
                        <div><span>Flop continue</span><strong>{profile.flopContinue}%</strong></div>
                        <div><span>Wet call</span><strong>{profile.wetBoardCall}%</strong></div>
                      </div>
                      <div className="progress-bot-positions">
                        {profile.positions.slice(0, 4).map((position) => (
                          <div key={position.position}>
                            <strong>{position.position.replaceAll("-", " ")}</strong>
                            <span>{position.opportunities} opp.</span>
                            <span>{position.vpip}% VPIP</span>
                            <span>{position.pfr}% PFR</span>
                            <span>{position.threeBet}% 3-bet</span>
                          </div>
                        ))}
                      </div>
                      <p>Observed tournament behavior for this RiverLab profile. It is not a solver recommendation or a universal player tendency.</p>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className="progress-panel progress-panel--wide">
              <div className="panel-heading"><strong>Recent hands</strong><span>Latest 12 local records</span></div>
              <div className="progress-table" role="table" aria-label="Recent tracked hands">
                <div className="progress-table-row progress-table-head" role="row"><span>Hand</span><span>Date</span><span>Result</span><span>Net chips</span><span>Pot</span><span>Decision</span></div>
                {stats.recentHands.map((hand) => (
                  <div className="progress-table-row" role="row" key={hand.id}>
                    <strong>#{hand.handNumber} · {hand.tableId}</strong>
                    <span>{hand.date ? new Date(hand.date).toLocaleDateString() : "Unknown"}</span>
                    <span>{hand.won ? "Won" : "Lost / folded"}</span>
                    <span className={hand.netChips === null || hand.netChips >= 0 ? "progress-positive" : "progress-negative"}>{formatNetChips(hand.netChips)}</span>
                    <span>{hand.pot.toLocaleString()}</span>
                    <span>{formatTime(hand.averageDecisionMs)}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}

const streetChartColors = {
  preflop: "#d08b35",
  flop: "#26745e",
  turn: "#4779a8",
  river: "#b95f56",
} as const;

function StreetPaceChart({
  series,
  formatTime,
}: {
  series: Array<{
    index: number;
    handNumber: number;
    tableId: string;
    street: keyof typeof streetChartColors;
    decisionMs: number;
    timestamp: string;
  }>;
  formatTime: (milliseconds: number | null) => string;
}) {
  if (series.length === 0) {
    return <div className="progress-line-empty">No timed decisions yet.</div>;
  }
  const width = 720;
  const height = 230;
  const padding = { top: 18, right: 16, bottom: 30, left: 48 };
  const maxTime = Math.max(1, ...series.map((point) => point.decisionMs));
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const x = (index: number) => padding.left +
    (series.length === 1 ? plotWidth / 2 : index / (series.length - 1) * plotWidth);
  const y = (milliseconds: number) => padding.top + plotHeight -
    milliseconds / maxTime * plotHeight;
  const streets = ["preflop", "flop", "turn", "river"] as const;

  return (
    <div className="progress-line-chart">
      <div className="progress-line-legend">
        {streets.map((street) => (
          <span key={street}><i style={{ background: streetChartColors[street] }} />{street}</span>
        ))}
        <small>Last {series.length} timed decisions</small>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Decision time by street over recent hands">
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const lineY = padding.top + plotHeight * ratio;
          const value = maxTime * (1 - ratio);
          return (
            <g key={ratio}>
              <line className="progress-chart-grid" x1={padding.left} x2={width - padding.right} y1={lineY} y2={lineY} />
              <text className="progress-chart-label" x={padding.left - 7} y={lineY + 3} textAnchor="end">{formatTime(Math.round(value))}</text>
            </g>
          );
        })}
        {streets.map((street) => {
          const points = series.filter((point) => point.street === street);
          if (points.length === 0) return null;
          const path = points.map((point, pointIndex) =>
            `${pointIndex === 0 ? "M" : "L"} ${x(point.index)} ${y(point.decisionMs)}`,
          ).join(" ");
          return (
            <g key={street}>
              <path d={path} fill="none" stroke={streetChartColors[street]} strokeWidth="2.25" />
              {points.map((point) => (
                <circle key={`${point.timestamp}-${point.index}`} cx={x(point.index)} cy={y(point.decisionMs)} r="4" fill={streetChartColors[street]} stroke="#fff" strokeWidth="2">
                  <title>{`${street}: ${formatTime(point.decisionMs)} · Hand ${point.handNumber} · ${point.tableId}`}</title>
                </circle>
              ))}
            </g>
          );
        })}
        <text className="progress-chart-axis" x={padding.left} y={height - 6}>Older</text>
        <text className="progress-chart-axis" x={width - padding.right} y={height - 6} textAnchor="end">Recent</text>
      </svg>
    </div>
  );
}

function DojoView({ onSignIn }: { onSignIn: () => void }) {
  const { user } = useAuth();
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoLoading, setVideoLoading] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [lessons, setLessons] = useState([
    { stage: "Early stage", title: "Open by position", progress: 72, prompt: "UTG opens 9 BB effective. Choose the profitable opening range." },
    { stage: "Bubble", title: "ICM pressure", progress: 28, prompt: "A short stack covers 3 BB. Decide which medium-stack opens survive the bubble." },
    { stage: "Final table", title: "Big-stack leverage", progress: 0, prompt: "Pressure a medium stack without risking the ladder against the other big stack." },
    { stage: "Heads-up", title: "Range adaptation", progress: 0, prompt: "The opponent folds too often to button 3-bets. Build the adjustment." },
  ]);
  const [activeLesson, setActiveLesson] = useState<number | null>(null);
  const current = activeLesson === null ? null : lessons[activeLesson];

  useEffect(() => {
    if (!user || activeLesson === null) return;
    let cancelled = false;
    void (async () => {
      setVideoLoading(true);
      setVideoError(null);
      try {
        const token = await user.getIdToken();
        const response = await fetch("/api/lessons/opening-ranges", {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        const body = await response.json() as {
          steps?: Array<{ type?: string; videoUrl?: string | null }>;
          message?: string;
        };
        if (!response.ok) throw new Error(body.message ?? "Premium video unavailable.");
        if (!cancelled) {
          setVideoUrl(body.steps?.find((step) => step.type === "video")?.videoUrl ?? null);
        }
      } catch (error) {
        if (!cancelled) {
          setVideoError(error instanceof Error ? error.message : "Premium video unavailable.");
          setVideoUrl(null);
        }
      } finally {
        if (!cancelled) setVideoLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, activeLesson]);

  return (
    <div className="view-shell">
      <div className="view-heading">
        <div><span className="eyebrow">Road to the final table</span><h2>Choose your next skill</h2></div>
        <span className="streak-chip"><Flame size={15} /> 4-day streak</span>
      </div>
      <div className="lesson-grid">
        {lessons.map((lesson, index) => (
          <button className={`lesson-card ${activeLesson === index ? "lesson-card--active" : ""}`} type="button" key={lesson.stage} onClick={() => setActiveLesson(index)}>
            <span className="lesson-number">0{index + 1}</span>
            <small>{lesson.stage}</small>
            <strong>{lesson.title}</strong>
            <div className="lesson-progress"><span style={{ width: `${lesson.progress}%` }} /></div>
            <div className="lesson-footer"><span>{lesson.progress}% mastered</span><Play size={15} /></div>
          </button>
        ))}
      </div>
      {current && activeLesson !== null && (
        <section className="lesson-session">
          <div><span className="eyebrow">Interactive drill</span><h3>{current.title}</h3><p>{current.prompt}</p></div>
          <div className="lesson-options">
            {["Play tight", "Continue balanced", "Pressure wider"].map((option) => (
              <button className="decision-button" key={option} type="button" onClick={() => {
                setLessons((items) => items.map((item, index) => index === activeLesson ? { ...item, progress: Math.min(100, item.progress + 8) } : item));
              }}>{option}</button>
            ))}
          </div>
          <section className="premium-video" aria-label="Premium lesson video">
            <div className="premium-video-heading">
              <div><span className="eyebrow">Member video</span><h4>From UTG to the button</h4></div>
              <span className="premium-badge">Premium</span>
            </div>
            {!user ? (
              <div className="premium-video-lock">
                <span><Play size={22} /></span>
                <strong>Sign in to watch</strong>
                <p>Your drills remain available. Video access is reserved for RiverLab accounts.</p>
                <button className="primary-button" type="button" onClick={onSignIn}>Sign in</button>
              </div>
            ) : videoLoading ? (
              <div className="premium-video-state">Loading video…</div>
            ) : videoError ? (
              <div className="premium-video-state premium-video-state--error">{videoError}</div>
            ) : videoUrl ? (
              <video className="premium-video-player" controls preload="metadata" src={videoUrl} />
            ) : (
              <div className="premium-video-state">This video is not configured for the current environment.</div>
            )}
          </section>
          <div className="lesson-reward"><Sparkles size={16} /><span>Complete a decision to advance mastery and add it to your review queue.</span></div>
        </section>
      )}
      <AdSlot placement="feed" />
    </div>
  );
}

function TournamentView({ onSignIn }: { onSignIn: () => void }) {
  const { user } = useAuth();
  const defaultPreset = tournamentPresets.find(
    (preset) => preset.id === "classic-24",
  ) ?? tournamentPresets[0];
  const [selectedPresetId, setSelectedPresetId] = useState(defaultPreset.id);
  const [startingStackBb, setStartingStackBb] = useState("100");
  const [botMix, setBotMix] = useState<Record<string, number>>(
    Object.fromEntries(defaultPreset.botMix.map((entry) => [
      entry.templateId,
      entry.percentage,
    ])),
  );
  const [run, setRun] = useState<TournamentSnapshot | null>(null);
  const [tournamentPending, setTournamentPending] = useState<"start" | "act" | "next-hand" | null>(null);
  const [tournamentError, setTournamentError] = useState<string | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [handHistory, setHandHistory] = useState<TournamentHandHistory[]>([]);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [exportingHistory, setExportingHistory] = useState(false);
  const [betAmount, setBetAmount] = useState<number | null>(null);
  const liveTableRef = useRef<HTMLElement>(null);
  const tournamentBusy = tournamentPending !== null;
  const selectedPreset = tournamentPresets.find(
    (preset) => preset.id === selectedPresetId,
  ) ?? defaultPreset;
  const stackBb = Number(startingStackBb);
  const stackIsValid = startingStackBb !== "" && Number.isInteger(stackBb)
    && stackBb >= 1 && stackBb <= 1_000;
  const botMixEntries = Object.entries(botMix).map(([templateId, percentage]) => ({
    templateId,
    percentage,
  }));
  const botMixTotal = botMixEntries.reduce(
    (total, entry) => total + entry.percentage,
    0,
  );
  const botAllocation = allocateBotMix(botMixEntries, selectedPreset.fieldSize);
  const selectPreset = (presetId: string) => {
    const preset = tournamentPresets.find((candidate) => candidate.id === presetId);
    if (!preset) return;
    setSelectedPresetId(presetId);
    setBotMix(Object.fromEntries(preset.botMix.map((entry) => [
      entry.templateId,
      entry.percentage,
    ])));
    setRun(null);
  };
  const setBotPercentage = (templateId: string, percentage: number) => {
    setBotMix((current) => ({ ...current, [templateId]: percentage }));
  };
  const startTournament = async () => {
    if (!stackIsValid) {
      setTournamentError("Starting stack must be a whole number between 1 and 1,000 BB.");
      return;
    }
    if (Math.abs(botMixTotal - 100) > 0.001) {
      setTournamentError("Bot mix must total 100%.");
      return;
    }
    setTournamentPending("start");
    setTournamentError(null);
    setConnectionError(null);
    setHistoryError(null);
    setHandHistory([]);
    try {
      const response = await authenticatedFetch("/api/tournament", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "start",
          startingStackBb: stackBb,
          startingStackBbOverride: stackBb,
          levelMinutes: selectedPreset.levels[0].durationMinutes,
          templateId: defaultBotTemplate.id,
          presetId: selectedPreset.id,
          botMix: botMixEntries,
        }),
      });
      const body = await tournamentResponseBody(response);
      if (!response.ok) throw new Error(String(body.message ?? body.error ?? "Tournament failed to start."));
      setRun(body.tournament as TournamentSnapshot);
      setBetAmount(null);
    } catch (error) {
      setTournamentError(error instanceof Error ? error.message : "Tournament failed to start.");
    } finally {
      setTournamentPending(null);
    }
  };
  const takeTournamentAction = async (action: TournamentAction, amount?: number) => {
    if (!run) return;
    setTournamentPending("act");
    try {
      const response = await authenticatedFetch("/api/tournament", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "act",
          tournamentId: run.id,
          pokerAction: action,
          amount,
          expectedRevision: run.revision,
        }),
      });
      const body = await tournamentResponseBody(response);
      if (!response.ok) throw new Error(String(body.message ?? body.error ?? "Tournament action failed."));
      setRun(body.tournament as TournamentSnapshot);
      setBetAmount(null);
      setTournamentError(null);
    } catch (error) {
      setTournamentError(error instanceof Error ? error.message : "Tournament action failed.");
    } finally {
      setTournamentPending(null);
    }
  };
  const nextTournamentHand = async () => {
    if (!run) return;
    setTournamentPending("next-hand");
    try {
      const response = await authenticatedFetch("/api/tournament", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "next-hand", tournamentId: run.id, expectedRevision: run.revision }),
      });
      const body = await tournamentResponseBody(response);
      if (!response.ok) throw new Error(String(body.message ?? body.error ?? "Could not deal the next hand."));
      setRun(body.tournament as TournamentSnapshot);
      setTournamentError(null);
    } catch (error) {
      const snapshotResponse = await authenticatedFetch(`/api/tournament?tournamentId=${run.id}`, {
        cache: "no-store",
      }).catch(() => null);
      if (snapshotResponse?.ok) {
        try {
          const snapshotBody = await tournamentResponseBody(snapshotResponse);
          const snapshot = snapshotBody.tournament as TournamentSnapshot | undefined;
          if (snapshot && (snapshot.handNumber > run.handNumber || !snapshot.handComplete)) {
            setRun(snapshot);
            setTournamentError(null);
            return;
          }
        } catch {
          // Keep the original request error when recovery also returns invalid data.
        }
      }
      setTournamentError(error instanceof Error ? error.message : "Could not deal the next hand.");
    } finally {
      setTournamentPending(null);
    }
  };

  const tournamentId = run?.id;
  const tournamentStatus = run?.status;
  const handHistoryCount = run?.handHistoryCount ?? 0;
  useEffect(() => {
    if (!tournamentId) return;
    liveTableRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    liveTableRef.current?.focus({ preventScroll: true });
  }, [tournamentId]);
  useEffect(() => {
    if (!tournamentId || handHistoryCount === 0) return;
    let cancelled = false;
    void fetchTournamentHistory(tournamentId)
      .then((histories) => {
        if (cancelled) return;
        setHandHistory(histories);
        setHistoryError(null);
        void saveTournamentHistory(histories, user?.uid);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setHistoryError(error instanceof Error ? error.message : "Unable to load tournament history.");
        }
      });
    return () => { cancelled = true; };
  }, [tournamentId, handHistoryCount, user?.uid]);
  useEffect(() => {
    if (!tournamentId || tournamentStatus === "complete") return;
    let seconds = 0;
    let cancelled = false;
    const timer = window.setInterval(() => {
      setRun((current) => current?.id === tournamentId ? {
        ...current,
        levelSecondsRemaining: Math.max(0, current.levelSecondsRemaining - 1),
      } : current);
      seconds += 1;
      if (seconds % 10 !== 0) return;
      void authenticatedFetch(`/api/tournament?tournamentId=${tournamentId}`, {
        cache: "no-store",
      })
        .then(async (response) => {
          const body = await tournamentResponseBody(response);
          if (!response.ok) throw new Error(String(body.message ?? body.error ?? "Unable to refresh the tournament."));
          const updated = body.tournament as TournamentSnapshot;
          if (cancelled) return;
          setConnectionError(null);
          setRun((current) => current?.id === tournamentId &&
            (updated.revision ?? 0) >= (current.revision ?? 0) ? updated : current);
        })
        .catch((error: unknown) => {
          if (!cancelled) setConnectionError(error instanceof Error ? error.message : "Unable to refresh the tournament.");
        });
    }, 1_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [tournamentId, tournamentStatus]);

  const exportHandHistory = async () => {
    if (!tournamentId) return;
    setExportingHistory(true);
    setHistoryError(null);
    try {
      const histories = await fetchTournamentHistory(tournamentId);
      if (histories.length === 0 || histories.length < handHistoryCount) {
        throw new Error("The latest completed hands are not available. Please try again.");
      }
      setHandHistory(histories);
      void saveTournamentHistory(histories, user?.uid);
      downloadTournamentHistory(histories, `${tournamentId}-history.txt`);
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : "Unable to export tournament history.");
    } finally {
      setExportingHistory(false);
    }
  };
  const heroEliminated = !!run?.handComplete && (
    run.heroSeat < 0 || run.players.some((player) => player.isHero && player.eliminated)
  );

  return (
    <div className="view-shell">
      <div className="view-heading">
        <div><span className="eyebrow">Bot tournament lab</span><h2>Build a field that attacks your leak</h2></div>
        <button className="primary-button" type="button" disabled={tournamentBusy || !stackIsValid} onClick={() => user && !user.isAnonymous ? void startTournament() : onSignIn()}><Play size={16} />{tournamentPending === "start" ? "Starting" : !user || user.isAnonymous ? "Sign in to play" : run ? "Restart tournament" : "Start tournament"}</button>
      </div>
      {tournamentError && <div className="field-error tournament-error">{tournamentError}</div>}
      {connectionError && <div className="field-error tournament-error" role="alert">Tournament connection: {connectionError}</div>}
      {run ? (
        <section className="tournament-running-summary">
          <span className="eyebrow">Tournament running</span>
          <strong>{run.remainingPlayers}/{run.fieldSize} players · Level {run.level}</strong>
          <button className="secondary-button" type="button" onClick={() => liveTableRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}>Jump to table</button>
        </section>
      ) : <section className="bot-level-panel">
        <div className="panel-heading"><strong>Tournament preset</strong><span>Structure, timing, entries, and breaks</span></div>
        <div className="tournament-preset-grid">
          {tournamentPresets.map((preset) => (
            <button
              className={`tournament-preset ${selectedPreset.id === preset.id ? "tournament-preset--active" : ""}`}
              key={preset.id}
              type="button"
              onClick={() => selectPreset(preset.id)}
              aria-pressed={selectedPreset.id === preset.id}
            >
              <strong>{preset.name}</strong>
              <small>{preset.fieldSize} entries · {preset.seatsPerTable}-max</small>
              <span>Preset: {preset.startingChips.toLocaleString()} chips · {preset.levels[0].durationMinutes} min levels</span>
            </button>
          ))}
        </div>
        <p className="bot-level-description"><strong>{selectedPreset.name}:</strong> {selectedPreset.description}</p>
      </section>}
      <div className={`lab-grid ${run ? "lab-grid--running" : ""}`}>
        <section className="lab-panel">
          <div className="panel-heading"><strong>Field</strong><span>{selectedPreset.fieldSize} entries · {Math.ceil(selectedPreset.fieldSize / selectedPreset.seatsPerTable)} tables</span></div>
          <div className="setting-row"><span>Table size</span><strong>{selectedPreset.seatsPerTable}-max</strong></div>
          <label className="setting-control">
            <span>Starting stack (BB)</span>
            <input
              type="number"
              min="1"
              max="1000"
              step="1"
              value={startingStackBb}
              aria-invalid={!stackIsValid}
              aria-describedby="starting-stack-help"
              onChange={(event) => setStartingStackBb(event.target.value)}
            />
          </label>
          <p id="starting-stack-help" className={stackIsValid ? "starting-stack-help" : "field-error"}>
            {stackIsValid
              ? `${(stackBb * selectedPreset.levels[0].bigBlind).toLocaleString()} chips per entry, including re-entries.`
              : "Enter a whole number from 1 to 1,000 BB."}
          </p>
          <div className="setting-row"><span>Bot entries</span><strong>{selectedPreset.fieldSize - 1}</strong></div>
          <div className="setting-row"><span>Field type</span><strong>{selectedPreset.fieldSize === 2 ? "Heads-up" : selectedPreset.fieldSize <= 10 ? "Single table" : "Multi-table"}</strong></div>
        </section>
        <section className="lab-panel">
          <div className="panel-heading"><strong>Structure</strong><span>{selectedPreset.name}</span></div>
          <div className="setting-row"><span>Level time</span><strong>{selectedPreset.levels[0].durationMinutes} min</strong></div>
          <div className="setting-row"><span>Opening blinds</span><strong>{selectedPreset.levels[0].smallBlind}/{selectedPreset.levels[0].bigBlind}/{selectedPreset.levels[0].ante}</strong></div>
          <div className="setting-row"><span>Breaks</span><strong>{selectedPreset.breaks.length}</strong></div>
          <div className="setting-row"><span>Re-entry</span><strong>{selectedPreset.reentry.enabled ? selectedPreset.reentry.limit : "None"}</strong></div>
          <div className="setting-row"><span>Registration</span><strong>{selectedPreset.registration.closesBeforeLevel ? `Before Level ${selectedPreset.registration.closesBeforeLevel}` : "Closed at start"}</strong></div>
        </section>
        <section className="lab-panel lab-panel--wide">
          <div className="panel-heading"><strong>Bot personality mix</strong><span>{botMixTotal}% total · fixed decision profiles</span></div>
          <div className="variable-grid">{botTemplates.map((template) => {
            const allocation = botAllocation.find((entry) => entry.templateId === template.id)?.count ?? 0;
            return <div className="bot-mix-control" key={template.id}>
              <Variable label={`${template.shortName} · ${allocation} bots`} value={botMix[template.id] ?? 0} onChange={(next) => setBotPercentage(template.id, next)} />
              <small>{template.description}</small>
            </div>;
          })}</div>
          {Math.abs(botMixTotal - 100) > 0.001 && <p className="bot-mix-error">Adjust the fixed personalities until the mix totals 100%.</p>}
        </section>
        {run && (
          <section ref={liveTableRef} tabIndex={-1} className="live-tournament lab-panel lab-panel--wide">
            <div className="live-tournament-header">
              <div><span className="eyebrow">Live tournament · {run.tableId === "final-table" ? "Final table" : run.tableId}</span><h3>Hand {run.handNumber} · {run.remainingPlayers}/{run.fieldSize} remaining</h3><p>Level {run.level} · {run.smallBlind}/{run.bigBlind} + {run.ante} ante · {Math.floor(run.levelSecondsRemaining / 60)}:{String(run.levelSecondsRemaining % 60).padStart(2, "0")}</p></div>
              <div className="live-pot"><span>Pot</span><strong>{run.pot}</strong></div>
            </div>
            <div className="live-board">{run.board.length === 0 ? <span>Board not dealt</span> : run.board.map((card) => <span className="mini-card" key={`${card.rank}${card.suit}`}>{card.rank}<i>{card.suit.toUpperCase()}</i></span>)}</div>
            <div className="live-table-status"><span>{run.lastAction ?? "Waiting for action"}</span><strong>{tournamentPending === "act" ? "Processing move" : tournamentPending === "next-hand" ? "Dealing" : run.handComplete ? "Hand complete" : run.awaitingHero ? "Your action" : "Bots acting"}</strong></div>
            <div className="live-players">
              {run.players.map((player) => (
                <div className={`live-player ${player.isHero ? "live-player--hero" : ""} ${player.folded ? "live-player--folded" : ""} ${player.eliminated ? "live-player--out" : ""}`} key={player.seat}>
                  <div className="live-player-heading"><span>{player.isHero ? "You" : player.name}</span>{run.buttonSeat === player.seat && <span className="dealer-button" title="Dealer button" aria-label="Dealer button">D</span>}</div>
                  <strong>{player.stack}</strong>
                  <small>{player.eliminated ? "Out" : player.folded ? "Folded this hand" : player.contribution ? `Bet ${player.contribution}` : `Seat ${player.seat + 1}`}</small>
                  {player.folded && <span className="live-player-folded">Folded</span>}
                  {!player.isHero && player.botType && <span className="live-player-type">{player.botType}</span>}
                  {(player.isHero || run.handResult?.reason === "showdown") && player.cards ? (
                    <div className="mini-hole-cards">{player.cards.map((card) => <span key={`${card.rank}${card.suit}`}>{card.rank}{card.suit.toUpperCase()}</span>)}</div>
                  ) : !player.isHero && !player.folded && !player.eliminated && (
                    <div className="mini-hole-cards mini-hole-cards--hidden" aria-label={`${player.name} has two hidden cards`}>
                      <span aria-hidden="true" />
                      <span aria-hidden="true" />
                    </div>
                  )}
                </div>
              ))}
            </div>
            {run.handComplete && run.handResult && (
              <section className="hand-result" aria-label="Completed hand result">
                <div className="hand-result-heading">
                  <div>
                    <span className="eyebrow">{run.handResult.reason === "showdown" ? "Showdown result" : "Pot awarded"}</span>
                    <h4>{run.handResult.pots.length > 1
                      ? "Multiple pots awarded"
                      : run.handResult.winners.length === 1
                        ? `${run.handResult.winners[0].name === "You" ? "You win" : `${run.handResult.winners[0].name} wins`}`
                        : run.handResult.winners.map((winner) => winner.name).join(" and ") + " win"}</h4>
                  </div>
                  <strong>{run.handResult.reason === "showdown" ? "Showdown" : "Uncontested"}</strong>
                </div>
                <p className="hand-result-summary">
                  {run.handResult.pots.length > 0 && run.handResult.pots.some((pot) => pot.winners.length > 0)
                    ? run.handResult.pots.flatMap((pot) => pot.winners.map((winner) =>
                      `${pot.label}: ${winner.name === "You" ? "You win" : `${winner.name} wins`} ${winner.amountWon} chips${winner.handName ? ` with ${winner.handName}` : ""}`,
                    )).join("; ")
                    : run.handResult.winners.map((winner) =>
                      `${winner.name === "You" ? "You win" : `${winner.name} wins`} ${winner.amountWon ?? 0} chips${winner.handName ? ` with ${winner.handName}` : ""}`,
                    ).join("; ")}
                </p>
                {run.handResult.board.length > 0 && (
                  <div className="hand-result-board" aria-label="Community cards at hand completion">
                    <span>Board</span>
                    <div>
                      {run.handResult.board.map((card) => (
                        <span className="mini-card mini-card--result" key={`${card.rank}${card.suit}`}>
                          {card.rank}<i>{card.suit.toUpperCase()}</i>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                <div className="hand-result-players">
                  {run.handResult.players.map((player) => {
                    const winnerNames = run.handResult?.winners.map((winner) => winner.name).join(" and ");
                    const playerPots = run.handResult?.pots.flatMap((pot) =>
                      pot.winners.some((winner) => winner.seat === player.seat) ? [pot.label] : [],
                    ) ?? [];
                    const outcome = player.winner
                      ? playerPots.length > 0
                        ? `Won ${playerPots.join(" and ")}${player.handName ? ` · made ${player.handName}` : ""}`
                        : player.handName ? `Made ${player.handName} and won` : "Won the pot"
                      : player.folded
                        ? `Folded to ${winnerNames}`
                        : player.handName ? `Made ${player.handName}` : "Revealed at showdown";
                    return (
                      <div className={`hand-result-player ${player.winner ? "hand-result-player--winner" : ""} ${player.folded ? "hand-result-player--folded" : ""}`} key={player.seat}>
                        <strong>{player.isHero ? "You" : player.name}</strong>
                        <span>{outcome}</span>
                        {run.handResult?.reason === "showdown" && player.holeCards.length === 2 && !player.folded && (
                          <div className="result-hole-cards" aria-label={`${player.name} hole cards`}>
                            {player.holeCards.map((card) => <span key={`${card.rank}${card.suit}`}>{card.rank}{card.suit.toUpperCase()}</span>)}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
            <div className="live-actions">
              {(tournamentPending === "act" || tournamentPending === "next-hand") && (
                <span className="tournament-loading" role="status">
                  {tournamentPending === "act" ? "Processing move · bots thinking" : "Dealing the next hand"}
                  <span className="tournament-loading-dots" aria-hidden="true"><i /><i /><i /></span>
                </span>
              )}
              {heroEliminated && <span className="tournament-complete">You were eliminated · You can export your hands now.</span>}
              {run.status === "complete" ? (
                <span className="tournament-complete">Tournament complete · One player remains</span>
              ) : run.handComplete ? (
                <button className="primary-button" type="button" disabled={tournamentBusy} onClick={() => void nextTournamentHand()}>Deal next hand</button>
              ) : run.awaitingHero ? (
                <>
                  {run.legalActions.map((action) => (
                    <button className="decision-button" type="button" key={action.type} disabled={tournamentBusy} onClick={() => void takeTournamentAction(
                      action.type,
                      action.type === "bet" || action.type === "raise"
                        ? betAmount ?? action.minAmount
                        : action.minAmount,
                    )}>
                      {action.type === "call" ? (action.minAmount ? `Call ${action.minAmount}` : "Check") : action.type === "bet" || action.type === "raise" ? `${action.type} ${betAmount ?? action.minAmount ?? 0}` : action.type}
                    </button>
                  ))}
                  {run.legalActions.some((action) =>
                    action.type === "bet" || action.type === "raise",
                  ) && (() => {
                    const aggressive = run.legalActions.find((action) =>
                      action.type === "bet" || action.type === "raise",
                    );
                    if (!aggressive?.minAmount || !aggressive.maxAmount) return null;
                    const selectedAmount = Math.max(
                      aggressive.minAmount,
                      Math.min(aggressive.maxAmount, betAmount ?? aggressive.minAmount),
                    );
                    return (
                      <div className="tournament-sizing">
                        <label>
                          <span>Bet size</span>
                          <input
                            type="range"
                            min={aggressive.minAmount}
                            max={aggressive.maxAmount}
                            step={run.bigBlind}
                            value={selectedAmount}
                            onChange={(event) => setBetAmount(Number(event.target.value))}
                          />
                          <strong>{selectedAmount.toLocaleString()}</strong>
                        </label>
                        <button
                          className="decision-button"
                          type="button"
                          disabled={tournamentBusy || selectedAmount === aggressive.maxAmount}
                          onClick={() => setBetAmount(aggressive.maxAmount ?? null)}
                        >
                          All in
                        </button>
                      </div>
                    );
                  })()}
                </>
              ) : null}
              {handHistoryCount > 0 && (
                <button className="secondary-button" type="button" disabled={exportingHistory} onClick={() => void exportHandHistory()}>
                  {exportingHistory ? "Exporting…" : "Export hands (.txt)"}
                </button>
              )}
              <button className="secondary-button" type="button" onClick={() => setRun(null)}>End display</button>
            </div>
            {historyError && <p className="field-error tournament-error" role="alert">Hand history: {historyError}</p>}
          </section>
        )}
        {run && handHistory.length > 0 && (
          <section className="tournament-history lab-panel lab-panel--wide">
            <div className="panel-heading">
              <strong>Hand history</strong>
              <button className="secondary-button" type="button" disabled={exportingHistory} onClick={() => void exportHandHistory()}>Export .txt</button>
            </div>
            <div className="tournament-hand-list">
              {[...handHistory].reverse().slice(0, 12).map((hand) => (
                <details className="tournament-hand" key={hand.id}>
                  <summary>
                    <span>Hand {hand.handNumber} · {hand.tableId}</span>
                    <strong>{hand.winners.map((winner) => winner.name).join(", ") || "Complete"}</strong>
                    <small>{hand.players.length} players · {hand.actions.length} actions</small>
                  </summary>
                  <div className="tournament-hand-body">
                    <div className="tournament-hand-meta">
                      <span>Level {hand.level}</span>
                      <span>{hand.smallBlind}/{hand.bigBlind}/{hand.ante}</span>
                      <span>{hand.finalBoard.map((card) => `${card.rank}${card.suit}`).join(" ")}</span>
                    </div>
                    <BotDecisionReplayPanel hand={hand} />
                  </div>
                </details>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

function BotDecisionReplayPanel({ hand }: { hand: TournamentHandHistory }) {
  const { user } = useAuth();
  const replays = replayBotActions(hand.actions);
  const [activeIndex, setActiveIndex] = useState(0);
  const [explanations, setExplanations] = useState<Record<number, {
    loading: boolean;
    text?: string;
    error?: string;
  }>>({});
  if (replays.length === 0) return null;
  const active = replays[Math.min(activeIndex, replays.length - 1)];
  const explanation = explanations[active.sequence];

  const explainDecision = async () => {
    const sequence = active.sequence;
    setExplanations((current) => ({ ...current, [sequence]: { loading: true } }));
    try {
      const token = user ? await user.getIdToken() : null;
      const response = await fetch("/api/bot-trace-coach", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ hand, actionSequence: sequence }),
      });
      if (!response.ok) {
        const body = await response.json() as { message?: string; error?: string };
        throw new Error(body.message ?? body.error ?? "AI explanation unavailable.");
      }
      const text = await response.text();
      if (!text.trim()) throw new Error("The AI coach returned an empty explanation.");
      setExplanations((current) => ({ ...current, [sequence]: { loading: false, text } }));
    } catch (error) {
      setExplanations((current) => ({
        ...current,
        [sequence]: {
          loading: false,
          error: error instanceof Error ? error.message : "AI explanation unavailable.",
        },
      }));
    }
  };

  return (
    <section className="bot-logic-replay" aria-label="Bot decision logic replay">
      <div className="bot-replay-heading">
        <div>
          <span className="eyebrow">Completed hand analysis</span>
          <h4>Bot logic replay</h4>
          <p>{active.source === "exact-trace" ? "Exact persisted runtime trace, including cards and intermediate calculations." : "Legacy history reconstructed from compact diagnostics; exact runtime trace was not recorded."}</p>
        </div>
        <div className="bot-replay-controls">
          <button type="button" aria-label="Previous bot decision" title="Previous bot decision" disabled={activeIndex === 0} onClick={() => setActiveIndex((index) => Math.max(0, index - 1))}><ChevronLeft size={16} /></button>
          <span>{activeIndex + 1} / {replays.length}</span>
          <button type="button" aria-label="Next bot decision" title="Next bot decision" disabled={activeIndex === replays.length - 1} onClick={() => setActiveIndex((index) => Math.min(replays.length - 1, index + 1))}><ChevronRight size={16} /></button>
        </div>
      </div>
      <div className="bot-replay-decision">
        <strong>{active.player} · {active.profileId}</strong>
        <span>{active.source === "exact-trace" ? "Exact trace" : "Legacy"} · {active.street} · {active.action}{active.amount === undefined ? "" : ` ${active.amount}`}</span>
      </div>
      <div className="bot-replay-timeline" aria-label="Replay timeline">
        {replays.map((replay, index) => (
          <button className={index === activeIndex ? "is-active" : ""} type="button" key={`${replay.sequence}-${replay.player}`} onClick={() => setActiveIndex(index)}>
            <span>{replay.street}</span><strong>{replay.action}</strong><small>#{replay.sequence}</small>
          </button>
        ))}
      </div>
      <div className="bot-replay-steps">
        {active.steps.map((step, index) => (
          <article key={step.id}>
            <span>{String(index + 1).padStart(2, "0")}</span>
            <div>
              <strong>{step.label}</strong>
              <p>{step.summary}</p>
              <dl>{step.facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl>
            </div>
          </article>
        ))}
      </div>
      <div className="bot-replay-defense"><Sparkles size={15} /><p><strong>Defensive read</strong>{active.defensiveRead}</p></div>
      <div className="bot-replay-ai">
        {active.source === "exact-trace" ? (
          <>
            <button className="secondary-button" type="button" disabled={explanation?.loading} onClick={() => void explainDecision()}>
              {explanation?.loading ? "Gemini is analyzing…" : explanation?.text ? "Regenerate AI explanation" : "Explain this bot decision with AI"}
            </button>
            <small>Uses this completed hand and recorded bot trace. AI interpretations can be wrong.</small>
            {explanation?.loading && <p role="status">Analyzing the recorded decision…</p>}
            {explanation?.error && <p className="field-error" role="alert">{explanation.error}</p>}
            {explanation?.text && <div className="bot-replay-ai-response"><strong>AI explanation</strong><p>{explanation.text}</p></div>}
          </>
        ) : <small>AI explanation requires a complete recorded bot trace.</small>}
      </div>
    </section>
  );
}

function Variable({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return <label className="variable"><div><span>{label}</span><strong>{value}%</strong></div><input aria-label={label} type="range" min="0" max="100" value={value} onChange={(event) => onChange(Number(event.target.value))} /><div className="variable-track"><span style={{ width: `${value}%` }} /></div></label>;
}

const tournamentHistory = [
  { name: "ClubWPT 6-Max Daily", when: "Today · 42 hands", stage: "Final table", decision: "Missed c-bet", score: 74, detail: "You preserved 4.2 BB by checking two marginal rivers, but missed 2.1 BB in flop continuation spots.", source: "Imported" },
  { name: "Bot Field · Aggressive", when: "Yesterday · 31 hands", stage: "In the money", decision: "Bubble 3-bet", score: 86, detail: "Your bubble aggression matched the field profile and earned an estimated 1.8% tournament-equity gain.", source: "Simulation" },
  { name: "Friday Night $20", when: "Dec 2 · 67 hands", stage: "Middle stage", decision: "River sizing", score: 80, detail: "Thin-value lines improved, while the river calling range remained too wide against passive players.", source: "Manual" },
  { name: "Sunday Deep Stack", when: "Nov 28 · 112 hands", stage: "Early stage", decision: "Position leaks", score: 69, detail: "Opening the cutoff too wide and under-defending the big blind created the largest score loss.", source: "Imported" },
];

function HistoryView({ ownerId }: { ownerId?: string }) {
  const [filter, setFilter] = useState("All");
  const [selected, setSelected] = useState<string | null>(null);
  const [localHistory, setLocalHistory] = useState<TournamentHandHistory[]>(() => cachedTournamentHistory(ownerId));
  const [storageStatus, setStorageStatus] = useState(() => tournamentHistoryStorageStatus(ownerId));
  const [exportError, setExportError] = useState<string | null>(null);
  useEffect(() => {
    const refresh = () => {
      setLocalHistory(cachedTournamentHistory(ownerId));
      setStorageStatus(tournamentHistoryStorageStatus(ownerId));
      void loadTournamentHistory(ownerId).then((hands) => {
        setLocalHistory(hands);
        setStorageStatus(tournamentHistoryStorageStatus(ownerId));
      });
    };
    refresh();
    return subscribeTournamentHistory(refresh, ownerId);
  }, [ownerId]);
  const exportSavedHands = async () => {
    setExportError(null);
    const hands = await loadTournamentHistory(ownerId);
    const status = tournamentHistoryStorageStatus(ownerId);
    if (status.lastError) {
      setExportError(`Unable to read saved hands: ${status.lastError}`);
      return;
    }
    if (hands.length === 0) {
      setExportError("No saved hands are available to export.");
      return;
    }
    downloadTournamentHistory(hands, "riverlab-saved-hands.txt");
  };
  const filteredHistory = filter === "All" ? tournamentHistory : tournamentHistory.filter((entry) => entry.source === filter);

  return (
    <div className="view-shell">
      <div className="view-heading">
        <div><span className="eyebrow">Analysis archive</span><h2>Your tournament history</h2></div>
        <label className="history-filter"><Clock3 size={16} /><select value={filter} onChange={(event) => setFilter(event.target.value)}><option>All</option><option>Imported</option><option>Simulation</option><option>Manual</option></select></label>
      </div>
      <div className="history-storage-status">
        <span><strong>{storageStatus.handCount}</strong> / {storageStatus.handLimit} hands</span>
        <span><strong>{formatStorageBytes(storageStatus.bytesUsed)}</strong> / {formatStorageBytes(storageStatus.byteLimit)}</span>
        <span>IndexedDB · exact traces retained</span>
      </div>
      {storageStatus.lastError && <div className="field-error">History storage error: {storageStatus.lastError}</div>}
      {exportError && <div className="field-error" role="alert">{exportError}</div>}
      {storageStatus.evictedHands > 0 && <div className="storage-notice">Oldest {storageStatus.evictedHands} hand{storageStatus.evictedHands === 1 ? "" : "s"} evicted to stay within the retention budget.</div>}
      {localHistory.length > 0 && (
        <section className="history-replays">
          <div className="panel-heading"><strong>RiverLab bot replays</strong><span>{localHistory.length} saved hands</span><button className="secondary-button" type="button" onClick={() => void exportSavedHands()}>Export saved hands (.txt)</button></div>
          {[...localHistory].reverse().slice(0, 8).map((hand) => (
            <details className="tournament-hand" key={hand.id}>
              <summary>
                <span>Hand {hand.handNumber} · {hand.tableId}</span>
                <strong>{hand.winners.map((winner) => winner.name).join(", ") || "Complete"}</strong>
                <small>{hand.actions.filter((action) => action.botRange || action.botPostflop).length} bot decisions</small>
              </summary>
              <div className="tournament-hand-body"><BotDecisionReplayPanel hand={hand} /></div>
            </details>
          ))}
        </section>
      )}
      <div className="history-list">
        <div className="history-head"><span>Tournament</span><span>Stage</span><span>Key decision</span><span>Score</span></div>
        {filteredHistory.map((entry) => (
          <div key={entry.name}>
            <button className={`history-row ${selected === entry.name ? "history-row--selected" : ""}`} type="button" onClick={() => setSelected((current) => current === entry.name ? null : entry.name)}>
              <span><strong>{entry.name}</strong><small>{entry.when} · {entry.source}</small></span><span>{entry.stage}</span><span>{entry.decision}</span><strong className={entry.score >= 80 ? "score-good" : ""}>{entry.score}</strong>
            </button>
            {selected === entry.name && <div className="history-detail"><Sparkles size={16} /><p>{entry.detail}</p><button className="coach-link" type="button">Generate similar drills <ChevronRight size={15} /></button></div>}
          </div>
        ))}
      </div>
    </div>
  );
}

function RangeCalculatorView({ onSignIn }: { onSignIn: () => void }) {
  const { user, loading: authLoading } = useAuth();
  const [ranges, setRanges] = useState(["AA,KK,AKs", "QQ-TT,AQs+,AQo"]);
  const [board, setBoard] = useState("");
  const [iterations, setIterations] = useState(25_000);
  const [result, setResult] = useState<{ equities: number[]; iterations: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const calculate = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await authenticatedFetch("/api/equity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ranges, board, iterations }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? body.error ?? "Calculation failed.");
      setResult(body);
    } catch (calculationError) {
      setResult(null);
      setError(calculationError instanceof Error ? calculationError.message : "Calculation failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="view-shell">
      <div className="view-heading equity-heading">
        <div><span className="eyebrow">PokerKit range engine</span><h2>Equity Calculator</h2><p>Compare exact hands or PokerStove ranges with shared cards and card-removal rules.</p></div>
        <button className="primary-button equity-run" type="button" onClick={() => user && !user.isAnonymous ? void calculate() : onSignIn()} disabled={loading || authLoading}><Activity size={16} />{loading ? "Calculating" : !user || user.isAnonymous ? "Sign in to calculate" : "Run equity"}</button>
      </div>
      <div className="equity-workspace">
        <section className="lab-panel equity-inputs">
          <div className="calculator-section-title"><span>01</span><div><strong>Set the ranges</strong><small>Heads-up to nine players</small></div></div>
          <div className="equity-range-list">
            {ranges.map((range, index) => (
              <div className={`range-row ${index === 0 ? "range-row--hero" : ""}`} key={index}>
                <span className="range-row-label">{index === 0 ? "Hero" : `V${index}`}</span>
                <label><span className="visually-hidden">{index === 0 ? "Hero range" : `Villain ${index} range`}</span><input value={range} onChange={(event) => setRanges((current) => current.map((item, rangeIndex) => rangeIndex === index ? event.target.value : item))} placeholder="JJ+,AKs,AQs+" /></label>
                {ranges.length > 2 && <button type="button" aria-label={`Remove ${index === 0 ? "hero" : `villain ${index}`}`} onClick={() => setRanges((current) => current.filter((_, rangeIndex) => rangeIndex !== index))}><X size={15} /></button>}
              </div>
            ))}
          </div>
          <div className="equity-range-actions"><button className="secondary-button" type="button" disabled={ranges.length >= 9} onClick={() => setRanges((current) => [...current, "random"])}><Plus size={14} />Add player</button></div>

          <div className="range-preview">
            <div className="range-preview-heading"><strong>Range density reference</strong><span>visual guide</span></div>
            <RangeMatrix activeRange={ranges[0] ?? ""} />
          </div>

          <div className="calculator-section-title calculator-section-title--settings"><span>02</span><div><strong>Set the run</strong><small>Board and precision</small></div></div>
          <div className="equity-settings-grid">
            <label className="equity-field"><span>Board</span><input value={board} onChange={(event) => setBoard(event.target.value.replace(/\s/g, ""))} placeholder="As7d2c" /></label>
            <label className="equity-field"><span>Iterations</span><select value={iterations} onChange={(event) => setIterations(Number(event.target.value))}><option value={5_000}>5,000 · Fast</option><option value={25_000}>25,000 · Standard</option><option value={100_000}>100,000 · Deep</option></select></label>
          </div>
          <p className="equity-help">PokerStove syntax: <code>AA</code>, <code>JJ+</code>, <code>AKs</code>, <code>AQo</code>, <code>AQs+</code>, <code>QQ-TT</code>.</p>
        </section>

        <section className="lab-panel equity-results">
          <div className="calculator-section-title"><span>03</span><div><strong>Read the matchup</strong><small>{result ? `${result.iterations.toLocaleString()} Monte Carlo runs` : "Awaiting a calculation"}</small></div></div>
          {error && <div className="field-error">{error}</div>}
          {!error && !result && <div className="equity-empty"><span className="equity-empty-icon"><Activity size={25} /></span><strong>Ready when you are</strong><p>Set the ranges and board, then run the PokerKit worker.</p><div className="equity-empty-lines"><i /><i /><i /></div></div>}
          {result && <div className="equity-bars">{result.equities.map((equity, index) => <div className="equity-result" key={index}><div className="equity-result-heading"><span className={`equity-player-dot equity-player-dot--${index}`} /><span>{index === 0 ? "Hero" : `Villain ${index}`}</span><strong>{(equity * 100).toFixed(2)}%</strong></div><div className="equity-bar"><span style={{ width: `${equity * 100}%` }} /></div><small>{ranges[index]}</small></div>)}<div className="equity-total"><div><span>Total equity</span><small>Normalized across all players</small></div><strong>{(result.equities.reduce((sum, value) => sum + value, 0) * 100).toFixed(2)}%</strong></div></div>}
        </section>
      </div>
    </div>
  );
}


function PokerCard({ rank, suit, red }: { rank: string; suit: string; red?: boolean }) {
  const isRed = red ?? (suit === "♥" || suit === "♦");
  return <span className={`playing-card ${isRed ? "playing-card--red" : ""}`}><b>{rank}</b><i>{suit}</i></span>;
}
