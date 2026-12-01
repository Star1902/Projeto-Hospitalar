# Hospital Sentinela — publicação no Render

## Configuração recomendada

Este projeto é um serviço **Web Service Node** (não é um Static Site).

- Root Directory: deixe em branco (raiz do repositório).
- Build Command: `npm install`
- Start Command: `npm start`
- Runtime: Node
- Health Check Path: `/health`
- Variável `NODE_ENV`: `production`
- Variável `DATA_DIR`: `/var/data`
- Adicione um Persistent Disk com Mount Path `/var/data`.

O arquivo `render.yaml` já descreve essa configuração para deploy por Blueprint. O disco persistente é importante: sem ele, o Render pode apagar os dados gravados no sistema quando o serviço for reiniciado ou publicado novamente.

## Rodar localmente

```bash
npm install
npm start
```

Abra `http://localhost:3000`.

## Observações

- O servidor serve as páginas da pasta `frontend` e disponibiliza as rotas da API no mesmo domínio.
- O banco inicial é copiado de `backend/db.json` na primeira inicialização do diretório de dados.
- Para testar a saúde do serviço, acesse `/health`.
- Não publique este sistema com dados reais de pacientes. O login e o armazenamento JSON são adequados apenas para demonstração/projeto escolar, não para uso hospitalar real.
