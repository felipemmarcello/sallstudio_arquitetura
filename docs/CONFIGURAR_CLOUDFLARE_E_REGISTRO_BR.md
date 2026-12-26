# Publicar na Cloudflare e conectar um domínio Registro.br

## Publicar primeiro em workers.dev

O endereço de produção é `https://arquitetura.sallstudio.workers.dev`. A Cloudflare fornece esse endereço e o certificado HTTPS. O projeto usa **Workers Free**, D1 e um bucket privado na classe **R2 Standard**. Faça os testes em localhost seguindo o [README](../README.md). [workers.dev](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/)

### Preparar a conta e os recursos

1. Entre no dashboard Cloudflare da conta que hospeda o site. Em **Workers & Pages**, confira o subdomínio `workers.dev`. Em **R2 object storage**, confira a classe **Standard** do bucket.
2. Na raiz do repositório, autentique o Wrangler e confirme a conta. Se estiver configurando o projeto em uma conta nova, crie o banco e o bucket abaixo. Consulte os recursos existentes com `npx wrangler d1 list` e `npx wrangler r2 bucket list`.
3. Em `wrangler.jsonc`, confira o UUID do banco no binding `DB` e o nome do bucket no binding `MEDIA` do ambiente `producao`. O binding `ASSETS` aponta para o build `dist/`.

```powershell
npx wrangler login
npx wrangler whoami
npx wrangler d1 create sallstudio-producao
npx wrangler r2 bucket create sallstudio-producao-media --storage-class Standard
```

Na aba **Settings** do bucket, deixe **Public Development URL** desativado e a lista de domínios de acesso público vazia. O Worker servirá as fotos pelo próprio hostname. [D1](https://developers.cloudflare.com/d1/get-started/) · [R2](https://developers.cloudflare.com/r2/api/workers/workers-api-usage/) · [Wrangler](https://developers.cloudflare.com/workers/wrangler/configuration/)

### Cadastrar ou trocar a senha do administrador geral

O painel usa e-mail e senha. Em produção, o e-mail do administrador geral fica guardado como segredo do Worker (`ADMIN_EMAIL`) para não ficar exposto no repositório:

```powershell
npx wrangler secret put ADMIN_EMAIL --env producao
```

Com o Wrangler autenticado, o segredo configurado e as migrações D1 aplicadas, execute na raiz do projeto:

```powershell
npm run admin:senha -- --remote
```

Informe o e-mail do administrador geral (ou defina `$env:ADMIN_EMAIL` antes de rodar o comando) e digite a nova senha de pelo menos 15 caracteres duas vezes. O terminal oculta a senha digitada. O comando grava o verificador no D1 e revoga sessões anteriores. Entre pelo [login do painel](https://arquitetura.sallstudio.workers.dev/admin/login).

A conta configurada em `ADMIN_EMAIL` é o administrador geral em produção e pode criar ou desativar outras contas na aba **Acessos**. Cada pessoa entra com seu próprio e-mail e senha. O D1 guarda o e-mail, um salt e um verificador derivado via PBKDF2. As credenciais ficam protegidas pela [criptografia em repouso do D1](https://developers.cloudflare.com/d1/reference/data-security/).

### Publicar e conferir

Antes de publicar, rode `npm run db:migrate:local` e siga os [testes em localhost](../README.md#verificar-e-testar) para verificar o painel, os uploads, a publicação e a visibilidade das fotos. Depois configure a origem HTTPS de produção e publique.

```powershell
$env:VITE_SITE_URL = 'https://arquitetura.sallstudio.workers.dev'
npm run check
npx wrangler d1 migrations apply DB --env producao --remote
npx wrangler deploy --env producao
```

Confirme que o site publicado está acessível, que o painel exibe a tela de e-mail e senha e que `/robots.txt` e `/sitemap.xml` apontam para a origem de produção. Acompanhe erros em **Workers & Pages → Worker → Observability**.

### Acompanhar o consumo

Em **Workers & Pages**, acompanhe requisições e CPU do Worker. Confira uso de linhas no D1 e armazenamento e operações no R2. O Workers Free inclui 100 mil requisições dinâmicas diárias e 10 ms de CPU por chamada. O R2 Standard inclui mensalmente 10 GB-mês, 1 milhão de operações classe A e 10 milhões classe B. A ativação do R2 pode exigir perfil de cobrança, com cobrança de uso acima da franquia. Originais e variantes ocupam armazenamento na mesma conta. [Workers](https://developers.cloudflare.com/workers/platform/pricing/) · [D1](https://developers.cloudflare.com/d1/platform/pricing/) · [R2](https://developers.cloudflare.com/r2/pricing/)

## Quando houver um domínio no Registro.br

Use os passos abaixo depois que o domínio estiver registrado. O exemplo usa `seudominio.com.br`. Vincule o domínio ao Worker de produção existente para manter o catálogo já cadastrado no D1 e no R2.

1. **Adicionar a zona.** No dashboard Cloudflare, abra **Domains → Onboard a domain**, informe o domínio raiz e escolha o plano adequado. Se houver DNS em uso, revise e copie os registros existentes antes de trocar a delegação. Confira MX e os TXT de SPF, DKIM e DMARC se houver e-mail. Anote os dois nameservers que aparecem para essa zona.
2. **Verificar DNSSEC e delegar.** Se houver um DS publicado para o provedor antigo, siga a sequência de migração de DNSSEC da Cloudflare antes de trocar os servidores. Entre no Registro.br com o contato titular, administrativo ou técnico, escolha o domínio e acesse a seção **DNS → Alterar servidores DNS**. Informe exatamente os dois nameservers da Cloudflare. Se o domínio estiver vinculado a um provedor de serviços, solicite a alteração a esse provedor. Aguarde a Cloudflare indicar zona ativa e confira a delegação com `Resolve-DnsName seudominio.com.br -Type NS`. Para habilitar DNSSEC novamente depois da migração, ative-o na Cloudflare e publique no Registro.br o novo DS fornecido para a zona. [Registro.br](https://registro.br/ajuda/gerenciamento-de-conta/) · [Cloudflare DNS](https://developers.cloudflare.com/dns/zone-setups/full-setup/setup/)
3. **Vincular o Worker.** No Worker de produção, abra **Settings → Domains & Routes → Add → Custom Domain**. Adicione `seudominio.com.br` e `www.seudominio.com.br`. Resolva previamente registros conflitantes nesses dois nomes. Aguarde os certificados provisionados pela Cloudflare. [Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)
4. **Configurar o novo endereço.** Em **Rules → Redirect Rules**, crie um redirecionamento 308 de `www.seudominio.com.br` para o domínio raiz. Faça a URL dinâmica com `concat("https://seudominio.com.br", http.request.uri.path)` e marque a opção de preservar a consulta. Atualize `CANONICAL_HOST` para `seudominio.com.br`, gere o build com `VITE_SITE_URL=https://seudominio.com.br` e publique a produção novamente. [Redirecionamento de www](https://developers.cloudflare.com/rules/url-forwarding/examples/redirect-www-to-root/)
5. **Validar.** Abra as páginas públicas pelo domínio raiz, teste uma URL de `www` com caminho e consulta, confira HTTPS, favicon, imagens, sitemap e acesso administrativo. Se o domínio tiver serviço de e-mail, confira registros e faça um teste de envio e recebimento. Depois de validar, desative `workers_dev` no ambiente de produção e publique novamente para que o domínio próprio seja o endereço público.
