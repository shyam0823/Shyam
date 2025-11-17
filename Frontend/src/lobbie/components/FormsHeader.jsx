import React, { useEffect, useRef, useState } from "react";
import "./FormsHeader.css";
import {
  ChevronDown,
  Send as SendIcon,
  FileSpreadsheet,
  Archive as ArchiveIcon,
  Undo2,
  Clock,
  FolderArchive
} from "lucide-react";

/**
 * Props:
 * - view: "Current" | "Archived" | "Inactive"
 * - onChangeView(nextView)
 * - onArchiveSelected()
 * - onRestoreSelected()
 * - onGenerateCsv()
 * - onSendForms()
 * - selectedCount: number        // checked rows in the table
 */
const FormsHeader = ({
  view = "Current",
  onChangeView,
  onArchiveSelected,
  onRestoreSelected,
  onGenerateCsv,
  onSendForms,
  selectedCount = 0,
}) => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  // close on outside click / ESC
  useEffect(() => {
    const onDoc = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const onEsc = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onEsc);
    };
  }, []);

  const isArchived = view === "Archived";
  const canArchive = selectedCount > 0 && !isArchived;
  const canRestore = selectedCount > 0 && isArchived;

  return (
    <div className="forms-header">
      <div className="forms-title">
        <h1>Forms</h1>
        <p className="location-text">America/New_York</p>
      </div>

      {/* RIGHT overlay trigger */}
      <div className="forms-controls" ref={ref}>
        <button
          type="button"
          className="forms-trigger"
          onClick={() => setOpen((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls="forms-overlay"
          title="Forms options"
        >
          <span className="trigger-label">Options</span>
          <ChevronDown size={16} className={`chev ${open ? "open" : ""}`} />
        </button>

        {/* Glassy overlay */}
        <div
          id="forms-overlay"
          className={`forms-overlay ${open ? "open" : ""}`}
          role="menu"
          aria-hidden={!open}
        >
          {/* View section */}
          <div className="overlay-section">
            <div className="overlay-title">View</div>
            <div className="overlay-list">
              <button
                className={`overlay-item ${view === "Current" ? "active" : ""}`}
                onClick={() => { onChangeView?.("Current"); setOpen(false); }}
              >
                <Clock size={16} />
                <span>Current</span>
              </button>

              <button
                className={`overlay-item ${view === "Archived" ? "active" : ""}`}
                onClick={() => { onChangeView?.("Archived"); setOpen(false); }}
              >
                <FolderArchive size={16} />
                <span>Archived</span>
              </button>

              <button
                className={`overlay-item ${view === "Inactive" ? "active" : ""}`}
                onClick={() => { onChangeView?.("Inactive"); setOpen(false); }}
              >
                <Clock size={16} />
                <span>Inactive</span>
              </button>
            </div>
          </div>

          {/* Actions section */}
          <div className="overlay-section">
            <div className="overlay-title">Actions</div>
            <div className="overlay-list">
              {/* Archive when rows selected and not on Archived */}
              <button
                className="overlay-item"
                onClick={() => { onArchiveSelected?.(); setOpen(false); }}
                disabled={!canArchive}
                title={canArchive ? "Archive selected" : "Select rows (and not in Archived view)"}
              >
                <ArchiveIcon size={16} />
                <span>Archive selected</span>
              </button>

              {/* Restore only on Archived view */}
              {isArchived && (
                <button
                  className="overlay-item"
                  onClick={() => { onRestoreSelected?.(); setOpen(false); }}
                  disabled={!canRestore}
                  title={canRestore ? "Restore selected" : "Select rows to restore"}
                >
                  <Undo2 size={16} />
                  <span>Restore selected</span>
                </button>
              )}

              <div className="overlay-divider" />

              <button
                className="overlay-item"
                onClick={() => { onSendForms?.(); setOpen(false); }}
              >
                <SendIcon size={16} />
                <span>Send forms</span>
              </button>

              <button
                className="overlay-item"
                onClick={() => { onGenerateCsv?.(); setOpen(false); }}
              >
                <FileSpreadsheet size={16} />
                <span>Generate CSV</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default FormsHeader;
