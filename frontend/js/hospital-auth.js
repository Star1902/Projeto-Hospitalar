(function () {
  "use strict";

  const path = location.pathname.split("/").pop() || "index.html";
  const publicPages = ["index.html", "tv.html"];
  const roleByPage = {
    "atendimento.html": ["atendimento", "admin", "administrador"],
    "triagem.html": ["triagem", "admin", "administrador"],
    "medico.html": ["medico", "admin", "administrador"],
    "alta.html": ["medico", "admin", "administrador"],
    "medicacoes.html": ["medico", "medicacoes", "admin", "administrador"],
    "almoxarifado.html": ["almoxarifado", "admin", "administrador"],
    "admin.html": ["admin", "administrador"],
    "admin2.html": ["admin", "administrador"]
  };

  const nativeFetch = window.fetch.bind(window);
  function tokenAtual() { return localStorage.getItem("hospital_token") || ""; }

  window.fetch = function (resource, options) {
    options = options || {};
    const headers = new Headers(options.headers || {});
    const token = tokenAtual();
    if (token && !headers.has("Authorization")) headers.set("Authorization", "Bearer " + token);
    options.headers = headers;
    options.credentials = options.credentials || "same-origin";
    return nativeFetch(resource, options).then(response => {
      if (response.status === 401 && !["/login", "/health", "/tv/chamada"].includes(String(resource))) {
        localStorage.removeItem("hospital_token");
        localStorage.removeItem("hospital_user");
        if (!publicPages.includes(path)) location.replace("/index.html?motivo=sessao");
      }
      return response;
    });
  };

  window.hospitalVerificarSessao = async function () {
    const token = tokenAtual();
    if (!token) return null;
    try {
      const response = await nativeFetch("/me", {
        headers: { Authorization: "Bearer " + token },
        credentials: "same-origin",
        cache: "no-store"
      });
      if (!response.ok) throw new Error("Sessão inválida");
      const user = await response.json();
      localStorage.setItem("hospital_user", JSON.stringify(user));
      return user;
    } catch (error) {
      localStorage.removeItem("hospital_token");
      localStorage.removeItem("hospital_user");
      return null;
    }
  };

  window.hospitalLogout = async function () {
    try {
      await nativeFetch("/logout", {
        method: "POST",
        headers: tokenAtual() ? { Authorization: "Bearer " + tokenAtual() } : {},
        credentials: "same-origin"
      });
    } catch (error) {
      console.error("Erro ao encerrar sessão:", error);
    }
    localStorage.removeItem("hospital_token");
    localStorage.removeItem("hospital_user");
    location.replace("/index.html");
  };

  if (publicPages.includes(path)) return;

  window.hospitalVerificarSessao().then(user => {
    if (!user) {
      location.replace("/index.html?motivo=login");
      return;
    }
    const allowed = roleByPage[path];
    if (allowed && !allowed.includes(String(user.tipo || "").toLowerCase())) {
      document.addEventListener("DOMContentLoaded", () => {
        document.body.innerHTML = '<main class="hs-access-denied"><h1>Acesso não autorizado</h1><p>Seu perfil não possui permissão para este setor.</p><a href="/index.html">Voltar ao login</a></main>';
      });
    }
  });
})();
