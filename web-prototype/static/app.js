/* GeneT Research Web 原型前端 */

const state = {
  user: null,
  sessions: [],
  files: [],
  activeSessionId: null,
  selectedFileIds: new Set(),
  busy: false,
};

async function api(path, options = {}) {
  const opts = {
    credentials: 'include',
    ...options,
    headers: {
      ...(options.body && !(options.body instanceof FormData)
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...(options.headers || {}),
    },
  };
  const res = await fetch(path, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    let detail = data.detail || data.message || res.statusText || '请求失败';
    if (Array.isArray(detail)) {
      detail = detail.map((d) => d.msg || JSON.stringify(d)).join('; ');
    }
    throw new Error(detail);
  }
  return data;
}

function $(id) {
  return document.getElementById(id);
}

function showAuth(err = '') {
  $('auth-view').classList.remove('hidden');
  $('app-view').classList.add('hidden');
  $('auth-error').textContent = err;
}

function showApp() {
  $('auth-view').classList.add('hidden');
  $('app-view').classList.remove('hidden');
  $('whoami').textContent = `${state.user.display_name} · ${state.user.profile_name}`;
  $('admin-block').classList.toggle('hidden', state.user.role !== 'admin');
}

function setStatus(text) {
  $('chat-status').textContent = text || '';
}

function renderSessions() {
  const el = $('session-list');
  el.innerHTML = '';
  for (const s of state.sessions) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'list-item' + (s.id === state.activeSessionId ? ' active' : '');
    btn.innerHTML = `<strong>${escapeHtml(s.title || '会话')}</strong><small>${escapeHtml(s.id)}</small>`;
    btn.onclick = () => void selectSession(s.id);
    el.appendChild(btn);
  }
}

function renderFiles() {
  const el = $('file-list');
  el.innerHTML = '';
  for (const f of state.files) {
    const row = document.createElement('div');
    row.className = 'file-row list-item';
    const checked = state.selectedFileIds.has(f.id);
    row.innerHTML = `
      <label>
        <input type="checkbox" ${checked ? 'checked' : ''} data-id="${escapeAttr(f.id)}" />
        ${escapeHtml(f.name)}
        <small>${formatSize(f.size)}</small>
      </label>
      <button type="button" class="ghost" data-dl="${escapeAttr(f.id)}">下载</button>
      <button type="button" class="ghost danger" data-del="${escapeAttr(f.id)}">删</button>
    `;
    row.querySelector('input').onchange = (e) => {
      if (e.target.checked) state.selectedFileIds.add(f.id);
      else state.selectedFileIds.delete(f.id);
      renderAttachBar();
    };
    row.querySelector('[data-dl]').onclick = () => {
      window.open(`/api/files/${encodeURIComponent(f.id)}/download`, '_blank');
    };
    row.querySelector('[data-del]').onclick = () => void deleteFile(f.id);
    el.appendChild(row);
  }
  renderAttachBar();
}

function renderAttachBar() {
  const ids = [...state.selectedFileIds];
  $('attach-bar').textContent = ids.length
    ? `将引用 ${ids.length} 个文件: ${ids.join(', ')}`
    : '未选择引用文件';
}

function renderMessages(messages) {
  const el = $('messages');
  el.innerHTML = '';
  for (const m of messages) {
    if (m.role !== 'user' && m.role !== 'assistant') continue;
    const div = document.createElement('div');
    div.className = `bubble ${m.role}`;
    div.textContent = m.content || '';
    el.appendChild(div);
  }
  el.scrollTop = el.scrollHeight;
}

