import { cn } from "@/lib/utils";
import { DEMO_ACCOUNT, login, postLoginPath, register } from "@/lib/auth";
import { useLanguage } from "@/lib/i18n";
import { DatePickerField } from "@/components/ui/date-picker";
import { EMPTY_PHONE, PhoneField, toInternational, type PhoneValue } from "@/components/ui/phone-field";
import { ArrowLeft, CalendarDays as CalendarIcon, DoorClosed, DoorOpen, Mail, PersonStanding, User, UserX } from "lucide-react";
import { FormEvent, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { VITRINE_URL } from "@/lib/site";
import AdvisorCodeField from "@/components/ui/advisor-code-field";
import { LogoOrnament } from "@/lib/seasonalTheme";
import PasswordFloorField, { type FloorPlay } from "@/components/ui/password-floor-field";
import SignupSubmit, { type SignupPhase } from "@/components/ui/signup-submit";
import "./auth-switch.css";

type Mode = "login" | "register";

type AuthSwitchProps = {
  defaultMode?: Mode;
};

export function AuthSwitch({ defaultMode = "login" }: AuthSwitchProps) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [isSignUp, setIsSignUp] = useState(defaultMode === "register");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  // Lien reçu par WhatsApp (/register?code=SM-XXXXXX) : code déjà rempli.
  const [searchParams] = useSearchParams();
  const presetCode = (searchParams.get("code") || "").trim().toUpperCase();
  const [phone, setPhone] = useState<PhoneValue>(EMPTY_PHONE);
  const [loginAnim, setLoginAnim] = useState<"idle" | "success" | "fail">("idle");
  // Animation des champs mot de passe (sol qui casse / coche verte), voir password-floor-field.tsx.
  const [loginPw, setLoginPw] = useState<FloorPlay>(null);
  const [signupPw, setSignupPw] = useState<FloorPlay>(null);
  const [signupPw2, setSignupPw2] = useState<FloorPlay>(null);
  const [signupPhase, setSignupPhase] = useState<SignupPhase>("idle");
  const [signupEmail, setSignupEmail] = useState("");

  async function onSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);
    const form = new FormData(event.currentTarget);
    try {
      const session = await login(String(form.get("email") || ""), String(form.get("password") || ""));
      setLoginAnim("success");
      setLoginPw({ kind: "success", id: Date.now() });
      window.setTimeout(() => navigate(postLoginPath(session)), 950);
    } catch (err) {
      setLoginAnim("fail");
      setLoginPw({ kind: "fail", id: Date.now() });
      window.setTimeout(() => {
        setLoginAnim("idle");
        setLoading(false);
        setError(err instanceof Error ? err.message : t("Une erreur est survenue.", "Something went wrong."));
      }, 950);
    }
  }

  async function onSignUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const internationalPhone = toInternational(phone);
    const form = new FormData(event.currentTarget);
    // Mot de passe : mêmes règles que le serveur (8 caractères minimum, confirmation identique).
    // Refusé : le champ concerné casse et ses points tombent, comme à la connexion. L'animation se joue
    // même si un autre champ est aussi en erreur ; le message affiché reste celui du premier champ fautif.
    const password = String(form.get("password") || "");
    const passwordConfirm = String(form.get("passwordConfirm") || "");
    let passwordError = "";
    if (password.length < 8) {
      const id = Date.now();
      setSignupPw({ kind: "fail", id });
      if (passwordConfirm) setSignupPw2({ kind: "fail", id, focus: false });
      passwordError = t("Le mot de passe doit contenir au moins 8 caractères.", "The password must be at least 8 characters long.");
    } else if (password !== passwordConfirm) {
      setSignupPw2({ kind: "fail", id: Date.now() });
      passwordError = t("Les mots de passe ne correspondent pas.", "The passwords do not match.");
    }
    if (!/^\+\d{8,15}$/.test(internationalPhone)) {
      setError(t("Numéro de téléphone invalide.", "Invalid phone number."));
      return;
    }
    if (passwordError) {
      setError(passwordError);
      return;
    }
    setLoading(true);
    try {
      const salesCode = String(form.get("salesCode") || "").trim();
      if (!salesCode) {
        setError(t("Le code reçu de votre conseiller(ère) commercial(e) est obligatoire pour vous inscrire.", "The code from your advisor is required to sign up."));
        setLoading(false);
        return;
      }
      setSignupEmail(String(form.get("email") || "").trim());
      setSignupPhase("loading");
      const started = Date.now();
      const session = await register({
        prenom: String(form.get("prenom") || ""),
        nom: String(form.get("nom") || ""),
        email: String(form.get("email") || ""),
        dateNaissance: String(form.get("dateNaissance") || ""),
        phone: internationalPhone,
        password,
        passwordConfirm,
        salesCode
      });
      // Le cercle tourne au moins un instant, comme dans la vidéo, même si le serveur répond très vite.
      await new Promise((resolve) => window.setTimeout(resolve, Math.max(0, 700 - (Date.now() - started))));
      // Compte créé : coche verte dans les deux champs mot de passe, l'enveloppe part, le cercle devient vert,
      // puis la page de vérification de l'email s'ouvre.
      const id = Date.now();
      setSignupPw({ kind: "success", id });
      setSignupPw2({ kind: "success", id });
      setSignupPhase("sent");
      window.setTimeout(() => navigate(postLoginPath(session)), 2100);
    } catch (err) {
      setSignupPhase("idle");
      setError(err instanceof Error ? err.message : t("Une erreur est survenue.", "Something went wrong."));
      setLoading(false);
    }
  }

  return (
    <div className={cn("auth-switch-root")}>
      <span className="as-orb as-orb-1" />
      <span className="as-orb as-orb-2" />
      <span className="as-orb as-orb-3" />

      <a className={cn("as-back", isSignUp && "as-back-dark")} href={VITRINE_URL}>
        <ArrowLeft size={16} />
        <span className="relative inline-block">
          <LogoOrnament size={20} className="left-[-7px] top-[-12px]" />
          <img
            src={`${import.meta.env.BASE_URL}images/${isSignUp ? "logo-color.png" : "logo-blanc.png"}?v=2`}
            alt="SM Edu Travel"
          />
        </span>
      </a>

      <div className={cn("as-container", isSignUp && "as-sign-up-mode")}>
        <div className="as-forms-container">
          <div className="as-signin-signup">
            <form className="as-sign-in-form" onSubmit={onSignIn} noValidate>
              <p className="as-kicker">{t("Espace client", "Client area")}</p>
              <h2 className="as-title">{t("Connexion", "Log in")}</h2>
              {import.meta.env.DEV && (
                <p className="as-demo">
                  {t("Compte démo", "Demo account")} : {DEMO_ACCOUNT.email} / {DEMO_ACCOUNT.password}
                </p>
              )}
              <div className="as-input-field">
                <span className="as-icon"><Mail size={18} /></span>
                <input name="email" type="email" placeholder="Email" required autoComplete="email" />
              </div>
              <PasswordFloorField play={loginPw} name="password" placeholder={t("Mot de passe", "Password")} autoComplete="current-password" />
              <div className="as-forgot-row">
                <button
                  type="button"
                  className="as-forgot"
                  onClick={(event) => {
                    // L'email déjà saisi est repris sur la page suivante.
                    const typed = (event.currentTarget.form?.elements.namedItem("email") as HTMLInputElement | null)?.value || "";
                    navigate("/forgot-password", { state: { email: typed.trim() } });
                  }}
                >
                  {t("Mot de passe oublié ?", "Forgot password?")}
                </button>
              </div>
              {error && !isSignUp && <p className="as-error">{error}</p>}
              <button
                type="submit"
                className={cn("as-btn as-solid as-btn-with-scene", loginAnim !== "idle" && `as-anim-${loginAnim}`)}
                disabled={loading || loginAnim !== "idle"}
              >
                <span className={cn("as-btn-label", loginAnim !== "idle" && "as-btn-label-hidden")}>
                  {loading && !isSignUp ? "..." : t("Se connecter", "Log in")}
                </span>
                <span className="as-door-scene" aria-hidden="true">
                  <span className="as-walker">
                    <PersonStanding size={20} strokeWidth={2.25} />
                  </span>
                  <span className="as-door">
                    {loginAnim === "success" ? <DoorOpen size={22} strokeWidth={2} /> : <DoorClosed size={22} strokeWidth={2} />}
                  </span>
                  {loginAnim === "fail" && (
                    <span className="as-bouncer">
                      <UserX size={18} strokeWidth={2.25} />
                    </span>
                  )}
                </span>
              </button>
            </form>

            <form className="as-sign-up-form" onSubmit={onSignUp} noValidate>
              <p className="as-kicker">{t("Espace client", "Client area")}</p>
              <h2 className="as-title">{t("Inscription", "Sign up")}</h2>
              <div className="as-row-2">
                <div className="as-input-field">
                  <span className="as-icon"><User size={18} /></span>
                  <input name="prenom" type="text" placeholder={t("Prénom", "First name")} required autoComplete="given-name" />
                </div>
                <div className="as-input-field">
                  <span className="as-icon"><User size={18} /></span>
                  <input name="nom" type="text" placeholder={t("Nom", "Last name")} required autoComplete="family-name" />
                </div>
              </div>
              <div className="as-input-field">
                <span className="as-icon"><Mail size={18} /></span>
                <input name="email" type="email" placeholder="Email" required autoComplete="email" />
              </div>
              <PhoneField value={phone} onChange={setPhone} placeholder={t("Téléphone (WhatsApp)", "Phone (WhatsApp)")} />
              <div className="as-input-field">
                <span className="as-icon"><CalendarIcon size={18} /></span>
                <DatePickerField name="dateNaissance" required bare />
              </div>
              <PasswordFloorField play={signupPw} name="password" placeholder={t("Mot de passe", "Password")} autoComplete="new-password" minLength={8} />
              <PasswordFloorField play={signupPw2} name="passwordConfirm" placeholder={t("Confirmer le mot de passe", "Confirm password")} autoComplete="new-password" minLength={8} />

              {/* Le code envoyé par le conseiller(ère) commercial(e) est obligatoire : sans lui, pas d'inscription. */}
              <AdvisorCodeField initialCode={presetCode} />

              {error && isSignUp && <p className="as-error">{error}</p>}
              <SignupSubmit phase={signupPhase} email={signupEmail} />
            </form>
          </div>
        </div>

        <div className="as-panels-container">
          <div className="as-panel as-left-panel">
            <div className="as-content">
              <h3>{t("Nouveau ici ?", "New here?")}</h3>
              <p>{t("Rejoignez SM Edu Travel et démarrez votre projet d’études à l’étranger en quelques secondes.", "Join SM Edu Travel and start your study-abroad project in a few seconds.")}</p>
              <button type="button" className="as-btn as-transparent" onClick={() => { setError(""); setIsSignUp(true); }}>
                {t("S'inscrire", "Sign up")}
              </button>
            </div>
          </div>
          <div className="as-panel as-right-panel">
            <div className="as-content">
              <h3>{t("Déjà membre ?", "Already a member?")}</h3>
              <p>{t("Bon retour. Connectez-vous pour reprendre votre accompagnement SM Edu Travel.", "Welcome back. Log in to continue your SM Edu Travel support.")}</p>
              <button type="button" className="as-btn as-transparent" onClick={() => { setError(""); setIsSignUp(false); }}>
                {t("Connexion", "Log in")}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export const Component = AuthSwitch;
export default AuthSwitch;
