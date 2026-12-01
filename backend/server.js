const express = require("express");
const fs = require("fs");
const path = require("path");
const cors = require("cors");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;
const FRONTEND_DIR = path.join(__dirname, "../frontend");

// No Render, configure DATA_DIR=/var/data para usar o disco persistente.
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const DB_FILE = path.join(DATA_DIR, "db.json");
const SEED_DB_FILE = path.join(__dirname, "db.json");

app.use(cors());
app.use(express.json({ limit: "1mb" }));


function emptyDB() {
  return {
    usuarios: [], pacientes: [], triagens: [], consultas: [],
    tv_chamada: null, tv_historico: [], estoque: [], estoque_historico: [], triagens_lixeira: []
  };
}

function ensureDB() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    let initial = emptyDB();
    if (fs.existsSync(SEED_DB_FILE)) {
      try { initial = { ...initial, ...JSON.parse(fs.readFileSync(SEED_DB_FILE, "utf8")) }; }
      catch (err) { console.error("Não foi possível ler o banco inicial:", err.message); }
    }
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2));
  }
}

function readDB() {
  ensureDB();
  try {
    const db = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
    const defaults = emptyDB();
    for (const key of Object.keys(defaults)) {
      if (db[key] === undefined || db[key] === null) db[key] = defaults[key];
    }
    return db;
  } catch (err) {
    console.error("Erro ao ler banco de dados:", err);
    throw new Error("Não foi possível ler os dados do sistema.");
  }
}

function writeDB(db) {
  ensureDB();
  const tempFile = DB_FILE + ".tmp";
  fs.writeFileSync(tempFile, JSON.stringify(db, null, 2));
  fs.renameSync(tempFile, DB_FILE);
}

function nextId(items) {
  return items.reduce((max, item) => Math.max(max, Number(item.id) || 0), Date.now() - 1) + 1;
}


// AUTENTICAÇÃO: tokens HMAC assinados e senhas migradas para scrypt.
const TOKEN_SECRET = process.env.TOKEN_SECRET || (process.env.NODE_ENV === "production" ? null : "hospital-sentinela-dev-secret-change-me");
if (!TOKEN_SECRET) console.error("ATENÇÃO: configure TOKEN_SECRET nas variáveis de ambiente do Render.");
function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return `scrypt:${salt}:${hash}`;
}
function verifyPassword(password, stored) {
  if (String(stored).startsWith("scrypt:")) {
    const [, salt, expected] = String(stored).split(":");
    const actual = crypto.scryptSync(String(password), salt, 64);
    const expectedBuffer = Buffer.from(expected, "hex");
    return actual.length === expectedBuffer.length && crypto.timingSafeEqual(actual, expectedBuffer);
  }
  return String(password) === String(stored); // migração de contas antigas no primeiro login
}
function signToken(user) {
  const payload = Buffer.from(JSON.stringify({ sub: user.usuario, tipo: user.tipo, exp: Date.now() + 12 * 60 * 60 * 1000 })).toString("base64url");
  const signature = crypto.createHmac("sha256", TOKEN_SECRET || "missing-secret").update(payload).digest("base64url");
  return `${payload}.${signature}`;
}
function authenticate(req, res, next) {
  const cookieToken = String(req.headers.cookie || "").split(";").map(x => x.trim()).find(x => x.startsWith("hs_session="));
  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "") || (cookieToken ? decodeURIComponent(cookieToken.slice("hs_session=".length)) : "");
  if (!token || !TOKEN_SECRET) return res.status(401).json({ erro: "Autenticação necessária. Entre novamente." });
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return res.status(401).json({ erro: "Sessão inválida." });
  const expected = crypto.createHmac("sha256", TOKEN_SECRET).update(payload).digest();
  let received;
  try { received = Buffer.from(signature, "base64url"); } catch { return res.status(401).json({ erro: "Sessão inválida." }); }
  if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) return res.status(401).json({ erro: "Sessão inválida." });
  let data;
  try { data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")); } catch { return res.status(401).json({ erro: "Sessão inválida." }); }
  if (!data.exp || data.exp < Date.now()) return res.status(401).json({ erro: "Sua sessão expirou. Entre novamente." });
  const user = readDB().usuarios.find(u => u.usuario === data.sub);
  if (!user || user.tipo !== data.tipo) return res.status(401).json({ erro: "Usuário não autorizado." });
  req.user = { usuario: user.usuario, nome: user.nome || user.usuario, tipo: user.tipo };
  next();
}
function allow(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.tipo)) return res.status(403).json({ erro: "Você não tem permissão para acessar este recurso." });
    next();
  };
}
app.post("/logout", (req, res) => {
  res.setHeader("Set-Cookie", `hs_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${process.env.NODE_ENV === "production" ? "; Secure" : ""}`);
  res.json({ mensagem: "Sessão encerrada." });
});