function escapeHtml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
function escapeAttr(s) {
  return escapeHtml(s).replaceAll("'", '&#39;');
}
function formatSize(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

async function refreshSessions() {
  const data = await api('/api/sessions');
  state.sessions = data.sessions || [];
  renderSessions();
}

async function refreshFiles() {
  const data = await api('/api/files');
  state.files = data.files || [];
  renderFiles();
}

async function refreshUsers() {
  if (state.user?.role !== 'admin') return;
  const data = await api('/api/users');
  const el = $('user-list');
  el.innerHTML = '';
  for (const u of data.users || []) {
    const row = document.createElement('div');
    row.className = 'list-item';
    row.innerHTML = `
      <strong>${escapeHtml(u.username)}</strong>
      <small>${escapeHtml(u.profile_name)} · ${escapeHtml(u.role)}</small>
      <button type="button" class="ghost danger" data-uid="${escapeAttr(u.id)}">删除</button>
    `;
    const del = row.querySelector('button');
    del.disabled = u.id === state.user.id;
    del.onclick = () => void deleteUser(u.id);
    el.appendChild(row);
  }
}

async function selectSession(id) {
  state.activeSessionId = id;
  const s = state.sessions.find((x) => x.id === id);
  $('chat-title').textContent = s?.title || id;
  $('btn-delete-session').classList.remove('hidden');
  renderSessions();
  const data = await api(`/api/sessions/${encodeURIComponent(id)}/messages`);
  renderMessages(data.messages || []);
}

async function newSession() {
  const data = await api('/api/sessions', {
    method: 'POST',
    body: JSON.stringify({ title: '新会话' }),
  });
  await refreshSessions();
  await selectSession(data.session.id);
}

async function deleteSession() {
  if (!state.activeSessionId) return;
  if (!confirm('删除当前会话？')) return;
  await api(`/api/sessions/${encodeURIComponent(state.activeSessionId)}`, {
    method: 'DELETE',
  });
  state.activeSessionId = null;
  $('chat-title').textContent = '选择或新建会话';
  $('btn-delete-session').classList.add('hidden');
  renderMessages([]);
  await refreshSessions();
}

async function deleteFile(id) {
  if (!confirm('删除该文件？')) return;
  await api(`/api/files/${encodeURIComponent(id)}`, { method: 'DELETE' });
  state.selectedFileIds.delete(id);
  await refreshFiles();
}

async function deleteUser(id) {
  if (!confirm('删除用户将同时删除其 GeneT Profile 与文件，确认？')) return;
  await api(`/api/users/${encodeURIComponent(id)}`, { method: 'DELETE' });
  await refreshUsers();
}

async function sendMessage(ev) {
  ev.preventDefault();
  if (state.busy) return;
  if (!state.activeSessionId) {
    await newSession();
  }
  const input = $('composer-input');
  const text = input.value.trim();
  const fileIds = [...state.selectedFileIds];
  if (!text && !fileIds.length) return;

  state.busy = true;
  $('btn-send').disabled = true;
  setStatus('GeneT Research 处理中…');
  renderMessages([
    ...[...document.querySelectorAll('.bubble')].map((b) => ({
      role: b.classList.contains('user') ? 'user' : 'assistant',
      content: b.textContent,
    })),
    { role: 'user', content: text || '(引用文件)' },
  ]);
  input.value = '';

  try {
    const data = await api('/api/chat', {
      method: 'POST',
      body: JSON.stringify({
        session_id: state.activeSessionId,
        message: text,
        file_ids: fileIds,
      }),
    });
    const msgs = await api(
      `/api/sessions/${encodeURIComponent(state.activeSessionId)}/messages`,
    );
    if ((msgs.messages || []).length) {
      renderMessages(msgs.messages);
    } else {
      renderMessages([
        { role: 'user', content: text },
        { role: 'assistant', content: data.reply || '(空回复)' },
      ]);
    }
    setStatus('完成');
    await refreshSessions();
  } catch (err) {
    setStatus('');
    alert(err.message || String(err));
  } finally {
    state.busy = false;
    $('btn-send').disabled = false;
  }
}

async function bootstrap() {
  try {
    const data = await api('/api/auth/me');
    state.user = data.user;
    showApp();
    await refreshSessions();
    await refreshFiles();
    await refreshUsers();
  } catch {
    showAuth();
  }
}

$('tab-login').onclick = () => {
  $('tab-login').classList.add('active');
  $('tab-register').classList.remove('active');
  $('login-form').classList.remove('hidden');
  $('register-form').classList.add('hidden');
};
$('tab-register').onclick = () => {
  $('tab-register').classList.add('active');
  $('tab-login').classList.remove('active');
  $('register-form').classList.remove('hidden');
  $('login-form').classList.add('hidden');
};

$('login-form').onsubmit = async (ev) => {
  ev.preventDefault();
  const fd = new FormData(ev.target);
  try {
    const data = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        username: fd.get('username'),
        password: fd.get('password'),
      }),
    });
    state.user = data.user;
    showApp();
    await refreshSessions();
    await refreshFiles();
    await refreshUsers();
  } catch (err) {
    showAuth(err.message);
  }
};

$('register-form').onsubmit = async (ev) => {
  ev.preventDefault();
  const fd = new FormData(ev.target);
  try {
    const data = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username: fd.get('username'),
        password: fd.get('password'),
        display_name: fd.get('display_name') || '',
      }),
    });
    state.user = data.user;
    showApp();
    await refreshSessions();
    await refreshFiles();
    await refreshUsers();
  } catch (err) {
    showAuth(err.message);
  }
};

$('btn-logout').onclick = async () => {
  await api('/api/auth/logout', { method: 'POST', body: '{}' });
  state.user = null;
  state.activeSessionId = null;
  showAuth();
};

$('btn-new-session').onclick = () => void newSession();
$('btn-delete-session').onclick = () => void deleteSession();
$('composer').onsubmit = (ev) => void sendMessage(ev);

$('file-input').onchange = async (ev) => {
  const file = ev.target.files?.[0];
  if (!file) return;
  const fd = new FormData();
  fd.append('file', file);
  try {
    await api('/api/files/upload', { method: 'POST', body: fd });
    await refreshFiles();
  } catch (err) {
    alert(err.message);
  } finally {
    ev.target.value = '';
  }
};

$('admin-create-form').onsubmit = async (ev) => {
  ev.preventDefault();
  const fd = new FormData(ev.target);
  try {
    await api('/api/users', {
      method: 'POST',
      body: JSON.stringify({
        username: fd.get('username'),
        password: fd.get('password'),
      }),
    });
    ev.target.reset();
    await refreshUsers();
  } catch (err) {
    alert(err.message);
  }
};

void bootstrap();
