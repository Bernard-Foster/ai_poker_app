"use client";

import {
  Activity,
  BarChart3,
  BookOpen,
  Bot,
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
  X,
} from "lucide-react";
import { useState } from "react";
import { AdSlot } from "@/components/ad-slot";

type View = "review" | "dojo" | "tournament" | "history";

type NavItem = {
  id: View;
  label: string;
  icon: typeof BookOpen;
};

const navItems: NavItem[] = [
  { id: "review", label: "Hand Review", icon: BookOpen },
  { id: "dojo", label: "Dojo", icon: Sparkles },
  { id: "tournament", label: "Tournament Lab", icon: Trophy },
  { id: "history", label: "History", icon: History },
];

const cards = [
  { rank: "A", suit: "♠", red: false },
  { rank: "Q", suit: "♠", red: false },
  { rank: "J", suit: "♣", red: false },
  { rank: "9", suit: "♥", red: true },
  { rank: "3", suit: "♦", red: true },
] as const;

export function PokerDashboard() {
  const [view, setView] = useState<View>("review");
  const [menuOpen, setMenuOpen] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);

  const currentLabel = navItems.find((item) => item.id === view)?.label ?? "Dashboard";

  return (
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
                onClick={() => {
                  setView(item.id);
                  setMenuOpen(false);
                }}
              >
                <Icon size={18} />
                <span>{item.label}</span>
                {item.id === "dojo" && <span className="nav-count">4</span>}
              </button>
            );
          })}

          <p className="nav-label nav-label--spaced">Workspace</p>
          <button className="nav-item" type="button">
            <Bot size={18} />
            <span>Bot profiles</span>
          </button>
          <button className="nav-item" type="button">
            <Layers3 size={18} />
            <span>Ranges</span>
          </button>
          <button className="nav-item" type="button">
            <BarChart3 size={18} />
            <span>Progress</span>
          </button>
        </nav>

        <div className="sidebar-bottom">
          <button className="nav-item" type="button">
            <CircleHelp size={18} />
            <span>Help center</span>
          </button>
          <button className="profile-button" type="button">
            <span className="avatar">BF</span>
            <span className="profile-copy">
              <strong>Bernard</strong>
              <small>Free plan</small>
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
            <button className="secondary-button" type="button">
              <Plus size={16} />
              New hand
            </button>
            <button className="primary-button" type="button">
              <Upload size={16} />
              Import history
            </button>
          </div>
        </header>

        <main className="main-content">
          {view === "review" && (
            <ReviewWorkspace answer={answer} onAnswer={setAnswer} />
          )}
          {view === "dojo" && <DojoView />}
          {view === "tournament" && <TournamentView />}
          {view === "history" && <HistoryView />}
        </main>
      </div>
    </div>
  );
}

