// Frontend/src/api/apiPatient.js
const API_PREFIX = "/api";

async function handleResponse(res) {
  if (!res.ok) {
    const text = await res.text().catch(() => null);
    const err = text || `HTTP ${res.status}`;
    throw new Error(err);
  }
  const ct = res.headers.get("content-type") || "";
  if (ct.includes("application/json")) return res.json();
  return res.text();
}

export async function generateLink(patientId, options = {}) {
  const res = await fetch(`${API_PREFIX}/patients/${patientId}/forms/generate_link`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(options),
  });
  return handleResponse(res);
}

export async function getQr(patientId, { token } = {}) {
  const qs = token ? `?token=${encodeURIComponent(token)}` : "";
  const res = await fetch(`${API_PREFIX}/patients/${patientId}/forms/qr${qs}`, {
    method: "GET",
    headers: { "Content-Type": "application/json" },
  });
  return handleResponse(res);
}

export async function getPatientLink(patientId) {
  const res = await fetch(`${API_PREFIX}/patients/${patientId}/forms/patient_link`, {
    method: "GET",
    headers: { "Content-Type": "application/json" },
  });
  return handleResponse(res);
}

export async function resendForms(patientId, { delivery = "patient" } = {}) {
  const res = await fetch(`${API_PREFIX}/patients/${patientId}/forms/resend`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ delivery }),
  });
  return handleResponse(res);
}

export async function fetchPatientSummary(patientId) {
  const res = await fetch(`${API_PREFIX}/patients/${patientId}/summary`, {
    method: "GET",
    headers: { "Content-Type": "application/json" },
  });
  return handleResponse(res);
}
