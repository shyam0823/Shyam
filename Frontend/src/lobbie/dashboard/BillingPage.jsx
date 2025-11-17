// src/lobbie/dashboard/BillingPage.jsx
import React, { useState } from "react";
import {
  FaCcVisa,
  FaCcMastercard,
  FaPaypal,
  FaQrcode,
  FaUniversity,
  FaWallet,
} from "react-icons/fa";
import "./BillingPage.css";

/**
 * BillingPage - namespaced with gia- classes so styles don't collide.
 * This is a self-contained billing page. It expects no global styles.
 */

const BillingPage = () => {
  const [method, setMethod] = useState("card");
  const [selectedBank, setSelectedBank] = useState("");
  const [selectedUPI, setSelectedUPI] = useState("");
  const [card, setCard] = useState({
    number: "",
    name: "",
    expiry: "",
    cvv: "",
  });

  const handlePay = () => {
    const paymentType = method.toUpperCase();
    const subMethod =
      method === "card" ? selectedBank : method === "upi" ? selectedUPI : "Default";
    // For demo only - replace with real API call
    alert(`Payment successful using ${paymentType} (${subMethod}) ✅`);
  };

  const banks = [
    {
      name: "SBI",
      logo:
        "https://www.freepnglogos.com/uploads/sbi-logo-png/sbi-logo-sbi-symbol-meaning-history-and-evolution-11.png",
    },
    {
      name: "Axis Bank",
      logo:
        "https://pnghdpro.com/wp-content/themes/pnghdpro/download/social-media-and-brands/axis-bank-logo-icon.png",
    },
    {
      name: "ICICI",
      logo:
        "https://companieslogo.com/img/orig/IBN-af38b5c0.png?t=1720244492",
    },
    {
      name: "HDFC",
      logo:
        "https://logohistory.net/wp-content/uploads/2023/08/HDFC-Bank-Limited-Symbol.png",
    },
  ];

  const upiApps = [
    {
      name: "Google Pay",
      logo:
        "https://upload.wikimedia.org/wikipedia/commons/5/5a/Google_Pay_%28GPay%29_Logo.svg",
    },
    {
      name: "PhonePe",
      logo:
        "https://upload.wikimedia.org/wikipedia/commons/f/f0/PhonePe_Logo.svg",
    },
    {
      name: "Paytm",
      logo:
        "https://upload.wikimedia.org/wikipedia/commons/2/2e/Paytm_logo.png",
    },
  ];

  return (
    <div className="gia-billing-root">
      {/* left rail small icons (visual only) */}
      <div className="gia-left-rail" aria-hidden>
        <div className="gia-rail-items">
          <button className="gia-rail-btn active">💳</button>
          <button className="gia-rail-btn">P</button>
          <button className="gia-rail-btn">🔗</button>
          <button className="gia-rail-btn">🏠</button>
          <button className="gia-rail-btn">🍎</button>
        </div>
      </div>

      <main className="gia-billing-main">
        <div className="gia-billing-content">
          <div className="gia-billing-header">
            <h2>Select Payment Method</h2>
          </div>

          <div className="gia-billing-grid">
            {/* left column: saved cards */}
            <div className="gia-card-column" role="region" aria-label="Saved cards">
              <div className="gia-payment-card gia-payment-card--primary">
                <div className="gia-card-title">Current Balance</div>
                <div className="gia-card-value">$5,750.20</div>
                <div className="gia-card-sub">5326 3456 7890 1298</div>
              </div>

              <div className="gia-payment-card">
                <div className="gia-card-title">Current Balance</div>
                <div className="gia-card-value">$4,570.80</div>
                <div className="gia-card-sub">5294 2345 6789 2048</div>
              </div>
            </div>

            {/* center column: form */}
            <div className="gia-form-column" role="region" aria-label="Payment form">
              <div className="gia-card">
                <div className="gia-card-form">
                  <div className="gia-form-label">
                    <span>Pay using credit cards</span>
                    <span style={{ marginLeft: 8 }}>
                      <FaCcVisa /> <FaCcMastercard />
                    </span>
                  </div>

                  <div className="gia-bank-options" role="list">
                    {banks.map((bank, i) => (
                      <div
                        key={i}
                        role="listitem"
                        className={`gia-bank-card ${selectedBank === bank.name ? "selected" : ""}`}
                        onClick={() => setSelectedBank(bank.name)}
                        title={bank.name}
                      >
                        <img src={bank.logo} alt={bank.name} />
                        <div className="gia-bank-name">{bank.name}</div>
                      </div>
                    ))}
                  </div>

                  <input
                    className="gia-input"
                    type="text"
                    placeholder="Card Number"
                    maxLength="19"
                    value={card.number}
                    onChange={(e) => setCard({ ...card, number: e.target.value })}
                  />
                  <input
                    className="gia-input"
                    type="text"
                    placeholder="Cardholder Name"
                    value={card.name}
                    onChange={(e) => setCard({ ...card, name: e.target.value })}
                  />
                  <div className="gia-row">
                    <input
                      className="gia-input gia-input--small"
                      type="text"
                      placeholder="MM/YY"
                      maxLength="5"
                      value={card.expiry}
                      onChange={(e) => setCard({ ...card, expiry: e.target.value })}
                    />
                    <input
                      className="gia-input gia-input--small"
                      type="text"
                      placeholder="CVV"
                      maxLength="3"
                      value={card.cvv}
                      onChange={(e) => setCard({ ...card, cvv: e.target.value })}
                    />
                  </div>

                  <label className="gia-save-label">
                    <input type="checkbox" /> Save card
                  </label>

                  <button className="gia-pay-btn" onClick={handlePay}>
                    Pay Now
                  </button>
                </div>
              </div>

              {/* PayPal */}
              {method === "paypal" && (
                <div className="gia-card gia-panel--centered">
                  <FaPaypal size={48} />
                  <div>You'll be redirected to PayPal to complete your payment.</div>
                  <button className="gia-pay-btn" onClick={handlePay}>
                    Continue to PayPal
                  </button>
                </div>
              )}

              {/* UPI */}
              {method === "upi" && (
                <div className="gia-card">
                  <div className="gia-form-label">
                    <FaQrcode /> <span style={{ marginLeft: 8 }}>Scan or use UPI apps</span>
                  </div>
                  <div style={{ marginTop: 8, marginBottom: 8 }}>
                    <div className="gia-bank-options">
                      {upiApps.map((app, i) => (
                        <div
                          key={i}
                          className={`gia-upi-card ${selectedUPI === app.name ? "selected" : ""}`}
                          onClick={() => setSelectedUPI(app.name)}
                          title={app.name}
                        >
                          <img src={app.logo} alt={app.name} />
                          <div style={{ fontSize: 12 }}>{app.name}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <button className="gia-pay-btn" onClick={handlePay}>
                    {selectedUPI ? `Pay with ${selectedUPI}` : "Confirm Payment"}
                  </button>
                </div>
              )}

              {/* netbanking */}
              {method === "netbanking" && (
                <div className="gia-card gia-panel--centered">
                  <FaUniversity size={36} />
                  <div style={{ marginTop: 8 }}>Select Your Bank</div>
                  <select className="gia-input" style={{ marginTop: 12 }}>
                    <option>SBI</option>
                    <option>ICICI</option>
                    <option>HDFC</option>
                    <option>Kotak</option>
                    <option>Axis</option>
                  </select>
                  <button className="gia-pay-btn" onClick={handlePay} style={{ marginTop: 12 }}>
                    Pay Now
                  </button>
                </div>
              )}

              {/* Wallet */}
              {method === "wallet" && (
                <div className="gia-card gia-panel--centered">
                  <FaWallet size={36} />
                  <div style={{ marginTop: 8 }}>Pay using Wallets like PhonePe or Paytm</div>
                  <button className="gia-pay-btn" onClick={handlePay} style={{ marginTop: 12 }}>
                    Pay ₹6,000
                  </button>
                </div>
              )}
            </div>

            {/* right column: order summary */}
            <div className="gia-order-column" role="region" aria-label="Order summary">
              <div className="gia-order-card">
                <h3 className="gia-order-title">Order Summary</h3>
                <div className="gia-summary-top">
                  <img
                    className="gia-summary-logo"
                    src="https://upload.wikimedia.org/wikipedia/commons/4/44/BMW.svg"
                    alt="logo"
                  />
                  <h4 style={{ margin: 6 }}>BMW 3 Series</h4>
                  <div style={{ color: "#97a7b4" }}>$12,000.18 Lakh</div>
                </div>

                <div className="gia-summary-details">
                  <div className="gia-row-detail">
                    <div>Delivery Time</div>
                    <div>11 Jan 2022</div>
                  </div>
                  <div className="gia-row-detail">
                    <div>Commission</div>
                    <div>-$140.00</div>
                  </div>
                  <div className="gia-row-detail">
                    <div>Invoice</div>
                    <div>#BMW-001</div>
                  </div>
                  <div className="gia-row-detail">
                    <div>Discount</div>
                    <div>$10</div>
                  </div>

                  <hr style={{ border: "none", borderTop: "1px solid #eef6fb", margin: "12px 0" }} />

                  <div className="gia-row-detail">
                    <div>Subtotal</div>
                    <div>$11800.18</div>
                  </div>
                  <div className="gia-total">
                    <div>Total</div>
                    <div className="gia-green">$11800.18</div>
                  </div>
                </div>
              </div>

              <div className="gia-card gia-panel--centered">
                <div style={{ color: "#97a7b4" }}>Need help?</div>
                <button className="gia-pay-btn" style={{ marginTop: 8 }} onClick={() => alert("Contact support")}>
                  Contact Support
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

export default BillingPage;
