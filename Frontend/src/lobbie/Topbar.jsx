// Topbar.jsx
import React, { useEffect, useRef, useState } from "react";
import "./Topbar.css";
import { useNavigate } from "react-router-dom";
import { useSearch } from "../context/SearchContext";
import { useExport } from "../context/ExportContext";
import IconAvatar from "../assets/avatars/IconAvatar.svg";

/* --- Icons (inherit currentColor) --- */
const PaperPlane = (p) => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" {...p}>
    <path d="M22 2L11 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M22 2L15 22l-4-9-9-4 20-7z" stroke="currentColor" strokeWidth="2" fill="none" strokeLinejoin="round"/>
  </svg>
);
const DownloadIcon = (p) => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" {...p}>
    <path d="M12 3v11" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
    <path d="M7 10l5 5 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
    <rect x="4" y="19" width="16" height="2" rx="1" fill="currentColor"/>
  </svg>
);
const HelpIcon = (p) => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" {...p}>
    <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2"/>
    <path d="M9.5 9a2.5 2.5 0 114.5 1.5C13 11.5 12 12 12 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
    <circle cx="12" cy="17" r="1.2" fill="currentColor"/>
  </svg>
);

/* Feedback icon (thumb inside speech bubble). Clicking navigates to feedback page. */
const FeedbackIcon = (p) => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" {...p}>
    <path d="M21 15a2 2 0 0 1-2 2H9l-4 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" stroke="currentColor" strokeWidth="1.25" fill="none" strokeLinejoin="round"/>
    <path d="M9 11.5v4" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round"/>
    <path d="M12 9.5c0-1 1-3 3-3s2 1.5 2 2.5-0.2 2-0.2 2.5S17.2 12 16 12h-3" stroke="currentColor" strokeWidth="1.25" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);

/* Notification (bell) icon */
const BellIcon = (p) => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" {...p}>
    <path d="M15 17H9a3 3 0 01-3-3v-3a6 6 0 1112 0v3a3 3 0 01-3 3z" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M13.73 21a2 2 0 01-3.46 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);

