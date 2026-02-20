/**
 * Main Application Module
 *
 * Orchestrates the entire single-page application:
 * - Client-side routing (hash-based for simplicity)
 * - Auth state management
 * - Dashboard logic
 * - Editor lifecycle
 * - Toast notifications (global utility)
 */

// ══════════════════════════════════════════════════════════════════════════════
// TOAST UTILITY — Global notification system
// ══════════════════════════════════════════════════════════════════════════════

const Toast = (() => {
  let _container;

  function _init() {
    _container = document.getElementById('toast-container');
  }

  function _show(message, type = 'info', duration = 4000) {
    if (!_container) _init();

    const icons = { success: '✓', error: '✕', info: 'ℹ', warning: '⚠' };

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `<span>${icons[type] || ''}</span><span>${message}</span>`;
    _container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity .3s ease';
      setTimeout(() => toast.remove(), 300);
    }, duration);
  }

  return {
    success: (msg) => _show(msg, 'success'),
    error:   (msg) => _show(msg, 'error', 6000),
    info:    (msg) => _show(msg, 'info'),
    warning: (msg) => _show(msg, 'warning'),
  };
})();

// ══════════════════════════════════════════════════════════════════════════════
// APP STATE
// ══════════════════════════════════════════════════════════════════════════════

const App = (() => {
  let _currentView  = null;
  let _currentUser  = null;
  let _currentProject = null;

  // ── Router ──────────────────────────────────────────────────────────────────

  function _navigate(view, data = {}) {
    // Hide all views
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));

    const el = document.getElementById(`${view}-view`);
    if (el) el.classList.add('active');

    _currentView = view;

    if (view === 'dashboard') _loadDashboard();
    if (view === 'editor' && data.project) _loadEditor(data.project);
  }

  // ── Init ────────────────────────────────────────────────────────────────────

  async function init() {
    _bindGlobalEvents();

    // Check if user is already logged in
    const stored = Api.getStoredUser();
    const token  = Api.getToken();

    if (stored && token) {
      const verified = await Api.verifyToken();
      if (verified && verified.valid) {
        _currentUser = verified.user;
        _navigate('dashboard');
        return;
      }
    }

    _navigate('auth');
  }

  // ── Auth View ───────────────────────────────────────────────────────────────

  function _bindGlobalEvents() {
    // ── Auth tab switching ──────────────────────────────────────────────────
    document.querySelectorAll('.auth-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab;
        document.querySelectorAll('.auth-tab').forEach((b) => b.classList.remove('active'));
        document.querySelectorAll('.auth-form').forEach((f) => f.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById(`${tab}-form`).classList.add('active');
      });
    });

    // ── Login form ──────────────────────────────────────────────────────────
    document.getElementById('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const email    = document.getElementById('login-email').value;
      const password = document.getElementById('login-password').value;
      const errEl    = document.getElementById('login-error');
      const btn      = e.target.querySelector('button[type=submit]');

      _setButtonLoading(btn, true);
      errEl.classList.add('hidden');

      try {
        const { user } = await Api.login(email, password);
        _currentUser = user;
        _navigate('dashboard');
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('hidden');
      } finally {
        _setButtonLoading(btn, false);
      }
    });

    // ── Register form ───────────────────────────────────────────────────────
    document.getElementById('register-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const username = document.getElementById('reg-username').value;
      const email    = document.getElementById('reg-email').value;
      const password = document.getElementById('reg-password').value;
      const errEl    = document.getElementById('register-error');
      const btn      = e.target.querySelector('button[type=submit]');

      _setButtonLoading(btn, true);
      errEl.classList.add('hidden');

      try {
        const { user } = await Api.register(email, username, password);
        _currentUser = user;
        _navigate('dashboard');
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('hidden');
      } finally {
        _setButtonLoading(btn, false);
      }
    });

    // ── Logout ──────────────────────────────────────────────────────────────
    document.getElementById('logout-btn').addEventListener('click', () => {
      Chat.disconnect();
      Api.logout();
      _currentUser    = null;
      _currentProject = null;
      _navigate('auth');
    });

    // ── Create project ──────────────────────────────────────────────────────
    document.getElementById('create-project-btn').addEventListener('click', async () => {
      const input    = document.getElementById('new-project-input').value.trim();
      const framework = document.getElementById('new-project-framework').value;
      if (!input) { Toast.info('Describe what you want to build first'); return; }

      const btn = document.getElementById('create-project-btn');
      _setButtonLoading(btn, true);

      try {
        // Use the first sentence as the project name
        const name = input.split(/[.!?]/)[0].slice(0, 80) || 'New Project';
        const project = await Api.createProject(name, input, framework);
        document.getElementById('new-project-input').value = '';
        _currentProject = project;
        _navigate('editor', { project });

        // Immediately send the description to the AI
        setTimeout(() => Chat.sendMessage(input), 800);
      } catch (err) {
        Toast.error(err.message);
      } finally {
        _setButtonLoading(btn, false);
      }
    });

    // Allow Ctrl+Enter to submit new project
    document.getElementById('new-project-input').addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        document.getElementById('create-project-btn').click();
      }
    });

    // ── Back to dashboard ───────────────────────────────────────────────────
    document.getElementById('back-to-dashboard').addEventListener('click', () => {
      Chat.disconnect();
      _navigate('dashboard');
    });

    // ── Export ──────────────────────────────────────────────────────────────
    document.getElementById('export-btn').addEventListener('click', () => {
      if (!_currentProject) return;
      Api.exportProject(_currentProject.id);
      Toast.success('Preparing download...');
    });

    // ── Preview / Code toggle ───────────────────────────────────────────────
    document.getElementById('preview-toggle').addEventListener('click', () => Editor.setMode('preview'));
    document.getElementById('code-toggle').addEventListener('click', () => Editor.setMode('code'));
    document.getElementById('refresh-preview-btn').addEventListener('click', () => Editor.refreshPreview());

    // ── Chat input ──────────────────────────────────────────────────────────
    const chatInput = document.getElementById('chat-input');
    const sendBtn   = document.getElementById('send-btn');

    sendBtn.addEventListener('click', () => {
      Chat.sendMessage(chatInput.value);
      chatInput.value = '';
      _resizeChatInput(chatInput);
    });

    chatInput.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        sendBtn.click();
      }
    });

    chatInput.addEventListener('input', () => _resizeChatInput(chatInput));

    // ── Suggestion chips (static ones in HTML) ──────────────────────────────
    document.querySelectorAll('.suggestion-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        chatInput.value = btn.dataset.msg;
        chatInput.focus();
      });
    });

    // ── Clear chat ──────────────────────────────────────────────────────────
    document.getElementById('clear-chat-btn').addEventListener('click', () => {
      if (confirm('Clear chat history display? (Server history is kept)')) {
        Chat.clear();
      }
    });

    // ── Save file (Ctrl+S) ───────────────────────────────────────────────────
    document.getElementById('save-file-btn').addEventListener('click', () => Editor.saveActive());

    // ── New file modal ───────────────────────────────────────────────────────
    document.getElementById('new-file-btn').addEventListener('click', () => {
      document.getElementById('new-file-modal').classList.remove('hidden');
      document.getElementById('new-file-path').focus();
    });

    document.getElementById('cancel-new-file').addEventListener('click', () => {
      document.getElementById('new-file-modal').classList.add('hidden');
    });

    document.getElementById('confirm-new-file').addEventListener('click', async () => {
      const filePath = document.getElementById('new-file-path').value.trim();
      if (!filePath || !_currentProject) return;

      try {
        await Api.writeFile(_currentProject.id, filePath, '');
        await FileTree.render();
        await Editor.openFile(filePath);
        document.getElementById('new-file-modal').classList.add('hidden');
        document.getElementById('new-file-path').value = '';
        Toast.success(`Created ${filePath}`);
      } catch (err) {
        Toast.error(err.message);
      }
    });

    // Close modal on backdrop click
    document.querySelector('.modal-backdrop').addEventListener('click', () => {
      document.getElementById('new-file-modal').classList.add('hidden');
    });
  }

  // ── Dashboard ───────────────────────────────────────────────────────────────

  async function _loadDashboard() {
    if (_currentUser) {
      document.getElementById('username-display').textContent = `@${_currentUser.username || _currentUser.email}`;
    }

    const grid    = document.getElementById('project-grid');
    const loading = document.getElementById('projects-loading');
    const countEl = document.getElementById('project-count');

    grid.innerHTML = '';
    loading.style.display = 'block';
    grid.appendChild(loading);

    try {
      const projects = await Api.listProjects();
      loading.style.display = 'none';
      countEl.textContent = projects.length;

      if (projects.length === 0) {
        grid.innerHTML = `
          <div class="loading-state" style="grid-column:1/-1">
            No projects yet — describe your first app above!
          </div>`;
        return;
      }

      for (const project of projects) {
        grid.appendChild(_buildProjectCard(project));
      }
    } catch (err) {
      loading.textContent = 'Error loading projects';
      Toast.error(err.message);
    }
  }

  function _buildProjectCard(project) {
    const card = document.createElement('div');
    card.className = 'project-card';

    const icons = { html: '🌐', react: '⚛️', vue: '💚', nextjs: '▲', express: '🚀', svelte: '🔥' };

    card.innerHTML = `
      <div class="project-card-icon">${icons[project.framework] || '📦'}</div>
      <div class="project-card-name">${_escHtml(project.name)}</div>
      <div class="project-card-desc">${_escHtml(project.description || 'No description')}</div>
      <div class="project-card-meta">
        <span class="project-card-framework">${project.framework}</span>
        <span>${_relativeTime(project.updated_at)}</span>
      </div>`;

    card.addEventListener('click', async () => {
      try {
        const fullProject = await Api.getProject(project.id);
        _currentProject = fullProject;
        _navigate('editor', { project: fullProject });
      } catch (err) {
        Toast.error(err.message);
      }
    });

    return card;
  }

  // ── Editor ───────────────────────────────────────────────────────────────────

  async function _loadEditor(project) {
    _currentProject = project;

    // Set project name in topbar
    document.getElementById('editor-project-name').textContent = project.name;

    // Init modules
    Editor.init(project.id);
    FileTree.init(project.id, (path) => {
      Editor.openFile(path);
      Editor.setMode('code');
    });

    Chat.connect(project.id);

    // Load message history
    try {
      const messages = await Api.getMessages(project.id, 50, 0);
      if (messages.length > 0) {
        await Chat.loadHistory(messages);
      }
    } catch {/* not critical */}

    // Open the main file by default
    const tree = await Api.getFileTree(project.id).catch(() => []);
    const mainFile = _findMainFile(tree);
    if (mainFile) {
      await Editor.openFile(mainFile);
    }

    // Start in preview mode
    Editor.setMode('preview');
  }

  // ── Utility ──────────────────────────────────────────────────────────────────

  function _findMainFile(tree) {
    const flat = _flattenTree(tree);
    const candidates = ['index.html', 'src/main.jsx', 'src/App.jsx', 'src/main.tsx', 'src/App.tsx'];
    for (const c of candidates) {
      if (flat.find((f) => f.path === c)) return c;
    }
    return flat.find((f) => f.type === 'file')?.path || null;
  }

  function _flattenTree(nodes) {
    return nodes.flatMap((n) =>
      n.type === 'directory' ? [n, ..._flattenTree(n.children || [])] : [n]
    );
  }

  function _setButtonLoading(btn, loading) {
    const text    = btn.querySelector('.btn-text');
    const spinner = btn.querySelector('.btn-spinner');
    btn.disabled  = loading;
    if (text)    text.classList.toggle('hidden', loading);
    if (spinner) spinner.classList.toggle('hidden', !loading);
  }

  function _resizeChatInput(el) {
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 150) + 'px';
  }

  function _relativeTime(dateStr) {
    const diff = Date.now() - new Date(dateStr).getTime();
    if (diff < 60000)       return 'just now';
    if (diff < 3600000)     return `${Math.floor(diff / 60000)}m ago`;
    if (diff < 86400000)    return `${Math.floor(diff / 3600000)}h ago`;
    return `${Math.floor(diff / 86400000)}d ago`;
  }

  function _escHtml(str) {
    const d = document.createElement('div');
    d.appendChild(document.createTextNode(str || ''));
    return d.innerHTML;
  }

  return { init };
})();

// ── Bootstrap ────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => App.init());
