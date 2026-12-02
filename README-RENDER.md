# Hospital Sentinela — edição Premium com Almoxarifado

## Requisitos
- Node.js 20 ou superior
- npm
- Render Web Service com disco persistente para manter os dados entre reinicializações

## Executar localmente
```bash
npm install
npm start
```
Acesse `http://localhost:3000`. O módulo de estoque fica em `http://localhost:3000/almoxarifado.html`.

## Módulo de almoxarifado
O módulo está em `frontend/almoxarifado.html` e mantém os recursos da versão original:
- Cadastro de materiais e medicamentos;
- Reposição de itens existentes;
- Edição de nome, categoria e unidade;
- Ajustes positivos (entradas) e negativos (saídas), sem permitir saldo negativo;
- Exclusão com confirmação;
- Pesquisa e filtros por categoria;
- Indicadores de estoque normal, baixo e zerado;
- Histórico de movimentações.

As rotas de API são:
- `GET /estoque`
- `GET /estoque/historico`
- `POST /estoque`
- `PATCH /estoque/:id` (quantidade positiva para entrada e negativa para saída)
- `PUT /estoque/:id` (edita os dados cadastrais)
- `DELETE /estoque/:id`

## Persistência
O servidor grava os dados em `DATA_DIR/db.json`. Localmente, por padrão, o diretório é `backend/data`.
No Render, o arquivo `render.yaml` configura `DATA_DIR=/var/data` e monta um disco persistente nesse caminho.

**Atenção:** discos persistentes do Render exigem um plano pago compatível. Em instâncias gratuitas, o sistema de arquivos local é efêmero e os dados podem ser perdidos em deploys ou reinicializações. Não remova o disco nem altere o caminho de montagem depois de colocar dados reais em produção.

## Publicar no Render
1. Envie esta pasta para um repositório Git.
2. No Render, escolha **New + → Blueprint** e selecione o repositório para aplicar `render.yaml`; ou crie um Web Service Node manualmente.
3. Confirme:
   - Build Command: `npm install`
   - Start Command: `npm start`
   - `DATA_DIR=/var/data`
   - Disco persistente montado em `/var/data`
4. Aguarde o deploy e teste `https://SEU-SERVICO.onrender.com/health`.
5. Acesse o endereço do serviço e teste cadastro, reposição, saída e edição do estoque. Reinicie o serviço e confirme que os registros continuam presentes.

## Observações importantes
- O projeto é um protótipo acadêmico. Não use para gerir medicamentos, dados pessoais ou decisões de atendimento de pacientes reais sem auditoria de segurança, controle de acesso por função, trilhas de auditoria e validação clínica/regulatória.
- As contas de demonstração existentes no banco original usam credenciais simples. Troque-as e implemente hashing de senhas e sessões seguras antes de qualquer uso real.
- O módulo de almoxarifado está integrado ao mesmo backend Express e ao mesmo banco persistente dos demais módulos.

## Ajuste de navegação e painel médico
O acesso ao Almoxarifado foi removido da tela de login e do cabeçalho global. Ele fica disponível como atalho visual dentro do Painel Médico, ao lado do acesso ao painel da TV. O layout médico recebeu refinamento responsivo.
