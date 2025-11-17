import React, { useEffect, useState } from "react";
import "./BrandingSettings.css";

function BrandingSettings() {
  const [practiceName, setPracticeName] = useState("");
  const [practiceEmail, setPracticeEmail] = useState("");
  const [replyToEmail, setReplyToEmail] = useState("");
  const [logoPreview, setLogoPreview] = useState("");
  const [logoFile, setLogoFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  // 🌐 API base URL (adjust if your Flask runs on a different port)
  const API_BASE = "https://gia-xosi.onrender.com";

  // Fetch existing branding data from Flask
  useEffect(() => {
    const fetchBranding = async () => {
      try {
        const res = await fetch(`${API_BASE}/get-branding`);
        if (!res.ok) throw new Error("Failed to load branding");
        const data = await res.json();

        setPracticeName(data.practice_name || "");
        setPracticeEmail(data.practice_email || "");
        setReplyToEmail(data.reply_to_email || "");
        setLogoPreview(`${API_BASE}/${data.logo_path}` || "");
      } catch (err) {
        console.error(err);
      }
    };
    fetchBranding();
  }, []);

  // 🧩 Handle logo selection
  const handleLogoChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setLogoFile(file);
      setLogoPreview(URL.createObjectURL(file));
    }
  };

  // 🧠 Handle Save button
  const handleSave = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      const formData = new FormData();
      formData.append("practice_name", practiceName);
      formData.append("practice_email", practiceEmail);
      formData.append("reply_to_email", replyToEmail);
      if (logoFile) formData.append("logo", logoFile);

      const res = await fetch(`${API_BASE}/save-branding`, {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      setMessage(data.message || "Branding saved successfully!");
    } catch (err) {
      console.error(err);
      setMessage("Error saving branding settings.");
    } finally {
      setLoading(false);
    }
  };

  // 🧹 Reset form
  const handleReset = () => {
    setPracticeName("");
    setPracticeEmail("");
    setReplyToEmail("");
    setLogoPreview("");
    setLogoFile(null);
  };

  return (
    <div className="branding-container">
      <h1>Branding Settings</h1>

      {message && <p className="message">{message}</p>}

      <form onSubmit={handleSave}>
        {/* Branding Section */}
        <section className="panel">
          <h2>Branding</h2>

          <div className="form-group">
            <label className="form-label">Custom Logo:</label>
            {logoPreview && (
              <div className="logo-preview">
                <img src={logoPreview} alt="Logo Preview" />
              </div>
            )}
            <input
              type="file"
              accept="image/png, image/jpeg, image/jpg, image/bmp"
              onChange={handleLogoChange}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Practice Name *</label>
            <input
              type="text"
              value={practiceName}
              onChange={(e) => setPracticeName(e.target.value)}
              required
            />
          </div>

          <button type="submit" className="btn" disabled={loading}>
            {loading ? "Saving..." : "Save Branding"}
          </button>
          <button type="button" className="secondary" onClick={handleReset}>
            Reset Branding
          </button>
        </section>

        {/* Email Identity Section */}
        <section className="panel">
          <h2>Email Identity</h2>

          <div className="form-group">
            <label className="form-label">Practice Email (From Address) *</label>
            <input
              type="email"
              value={practiceEmail}
              onChange={(e) => setPracticeEmail(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label">Reply-To Email *</label>
            <input
              type="email"
              value={replyToEmail}
              onChange={(e) => setReplyToEmail(e.target.value)}
              required
            />
          </div>

          <button type="submit" className="btn" disabled={loading}>
            {loading ? "Saving..." : "Save Email Settings"}
          </button>
        </section>
      </form>
    </div>
  );
}

export default BrandingSettings;
