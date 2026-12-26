import { Input } from "@/components/ui/input";
import { formatWhatsApp } from "@/lib/contact";
import type { SiteSettings } from "@/lib/types";

export function ContactsTab({ settings, update, hidden }: {
  settings: SiteSettings;
  update: <K extends keyof SiteSettings>(key: K, value: SiteSettings[K]) => void;
  hidden: boolean;
}) {
  return (
    <section className="settings-tab-panel editor-section" role="tabpanel"
      id="settings-panel-contatos" aria-labelledby="settings-tab-contatos" hidden={hidden}>
      <h2>Canais de contato</h2>
      <p className="field-help">Deixe um campo vazio para desativar esse canal no site.</p>
      <label>
        WhatsApp
        <Input type="tel" value={formatWhatsApp(settings.whatsapp)} maxLength={30}
          placeholder="+55 (11) 99999-0000"
          onChange={(event) => update("whatsapp", event.target.value.replace(/\D/g, ""))} />
        <span className="field-help">Informe o código do país, DDD e número. Exemplo: +55 (11) 99999-0000.</span>
      </label>
      <label>
        Instagram do escritório
        <Input type="url" value={settings.instagram} maxLength={500}
          placeholder="https://www.instagram.com/seu_perfil/"
          onChange={(event) => update("instagram", event.target.value)} />
      </label>
      <label>
        E-mail do escritório
        <Input type="email" autoComplete="email" value={settings.email} maxLength={254}
          placeholder="contato@exemplo.com"
          onChange={(event) => update("email", event.target.value)} />
      </label>
      <div className="form-row">
        <label>
          Facebook do escritório
          <Input type="url" value={settings.facebook} maxLength={500}
            placeholder="https://www.facebook.com/sua_pagina"
            onChange={(event) => update("facebook", event.target.value)} />
        </label>
        <label>
          Nome da página no Facebook
          <Input value={settings.facebook_name} maxLength={150}
            placeholder="Nome da página"
            onChange={(event) => update("facebook_name", event.target.value)} />
        </label>
      </div>
      <p className="field-help">Clique em Salvar alterações para atualizar os contatos no site.</p>
    </section>
  );
}
