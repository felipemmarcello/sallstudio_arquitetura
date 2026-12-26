# Onde consultar o uso de D1, R2 e Workers

Entre na conta Cloudflare que hospeda o Sall Studio. Para consultar o uso em produção, abra o serviço na primeira coluna, selecione o recurso indicado e ajuste o período dos gráficos.

| Serviço no painel | Caminho até as métricas | O que acompanhar |
| --- | --- | --- |
| [D1 SQL database](https://dash.cloudflare.com/?to=/:account/workers/d1) | `sallstudio-producao` → **Metrics** | Em **Row Metrics**, veja quantas linhas o banco leu e gravou. Na mesma aba, confira o espaço ocupado pelo banco. |
| [R2 Object Storage](https://dash.cloudflare.com/?to=/:account/r2/overview) | `sallstudio-producao-media` → **Metrics** | Veja o espaço ocupado pelas imagens e o volume de operações. Gravar um arquivo conta como operação de classe A e ler um arquivo conta como classe B. |
| [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) | **Overview** → `arquitetura` → **Metrics** | Veja quantas requisições o Worker recebeu, quantas tiveram erro de execução e quanto tempo de CPU ele consumiu por execução. |

Os nomes dos recursos de produção estão em `env.producao` no [arquivo de configuração do Wrangler](../wrangler.jsonc).

Para consultar as definições das métricas, veja a documentação oficial de [D1](https://developers.cloudflare.com/d1/observability/metrics-analytics/), [R2](https://developers.cloudflare.com/r2/platform/metrics-analytics/) e [Workers](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/).