// Bloqueia também o acesso direto às páginas HTML (não apenas às APIs).
const pageRoles = {
  "/admin.html": ["admin"], "/admin2.html": ["admin"],
  "/atendimento.html": ["atendimento","admin"], "/triagem.html": ["triagem","admin"],
  "/medico.html": ["medico","admin"], "/alta.html": ["medico","admin"],
  "/medicacoes.html": ["medico","medicacoes","admin"],
  "/almoxarifado.html": ["almoxarifado","admin"]
};
app.use((req, res, next) => {
  const roles = pageRoles[req.path];
  if (!roles) return next();
  authenticate(req, res, () => allow(...roles)(req, res, next));
});
app.use(express.static(FRONTEND_DIR));

function bootstrapAdmin() {
  const username = process.env.ADMIN_USER;
  const password = process.env.ADMIN_PASSWORD;
  if (!username || !password) return;
  const db = readDB();
  db.usuarios = db.usuarios.filter(u => !(u.senha === "123" && ["triagem","medico","atendimento"].includes(u.usuario)));
  const found = db.usuarios.find(u => u.usuario === username);
  if (!found) db.usuarios.push({ usuario: username, senha: hashPassword(password), nome: "Administrador", tipo: "admin" });
  else if (found.tipo !== "admin") { found.tipo = "admin"; found.senha = hashPassword(password); }
  else found.senha = hashPassword(password);
  writeDB(db);
}

// LOGIN
app.post("/login", (req, res) => {
  const db = readDB();
  const usuario = String(req.body.usuario || "").trim();
  const senha = String(req.body.senha || "");
  const user = db.usuarios.find(u => u.usuario.toLowerCase() === usuario.toLowerCase());
  if (!user || !verifyPassword(senha, user.senha)) return res.status(401).json({ erro: "Usuário ou senha inválidos." });
  if (!String(user.senha).startsWith("scrypt:")) user.senha = hashPassword(senha);
  writeDB(db);
  const token = signToken(user);
  res.setHeader("Set-Cookie", `hs_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=43200${process.env.NODE_ENV === "production" ? "; Secure" : ""}`);
  res.json({ token, usuario: user.usuario, nome: user.nome || user.usuario, tipo: user.tipo });
});
app.get("/me", authenticate, (req, res) => res.json(req.user));

// USUÁRIOS (cadastro e administração)
app.get("/usuarios", authenticate, allow("admin"), (req, res) => {
  const db = readDB();
  res.json(db.usuarios.map(({ senha, ...user }) => user));
});
app.post("/usuarios", authenticate, allow("admin"), (req, res) => {
  const usuario = String(req.body.usuario || "").trim();
  const senha = String(req.body.senha || "");
  const tipo = String(req.body.tipo || "").trim();
  if (!usuario || !senha || !tipo)
    return res.status(400).json({ erro: "Informe usuário, senha e setor." });
  const db = readDB();
  if (db.usuarios.some(u => u.usuario.toLowerCase() === usuario.toLowerCase()))
    return res.status(409).json({ erro: "Já existe um usuário com esse login." });
  if (senha.length < 8) return res.status(400).json({ erro: "A senha deve ter pelo menos 8 caracteres." });
  if (!["admin","atendimento","triagem","medico","almoxarifado","medicacoes","tv"].includes(tipo)) return res.status(400).json({ erro: "Setor inválido." });
  const novo = { usuario, senha: hashPassword(senha), tipo };
  if (req.body.nome) novo.nome = String(req.body.nome).trim();
  db.usuarios.push(novo); writeDB(db);
  const { senha: ignored, ...publicUser } = novo;
  res.status(201).json(publicUser);
});
app.delete("/usuarios/:login", authenticate, allow("admin"), (req, res) => {
  const db = readDB();
  const index = db.usuarios.findIndex(u => u.usuario === req.params.login);
  if (index < 0) return res.status(404).json({ erro: "Usuário não encontrado." });
  db.usuarios.splice(index, 1); writeDB(db);
  res.json({ mensagem: "Usuário removido." });
});

