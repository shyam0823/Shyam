// FILE: src/lobbie/charts/PatientsOverviewChart.jsx
import React, { Suspense, useMemo } from "react";
import "./chartStyles.css";

const Chart = React.lazy(() => import("react-apexcharts"));

export default function PatientsOverviewChart({ data }) {
  const labels = data?.labels ?? ["2015", "2016", "2017", "2018", "2019"];
  const total = data?.series?.Total ?? [100, 20, 90, 50, 120];
  const sent = data?.series?.SentForms ?? [30, 60, 120, 80, 150];

  const series = useMemo(() => [
    { name: "Sent Forms", type: "column", data: sent },
    { name: "Total Patients", type: "line", data: total }
  ], [sent, total]);

  const options = useMemo(() => ({
    chart: {
      height: 320,
      type: "line",
      animations: { enabled: true, speed: 650, easing: "easeout" },
      toolbar: { show: true }
    },
    plotOptions: {
      bar: { columnWidth: "40%", borderRadius: 6 }
    },
    stroke: { curve: "smooth", width: [0, 3] },
    fill: { opacity: [0.95, 1] },
    xaxis: { categories: labels },
    markers: { size: 4 },
    grid: { borderColor: "#eef3fb" },
    legend: { position: "top" },
    tooltip: { shared: true },
    dataLabels: { enabled: false },
    colors: ["#ffb020", "#2b82f6"]
  }), [labels]);

  return (
    <div className="chart-card">
      <div className="chart-header">
        <h3>Patients / Status</h3>
      </div>

      <Suspense fallback={<div style={{ padding: 20 }}>Loading chart…</div>}>
        <Chart options={options} series={series} type="line" height={320} />
      </Suspense>
    </div>
  );
}
