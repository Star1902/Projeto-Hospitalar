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

  // Este projeto usa login local no backend (não emite token nem possui /me).
  // Mantém os dados devolvidos por /login e valida o perfil da página.
  window.hospitalVerificarSessao = async function () {
    try {
      const raw = localStorage.getItem("hospital_user");
      if (!raw) return null;
      const user = JSON.parse(raw);
      const tipo = String(user.tipo || "").trim().toLowerCase();
      const allowed = roleByPage[path];
      if (allowed && !allowed.includes(tipo)) return null;
      return user;
    } catch (e) {
      localStorage.removeItem("hospital_user");
      return null;
    }
  };

  window.hospitalLogout = function () {
    localStorage.removeItem("hospital_user");
    localStorage.removeItem("hospital_token");
    location.replace("/index.html");
  };

  if (!publicPages.includes(path)) {
    document.addEventListener("DOMContentLoaded", async function () {
      const user = await window.hospitalVerificarSessao();
      if (!user) { location.replace("/index.html?motivo=login"); return; }
      document.documentElement.style.visibility = "visible";
    });
  }
})();
