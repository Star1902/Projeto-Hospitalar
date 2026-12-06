"use strict";

const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const PDFDocument = require("pdfkit");

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const FRONTEND_DIR = path.join(__dirname, "../frontend");
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const DB_FILE = path.join(DATA_DIR, "db.json");
const SEED_DB_FILE = path.join(__dirname, "db.json");

app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));
app.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

function emptyDB() {
  return { usuarios: [], pacientes: [], triagens: [], consultas: [], tv_chamada: null, tv_historico: [], estoque: [], estoque_historico: [] };
}
function ensureDB() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    let initial = emptyDB();
    if (fs.existsSync(SEED_DB_FILE)) {
      try { initial = { ...initial, ...JSON.parse(fs.readFileSync(SEED_DB_FILE, "utf8")) }; }
      catch (error) { console.error("Erro ao ler banco inicial:", error.message); }
    }
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2));
  }
}
function readDB() {
  ensureDB();
  const db = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
  for (const [key, value] of Object.entries(emptyDB())) if (db[key] === undefined || db[key] === null) db[key] = value;
  return db;
}
function writeDB(db) {
  ensureDB();
  const temp = DB_FILE + ".tmp";
  fs.writeFileSync(temp, JSON.stringify(db, null, 2));
  fs.renameSync(temp, DB_FILE);
}
function nextId(items) { return items.reduce((max, item) => Math.max(max, Number(item.id) || 0), Date.now() - 1) + 1; }

// Mantém o administrador já existente. Em uma instalação nova, cria admin / 123.
{
  const db = readDB();
  let admin = db.usuarios.find(u => String(u.usuario || "").trim().toLowerCase() === "admin");
  if (!admin) db.usuarios.push({ usuario: "admin", senha: "123", tipo: "admin", nome: "Administrador" });
  else admin.tipo = "admin";
  writeDB(db);
}

// Sessões por token: aceito tanto em cookie quanto no cabeçalho Bearer.
const sessions = new Map();
function getToken(req) {
  const auth = req.headers.authorization || "";
  if (/^Bearer\s+/i.test(auth)) return auth.replace(/^Bearer\s+/i, "").trim();
  const cookie = (req.headers.cookie || "").split(";").map(v => v.trim()).find(v => v.startsWith("sentinela_token="));
  return cookie ? decodeURIComponent(cookie.slice("sentinela_token=".length)) : null;
}
function setSessionCookie(res, token) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Set-Cookie", `sentinela_token=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=28800${secure}`);
}
function clearSessionCookie(res) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Set-Cookie", `sentinela_token=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`);
}
function auth(req, res, next) {
  const token = getToken(req);
  const session = token && sessions.get(token);
  if (!session) return res.status(401).json({ erro: "Sessão não encontrada. Entre novamente." });
  req.usuario = session;
  req.token = token;
  next();
}
function adminOnly(req, res, next) {
  if (!["admin", "administrador"].includes(String(req.usuario?.tipo || "").toLowerCase()))
    return res.status(403).json({ erro: "Acesso permitido somente ao administrador." });
  next();
}

// Login e sessão
app.post("/login", (req, res) => {
  const usuario = String(req.body?.usuario || "").trim();
  const senha = String(req.body?.senha || "");
  if (!usuario || !senha) return res.status(400).json({ erro: "Informe usuário e senha." });
  const db = readDB();
  const user = db.usuarios.find(u => String(u.usuario || "").trim().toLowerCase() === usuario.toLowerCase() && String(u.senha) === senha);
  if (!user) return res.status(401).json({ erro: "Usuário ou senha inválidos." });
  const tipo = String(user.tipo || "").trim().toLowerCase();
  const destinations = { admin: "/admin.html", administrador: "/admin.html", triagem: "/triagem.html", medico: "/medico.html", atendimento: "/atendimento.html", almoxarifado: "/almoxarifado.html", medicacoes: "/medicacoes.html" };
  const redirecionamento = destinations[tipo];
  if (!redirecionamento) return res.status(403).json({ erro: "Tipo de usuário não reconhecido." });
  const token = crypto.randomBytes(32).toString("hex");
  const session = { usuario: user.usuario, tipo, nome: user.nome || user.usuario };
  sessions.set(token, session);
  setSessionCookie(res, token);
  res.json({ ...session, token, redirecionamento });
});
app.get("/me", auth, (req, res) => res.json(req.usuario));
app.get("/verificar-login", auth, (req, res) => res.json({ autenticado: true, ...req.usuario }));
app.get("/admin/acesso", auth, adminOnly, (req, res) => res.json({ autorizado: true, ...req.usuario }));
app.post("/logout", (req, res) => {
  const token = getToken(req);
  if (token) sessions.delete(token);
  clearSessionCookie(res);
  res.json({ sucesso: true });
});

