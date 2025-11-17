// src/pages/ProfilePage.jsx
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import "./ProfilePage.css";
import IconAvatar from "../assets/avatars/IconAvatar.svg";

const API_BASE = import.meta.env.VITE_API_BASE || "https://gia-xosi.onrender.com/";

const NAV = [
  { key: "overview", label: "Overview" },
  { key: "security", label: "Security info" },
  { key: "devices",  label: "Devices" },
  { key: "password", label: "Change password" },
];

/* Simple toast popup */
function Toast({ message }) {
  if (!message) return null;
  return (
    <div className="gia-toast" role="status" aria-live="polite">
      {message}
    </div>
  );
}

/* ---------- Time bars (Instagram-like) ---------- */
function UsageBars({ days }) {
  if (!days || !days.length) {
    return (
      <div className="muted" style={{ padding: "8px 0" }}>
        No data yet. Keep this tab open for a minute.
      </div>
    );
  }

  const max = Math.max(1, ...days.map((d) => d.seconds));
  const labels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const todayISO = new Date().toISOString().slice(0, 10);

  const railHeight = 160; // fixed px rail so bars always show

  return (
    <div className="usage-wrap">
      <div className="usage-bars">
        {days.map((d, idx) => {
          const date = new Date(d.date + "T00:00:00");
          const label =
            labels[date.getDay()] ||
            ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][idx];
          const totalMinutes = Math.round(d.seconds / 60);
          const hours = Math.floor(totalMinutes / 60);
          const mins = totalMinutes % 60;
          const timeLabel = hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;

          const isToday = d.date === todayISO;
          const h = Math.max(6, Math.round((d.seconds / max) * (railHeight - 6)));

          return (
            <div
              className={`usage-col ${isToday ? "is-today" : ""}`}
              key={d.date}
              title={`${label}: ${timeLabel}`}
            >
              <div className="bar-rail" style={{ height: railHeight }}>
                <div className="bar" style={{ height: h }} />
                <div className="bar-value">{timeLabel}</div>
              </div>
              <div className="lbl">{label}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function ProfilePage() {
  const navigate = useNavigate();

  const userLS = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem("user")) || {};
    } catch {
      return {};
    }
  }, []);
  const fallbackName = userLS?.fullName || userLS?.name || "User";
  const fallbackEmail = userLS?.email || "user@example.com";

  const [active, setActive] = useState("overview");
  const [me, setMe] = useState(null);

  // usage
  const [usage, setUsage] = useState({ today_seconds: 0, week_seconds: 0 });
  const [daily, setDaily] = useState([]);
  const [rangeType, setRangeType] = useState("today"); // default Today
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");

  // sessions
  const [sessions, setSessions] = useState([]);

  // overlays
  const [overlayOpen, setOverlayOpen] = useState(false);    // edit profile
  const [photoMsg, setPhotoMsg] = useState("");             // (kept for compatibility; toast is used)
  const [pwModalOpen, setPwModalOpen] = useState(false);    // change password modal
  const [mfaOpen, setMfaOpen] = useState(false);            // security info modal

  const fileRef = useRef(null);

  // password & 2FA state
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMsg, setPwMsg] = useState("");
  const [mfaMsg, setMfaMsg] = useState("");
  const [mfaCode, setMfaCode] = useState("");

  // eye / hover show password: only for confirm field
  const confRef = useRef(null);

  // toast
  const [toast, setToast] = useState("");
  const showToast = (msg, ms = 2400) => {
    setToast(msg);
    window.clearTimeout(showToast._t);
    showToast._t = window.setTimeout(() => setToast(""), ms);
  };

  // token (support all common keys)
  const tokenCandidates = [
    localStorage.getItem("auth_token"),
    localStorage.getItem("authToken"),
    localStorage.getItem("token"),
  ];
  const authToken = tokenCandidates.find(Boolean) || "";
  const authHeader = authToken ? { Authorization: `Bearer ${authToken}` } : {};
  const fmtSecs = (s = 0) =>
    `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;

  /* ---------- LOCAL DATE HELPERS (fix duplicate Sunday / UTC shift) ---------- */
  // format a Date as local YYYY-MM-DD (no UTC conversion)
  const toLocalDate = (d) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };

  // Compute Monday of current week (local time), return local YYYY-MM-DDs
  function getCurrentWeekStartEnd() {
    const today = new Date(); // local
    const day = today.getDay(); // 0=Sun, 1=Mon, ..., 6=Sat
    // We want Monday as start. Compute diff from Monday.
    const diffToMonday = (day + 6) % 7; // Mon->0, Tue->1, ..., Sun->6
    const monday = new Date(today);
    monday.setHours(0, 0, 0, 0);
    monday.setDate(today.getDate() - diffToMonday);

    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    sunday.setHours(23, 59, 59, 999);

    // return local YYYY-MM-DD strings for API
    return { start: toLocalDate(monday), end: toLocalDate(sunday) };
  }

  // ---------- Avatar version state (cache-bust) ----------
  // increment this to force browsers to re-request the avatar (avoid 304 cached stale image)
  const [avatarVersion, setAvatarVersion] = useState(Date.now());

  async function loadAll(initial = true) {
    if (!authToken) return;
    const [meRes, usRes] = await Promise.all([
      fetch(`${API_BASE}/api/me`, { headers: authHeader }).then((r) => r.json()),
      fetch(`${API_BASE}/api/me/usage/summary?days=7`, {
        headers: authHeader,
      }).then((r) => r.json()),
    ]);
    setMe(meRes);
    // bump avatar version when we load user so avatar gets a fresh query param
    setAvatarVersion(Date.now());

    setUsage(usRes);

    const ssRes = await fetch(`${API_BASE}/api/me/sessions?days=14`, {
      headers: authHeader,
    }).then((r) => r.json());
    setSessions(ssRes.sessions || []);

    await reloadDaily(initial);
  }

  async function reloadDaily(initial = false) {
    if (!authToken) return;
    let url = `${API_BASE}/api/me/usage/daily`;

    if (rangeType === "today") {
      url += "?days=1";
    } else if (rangeType === "week") {
      // Force Monday→Sunday window using LOCAL dates
      const { start, end } = getCurrentWeekStartEnd();
      url += `?start=${start}&end=${end}`;
    } else if (rangeType === "month") {
      url += "?days=30";
    } else if (rangeType === "custom" && start && end) {
      url += `?start=${start}&end=${end}`;
    } else if (initial) {
      // default to this week on first paint if not “today”
      const { start: s, end: e } = getCurrentWeekStartEnd();
      url += `?start=${s}&end=${e}`;
    } else {
      return;
    }

    const dRes = await fetch(url, { headers: authHeader }).then((r) => r.json());
    let rows = dRes.days || [];

    // Normalize to exactly 7 days (Mon→Sun) for week view or initial load
    if (rangeType === "week" || initial) {
      const { start } = getCurrentWeekStartEnd();
      const [y, m, d] = start.split("-").map(Number);
      const mon = new Date(y, m - 1, d);
      mon.setHours(0, 0, 0, 0);

      // Map incoming seconds by date for quick lookup
      const byDate = new Map(rows.map((x) => [x.date, x.seconds || 0]));

      const seven = [];
      for (let i = 0; i < 7; i++) {
        const cur = new Date(mon);
        cur.setDate(mon.getDate() + i);
        const dateStr = toLocalDate(cur); // local date string
        seven.push({ date: dateStr, seconds: byDate.get(dateStr) || 0 });
      }
      rows = seven;
    }

    setDaily(rows);
  }

  // initial
  useEffect(() => {
    loadAll(true); // eslint-disable-next-line
  }, []);
  useEffect(() => {
    reloadDaily(); // eslint-disable-next-line
  }, [rangeType, start, end]);

  // heartbeat for "Time management" + live refresh
  useEffect(() => {
    if (!authToken) return;

    const pingAndRefresh = async () => {
      try {
        await fetch(`${API_BASE}/api/usage/ping`, {
          method: "POST",
          headers: { ...authHeader },
        });

        const summary = await fetch(`${API_BASE}/api/me/usage/summary?days=7`, {
          headers: authHeader,
        }).then((r) => r.json());
        setUsage(summary);

        // keep the current range selection
        await reloadDaily(false);
      } catch {
        /* ignore */
      }
    };

    // run once quickly, then every minute
    pingAndRefresh();
    const t = setInterval(pingAndRefresh, 60000);
    return () => clearInterval(t);
  }, [authToken, rangeType, start, end]); // include deps so it respects selected range

  // avatar upload
  const onPhotoChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("avatar", file);
    await fetch(`${API_BASE}/api/me/avatar`, {
      method: "POST",
      headers: { ...authHeader },
      body: fd,
    });
    const updated = await fetch(`${API_BASE}/api/me`, {
      headers: authHeader,
    }).then((r) => r.json());
    setMe(updated);

    // bump avatarVersion to force browser to re-request the image and avoid caching
    setAvatarVersion(Date.now());

    setPhotoMsg("Profile picture updated successfully.");
    showToast("Profile picture updated successfully.");
    // write to localStorage so the topbar (or others) can pick it up
    try {
      const prev = JSON.parse(localStorage.getItem("user") || "{}");
      localStorage.setItem(
        "user",
        JSON.stringify({ ...prev, avatar_url: updated?.avatar_url })
      );
      // optional: let other tabs/components know
      window.dispatchEvent(new Event("storage"));
    } catch {}

    setOverlayOpen(false);
    // small toast-like timeout (optional for legacy notice)
    setTimeout(() => setPhotoMsg(""), 3500);
  };

  // change password (snake_case keys + reads {success,message})
  const onChangePassword = async (e) => {
    e.preventDefault();
    if (pwSaving) return;
    setPwSaving(true);
    setPwMsg("");

    // 🔧 Keep a stable reference to the form (React pools events)
    const form = e.currentTarget;

    try {
      const data = new FormData(form);
      const payload = {
        current_password: (data.get("current_password") || "").trim(),
        new_password: (data.get("new_password") || "").trim(),
        confirm_password: (data.get("confirm_password") || "").trim(),
      };

      const res = await fetch(`${API_BASE}/api/me/password`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader },
        body: JSON.stringify(payload),
      });

      const raw = await res.text();
      let out = {};
      try { out = raw ? JSON.parse(raw) : {}; } catch {}

      if (res.ok) {
        // ✅ success
        form.reset();                          // ← use the saved form ref
        if (confRef.current) confRef.current.value = "";
        setPwMsg("");
        setPwModalOpen(false);
        setActive("overview");
        showToast(out.message || "Password updated successfully.");
        return;
      }

      const msg = out.error || out.message || `Request failed (${res.status})`;
      console.error("Change password failed (HTTP):", { status: res.status, out, raw });
      setPwMsg(msg);
    } catch (err) {
      console.error("Change password failed:", err);
      // Show the real error if present; otherwise the generic text
      setPwMsg(err?.message || "Network error. Please try again.");
    } finally {
      setPwSaving(false);
    }
  };

  // email 2FA
  const sendMfaEmail = async () => {
    setMfaMsg("Sending code…");
    const res = await fetch(`${API_BASE}/api/mfa/email/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeader },
    });
    const out = await res.json();
    setMfaMsg(
      res.ok ? "Code sent. Check server logs in dev." : out.error || "Failed to send code"
    );
  };
  const verifyMfaEmail = async (e) => {
    e.preventDefault();
    setMfaMsg("Verifying…");
    const res = await fetch(`${API_BASE}/api/mfa/email/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeader },
      body: JSON.stringify({ code: mfaCode }),
    });
    const out = await res.json();
    setMfaMsg(res.ok ? "Email 2FA enabled." : out.error || "Invalid code");
    if (res.ok) {
      const updated = await fetch(`${API_BASE}/api/me`, {
        headers: authHeader,
      }).then((r) => r.json());
      setMe(updated);
      setMfaCode("");
      setTimeout(() => setMfaOpen(false), 800);
    }
  };

  const lastSession = sessions?.[0];

  // helper: eye hover → show password (confirm field only)
  const makeHoverHandlers = (ref) => ({
    onMouseEnter: () => {
      if (ref.current) ref.current.type = "text";
    },
    onMouseLeave: () => {
      if (ref.current) ref.current.type = "password";
    },
  });

  const openPwModalFromTab = () => {
    setActive("password");
    setPwModalOpen(true);
  };

  // build avatar src with cache-bust version param
  const avatarSrc = me?.avatar_url
    ? `${me.avatar_url}${me.avatar_url.includes("?") ? "&" : "?"}v=${avatarVersion}`
    : IconAvatar;

  return (
    <div className="gia-profile-shell">
      {/* brand | spacer | tabs | avatar */}
      <header
        className="gia-topbar"
        style={{
          display: "grid",
          gridTemplateColumns: "auto 1fr auto auto",
          alignItems: "center",
          gap: 16,
        }}
      >
        <button
          className="back-btn"
          onClick={() => navigate(-1)}
          aria-label="Back"
        >
          ←
        </button>

        <div className="" style={{ whiteSpace: "nowrap" }}>
          <span className="">GIA</span>
          <span>Homecare</span>
          <span aria-hidden> | </span>
          <span>My Account</span>
        </div>

        {/* Tabs right-aligned */}
        <nav
          className="plain-nav"
          aria-label="Profile sections"
          style={{ justifySelf: "end" }}
        >
          {NAV.map((item) => {
            const isActive = active === item.key;
            return (
              <a
                key={item.key}
                href="#"
                className={`plain-link ${isActive ? "active" : ""}`}
                onClick={(e) => {
                  e.preventDefault();
                  if (item.key === "password") {
                    openPwModalFromTab();
                  } else {
                    setActive(item.key);
                  }
                }}
                aria-current={isActive ? "page" : undefined}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        {/* Small round avatar (button) */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => setOverlayOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") setOverlayOpen(true);
          }}
          aria-label="Edit profile picture"
          className="avatar-btn"
          style={{
            justifySelf: "end",
            width: 36,
            height: 36,
            borderRadius: "999px",
            border: "1px solid var(--border)",
            background: "#fff",
            overflow: "hidden",
            display: "grid",
            placeItems: "center",
            boxShadow: "none",
            cursor: "pointer",
          }}
        >
          <img
            src={avatarSrc}
            alt="profile"
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              borderRadius: "50%",
            }}
          />
        </div>
      </header>

      {/* Edit profile overlay */}
      {overlayOpen && (
        <div
          className="overlay-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOverlayOpen(false);
          }}
        >
          <div className="overlay-card" role="dialog" aria-modal="true">
            <div className="overlay-head">
              <span>Edit profile</span>
              <button
                className="overlay-close x"
                onClick={() => setOverlayOpen(false)}
                aria-label="Close"
                title="Close"
              >
                ×
              </button>
            </div>

            <div className="overlay-body">
              <div className="overlay-row">
                <img
                  className="overlay-avatar"
                  src={avatarSrc}
                  alt="avatar preview"
                />
                <div>
                  <div className="overlay-name">
                    {me?.full_name || fallbackName}
                  </div>
                  <div className="muted" style={{ marginTop: 2 }}>
                    {me?.email || fallbackEmail}
                  </div>
                </div>
              </div>

              <div className="overlay-change">
                <div className="overlay-change-head">Change photo</div>
                <div
                  className="overlay-change-body center-actions"
                  style={{ display: "flex" }}
                >
                  <button
                    className="overlay-primary wide"
                    onClick={() => fileRef.current?.click()}
                  >
                    Upload new
                  </button>
                  <button
                    className="overlay-ghost wide"
                    onClick={() => setOverlayOpen(false)}
                  >
                    Cancel
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={onPhotoChange}
                  />
                </div>

                {photoMsg && (
                  <div className="notice-success" role="status">
                    {photoMsg}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Change password overlay */}
      {pwModalOpen && (
        <div
          className="overlay-backdrop"
          onClick={(e) => e.target === e.currentTarget && setPwModalOpen(false)}
        >
          <div className="overlay-card" role="dialog" aria-modal="true">
            <div className="overlay-head">
              <span>Change password</span>
              <button
                className="overlay-close x"
                onClick={() => {
                  setPwModalOpen(false);
                  setPwMsg("");
                  setActive("overview"); // also route back to Overview
                }}
                aria-label="Close"
                title="Close"
              >
                ×
              </button>
            </div>

            <form className="pw-form inside-overlay" onSubmit={onChangePassword}>
              <label>
                Current password
                <div className="pw-field">
                  <input
                    name="current_password"
                    type="password"
                    required
                    placeholder="Enter your current password"
                  />
                </div>
              </label>

              <label>
                New password
                <div className="pw-field">
                  <input
                    name="new_password"
                    type="password"
                    required
                    minLength={6}
                    placeholder="Enter a new password"
                  />
                </div>
              </label>

              <label>
                Confirm new password
                <div className="pw-field">
                  <input
                    ref={confRef}
                    name="confirm_password"
                    type="password"
                    required
                    minLength={6}
                    placeholder="Re-enter new password"
                  />
                  {/* Transparent eye icon (no background), shows on hover */}
                  <span
                    className="eye-icon"
                    {...makeHoverHandlers(confRef)}
                    aria-label="Show password on hover"
                    title="Hover to show"
                    role="button"
                    tabIndex={0}
                    onKeyDown={(ev) => {
                      if (ev.key === "Enter" || ev.key === " ") ev.preventDefault();
                    }}
                  >
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                      aria-hidden="true"
                    >
                      <path d="M12 5c-5 0-9 5-9 7s4 7 9 7 9-5 9-7-4-7-9-7Zm0 2c3.866 0 7 3.582 7 5s-3.134 5-7 5-7-3.582-7-5 3.134-5 7-5Zm0 2.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z" stroke="currentColor" strokeWidth="1.5"/>
                    </svg>
                  </span>
                </div>
              </label>

              <div className="pw-actions">
                <button
                  type="button"
                  className="overlay-ghost"
                  onClick={() => {
                    setPwModalOpen(false);
                    setPwMsg("");
                    setActive("overview"); // go back to Overview on Cancel
                  }}
                >
                  Cancel
                </button>
                <button className="overlay-primary" disabled={pwSaving}>
                  {pwSaving ? "Updating…" : "Update password"}
                </button>
              </div>

              {pwMsg && <div className="pw-msg">{pwMsg}</div>}
            </form>
          </div>
        </div>
      )}

      {/* 2FA modal */}
      {mfaOpen && (
        <div
          className="overlay-backdrop"
          onClick={(e) => e.target === e.currentTarget && setMfaOpen(false)}
        >
          <div className="overlay-card" role="dialog" aria-modal="true">
            <div className="overlay-head">
              <span>Email 2FA</span>
              <button
                className="overlay-close x"
                onClick={() => setMfaOpen(false)}
                aria-label="Close"
                title="Close"
              >
                ×
              </button>
            </div>
            <div className="mfa-modal-body center">
              <div className="mfa-row center">
                <div>
                  <div className="mfa-title">Status</div>
                  <div className="muted">
                    {me?.mfa_email_enabled ? "Enabled" : "Disabled"}
                  </div>
                </div>
                <div className="mfa-ctrls">
                  <button className="primary-btn" onClick={sendMfaEmail}>
                    Send code
                  </button>
                </div>
              </div>

              <form className="mfa-verify" onSubmit={verifyMfaEmail}>
                <input
                  placeholder="Enter 6-digit code"
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  maxLength={6}
                  required
                />
                <button className="primary-btn">Verify</button>
              </form>

              {mfaMsg && <div className="pw-msg">{mfaMsg}</div>}
            </div>
          </div>
        </div>
      )}

      <main className="page-main">
        {active === "overview" && (
          <>
            <section className="card ov-hero">
              <div className="ov-avatar">
                <img src={avatarSrc} alt="avatar" />
              </div>

              <div className="ov-main">
                <div className="ov-name">{me?.full_name || fallbackName}</div>
                <div className="ov-email">{me?.email || fallbackEmail}</div>
                <div className="ov-usage">
                  Today: {fmtSecs(usage.today_seconds)} · This week:{" "}
                  {fmtSecs(usage.week_seconds)}
                </div>
                {lastSession && (
                  <div className="muted" style={{ marginTop: 6 }}>
                    Last seen:{" "}
                    {new Date(lastSession.last_seen_at).toLocaleString()} ·{" "}
                    {lastSession.user_agent_short} · IP {lastSession.ip || "—"}
                  </div>
                )}
              </div>

              <div className="ov-actions">
                <button className="ov-edit" onClick={() => setOverlayOpen(true)}>
                  Edit photo
                </button>
              </div>
            </section>

            <section className="card">
              <div className="tm-head">
                <h2>Time management</h2>
                <div className="tm-filters">
                  <select
                    value={rangeType}
                    onChange={(e) => setRangeType(e.target.value)}
                  >
                    <option value="today">Today</option>
                    <option value="week">This week</option>
                    <option value="month">This month</option>
                    <option value="custom">Custom range</option>
                  </select>
                  {rangeType === "custom" && (
                    <>
                      <input
                        type="date"
                        value={start}
                        onChange={(e) => setStart(e.target.value)}
                      />
                      <input
                        type="date"
                        value={end}
                        onChange={(e) => setEnd(e.target.value)}
                      />
                    </>
                  )}
                </div>
              </div>
              <p className="muted">Average time per day.</p>
              <UsageBars days={daily} />
            </section>
          </>
        )}

        {active === "security" && (
          <section className="card center-card">
            <h2 className="center">Security info</h2>

            <div className="mfa-row center">
              <div>
                <div className="mfa-title">Email 2FA</div>
                <div className="muted">
                  {me?.mfa_email_enabled ? "Enabled" : "Disabled"}
                </div>
              </div>
              <div className="mfa-ctrls">
                <button className="primary-btn" onClick={() => setMfaOpen(true)}>
                  Enable / Verify
                </button>
              </div>
            </div>
          </section>
        )}

        {active === "devices" && (
          <section className="card">
            <h2>Devices</h2>
            <p className="muted">Where you were logged in (last 14 days)</p>
            <ul className="device-list">
              {sessions.map((s) => (
                <li key={s.id} className="device-item">
                  <div className="device-top">
                    <span>{s.user_agent_short}</span>
                    <span className="muted">
                      {new Date(s.last_seen_at).toLocaleString()}
                    </span>
                  </div>
                  <div className="device-sub muted">
                    Login: {new Date(s.started_at).toLocaleString()} · Session:{" "}
                    {Math.round(s.duration_seconds / 60)}m · IP: {s.ip || "—"}
                  </div>
                </li>
              ))}
              {!sessions.length && (
                <li className="muted">No device history yet.</li>
              )}
            </ul>
          </section>
        )}

        {/* No visible section for "password"; we open overlay instead */}
      </main>

      {/* Toast */}
      <Toast message={toast} />
    </div>
  );
}
