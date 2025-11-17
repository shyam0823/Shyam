// FILE: src/lobbie/AnalyticsPage.jsx
import React, { useEffect, useState } from "react";
import "./AnalyticsPage.css";
import FormsOverviewChart from "./charts/FormsOverviewChart.jsx";
import PatientsCompareChart from "./charts/PatientsCompareChart.jsx"; // 
import DetailView from "./DetailView.jsx";
import {
  fetchFormsAnalytics,
  fetchPatientsAnalytics,
} from "../api/lobbieDashboardApi.js";

// helper: format yyyy-mm-dd for <input type="date">
function toISODateString(d) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

// default start = first day of current month, end = today
function getDefaultRange() {
  const today = new Date();
  const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  return { startDate: toISODateString(startOfMonth), endDate: toISODateString(today) };
}

// compute previous period of same length directly before start..end
function computePreviousPeriod(startIso, endIso) {
  try {
    const start = new Date(startIso);
    const end = new Date(endIso);
    // length in ms
    const len = end.getTime() - start.getTime();
    // previous end is day before current start
    const prevEnd = new Date(start.getTime() - 1 * 24 * 60 * 60 * 1000);
    const prevStart = new Date(prevEnd.getTime() - len);
    return {
      prevStart: toISODateString(prevStart),
      prevEnd: toISODateString(prevEnd),
    };
  } catch (e) {
    return { prevStart: "", prevEnd: "" };
  }
}

