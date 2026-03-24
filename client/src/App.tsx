import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import {
  ConversationRow,
  createDm,
  createGroup,
  fetchConversations,
  fetchMessages,
  fetchMe,
  fetchUsers,
  getToken,
  login,
  MessageRow,
  register,
  setToken,
  User,
} from './api';

type View = 'login' | 'app';

function formatTime(ts: number) {
  const d = new Date(ts);
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export default function App() {
  const [view, setView] = useState<View>(() => (getToken() ? 'app' : 'login'));
  const [me, setMe] = useState<User | null>(null);
  const [authError, setAuthError] = useState('');
  const [loginForm, setLoginForm] = useState({ username: '', password: '' });
  const [regForm, setRegForm] = useState({ username: '', password: '', displayName: '' });
  const [isRegister, setIsRegister] = useState(false);

  const [conversations, setConversations] = useState<ConversationRow[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [draft, setDraft] = useState('');
  const [users, setUsers] = useState<User[]>([]);
  const [showNewDm, setShowNewDm] = useState(false);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [selectedMembers, setSelectedMembers] = useState<Set<string>>(new Set());
  const [loadError, setLoadError] = useState('');

  const socketRef = useRef<Socket | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const activeConv = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId]
  );

  const refreshConversations = useCallback(async () => {
    const list = await fetchConversations();
    setConversations(list);
    return list;
  }, []);

  useEffect(() => {
    if (view !== 'app') return;
    let cancelled = false;
    (async () => {
      try {
        const u = await fetchMe();
        if (cancelled) return;
        setMe(u);
        setLoadError('');
        await refreshConversations();
        const ulist = await fetchUsers();
        if (!cancelled) setUsers(ulist);
      } catch {
        if (cancelled) return;
        setToken(null);
        setView('login');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [view, refreshConversations]);

  useEffect(() => {
    if (view !== 'app' || !getToken()) return;
    const s = io({
      path: '/socket.io',
      auth: { token: getToken() },
      transports: ['websocket', 'polling'],
    });
    socketRef.current = s;
    s.on('message', (payload: MessageRow & { conversationId: string }) => {
      const { conversationId, ...rest } = payload;
      setMessages((prev) => {
        if (conversationId !== activeId) return prev;
        if (prev.some((m) => m.id === rest.id)) return prev;
        return [...prev, rest];
      });
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversationId
            ? {
                ...c,
                lastMessage: { body: rest.body, createdAt: rest.createdAt, userId: rest.userId },
              }
            : c
        )
      );
    });
    return () => {
      s.disconnect();
      socketRef.current = null;
    };
  }, [view, activeId]);

  useEffect(() => {
    const s = socketRef.current;
    if (!s || !activeId) return;
    s.emit('join', { conversationId: activeId });
    return () => {
      s.emit('leave', { conversationId: activeId });
    };
  }, [activeId]);

  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    fetchMessages(activeId)
      .then((m) => {
        if (!cancelled) setMessages(m);
      })
      .catch(() => {
        if (!cancelled) setMessages([]);
      });
    return () => {
      cancelled = true;
    };
  }, [activeId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, activeId]);

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    try {
      if (isRegister) {
        const { token, user } = await register(
          regForm.username,
          regForm.password,
          regForm.displayName
        );
        setToken(token);
        setMe(user);
      } else {
        const { token, user } = await login(loginForm.username, loginForm.password);
        setToken(token);
        setMe(user);
      }
      setView('app');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed');
    }
  }

  function logout() {
    setToken(null);
    setMe(null);
    setActiveId(null);
    setConversations([]);
    setView('login');
  }

  async function openDm(user: User) {
    setShowNewDm(false);
    try {
      const { id } = await createDm(user.id);
      await refreshConversations();
      setActiveId(id);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not open chat');
    }
  }

  async function submitGroup() {
    if (!groupName.trim()) return;
    const ids = Array.from(selectedMembers);
    try {
      const { id } = await createGroup(groupName.trim(), ids);
      setShowNewGroup(false);
      setGroupName('');
      setSelectedMembers(new Set());
      await refreshConversations();
      setActiveId(id);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not create group');
    }
  }

  function sendMessage() {
    const text = draft.trim();
    if (!text || !activeId) return;
    const s = socketRef.current;
    if (s?.connected) {
      s.emit('message', { conversationId: activeId, body: text });
    }
    setDraft('');
  }

  if (view === 'login') {
    return (
      <div className="auth">
        <div className="auth-card">
          <div className="auth-brand">
            <span className="auth-logo" aria-hidden />
            <h1>Chat</h1>
            <p className="auth-sub">Messages and groups — simple and fast.</p>
          </div>
          <form onSubmit={handleAuth} className="auth-form">
            {isRegister && (
              <label className="field">
                <span>Display name</span>
                <input
                  value={regForm.displayName}
                  onChange={(e) => setRegForm((f) => ({ ...f, displayName: e.target.value }))}
                  autoComplete="name"
                  required
                />
              </label>
            )}
            <label className="field">
              <span>Username</span>
              <input
                value={isRegister ? regForm.username : loginForm.username}
                onChange={(e) =>
                  isRegister
                    ? setRegForm((f) => ({ ...f, username: e.target.value }))
                    : setLoginForm((f) => ({ ...f, username: e.target.value }))
                }
                autoComplete="username"
                required
              />
            </label>
            <label className="field">
              <span>Password</span>
              <input
                type="password"
                value={isRegister ? regForm.password : loginForm.password}
                onChange={(e) =>
                  isRegister
                    ? setRegForm((f) => ({ ...f, password: e.target.value }))
                    : setLoginForm((f) => ({ ...f, password: e.target.value }))
                }
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                required
              />
            </label>
            {authError && <p className="error">{authError}</p>}
            <button type="submit" className="btn-primary">
              {isRegister ? 'Create account' : 'Log in'}
            </button>
          </form>
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              setIsRegister(!isRegister);
              setAuthError('');
            }}
          >
            {isRegister ? 'Already have an account? Log in' : 'Need an account? Register'}
          </button>
        </div>
        <style>{authStyles}</style>
      </div>
    );
  }

  return (
    <div className="layout">
      <aside className="sidebar">
        <header className="sidebar-header">
          <div className="user-pill">
            <span className="avatar sm">{me?.displayName?.charAt(0) ?? '?'}</span>
            <div>
              <strong>{me?.displayName}</strong>
              <div className="muted sm">@{me?.username}</div>
            </div>
          </div>
          <button type="button" className="icon-btn" title="Log out" onClick={logout}>
            ⎋
          </button>
        </header>
        <div className="sidebar-actions">
          <button type="button" className="btn-secondary" onClick={() => setShowNewDm(true)}>
            New chat
          </button>
          <button type="button" className="btn-secondary" onClick={() => setShowNewGroup(true)}>
            New group
          </button>
        </div>
        {loadError && <p className="banner-error">{loadError}</p>}
        <ul className="chat-list">
          {conversations.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                className={`chat-item ${c.id === activeId ? 'active' : ''}`}
                onClick={() => setActiveId(c.id)}
              >
                <span className="avatar">{c.type === 'group' ? '👥' : c.title.charAt(0)}</span>
                <div className="chat-item-body">
                  <div className="row">
                    <span className="title">{c.title}</span>
                    {c.lastMessage && (
                      <span className="time">{formatTime(c.lastMessage.createdAt)}</span>
                    )}
                  </div>
                  <div className="preview muted">
                    {c.lastMessage
                      ? `${c.members.find((m) => m.id === c.lastMessage?.userId)?.displayName ?? ''}: ${c.lastMessage.body}`.trim()
                      : 'No messages yet'}
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      </aside>
      <main className="main">
        {!activeConv ? (
          <div className="empty-main">
            <div className="empty-icon" aria-hidden />
            <h2>Chat</h2>
            <p className="muted">Pick a conversation or start a new chat.</p>
          </div>
        ) : (
          <>
            <header className="main-header">
              <span className="avatar lg">
                {activeConv.type === 'group' ? '👥' : activeConv.title.charAt(0)}
              </span>
              <div>
                <h2>{activeConv.title}</h2>
                <p className="muted sm">
                  {activeConv.type === 'group'
                    ? `${activeConv.memberCount} members`
                    : activeConv.members.map((m) => m.displayName).join(', ')}
                </p>
              </div>
            </header>
            <div className="messages">
              {messages.map((m) => {
                const mine = m.userId === me?.id;
                return (
                  <div key={m.id} className={`bubble-row ${mine ? 'mine' : ''}`}>
                    {!mine && activeConv.type === 'group' && (
                      <span className="sender">{m.displayName}</span>
                    )}
                    <div className={`bubble ${mine ? 'out' : 'in'}`}>
                      <div>{m.body}</div>
                      <time className="bubble-time">{formatTime(m.createdAt)}</time>
                    </div>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>
            <footer className="composer">
              <input
                placeholder="Type a message"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
              />
              <button type="button" className="send-btn" onClick={sendMessage} disabled={!draft.trim()}>
                Send
              </button>
            </footer>
          </>
        )}
      </main>

      {showNewDm && (
        <div className="modal-overlay" role="dialog" aria-modal>
          <div className="modal">
            <h3>New chat</h3>
            <p className="muted sm">Choose someone to message</p>
            <ul className="user-pick">
              {users.map((u) => (
                <li key={u.id}>
                  <button type="button" onClick={() => openDm(u)}>
                    <span className="avatar sm">{u.displayName.charAt(0)}</span>
                    <span>{u.displayName}</span>
                    <span className="muted sm">@{u.username}</span>
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" className="btn-secondary full" onClick={() => setShowNewDm(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {showNewGroup && (
        <div className="modal-overlay" role="dialog" aria-modal>
          <div className="modal">
            <h3>New group</h3>
            <label className="field">
              <span>Group name</span>
              <input value={groupName} onChange={(e) => setGroupName(e.target.value)} />
            </label>
            <p className="muted sm">Members (you are included automatically)</p>
            <ul className="user-pick compact">
              {users.map((u) => (
                <li key={u.id}>
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={selectedMembers.has(u.id)}
                      onChange={() =>
                        setSelectedMembers((s) => {
                          const n = new Set(s);
                          if (n.has(u.id)) n.delete(u.id);
                          else n.add(u.id);
                          return n;
                        })
                      }
                    />
                    <span className="avatar sm">{u.displayName.charAt(0)}</span>
                    {u.displayName}
                  </label>
                </li>
              ))}
            </ul>
            <div className="modal-actions">
              <button type="button" className="btn-secondary" onClick={() => setShowNewGroup(false)}>
                Cancel
              </button>
              <button type="button" className="btn-primary" onClick={submitGroup}>
                Create group
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{layoutStyles}</style>
    </div>
  );
}

const authStyles = `
.auth {
  min-height: 100%;
  display: grid;
  place-items: center;
  padding: 2rem;
  background: radial-gradient(ellipse 80% 60% at 50% -20%, rgba(0, 168, 132, 0.25), transparent),
    var(--bg-app);
}
.auth-card {
  width: 100%;
  max-width: 400px;
  background: var(--bg-panel);
  border-radius: 12px;
  padding: 2rem;
  border: 1px solid var(--border);
  box-shadow: 0 24px 48px rgba(0, 0, 0, 0.35);
}
.auth-brand { text-align: center; margin-bottom: 1.5rem; }
.auth-brand h1 { margin: 0.5rem 0 0.25rem; font-size: 1.75rem; }
.auth-sub { margin: 0; color: var(--text-muted); font-size: 0.9rem; }
.auth-logo {
  display: inline-block;
  width: 48px;
  height: 48px;
  border-radius: 12px;
  background: linear-gradient(145deg, var(--accent), #008069);
}
.auth-form { display: flex; flex-direction: column; gap: 1rem; }
.field { display: flex; flex-direction: column; gap: 0.35rem; font-size: 0.85rem; color: var(--text-muted); }
.field input {
  background: var(--bg-input);
  padding: 0.65rem 0.85rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  color: var(--text);
}
.field input:focus { border-color: var(--accent); }
.btn-primary {
  background: var(--accent);
  color: #fff;
  padding: 0.75rem 1rem;
  border-radius: 8px;
  font-weight: 600;
  margin-top: 0.25rem;
}
.btn-primary:hover { background: var(--accent-hover); }
.link-btn {
  width: 100%;
  margin-top: 1rem;
  color: var(--accent);
  font-size: 0.9rem;
}
.error { color: #ff6b6b; margin: 0; font-size: 0.9rem; }
`;

const layoutStyles = `
.layout {
  display: grid;
  grid-template-columns: 360px 1fr;
  height: 100%;
  max-width: 1400px;
  margin: 0 auto;
  border-left: 1px solid var(--border);
  border-right: 1px solid var(--border);
}
.sidebar {
  display: flex;
  flex-direction: column;
  background: var(--bg-panel);
  border-right: 1px solid var(--border);
  min-height: 0;
}
.sidebar-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.75rem 1rem;
  background: var(--bg-header);
}
.user-pill { display: flex; align-items: center; gap: 0.75rem; }
.avatar {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: var(--bg-input);
  display: grid;
  place-items: center;
  font-weight: 600;
  flex-shrink: 0;
}
.avatar.sm { width: 32px; height: 32px; font-size: 0.85rem; }
.avatar.lg { width: 44px; height: 44px; }
.icon-btn {
  opacity: 0.8;
  padding: 0.5rem;
  border-radius: 8px;
}
.icon-btn:hover { background: var(--bg-input); }
.sidebar-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.5rem;
  padding: 0.75rem 1rem;
}
.btn-secondary {
  background: var(--bg-input);
  padding: 0.5rem 0.75rem;
  border-radius: 8px;
  font-size: 0.85rem;
  border: 1px solid var(--border);
}
.btn-secondary:hover { border-color: var(--text-muted); }
.btn-secondary.full { width: 100%; margin-top: 1rem; }
.banner-error {
  margin: 0 1rem 0.5rem;
  padding: 0.5rem;
  background: rgba(234, 0, 56, 0.15);
  border-radius: 8px;
  font-size: 0.85rem;
  color: #ff8a98;
}
.chat-list {
  list-style: none;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  flex: 1;
}
.chat-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.65rem 1rem;
  text-align: left;
  border: none;
  border-bottom: 1px solid rgba(42, 57, 66, 0.5);
  background: transparent;
  color: inherit;
}
.chat-item:hover { background: rgba(255, 255, 255, 0.04); }
.chat-item.active { background: rgba(0, 168, 132, 0.12); }
.chat-item-body { min-width: 0; flex: 1; }
.chat-item .row { display: flex; justify-content: space-between; gap: 0.5rem; }
.chat-item .title { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.chat-item .time { font-size: 0.75rem; color: var(--text-muted); flex-shrink: 0; }
.preview { font-size: 0.8rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.muted { color: var(--text-muted); }
.sm { font-size: 0.8rem; }
.main {
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--bg-chat);
  background-image: url("data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%231a252b' fill-opacity='0.35'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E");
}
.empty-main {
  flex: 1;
  display: grid;
  place-content: center;
  justify-items: center;
  text-align: center;
  padding: 2rem;
}
.empty-icon {
  width: 200px;
  height: 120px;
  opacity: 0.35;
  background: linear-gradient(180deg, var(--accent) 0%, transparent 100%);
  border-radius: 16px;
  mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='white'%3E%3Cpath d='M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z'/%3E%3C/svg%3E") center / contain no-repeat;
  -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='white'%3E%3Cpath d='M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z'/%3E%3C/svg%3E") center / contain no-repeat;
}
.empty-main h2 { margin: 1rem 0 0.25rem; font-weight: 600; }
.main-header {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  padding: 0.65rem 1.25rem;
  background: var(--bg-header);
  border-bottom: 1px solid var(--border);
}
.main-header h2 { margin: 0; font-size: 1.05rem; font-weight: 600; }
.messages {
  flex: 1;
  overflow-y: auto;
  padding: 1rem 1.25rem 0.5rem;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}
.bubble-row {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  max-width: 75%;
}
.bubble-row.mine { align-self: flex-end; align-items: flex-end; }
.sender { font-size: 0.72rem; color: var(--accent); margin-bottom: 0.15rem; padding-left: 0.35rem; }
.bubble {
  padding: 0.45rem 0.65rem 0.35rem;
  border-radius: 8px;
  position: relative;
  min-width: 64px;
  box-shadow: 0 1px 0.5px rgba(0, 0, 0, 0.13);
}
.bubble.in { background: var(--bg-bubble-in); border-top-left-radius: 2px; }
.bubble.out { background: var(--bg-bubble-out); border-top-right-radius: 2px; }
.bubble-time {
  display: block;
  text-align: right;
  font-size: 0.65rem;
  color: var(--text-muted);
  margin-top: 0.2rem;
}
.bubble.out .bubble-time { color: rgba(233, 237, 239, 0.65); }
.composer {
  display: flex;
  gap: 0.5rem;
  padding: 0.65rem 1rem 1rem;
  align-items: center;
  background: var(--bg-header);
}
.composer input {
  flex: 1;
  background: var(--bg-input);
  border-radius: 24px;
  padding: 0.65rem 1rem;
  border: 1px solid transparent;
}
.composer input:focus { border-color: var(--accent); }
.send-btn {
  background: var(--accent);
  color: #fff;
  padding: 0.55rem 1.1rem;
  border-radius: 20px;
  font-weight: 600;
  font-size: 0.9rem;
}
.send-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.send-btn:not(:disabled):hover { background: var(--accent-hover); }
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.55);
  display: grid;
  place-items: center;
  z-index: 50;
  padding: 1rem;
}
.modal {
  background: var(--bg-panel);
  border-radius: 12px;
  padding: 1.25rem;
  width: 100%;
  max-width: 380px;
  max-height: 85vh;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border);
}
.modal h3 { margin: 0 0 0.5rem; }
.user-pick {
  list-style: none;
  margin: 0.75rem 0 0;
  padding: 0;
  overflow-y: auto;
  max-height: 240px;
}
.user-pick.compact { max-height: 200px; }
.user-pick li button {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.5rem;
  border-radius: 8px;
  text-align: left;
}
.user-pick li button:hover { background: var(--bg-input); }
.check-row {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.35rem 0.25rem;
  cursor: pointer;
}
.modal-actions { display: flex; gap: 0.5rem; justify-content: flex-end; margin-top: 1rem; }
@media (max-width: 768px) {
  .layout { grid-template-columns: 1fr; }
}
`;
