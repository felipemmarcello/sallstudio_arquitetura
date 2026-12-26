# Mapa do backend Cloudflare

## Caminho de uma requisição

```mermaid
flowchart TD
  V[Visitante] --> F[Frontend Vite]
  A[Administrador] --> F
  F --> W[Cloudflare Worker com API Rust e WebAssembly]
  W --> D[Cloudflare D1]
  W --> R[Cloudflare R2 privado]
```

O Worker hospeda o build Vite com Workers Static Assets. O navegador chama a API na mesma origem. No cadastro de uma conta, o navegador aplica PBKDF2 com 600 mil iterações, usando um salt aleatório, e envia a chave derivada por HTTPS. O Worker grava no D1 o e-mail, o salt e o verificador calculado a partir da chave. No login, o navegador recebe o salt associado ao e-mail e deriva a chave para o Worker validar. O Worker limita tentativas por IP e por conta e cria uma sessão revogável de oito horas. Operações de escrita exigem `Origin` correspondente à origem do site. O logout e a troca de senha revogam sessões no D1.

| Fluxo | Entrada | Persistência e regra |
| --- | --- | --- |
| Login e sessão | `/admin/login`, `GET, POST /api/admin/login`, `POST /api/admin/login/salt`, `GET /api/admin/session`, `POST /api/admin/logout` | O Worker valida a senha em produção e usa um cookie de sessão HttpOnly. O D1 armazena somente o hash do token de sessão. `npm run dev` e `npm run preview` consultam apenas a API pública de produção. |
| Gestão de contas | `/admin/acessos`, `GET, POST, PATCH /api/admin/acessos` | Somente o `ADMIN_EMAIL` lista, cria e desativa contas. Desativar uma conta secundária encerra todas as suas sessões. |
| Senha do administrador geral | `npm run admin:senha` para localhost e `npm run admin:senha -- --remote` para produção | A credencial do `ADMIN_EMAIL` é gravada no D1 pelo Wrangler. |
| Configuração pública | `GET /api/settings` | D1 reúne as abas editáveis e a configuração de ficha técnica por categoria (`category_technical_fields`). O frontend inclui nomes e redação de `lib/site-copy.ts`. |
| Lista de projetos | `GET /api/projects?category=…` | D1 entrega projetos publicados por data de cadastro. A página inicial seleciona até quatro por ano do projeto e, em caso de empate, por data de cadastro. |
| Detalhe, galeria e slideshow | `GET /api/projects/:slug`, `GET /api/galleries/:id`, `GET /api/slides` | O detalhe inclui a galeria ordenada. Lista, detalhe e slideshow entregam URLs e dimensões das variantes. |
| Visualizações | `POST /api/projects/:id/views` | Cada abertura da página pública de um projeto publicado soma uma visualização. A prévia do admin, o espelho local, a listagem e as atualizações em segundo plano ficam fora da contagem. |
| Histórico por projeto | `GET /api/admin/projects` e `DELETE /api/admin/projects/:id/views` | A lista inclui o total `view_count`. A limpeza aceita o campo JSON `period` com `1w`, `1m`, `3m`, `6m` ou `12m` e retorna `cleared` e o total restante. |
| Páginas de projetos e sitemap | `GET /projetos/:categoria/:slug`, `GET /sitemap.xml` | O Worker gera metadados e sitemap com projetos publicados. O slug permanece estável ao renomear. URLs antigas de categoria redirecionam e projetos ausentes retornam HTTP 404. |
| Favicon e imagens | `GET /api/media/:id`, `GET /api/media/:id/:parte` | D1 verifica se o projeto está publicado ou se o arquivo é referenciado nas configurações. O Worker lê a parte correspondente do R2. |
| Contato | `/contato` | WhatsApp e Instagram vêm das configurações. O formulário prepara o link do WhatsApp no navegador. |
| Administração de projetos | `GET /api/admin/projects` e `GET, PUT, PATCH, DELETE /api/admin/projects/:id` | O `PUT` cria um rascunho e o `GET` individual inclui a galeria. O `PATCH` recebe `fields`, `gallery` (IDs em ordem), `published` e `version`. Uma versão desatualizada recebe HTTP 412. |
| Envio e prévia de mídia | `PUT /api/admin/media/:id`, `PUT /api/admin/media/:id/:parte`, `POST /api/admin/media/:id/complete`, `GET /api/admin/media/:id[/:parte]` | O Worker confere as dimensões reais, recodifica cada parte com Cloudflare Images e só conclui o upload quando todas as partes validadas estão no R2. A API protegida também serve a prévia de rascunhos. |
| Dados do site | `GET /api/admin/settings`, `PATCH /api/admin/settings/:aba` | As abas `identidade`, `ficha-tecnica`, `arquitetos` e `contatos` salvam campos próprios. O D1 valida a disponibilidade e o tipo da mídia referenciada. `PATCH /api/admin/settings/ficha-tecnica` atualiza atomicamente a configuração de campos por categoria e sincroniza os projetos já registrados das categorias alteradas. |
| Atualização pública | `GET /api/revision` | Alterações públicas incrementam a revisão no D1. O front consulta a cada 15 segundos enquanto estiver visível e ao recuperar foco. |

