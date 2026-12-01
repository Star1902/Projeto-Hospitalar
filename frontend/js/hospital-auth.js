(function () {
  const token = localStorage.getItem("hospital_token");
  const path = location.pathname.split("/").pop() || "index.html";
  const publicPages = ["index.html", "tv.html"];
  const roleByPage = {
    "atendimento.html": ["atendimento", "admin"], "triagem.html": ["triagem", "admin"],
    "medico.html": ["medico", "admin"], "alta.html": ["medico", "admin"],
    "medicacoes.html": ["medico", "medicacoes", "admin"], "almoxarifado.html": ["almoxarifado", "admin"],
    "admin.html": ["admin"], "admin2.html": ["admin"]
  };
  const nativeFetch = window.fetch.bind(window);
  window.fetch = function (resource, options) {
    options = options || {};
    const headers = new Headers(options.headers || {});
    const saved = localStorage.getItem("hospital_token");
    if (saved && !headers.has("Authorization")) headers.set("Authorization", "Bearer " + saved);
    options.headers = headers;
    return nativeFetch(resource, options).then(response => {
      if (response.status === 401 && !["/login", "/health", "/tv/chamada"].includes(String(resource))) {
        localStorage.removeItem("hospital_token"); localStorage.removeItem("hospital_user");
        if (!publicPages.includes(path)) location.replace("index.html?motivo=sessao");
      }
      return response;
    });
  };
  if (publicPages.includes(path)) return;
  if (!token) { location.replace("index.html?motivo=login"); return; }
  nativeFetch("/me", { headers: { Authorization: "Bearer " + token } })
    .then(r => { if (!r.ok) throw new Error("Sessão inválida"); return r.json(); })
    .then(user => {
      const allowed = roleByPage[path];
      if (allowed && !allowed.includes(user.tipo)) {
        document.body.innerHTML = '<main class="hs-access-denied"><h1>Acesso não autorizado</h1><p>Seu perfil não possui permissão para este setor.</p><a href="index.html">Voltar ao login</a></main>';
        return;
      }
      localStorage.setItem("hospital_user", JSON.stringify(user));
    })
    .catch(() => { localStorage.removeItem("hospital_token"); localStorage.removeItem("hospital_user"); location.replace("index.html?motivo=login"); });
  window.hospitalLogout = function () { nativeFetch("/logout",{method:"POST"}).finally(() => { localStorage.removeItem("hospital_token"); localStorage.removeItem("hospital_user"); location.replace("index.html"); }); };
})();
