import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { FaEye, FaEyeSlash } from "react-icons/fa";
import "./ForgotPasswordPage.css";

// Base URL decided by env (no trailing slash)
const isDevlopment = import.meta.env.MODE === "development";
const myBaseUrl = isDevlopment
  ? import.meta.env.VITE_API_BASE_URL
  : import.meta.env.VITE_API_BASE_URL_DEPLOY;

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState(
    (sessionStorage.getItem("fp_email") || "").trim().toLowerCase()
  );
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [step, setStep] = useState(email ? 2 : 1);
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);

  const timerRef = useRef(null);
  const navigate = useNavigate();

  const SEND_OTP_URL = `${myBaseUrl}/forgot-password/auto`;
  const VERIFY_URL = `${myBaseUrl}/forgot-password/verify`;

  // UI should always be 60 seconds regardless of server
  const OTP_TTL = 60;

  const countdownActive = useMemo(() => secondsLeft > 0, [secondsLeft]);
  const isDanger = countdownActive && secondsLeft <= 10; // last 10s → red

  const startCountdown = (expiryEpochSec) => {
    const tick = () => {
      const now = Math.floor(Date.now() / 1000);
      const diff = Math.max(0, Number(expiryEpochSec) - now);
      setSecondsLeft(diff);
      if (diff === 0 && timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
    if (timerRef.current) clearInterval(timerRef.current);
    tick();
    timerRef.current = setInterval(tick, 1000);
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  // Prevent duplicate auto-send when entering step 2
  const autoSentRef = useRef(false);

  const handleCancel = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setSecondsLeft(0);
    setOtp("");
    setNewPassword("");
    setMsg("");
    sessionStorage.removeItem("fp_email");
    setStep(1);
    autoSentRef.current = false;
  };

  const sendOtp = async () => {
    if (!email) {
      setMsg("Please enter your email.");
      return;
    }
    setLoading(true);
    setMsg("");
    try {
      const res = await axios.post(SEND_OTP_URL, {
        email: email.trim().toLowerCase(),
      });

      // Clamp expiry to exactly 60 seconds for UI
      const now = Math.floor(Date.now() / 1000);
      let exp = Number(res.data?.server_expiry_epoch || 0);
      if (!exp || exp <= now) {
        exp = now + OTP_TTL;
      } else {
        exp = Math.min(exp, now + OTP_TTL);
      }
      startCountdown(exp);

      const saved = (res.data?.email || email).trim().toLowerCase();
      setEmail(saved);
      sessionStorage.setItem("fp_email", saved);
      setStep(2);

      setMsg(res.data?.message || "OTP sent.");
    } catch (err) {
      const status = err?.response?.status;
      const backendMsg =
        err?.response?.data?.message || err?.message || "Failed to send OTP";
      setMsg(status === 404 ? "User does not exist" : backendMsg);
      setStep(1);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (step === 2 && email && !countdownActive && !autoSentRef.current) {
      autoSentRef.current = true;
      sendOtp();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, email, countdownActive]);

  const handleSendOtp = async (e) => {
    e.preventDefault();
    await sendOtp();
  };

  const handleResend = async () => {
    if (countdownActive) return;
    await sendOtp();
  };

  const handleVerify = async (e) => {
    e.preventDefault();
    setMsg("");

    // Allow verifying even if the client timer is 0; backend checks expiry
    if (otp.length !== 6) {
      setMsg("Enter the 6-digit OTP.");
      return;
    }
    if (!newPassword) {
      setMsg("Enter your new password.");
      return;
    }

    setLoading(true);
    try {
      const res = await axios.post(VERIFY_URL, {
        email: (sessionStorage.getItem("fp_email") || email)
          .trim()
          .toLowerCase(),
        otp: String(otp || "").trim(),
        new_password: newPassword,
      });

      setMsg(res.data?.message || "Password updated.");
      setTimeout(() => {
        sessionStorage.removeItem("fp_email");
        navigate("/login", { replace: true });
      }, 900);
    } catch (err) {
      const r = err?.response;
      const m =
        r?.data?.message || r?.statusText || err?.message || "Network Error";
      setMsg(m);
    } finally {
      setLoading(false);
    }
  };

  const resendDisabled = loading || countdownActive || !email;
  // Enable when we have 6 digits & password present; ignore countdown here
  const verifyDisabled = loading || otp.length !== 6 || !newPassword;

  return (
    <div className="forgot-container">
      <div className="forgot-box">
        <h2>Forgot Password</h2>
        {msg && <p style={{ marginTop: 8, textAlign: "center" }}>{msg}</p>}

        {step === 1 && (
          <form onSubmit={handleSendOtp} className="forgot-form">
            <div className="form-group">
              <label htmlFor="fp-email">Email</label>
              <input
                type="email"
                id="fp-email"
                value={email}
                onChange={(e) =>
                  setEmail(e.target.value.trim().toLowerCase())
                }
                placeholder="Enter your email"
                required
              />
            </div>

            <div className="button-row">
              <button
                type="button"
                className="forgot-btn secondary"
                onClick={() => navigate("/login")}
              >
                Cancel
              </button>
              <button className="forgot-btn" disabled={loading}>
                {loading ? "Sending..." : "Send OTP"}
              </button>
            </div>
          </form>
        )}

        {step === 2 && (
          <form onSubmit={handleVerify} className="forgot-form">
            <div className="form-group">
              <label>Email</label>
              <input type="email" value={email} readOnly required />
            </div>

            <div className="form-group">
              <label htmlFor="otp">OTP</label>
              <input
                id="otp"
                value={otp}
                onChange={(e) =>
                  setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                placeholder="6-digit code"
                inputMode="numeric"
                maxLength={6}
                pattern="[0-9]{6}"
                required
              />
              {otp.length > 0 && otp.length < 6 && (
                <p style={{ marginTop: 4, fontSize: "0.8rem", color: "#ef4444" }}>
                  Enter all 6 digits.
                </p>
              )}
            </div>

            <div className="form-group password-group">
              <label htmlFor="newpass">New Password</label>
              <div className="password-wrapper">
                <input
                  type={showPassword ? "text" : "password"}
                  id="newpass"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter new password"
                  minLength={6}
                  required
                />
                {showPassword ? (
                  <FaEyeSlash
                    className="eye-icon"
                    onClick={() => setShowPassword(false)}
                    title="Hide password"
                  />
                ) : (
                  <FaEye
                    className="eye-icon"
                    onClick={() => setShowPassword(true)}
                    title="Show password"
                  />
                )}
              </div>
            </div>

            {/* Timer + Resend styled like Cancel/Verify; last 10s turns red */}
            <div className="button-row">
              <button
                type="button"
                className="forgot-btn secondary countdown"
                style={
                  isDanger
                    ? {
                        background: "#ef4444",
                        color: "#fff",
                        border: "1px solid #ef4444",
                        boxShadow: "0 6px 16px rgba(239,68,68,0.25)",
                        opacity: 1, // keep visible even though disabled
                        cursor: "default",
                      }
                    : { opacity: 1, cursor: "default" }
                }
                disabled
                aria-disabled="true"
                aria-live="polite"
              >
                {countdownActive
                  ? `OTP expires in ${String(Math.floor(secondsLeft / 60)).padStart(
                      2,
                      "0"
                    )}:${String(secondsLeft % 60).padStart(2, "0")}`
                  : "OTP expired"}
              </button>

              <button
                type="button"
                className="forgot-btn"
                onClick={handleResend}
                disabled={resendDisabled}
                aria-disabled={resendDisabled}
              >
                RESEND OTP
              </button>
            </div>

            <div className="button-row">
              <button
                type="button"
                className="forgot-btn secondary"
                onClick={handleCancel}
              >
                Cancel
              </button>
              <button className="forgot-btn" disabled={verifyDisabled}>
                {loading ? "Verifying..." : "Verify & Update"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
