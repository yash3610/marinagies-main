import PageLayout from "../components/layout/PageLayout.jsx";

export default function Contact() {
  return (
    <PageLayout pageSlug="contact" title="MarineAegis - Autonomous Maritime Cyber Defense" variant="inner">
<>{/* Breadcrumb Start */}
  <div className="breadcrumb-area bg-f round-20 position-relative z-1">
    <div className="container text-center">
      <ul className="br-menu text-center bg_secondary d-inline-block list-unstyled mb-15">
        <li className="position-relative fs-13 fw-semibold ls-1 d-inline-block"><a href="/">HOME</a></li>
        <li className="position-relative fs-13 fw-semibold ls-1 d-inline-block">CONTACT US</li>
      </ul>
      <h2 className="section-title style-one fw-medium font-secondary text-black text-center mb-6">Contact Us</h2>
    </div>
  </div>
  {/* Breadcrumb End */}
  {/* Contact Section Start */}
  <div className="container style-one pt-130">
    <div className="row">
      <div className="col-lg-5 mb-md-30">
        <div className="comment-form-box round-10">
          <form action="#" className="comment-form style-one round-10 marine-contact-form" id="cmt-form">
            <div className="marine-contact-heading">
              <span className="marine-contact-kicker">Contact our team</span>
              <h3 className="fs-20 fw-semibold mb-0">Get in touch</h3>
              <p>Tell us what you need help with and our maritime security team will respond.</p>
            </div>
            <div className="form-group position-relative mb-20">
              <label htmlFor="contact-name" className="marine-contact-label">Full name <span>*</span></label>
              <input id="contact-name" name="name" type="text" required maxLength={100} autoComplete="name" className="marine-contact-input" placeholder="Enter your full name" />
            </div>
            <div className="form-group mb-20">
              <label htmlFor="contact-email" className="marine-contact-label">Email address <span>*</span></label>
              <input id="contact-email" name="email" type="email" placeholder="name@company.com" required maxLength={254} autoComplete="email" className="marine-contact-input" />
            </div>
            <div className="form-group mb-20">
              <label htmlFor="contact-phone" className="marine-contact-label">Phone number <span>*</span></label>
              <input id="contact-phone" name="phone" type="tel" placeholder="+91 98765 43210" required maxLength={30} autoComplete="tel" className="marine-contact-input" />
            </div>
            <div className="form-group mb-20">
              <label htmlFor="contact-subject" className="marine-contact-label">Subject <span>*</span></label>
              <input id="contact-subject" name="subject" type="text" placeholder="How can we help?" required maxLength={200} className="marine-contact-input" />
            </div>
            <div className="form-group mb-20">
              <label htmlFor="contact-message" className="marine-contact-label">Message <span>*</span></label>
              <textarea name="message" id="contact-message" rows={5} required maxLength={5000} placeholder="Describe your vessel, integration or security requirement..." className="marine-contact-input marine-contact-textarea resize-0" defaultValue={""} />
            </div>
            <div className="form-check checkbox style-two mb-25 marine-contact-consent">
              <input className="form-check-input" type="checkbox" id="contact-consent" required />
              <label className="form-check-label" htmlFor="contact-consent">
                I agree to the <a href="/terms-conditions" className="text_primary link-hover-primary">Terms &amp; Conditions</a> and <a href="/privacy-policy" className="text_primary link-hover-primary">Privacy Policy</a>.
              </label>
            </div>
            <button className="btn style-three d-block w-100 fw-semibold position-relative round-oval marine-contact-submit" type="submit">
              <strong className="submit-label fw-semibold">Send Message</strong>
              <span className="position-absolute top-0 end-0 h-100 d-flex flex-column align-items-center justify-content-center"><img src="/assets/img/icons/right-arrow-white.svg" alt="Icon" /></span>
            </button>
          </form>
        </div>
      </div>
      <div className="col-lg-7 ps-xxl-5">
        <div className="contact-content ps-xxl-5 ms-xxl-3 mb-60">
          <h2 className="section-title style-one font-secondary fw-medium text-title mb-18">Talk To Our Maritime Cyber Defense And Fleet Intelligence Team</h2>
          <p className="mb-45">Discuss vessel integration, navigation integrity, autonomous operations, fleet risk, or incident recovery with our team.</p>
          <div className="contact-card-wrap style-one d-flex flex-wrap position-relative">
            <div className="contact-card style-two d-flex flex-wrap">
              <span className="contact-icon d-flex flex-column align-items-center justify-content-center rounded-circle bg_secondary"><img src="/assets/img/icons/phone-black.svg" alt="Icon" /></span>
              <div>
                <h6 className="fs-16 fw-semibold mb-12">Operations Desk</h6>
                <a href="mailto:operations@marineaegis.com" className="d-block text-para hover-text-primary">operations@marineaegis.com</a>
                <a href="mailto:security@marineaegis.com" className="d-block text-para hover-text-primary">security@marineaegis.com</a>
              </div>
            </div>
            <div className="contact-card style-two d-flex flex-wrap">
              <span className="contact-icon d-flex flex-column align-items-center justify-content-center rounded-circle bg_secondary"><img src="/assets/img/icons/pin-black.svg" alt="Icon" /></span>
              <div>
                <h6 className="fs-16 fw-semibold mb-12">Maritime Security Center</h6>
                <p>Global Maritime Operations Center<br />Atlantic Fleet Region</p>
              </div>
            </div>
            <div className="contact-card style-two d-flex flex-wrap">
              <span className="contact-icon d-flex flex-column align-items-center justify-content-center rounded-circle bg_secondary"><img src="/assets/img/icons/pin-black.svg" alt="Icon" /></span>
              <div>
                <h6 className="fs-16 fw-semibold mb-12">Email</h6>
                <a href="mailto:contact@marineaegis.com" className="d-block text-para hover-text-primary">contact@marineaegis.com</a>
                <a href="mailto:contact@marineaegis.com" className="d-block text-para hover-text-primary">contact@marineaegis.com</a>
              </div>
            </div>
            <div className="contact-card style-two">
              <h6 className="fs-16 fw-semibold mb-25 d-block">Follow Us</h6>
              <ul className="social-profile style-four list-unstyled mb-0">
                <li><a href="https://www.facebook.com/" target="_blank" className="d-flex flex-column align-items-center justify-content-center rounded-circle"><i className="ri-facebook-fill" /></a></li>
                <li><a href="https://x.com/?lang=en" target="_blank" className="d-flex flex-column align-items-center justify-content-center rounded-circle"><i className="ri-twitter-x-line" /></a></li>
                <li><a href="https://www.instagram.com/" target="_blank" className="d-flex flex-column align-items-center justify-content-center rounded-circle"><i className="ri-instagram-line" /></a></li>
                <li><a href="https://www.linkedin.com/" target="_blank" className="d-flex flex-column align-items-center justify-content-center rounded-circle"><i className="ri-linkedin-fill" /></a></li>
              </ul>
            </div>
          </div>
        </div>
        <img src="/assets/img/contact-img.png" alt="Image" className="contact-img d-block mx-auto" />
      </div>
    </div>
  </div>
  {/* Contact Section End */}
  <div className="map-area contact-map-area position-relative z-1">
    <div className="container">
      <div className="comp-map style-two w-100 round-10">
        <iframe src="https://www.google.com/maps?q=Mumbai,+Maharashtra&amp;output=embed">
        </iframe>
      </div>
    </div>
  </div></>
    </PageLayout>
  );
}
