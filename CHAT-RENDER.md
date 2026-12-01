# Chat interno — Hospital Sentinela

O chat foi adicionado em `frontend/chat.html`, com estilos em `frontend/css/chat.css` e lógica de interface em `frontend/js/chat.js`.

## Como funciona
- As mensagens são enviadas para `POST /chat/mensagens` e carregadas por `GET /chat/mensagens`.
- A página consulta novas mensagens automaticamente a cada 2,5 segundos.
- As mensagens ficam salvas no `db.json`, no campo `chat_mensagens`.
- Nome e setor são lembrados no navegador usado para acessar o chat.
- O link para o chat fica disponível na tela inicial e na barra superior das páginas que usam `hospital-navigation.js`.

## Publicação no Render
O arquivo `render.yaml` configura o serviço Node e um disco persistente montado em `/var/data`. O servidor já usa a variável `DATA_DIR` para gravar os dados nesse disco.

Se criar o serviço manualmente, use:
- **Build Command:** `npm install`
- **Start Command:** `npm start`
- **Environment Variable:** `DATA_DIR=/var/data`
- **Persistent Disk:** montar em `/var/data` (necessário para manter as mensagens e demais dados após novos deploys/reinicializações).

O serviço deve usar Node 20 ou superior.

## Importante sobre segurança
Este projeto mantém o padrão simples de login que já existia. O chat identifica o remetente pelo nome e setor informados no navegador, mas ainda não tem autenticação de sessão nem controle de acesso por usuário. Portanto, é uma funcionalidade de demonstração/projeto escolar: não envie dados pessoais, prontuários ou informações clínicas reais de pacientes. Para uso hospitalar real, é necessário implementar autenticação segura, autorização e proteção dos dados.