// ATENDIMENTO
app.post("/atendimento", authenticate, allow("atendimento","admin"), (req, res) => {
  const db = readDB();
  const paciente = {
    id: nextId(db.pacientes), nome: req.body.nome, cpf: req.body.cpf,
    tipo: req.body.tipo, status: "triagem", createdAt: new Date().toISOString()
  };
  db.pacientes.push(paciente); writeDB(db); res.json(paciente);
});
app.get("/pacientes", authenticate, allow("triagem","atendimento","admin"), (req, res) => res.json(readDB().pacientes));

// TRIAGEM
app.post("/triagem", authenticate, allow("triagem","admin"), (req, res) => {
  const db = readDB();
  let risco = req.body.risco;
  const temperatura = Number(req.body.temperatura);
  if (Number.isFinite(temperatura) && temperatura >= 39) risco = "vermelho";
  else if (Number.isFinite(temperatura) && temperatura >= 38) risco = "amarelo";
  else if (!risco) risco = "verde";
  const triagem = {
    id: nextId(db.triagens), nome: req.body.nome, sintoma: req.body.sintoma,
    temperatura: req.body.temperatura, alergia: req.body.alergia,
    observacao: req.body.observacao, risco, status: "aguardando_medico",
    createdAt: new Date().toISOString()
  };
  db.triagens.push(triagem); writeDB(db); res.json(triagem);
});
app.get("/triagens", authenticate, allow("triagem","medico","admin"), (req, res) => res.json(readDB().triagens));


// FLUXO DA TRIAGEM: somente registros concluídos podem ir para a lixeira.
app.patch("/triagens/:id/status", authenticate, allow("medico","triagem","admin"), (req, res) => {
  const allowed = ["aguardando_medico", "em_atendimento", "atendido"];
  const status = String(req.body.status || "");
  if (!allowed.includes(status)) return res.status(400).json({ erro: "Status inválido." });
  const db = readDB();
  const item = db.triagens.find(t => Number(t.id) === Number(req.params.id));
  if (!item) return res.status(404).json({ erro: "Triagem não encontrada." });
  item.status = status;
  item.updatedAt = new Date().toISOString();
  writeDB(db);
  res.json(item);
});
app.get("/triagens/lixeira", authenticate, allow("triagem","admin"), (req, res) => res.json(readDB().triagens_lixeira));
app.delete("/triagens/:id", authenticate, allow("triagem","admin"), (req, res) => {
  const db = readDB();
  const index = db.triagens.findIndex(t => Number(t.id) === Number(req.params.id));
  if (index < 0) return res.status(404).json({ erro: "Triagem não encontrada." });
  if (db.triagens[index].status !== "atendido") return res.status(409).json({ erro: "Somente pacientes atendidos podem ser excluídos." });
  const [item] = db.triagens.splice(index, 1);
  db.triagens_lixeira.unshift({ ...item, deletedAt: new Date().toISOString() });
  writeDB(db);
  res.json({ mensagem: "Registro movido para a lixeira." });
});
app.post("/triagens/:id/restaurar", authenticate, allow("triagem","admin"), (req, res) => {
  const db = readDB();
  const index = db.triagens_lixeira.findIndex(t => Number(t.id) === Number(req.params.id));
  if (index < 0) return res.status(404).json({ erro: "Registro não encontrado na lixeira." });
  const [item] = db.triagens_lixeira.splice(index, 1);
  item.status = "atendido"; delete item.deletedAt;
  db.triagens.push(item); writeDB(db);
  res.json({ mensagem: "Registro restaurado.", item });
});

