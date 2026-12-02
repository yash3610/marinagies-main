import { useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import PageLayout from "../components/layout/PageLayout.jsx";
import { apiRequest } from "../services/api.js";

export default function Login() {
  const [showPassword, setShowPassword] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    let active = true;
    apiRequest("/auth/me")
      .then((result) => {
        if (!active) return;
        if (result.user) {
          localStorage.setItem("marineaegis_user", JSON.stringify(result.user));
          window.location.replace("/dashboard");
          return;
        }
        setCheckingSession(false);
      })
      .catch(() => { if (active) setCheckingSession(false); });
    return () => { active = false; };
  }, []);

  if (checkingSession) return <div className="preloader-area" id="preloader"><div className="spinner"><div /><div /><div /><div /><div /></div></div>;

  return (
    <PageLayout pageSlug="login" title="MarineAegis - Autonomous Maritime Cyber Defense" variant="inner">
<>{/* Breadcrumb Start */}
  <div className="breadcrumb-area bg-f round-20 position-relative z-1">
    <div className="container text-center">
      <ul className="br-menu text-center bg_secondary d-inline-block list-unstyled mb-15">
        <li className="position-relative fs-13 fw-semibold ls-1 d-inline-block"><a href="/">HOME</a></li>
        <li className="position-relative fs-13 fw-semibold ls-1 d-inline-block">LOGIN</li>
      </ul>
      <h2 className="section-title style-one fw-medium font-secondary text-black text-center mb-6">Login</h2>
    </div>
  </div>
  {/* Breadcrumb End */}
  {/* Account Section Start */}
  <div className="container ptb-130">
    <div className="account-wrap style-one bg-f position-relative z-1">
      <div className="row">
        <div className="col-lg-6">
          <div className="account-box round-10">
            <h4 className="fs-20 fw-semibold text-center mb-2">Sign In To Your Account</h4>
            <p className="text-center mb-22">Access the secure MarineAegis operator portal</p>
            <button type="button" disabled title="Google sign-in is not configured" className="btn style-11 fw-medium w-block d-block text-center mx-xl-5"><img src="/assets/img/icons/google.svg" alt="" />Google Login Unavailable</button>
            <div className="or-text text-center position-relative"><span>Or</span></div>
            <form action="#" className="form-wrapper style-two account-form" autoComplete="on">
              <div className="form-group mb-20">
                <label htmlFor="login-email" className="account-field-label">Email address <span>*</span></label>
                <input id="login-email" name="email" type="email" autoComplete="email" maxLength="254" required placeholder="Email Address*" className="w-100 round-10 text-para" />
              </div>
              <div className="form-group mb-20">
                <label htmlFor="login-password" className="account-field-label">Password <span>*</span></label>
                <div className="account-password-field">
                  <input id="login-password" name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" maxLength="128" required placeholder="Password*" className="w-100 round-10 text-para" />
                  <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} onClick={() => setShowPassword((visible) => !visible)}>
                    {showPassword ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
                  </button>
                </div>
              </div>
              <div className="form-check checkbox style-two mb-25">
                <input className="form-check-input" type="checkbox" id="login-terms" required />
                <label className="form-check-label text-para" htmlFor="login-terms">
                  I've read and agree to the <a href="/terms-conditions" className="text_primary link-hover-primary">Terms &amp; Conditions</a> and <a href="/privacy-policy" className="text_primary link-hover-primary">Privacy Policy</a>
                </label>
              </div>
              <button className="btn style-12 position-relative z-1 w-100 fw-medium d-block border-0" type="submit">Login</button>
              <p className="mt-4 mb-0">Don't have an account? <a href="/register" className="text_primary link-hover-primary">Register</a></p>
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

