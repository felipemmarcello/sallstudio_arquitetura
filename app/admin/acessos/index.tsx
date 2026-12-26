import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api/http";
import { createPasswordSalt, derivePasswordKey, validPassword } from "@/lib/auth-password.mjs";
import { useAccess } from "../login/auth";
import { DeleteDialog } from "../projetos/delete-dialog";

type Account = { email: string; disabled: boolean };
const accessesEndpoint = "/admin/acessos";
const minPasswordLength = 8;

export async function loadAccesses() {
  return <Accesses initialAccounts={await api<Account[]>(accessesEndpoint)} />;
}

function Accesses({ initialAccounts }: { initialAccounts: Account[] }) {
  const { user } = useAccess();
  const [accounts, setAccounts] = useState(initialAccounts);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const passwordInput = useRef<HTMLInputElement>(null);

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const email = String(fields.get("email") || "");
    const password = String(fields.get("password") || "");

    setError("");
    setNotice("");
    if (!validPassword(password, minPasswordLength)) {
      passwordInput.current?.setCustomValidity(`Use uma senha com ${minPasswordLength} a 512 caracteres.`);
      passwordInput.current?.reportValidity();
      return;
    }

    setBusy(true);
    try {
      const salt = createPasswordSalt();
      const password_key = await derivePasswordKey(password, salt);
      const account = await api<Account>(accessesEndpoint, "POST", { email, salt, password_key });
      setAccounts((current) => [...current, account]);
      form.reset();
      setShowPassword(false);
      setNotice(`Conta criada para ${account.email}.`);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Não foi possível criar a conta.");
    } finally {
      setBusy(false);
    }
  }

  async function disableAccount(email: string) {
    setNotice("");
    const account = await api<Account>(accessesEndpoint, "PATCH", { email });
    setAccounts((current) => current.map((item) => item.email === email ? account : item));
    setNotice(`Acesso desativado para ${email}.`);
  }

  return (
    <div className="accesses-page">
      <header className="admin-page-heading">
        <h1>Acessos</h1>
      </header>
      <div className="accesses-layout">
        <form className="editor-form editor-section" method="post" action="/api/admin/acessos"
          aria-labelledby="create-account-heading" onSubmit={createAccount}>
          <h2 id="create-account-heading">Criar conta</h2>
          <div>
            <label htmlFor="access-email">E-mail</label>
            <Input id="access-email" name="email" type="email" autoComplete="section-new-account username"
              spellCheck={false} maxLength={254} required disabled={busy} />
          </div>
          <div>
            <label htmlFor="access-password">Senha</label>
            <div className="accesses-password">
              <Input ref={passwordInput} id="access-password" name="password" type={showPassword ? "text" : "password"}
                autoComplete="section-new-account new-password" autoCapitalize="none" autoCorrect="off" spellCheck={false}
                minLength={minPasswordLength} maxLength={512} aria-describedby="access-password-help" required disabled={busy}
                onInput={(event) => event.currentTarget.setCustomValidity("")} />
              <Button type="button" variant="outline" aria-controls="access-password" aria-pressed={showPassword}
                onClick={() => setShowPassword(!showPassword)}>Mostrar senha</Button>
            </div>
            <p id="access-password-help" className="field-help">Use pelo menos {minPasswordLength} caracteres.</p>
          </div>
          <div>
            <Button type="submit" className="solid-button" disabled={busy}>
              {busy ? "Criando conta…" : "Criar conta"}
            </Button>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
        </form>
        <section className="editor-section" aria-labelledby="accounts-heading">
          <h2 id="accounts-heading">Contas cadastradas</h2>
          {notice && <p className="form-notice" role="status">{notice}</p>}
          <ul className="accesses-list" role="list">
            {accounts.map(({ email, disabled }) => (
              <li key={email}>
                {email}
                <span className="field-help">
                  {email === user?.email ? "Administrador geral" : disabled ? "Acesso desativado" : "Administrador"}
                </span>
                {email !== user?.email && !disabled && (
                  <DeleteDialog
                    label="Desativar acesso"
                    accessibleLabel={`Desativar acesso de ${email}`}
                    description={`${email} perderá o acesso ao painel e terá as sessões encerradas.`}
                    confirmLabel="Confirmar desativação"
                    busyLabel="Desativando…"
                    onConfirm={() => disableAccount(email)}
                  />
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