// CHAMADAS DA TV
app.post("/tv/chamar", authenticate, allow("atendimento","triagem","medico","admin"), (req, res) => {
  const db = readDB();
  const chamada = {
    id: String(Date.now()), localTipo: req.body.localTipo,
    localNumero: req.body.localNumero, paciente: req.body.paciente,
    hora: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
  };
  db.tv_chamada = chamada;
  db.tv_historico.unshift(chamada);
  db.tv_historico = db.tv_historico.slice(0, 5);
  writeDB(db); res.json(chamada);
});
app.get("/tv/chamada", (req, res) => {
  const db = readDB();
  res.json({ chamada: db.tv_chamada, historico: db.tv_historico });
});

// MEDICAÇÕES E CONSULTAS
app.get("/lista-medicacoes", (req, res) => res.json([
  "Dipirona", "Paracetamol", "Ibuprofeno", "Amoxicilina", "Azitromicina",
  "Loratadina", "Omeprazol", "Buscopan", "Dramin", "Soro fisiológico"
]));
app.post("/consulta", authenticate, allow("medico","admin"), (req, res) => {
  const db = readDB();
  const consulta = {
    id: nextId(db.consultas), paciente: req.body.paciente,
    diagnostico: req.body.diagnostico, medicacao: req.body.medicacao,
    obs: req.body.obs, createdAt: new Date().toISOString()
  };
  db.consultas.push(consulta); writeDB(db); res.json(consulta);
});
app.get("/medicacoes", authenticate, allow("medico","medicacoes","admin"), (req, res) => res.json(readDB().consultas));