function ReviewWorkspace({
  answer,
  onAnswer,
}: {
  answer: string | null;
  onAnswer: (answer: string) => void;
}) {
  return (
    <div className="dashboard-grid">
      <section className="content-column">
        <div className="section-heading">
          <div>
            <span className="eyebrow">Tonight&apos;s review</span>
            <h2>River bluff catch</h2>
            <p>ClubWPT  ·  9-max  ·  15/30 blinds  ·  Hand #28884650-20</p>
          </div>
          <button className="icon-button" type="button" aria-label="Reset hand">
            <RotateCcw size={17} />
          </button>
        </div>

        <div className="poker-table-card">
          <div className="table-toolbar">
            <div className="table-stat"><span>Pot</span><strong>2,450</strong></div>
            <div className="table-stat"><span>Effective stack</span><strong>24 BB</strong></div>
            <div className="table-stat"><span>Street</span><strong>River</strong></div>
          </div>

          <div className="poker-table">
            <div className="player player--top">
              <span className="player-tag">CO</span>
              <strong>NightShift</strong>
              <small>31.8 BB</small>
              <div className="hidden-cards"><i /><i /></div>
            </div>
            <div className="player player--left">
              <span className="player-tag">BTN</span>
              <strong>FoldEquity</strong>
              <small>18.2 BB</small>
            </div>
            <div className="player player--right player--active">
              <span className="player-tag">SB</span>
              <strong>Maverick</strong>
              <small>22.4 BB</small>
            </div>
            <div className="hero-seat">
              <div className="hero-cards"><PokerCard rank="J" suit="♣" /><PokerCard rank="Q" suit="♠" /></div>
              <div className="hero-label"><strong>You</strong><span>BB · 24 BB</span></div>
            </div>

            <div className="board">
              {cards.slice(0, 3).map((card) => <PokerCard key={`${card.rank}${card.suit}`} {...card} />)}
              {cards.slice(3).map((card) => <PokerCard key={`${card.rank}${card.suit}`} {...card} />)}
            </div>
            <div className="pot-chip"><span>POT</span><strong>2,450</strong></div>
          </div>

          <div className="street-progress" aria-label="Replay progress">
            <button className="progress-step progress-step--done">Pre</button>
            <span />
            <button className="progress-step progress-step--done">Flop</button>
            <span />
            <button className="progress-step progress-step--done">Turn</button>
            <span />
            <button className="progress-step progress-step--active">River</button>
          </div>
        </div>

        <div className="decision-panel">
          <div className="decision-copy">
            <span className="eyebrow">Decision point</span>
            <h3>NightShift bets 1,100 into 2,450.</h3>
            <p>Required equity: <strong>31.0%</strong> · Hero equity vs range: <strong>38.4%</strong></p>
          </div>
          <div className="decision-actions">
            {["Fold", "Call 1,100", "Raise 2,600"].map((label) => (
              <button
                key={label}
                className={`decision-button ${answer === label ? "decision-button--selected" : ""}`}
                onClick={() => onAnswer(label)}
                type="button"
              >
                {label}
              </button>
            ))}
          </div>
          {answer && (
            <div className={`feedback ${answer.startsWith("Call") ? "feedback--good" : "feedback--warning"}`}>
              <strong>{answer.startsWith("Call") ? "Correct action" : "Reconsider the range"}</strong>
              <p>
                {answer.startsWith("Call")
                  ? "You have enough equity to continue. Raising is risky because weaker hands fold and stronger hands continue."
                  : "Against this displayed range, the call captures more value. Compare your hand with the 31% break-even threshold."}
              </p>
            </div>
          )}
        </div>
      </section>

      <aside className="right-column">
        <section className="coach-panel">
          <div className="coach-title">
            <span className="coach-icon"><Sparkles size={17} /></span>
            <div><strong>Coach note</strong><small>Calculated context</small></div>
          </div>
          <p className="coach-lede">This is a defend, not a pump.</p>
          <p>Queens and jacks beat enough of the opponent&apos;s missed-draw bluffs to meet the river price.</p>
          <div className="coach-metric"><span>Confidence</span><strong>High</strong></div>
          <button className="coach-link" type="button">Open full explanation <ChevronRight size={15} /></button>
        </section>

        <section className="metric-row">
          <div><Flame size={17} /><span>Review streak</span><strong>6 hands</strong></div>
          <div><Activity size={17} /><span>Decision score</span><strong>78</strong></div>
        </section>

        <section className="range-panel">
          <div className="panel-heading"><strong>Villain range</strong><span>47 combos</span></div>
          <div className="range-grid" aria-label="Opponent range grid">
            {Array.from({ length: 64 }).map((_, index) => (
              <span key={index} className={`range-cell range-cell--${index % 7 === 0 ? "raise" : index % 4 === 0 ? "call" : "fold"}`} />
            ))}
          </div>
          <div className="range-legend"><span><i className="raise" />Value</span><span><i className="call" />Bluff</span><span><i className="fold" />Fold</span></div>
        </section>

        <AdSlot placement="sidebar" />

        <section className="next-drill">
          <div className="next-drill-icon"><Play size={16} /></div>
          <div><span>Next drill</span><strong>River bluff catching</strong><small>8 min · 10 decisions</small></div>
          <ChevronRight size={17} />
        </section>
      </aside>
    </div>
  );
}