// Protege a página administrativa no servidor também.
app.get("/admin.html", auth, adminOnly, (req, res) => res.sendFile(path.join(FRONTEND_DIR, "admin.html")));

// Administração de usuários
app.get("/usuarios", auth, adminOnly, (req, res) => {
  const db = readDB();
  res.json(db.usuarios.map(({ senha, ...user }) => user));
});
app.post("/usuarios", auth, adminOnly, (req, res) => {
  const nome = String(req.body?.nome || "").trim();
  const usuario = String(req.body?.usuario || "").trim();
  const senha = String(req.body?.senha || "");
  const tipo = String(req.body?.tipo || "").trim().toLowerCase();
  if (!nome || !usuario || !senha || !tipo) return res.status(400).json({ erro: "Preencha nome, usuário, senha e setor." });
  if (/\s/.test(usuario)) return res.status(400).json({ erro: "O usuário não pode conter espaços." });
  if (senha.length < 8) return res.status(400).json({ erro: "A senha precisa ter pelo menos 8 caracteres." });
  const db = readDB();
  if (db.usuarios.some(u => String(u.usuario).toLowerCase() === usuario.toLowerCase())) return res.status(409).json({ erro: "Já existe um usuário com esse login." });
  const novo = { nome, usuario, senha, tipo };
  db.usuarios.push(novo); writeDB(db);
  const { senha: omitida, ...publicUser } = novo;
  res.status(201).json(publicUser);
});
app.delete("/usuarios/:login", auth, adminOnly, (req, res) => {
  const db = readDB();
  const index = db.usuarios.findIndex(u => String(u.usuario).toLowerCase() === decodeURIComponent(req.params.login).toLowerCase());
  if (index < 0) return res.status(404).json({ erro: "Usuário não encontrado." });
  if (String(db.usuarios[index].usuario).toLowerCase() === "admin") return res.status(400).json({ erro: "O administrador principal não pode ser removido." });
  db.usuarios.splice(index, 1); writeDB(db); res.json({ mensagem: "Usuário removido." });
});
app.get("/admin/indicadores", auth, adminOnly, (req, res) => {
  const db = readDB();
  res.json({ usuarios: db.usuarios.length, pacientes: db.pacientes.length, triagens: db.triagens.length, consultas: db.consultas.length, itensEstoque: db.estoque.length, estoqueBaixo: db.estoque.filter(i => Number(i.quantidade) <= 5).length });
});

// Atendimento e triagem
app.post("/atendimento", auth, (req, res) => {
  const db = readDB();
  const paciente = { id: nextId(db.pacientes), nome: req.body.nome, cpf: req.body.cpf, tipo: req.body.tipo, status: "triagem", createdAt: new Date().toISOString() };
  db.pacientes.push(paciente); writeDB(db); res.status(201).json(paciente);
});
app.get("/pacientes", auth, (req, res) => res.json(readDB().pacientes));
app.post("/triagem", auth, (req, res) => {
  const db = readDB();
  let risco = req.body.risco;
  const temperatura = Number(req.body.temperatura);
  if (Number.isFinite(temperatura) && temperatura >= 39) risco = "vermelho";
  else if (Number.isFinite(temperatura) && temperatura >= 38) risco = "amarelo";
  else if (!risco) risco = "verde";
  const triagem = { id: nextId(db.triagens), nome: req.body.nome, sintoma: req.body.sintoma, temperatura: req.body.temperatura, alergia: req.body.alergia, observacao: req.body.observacao, risco, status: "aguardando_medico", createdAt: new Date().toISOString() };
  db.triagens.push(triagem); writeDB(db); res.status(201).json(triagem);
});
app.get("/triagens", auth, (req, res) => res.json(readDB().triagens));

// TV e consultas
app.post("/tv/chamar", auth, (req, res) => {
  const db = readDB();
  const chamada = { id: String(Date.now()), localTipo: req.body.localTipo, localNumero: req.body.localNumero, paciente: req.body.paciente, hora: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) };
  db.tv_chamada = chamada; db.tv_historico.unshift(chamada); db.tv_historico = db.tv_historico.slice(0, 5); writeDB(db); res.json(chamada);
});
app.get("/tv/chamada", (req, res) => { const db = readDB(); res.json({ chamada: db.tv_chamada, historico: db.tv_historico }); });
app.get("/lista-medicacoes", auth, (req, res) => res.json(["Dipirona", "Paracetamol", "Ibuprofeno", "Amoxicilina", "Azitromicina", "Loratadina", "Omeprazol", "Buscopan", "Dramin", "Soro fisiológico"]));
app.post("/consulta", auth, (req, res) => {
  const db = readDB();
  const consulta = { id: nextId(db.consultas), paciente: req.body.paciente, diagnostico: req.body.diagnostico, medicacao: req.body.medicacao, obs: req.body.obs, createdAt: new Date().toISOString() };
  db.consultas.push(consulta); writeDB(db); res.status(201).json(consulta);
});
app.get("/medicacoes", auth, (req, res) => res.json(readDB().consultas));

