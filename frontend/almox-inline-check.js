
    // ─────────────────────────────────────
    //  ESTADO GLOBAL
    // ─────────────────────────────────────
    let estoqueGlobal = [];
    let filtroAtivo = "todos";
    let editandoId = null;
    let historicoEntradas = [];

    // Identificação do usuário logado
    let usuario = {};
    try { usuario = JSON.parse(localStorage.getItem("hospital_user") || "{}"); } catch (_) {}
    if (usuario.nome) {
      document.getElementById("nomeUsuario").textContent = "📦 " + usuario.nome;
    }

    // ─────────────────────────────────────
    //  TOAST
    // ─────────────────────────────────────
    function showToast(msg, tipo = "success") {
      const t = document.getElementById("toast");
      t.textContent = msg;
      t.className = `toast toast-${tipo} show`;
      setTimeout(() => { t.className = "toast"; }, 4000);
    }

    // ─────────────────────────────────────
    //  TABS
    // ─────────────────────────────────────
    function setTab(tab) {
      document.getElementById("painelNovo").style.display = tab === "novo" ? "block" : "none";
      document.getElementById("painelRepor").style.display = tab === "repor" ? "block" : "none";
      document.getElementById("tabNovo").className = "tab-btn" + (tab === "novo" ? " active" : "");
      document.getElementById("tabRepor").className = "tab-btn" + (tab === "repor" ? " active" : "");
      if (tab === "repor") preencherSelectRepor();
    }

    // ─────────────────────────────────────
    //  CARREGAR ESTOQUE
    // ─────────────────────────────────────
    function carregarEstoque() {
      fetch("/estoque")
        .then(async r => { const data = await r.json(); if (!r.ok) throw new Error(data.erro || "Falha ao consultar estoque."); return data; })
        .then(data => {
          if (!Array.isArray(data)) throw new Error("Resposta inválida do servidor.");
          estoqueGlobal = data;
          atualizarStats(data);
          renderizarFiltros(data);
          renderizarTabela(data);
          verificarAlertas(data);
        })
        .catch(err => showToast("❌ " + err.message, "error"));
    }

    // ─────────────────────────────────────
    //  STATS
    // ─────────────────────────────────────
    function atualizarStats(data) {
      document.getElementById("statItens").textContent = data.length;
      document.getElementById("statOk").textContent = data.filter(m => m.quantidade > 10).length;
      document.getElementById("statBaixo").textContent = data.filter(m => m.quantidade > 0 && m.quantidade <= 10).length;
      document.getElementById("statZerado").textContent = data.filter(m => m.quantidade === 0).length;
    }

    function verificarAlertas(data) {
      const baixos = data.filter(m => m.quantidade > 0 && m.quantidade <= 10);
      const zerados = data.filter(m => m.quantidade === 0);
      const el = document.getElementById("alertaEstoque");
      const msgs = [];
      if (zerados.length) msgs.push(`${zerados.length} medicamento(s) zerado(s): ${zerados.map(m => m.nome).join(", ")}`);
      if (baixos.length) msgs.push(`${baixos.length} com estoque baixo`);
      if (msgs.length) {
        document.getElementById("alertaTexto").textContent = msgs.join(" | ") + " — repor com urgência!";
        el.style.display = "flex";
      } else {
        el.style.display = "none";
      }
    }

    function escapeHtml(value) {
      return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
      })[char]);
    }

    // ─────────────────────────────────────
    //  FILTROS
    // ─────────────────────────────────────
    function renderizarFiltros(data) {
      const cats = [...new Set(data.map(m => m.categoria).filter(Boolean))];
      const el = document.getElementById("filterChips");
      el.innerHTML = `<span class="chip ${filtroAtivo === 'todos' ? 'active' : ''}" onclick="setFiltro('todos', this)">Todos</span>`;
      cats.forEach(c => {
        el.innerHTML += `<span class="chip ${filtroAtivo === c ? 'active' : ''}" onclick="setFiltro(${escapeHtml(JSON.stringify(c))}, this)">${escapeHtml(c)}</span>`;
      });
    }

    function setFiltro(cat, el) {
      filtroAtivo = cat;
      document.querySelectorAll(".chip").forEach(c => c.classList.remove("active"));
      el.classList.add("active");
      filtrarTabela();
    }

    function filtrarTabela() {
      const busca = document.getElementById("buscaMed").value.toLowerCase();
      const filtrados = estoqueGlobal.filter(m => {
        const matchCat = filtroAtivo === "todos" || m.categoria === filtroAtivo;
        const matchBusc = m.nome.toLowerCase().includes(busca) || (m.categoria || "").toLowerCase().includes(busca);
        return matchCat && matchBusc;
      });
      renderizarTabela(filtrados);
    }

    // ─────────────────────────────────────
    //  RENDERIZAR TABELA
    // ─────────────────────────────────────
    function getStockClass(q) {
      if (q === 0) return "stock-empty";
      if (q <= 5) return "stock-critical";
      if (q <= 10) return "stock-low";
      return "stock-ok";
    }
    function getStockIcon(q) {
      if (q === 0) return "🚫";
      if (q <= 5) return "🔴";
      if (q <= 10) return "🟡";
      return "🟢";
    }

    function renderizarTabela(data) {
      const tbody = document.getElementById("tabelaEstoque");
      if (!data || data.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5"><div class="empty-state"><div class="empty-icon">📭</div><p>Nenhum item encontrado.</p></div></td></tr>`;
        return;
      }
      tbody.innerHTML = data.map(m => `
        <tr>
          <td><div class="med-name">${escapeHtml(m.nome)}</div></td>
          <td><div class="med-cat">${escapeHtml(m.categoria || "—")}</div></td>
          <td><span class="stock-badge ${getStockClass(Number(m.quantidade) || 0)}">${getStockIcon(Number(m.quantidade) || 0)} ${Number(m.quantidade) || 0}</span></td>
          <td style="color:var(--muted);font-size:12px">${escapeHtml(m.unidade || "—")}</td>
          <td>
            <div class="action-row">
              <button class="btn-sm btn-secondary" onclick="editarCadastro(${Number(m.id)})">✎ Dados</button>
              <button class="btn-sm btn-success" onclick="abrirModalEditar(${Number(m.id)}, ${escapeHtml(JSON.stringify(m.nome))}, ${Number(m.quantidade) || 0})">± Estoque</button>
              <button class="btn-sm btn-danger-sm" onclick="removerMedicamento(${Number(m.id)}, ${escapeHtml(JSON.stringify(m.nome))})">Excluir</button>
            </div>
          </td>
        </tr>`).join("");
    }

    // ─────────────────────────────────────
    //  DAR ENTRADA (NOVO)
    // ─────────────────────────────────────
    function darEntrada() {
      const nome = document.getElementById("emNome").value.trim();
      const qtd = parseInt(document.getElementById("emQtd").value);
      const unidade = document.getElementById("emUnidade").value;
      const categoria = document.getElementById("emCategoria").value;

      if (!nome) { showToast("⚠️ Digite o nome do medicamento.", "warning"); return; }
      if (!qtd || qtd <= 0) { showToast("⚠️ Quantidade inválida.", "warning"); return; }

      fetch("/estoque", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome, quantidade: qtd, unidade, categoria, responsavel: usuario.nome || "Almoxarifado" })
      })
        .then(r => r.json())
        .then(data => {
          if (data.erro) { showToast("❌ " + data.erro, "error"); return; }
          showToast("✅ " + data.mensagem, "success");
          document.getElementById("emNome").value = "";
          document.getElementById("emQtd").value = "10";

          carregarHistoricoEntradas();
          carregarEstoque();
        })
        .catch(() => showToast("❌ Erro ao registrar entrada.", "error"));
    }

    // ─────────────────────────────────────
    //  REPOR EXISTENTE
    // ─────────────────────────────────────
    function preencherSelectRepor() {
      const sel = document.getElementById("selReporMed");
      sel.innerHTML = `<option value="">-- Selecione --</option>`;
      estoqueGlobal.forEach(m => {
        const opt = document.createElement("option");
        opt.value = m.id;
        opt.textContent = `${m.nome} (atual: ${m.quantidade} ${m.unidade})`;
        sel.appendChild(opt);
      });
    }

    function reporEstoque() {
      const id = document.getElementById("selReporMed").value;
      const qtd = parseInt(document.getElementById("reporQtd").value);

      if (!id) { showToast("⚠️ Selecione um medicamento.", "warning"); return; }
      if (!qtd || qtd <= 0) { showToast("⚠️ Quantidade inválida.", "warning"); return; }

      const med = estoqueGlobal.find(m => m.id == id);

      fetch(`/estoque/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quantidade: qtd, responsavel: usuario.nome || "Almoxarifado", observacao: document.getElementById("reporObs").value.trim() })
      })
        .then(async r => { const data = await r.json(); if (!r.ok) throw new Error(data.erro || "Falha ao repor estoque."); return data; })
        .then(data => {
          showToast(`✅ +${qtd} ${data.medicamento.unidade} adicionados! Novo total: ${data.medicamento.quantidade}`, "success");
          document.getElementById("reporQtd").value = "10";
          document.getElementById("reporObs").value = "";

          carregarHistoricoEntradas();
          carregarEstoque();
        })
        .catch(err => showToast("❌ " + err.message, "error"));
    }

    // ─────────────────────────────────────
    //  MODAL EDITAR QUANTIDADE
    // ─────────────────────────────────────
    function abrirModalEditar(id, nome, qtdAtual) {
      editandoId = id;
      document.getElementById("modalMedNome").textContent = `💊 ${nome} — Estoque atual: ${qtdAtual}`;
      document.getElementById("modalQtd").value = "10";
      document.getElementById("modalEditar").classList.add("open");
    }

    function fecharModal() {
      document.getElementById("modalEditar").classList.remove("open");
      editandoId = null;
    }

    function confirmarEdicao() {
      const qtd = parseInt(document.getElementById("modalQtd").value);
      if (isNaN(qtd)) { showToast("⚠️ Digite um número válido.", "warning"); return; }

      fetch(`/estoque/${editandoId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quantidade: qtd })
      })
        .then(async r => { const data = await r.json(); if (!r.ok) throw new Error(data.erro || "Falha ao atualizar."); return data; })
        .then(data => {
          const acao = qtd > 0 ? `+${qtd}` : `${qtd}`;
          showToast(`✅ ${acao} ${data.medicamento.unidade}. Novo total: ${data.medicamento.quantidade}`, "success");
          fecharModal();
          carregarEstoque();
        })
        .catch(err => showToast("❌ " + err.message, "error"));
    }

    // Edita os dados cadastrais sem alterar o saldo do estoque.
    let editandoCadastroId = null;
    function editarCadastro(id) {
      const item = estoqueGlobal.find(m => Number(m.id) === Number(id));
      if (!item) return;
      editandoCadastroId = id;
      document.getElementById("dadosNome").value = item.nome || "";
      document.getElementById("dadosCategoria").value = item.categoria || "Geral";
      document.getElementById("dadosUnidade").value = item.unidade || "unidades";
      document.getElementById("modalDados").classList.add("open");
    }

    function fecharModalDados() {
      document.getElementById("modalDados").classList.remove("open");
      editandoCadastroId = null;
    }

    async function salvarEdicaoCadastro() {
      const nome = document.getElementById("dadosNome").value.trim();
      const categoria = document.getElementById("dadosCategoria").value.trim();
      const unidade = document.getElementById("dadosUnidade").value.trim();
      if (!nome || !categoria || !unidade) {
        showToast("Preencha nome, categoria e unidade.", "warning");
        return;
      }
      try {
        const response = await fetch(`/estoque/${editandoCadastroId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nome, categoria, unidade })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.erro || "Não foi possível atualizar o cadastro.");
        fecharModalDados();
        showToast("Cadastro atualizado com sucesso.", "success");
        carregarEstoque();
      } catch (error) {
        showToast("❌ " + error.message, "error");
      }
    }

    // ─────────────────────────────────────
    //  REMOVER MEDICAMENTO
    // ─────────────────────────────────────
    function removerMedicamento(id, nome) {
      if (!confirm(`Tem certeza que deseja REMOVER "${nome}" do estoque?
Esta ação não pode ser desfeita.`)) return;

      fetch(`/estoque/${id}`, { method: "DELETE" })
        .then(async r => { const data = await r.json(); if (!r.ok) throw new Error(data.erro || "Falha ao remover."); return data; })
        .then(() => {
          showToast(`🗑️ "${nome}" removido do estoque.`, "success");
          carregarEstoque();
        })
        .catch(err => showToast("❌ " + err.message, "error"));
    }

    // ─────────────────────────────────────
    //  HISTÓRICO DE ENTRADAS (local)
    // ─────────────────────────────────────
    function carregarHistoricoEntradas() {
      fetch("/estoque/historico")
        .then(async r => {
          const data = await r.json();
          if (!r.ok) throw new Error(data.erro || "Falha ao carregar histórico");
          historicoEntradas = data;
          renderizarHistorico();
        })
        .catch(() => showToast("❌ Erro ao carregar histórico de entradas.", "error"));
    }

    function renderizarHistorico() {
      const div = document.getElementById("historicoEntradas");
      if (!historicoEntradas.length) {
        div.innerHTML = `<div class="empty-state"><div class="empty-icon">📋</div><p>Nenhuma movimentação registrada ainda.</p></div>`;
        return;
      }
      div.innerHTML = historicoEntradas.slice(0, 15).map(h => {
        const entrada = ["entrada", "reposicao"].includes(h.tipo);
        const exclusao = h.tipo === "exclusao";
        const dataHora = h.createdAt ? new Date(h.createdAt).toLocaleString("pt-BR") : "";
        const acao = h.tipo === "reposicao" ? "Reposição" : h.tipo === "entrada" ? "Cadastro inicial" : exclusao ? "Item excluído" : "Saída";
        return `
          <div class="hist-item">
            <div class="hist-icon ${entrada ? "entrada" : "remocao"}">${entrada ? "📥" : exclusao ? "🗑️" : "📤"}</div>
            <div class="hist-info">
              <div class="hist-med">${escapeHtml(h.nome)}</div>
              <div class="hist-sub">🕐 ${dataHora} • 👤 ${escapeHtml(h.responsavel || "Almoxarifado")} • ${acao}</div>
            </div>
            <div class="${entrada ? "hist-qty-pos" : "hist-qty-neg"}">${entrada ? "+" : "-"}${Number(h.quantidade) || 0} ${escapeHtml(h.unidade || "")}</div>
          </div>`;
      }).join("");
    }

    //  FECHAR MODAL AO CLICAR FORA
    // ─────────────────────────────────────
    document.getElementById("modalEditar").addEventListener("click", function (e) {
      if (e.target === this) fecharModal();
    });
    document.getElementById("modalDados").addEventListener("click", function (e) {
      if (e.target === this) fecharModalDados();
    });

    // ─────────────────────────────────────
    //  INICIALIZAÇÃO
    // ─────────────────────────────────────
    carregarEstoque();
    carregarHistoricoEntradas();
    setInterval(() => { carregarEstoque(); carregarHistoricoEntradas(); }, 30000);
  