export default function AnalyticsPage() {
  const defaults = getDefaultRange();

  const [view, setView] = useState("forms");
  const [mode, setMode] = useState("overview");
  const [dateRange, setDateRange] = useState("current-month");
  const [startDate, setStartDate] = useState(defaults.startDate);
  const [endDate, setEndDate] = useState(defaults.endDate);

  const [compareEnabled, setCompareEnabled] = useState(false);
  const [compareStart, setCompareStart] = useState("");
  const [compareEnd, setCompareEnd] = useState("");

  const [formsData, setFormsData] = useState(null);
  const [patientsData, setPatientsData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // If user selects the builtin `dateRange` options we may override start/end automatically.
  useEffect(() => {
    const today = new Date();
    if (dateRange === "current-month") {
      const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
      setStartDate(toISODateString(startOfMonth));
      setEndDate(toISODateString(today));
    } else if (dateRange === "past-week") {
      const pastWeek = new Date();
      pastWeek.setDate(today.getDate() - 6); // 7-day window including today
      setStartDate(toISODateString(pastWeek));
      setEndDate(toISODateString(today));
    } else if (dateRange === "past-month") {
      const pastMonth = new Date();
      pastMonth.setMonth(today.getMonth() - 1);
      setStartDate(toISODateString(pastMonth));
      setEndDate(toISODateString(today));
    }
    // 'custom' -> don't override start/end
  }, [dateRange]);

  // auto-fill compareStart/compareEnd with previous contiguous period when user enables Compare
  useEffect(() => {
    if (compareEnabled) {
      // If compareStart/End already present, keep them; otherwise compute prior period
      if (!compareStart || !compareEnd) {
        const { prevStart, prevEnd } = computePreviousPeriod(startDate, endDate);
        if (prevStart && prevEnd) {
          setCompareStart(prevStart);
          setCompareEnd(prevEnd);
        }
      }
    } else {
      // if user disables compare, clear the compare dates (optional)
      setCompareStart("");
      setCompareEnd("");
    }
    // run when compareEnabled toggles or when the main date range changes
  }, [compareEnabled, startDate, endDate]);

  useEffect(() => {
    async function loadDashboard() {
      try {
        setLoading(true);
        setError(null);

        // Build a params object and only include compare keys when both dates are set
        const baseParams = { startDate, endDate };
        const compareParams =
          compareEnabled && compareStart && compareEnd
            ? { compareStart, compareEnd }
            : {};

        if (view === "forms") {
          const data = await fetchFormsAnalytics({ ...baseParams, ...compareParams });
          setFormsData(normalizeFormsDataForCharts(data));
        } else {
          const data = await fetchPatientsAnalytics({ ...baseParams, ...compareParams });
          setPatientsData(normalizePatientsDataForCharts(data));
        }
      } catch (err) {
        console.error("Analytics load failed", err);
        setError("Failed to load data");
      } finally {
        setLoading(false);
      }
    }

    // re-run fetch when any of these change (including view)
    loadDashboard();
  }, [view, startDate, endDate, compareEnabled, compareStart, compareEnd]);

  function normalizeFormsDataForCharts(apiData) {
    if (!apiData) {
      const labels = generateDateRangeLabels(startDate, endDate);
      return {
        labels,
        series: {
          Assigned: labels.map((_, i) => Math.round(20 + Math.sin(i / 2) * 10 + i * 2)),
          Completed: labels.map((_, i) => Math.round(5 + Math.cos(i / 3) * 6 + i)),
        },
        compare: null,
      };
    }

    if (apiData.timeseries) {
      const labels = apiData.timeseries.map((p) => p.date);
      return {
        labels,
        series: {
          Assigned: apiData.timeseries.map((p) => p.assigned ?? 0),
          Completed: apiData.timeseries.map((p) => p.completed ?? 0),
        },
        compare: apiData.compare ? apiData.compare.timeseries : null,
      };
    }

    const labels = generateDateRangeLabels(startDate, endDate);
    return {
      labels,
      series: {
        Assigned: labels.map(() => apiData.current?.Assigned ?? 0),
        Completed: labels.map(() => apiData.current?.Completed ?? 0),
      },
      compare: apiData.compare ?? null,
    };
  }

  function normalizePatientsDataForCharts(apiData) {
    if (!apiData) {
      const labels = generateDateRangeLabels(startDate, endDate);
      return {
        labels,
        series: {
          Total: labels.map((_, i) => 40 + i * 6 + Math.round(Math.sin(i) * 10)),
          SentForms: labels.map((_, i) => 10 + Math.round(Math.cos(i) * 6)),
        },
        compare: null,
      };
    }

    if (apiData.timeseries) {
      const labels = apiData.timeseries.map((p) => p.date);
      return {
        labels,
        series: {
          Total: apiData.timeseries.map((p) => p.new_patients ?? p.total ?? 0),
          SentForms: apiData.timeseries.map((p) => p.assigned_forms ?? p.sent_forms ?? 0),
        },
        compare: apiData.compare
          ? {
              Total: apiData.compare.timeseries.map((p) => p.new_patients ?? p.total ?? 0),
              SentForms: apiData.compare.timeseries.map((p) => p.assigned_forms ?? p.sent_forms ?? 0),
            }
          : null,
      };
    }

    const labels = generateDateRangeLabels(startDate, endDate);
    return {
      labels,
      series: {
        Total: labels.map(() => apiData.current?.Total ?? apiData.current?.NewPatients ?? 0),
        SentForms: labels.map(() => apiData.current?.Sent_Forms ?? apiData.current?.AssignedForms ?? apiData.current?.SentForms ?? 0),
      },
      compare: apiData.compare
        ? {
            Total: labels.map(() => apiData.compare?.Total ?? apiData.compare?.NewPatients ?? 0),
            SentForms: labels.map(() => apiData.compare?.Sent_Forms ?? apiData.compare?.AssignedForms ?? apiData.compare?.SentForms ?? 0),
          }
        : null,
    };
  }

  function generateDateRangeLabels(startStr, endStr) {
    try {
      const start = new Date(startStr);
      const end = new Date(endStr);
      const days = Math.max(1, Math.round((end - start) / (1000 * 60 * 60 * 24)) + 1);

      const labels = [];
      for (let i = 0; i < days; i++) {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        labels.push(d.toISOString().slice(0, 10));
      }
      return labels;
    } catch (e) {
      return ["Day 1", "Day 2", "Day 3", "Day 4"];
    }
  }

  if (loading) return <div className="analytics-container">Loading analytics data...</div>;
  if (error) return <div className="analytics-container">{error}</div>;

  return (
    <div className="analytics-container">
      <div className="analytics-header">
        <h2>Analytics</h2>

        <div className="analytics-tabs">
          <button className={`tab-btn ${mode === "overview" ? "active" : ""}`} onClick={() => setMode("overview")}>
            Overview
          </button>

          <button className={`tab-btn ${mode === "detail" ? "active" : ""}`} onClick={() => setMode("detail")}>
            Detail View
          </button>
        </div>
      </div>

      <div className="analytics-filters">
        <label className="analytics-label">Date Range:</label>

        <select
          className="analytics-select"
          value={dateRange}
          onChange={(e) => setDateRange(e.target.value)}
        >
          <option value="current-month">Current Month</option>
          <option value="past-week">Past Week</option>
          <option value="past-month">Past Month</option>
          <option value="custom">Custom</option>
        </select>

        <input
          className="analytics-date"
          type="date"
          value={startDate}
          onChange={(e) => {
            setStartDate(e.target.value);
            setDateRange("custom");
            // when user manually edits dates, clear compare so user consciously re-enable it or it will be recomputed
            setCompareStart("");
            setCompareEnd("");
            setCompareEnabled(false);
          }}
        />
        <span className="analytics-date-separator">–</span>
        <input
          className="analytics-date"
          type="date"
          value={endDate}
          onChange={(e) => {
            setEndDate(e.target.value);
            setDateRange("custom");
            setCompareStart("");
            setCompareEnd("");
            setCompareEnabled(false);
          }}
        />

        <label className="analytics-checkbox-label">
          <input
            type="checkbox"
            checked={compareEnabled}
            onChange={(e) => {
              const enabled = e.target.checked;
              setCompareEnabled(enabled);
              if (enabled) {
                // compute previous period immediately when enabling if not already set (handled in effect too)
                const { prevStart, prevEnd } = computePreviousPeriod(startDate, endDate);
                if (prevStart && prevEnd) {
                  setCompareStart(prevStart);
                  setCompareEnd(prevEnd);
                }
              } else {
                setCompareStart("");
                setCompareEnd("");
              }
            }}
          />
          Comparing To:
        </label>

        {compareEnabled && (
          <>
            <input className="analytics-date" type="date" value={compareStart} onChange={(e) => setCompareStart(e.target.value)} />
            <span className="analytics-date-separator">–</span>
            <input className="analytics-date" type="date" value={compareEnd} onChange={(e) => setCompareEnd(e.target.value)} />
          </>
        )}

        <div className="analytics-toggle-group">
          <label className="analytics-radio">
            <input type="radio" checked={view === "forms"} onChange={() => setView("forms")} />
            Forms
          </label>

          <label className="analytics-radio">
            <input type="radio" checked={view === "patients"} onChange={() => setView("patients")} />
            Patients
          </label>
        </div>
      </div>

      <div className="analytics-grid">
        {mode === "overview" ? (
          <>
            <div className="analytics-card large">
              {view === "forms" ? (
                <FormsOverviewChart data={formsData} compareEnabled={compareEnabled} />
              ) : (
                <PatientsCompareChart data={patientsData} compareEnabled={compareEnabled} />
              )}
            </div>

            <div className="analytics-card small">
              <div className="kpi-list">
                {/* KPI Section */}
                {view === "forms" && formsData ? (
                  <>
                    <div className="kpi-item">
                      <div className="kpi-label">Assigned</div>
                      <div className="kpi-value">
                        {formsData.series.Assigned.reduce((a, b) => a + b, 0)}
                      </div>
                    </div>

                    <div className="kpi-item">
                      <div className="kpi-label">Completed</div>
                      <div className="kpi-value">
                        {formsData.series.Completed.reduce((a, b) => a + b, 0)}
                      </div>
                    </div>

                    <div className="kpi-item">
                      <div className="kpi-label">Completion Rate</div>
                      <div className="kpi-value">
                        {Math.round(
                          (formsData.series.Completed.reduce((a, b) => a + b, 0) /
                            (formsData.series.Assigned.reduce((a, b) => a + b, 0) || 1)) * 100
                        )}
                        %
                      </div>
                    </div>
                  </>
                ) : view === "patients" && patientsData ? (
                  <>
                    <div className="kpi-item">
                      <div className="kpi-label">Total Patients</div>
                      <div className="kpi-value">
                        {patientsData.series.Total.reduce((a, b) => a + b, 0)}
                      </div>
                    </div>

                    <div className="kpi-item">
                      <div className="kpi-label">Sent Forms</div>
                      <div className="kpi-value">
                        {patientsData.series.SentForms.reduce((a, b) => a + b, 0)}
                      </div>
                    </div>
                  </>
                ) : (
                  <div>No data available</div>
                )}
              </div>
            </div>
          </>
        ) : (
          <DetailView startDate={startDate} endDate={endDate} view={view} />
        )}
      </div>
    </div>
  );
}
