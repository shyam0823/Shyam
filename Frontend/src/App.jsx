import React, { useState, useEffect } from "react";
import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";
import { useSearch } from "./context/SearchContext.jsx";
import "./theme/typography-and-inputs.css";
import { loadSavedCustomerTheme } from "./Customer/theme.js"; //  customer themes
import { loadSavedTheme } from "./theme.js";                  //  admin themes (added)

// Layouts
import Layout from "./lobbie/layout.jsx";
import SidebarOnlyLayout from "./SidebarOnlyLayout.jsx";
import { SearchProvider } from "./context/SearchContext.jsx";
import { ExportProvider } from "./context/ExportContext.jsx";

// Dashboard Pages
import LobbieDashboard from "./lobbie/LobbieDashboard.jsx";
import AnalyticsPage from "./lobbie/AnalyticsPage.jsx";
import FormsPage from "./lobbie/forms/PatientPage.jsx";
import SignaturePage from "./lobbie/SignaturePage.jsx";
import SendForms from "./lobbie/dashboard/SendForms.jsx";
import AppointmentManager from "./lobbie/appointment/AppointmentManager.jsx";

// Settings Pages
import SettingsLayout from "./lobbie/settings/SettingsLayout.jsx";
import SettingsAccount from "./lobbie/settings/SettingsAccount.jsx";
import Automation from "./lobbie/settings/Automation.jsx";
import SettingsForms from "./lobbie/settings/SettingsForms.jsx";
import BrandingSettings from "./lobbie/settings/BrandingSettings.jsx";
import LocationSettings from "./lobbie/settings/LocationSettings.jsx";
import ThirdPartyApiSettings from "./lobbie/settings/ThirdPartyApiSettings.jsx";
import NotificationsSettings from "./lobbie/settings/NotificationsSettings.jsx";
import UsersSettings from "./lobbie/settings/UsersSettings.jsx";
import AddUserForm from "./lobbie/settings/AddUserForm.jsx";
import FormEditor from "./lobbie/settings/FormEditor.jsx";
import EditUserPage from "./lobbie/settings/EditUserPage.jsx";

// Auth pages (GIA tabbed UI with logo + theme-aware colors)
import AuthGIA from "./pages/AuthGIA.jsx";
import LogoutPage from "./pages/LogoutPage.jsx";
import HomePage from "./homepage/HomePage.jsx";
import ForgotPasswordPage from "./pages/ForgotPasswordPage.jsx";

// APIs
import { loginUser } from "./api/LoginApi.js";
import { registerUser } from "./api/RegisterApi.js";

// Patient Forms (public routes from email/SMS/QR)
import PatientForm from "./pages/PatientForm.jsx";
import PatientFormsList from "./lobbie/forms/PatientFormsList.jsx";
import FormPrintView from "./lobbie/forms/FormPrintView.jsx";

// Other Pages
import FeedbackDemo from "./lobbie/FeedbackDemo.jsx";
import TemplateCreator from "./lobbie/settings/TemplateCreator.jsx";
import CustomerAppointment from "./Customer/CustomerAppointment.jsx";
import CustomerPage from "./Customer/CustomerPage.jsx";
import CustomerLayout from "./Customer/CustomerPageLayout.jsx";
import AssignedForms from "./Customer/AssignedForms.jsx";
import CustomerSettings from "./Customer/CustomerSettings.jsx";
import MedicalHistory from "./pages/MedicalHistory.jsx";
import ProfilePage from "./pages/ProfilePage.jsx";

// Correct Uploader import
import Uploader from "./lobbie/settings/Uploader.jsx";

function App() {
  const [searchText, setSearchText] = useState("");

  //  Load the correct theme based on current app section (admin vs customer)
  useEffect(() => {
    const path = window.location.pathname || "";
    if (path.startsWith("/customer")) {
      loadSavedCustomerTheme(); // customer theme (scoped to .customer-container)
    }
    if (path.startsWith("/dash")) {
      setTimeout(() => {
        try { loadSavedTheme(); } catch {}
      }, 0);
    }
  }, []);

  return (
    <Router>
      <SearchProvider>
        <ExportProvider>
          <Routes>
            {/* Auth */}
            <Route path="/login" element={<AuthGIA onLogin={loginUser} onRegister={registerUser} />} />
            <Route path="/register" element={<AuthGIA onLogin={loginUser} onRegister={registerUser} />} />
            <Route path="/logout" element={<LogoutPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/" element={<HomePage />} />

            {/* Profile */}
            <Route path="/profile" element={<ProfilePage />} />

            {/* Customer Portal */}
            <Route path="/customer" element={<CustomerLayout />}>
              <Route index element={<CustomerPage customerId={91} />} />
              <Route path="appointment" element={<CustomerAppointment customerId={91} />} />
              <Route path="forms" element={<AssignedForms />} />
              <Route path="assigned-forms" element={<Navigate to="/customer/forms" replace />} />
              <Route path="settings" element={<CustomerSettings />} />
              <Route path="medical-history" element={<MedicalHistory />} />
              <Route path="form/:formId" element={<FormEditor />} />
            </Route>

            {/* Public patient form routes */}
            <Route path="/form/:formId" element={<PatientForm />} />
            <Route path="/form-editor/:formId" element={<FormEditor />} />
            <Route path="/forms-list" element={<PatientFormsList />} />
            <Route path="/print/forms/:formId" element={<FormPrintView />} />

            {/* Admin/Dashboard routes */}
            <Route path="/forms/:formId/edit" element={<FormEditor />} />
            <Route path="dash" element={<Layout onSearch={setSearchText} />}>
              <Route index element={<LobbieDashboard />} context={{ searchText }} />
              <Route path="dashboard" element={<AnalyticsPage />} context={{ searchText }} />
              <Route path="forms" element={<FormsPage />} />
              <Route path="signature" element={<SignaturePage />} />
              <Route path="send-forms" element={<SendForms />} />
              <Route path="appointments" element={<AppointmentManager />} />

              <Route path="settings" element={<SettingsLayout />}>
                <Route index element={<SettingsAccount />} />
                <Route path="account" element={<SettingsAccount />} />
                <Route path="automation" element={<Automation />} />
                <Route path="forms" element={<SettingsForms />} />
                <Route path="forms/:formId" element={<SettingsForms />} />
                <Route path="create-template" element={<TemplateCreator />} />
                <Route path="branding" element={<BrandingSettings />} />
                <Route path="locations" element={<LocationSettings />} />
                <Route path="integrations" element={<ThirdPartyApiSettings />} />
                <Route path="notifications" element={<NotificationsSettings />} />
                <Route path="users" element={<UsersSettings />} />
                <Route path="users/add" element={<AddUserForm />} />
                <Route path="users/:id/edit" element={<EditUserPage />} />
                  <Route path="uploader" element={<Uploader />} />
              </Route>
            </Route>

            {/* Feedback */}
            <Route path="/feedback" element={<SidebarOnlyLayout />}>
              <Route index element={<FeedbackDemo />} />
            </Route>
          </Routes>
        </ExportProvider>
      </SearchProvider>
    </Router>
  );
}

export default App;
