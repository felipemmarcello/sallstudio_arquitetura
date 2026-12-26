import { getSettings } from "@/lib/api/data";
import {
  formatWhatsApp,
  safeEmail,
  safeFacebookUrl,
  safeInstagramUrl,
  safeMailtoUrl,
  whatsappUrl,
} from "@/lib/contact";
import instagramLogo from "@/components/images/contatos/instagram.png?social-icon";
import whatsappLogo from "@/components/images/contatos/whatsapp.png?social-icon";
import { Mail } from "lucide-react";

export default async function Contact() {
  const settings = await getSettings();
  const whatsappHref = whatsappUrl(settings.whatsapp);
  const whatsappLabel = formatWhatsApp(settings.whatsapp) || "WhatsApp";
  const instagramHref = safeInstagramUrl(settings.instagram);
  const facebookHref = safeFacebookUrl(settings.facebook);
  const emailAddress = safeEmail(settings.email);
  const mailtoHref = safeMailtoUrl(settings.email, "Envio de projeto");
  const instagramUser = instagramHref.match(/^https:\/\/(?:www\.)?instagram\.com\/([A-Za-z0-9._]{1,30})\/?(?:[?#].*)?$/i)?.[1];
  const hasSocialChannels = Boolean(whatsappHref || instagramHref || facebookHref);
  const hasEmail = Boolean(mailtoHref && emailAddress);
  const hasChannels = hasSocialChannels || hasEmail;
  const EmailHeading = hasSocialChannels ? "h2" : "h1";

  return (
    <main id="conteudo" className="page-main contact-page">
      <div className="contact-content">
        {hasChannels ? (
          <div className={hasSocialChannels && hasEmail ? "contact-columns" : "contact-columns contact-columns-single"}>
            {hasSocialChannels && (
              <div className="contact-section">
                <h1 className="contact-title">
                  Contato<span className="title-dot">.</span>
                </h1>
                <ul className="contact-channels" role="list">
                  {whatsappHref && (
                    <li>
                      <a
                        href={whatsappHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="contact-channel-link"
                        aria-label={`WhatsApp: ${whatsappLabel}`}
                      >
                        <img
                          src={whatsappLogo.src}
                          alt=""
                          aria-hidden="true"
                          width={22}
                          height={22}
                          decoding="async"
                        />
                        <span>{whatsappLabel}</span>
                      </a>
                    </li>
                  )}
                  {instagramHref && (
                    <li>
                      <a
                        href={instagramHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="contact-channel-link"
                        aria-label={instagramUser ? `Instagram: @${instagramUser}` : "Instagram"}
                      >
                        <img
                          src={instagramLogo.src}
                          alt=""
                          aria-hidden="true"
                          width={22}
                          height={22}
                          decoding="async"
                        />
                        <span>{instagramUser ? `@${instagramUser}` : "Instagram"}</span>
                      </a>
                    </li>
                  )}
                  {facebookHref && (
                    <li>
                      <a
                        href={facebookHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="contact-channel-link"
                        aria-label={settings.facebook_name ? `Facebook: ${settings.facebook_name}` : "Facebook"}
                      >
                        <svg className="facebook-icon" width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                          <path d="M13.5 21v-8h2.7l.4-3h-3.1V8.1c0-.9.3-1.5 1.6-1.5h1.7V3.9c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.4-4 4V10H7.7v3h2.7v8h3.1Z" />
                        </svg>
                        <span>{settings.facebook_name || "Facebook"}</span>
                      </a>
                    </li>
                  )}
                </ul>
              </div>
            )}
            {hasEmail && (
              <div className="contact-section">
                <EmailHeading className="contact-title">
                  Envio de projetos<span className="title-dot">.</span>
                </EmailHeading>
                <a
                  href={mailtoHref}
                  className="contact-channel-link"
                  aria-label={`Envio de projetos por e-mail: ${emailAddress}`}
                >
                  <Mail size={22} aria-hidden="true" />
                  <span>{emailAddress}</span>
                </a>
              </div>
            )}
          </div>
        ) : (
          <div className="contact-section">
            <h1 className="contact-title">
              Contato<span className="title-dot">.</span>
            </h1>
            <p className="contact-empty">Nenhum canal de contato disponível no momento.</p>
          </div>
        )}
      </div>
    </main>
  );
}
