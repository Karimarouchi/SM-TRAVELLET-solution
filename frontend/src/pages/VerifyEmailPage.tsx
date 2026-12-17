import { getSession, resendVerificationEmail, verifyEmailCode, postLoginPath, logout } from "@/lib/auth";
import { useLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import OtpCodeInput, { type OtpStatus } from "@/components/ui/otp-code-input";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Plane, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

const CODE_LENGTH = 8;
const ease = [0.23, 1, 0.32, 1] as const;

// Page « Vérifiez votre adresse email », juste après l'inscription.
// Le moment de la page : l'enveloppe du code, dessinée en code (timbre, cachet de Tunis, adresse de l'étudiant),
// arrivée par le même chemin que l'enveloppe partie du bouton S'inscrire. Le reste reste calme et neutre.
export default function VerifyEmailPage() {
  const { t, lang } = useLanguage();
  const navigate = useNavigate();
  const reduced = Boolean(useReducedMotion());
  const session = getSession();
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<OtpStatus>("idle");
  const [message, setMessage] = useState("");
  const [resent, setResent] = useState(false);
  const [resending, setResending] = useState(false);
  const submitted = useRef("");

  useEffect(() => {
    if (!session?.user) {
      navigate("/login", { replace: true });
      return;
    }
    if (session.user.emailVerified !== false) {
      navigate(postLoginPath(session), { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Les 8 chiffres saisis : vérification automatique, comme dans la vidéo.
  useEffect(() => {
    if (code.length !== CODE_LENGTH || status === "checking" || status === "ok" || submitted.current === code) return;
    submitted.current = code;
    setStatus("checking");
    setMessage("");
    (async () => {
      try {
        const updated = await verifyEmailCode(code);
        setStatus("ok");
        window.setTimeout(() => navigate(postLoginPath(updated), { replace: true }), reduced ? 600 : 1500);
      } catch (err) {
        setStatus("error");
        setMessage((err instanceof Error ? err.message : t("Code incorrect, réessayez", "Incorrect code, try again")).replace(/\.$/, ""));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  if (!session?.user) return null;
  const email = session.user.email;

  const onCodeChange = (next: string) => {
    if (status === "error") {
      setStatus("idle");
      setMessage("");
    }
    submitted.current = "";
    setCode(next);
  };

  const handleResend = async () => {
    setResending(true);
    setResent(false);
    try {
      await resendVerificationEmail();
      setResent(true);
      setCode("");
      setStatus("idle");
      setMessage("");
      window.setTimeout(() => setResent(false), 6000);
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : t("Échec de l'envoi.", "Sending failed."));
    } finally {
      setResending(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  const statusLine =
    status === "checking"
      ? { tone: "muted", text: t("Vérification du code…", "Checking the code…") }
      : status === "ok"
        ? { tone: "ok", text: t("Adresse email vérifiée", "Email address verified") }
        : status === "error"
          ? { tone: "error", text: message || t("Code incorrect, réessayez", "Incorrect code, try again") }
          : { tone: "muted", text: t(`Saisissez les ${CODE_LENGTH} chiffres du code`, `Enter the ${CODE_LENGTH}-digit code`) };

  const today = new Date().toLocaleDateString(lang === "en" ? "en-GB" : "fr-FR", { day: "2-digit", month: "short", year: "numeric" });

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f6f5f8] px-4 py-8 sm:py-12">
      <motion.div
        initial={reduced ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease }}
        className="grid w-full max-w-[920px] overflow-hidden rounded-2xl border border-[#0f172a]/[.08] bg-white md:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]"
      >
        {/* Le moment : l'enveloppe du code. */}
        <section className="relative flex items-center justify-center bg-brand-dark px-6 py-10 md:py-16" aria-hidden>
          <Envelope email={email} date={today} verified={status === "ok"} reduced={reduced} />
        </section>

        <section className="px-6 py-8 sm:px-10 sm:py-12">
          <img src={`${import.meta.env.BASE_URL}images/logo-color.png?v=2`} alt="SM Edu Travel" className="h-7 w-auto" />
          <h1 className="mt-8 font-voyage text-3xl font-medium leading-tight text-dark sm:text-[2.1rem]">
            {t("Vérifiez votre adresse email", "Verify your email address")}
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed text-mid">
            {t("Nous avons envoyé un code à 8 chiffres à", "We sent an 8-digit code to")}{" "}
            <span className="font-semibold text-dark">{email}</span>.{" "}
            {t("Saisissez-le pour activer votre compte.", "Enter it to activate your account.")}
          </p>

          <div className="mt-8">
            <OtpCodeInput
              length={CODE_LENGTH}
              group={4}
              value={code}
              status={status}
              onChange={onCodeChange}
              label={t(`Code de vérification à ${CODE_LENGTH} chiffres`, `${CODE_LENGTH}-digit verification code`)}
              describedBy="verify-status"
            />
          </div>

          <p id="verify-status" role="status" aria-live="polite" className="mt-4 flex min-h-[1.25rem] items-center justify-center gap-2 text-sm font-medium">
            <span
              className={cn(
                "h-1.5 w-1.5 shrink-0 rounded-full transition-colors duration-200",
                statusLine.tone === "ok" ? "bg-[#16a34a]" : statusLine.tone === "error" ? "bg-[#dc2626]" : "bg-[#a1a1aa]"
              )}
              aria-hidden
            />
            <span className={statusLine.tone === "ok" ? "text-[#15803d]" : statusLine.tone === "error" ? "text-[#dc2626]" : "text-muted"}>{statusLine.text}</span>
          </p>
          <p className="mt-2 text-center text-xs text-muted">{t("Astuce : collez le code, toutes les cases se remplissent", "Tip: paste the code to fill every box at once")}</p>

          <div className="mt-8 border-t border-[#0f172a]/[.08] pt-5 text-sm text-mid">
            <p>
              {t("Rien reçu ? Regardez aussi dans les courriers indésirables, ou", "Nothing received? Check your spam folder too, or")}{" "}
              <button
                type="button"
                onClick={handleResend}
                disabled={resending || status === "ok"}
                className="inline-flex items-center gap-1 font-semibold text-brand underline-offset-4 transition-colors hover:text-brand-dark hover:underline disabled:opacity-50"
              >
                {resending && <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden />}
                {t("renvoyez le code", "resend the code")}
              </button>
            </p>
            <AnimatePresence>
              {resent && (
                <motion.p key="resent" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="mt-2 font-medium text-[#15803d]">
                  {t(`Nouveau code envoyé à ${email}`, `New code sent to ${email}`)}
                </motion.p>
              )}
            </AnimatePresence>
            <button type="button" onClick={handleLogout} className="mt-4 text-xs text-muted underline-offset-4 transition-colors hover:text-dark hover:underline">
              {t("Se déconnecter", "Log out")}
            </button>
          </div>
        </section>
      </motion.div>
    </main>
  );
}

// Enveloppe dessinée en code : dos, lettre qui sort avec le code masqué, poche avant avec l'adresse,
// timbre et cachet de la poste. Au bon code, un tampon vert « Vérifié » vient marquer la lettre.
function Envelope({ email, date, verified, reduced }: { email: string; date: string; verified: boolean; reduced: boolean }) {
  const { t } = useLanguage();
  return (
    <motion.div
      className="relative h-[188px] w-[288px] sm:h-[204px] sm:w-[312px]"
      initial={reduced ? false : { x: 70, y: -60, rotate: 9, opacity: 0 }}
      animate={{ x: 0, y: 0, rotate: -3, opacity: 1 }}
      transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1], delay: 0.1 }}
    >
      {/* Dos de l'enveloppe. */}
      <div className="absolute inset-x-0 bottom-0 top-8 rounded-lg bg-[#e9e2d6]" />

      {/* La lettre, qui sort de l'enveloppe. */}
      <motion.div
        className="absolute inset-x-4 top-8 h-[150px] rounded-md bg-white px-4 py-3 shadow-[0_1px_0_rgba(15,23,42,.06)]"
        initial={reduced ? false : { y: 24 }}
        animate={{ y: -44 }}
        transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1], delay: 0.75 }}
      >
        <p className="text-[11px] font-medium text-muted">SM Edu Travel</p>
        <p className="mt-1 text-[13px] font-semibold text-dark">{t("Votre code de vérification", "Your verification code")}</p>
        <p className="mt-2 font-mono text-[15px] tracking-[0.18em] text-dark/70">•••• ••••</p>
        <AnimatePresence>
          {verified && (
            <motion.span
              key="stamp"
              className="absolute right-3 top-3 rotate-[-8deg] rounded-md border-2 border-[#16a34a] px-2 py-0.5 text-[11px] font-bold text-[#16a34a]"
              initial={reduced ? { opacity: 0 } : { scale: 1.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={reduced ? { duration: 0.2 } : { type: "spring", stiffness: 520, damping: 22, delay: 0.55 }}
            >
              {t("Vérifié", "Verified")}
            </motion.span>
          )}
        </AnimatePresence>
      </motion.div>

      {/* Poche avant, avec ses plis. */}
      <div className="absolute inset-x-0 bottom-0 h-[124px] overflow-hidden rounded-b-lg rounded-t-[4px] bg-[#fbf8f3]">
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 312 124" preserveAspectRatio="none" aria-hidden>
          <path d="M0 0 L156 70 L312 0" fill="none" stroke="#e3dccf" strokeWidth="1.5" />
          <path d="M0 124 L118 52 M312 124 L194 52" fill="none" stroke="#ece6db" strokeWidth="1.5" />
        </svg>
        <div className="absolute bottom-4 left-5 right-24">
          <p className="text-[10px] font-medium text-[#8a847a]">{t("Destinataire", "To")}</p>
          <p className="truncate font-mono text-[12px] text-[#1f1b16]">{email}</p>
        </div>
        {/* Timbre et cachet de la poste. */}
        <div className="absolute right-4 top-4 flex h-12 w-10 items-center justify-center rounded-[3px] border-2 border-dashed border-[#c4b5fd] bg-[#f5f3ff]">
          <Plane className="h-4 w-4 -rotate-12 text-brand" strokeWidth={1.8} />
        </div>
        <div className="absolute right-9 top-10 flex h-14 w-14 rotate-[-14deg] flex-col items-center justify-center rounded-full border border-brand-dark/35 text-center leading-none text-brand-dark/55">
          <span className="text-[8px] font-semibold">TUNIS</span>
          <span className="mt-0.5 text-[7px]">{date}</span>
        </div>
      </div>
    </motion.div>
  );
}