## Armazenamento e consistência

- `projects` guarda campos do editor, slug, capa, publicação e IDs ordenados da galeria. O D1 exige capa válida antes da publicação.
- `project_views` soma as visualizações por projeto e dia de Brasília (UTC−3), sem identificadores de visitantes. A última semana inclui hoje e os seis dias anteriores. Os períodos em meses começam no dia seguinte à data equivalente do mês de corte, ajustada ao último dia desse mês quando necessário. Registros mais antigos permanecem no total. Excluir um projeto remove seu histórico.
- `media` guarda tipo, dimensões, associação, variantes esperadas e conclusão. Cada projeto comporta até 400 imagens. O navegador prepara as variantes WebP de 320, 640 e 1280 px quando menores que a imagem principal.
- O bucket R2 guarda novas imagens em `logo/<id>`, `rodape/<id>`, `icone/<id>`, `arquitetos/<id>` ou `projetos/<categoria>/<id-do-projeto>/<id-da-imagem>`, com as partes `original` e as variantes de largura disponíveis. O prefixo segue a categoria no momento do envio. Imagens antigas permanecem em `media/<id>`. Novas tentativas preservam as partes que já passaram pela validação. Uma parte pendente gravada antes da mudança precisa ser reenviada.
- Cloudflare Images recodifica cada parte nova uma vez durante o upload. O plano gratuito inclui até 5.000 transformações únicas por mês. Consulte [preços e limites do Cloudflare Images](https://developers.cloudflare.com/images/pricing/).
- `settings` guarda somente a configuração editável, por aba. A imagem substituída entra na fila de limpeza quando sua referência deixa de existir.
- `category_technical_fields` (migração `0013_category_technical_fields.sql`) armazena a lista ordenada de campos da ficha técnica por categoria (campos simples e de seleção múltipla com 2 ou mais opções). Ao salvar em `PATCH /api/admin/settings/ficha-tecnica`, o Worker sincroniza todos os projetos existentes da categoria em lote atômico (`db.batch`), preservando valores e incrementando `version` e `revision`.
- O D1 aplica os campos, a galeria, a capa e a publicação na mesma gravação. `visible_media` exige uma imagem concluída na galeria publicada ou uma referência ativa nas configurações. A mídia pública usa `ETag` com revalidação obrigatória após conferir a visibilidade. As prévias administrativas usam `no-store`.
- `media_cleanup` reserva os IDs removidos e registra as exclusões pendentes. A gravação da galeria enfileira as fotos removidas para limpeza no R2. O agendamento roda a cada 15 minutos, processa a fila após 30 minutos e descarta uploads sem referência após 24 horas.

As migrações inicializam o esquema, o contador de revisão e um segredo usado para produzir salts de login para e-mails desconhecidos. O catálogo começa vazio.
