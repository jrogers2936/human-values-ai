'use strict';

const CHAT_KEY = 'human-values-ai.chat.v1';
const NOTES_KEY = 'human-values-ai.notes.v1';
const byId = (id) => document.getElementById(id);

const loginView = byId('login-view');
const appView = byId('app-view');
const chatMessages = byId('chat-messages');
let messages = readStoredArray(CHAT_KEY);
let notes = readStoredArray(NOTES_KEY);

function readStoredArray(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function setStatus(id, text) {
  byId(id).textContent = text;
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers
    }
  });
  const result = response.status === 204 ? {} : await response.json();
  if (!response.ok) throw new Error(result.error || 'The request could not be completed.');
  return result;
}

function persist(key, value, statusId) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    setStatus(statusId, 'This browser could not save the latest change. Export your records if you need to keep them.');
  }
}

function showWorkspace(isSignedIn) {
  loginView.classList.toggle('hidden', isSignedIn);
  appView.classList.toggle('hidden', !isSignedIn);
  byId('logout-button').classList.toggle('hidden', !isSignedIn);
  if (isSignedIn) {
    renderMessages();
    renderNotes();
  }
}

function renderMessages() {
  chatMessages.replaceChildren();
  if (messages.length === 0) {
    const hint = document.createElement('p');
    hint.className = 'muted';
    hint.textContent = 'Start with a question, concern, or decision you are weighing.';
    chatMessages.append(hint);
    return;
  }
  for (const item of messages) {
    const bubble = document.createElement('article');
    bubble.className = `message ${item.role === 'user' ? 'user' : 'assistant'}`;
    const label = document.createElement('span');
    label.className = 'message-label';
    label.textContent = item.role === 'user' ? 'You' : 'Assistant';
    const content = document.createElement('p');
    content.className = 'message-content';
    content.textContent = item.content;
    bubble.append(label, content);
    chatMessages.append(bubble);
  }
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function renderNotes() {
  const list = byId('decision-notes');
  list.replaceChildren();
  for (const note of [...notes].reverse()) {
    const item = document.createElement('article');
    item.className = 'note-item';
    const title = document.createElement('h3');
    title.textContent = note.title;
    const time = document.createElement('time');
    const date = new Date(note.createdAt);
    time.dateTime = date.toISOString();
    time.textContent = date.toLocaleString();
    item.append(title, time);
    if (note.body) {
      const body = document.createElement('p');
      body.textContent = note.body;
      item.append(body);
    }
    list.append(item);
  }
}

byId('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = event.currentTarget.querySelector('button[type="submit"]');
  button.disabled = true;
  setStatus('login-status', '');
  try {
    await api('/api/login', {
      method: 'POST',
      body: JSON.stringify({ code: byId('access-code').value })
    });
    byId('access-code').value = '';
    showWorkspace(true);
  } catch (error) {
    setStatus('login-status', error.message);
  } finally {
    button.disabled = false;
  }
});

byId('logout-button').addEventListener('click', async () => {
  try {
    await api('/api/logout', { method: 'POST' });
    showWorkspace(false);
  } catch (error) {
    setStatus('login-status', error.message);
  }
});

byId('chat-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = byId('chat-input');
  const content = input.value.trim();
  if (!content) return;
  const button = byId('send-button');
  button.disabled = true;
  setStatus('chat-status', '');
  messages.push({ role: 'user', content });
  messages = messages.slice(-40);
  persist(CHAT_KEY, messages, 'chat-status');
  input.value = '';
  renderMessages();
  try {
    const result = await api('/api/chat', {
      method: 'POST',
      body: JSON.stringify({ messages: messages.slice(-20) })
    });
    messages.push({ role: 'assistant', content: result.answer });
    messages = messages.slice(-40);
    persist(CHAT_KEY, messages, 'chat-status');
    renderMessages();
  } catch (error) {
    setStatus('chat-status', `${error.message} Your message remains in the conversation.`);
  } finally {
    button.disabled = false;
    input.focus();
  }
});

byId('clear-chat-button').addEventListener('click', () => {
  if (!window.confirm('Clear this conversation from this browser?')) return;
  messages = [];
  persist(CHAT_KEY, messages, 'chat-status');
  setStatus('chat-status', '');
  renderMessages();
});

byId('note-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const title = byId('note-title').value.trim();
  const body = byId('note-body').value.trim();
  if (!title) return;
  notes.push({ title, body, createdAt: new Date().toISOString() });
  persist(NOTES_KEY, notes, 'notes-status');
  byId('note-form').reset();
  renderNotes();
});

byId('clear-notes-button').addEventListener('click', () => {
  if (!window.confirm('Clear all decision notes from this browser?')) return;
  notes = [];
  persist(NOTES_KEY, notes, 'notes-status');
  setStatus('notes-status', '');
  renderNotes();
});

byId('export-button').addEventListener('click', () => {
  const data = {
    exportedAt: new Date().toISOString(),
    chat: messages,
    decisionNotes: notes
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json'
  }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `human-values-ai-records-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
});

byId('chat-tab').addEventListener('click', () => {
  byId('chat-tab').classList.add('active');
  byId('chat-tab').setAttribute('aria-selected', 'true');
  byId('notes-tab').classList.remove('active');
  byId('notes-tab').setAttribute('aria-selected', 'false');
  byId('chat-panel').classList.remove('hidden');
  byId('notes-panel').classList.add('hidden');
});

byId('notes-tab').addEventListener('click', () => {
  byId('notes-tab').classList.add('active');
  byId('notes-tab').setAttribute('aria-selected', 'true');
  byId('chat-tab').classList.remove('active');
  byId('chat-tab').setAttribute('aria-selected', 'false');
  byId('notes-panel').classList.remove('hidden');
  byId('chat-panel').classList.add('hidden');
});

renderMessages();
renderNotes();
api('/api/session')
  .then(() => showWorkspace(true))
  .catch(() => showWorkspace(false));

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/service-worker.js').catch((error) => {
    console.error('The service worker could not be registered.', error);
  });
}
