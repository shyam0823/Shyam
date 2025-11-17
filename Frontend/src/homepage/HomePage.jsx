import React from "react";
import { useNavigate } from "react-router-dom";
import "./HomePage.css";
import { FaPhoneAlt, FaEnvelope, FaSearch, FaSun } from "react-icons/fa";
import { FaLocationDot } from "react-icons/fa6";
import { FaCalendarAlt } from "react-icons/fa";
 
const HomePage = () => {
  const navigate = useNavigate();
  return (
    <div className="homepage">
 
      {/* ---- Top Bar ---- */}
      <div className="top-bar">
        <div className="left-info">
          <span><FaEnvelope /> info@example.com</span>
          <span><FaPhoneAlt /> +1 66589 14556</span>
        </div>
 
        <div className="right-info">
          <FaSun className="icon" />
 
          <img src="https://flagcdn.com/us.svg" className="flag" alt="flag" />
 
          <select className="currency">
            <option>USD</option>
            <option>INR</option>
            <option>EUR</option>
          </select>
 
          <div className="social-icons">
            <i className="fab fa-facebook"></i>
            <i className="fab fa-instagram"></i>
            <i className="fab fa-twitter"></i>
            <i className="fab fa-linkedin"></i>
          </div>
        </div>
      </div>
 
      {/* ---- Navbar ---- */}
      <nav className="main-navbar">
        <div className="logo">
          <img
            src="src/assets/gia-logo.png"
            alt="logo"
          />
          <h3>HOMECARE SERVICES</h3>
        </div>
 
        <ul className="nav-links">
          <li className="active">Home</li>
          <li>About Us</li>
          <li>Service</li>
          <li>Blog</li>
          <li>Employment</li>
          <li>Contact Us</li>
        </ul>
 
        <div className="nav-buttons">
          <button className="login-btn" onClick={() => navigate("/login")}>
        Login
      </button>
        </div>
      </nav>
 
      {/* ---- Hero Section ---- */}
      <section className="hero">
 
        <div className="hero-left">
          <div className="hero-rating">
            <img src="https://randomuser.me/api/portraits/men/32.jpg" alt="avatar" />
            <img src="https://randomuser.me/api/portraits/women/45.jpg" alt="avatar" />
            <img src="https://randomuser.me/api/portraits/men/78.jpg" alt="avatar" />
 
            <div className="rate-info">
              <h4>1K+ Appointments</h4>
              <span className="stars">★★★★★ 5.0 Ratings</span>
            </div>
          </div>
 
          <h1>
            Discover Health: Find Your <br />
            Trusted<span className="">🎥</span>Doctors Today
          </h1>
 
          {/* Search Bar */}
          <div className="search-bar">
            <div className="input-field">
              <FaSearch />
              <input type="text" placeholder="Search doctors, clinics, hospitals..." />
            </div>
 
            <div className="input-field">
              <FaLocationDot />
              <input type="text" placeholder="Location" />
            </div>
 
            <div className="input-field">
              <FaCalendarAlt />
              <input type="date" />
            </div>
 
            <button className="search-btn">
              <FaSearch /> Search
            </button>
          </div>
        </div>
 
        <div className="hero-right">
          <img
            src="https://images.pexels.com/photos/5452201/pexels-photo-5452201.jpeg"
            alt="doctor"
            className="doctor-img"
          />
 
          <div className="appointment-box">
            <h2>1K</h2>
            <p>Appointments Completed</p>
          </div>
        </div>
 
      </section>
 
      {/* ---- Services Icon Section ---- */}
<section className="services-box">
  <div className="service-item">
  <div className="service-icon purple ">
    <img src="src/assets/img/icons/list-icon-01.svg" alt="" />
  </div>
  <p>Book Appointment</p>
</div>
 
 
  <div className="service-item">
    <div className="service-icon blue">
      <img src="src/assets/img/icons/list-icon-02.svg" alt="Book Appointment" />
    </div>
    <p>Talk to Doctors</p>
  </div>
 
  <div className="service-item">
    <div className="service-icon pink">
      <img src="src/assets/img/icons/list-icon-03.svg" alt="Book Appointment" />
    </div>
    <p>Hospitals & Clinics</p>
  </div>
  <div className="service-item">
    <div className="service-icon teal">
      <img src="src/assets/img/icons/list-icon-04.svg" alt="Book Appointment" />
    </div>
    <p>Healthcare</p>
  </div>
 
  <div className="service-item">
    <div className="service-icon violet">
      <img src="src/assets/img/icons/list-icon-05.svg" alt="Book Appointment" />
    </div>
    <p>Medicine & Supplies</p>
  </div>
 
  <div className="service-item">
    <div className="service-icon orange">
      <img src="src/assets/img/icons/list-icon-06.svg" alt="Book Appointment" />
    </div>
    <p>Lab Testing</p>
  </div>
 
  <div className="service-item">
    <div className="service-icon green">
      <img src="src/assets/img/icons/list-icon-07.svg" alt="Book Appointment" />
    </div>
    <p>Home Care</p>
  </div>
</section>
{/* ---- Top Specialties Section ---- */}
<section className="specialties-section">
 
  <div className="specialties-top">
    <button className="specialties-pill">● Top Specialties ●</button>
    <h2>Highlighting the Care & Support</h2>
  </div>
 
  {/* Slider Container */}
  <div className="specialties-slider-wrapper">
   
    {/* Left Button */}
    <button className="slide-btn left" onClick={() => {
      document.getElementById("specialtyScroll").scrollBy({ left: -300, behavior: "smooth" });
    }}>
      ❮
    </button>
 
    <div className="specialties-slider" id="specialtyScroll">
 
      {/* Cards */}
      {[
        {
          img: "https://images.pexels.com/photos/6129059/pexels-photo-6129059.jpeg",
          icon: "https://cdn-icons-png.flaticon.com/512/2966/2966327.png",
          name: "Cardiology",
          doctors: "254 Doctors"
        },
        {
          img: "https://images.pexels.com/photos/6749772/pexels-photo-6749772.jpeg",
          icon: "https://cdn-icons-png.flaticon.com/512/2966/2966333.png",
          name: "Orthopedics",
          doctors: "151 Doctors"
        },
        {
          img: "https://images.pexels.com/photos/4386467/pexels-photo-4386467.jpeg",
          icon: "https://cdn-icons-png.flaticon.com/512/2966/2966325.png",
          name: "Neurology",
          doctors: "176 Doctors"
        },
        {
          img: "https://images.pexels.com/photos/7088521/pexels-photo-7088521.jpeg",
          icon: "https://cdn-icons-png.flaticon.com/512/2966/2966328.png",
          name: "Pediatrics",
          doctors: "124 Doctors"
        },
        {
          img: "https://images.pexels.com/photos/7176327/pexels-photo-7176327.jpeg",
          icon: "https://cdn-icons-png.flaticon.com/512/2966/2966331.png",
          name: "Psychiatry",
          doctors: "112 Doctors"
        },
        {
          img: "https://images.pexels.com/photos/6749774/pexels-photo-6749774.jpeg",
          icon: "https://cdn-icons-png.flaticon.com/512/2966/2966326.png",
          name: "Endocrinology",
          doctors: "104 Doctors"
        },
        {
          img: "https://images.pexels.com/photos/5452201/pexels-photo-5452201.jpeg",
          icon: "https://cdn-icons-png.flaticon.com/512/2966/2966330.png",
          name: "Pulmonology",
          doctors: "41 Doctors"
        },
        {
          img: "https://images.pexels.com/photos/4386465/pexels-photo-4386465.jpeg",
          icon: "https://cdn-icons-png.flaticon.com/512/2966/2966334.png",
          name: "Urology",
          doctors: "39 Doctors"
        }
      ].map((item, index) => (
        <div className="specialty-card" key={index}>
          <div className="specialty-img" style={{ backgroundImage: `url(${item.img})` }}>
            <img className="specialty-icon" src={item.icon} alt="icon" />
          </div>
          <h3>{item.name}</h3>
          <p>{item.doctors}</p>
        </div>
      ))}
 
    </div>
 
    {/* Right Button */}
    <button className="slide-btn right" onClick={() => {
      document.getElementById("specialtyScroll").scrollBy({ left: 300, behavior: "smooth" });
    }}>
      ❯
    </button>
 
  </div>
</section>
{/* ---- WHY BOOK WITH US ---- */}
<section className="why-section">
 
  {/* BLUE PILL TITLE */}
  <div className="why-pill">● Why Book With Us ●</div>
 
  <div className="why-container">
 
    {/* LEFT IMAGES GRID */}
    <div className="why-images">
      <img src="src/assets/img/img-02.jpg" className="big-img" alt="" />
      <div className="grid-row">
        <img src="src/assets/img/img-01.jpg" className="small-img" alt="" />
        <img src="src/assets/img/lab-image.jpg" className="small-img" alt="" />
      </div>
    </div>
 
    {/* RIGHT TEXT CONTENT */}
    <div className="why-text">
      <h1>
        We are committed to <br />
        understanding your <span className="blue-text">unique needs</span> <br />
        and <span className="blue-text">delivering care.</span>
      </h1>
 
      <p className="why-description">
        As a trusted healthcare provider in our community, we are passionate about promoting
        health and wellness beyond the clinic. We actively engage in community outreach programs,
        health fairs, and educational workshops.
      </p>
 
      {/* Accordion */}
      <div className="accordion">
        <div className="accordion-item open">
          <div className="accordion-header">
            <span>01 . Our Vision</span>
            <span className="minus">−</span>
          </div>
          <p className="accordion-content">
            We envision a community where everyone has access to high-quality healthcare
            and the resources they need to lead healthy, fulfilling lives.
          </p>
        </div>
 
        <div className="accordion-item">
          <div className="accordion-header">
            <span>02 . Our Mission</span>
            <span className="plus">+</span>
          </div>
        </div>
      </div>
    </div>
  </div>
 
  {/* ---- BOTTOM STEPS ---- */}
  <div className="steps-section">
 
    <div className="step-item">
      <div className="step-icon blue-step">
        <img src="src/assets/img/icons/way-icon.svg" alt="Book Appointment" />
      </div>
      <h3>Search For Doctors</h3>
      <p>Search for a doctor based on specialization, location, or availability for treatments.</p>
    </div>
 
    <div className="step-item">
      <div className="step-icon orange-step">
        <img src="src/assets/img/icons/medical-icon-02.svg" alt="Book Appointment" />
      </div>
      <h3>Check Doctor Profile</h3>
      <p>Explore detailed doctor profiles to make informed healthcare decisions.</p>
    </div>
 
    <div className="step-item">
      <div className="step-icon cyan-step">
        <img src="src/assets/img/icons/list-icon-01.svg" alt="Book Appointment" />
      </div>
      <h3>Schedule Appointment</h3>
      <p>Select your preferred doctor, time slot, and confirm your appointment.</p>
    </div>
 
    <div className="step-item">
      <div className="step-icon purple-step">
        <img src="src/assets/img/icons/medical-icon-04.svg" alt="Book Appointment" />
      </div>
      <h3>Get Your Solution</h3>
      <p>Discuss your health concerns and receive personalized treatment advice.</p>
    </div>
 
  </div>
 
</section>
{/* ======================= TESTIMONIALS ========================= */}
<section className="testimonial-section">
 
  <div className="testimonial-pill">● Testimonials ●</div>
 
  <h2 className="testimonial-title">1k Users Trust Gia Homecare Worldwide</h2>
 
  <div className="testimonial-row">
 
    {/* 1 */}
    <div className="testimonial-card">
      <div className="stars">★★★★★</div>
      <h3>Nice Treatment</h3>
      <p className="review-text">
        I had a wonderful experience the staff was friendly and attentive,
        and Dr. Smith took the time to explain everything clearly.
      </p>
 
      <div className="reviewer">
        <img src="https://randomuser.me/api/portraits/men/75.jpg" alt="" />
        <div>
          <h4>Deny Hendrawan</h4>
          <span>United States</span>
        </div>
      </div>
    </div>
 
    {/* 2 */}
    <div className="testimonial-card">
      <div className="stars">★★★★★</div>
      <h3>Good Hospitality</h3>
      <p className="review-text">
        Genuinely cares about his patients. He helped me understand my
        condition and worked with me to create a plan.
      </p>
 
      <div className="reviewer">
        <img src="https://randomuser.me/api/portraits/men/32.jpg" alt="" />
        <div>
          <h4>Johnson DWayne</h4>
          <span>United States</span>
        </div>
      </div>
    </div>
 
    {/* 3 */}
    <div className="testimonial-card">
      <div className="stars">★★★★★</div>
      <h3>Nice Treatment</h3>
      <p className="review-text">
        I had a great experience with Dr. Chen. She was not only professional
        but made me feel comfortable discussing anything.
      </p>
 
      <div className="reviewer">
        <img src="https://randomuser.me/api/portraits/women/65.jpg" alt="" />
        <div>
          <h4>Rayan Smith</h4>
          <span>United States</span>
        </div>
      </div>
    </div>
 
  </div>
 
</section>
{/* ======================= STATS SECTION ========================= */}
<section className="stats-section">
 
  <div className="stat-box">
    <h1>100+</h1>
    <div className="underline green"></div>
    <p>Doctors Available</p>
  </div>
 
  <div className="stat-box">
    <h1>40+</h1>
    <div className="underline purple"></div>
    <p>Specialities</p>
  </div>
 
  <div className="stat-box">
    <h1>1000+</h1>
    <div className="underline blue"></div>
    <p>Bookings Done</p>
  </div>
 
  <div className="stat-box">
    <h1>58+</h1>
    <div className="underline pink"></div>
    <p>Hospitals & Clinic</p>
  </div>
 
  <div className="stat-box">
    <h1>150+</h1>
    <div className="underline yellow"></div>
    <p>Lab Tests Available</p>
  </div>
 
</section>
{/* ======================= FAQ SECTION ========================= */}
<section className="faq-section">
 
  <button className="faq-pill">● FAQ's ●</button>
 
  <h2 className="faq-title">Your Questions are Answered</h2>
 
  <div className="faq-item open">
    <div className="faq-question">
      <span>How do I book an appointment with a doctor?</span>
      <span className="faq-minus">−</span>
    </div>
    <p className="faq-answer">
      Yes, simply visit our website and log in or create an account.
      Search for a doctor based on specialization, location, or availability
      & confirm your booking.
    </p>
  </div>
 
  <div className="faq-item">
    <div className="faq-question">
      <span>Can I request a specific doctor when booking my appointment?</span>
      <span className="faq-plus">+</span>
    </div>
  </div>
 
  <div className="faq-item">
    <div className="faq-question">
      <span>What should I do if I need to cancel or reschedule my appointment?</span>
      <span className="faq-plus">+</span>
    </div>
  </div>
 
  <div className="faq-item">
    <div className="faq-question">
      <span>What if I'm running late for my appointment?</span>
      <span className="faq-plus">+</span>
    </div>
  </div>
 
  <div className="faq-item">
    <div className="faq-question">
      <span>Can I book appointments for family members or dependents?</span>
      <span className="faq-plus">+</span>
    </div>
  </div>
 
</section>
{/* ======================= FOOTER TOP CTA ========================= */}
<section className="footer-cta">
  <div className="footer-cta-left">
    <h1>Working for Your Better <br /> Health.</h1>
  </div>
 
  <div className="footer-cta-right">
    <div className="cta-item">
      <div className="cta-icon">
        <img src="src/assets/img/icons/comment-icon.svg" alt="" />
        <i className="fas fa-headset"></i>
      </div>
      <div>
        <h4>Customer Support</h4>
        <p>+1 56589 54598</p>
      </div>
    </div>
 
    <div className="cta-item">
      <div className="cta-icon">
        <img src="src/assets/img/icons/medical-icon-03.svg" alt="" />
        <i className="fas fa-envelope"></i>
      </div>
      <div>
        <h4>Drop Us an Email</h4>
        <p>info1256@example.com</p>
      </div>
    </div>
  </div>
</section>
 
 
{/* ======================= MAIN FOOTER ========================= */}
<footer className="footer-area">
 
  <div className="footer-columns">
 
    {/* Company */}
    <div className="footer-column">
      <h3>Company</h3>
      <p>About</p>
      <p>Features</p>
      <p>Works</p>
      <p>Careers</p>
      <p>Locations</p>
    </div>
 
    {/* Treatments */}
    <div className="footer-column">
      <h3>Treatments</h3>
      <p>Dental</p>
      <p>Cardiac</p>
      <p>Spinal Cord</p>
      <p>Hair Growth</p>
      <p>Anemia & Disorder</p>
    </div>
 
    {/* Specialities */}
    <div className="footer-column">
      <h3>Specialities</h3>
      <p>Transplant</p>
      <p>Cardiologist</p>
      <p>Oncology</p>
      <p>Pediatrics</p>
      <p>Gynacology</p>
    </div>
 
    {/* Utilities */}
    <div className="footer-column">
      <h3>Utilites</h3>
      <p>Pricing</p>
      <p>Contact</p>
      <p>Request A Quote</p>
      <p>Premium Membership</p>
      <p>Integrations</p>
    </div>
 
    {/* Newsletter */}
    <div className="footer-column newsletter">
      <h3>Newsletter</h3>
      <p>Subscribe & Stay Updated from the Gia Homecare</p>
 
      <div className="newsletter-box">
        <input type="email" placeholder="Enter Email Address" />
        <button className="send-btn">
          <i className="fas fa-paper-plane"></i> Send
        </button>
      </div>
 
      <h3 className="connect-title">Connect With Us</h3>
 
      <div className="social-row">
        <i className="fab fa-facebook"></i>
        <i className="fab fa-x-twitter"></i>
        <i className="fab fa-instagram"></i>
        <i className="fab fa-linkedin"></i>
        <i className="fab fa-pinterest"></i>
      </div>
    </div>
 
  </div>
 
  {/* COPYRIGHT BAR */}
  <div className="footer-bottom">
    <p>Copyright © 2025 Gia Homecare. All Rights Reserved</p>
 
    <div className="payment-icons">
      <img src="src/assets/img/icons/card-01.svg" alt="" />
      <img src="src/assets/img/icons/card-02.svg" alt="" />
      <img src="src/assets/img/icons/card-04.svg" alt="" />
      <img src="src/assets/img/icons/card-05.svg" alt="" />
      <img src="src/assets/img/icons/card-06.svg" alt="" />
      <img src="src/assets/img/icons/card-03.svg" alt="" />
    </div>
  </div>
 
</footer>
 
 
    </div>
  );
};
 
export default HomePage;