// Estoque / almoxarifado
app.get("/estoque", auth, (req, res) => res.json(readDB().estoque.sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"))));
app.get("/estoque/historico", auth, (req, res) => res.json(readDB().estoque_historico.slice(0, 100)));
app.post("/estoque", auth, (req, res) => {
  const nome = String(req.body.nome || "").trim();
  const quantidade = Number(req.body.quantidade);
  const unidade = String(req.body.unidade || "unidades").trim();
  const categoria = String(req.body.categoria || "Geral").trim();
  if (!nome) return res.status(400).json({ erro: "Informe o nome do item." });
  if (!Number.isInteger(quantidade) || quantidade <= 0) return res.status(400).json({ erro: "A quantidade deve ser um inteiro maior que zero." });
  const db = readDB();
  let item = db.estoque.find(m => String(m.nome).toLocaleLowerCase("pt-BR") === nome.toLocaleLowerCase("pt-BR"));
  const tipo = item ? "reposicao" : "entrada";
  if (item) item.quantidade = Number(item.quantidade || 0) + quantidade;
  else { item = { id: nextId(db.estoque), nome, quantidade, unidade, categoria, createdAt: new Date().toISOString() }; db.estoque.push(item); }
  db.estoque_historico.unshift({ id: Date.now(), tipo, nome: item.nome, quantidade, unidade: item.unidade, responsavel: req.usuario.nome || req.usuario.usuario, createdAt: new Date().toISOString() });
  writeDB(db); res.status(201).json({ mensagem: "Estoque atualizado.", medicamento: item });
});
app.patch("/estoque/:id", auth, (req, res) => {
  const quantidade = Number(req.body.quantidade);
  if (!Number.isInteger(quantidade) || quantidade === 0) return res.status(400).json({ erro: "Informe uma quantidade inteira diferente de zero." });
  const db = readDB(); const item = db.estoque.find(m => Number(m.id) === Number(req.params.id));
  if (!item) return res.status(404).json({ erro: "Item não encontrado." });
  const novoTotal = Number(item.quantidade || 0) + quantidade;
  if (novoTotal < 0) return res.status(400).json({ erro: "O estoque não pode ficar negativo." });
  item.quantidade = novoTotal;
  db.estoque_historico.unshift({ id: Date.now(), tipo: quantidade > 0 ? "reposicao" : "saida", nome: item.nome, quantidade: Math.abs(quantidade), unidade: item.unidade, responsavel: req.usuario.nome || req.usuario.usuario, createdAt: new Date().toISOString() });
  writeDB(db); res.json({ mensagem: "Estoque atualizado.", medicamento: item });
});
app.delete("/estoque/:id", auth, (req, res) => {
  const db = readDB(); const index = db.estoque.findIndex(m => Number(m.id) === Number(req.params.id));
  if (index < 0) return res.status(404).json({ erro: "Item não encontrado." });
  const [removido] = db.estoque.splice(index, 1); writeDB(db); res.json({ mensagem: "Item removido.", medicamento: removido });
});

// Geração do PDF de alta
app.post("/gerar-pdf-alta", auth, (req, res) => {
  const d = req.body || {};
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", "inline; filename=alta-hospitalar.pdf");
  const pdf = new PDFDocument({ size: "A4", margin: 50 });
  pdf.pipe(res);
  pdf.fontSize(20).text("HOSPITAL SENTINELA", { align: "center" });
  pdf.moveDown().fontSize(15).text("Relatório de Alta Médica", { align: "center" });
  pdf.moveDown(2).fontSize(11);
  for (const [label, value] of [["Paciente", d.nome], ["CPF", d.cpf], ["Temperatura", d.temperatura], ["Alergias", d.alergia], ["Diagnóstico", d.diagnostico], ["Medicação", d.medicacao], ["Observações", d.obs]]) {
    pdf.font("Helvetica-Bold").text(`${label}: `, { continued: true }); pdf.font("Helvetica").text(String(value || "Não informado")); pdf.moveDown(0.5);
  }
  pdf.moveDown(3).text(`Emitido em ${new Date().toLocaleString("pt-BR")}`, { align: "right" });
  pdf.end();
});

// Arquivos estáticos e rotas base
app.use(express.static(FRONTEND_DIR));
app.get("/", (req, res) => res.sendFile(path.join(FRONTEND_DIR, "index.html")));
app.get("/health", (req, res) => res.json({ status: "ok" }));
app.use((err, req, res, next) => { console.error("Erro no servidor:", err); res.status(500).json({ erro: "Erro interno do servidor." }); });

ensureDB();
app.listen(PORT, "0.0.0.0", () => console.log(`Hospital Sentinela ativo na porta ${PORT}`));
