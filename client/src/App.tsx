import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ask, auth, ballsSince, history, leaderboard, matches, postChat, predict } from './api';
import type { ApiError } from './api';
import type { Ball, ChatMessage, Leader, Match, RealtimeEvent, Scoreboard } from './contracts';
import { calculateCatchUp, type CatchUpSummary } from './catchup';
import { acceptBall, isRealtimeEvent, predictionIsOpen, websocketUrl } from './realtime';

const emptyScore: Scoreboard = {
  cycle: 1,
  innings: 1,
  runs: 0,
  wickets: 0,
  legalDeliveries: 0,
  overs: '0.0',
  runRate: 0,
  currentBatters: [null, null],
  bowler: null,
  target: null,
  requiredRuns: null,
  requiredRunRate: null,
  completed: false,
};
const errorMessage = (error: unknown) =>
  (error as ApiError)?.message ?? 'Something went wrong. Please try again.';

export function App() {
  const [matchList, setMatchList] = useState<Match[]>([]);
  const [match, setMatch] = useState<Match | null>(null);
  const [score, setScore] = useState<Scoreboard>(emptyScore);
  const [balls, setBalls] = useState<Ball[]>([]);
  const [commentary, setCommentary] = useState<Record<string, string>>({});
  const [leaders, setLeaders] = useState<Leader[]>([]);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [catchUp, setCatchUp] = useState<CatchUpSummary | null>(null);
  const [aiAnswer, setAiAnswer] = useState('');
  const [token, setToken] = useState(() => sessionStorage.getItem('krikbuzz_token') ?? '');
  const [userName, setUserName] = useState(() => sessionStorage.getItem('krikbuzz_name') ?? '');
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [authOpen, setAuthOpen] = useState(false);
  const [offline, setOffline] = useState(!navigator.onLine);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const selectedId = match?.id ?? 'demo';
  const ballsRef = useRef<Ball[]>([]);
  const reconnectFrom = useRef(0);
  const recoveredRef = useRef<Ball[]>([]);

  useEffect(() => {
    matches()
      .then((items) => {
        setMatchList(items);
        const selected = items.find((item) => item.status === 'LIVE') ?? items[0];
        if (selected) setMatch(selected);
      })
      .catch((error) => setNotice(errorMessage(error)))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    const online = () => setOffline(false);
    const down = () => setOffline(true);
    window.addEventListener('online', online);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('offline', down);
    };
  }, []);
  useEffect(() => {
    if (!match) return;
    let cancelled = false;
    Promise.all([history(match.id), leaderboard(match.id), ballsSince(match.id, 0)])
      .then(([messages, board, replay]) => {
        if (cancelled) return;
        setChat(messages);
        setLeaders(board);
        const incoming = replay.balls.map((event) => event.ball);
        ballsRef.current = incoming;
        setBalls(incoming);
        const last = replay.balls.at(-1);
        if (last) setScore(last.scoreboard);
      })
      .catch((error) => setNotice(errorMessage(error)));
    return () => {
      cancelled = true;
    };
  }, [match]);
  const processEvent = useCallback((event: RealtimeEvent) => {
    if (event.type === 'ball') {
      const result = acceptBall(ballsRef.current.at(-1)?.sequence ?? 0, event);
      if (!result.accepted) return;
      ballsRef.current = [...ballsRef.current, event.ball];
      setBalls(ballsRef.current);
      setScore(event.scoreboard);
      if (event.replay && reconnectFrom.current > 0) {
        recoveredRef.current = [...recoveredRef.current, event.ball];
        setCatchUp(calculateCatchUp(recoveredRef.current, reconnectFrom.current, event.ball));
      }
    }
    if (event.type === 'commentary')
      setCommentary((current) => ({ ...current, [event.ballId]: event.text }));
    if (event.type === 'chat')
      setChat((current) =>
        current.some((item) => item.id === event.message.id)
          ? current
          : [...current, event.message],
      );
    if (event.type === 'leaderboard') setLeaders(event.leaderboard);
  }, []);
  useEffect(() => {
    if (!match) return;
    let socket: WebSocket | null = null;
    let stopped = false;
    let retries = 0;
    let timer: number | undefined;
    const connect = () => {
      reconnectFrom.current = ballsRef.current.at(-1)?.sequence ?? 0;
      recoveredRef.current = [];
      socket = new WebSocket(websocketUrl(match.id, reconnectFrom.current));
      socket.onopen = () => {
        retries = 0;
        setOffline(false);
      };
      socket.onmessage = (message) => {
        try {
          const value: unknown = JSON.parse(message.data as string);
          if (isRealtimeEvent(value)) processEvent(value);
        } catch {
          /* Ignore malformed frames. */
        }
      };
      socket.onclose = () => {
        if (!stopped) {
          setOffline(true);
          const delay = Math.min(30_000, 750 * 2 ** retries) + Math.floor(Math.random() * 350);
          retries += 1;
          timer = window.setTimeout(connect, delay);
        }
      };
      socket.onerror = () => socket?.close();
    };
    connect();
    return () => {
      stopped = true;
      if (timer) window.clearTimeout(timer);
      socket?.close();
    };
  }, [match, processEvent]);

  const summary = useMemo(() => (catchUp && catchUp.missedBalls > 0 ? catchUp : null), [catchUp]);
  const selectMatch = (id: string) => {
    setCatchUp(null);
    ballsRef.current = [];
    setBalls([]);
    setScore(emptyScore);
    setMatch(matchList.find((item) => item.id === id) ?? null);
  };
  const logout = () => {
    sessionStorage.removeItem('krikbuzz_token');
    sessionStorage.removeItem('krikbuzz_name');
    setToken('');
    setUserName('');
  };
  const submitAuth = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      const result = await auth(authMode, {
        email: String(data.get('email')),
        password: String(data.get('password')),
        ...(authMode === 'signup' ? { name: String(data.get('name')) } : {}),
      });
      sessionStorage.setItem('krikbuzz_token', result.token);
      sessionStorage.setItem('krikbuzz_name', result.user.name);
      setToken(result.token);
      setUserName(result.user.name);
      setNotice('');
      setAuthOpen(false);
    } catch (error) {
      setNotice(errorMessage(error));
    }
  };
  const submitPrediction = async (over: number, bucket: string) => {
    if (!token) return setNotice('Log in to submit a prediction.');
    try {
      await predict(selectedId, token, { innings: score.innings, over, bucket });
      setNotice('Prediction locked in.');
    } catch (error) {
      setNotice(errorMessage(error));
    }
  };
  const sendChat = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token) return setNotice('Log in to join the moderated chat.');
    const input = event.currentTarget.elements.namedItem('message') as HTMLInputElement;
    if (!input.value.trim()) return;
    try {
      const message = await postChat(selectedId, token, input.value);
      setChat((current) => [...current, message]);
      input.value = '';
    } catch (error) {
      setNotice(errorMessage(error));
    }
  };
  const askQuestion = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem('question') as HTMLInputElement;
    if (!input.value.trim()) return;
    try {
      const result = await ask(selectedId, input.value);
      setAiAnswer(result.answer);
      input.value = '';
    } catch (error) {
      setNotice(errorMessage(error));
    }
  };
  if (loading)
    return (
      <main className="shell center">
        <div className="panel loading">Loading the match centre…</div>
      </main>
    );
  return (
    <main className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">K</span>
          <div>
            <strong>Krikbuzz</strong>
            <span>LIVE MATCH CENTRE</span>
          </div>
        </div>
        <div className="top-actions">
          <span className={`connection ${offline ? 'offline' : ''}`}>
            <i />
            {offline ? 'Offline · reconnecting' : 'Live connection'}
          </span>
          {token ? (
            <button className="ghost" onClick={logout}>
              Log out <span>{userName}</span>
            </button>
          ) : (
            <button className="button small" onClick={() => setAuthOpen(true)}>
              Sign in
            </button>
          )}
        </div>
      </header>
      <div className="match-strip">
        <div>
          <span className="eyebrow">MATCH CENTRE</span>
          <h1>{match?.title ?? 'No match available'}</h1>
        </div>
        <select
          aria-label="Select match"
          value={selectedId}
          onChange={(event) => selectMatch(event.target.value)}
        >
          {matchList.map((item) => (
            <option key={item.id} value={item.id}>
              {item.title}
            </option>
          ))}
        </select>
      </div>
      {notice && (
        <div className="notice" role="status">
          {notice}
          <button onClick={() => setNotice('')} aria-label="Dismiss message">
            ×
          </button>
        </div>
      )}
      {summary && (
        <section className="catchup panel">
          <div>
            <span className="eyebrow">SMART CATCH-UP</span>
            <h2>
              You missed {summary.missedBalls} delivery{summary.missedBalls === 1 ? '' : 'ies'}
            </h2>
            <p>
              {summary.runs} runs scored · {summary.wickets} wickets lost
            </p>
          </div>
          <div>
            <strong>Key events</strong>
            {summary.events.length ? (
              summary.events.map((event) => (
                <div key={event} className="event-line">
                  {event}
                </div>
              ))
            ) : (
              <div className="muted">No major events.</div>
            )}
            <p className="muted">{summary.situation}</p>
          </div>
          <button className="ghost" onClick={() => setCatchUp(null)}>
            Dismiss
          </button>
        </section>
      )}
      <section className="score-panel panel">
        <div className="score-heading">
          <div>
            <span className="live-pill">
              ● {match?.status === 'LIVE' ? 'LIVE' : (match?.status ?? 'NO MATCH')}
            </span>
            <h2>{score.innings === 1 ? 'Aurora Arrows' : 'Comet Chargers'}</h2>
          </div>
          <div className="score">
            <strong>
              {score.runs}
              <small>/{score.wickets}</small>
            </strong>
            <span>{score.overs} overs</span>
          </div>
        </div>
        <div className="metrics">
          <Metric label="Run rate" value={score.runRate.toFixed(2)} />
          <Metric label="Target" value={score.target?.toString() ?? '—'} />
          <Metric label="Required" value={score.requiredRuns?.toString() ?? '—'} />
          <Metric label="Req. rate" value={score.requiredRunRate?.toFixed(2) ?? '—'} />
        </div>
        <div className="players">
          <PlayerRow label="Batters" players={score.currentBatters} showStriker />
          <PlayerRow label="Bowling" players={[score.bowler, null]} />
        </div>
      </section>
      <div className="dashboard">
        <section className="panel feed">
          <div className="section-title">
            <div>
              <span className="eyebrow">LIVE FEED</span>
              <h2>Ball by ball</h2>
            </div>
            <span className="muted">{balls.length} deliveries</span>
          </div>
          {balls.length === 0 ? (
            <Empty text="Waiting for the first delivery…" />
          ) : (
            [...balls]
              .reverse()
              .slice(0, 16)
              .map((ball) => (
                <div className="delivery" key={ball.id}>
                  <span className="delivery-number">
                    {ball.over + 1}.{ball.delivery + 1}
                  </span>
                  <div>
                    <strong>{ball.striker?.name ?? 'Batter'}</strong>
                    <p>
                      {commentary[ball.id] ??
                        ball.aiCommentary ??
                        'Delivery recorded. Commentary will appear when available.'}
                    </p>
                  </div>
                  <b className={ball.isWicket ? 'wicket' : ball.batterRuns >= 4 ? 'boundary' : ''}>
                    {ball.isWicket ? 'W' : ball.batterRuns + ball.extraRuns}
                  </b>
                </div>
              ))
          )}
        </section>
        <aside className="side-stack">
          <section className="panel prediction">
            <div className="section-title">
              <div>
                <span className="eyebrow">FAN PLAY</span>
                <h2>Next over</h2>
              </div>
              <span className={`lock ${predictionIsOpen(score.legalDeliveries) ? 'open' : ''}`}>
                {predictionIsOpen(score.legalDeliveries) ? 'OPEN' : 'LOCKED'}
              </span>
            </div>
            <p className="muted">
              How many runs will over {Math.floor(score.legalDeliveries / 6) + 1} produce?
            </p>
            <div className="prediction-grid">
              {['0-5', '6-10', '11+'].map((bucket) => (
                <button
                  key={bucket}
                  disabled={!predictionIsOpen(score.legalDeliveries)}
                  onClick={() =>
                    submitPrediction(Math.floor(score.legalDeliveries / 6) + 1, bucket)
                  }
                >
                  {bucket}
                  <small>runs</small>
                </button>
              ))}
            </div>
            <small className="muted">
              {predictionIsOpen(score.legalDeliveries)
                ? 'One prediction per over.'
                : 'Opens late in the current over.'}
            </small>
          </section>
          <section className="panel">
            <div className="section-title">
              <div>
                <span className="eyebrow">RANKINGS</span>
                <h2>Live leaderboard</h2>
              </div>
            </div>
            {leaders.length ? (
              leaders.slice(0, 5).map((leader, index) => (
                <div className="leader" key={leader.userId}>
                  <span>{String(index + 1).padStart(2, '0')}</span>
                  <strong>{leader.name}</strong>
                  <b>{leader.points} pts</b>
                </div>
              ))
            ) : (
              <Empty text="Predictions will rank here." />
            )}
          </section>
        </aside>
      </div>
      <div className="lower-grid">
        <section className="panel">
          <div className="section-title">
            <div>
              <span className="eyebrow">COMMUNITY</span>
              <h2>Fan chat</h2>
            </div>
            <span className="muted">Moderated live</span>
          </div>
          <div className="chat-list">
            {chat.length ? (
              chat.slice(-8).map((message) => (
                <div className="chat-message" key={message.id}>
                  <span>{message.author.name.slice(0, 1).toUpperCase()}</span>
                  <p>
                    <strong>{message.author.name}</strong>
                    {message.text ?? message.body}
                  </p>
                </div>
              ))
            ) : (
              <Empty text="Be the first to join the conversation." />
            )}
          </div>
          <form className="inline-form" onSubmit={sendChat}>
            <input
              name="message"
              maxLength={500}
              placeholder={token ? 'Share a thought…' : 'Sign in to chat'}
              disabled={!token}
              aria-label="Chat message"
            />
            <button className="button" disabled={!token}>
              Send
            </button>
          </form>
        </section>
        <section className="panel ai-card">
          <span className="eyebrow">ASK THE MATCH AI</span>
          <h2>Verified answers from the live score</h2>
          <p className="muted">
            Ask about the score, required rate, batters or innings. Answers use current match facts
            only.
          </p>
          <form onSubmit={askQuestion}>
            <input
              name="question"
              maxLength={300}
              placeholder="Who is leading the scoring?"
              aria-label="Ask the Match AI"
            />
            <button className="button">
              Ask AI <span>↗</span>
            </button>
          </form>
          {aiAnswer && (
            <p className="ai-answer" role="status">
              {aiAnswer}
            </p>
          )}
        </section>
      </div>
      {authOpen && (
        <div className="modal-backdrop">
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="auth-title">
            <button className="close" onClick={() => setAuthOpen(false)} aria-label="Close">
              ×
            </button>
            <span className="eyebrow">WELCOME TO KRIKBUZZ</span>
            <h2 id="auth-title">
              {authMode === 'login' ? 'Sign in to your matchday' : 'Create your fan account'}
            </h2>
            <form onSubmit={submitAuth}>
              {authMode === 'signup' && (
                <input name="name" required placeholder="Your name" aria-label="Name" />
              )}
              <input
                name="email"
                type="email"
                required
                placeholder="Email address"
                aria-label="Email address"
              />
              <input
                name="password"
                type="password"
                required
                minLength={authMode === 'signup' ? 8 : 1}
                placeholder="Password"
                aria-label="Password"
              />
              <button className="button full">
                {authMode === 'login' ? 'Sign in' : 'Create account'}
              </button>
            </form>
            <button
              className="text-button"
              onClick={() => setAuthMode(authMode === 'login' ? 'signup' : 'login')}
            >
              {authMode === 'login'
                ? 'Need an account? Sign up'
                : 'Already have an account? Sign in'}
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
function PlayerRow({
  label,
  players,
  showStriker = false,
}: {
  label: string;
  players: [Scoreboard['currentBatters'][number], Scoreboard['currentBatters'][number]];
  showStriker?: boolean;
}) {
  return (
    <div className="player-row">
      <span>{label}</span>
      {players.map((player, index) =>
        player ? (
          <strong key={player.id}>
            {player.name}
            <small>{showStriker && index === 0 ? ' • striker' : ''}</small>
          </strong>
        ) : (
          <strong className="muted" key={index}>
            —
          </strong>
        ),
      )}
    </div>
  );
}
function Empty({ text }: { text: string }) {
  return <div className="empty">{text}</div>;
}
