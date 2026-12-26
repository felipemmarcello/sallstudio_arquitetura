# Publicar em produção no Cloudflare

Execute os comandos no PowerShell, na raiz do projeto.

## 1. Autenticar o Wrangler

Entre na conta Cloudflare que hospeda o Worker `arquitetura`. Se já estiver autenticado, pule este passo.

```powershell
npx wrangler login
```

## 2. Aplicar as migrações do D1

Confirme a aplicação das migrações pendentes quando o Wrangler pedir. Prossiga depois que o comando concluir com sucesso.

A lista de projetos no painel depende de `0011_project_views.sql`, a aba **Ficha técnica** configurável por categoria em **Dados do site** depende de `0013_category_technical_fields.sql`, a imagem configurável do rodapé em **Identidade** depende de `0014_footer_logo.sql` e a remoção da foto conjunta dos arquitetos depende de `0015_remove_group_portrait.sql`. Aplique as migrações pendentes antes do deploy e recarregue as abas abertas do painel depois da publicação.

```powershell
npx wrangler d1 migrations apply DB --env producao --remote
```

## 3. Configurar segredos de autenticação e desafio de login

Defina o e-mail do administrador geral como segredo do Worker em produção (para não versionar esse e-mail no `wrangler.jsonc`):

```powershell
npx wrangler secret put ADMIN_EMAIL --env producao
```

No painel Cloudflare Turnstile, crie um widget do tipo Managed e autorize o hostname de produção. Grave a chave pública do widget e a chave privada no ambiente de produção. Informe cada valor apenas quando o Wrangler pedir.

```powershell
npx wrangler secret put TURNSTILE_SITE_KEY --env producao
npx wrangler secret put TURNSTILE_SECRET --env producao
```

O Worker exige o desafio quando o limite por conta é atingido. Enquanto as duas chaves não estiverem configuradas, o limite por conta continua retornando HTTP 429. Ao publicar sob outro hostname, inclua-o no widget. [Configuração do Turnstile](https://developers.cloudflare.com/turnstile/get-started/)

## 4. Gerar o build e publicar o Worker

Se o push já publicou a versão, pule este passo. Confira em **Workers & Pages → arquitetura → Deployments**.

```powershell
$env:VITE_SITE_URL = 'https://arquitetura.sallstudio.workers.dev'
npm run check
```

Se o build passar, publique em produção.

```powershell
npx wrangler deploy --env producao
```

## 5. Conferir em produção

Entre com a conta de administrador geral e verifique se a aba **Acessos** abre e se a aba **Ficha técnica** em **Dados do site** lista os campos de cada categoria. [Painel de produção](https://arquitetura.sallstudio.workers.dev/admin/login)
