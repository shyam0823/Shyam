// src/api/lobbiedashboardApi.js
// Updated to use centralized safeGet/safePost/safePut helpers
// This avoids hardcoding /api or /home prefixes and prevents 404s when blueprints
// are mounted under different url_prefix values.

import { safeGet, safePost, safePut } from "./api";

// -------------------- Dashboard Data --------------------

// Fetch dashboard data (patients with their assigned forms)
export async function fetchLobbyDashboard(params = {}) {
  // safeGet will try sensible permutations (/home/data_grouped, /api/home/data_grouped, /data_grouped, etc.)
  return safeGet("/home/data_grouped", params);
}

// -------------------- Forms --------------------

// Fetch list of all form templates
export async function fetchForms(params = {}) {
  return safeGet("/home/forms", params);
}

// Assign multiple forms to a patient
export async function assignFormsToPatient(patientId, formIds, options = {}) {
  const payload = {
    patientId,
    formIds,
    status: options.status || "Active",
    dueDate: options.dueDate || null,
    location: options.location || "GIA HR",
  };
  return safePost("/home/assign_forms", payload);
}

// Fetch details for a single form, optionally scoped to a patient
export async function fetchFormDetails(formId, patientId = null) {
  const params = {};
  if (patientId && patientId !== "null") {
    params.patientId = patientId;
  }
  return safeGet(`/home/forms/${formId}`, params);
}

// Update a form’s responses; returns updated completion percentage
export async function updateForm(formId, payload, patientId = null) {
  const params = {};
  if (patientId && patientId !== "null") {
    params.patientId = patientId;
  }
  return safePut(`/home/forms/${formId}`, payload, { params });
}

// -------------------- Patients --------------------

// Archive multiple patients
export async function archivePatients(patientIds = []) {
  if (!Array.isArray(patientIds) || !patientIds.length) {
    throw new Error("No patientIds provided");
  }

  return safePut(`/home/patients/archive`, { patientIds });
}

//Unarchive patients
export async function unarchivePatients(patientIds = []) {
  if (!Array.isArray(patientIds) || !patientIds.length) {
    throw new Error("No patientIds provided");
  }

  return safePut(`/home/patients/unarchive`, { patientIds });
}

// -------------------- Analytics --------------------

// Fetch analytics summary for forms
export async function fetchFormsAnalytics(params = {}) {
  try {
    return await safeGet("/home/analytics/forms", params);
  } catch (err) {
    console.error("fetchFormsAnalytics failed:", err);
    return {
      current: {
        Assigned: 0,
        Completed: 0,
        CompletionRate: "0%",
        Within24_Completed: 0,
        Within24_CompletionRate: "0%",
      },
      compare: null,
    };
  }
}

// Fetch analytics summary for patients
export async function fetchPatientsAnalytics(params = {}) {
  try {
    return await safeGet("/home/analytics/patients", params);
  } catch (err) {
    console.error("fetchPatientsAnalytics failed:", err);
    return {
      current: {
        Total: 0,
        Bulk_Import: 0,
        Integration: 0,
        Patient_Self_Scheduling: 0,
        Sent_Forms: 0,
        Staff_Created: 0,
        Staff_Scheduled_Appointments: 0,
        Static_Anonymous_Link: 0,
      },
      compare: null,
    };
  }
}