function Topbar() {
  const navigate = useNavigate();
  const { setSearchQuery } = useSearch();
  const { readyList, clearDownloads } = useExport();

  const [localQuery, setLocalQuery] = useState("");
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [optimisticCleared, setOptimisticCleared] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const downloadRef = useRef(null);
  const profileRef   = useRef(null);

  const visibleList = optimisticCleared ? [] : (readyList || []);
  const visibleCount = visibleList.length;
  const hasAny = visibleCount > 0;

  useEffect(() => {
    if ((readyList?.length || 0) > 0) setOptimisticCleared(false);
  }, [readyList]);

  const runSearch = () => setSearchQuery(localQuery.trim());
  const onSearchKey = (e) => e.key === "Enter" && runSearch();

  const openPdf = (f) => f?.url && window.open(f.url, "_blank", "noopener,noreferrer");

  const handleDownloadClick = () => {
    setProfileOpen(false);
    if (visibleCount === 1) return openPdf(visibleList[0]);
    if (visibleCount > 1) return setIsDropdownOpen((p) => !p);
    alert("No files ready yet.");
  };

  useEffect(() => {
    const onClickOutside = (e) => {
      if (
        (downloadRef.current && !downloadRef.current.contains(e.target)) &&
        (profileRef.current && !profileRef.current.contains(e.target))
      ) {
        setIsDropdownOpen(false);
        setProfileOpen(false);
      }
    };
    const onEsc = (e) => {
      if (e.key === "Escape") {
        setIsDropdownOpen(false);
        setSupportOpen(false);
        setProfileOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onClickOutside);
      document.removeEventListener("keydown", onEsc);
    };
  }, []);

  const handleClearAll = async (e) => {
    e?.stopPropagation?.();
    setOptimisticCleared(true);
    try { await clearDownloads?.(); }
    catch { setOptimisticCleared(false); }
    setIsDropdownOpen(true);
  };

  const submitSupportMessage = async (text) => {
    await fetch("/api/support/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text, path: window.location.pathname, ts: new Date().toISOString() }),
    });
  };

  // --- API base + token for fetching latest avatar from /api/me
  const API_BASE = import.meta.env.VITE_API_BASE || "http://127.0.0.1:5000/";
  const authToken =
    localStorage.getItem("authToken") ||
    localStorage.getItem("token") ||
    localStorage.getItem("access_token");

  const authHeader = authToken ? { Authorization: `Bearer ${authToken}` } : {};

  // user scaffold from localStorage
  const user = (() => { try { return JSON.parse(localStorage.getItem("user")) || {}; } catch { return {}; } })();
  const email = user?.email || "user@example.com";
  const displayName = user?.fullName || user?.name || (email.split("@")[0] || "User");

  // avatar state, seeded from saved user OR explicit avatar_url in storage
  const savedAvatar = (() => {
    const lsAvatar = localStorage.getItem("avatar_url");
    return user?.avatar_url || lsAvatar || IconAvatar;
  })();

  const [avatarUrl, setAvatarUrl] = useState(savedAvatar);

  // Helper: apply avatar to state + persist alongside user object & a direct key.
  const applyAvatar = (url) => {
    if (!url) return;
    setAvatarUrl(url);
    try {
      const u = JSON.parse(localStorage.getItem("user") || "{}");
      const next = { ...u, avatar_url: url };
      localStorage.setItem("user", JSON.stringify(next));
    } catch {}
    localStorage.setItem("avatar_url", url);
  };

  // Fetch latest /api/me once on mount (and when token changes) to update avatar in topbar
  useEffect(() => {
    let aborted = false;
    const loadMe = async () => {
      if (!authToken) return;
      try {
        const r = await fetch(`${API_BASE}/api/me`, { headers: authHeader });
        if (!r.ok) return;
        const me = await r.json();
        if (aborted) return;
        if (me?.avatar_url) applyAvatar(me.avatar_url);
        // also keep name/email fresh if present
        try {
          const u = JSON.parse(localStorage.getItem("user") || "{}");
          const next = {
            ...u,
            fullName: me?.full_name || u?.fullName,
            name: me?.full_name || u?.name,
            email: me?.email || u?.email,
          };
          localStorage.setItem("user", JSON.stringify(next));
        } catch {}
      } catch {
        /* ignore */
      }
    };
    loadMe();
    return () => { aborted = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authToken]);

  // Listen for localStorage changes from the profile page (e.g., avatar_url set after upload)
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === "avatar_url" && e.newValue && e.newValue !== avatarUrl) {
        setAvatarUrl(e.newValue);
      }
      if (e.key === "user" && e.newValue) {
        try {
          const u = JSON.parse(e.newValue);
          if (u?.avatar_url && u.avatar_url !== avatarUrl) setAvatarUrl(u.avatar_url);
        } catch { /* ignore */ }
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [avatarUrl]);

  // Optional: listen for a custom event window.dispatchEvent(new CustomEvent('avatar:updated',{detail:{url}}))
  useEffect(() => {
    const onAvatarUpdated = (e) => {
      const url = e?.detail?.url;
      if (url) applyAvatar(url);
    };
    window.addEventListener("avatar:updated", onAvatarUpdated);
    return () => window.removeEventListener("avatar:updated", onAvatarUpdated);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const signOut = () => {
    ["token","access_token","refresh_token","user","currentUser","profile","userData","avatar_url"].forEach((k) => localStorage.removeItem(k));
    setProfileOpen(false);
    navigate("/login");
  };

  return (
    <div className="topbar">
      <div className="topbar-left">
        <span className="topbar-logo">
          <img
            src="https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQX-tviCnKExYEC23Ytc1BQZ_oNJxilc9V10Q&s"
            alt="GIA Homecare"
            className="logo-img"
          />
        </span>

        <input
          className="topbar-search"
          placeholder="Search for a patient by name or email..."
          value={localQuery}
          onChange={(e) => setLocalQuery(e.target.value)}
          onKeyDown={onSearchKey}
          aria-label="Search patients"
        />

        {/* Send (icon only, transparent) */}
        <div
          className="icon-ghost anti-pill"
          role="button"
          tabIndex={0}
          onClick={runSearch}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && runSearch()}
          title="Search"
          aria-label="Search"
        >
           <PaperPlane className="tilt-right" />
        </div>
      </div>

      <div className="topbar-right">
        {/* Download (icon + badge) */}
        <div ref={downloadRef} className={`download-wrapper ${isDropdownOpen ? "open" : ""}`}>
          <div
            className={`icon-ghost anti-pill ${hasAny ? "is-ready" : ""}`}
            role="button"
            tabIndex={0}
            onClick={handleDownloadClick}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && handleDownloadClick()}
            title={hasAny ? "Downloads ready" : "No file ready yet"}
            aria-haspopup="menu"
            aria-expanded={isDropdownOpen}
            aria-controls="download-menu"
          >
            <DownloadIcon />
            {hasAny && <span className="badge">{visibleCount}</span>}
          </div>

          <div id="download-menu" role="menu" className="download-menu" aria-hidden={!isDropdownOpen}>
            <div className="menu-header">Downloads</div>
            <div className="menu-list">
              {visibleList.length > 0 ? (
                visibleList.map((file, idx) => (
                  <div
                    role="menuitem"
                    tabIndex={0}
                    key={`${file?.name || "file"}-${idx}`}
                    className="download-item"
                    onClick={() => { openPdf(file); setIsDropdownOpen(false); }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") { openPdf(file); setIsDropdownOpen(false); }
                    }}
                  >
                    <span className="doc-icon" aria-hidden="true">📄</span>
                    <span className="name">{file?.name || "Form export"}</span>
                    <span className="meta">{file?.size || ""}</span>
                  </div>
                ))
              ) : (
                <div className="download-item" aria-disabled="true">
                  <span className="doc-icon" aria-hidden="true">📄</span>
                  <span className="name">No files available</span>
                </div>
              )}
            </div>
            <div className="menu-footer">
              <button className="menu-clear" onClick={handleClearAll}>Clear All</button>
            </div>
          </div>
        </div>

        {/* Feedback (icon only) -> navigate to feedback page */}
        <div
          className="icon-ghost anti-pill"
          role="button"
          tabIndex={0}
          onClick={() => { navigate("/feedback"); }}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && navigate("/feedback")}
          title="Feedback"
          aria-label="Feedback"
        >
          <FeedbackIcon />
        </div>

        {/* Notifications (bell) -> navigate to notifications settings page */}
        <div
          className="icon-ghost anti-pill"
          role="button"
          tabIndex={0}
          onClick={() => { navigate("/dash/settings/notifications"); }}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && navigate("/dash/settings/notifications")}
          title="Notifications"
          aria-label="Notifications"
        >
          <BellIcon />
        </div>

        {/* Support (icon only) */}
        <div
          className="icon-ghost anti-pill"
          role="button"
          tabIndex={0}
          onClick={() => { setSupportOpen(true); setProfileOpen(false); }}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setSupportOpen(true)}
          title="Support"
          aria-label="Support"
        >
          <HelpIcon />
        </div>

        {/* Profile (icon only) */}
        <div className={`profile-wrapper ${profileOpen ? "open" : ""}`} ref={profileRef}>
          <div
            className="icon-ghost anti-pill avatar-holder"
            role="button"
            tabIndex={0}
            onClick={() => { setProfileOpen((p) => !p); setIsDropdownOpen(false); }}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setProfileOpen((p) => !p)}
            aria-haspopup="menu"
            aria-expanded={profileOpen}
            aria-controls="profile-menu"
            title={displayName}
          >
            <img
              src={avatarUrl || IconAvatar}
              onError={(e) => { e.currentTarget.src = IconAvatar; }}
              alt={displayName}
              className="avatar-img"
            />
          </div>

          <div id="profile-menu" role="menu" className="profile-menu chrome-card" aria-hidden={!profileOpen}>
            <div className="chrome-header">
              <div className="chrome-cover" />
              <div className="chrome-avatar">
                <img
                  src={avatarUrl || IconAvatar}
                  onError={(e) => { e.currentTarget.src = IconAvatar; }}
                  alt={displayName}
                />
              </div>
              <div className="chrome-ident">
                <div className="name">{displayName}</div>
                <div className="email">{email}</div>
              </div>
            </div>

            <div className="chrome-actions">
              <button
                className="chrome-item"
                role="menuitem"
                onClick={() => { setProfileOpen(false); navigate("/profile"); }}
              >
                <span className="icon">👤</span>
                <span>View profile</span>
              </button>

              <button className="chrome-item danger" role="menuitem" onClick={signOut}>
                <span className="icon">↪</span>
                <span>Sign out</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {supportOpen && (
        <SupportOverlay
          onClose={() => setSupportOpen(false)}
          onSubmit={async (msg) => {
            await submitSupportMessage(msg);
            setSupportOpen(false);
            alert("Thanks! We’ll get back to you soon.");
          }}
        />
      )}
    </div>
  );
}

