import Link from "@/lib/navigation";
import { usePathname } from "@/lib/navigation";
import { useNavigate } from "react-router-dom";
import { FolderOpen, Settings, LogOut, ArrowUpRight, KeyRound } from "lucide-react";
import type { User } from "@/app/admin/login/auth";
import { isLocalPreview } from "@/lib/site-mode";

export function AdminNav({ user }: { user: User | null }) {
  const pathname = usePathname();
  const navigate = useNavigate();
  return (
    <div className="admin-nav">
      <nav aria-label="Administração">
        <Link
          href="/admin"
          aria-current={
            pathname === "/admin" || pathname.startsWith("/admin/projetos")
              ? "page"
              : undefined
          }
        >
          <FolderOpen size={18} aria-hidden="true" />
          Projetos
        </Link>
        <Link
          href="/admin/configuracoes"
          aria-current={
            pathname === "/admin/configuracoes" ? "page" : undefined
          }
        >
          <Settings size={18} aria-hidden="true" />
          Dados do site
        </Link>
        {user?.can_manage_access && (
          <Link href="/admin/acessos" aria-current={pathname === "/admin/acessos" ? "page" : undefined}>
            <KeyRound size={18} aria-hidden="true" />
            Acessos
          </Link>
        )}
        <Link href="/" target="_blank" rel="noopener noreferrer">
          Ver site
          <ArrowUpRight size={17} aria-hidden="true" />
        </Link>
      </nav>
      {!isLocalPreview && <div>
        <span>{user?.email}</span>
        <button
          type="button"
          onClick={() => navigate("/admin/login", { replace: true, state: { logout: true } })}
          className="icon-button"
          aria-label="Sair do painel"
        >
          <LogOut size={18} aria-hidden="true" />
        </button>
      </div>}
    </div>
  );
}
