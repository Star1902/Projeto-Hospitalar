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
  window.fetch = function (resource, options) {
    options = options || {};
    const headers = new Headers(options.headers || {});
    const token = localStorage.getItem("hospital_token");
    if (token && !headers.has("Authorization")) headers.set("Authorization", "Bearer " + token);
    options.headers = headers;
    options.credentials = options.credentials || "same-origin";
    return nativeFetch(resource, options);
  };
  window.hospitalVerificarSessao = async function () {
    const token = localStorage.getItem("hospital_token");
    if (!token) return null;
    try {
      const response = await nativeFetch("/me", { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
      if (!response.ok) throw new Error("Sessão inválida");
      const user = await response.json();
      const allowed = roleByPage[path];
      if (allowed && !allowed.includes(String(user.tipo || "").toLowerCase())) return null;
      localStorage.setItem("hospital_user", JSON.stringify(user));
      return user;
    } catch (e) {
      return null;
    }
  };
  window.hospitalLogout = async function () {
    try { await window.fetch("/logout", { method: "POST" }); } catch (_) {}
    localStorage.removeItem("hospital_token");
    localStorage.removeItem("hospital_user");
    location.replace("/index.html");
  };
  if (publicPages.includes(path)) return;
  if (!localStorage.getItem("hospital_token")) { location.replace("/index.html?motivo=login"); return; }
  window.hospitalVerificarSessao().then(user => {
    if (!user) {
      localStorage.removeItem("hospital_token");
      localStorage.removeItem("hospital_user");
      location.replace("/index.html?motivo=login");
    }
  });
})();