// ALMOXARIFADO / ESTOQUE
app.get("/estoque", authenticate, allow("almoxarifado","admin"), (req, res) => {
  const db = readDB();
  res.json([...db.estoque].sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR")));
});

app.get("/estoque/historico", authenticate, allow("almoxarifado","admin"), (req, res) => {
  const db = readDB();
  res.json(db.estoque_historico.slice(0, 50));
});

app.post("/estoque", authenticate, allow("almoxarifado","admin"), (req, res) => {
  const nome = String(req.body.nome || "").trim();
  const quantidade = Number(req.body.quantidade);
  const unidade = String(req.body.unidade || "unidades").trim();
  const categoria = String(req.body.categoria || "Geral").trim();
  if (!nome) return res.status(400).json({ erro: "Informe o nome do medicamento." });
  if (!Number.isInteger(quantidade) || quantidade <= 0)
    return res.status(400).json({ erro: "A quantidade deve ser um número inteiro maior que zero." });

  const db = readDB();
  let medicamento = db.estoque.find(m => m.nome.toLocaleLowerCase("pt-BR") === nome.toLocaleLowerCase("pt-BR"));
  let tipo = "entrada";
  if (medicamento) {
    medicamento.quantidade = Number(medicamento.quantidade || 0) + quantidade;
    tipo = "reposicao";
  } else {
    medicamento = { id: nextId(db.estoque), nome, quantidade, unidade, categoria, estoqueMinimo: Math.max(0, Number(req.body.estoqueMinimo) || 5), createdAt: new Date().toISOString() };
    db.estoque.push(medicamento);
  }
  db.estoque_historico.unshift({
    id: Date.now(), tipo, nome: medicamento.nome, quantidade,
    unidade: medicamento.unidade, responsavel: String(req.body.responsavel || "Almoxarifado"),
    observacao: "", createdAt: new Date().toISOString()
  });
  writeDB(db);
  res.status(201).json({ mensagem: tipo === "entrada" ? "Medicamento cadastrado com sucesso." : "Estoque atualizado com sucesso.", medicamento });
});


app.put("/estoque/:id", authenticate, allow("almoxarifado","admin"), (req, res) => {
  const db = readDB();
  const item = db.estoque.find(m => Number(m.id) === Number(req.params.id));
  if (!item) return res.status(404).json({ erro: "Material não encontrado." });
  const nome = String(req.body.nome || "").trim();
  if (!nome) return res.status(400).json({ erro: "Informe o nome do material." });
  item.nome = nome;
  item.unidade = String(req.body.unidade || item.unidade || "unidades").trim();
  item.categoria = String(req.body.categoria || item.categoria || "Geral").trim();
  if (req.body.estoqueMinimo !== undefined) item.estoqueMinimo = Math.max(0, Number(req.body.estoqueMinimo) || 0);
  item.updatedAt = new Date().toISOString();
  writeDB(db);
  res.json({ mensagem: "Material atualizado.", medicamento: item });
});

app.patch("/estoque/:id", authenticate, allow("almoxarifado","admin"), (req, res) => {
  const id = Number(req.params.id);
  const quantidade = Number(req.body.quantidade);
  if (!Number.isSafeInteger(id) || !Number.isInteger(quantidade) || quantidade === 0)
    return res.status(400).json({ erro: "Informe um item válido e uma quantidade inteira diferente de zero." });

  const db = readDB();
  const medicamento = db.estoque.find(m => Number(m.id) === id);
  if (!medicamento) return res.status(404).json({ erro: "Medicamento não encontrado." });
  const novoTotal = Number(medicamento.quantidade || 0) + quantidade;
  if (novoTotal < 0) return res.status(400).json({ erro: "A quantidade não pode deixar o estoque negativo." });

  medicamento.quantidade = novoTotal;
  db.estoque_historico.unshift({
    id: Date.now(), tipo: quantidade > 0 ? "reposicao" : "saida",
    nome: medicamento.nome, quantidade: Math.abs(quantidade),
    unidade: medicamento.unidade, responsavel: String(req.body.responsavel || "Almoxarifado"),
    observacao: String(req.body.observacao || ""), createdAt: new Date().toISOString()
  });
  writeDB(db);
  res.json({ mensagem: "Estoque atualizado com sucesso.", medicamento });
});

app.delete("/estoque/:id", authenticate, allow("almoxarifado","admin"), (req, res) => {
  const db = readDB();
  const index = db.estoque.findIndex(m => Number(m.id) === Number(req.params.id));
  if (index === -1) return res.status(404).json({ erro: "Medicamento não encontrado." });
  const [removido] = db.estoque.splice(index, 1);
  db.estoque_historico.unshift({ id: Date.now(), tipo: "exclusao", nome: removido.nome, quantidade: Number(removido.quantidade || 0), unidade: removido.unidade, responsavel: String(req.body?.responsavel || req.user?.usuario || "Almoxarifado"), observacao: "Item removido do cadastro", createdAt: new Date().toISOString() });
  writeDB(db);
  res.json({ mensagem: "Medicamento removido.", medicamento: removido });
});


app.get("/admin/indicadores", authenticate, allow("admin"), (req, res) => {
  const db = readDB();
  res.json({
    usuarios: db.usuarios.length,
    pacientes: db.pacientes.length,
    triagens: db.triagens.length,
    consultas: db.consultas.length,
    itensEstoque: db.estoque.length,
    estoqueBaixo: db.estoque.filter(i => Number(i.quantidade) <= Number(i.estoqueMinimo || 5)).length
  });
});

// SPA / página inicial
app.get("/", (req, res) => res.sendFile(path.join(FRONTEND_DIR, "index.html")));

app.get("/health", (req, res) => res.json({ status: "ok", service: "Hospital Sentinela" }));

app.use((req, res) => {
  res.status(404).json({ erro: "Rota não encontrada." });
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ erro: "Erro interno do servidor." });
});

ensureDB();
bootstrapAdmin();
app.listen(PORT, "0.0.0.0", () => {
  console.log(`Hospital Sentinela disponível na porta ${PORT}`);
});
