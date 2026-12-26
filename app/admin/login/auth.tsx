import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { api } from "@/lib/api/http";
import { isLocalPreview } from "@/lib/site-mode";

export type User = { email: string; can_manage_access: boolean };
type Access = { ready: boolean; user: User | null };
const initial: Access = { ready: false, user: null };
const Context = createContext<Access & { setUser: (user: User | null) => void }>({ ...initial, setUser: () => {} });

export function AuthProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const admin = !isLocalPreview && /^\/admin(?:\/|$)/.test(pathname);
  const [access, setAccess] = useState(initial);
  useEffect(() => {
    if (!admin) return;
    let active = true;
    const expire = () => setAccess({ ready: true, user: null });
    window.addEventListener("sall:session-expired", expire);
    api<User>("/admin/session")
      .then((user) => { if (active) setAccess({ ready: true, user }); })
      .catch(() => { if (active) setAccess({ ready: true, user: null }); });
    return () => {
      active = false;
      window.removeEventListener("sall:session-expired", expire);
      setAccess(initial);
    };
  }, [admin]);
  return <Context.Provider value={{ ...access, setUser: (user) => setAccess({ ready: true, user }) }}>{children}</Context.Provider>;
}
export function useAccess() { return useContext(Context); }
export function RequireAdministrator({ children }: { children: ReactNode }) {
  const access = useAccess();
  if (!access.ready) return <main className="message-page" role="status">Verificando acesso…</main>;
  if (!access.user) return <Navigate to="/admin/login" replace />;
  return children;
}
