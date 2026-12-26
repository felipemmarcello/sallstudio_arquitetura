import { useRef, useState, type FormEvent } from "react";
import { LockKeyhole } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { api, ApiError } from "@/lib/api/http";
import { derivePasswordKey } from "@/lib/auth-password.mjs";
import {
  clearRememberedLogin,
  decryptRememberedPasswordKey,
  loadRememberedLogin,
  normalizeRememberedEmail,
  saveRememberedLogin,
  type RememberedLogin,
} from "@/lib/remembered-login.mjs";
import { defaultSiteOrigin, isLocalPreview } from "@/lib/site-mode";
import { useAccess, type User } from "./auth";
import { TurnstileChallenge } from "./turnstile-challenge";

export async function loadLogin() {
  if (isLocalPreview) return <AuthForm emailOnly={false} initialRemembered={null} />;
  const [{ email_only }, remembered] = await Promise.all([
    api<{ email_only: boolean }>("/admin/login"),
    loadRememberedLogin(),
  ]);
  return <AuthForm emailOnly={email_only} initialRemembered={remembered} />;
}

function AuthForm({
  emailOnly,
  initialRemembered,
}: {
  emailOnly: boolean;
  initialRemembered: RememberedLogin | null;
}) {
  const { setUser } = useAccess();
  const [remembered, setRemembered] = useState<RememberedLogin | null>(initialRemembered);
  const [email, setEmail] = useState(initialRemembered?.email ?? "");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(Boolean(initialRemembered));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [siteKey, setSiteKey] = useState("");
  const [token, setToken] = useState("");
  const [challengeAttempt, setChallengeAttempt] = useState(0);
  const passwordInput = useRef<HTMLInputElement>(null);

  const normalizedEmail = normalizeRememberedEmail(email);
  const matchesSavedEmail = Boolean(remembered && normalizedEmail === remembered.email);
  const usingSavedPassword = Boolean(
    !emailOnly && matchesSavedEmail && remembered?.hasPassword && password.length === 0,
  );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || isLocalPreview || (siteKey && !token)) return;
    const fields = new FormData(event.currentTarget);
    const submittedEmail = String(fields.get("email") || "").trim();
    const typedPassword = String(fields.get("password") || "");
    const usedSavedCredential = !emailOnly && typedPassword.length === 0 && usingSavedPassword;

    setBusy(true);
    setError("");
    try {
      let passwordKey: string | undefined;
      let credentials: { email: string; password_key?: string; turnstile_token?: string } = { email: submittedEmail };
      if (!emailOnly) {
        if (usedSavedCredential) {
          const decrypted = await decryptRememberedPasswordKey(submittedEmail);
          if (!decrypted) {
            setRemembered(null);
            setError("O salvamento de 15 dias expirou ou ficou indisponível. Digite sua senha novamente.");
            requestAnimationFrame(() => passwordInput.current?.focus());
            return;
          }
          passwordKey = decrypted;
        } else {
          if (!typedPassword) {
            setError("Informe sua senha para entrar.");
            requestAnimationFrame(() => passwordInput.current?.focus());
            return;
          }
          const { salt } = await api<{ salt: string }>("/admin/login/salt", "POST", { email: submittedEmail });
          passwordKey = await derivePasswordKey(typedPassword, salt);
        }
        credentials = { email: submittedEmail, password_key: passwordKey, turnstile_token: token || undefined };
      }
      const user = await api<User>("/admin/login", "POST", credentials);
      if (!remember) {
        await clearRememberedLogin();
      } else if (!usedSavedCredential && (!emailOnly || !matchesSavedEmail)) {
        await saveRememberedLogin({
          email: user.email,
          passwordKey: emailOnly ? undefined : passwordKey,
        });
      }
      setUser(user);
    } catch (error) {
      if (error instanceof ApiError && error.turnstileSiteKey) {
        setSiteKey(error.turnstileSiteKey);
      }
      if (siteKey) {
        setToken("");
        setChallengeAttempt((attempt) => attempt + 1);
      }
      if (usedSavedCredential && error instanceof ApiError && error.status === 401) {
        await clearRememberedLogin();
        setRemembered(null);
        setError("A senha salva não foi aceita. Digite sua senha novamente.");
        requestAnimationFrame(() => passwordInput.current?.focus());
      } else {
        setError(error instanceof Error ? error.message : "Não foi possível acessar.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main id="conteudo" className="auth-main">
      <div className="auth-card">
        <span className="auth-symbol" aria-hidden="true"><LockKeyhole size={23} /></span>
        <span className="eyebrow">ÁREA ADMINISTRATIVA</span>
        <h1>Bem-vindo ao studio.</h1>
        {isLocalPreview ? (
          <p className="form-notice">Modo de consulta. <a href={new URL("/admin/login", import.meta.env.VITE_SITE_URL || defaultSiteOrigin).href}>Abra o painel no site publicado</a> para fazer alterações.</p>
        ) : <p>Entre para cuidar dos projetos e do conteúdo do site.</p>}
        <form method="post" action="/api/admin/login" onSubmit={submit} className="editor-form">
          <div className="auth-field">
            <label htmlFor="admin-email">E-mail</label>
            <Input
              id="admin-email"
              name="email"
              type="email"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              enterKeyHint={emailOnly ? "go" : "next"}
              spellCheck={false}
              maxLength={254}
              required
              disabled={isLocalPreview}
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                if (error) setError("");
              }}
            />
          </div>
          {!emailOnly && (
            <div className="auth-field">
              <label htmlFor="admin-password">Senha</label>
              <Input
                ref={passwordInput}
                id="admin-password"
                name="password"
                type="password"
                autoComplete="current-password"
                enterKeyHint="done"
                maxLength={512}
                required={!usingSavedPassword}
                disabled={isLocalPreview}
                value={password}
                placeholder={usingSavedPassword ? "••••••••••••" : undefined}
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (error) setError("");
                }}
              />
            </div>
          )}
          <div className="auth-remember">
            <div className="auth-remember-control">
              <input
                id="admin-remember"
                name="remember"
                type="checkbox"
                checked={remember}
                disabled={busy || isLocalPreview}
                onChange={(event) => {
                  setRemember(event.target.checked);
                  if (error) setError("");
                }}
              />
              <label htmlFor="admin-remember">
                {emailOnly ? "Lembrar login" : "Lembrar login e senha"}
              </label>
            </div>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          {siteKey && <TurnstileChallenge key={challengeAttempt} siteKey={siteKey} onToken={setToken} />}
          <Button className="solid-button" type="submit" disabled={busy || isLocalPreview || Boolean(siteKey && !token)}>
            {busy ? "Aguarde…" : "Entrar"}
          </Button>
        </form>
        <p className="auth-small">Acesso exclusivo aos responsáveis pelo escritório.</p>
      </div>
    </main>
  );
}
