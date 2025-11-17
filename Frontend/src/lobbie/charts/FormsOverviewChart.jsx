// FILE: src/lobbie/charts/FormsOverviewChart.jsx
import React, { Suspense, useMemo } from "react";
import "./chartStyles.css";

const Chart = React.lazy(() => import("react-apexcharts"));

export default function FormsOverviewChart({ data }) {
  const labels = data?.labels ?? ["2025-09-15", "2025-09-16", "2025-09-17", "2025-09-18", "2025-09-19", "2025-09-20", "2025-09-21"];
  const assigned = data?.series?.Assigned ?? [20, 20, 20, 20, 20, 20, 20];
  const completed = data?.series?.Completed ?? [0, 0, 0, 0, 0, 0, 0];

  const series = useMemo(() => [
    { name: "Assigned", type: "column", data: assigned },
    { name: "Completed", type: "line", data: completed }
  ], [assigned, completed]);

  const options = useMemo(() => ({
    chart: {
      type: "line",
      height: 360,
      stacked: false,
      animations: {
        enabled: true,
        easing: "easeout",
        speed: 700,
        animateGradually: { enabled: true, delay: 80 },
        dynamicAnimation: { enabled: true, speed: 300 }
      },
      toolbar: { show: true },
      zoom: { enabled: false }
    },
    plotOptions: {
      bar: {
        columnWidth: "48%",
        borderRadius: 6
      }
    },
    stroke: {
      width: [0, 3],
      curve: "smooth"
    },
    fill: {
      opacity: [0.9, 1],
      type: ["solid", "solid"],
      gradient: {
        enabled: true,
        shade: "light",
        type: "vertical",
        shadeIntensity: 0.25,
        inverseColors: false,
        opacityFrom: 0.9,
        opacityTo: 0.2,
        stops: [0, 80, 100]
      }
    },
    markers: { size: 5, hover: { size: 8 } },
    xaxis: {
      categories: labels,
      labels: { trim: true, rotate: -20, rotateAlways: false }
    },
    yaxis: { labels: { formatter: v => Number.isFinite(v) ? String(v) : v } },
    grid: { borderColor: "#e9eef7" },
    legend: { position: "top", horizontalAlign: "center" },
    tooltip: { shared: true, intersect: false },
    dataLabels: { enabled: false },
    colors: ["#2da2ff", "#10b981"]
  }), [labels]);

  return (
    <div className="chart-card">
      <div className="chart-header">
        <h3>Forms Activity</h3>
      </div>

      <Suspense fallback={<div style={{ padding: 20 }}>Loading chart…</div>}>
        <Chart options={options} series={series} type="line" height={360} />
      </Suspense>
    </div>
  );
}
