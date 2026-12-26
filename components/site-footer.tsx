import type { CSSProperties } from "react";
import footerLogo from "@/components/images/logo/sallstudio-claro.png?footer-logo";
import instagramLogo from "@/components/images/contatos/instagram.png?social-icon";
import whatsappLogo from "@/components/images/contatos/whatsapp.png?social-icon";
import { MediaImage } from "@/components/media-image";
import Link from "@/lib/navigation";
import { formatWhatsApp, safeInstagramUrl } from "@/lib/contact";
import { mediaUrl } from "@/lib/types";

export function SiteFooter({
  instagram = "",
  whatsapp = "",
  siteName,
  footerLogoId = null,
  footerLogoVisible = true,
  footerLogoSize = 100,
  footerLogoPositionX = 50,
  footerLogoPositionY = 50,
  footerLogoReady = true,
}: {
  instagram?: string;
  whatsapp?: string;
  siteName: string;
  footerLogoId?: string | null;
  footerLogoVisible?: boolean;
  footerLogoSize?: number;
  footerLogoPositionX?: number;
  footerLogoPositionY?: number;
  footerLogoReady?: boolean;
}) {
  const instagramHref = safeInstagramUrl(instagram);
  const instagramUser = instagramHref.match(/^https:\/\/(?:www\.)?instagram\.com\/([A-Za-z0-9._]{1,30})\/?(?:[?#].*)?$/i)?.[1];
  const whatsappLabel = formatWhatsApp(whatsapp);
  const customFooterLogo = footerLogoId ? mediaUrl(footerLogoId) : null;
  const showFooterLogo = footerLogoReady && (Boolean(customFooterLogo) || footerLogoVisible);
  const safeSize = Number.isFinite(footerLogoSize) ? Math.min(200, Math.max(10, footerLogoSize)) : 100;
  const safeX = Number.isFinite(footerLogoPositionX) ? Math.min(100, Math.max(0, footerLogoPositionX)) : 50;
  const safeY = Number.isFinite(footerLogoPositionY) ? Math.min(100, Math.max(0, footerLogoPositionY)) : 50;

  return (
    <footer className="site-footer">
      <div className="footer-top">
        <p className="footer-copyright">
          © {new Date().getFullYear()} {siteName}
        </p>
        <div className="footer-links">
          {instagramHref && (
            <a
              href={instagramHref}
              target="_blank"
              rel="noopener noreferrer"
              className="footer-link"
              aria-label={instagramUser ? `Instagram: @${instagramUser}` : "Instagram"}
            >
              <img
                src={instagramLogo.src}
                alt=""
                aria-hidden="true"
                width={19}
                height={19}
                decoding="async"
              />
              {instagramUser && <span>@{instagramUser}</span>}
            </a>
          )}
          <Link
            href="/contato"
            className="footer-link footer-whatsapp"
            aria-label={whatsappLabel ? `WhatsApp: ${whatsappLabel}` : undefined}
          >
            <img
              src={whatsappLogo.src}
              alt=""
              aria-hidden="true"
              width={19}
              height={19}
              decoding="async"
            />
            <span>{whatsappLabel || "WhatsApp"}</span>
          </Link>
        </div>
      </div>
      {showFooterLogo && (
        <Link
          href="/"
          className="footer-brand"
          aria-label={`${siteName} — página inicial`}
          style={
            {
              "--footer-logo-scale": safeSize / 100,
              "--footer-pos-x": `${safeX}%`,
              "--footer-pos-y": safeY,
            } as CSSProperties
          }
        >
          <span className="footer-brand-logo">
            {customFooterLogo ? (
              <MediaImage
                src={customFooterLogo}
                alt=""
                sizes="(max-width: 700px) 92vw, min(92vw, 1360px)"
                loading="lazy"
                showStatusText={false}
              />
            ) : (
              <img
                src={footerLogo.src}
                srcSet={footerLogo.srcSet}
                sizes="(max-width: 700px) 92vw, min(92vw, 1360px)"
                alt=""
                width={footerLogo.width}
                height={footerLogo.height}
                loading="lazy"
                decoding="async"
                className="footer-brand-default-image"
              />
            )}
          </span>
        </Link>
      )}
    </footer>
  );
}
