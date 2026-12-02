
const tokens = new Map();

function gerarToken() {
  return crypto.randomBytes(32).toString("hex");
}

function lerCookie(req, nome) {
  const cookies = req.headers.cookie || "";
  const cookie = cookies
    .split(";")
    .map(item => item.trim())
    .find(item => item.startsWith(nome + "="));

  return cookie ? cookie.substring(nome.length + 1) : null;
}

function definirCookie(res, token) {
  const secure =
    process.env.NODE_ENV === "production" ? "; Secure" : "";

  res.setHeader(
    "Set-Cookie",
    `sentinela_token=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=28800${secure}`
  );
}

function apagarCookie(res) {
  res.setHeader(
    "Set-Cookie",
    "sentinela_token=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0"
  );
}

function autenticar(req, res, next) {
  const token =
    lerCookie(req, "sentinela_token") ||
    req.headers.authorization?.replace(/^Bearer\s+/i, "");

  if (!token || !tokens.has(token)) {
    return res.status(401).json({
      erro: "Acesso não autorizado. Faça login novamente."
    });
  }

  req.usuario = tokens.get(token);
  req.token = token;

  next();
}

function somenteAdmin(req, res, next) {
  const tipo = String(req.usuario?.tipo || "")
    .trim()
    .toLowerCase();

  if (!["admin", "administrador"].includes(tipo)) {
    return res.status(403).json({
      erro: "Acesso permitido somente ao administrador."
    });
  }

  next();
}

// Garante que exista um administrador.
// Credenciais de demonstração: admin / 123.
let admin = db.usuarios.find(
  u => String(u.usuario || "").trim().toLowerCase() === "admin"
);

if (!admin) {
  db.usuarios.push({
    usuario: "admin",
    senha: "123",
    tipo: "admin"
  });

  writeDB();
  console.log("Administrador cadastrado.");
} else {
  admin.tipo = "admin";
  writeDB();
}

// LOGIN
app.post("/login", (req, res) => {
  const usuario = String(req.body.usuario || "").trim();
  const senha = String(req.body.senha || "");

  if (!usuario || !senha) {
    return res.status(400).json({
      erro: "Informe usuário e senha."
    });
  }

  const user = db.usuarios.find(u =>
    String(u.usuario || "").trim().toLowerCase() ===
      usuario.toLowerCase() &&
    String(u.senha) === senha
  );

  if (!user) {
    return res.status(401).json({
      erro: "Usuário ou senha inválidos."
    });
  }

  const tipo = String(user.tipo || "").trim().toLowerCase();

  const destinos = {
    admin: "/admin.html",
    administrador: "/admin.html",
    triagem: "/triagem.html",
    medico: "/medico.html",
    atendimento: "/atendimento.html"
  };

  const redirecionamento = destinos[tipo];

  if (!redirecionamento) {
    return res.status(403).json({
      erro: "Tipo de usuário não reconhecido."
    });
  }

  const token = gerarToken();

  tokens.set(token, {
    usuario: user.usuario,
    tipo
  });

  definirCookie(res, token);

  return res.json({
    usuario: user.usuario,
    tipo,
    redirecionamento
  });
});

// VERIFICA LOGIN
app.get("/verificar-login", autenticar, (req, res) => {
  res.json({
    autenticado: true,
    usuario: req.usuario.usuario,
    tipo: req.usuario.tipo
  });
});

// ACESSO ADMINISTRATIVO
app.get("/admin/acesso", autenticar, somenteAdmin, (req, res) => {
  res.json({
    autorizado: true,
    usuario: req.usuario.usuario,
    tipo: req.usuario.tipo
  });
});

// PÁGINA DO ADMINISTRADOR
app.get("/admin.html", autenticar, somenteAdmin, (req, res) => {
  const adminPath = path.join(frontendPath, "admin.html");

  if (!fs.existsSync(adminPath)) {
    return res.status(404).send("Arquivo admin.html não encontrado.");
  }

  res.sendFile(adminPath);
});

// LOGOUT
app.post("/logout", (req, res) => {
  const token = lerCookie(req, "sentinela_token");

  if (token) {
    tokens.delete(token);
  }

  apagarCookie(res);

  res.json({
    sucesso: true,
    mensagem: "Sessão encerrada."
  });
});
