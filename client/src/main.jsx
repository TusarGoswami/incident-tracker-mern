import React, { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "/api";
const tokenKey = "incident-tracker-token";
const emptyStats = { meanTimeToAcknowledgeMs: null, meanTimeToResolveMs: null };

async function api(path, { token, ...options } = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options?.headers
    }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error?.message || `Request failed (${response.status})`);
  return body.data;
}

function formatDuration(milliseconds) {
  if (milliseconds == null) return "—";
  const totalMinutes = Math.max(0, Math.round(milliseconds / 60000));
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours < 24) return `${hours}h ${minutes}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

function Login({ onLogin }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      await onLogin(email, password);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-shell">
      <form className="login-card" onSubmit={submit}>
        <div className="brand-mark">IT</div>
        <p className="eyebrow">OPERATIONS</p>
        <h1>Welcome back</h1>
        <p className="muted">Sign in to manage active incidents.</p>
        <label htmlFor="email">Email</label>
        <input id="email" type="email" autoComplete="username" required value={email}
          onChange={(event) => setEmail(event.target.value)} />
        <label htmlFor="password">Password</label>
        <input id="password" type="password" autoComplete="current-password" required value={password}
          onChange={(event) => setPassword(event.target.value)} />
        {error && <p className="notice error" role="alert">{error}</p>}
        <button className="primary full-width" type="submit" disabled={loading}>
          {loading ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}

function Stats({ stats }) {
  return (
    <section className="stats-grid" aria-label="Incident response statistics">
      <article className="stat-card">
        <span className="stat-label">MEAN TIME TO ACKNOWLEDGE</span>
        <strong>{formatDuration(stats.meanTimeToAcknowledgeMs)}</strong>
      </article>
      <article className="stat-card">
        <span className="stat-label">MEAN TIME TO RESOLVE</span>
        <strong>{formatDuration(stats.meanTimeToResolveMs)}</strong>
      </article>
    </section>
  );
}

function IncidentList({ incidents, selectedId, onSelect, loading, error }) {
  if (loading) return <p className="panel-state">Loading incidents…</p>;
  if (error) return <p className="panel-state error-text">{error}</p>;
  if (!incidents.length) return <p className="panel-state">No incidents match these filters.</p>;

  return (
    <div className="incident-list">
      {incidents.map((incident) => (
        <button className={`incident-row ${selectedId === incident._id ? "selected" : ""}`}
          key={incident._id} onClick={() => onSelect(incident._id)}>
          <span className={`severity-dot ${incident.severity}`} />
          <span className="incident-summary">
            <strong>{incident.title}</strong>
            <small>{incident.service} · {new Date(incident.createdAt).toLocaleString()}</small>
          </span>
          <span className={`status-pill ${incident.status}`}>{incident.status}</span>
        </button>
      ))}
    </div>
  );
}

function IncidentDetail({ incident, loading, error, onAction, actionLoading }) {
  if (loading) return <section className="detail-panel panel-state">Loading incident…</section>;
  if (error) return <section className="detail-panel panel-state error-text">{error}</section>;
  if (!incident) {
    return <section className="detail-panel panel-state">Select an incident to see its details.</section>;
  }

  return (
    <section className="detail-panel">
      <div className="detail-heading">
        <div>
          <div className="eyebrow">INCIDENT DETAILS</div>
          <h2>{incident.title}</h2>
          <p className="muted">{incident.service} <span className="separator">/</span> {incident.fingerprint}</p>
        </div>
        <span className={`status-pill ${incident.status}`}>{incident.status}</span>
      </div>
      <div className="detail-facts">
        <div><span>Severity</span><strong className={`severity-label ${incident.severity}`}>{incident.severity}</strong></div>
        <div><span>Alerts</span><strong>{incident.alertCount}</strong></div>
        <div><span>Assigned to</span><strong>{incident.assignee?.name || "Unassigned"}</strong></div>
        <div><span>Created</span><strong>{new Date(incident.createdAt).toLocaleString()}</strong></div>
      </div>
      {incident.status !== "resolved" && (
        <div className="actions">
          {incident.status === "open" && (
            <button className="secondary" disabled={actionLoading} onClick={() => onAction("acknowledge")}>
              Acknowledge
            </button>
          )}
          <button className="primary" disabled={actionLoading} onClick={() => onAction("resolve")}>
            {actionLoading ? "Saving…" : "Resolve incident"}
          </button>
        </div>
      )}
      <div className="timeline-heading"><h3>Timeline</h3></div>
      {incident.timeline?.length ? (
        <ol className="timeline">
          {[...incident.timeline].reverse().map((entry, index) => (
            <li key={`${entry.action}-${entry.createdAt}-${index}`}>
              <span className="timeline-marker" />
              <div><strong>{entry.action.replaceAll("_", " ")}</strong>
                {entry.details && <p>{entry.details}</p>}
                <small>{new Date(entry.createdAt).toLocaleString()}</small>
              </div>
            </li>
          ))}
        </ol>
      ) : <p className="muted">No timeline activity yet.</p>}
    </section>
  );
}

function Dashboard({ user, token, onLogout }) {
  const [filters, setFilters] = useState({ status: "", severity: "", service: "" });
  const [incidents, setIncidents] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedIncident, setSelectedIncident] = useState(null);
  const [stats, setStats] = useState(emptyStats);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [actionLoading, setActionLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ pages: 1, total: 0 });

  const loadIncidents = useCallback(async () => {
    setListLoading(true);
    setListError("");
    try {
      const params = new URLSearchParams({ page: String(page), limit: "20" });
      Object.entries(filters).forEach(([key, value]) => { if (value) params.set(key, value); });
      const data = await api(`/incidents?${params}`, { token });
      setIncidents(data.items);
      setPagination(data.pagination);
      if (selectedId && !data.items.some((incident) => incident._id === selectedId)) {
        setSelectedId(null);
        setSelectedIncident(null);
      }
    } catch (error) {
      setListError(error.message);
      if (error.message.includes("token") || error.message.includes("Authentication")) onLogout();
    } finally {
      setListLoading(false);
    }
  }, [filters, onLogout, page, selectedId, token]);

  const loadStats = useCallback(async () => {
    try {
      setStats(await api("/incidents/stats", { token }));
    } catch (error) {
      setListError(error.message);
    }
  }, [token]);

  useEffect(() => { loadIncidents(); }, [loadIncidents]);
  useEffect(() => { loadStats(); }, [loadStats]);

  async function selectIncident(id) {
    setSelectedId(id);
    setSelectedIncident(null);
    setDetailLoading(true);
    setDetailError("");
    try {
      const data = await api(`/incidents/${id}`, { token });
      setSelectedIncident(data.incident);
    } catch (error) {
      setDetailError(error.message);
    } finally {
      setDetailLoading(false);
    }
  }

  async function changeStatus(action) {
    if (!selectedId) return;
    setActionLoading(true);
    setDetailError("");
    try {
      const data = await api(`/incidents/${selectedId}/${action}`, {
        token,
        method: "POST"
      });
      setSelectedIncident(data.incident);
      await Promise.all([loadIncidents(), loadStats()]);
    } catch (error) {
      setDetailError(error.message);
    } finally {
      setActionLoading(false);
    }
  }

  function updateFilter(key, value) {
    setPage(1);
    setFilters((current) => ({ ...current, [key]: value }));
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" onClick={(event) => event.preventDefault()}>
          <span className="brand-mark small">IT</span><span>Incident Tracker</span>
        </a>
        <div className="user-menu"><span>{user.name}</span><button className="text-button" onClick={onLogout}>Sign out</button></div>
      </header>
      <div className="content">
        <div className="page-heading">
          <div><p className="eyebrow">OPERATIONS CENTER</p><h1>Incidents</h1>
            <p className="muted">Monitor and respond to service disruptions.</p></div>
          <button className="secondary refresh-button" onClick={() => { loadIncidents(); loadStats(); }}>Refresh</button>
        </div>
        <Stats stats={stats} />
        <section className="workspace">
          <div className="list-panel">
            <div className="list-heading"><div><h2>Active incidents</h2><span className="muted">{pagination.total} total</span></div></div>
            <div className="filters">
              <label>Status<select value={filters.status} onChange={(event) => updateFilter("status", event.target.value)}>
                <option value="">All statuses</option><option value="open">Open</option><option value="acknowledged">Acknowledged</option>
              </select></label>
              <label>Severity<select value={filters.severity} onChange={(event) => updateFilter("severity", event.target.value)}>
                <option value="">All severities</option><option value="critical">Critical</option><option value="high">High</option>
                <option value="medium">Medium</option><option value="low">Low</option>
              </select></label>
              <label>Service<input value={filters.service} placeholder="Filter service"
                onChange={(event) => updateFilter("service", event.target.value)} /></label>
            </div>
            <IncidentList incidents={incidents} selectedId={selectedId} onSelect={selectIncident}
              loading={listLoading} error={listError} />
            <div className="pagination">
              <button className="text-button" disabled={page <= 1 || listLoading} onClick={() => setPage((value) => value - 1)}>← Previous</button>
              <span>Page {page} of {Math.max(1, pagination.pages)}</span>
              <button className="text-button" disabled={page >= pagination.pages || listLoading} onClick={() => setPage((value) => value + 1)}>Next →</button>
            </div>
          </div>
          <IncidentDetail incident={selectedIncident} loading={detailLoading} error={detailError}
            onAction={changeStatus} actionLoading={actionLoading} />
        </section>
      </div>
    </main>
  );
}

function App() {
  const [token, setToken] = useState(() => localStorage.getItem(tokenKey));
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem("incident-tracker-user")); } catch { return null; }
  });

  async function login(email, password) {
    const data = await api("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
    localStorage.setItem(tokenKey, data.token);
    localStorage.setItem("incident-tracker-user", JSON.stringify(data.user));
    setToken(data.token);
    setUser(data.user);
  }

  const logout = useCallback(() => {
    localStorage.removeItem(tokenKey);
    localStorage.removeItem("incident-tracker-user");
    setToken(null);
    setUser(null);
  }, []);

  if (!token || !user) return <Login onLogin={login} />;
  return <Dashboard user={user} token={token} onLogout={logout} />;
}

createRoot(document.getElementById("root")).render(
  <React.StrictMode><App /></React.StrictMode>
);
