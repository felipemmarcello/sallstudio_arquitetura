export const siteCopy = {
  site_name: "Sall Studio",
  guilherme_name: "Guilherme Marcello",
  anna_name: "Anna Beatriz",
  hero_title: "",
  hero_description: "",
  intro_title: "",
  intro_text: "",
  about_text: "",
} as const;

export function defaultAboutText(siteName: string) {
  return `O ${siteName} nasce do encontro de diferentes olhares e do desejo de criar espaços que façam sentido para quem vive neles. Cada projeto começa com uma conversa e ganha forma a partir das histórias, necessidades e sonhos de cada pessoa. Acreditamos em uma arquitetura sensível aos detalhes, que une beleza, conforto e funcionalidade para fazer parte da vida de maneira natural.`;
}

export const architectDescriptions = {
  portrait_guilherme:
    "Guilherme acredita na arquitetura como uma forma de transformar ideias em espaços acolhedores. Seu olhar para os detalhes e para as necessidades de cada projeto contribui para criar ambientes pensados para a vida cotidiana.",
  portrait_anna:
    "Anna Beatriz enxerga em cada projeto uma oportunidade de traduzir histórias em espaços. Seu olhar atento às pessoas, aos materiais e às sensações busca criar ambientes que acolhem e inspiram.",
} as const;


