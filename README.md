# Sall Studio Arquitetura

Portfólio público e painel em Vite, React e TypeScript. Um Cloudflare Worker com API em Rust e WebAssembly serve o site. O D1 armazena os dados e o R2 privado armazena as imagens. O painel usa e-mail e senha com sessões gerenciadas pelo Worker.

## Organização do projeto

| Pasta | Responsabilidade |
| --- | --- |
| `app/` | Páginas públicas e folha de estilos do site |
| `app/admin/login/` | Formulário de login e autenticação no frontend |
| `app/admin/acessos/` | Lista e criação de contas pelo administrador geral |
| `app/admin/navegacao/` | Menu administrativo |
| `app/admin/projetos/` | Lista, editor, prévia e confirmação de exclusão de projetos |
| `app/admin/configuracoes/` | Tela Dados do site e abas Identidade, Arquitetos e Contatos |
| `components/` | Componentes visuais compartilhados e imagens estáticas da marca |
| `src/` | Entrada do React e declaração das rotas |
| `lib/` | Tipos, validações, processamento de imagens e adaptação da API em `lib/api/` |
| `worker/src/` | API Rust, autorização, projetos, configurações e mídia |
| `worker/migrations/` | Esquema SQL e integridade do catálogo no D1 |
| `public/` | Arquivos estáticos servidos como estão |
| `scripts/` e `tests/` | Desenvolvimento, verificação do build e teste de integração local |
| `docs/` | Publicação na Cloudflare e conexão futura de domínio |

A redação institucional da Inicial e de Sobre nós fica em `lib/site-copy.ts` e nas próprias páginas. O painel administra projetos, fotos, identidade gráfica e contatos.

## Instalar no Windows

- Git e terminal PowerShell.
- Node.js 24 LTS com npm. O projeto exige suporte aos requisitos de Vite e Wrangler.
- Rust estável instalado pelo [rustup](https://rustup.rs/) com Cargo. Para o toolchain MSVC, instale as ferramentas de build do Visual Studio com o componente **Desenvolvimento para desktop com C++**.
- Alvo `wasm32-unknown-unknown` para compilar a API. O Wrangler é instalado pelo `npm ci`. A instalação de `worker-build` 0.9.0 usa o Cargo 1.99.0, que funcionou no Windows durante a validação.

Para abrir o espelho local, execute na raiz do projeto.

```powershell
npm ci
npm run dev
```

O [site local](http://127.0.0.1:5173/) consulta os projetos publicados, as imagens e as configurações públicas de produção. A página aberta verifica alterações na publicação a cada 15 segundos enquanto está visível. O formulário de contato fica visível com os campos e o envio desativados. O [painel de produção](https://arquitetura.sallstudio.workers.dev/admin/login) é o local para editar o conteúdo. Se o endereço público mudar, configure `VITE_SITE_URL` em `.env` com a nova origem HTTPS e reinicie o servidor local.

Em [Admin → Projetos](http://127.0.0.1:5173/admin), o espelho local lista os projetos publicados e permite abrir a ficha e a galeria sem registrar visualizações. Rascunhos, métricas e ações de alteração ficam disponíveis apenas no painel autenticado.

## Verificar e testar

```powershell
npm run check
npm run preview
```

A [prévia do build](http://127.0.0.1:8787/) também consulta os dados públicos de produção em modo de leitura.

Para testar a API do Worker, instale o alvo Rust e o empacotador, compile e inicie o ambiente de testes isolado.

```powershell
rustup target add wasm32-unknown-unknown
rustup toolchain install 1.99.0 --profile minimal
npm run setup:worker
cargo check --locked --manifest-path worker/Cargo.toml --target wasm32-unknown-unknown
npm run preview -- --test
```

Em outro terminal, execute `npm run test:local`. O servidor de testes usa um D1 e um R2 isolados na porta `8796`. Reinicie o servidor de testes para repetir com um banco vazio.

## Publicação

O primeiro endereço público é [arquitetura.sallstudio.workers.dev](https://arquitetura.sallstudio.workers.dev/). O [guia de Cloudflare e Registro.br](docs/CONFIGURAR_CLOUDFLARE_E_REGISTRO_BR.md) cobre o primeiro acesso, as atualizações e a conexão futura de um domínio próprio. O [mapa técnico](docs/MAPA_BACKEND_CLOUDFLARE.md) descreve os fluxos e os contratos da API.