function DojoView() {
  const lessons = [
    ["Early stage", "Open by position", 72],
    ["Bubble", "ICM pressure", 28],
    ["Final table", "Big-stack leverage", 0],
    ["Heads-up", "Range adaptation", 0],
  ] as const;

  return (
    <div className="view-shell">
      <div className="view-heading"><div><span className="eyebrow">Road to the final table</span><h2>Choose your next skill</h2></div><span className="streak-chip"><Flame size={15} /> 4-day streak</span></div>
      <div className="lesson-grid">
        {lessons.map(([stage, title, progress], index) => (
          <button className="lesson-card" type="button" key={stage}>
            <span className="lesson-number">0{index + 1}</span>
            <small>{stage}</small>
            <strong>{title}</strong>
            <div className="lesson-progress"><span style={{ width: `${progress}%` }} /></div>
            <div className="lesson-footer"><span>{progress}% mastered</span><Play size={15} /></div>
          </button>
        ))}
      </div>
      <AdSlot placement="feed" />
    </div>
  );
}

function TournamentView() {
  return (
    <div className="view-shell">
      <div className="view-heading"><div><span className="eyebrow">Bot tournament lab</span><h2>Build a field that attacks your leak</h2></div><button className="primary-button"><Play size={16} />Start run</button></div>
      <div className="lab-grid">
        <section className="lab-panel"><div className="panel-heading"><strong>Field mix</strong><span>6 players</span></div><BotMix label="LAG" value="25%" color="green" /><BotMix label="TAG" value="25%" color="blue" /><BotMix label="Passive" value="30%" color="amber" /><BotMix label="Nit" value="20%" color="gray" /></section>
        <section className="lab-panel"><div className="panel-heading"><strong>Structure</strong><span>Turbo MTT</span></div><div className="setting-row"><span>Starting stack</span><strong>25 BB</strong></div><div className="setting-row"><span>Blind levels</span><strong>4 minutes</strong></div><div className="setting-row"><span>Average skill</span><strong>Club player</strong></div><div className="setting-row"><span>Current run</span><strong className="status-ready">Ready</strong></div></section>
        <section className="lab-panel lab-panel--wide"><div className="panel-heading"><strong>Personality variables</strong><span>Editable in Pro</span></div><div className="variable-grid"><Variable label="Aggression" value={62} /><Variable label="Bluff frequency" value={44} /><Variable label="Calling station" value={38} /><Variable label="ICM awareness" value={71} /></div></section>
      </div>
    </div>
  );
}

function BotMix({ label, value, color }: { label: string; value: string; color: string }) {
  return <div className="bot-mix"><span className={`bot-dot bot-dot--${color}`} /><strong>{label}</strong><span>{value}</span></div>;
}

function Variable({ label, value }: { label: string; value: number }) {
  return <div className="variable"><div><span>{label}</span><strong>{value}%</strong></div><div className="variable-track"><span style={{ width: `${value}%` }} /></div></div>;
}

function HistoryView() {
  return (
    <div className="view-shell">
      <div className="view-heading"><div><span className="eyebrow">Analysis archive</span><h2>Your tournament history</h2></div><button className="secondary-button"><Clock3 size={16} />Last 30 days</button></div>
      <div className="history-summary"><HistoryMetric label="Hands reviewed" value="84" delta="+18" /><HistoryMetric label="Decision score" value="78" delta="+6" /><HistoryMetric label="Biggest leak" value="River calls" delta="-2.1 BB/100" /><HistoryMetric label="Study time" value="4h 20m" delta="This month" /></div>
      <div className="history-list">
        <div className="history-head"><span>Tournament</span><span>Stage</span><span>Key decision</span><span>Score</span></div>
        {["ClubWPT 6-Max Daily", "Bot Field · Aggressive", "Friday Night $20"].map((name, index) => (
          <button className="history-row" key={name} type="button"><span><strong>{name}</strong><small>{index === 0 ? "Today · 42 hands" : index === 1 ? "Yesterday · 31 hands" : "Dec 2 · 67 hands"}</small></span><span>{index === 0 ? "Final table" : "In the money"}</span><span>{index === 1 ? "Bubble 3-bet" : index === 2 ? "River sizing" : "Missed c-bet"}</span><strong className={index === 1 ? "score-good" : ""}>{index === 1 ? 86 : 74 + index * 3}</strong></button>
        ))}
      </div>
    </div>
  );
}

function HistoryMetric({ label, value, delta }: { label: string; value: string; delta: string }) {
  return <div><span>{label}</span><strong>{value}</strong><small>{delta}</small></div>;
}

function PokerCard({ rank, suit, red }: { rank: string; suit: string; red?: boolean }) {
  return <span className={`playing-card ${red ? "playing-card--red" : ""}`}><b>{rank}</b><i>{suit}</i></span>;
}
