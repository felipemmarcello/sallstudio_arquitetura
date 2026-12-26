import { MediaImage } from "@/components/media-image";
import { getSettings } from "@/lib/api/data";
import { architectDescriptions, defaultAboutText } from "@/lib/site-copy";
import { architects, mediaUrl, siteImageFields } from "@/lib/types";

export default async function About() {
  const settings = await getSettings();

  return (
    <main id="conteudo" className="page-main about-page">
      <div className="about-hero">
        <header className="about-intro">
          <div className="about-intro-title">
            <h1>Quem somos<span className="title-dot">.</span></h1>
          </div>
          <section className="about-story" aria-label="Sobre o escritório">
            {settings.about_text ? (
              <p className="preserve-lines">{settings.about_text}</p>
            ) : (
              <p>{defaultAboutText(settings.site_name)}</p>
            )}
          </section>
        </header>
      </div>

      <section className="about-people" aria-label="Arquitetos">
        <div className="about-profiles">
          {architects.map((architect) => {
            const imageId = settings[siteImageFields[architect.kind]];
            const name = settings[architect.nameKey];
            return (
              <article className="about-profile" key={architect.kind}>
                {imageId && (
                  <MediaImage src={mediaUrl(imageId)} alt={`Foto de ${name}, ${architect.role.toLowerCase()} de ${settings.site_name}`} width={800} height={1000} loading="lazy" sizes="(max-width: 700px) 88vw, 42vw" />
                )}
                <div className="about-profile-caption">
                  <div>
                    <h3>{name}</h3>
                    <p>{architect.role}</p>
                    <p className="about-profile-description">
                      {architectDescriptions[architect.kind]}
                    </p>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

    </main>
  );
}
