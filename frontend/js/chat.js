(() => {
  const $ = (id) => document.getElementById(id);
  const nameInput = $('senderName');
  const sectorInput = $('senderSector');
  const identityPanel = $('identityPanel');
  const messageInput = $('messageInput');
  const sendButton = $('sendButton');
  const messagesList = $('messagesList');
  const messagesArea = $('messagesArea');
  const identityHint = $('identityHint');
  let identity = null;
  let newestId = 0;
  let loading = false;

  try {
    const saved = JSON.parse(localStorage.getItem('sentinelaChatIdentity') || 'null');
    if (saved && saved.nome && saved.setor) {
      identity = saved;
      nameInput.value = saved.nome;
      sectorInput.value = saved.setor;
      activateComposer();
    }
  } catch (_) {}

  function activateComposer() {
    messageInput.disabled = false;
    sendButton.disabled = false;
    identityHint.textContent = `Enviando como ${identity.nome} · ${identity.setor}`;
    identityPanel.classList.add('identity-saved');
  }

  $('saveIdentity').addEventListener('click', () => {
    const nome = nameInput.value.trim();
    const setor = sectorInput.value;
    if (!nome || !setor) {
      identityHint.textContent = 'Preencha seu nome e selecione seu setor.';
      (!nome ? nameInput : sectorInput).focus();
      return;
    }
    identity = { nome, setor };
    localStorage.setItem('sentinelaChatIdentity', JSON.stringify(identity));
    activateComposer();
  });

  function formatTime(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }

  function addMessage(message) {
    if (document.querySelector(`[data-message-id="${message.id}"]`)) return;
    const own = identity && message.nome === identity.nome && message.setor === identity.setor;
    const article = document.createElement('article');
    article.className = `message ${own ? 'message-own' : ''}`;
    article.dataset.messageId = String(message.id);
    const avatar = document.createElement('div');
    avatar.className = 'message-avatar';
    avatar.textContent = (message.nome || '?').trim().charAt(0).toUpperCase();
    const content = document.createElement('div');
    content.className = 'message-content';
    const meta = document.createElement('div');
    meta.className = 'message-meta';
    const author = document.createElement('strong');
    author.textContent = message.nome || 'Equipe';
    const sector = document.createElement('span');
    sector.className = 'sector-label';
    sector.textContent = message.setor || 'Hospital';
    const time = document.createElement('time');
    time.textContent = formatTime(message.hora);
    meta.append(author, sector, time);
    const bubble = document.createElement('p');
    bubble.className = 'message-bubble';
    bubble.textContent = message.texto;
    content.append(meta, bubble);
    article.append(avatar, content);
    messagesList.append(article);
    newestId = Math.max(newestId, Number(message.id) || 0);
  }

  async function loadMessages(initial = false) {
    if (loading) return;
    loading = true;
    try {
      const response = await fetch(`/chat/mensagens${initial ? '' : `?desde=${newestId}`}`, { cache: 'no-store' });
      if (!response.ok) throw new Error('Não foi possível carregar as mensagens.');
      const messages = await response.json();
      messages.forEach(addMessage);
      if (messages.length) {
        $('messagesArea').classList.add('has-messages');
        messagesArea.scrollTop = messagesArea.scrollHeight;
      }
    } catch (error) {
      identityHint.textContent = 'Não foi possível conectar ao chat. Verifique sua conexão.';
    } finally {
      loading = false;
    }
  }

  $('messageForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const texto = messageInput.value.trim();
    if (!identity || !texto) return;
    sendButton.disabled = true;
    try {
      const response = await fetch('/chat/mensagens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...identity, texto })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.erro || 'Falha ao enviar.');
      addMessage(result);
      $('messagesArea').classList.add('has-messages');
      messagesArea.scrollTop = messagesArea.scrollHeight;
      messageInput.value = '';
      messageInput.focus();
      identityHint.textContent = `Enviando como ${identity.nome} · ${identity.setor}`;
    } catch (error) {
      identityHint.textContent = error.message;
    } finally {
      sendButton.disabled = !identity;
    }
  });

  messageInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      $('messageForm').requestSubmit();
    }
  });

  loadMessages(true);
  setInterval(() => loadMessages(false), 2500);
})();
