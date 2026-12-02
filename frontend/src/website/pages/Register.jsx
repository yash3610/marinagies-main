import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import PageLayout from "../components/layout/PageLayout.jsx";

export default function Register() {
  const [visible, setVisible] = useState({ password: false, confirmPassword: false });
  const toggleVisibility = (field) => setVisible((current) => ({ ...current, [field]: !current[field] }));
  return (
    <PageLayout pageSlug="register" title="MarineAegis - Autonomous Maritime Cyber Defense" variant="inner">
<>{/* Breadcrumb Start */}
  <div className="breadcrumb-area bg-f round-20 position-relative z-1">
    <div className="container text-center">
      <ul className="br-menu text-center bg_secondary d-inline-block list-unstyled mb-15">
        <li className="position-relative fs-13 fw-semibold ls-1 d-inline-block"><a href="/">HOME</a></li>
        <li className="position-relative fs-13 fw-semibold ls-1 d-inline-block">REGISTER</li>
      </ul>
      <h2 className="section-title style-one fw-medium font-secondary text-black text-center mb-6">Register</h2>
    </div>
  </div>
  {/* Breadcrumb End */}
  {/* Account Section Start */}
  <div className="container ptb-130">
    <div className="account-wrap style-two bg-f position-relative z-1">
      <div className="row">
        <div className="col-lg-6">
          <div className="account-box round-10">
            <h4 className="fs-20 fw-semibold text-center mb-2">Register Your Account</h4>
            <p className="text-center mb-22">Create your secure MarineAegis operator account</p>
            <button type="button" disabled title="Google sign-in is not configured" className="btn style-11 fw-medium w-block d-block text-center mx-xl-5"><img src="/assets/img/icons/google.svg" alt="" />Google Login Unavailable</button>
            <div className="or-text text-center position-relative"><span>Or</span></div>
            <form action="#" className="form-wrapper style-two account-form" autoComplete="on">
              <div className="form-group mb-20">
                <label htmlFor="register-name" className="account-field-label">Full name <span>*</span></label>
                <input id="register-name" name="name" type="text" autoComplete="name" maxLength="100" required placeholder="Enter your full name" className="w-100 round-10 text-para" />
              </div>
              <div className="form-group mb-20">
                <label htmlFor="register-email" className="account-field-label">Email address <span>*</span></label>
                <input id="register-email" name="email" type="email" autoComplete="email" maxLength="254" required placeholder="you@example.com" className="w-100 round-10 text-para" />
              </div>
              <div className="form-group mb-20">
                <label htmlFor="register-password" className="account-field-label">Password <span>*</span></label>
                <div className="account-password-field">
                  <input id="register-password" name="password" type={visible.password ? "text" : "password"} autoComplete="new-password" minLength="10" maxLength="128" required placeholder="At least 10 characters" className="w-100 round-10 text-para" />
                  <button type="button" aria-label={visible.password ? "Hide password" : "Show password"} aria-pressed={visible.password} onClick={() => toggleVisibility("password")}>
                    {visible.password ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
                  </button>
                </div>
              </div>
              <div className="form-group mb-20">
                <label htmlFor="register-confirm-password" className="account-field-label">Confirm password <span>*</span></label>
                <div className="account-password-field">
                  <input id="register-confirm-password" name="confirmPassword" type={visible.confirmPassword ? "text" : "password"} autoComplete="new-password" minLength="10" maxLength="128" required placeholder="Re-enter your password" className="w-100 round-10 text-para" />
                  <button type="button" aria-label={visible.confirmPassword ? "Hide confirm password" : "Show confirm password"} aria-pressed={visible.confirmPassword} onClick={() => toggleVisibility("confirmPassword")}>
                    {visible.confirmPassword ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
                  </button>
                </div>
              </div>
              <div className="form-check checkbox style-two mb-25">
                <input className="form-check-input" type="checkbox" id="register-terms" required />
                <label className="form-check-label text-para" htmlFor="register-terms">
                  I've read and agree to the <a href="/terms-conditions" className="text_primary link-hover-primary">Terms &amp; Conditions</a> and <a href="/privacy-policy" className="text_primary link-hover-primary">Privacy Policy</a>
                </label>
              </div>
              <button className="btn style-12 position-relative z-1 w-100 fw-medium d-block border-0" type="submit">Register</button>
              <p className="mt-4 mb-0">Already have an account? <a href="/login" className="text_primary link-hover-primary">Login</a></p>
            </form>
          </div>
        </div>
      </div>
    </div>
  </div>
  {/* Account Section End */}</>
    </PageLayout>
  );
}
