// FILE: src/lobbie/charts/PatientsCompareChart.jsx
import React, { Suspense, useMemo } from "react";
import "./chartStyles.css";

// Lazy-load to avoid build-time SSR issues
const Chart = React.lazy(() => import("react-apexcharts"));

/**
 * Expects `data` in normalized shape:
 * {
 *   labels: ['2025-11-01', ...],
 *   series: { Total: [..], SentForms: [..] },
 *   compare?: { Total: [..], SentForms: [..] }
 * }
 *
 * This component also accepts the raw API shape returned by your fetchPatientsAnalytics
 * because AnalyticsPage already normalizes — but component defensively handles both.
 */
export default function PatientsCompareChart({ data }) {
  // Defensive normalization in case upstream passed raw API object
  const normalized = normalizeIncomingData(data);

  const labels = normalized.labels || [];
  const primary = normalized.series || { Total: [], SentForms: [] };
  const compare = normalized.compare || null;

  // Build series array for ApexCharts
  const apexSeries = useMemo(() => {
    const s = [
      { name: "Sent Forms", type: "column", data: primary.SentForms || [] },
      { name: "Total Patients", type: "line", data: primary.Total || [] },
    ];
    if (compare) {
      s.push({ name: "Sent Forms (compare)", type: "column", data: compare.SentForms || [] });
      s.push({ name: "Total Patients (compare)", type: "line", data: compare.Total || [] });
    }
    return s;
  }, [primary, compare]);

  const options = useMemo(() => {
    return {
      chart: {
        height: 360,
        type: "line",
        stacked: false,
        animations: {
          enabled: true,
          easing: "easeout",
          speed: 650,
          animateGradually: { enabled: true, delay: 80 },
          dynamicAnimation: { enabled: true, speed: 300 },
        },
        toolbar: { show: true },
        zoom: { enabled: false },
      },
      stroke: {
        width: [0, 3, 0, 2], // columns have 0 stroke, lines 3 & 2
        curve: "smooth",
        dashArray: compare ? [0, 0, 4, 4] : [0, 3], // make compare lines dashed
      },
      plotOptions: {
        bar: { columnWidth: "44%", borderRadius: 6 },
      },
      fill: {
        opacity: [0.95, 1, 0.35, 0.35],
      },
      markers: { size: 4 },
      xaxis: { categories: labels, labels: { rotate: -20, trim: true } },
      yaxis: [{ title: { text: "" }, min: 0 }],
      grid: { borderColor: "#eef3fb" },
      legend: { position: "top", horizontalAlign: "left" },
      tooltip: { shared: true, intersect: false },
      colors: ["#ffb020", "#2b82f6", "#ffd7a6", "#8fbaf6"],
      responsive: [
        {
          breakpoint: 900,
          options: { chart: { height: 320 }, legend: { position: "top" } },
        },
      ],
    };
  }, [labels, compare]);

  return (
    <div className="chart-card">
      <div className="chart-header">
        <h3>Patients / Status</h3>
      </div>

      <Suspense fallback={<div style={{ padding: 20 }}>Loading chart…</div>}>
        <Chart options={options} series={apexSeries} type="line" height={360} />
      </Suspense>
    </div>
  );
}

/* --------------------------- helpers --------------------------- */

/** Accepts normalized object OR raw API response and returns normalized shape */
function normalizeIncomingData(input) {
  if (!input) {
    return { labels: [], series: { Total: [], SentForms: [] }, compare: null };
  }

  // Already normalized
  if (input.labels && input.series) {
    return input;
  }

  // If API returned timeseries
  if (Array.isArray(input.timeseries) && input.timeseries.length) {
    const labels = input.timeseries.map((r) => r.date);
    const Total = input.timeseries.map((r) => r.new_patients ?? r.total ?? 0);
    const SentForms = input.timeseries.map((r) => r.assigned_forms ?? r.sent_forms ?? 0);
    let compare = null;
    if (input.compare && Array.isArray(input.compare.timeseries)) {
      compare = {
        Total: input.compare.timeseries.map((r) => r.new_patients ?? r.total ?? 0),
        SentForms: input.compare.timeseries.map((r) => r.assigned_forms ?? r.sent_forms ?? 0),
      };
    }
    return { labels, series: { Total, SentForms }, compare };
  }

  // If only summary available (no timeseries) — fall back to single-point series
  if (input.current) {
    const labels = ["Current"];
    const Total = [input.current.NewPatients ?? input.current.Total ?? 0];
    const SentForms = [input.current.AssignedForms ?? input.current.Sent_Forms ?? input.current.SentForms ?? 0];
    const compare = input.compare
      ? {
          Total: [input.compare.NewPatients ?? input.compare.Total ?? 0],
          SentForms: [input.compare.AssignedForms ?? input.compare.Sent_Forms ?? input.compare.SentForms ?? 0],
        }
      : null;
    return { labels, series: { Total, SentForms }, compare };
  }

  // default empty
  return { labels: [], series: { Total: [], SentForms: [] }, compare: null };
}
