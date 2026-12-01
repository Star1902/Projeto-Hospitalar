# Hospital Sentinela — versão reformulada

Sistema web hospitalar acadêmico/demonstrativo com frontend HTML/CSS/JavaScript, backend Node.js/Express e persistência JSON.

## Requisitos

- Node.js 20 ou superior
- npm

## Executar localmente

1. Extraia o ZIP e abra a pasta `Hospital-Sentinela-Reformulado` no VS Code.
2. No terminal, execute `npm install`.
3. Configure as variáveis de ambiente:
   - `TOKEN_SECRET`: chave longa e aleatória para assinar sessões.
   - `ADMIN_USER`: login inicial do administrador.
   - `ADMIN_PASSWORD`: senha inicial com pelo menos 8 caracteres.
   - `DATA_DIR` (opcional): pasta de dados; por padrão `backend/data`.
4. Execute `npm start`.
5. Acesse `http://localhost:3000`.

Exemplo PowerShell:

```powershell
$env:TOKEN_SECRET="gere-uma-chave-longa-e-aleatoria"
$env:ADMIN_USER="admin"
$env:ADMIN_PASSWORD="troque-esta-senha-por-uma-forte"
npm start
```

O administrador inicial é criado/atualizado a partir de `ADMIN_USER` e `ADMIN_PASSWORD` na inicialização. Entre com essa conta, abra **Gestão de usuários** e crie contas individuais para cada setor. Não compartilhe uma conta entre profissionais.

## Publicar no Render

O arquivo `render.yaml` configura o serviço Node, health check em `/health` e disco persistente montado em `/var/data`.

1. Envie a pasta do projeto para um repositório Git.
2. No Render, crie um **Blueprint** a partir do repositório (ou um Web Service Node).
3. Confirme:
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Health Check Path: `/health`
   - Disk mount path: `/var/data`
4. Informe `ADMIN_USER` e `ADMIN_PASSWORD` como variáveis secretas no Render. `TOKEN_SECRET` é gerada pelo Blueprint; não a compartilhe.
5. Faça o deploy e acesse o endereço fornecido pelo Render.

**Persistência:** o JSON é gravado em `DATA_DIR/db.json`. No Render, mantenha o disco persistente anexado ao serviço. Sem disco persistente, os dados locais do container podem ser perdidos em novos deploys/reinicializações. Faça backups periódicos do arquivo `db.json`.

## Acesso e segurança

- As senhas novas são armazenadas com `scrypt`; contas antigas com senha em texto simples são migradas para hash quando autenticadas.
- Sessões assinadas têm validade de 12 horas e usam cookie HttpOnly + token Bearer para chamadas da API.
- O backend valida permissões por setor e bloqueia também o acesso direto às páginas HTML protegidas.
- O administrador é provisionado por variáveis de ambiente; não existe senha administrativa universal.
- Contas demonstrativas conhecidas com senha `123` são removidas da base inicial e na inicialização. Cadastre usuários novos com senhas fortes.
- Para encerrar a sessão, use o botão **Sair**.

## Funcionalidades implementadas nesta versão

- Identidade visual compartilhada com paleta azul-marinho, azul-petróleo e ciano.
- Navegação consistente, cabeçalho de setor, botões de retorno e layout responsivo.
- Login com hash de senha, sessão assinada e autorização por setor.
- Triagem com agrupamento por status, classificação visual de risco, lixeira e restauração; somente pacientes com status `atendido` podem ser movidos à lixeira.
- Fluxo de status: aguardando → em atendimento → atendido.
- Almoxarifado com cadastro, edição de dados, entradas/reposições, saídas, exclusão, alertas de estoque baixo e histórico.
- Indicadores administrativos e gerenciamento de usuários.
- Persistência em JSON com gravação atômica e suporte a diretório persistente no Render.

## Rotas úteis

- `GET /health` — verificação de saúde
- `POST /login`, `POST /logout`, `GET /me` — sessão
- `GET /admin/indicadores` — indicadores (admin)
- `GET /triagens/lixeira`, `POST /triagens/:id/restaurar` — lixeira (triagem/admin)
- `GET /estoque/historico` — histórico de estoque (almoxarifado/admin)

## Limitações importantes

Este projeto é um protótipo acadêmico e não deve ser usado para decisões clínicas ou operação hospitalar real. A classificação de risco por sintomas/temperatura é simplificada e não implementa integralmente o Protocolo de Manchester. Não armazene dados reais de pacientes. Para uso real seriam necessários, entre outros, validação clínica, auditoria imutável, criptografia de dados em repouso, controles LGPD, backups testados, monitoramento e banco transacional multiusuário (por exemplo PostgreSQL). A persistência em arquivo JSON é adequada apenas para demonstração e baixa concorrência.