export default Topbar;

/* -------- Support overlay component (unchanged) -------- */
function SupportOverlay({ onClose, onSubmit }) {
  const [msg, setMsg] = useState("");
  const textRef = useRef(null);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = setTimeout(() => textRef.current?.focus(), 0);
    return () => { clearTimeout(t); document.body.style.overflow = prev; };
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    const t = msg.trim();
    if (!t) return;
    try { await onSubmit?.(t); setMsg(""); }
    catch { alert("Couldn’t send the message. Please try again."); }
  };

  return (
    <div
      style={{
        position: "fixed", inset: 0, background: "rgba(17,24,39,0.45)",
        backdropFilter: "blur(8px) saturate(1.2)", display: "flex",
        alignItems: "center", justifyContent: "center", zIndex: 3000
      }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}
    >
      <div
        style={{
          position: "relative", width: "560px", maxWidth: "92vw", background: "#fff",
          borderRadius: 16, padding: "32px 40px 28px", boxShadow: "0 8px 30px rgba(0,0,0,0.10)"
        }}
        role="dialog" aria-modal="true"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h2 style={{ margin: 0, marginBottom: 18, textAlign: "center", fontSize: 24, fontWeight: 800, color: "#0095ff" }}>
          
        </h2>

        <form onSubmit={submit} style={{ display: "grid", gap: 12 }}>
          <label htmlFor="support-message" style={{ fontWeight: 600, color: "#111827" }}>Send us a message:</label>
          <textarea
            id="support-message"
            ref={textRef}
            value={msg}
            onChange={(e) => setMsg(e.target.value)}
            placeholder="Type your message here..."
            style={{
              minHeight: 150, background: "#fff", border: "1px solid #e5e7eb",
              borderRadius: 10, padding: "12px 14px", fontSize: 14
            }}
          />
          <div style={{ display: "flex", gap: 12 }}>
            <button type="button" onClick={onClose}
              style={{ flex: 1, padding: "12px 16px", borderRadius: 10, fontWeight: 700, border: "1px solid #e5e7eb", background: "#f3f4f6" }}>
              Cancel
            </button>
            <button type="submit"
              style={{ flex: 1, padding: "12px 16px", borderRadius: 10, fontWeight: 700, border: "none", background: "linear-gradient(90deg, #0095ff, #2f80ed)", color: "#fff" }}>
              Send Message
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
