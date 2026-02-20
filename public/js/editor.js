/**
 * Code Editor + Preview Module
 *
 * Manages:
 * - Open file tabs
 * - Code textarea (simple syntax-aware textarea)
 * - Live preview iframe (blob URL rendering)
 * - Save / unsaved state tracking
 */

const Editor = (() => {
  let _projectId   = null;
  let _openTabs    = [];     // Array of { path, content, dirty }
  let _activeTab   = null;   // path string
  let _previewMode = 'preview'; // 'preview' | 'code'

  // ── Public API ──────────────────────────────────────────────────────────────

  function init(projectId) {
    _projectId = projectId;
    _openTabs  = [];
    _activeTab = null;
    renderTabs();
    _getEl('code-editor').value = '';
    _getEl('open-file-name').textContent = '';
    _getEl('lang-badge').textContent = '';
  }

  /**
   * Open a file in the editor. If already open, switch to its tab.
   *
   * @param {string} filePath
   */
  async function openFile(filePath) {
    // If already open, just activate
    const existing = _openTabs.find((t) => t.path === filePath);
    if (existing) {
      _activateTab(filePath);
      return;
    }

    try {
      const file = await Api.readFile(_projectId, filePath);
      _openTabs.push({ path: filePath, content: file.content, dirty: false, language: file.language });
      _activateTab(filePath);
    } catch (err) {
      Toast.error(`Could not open ${filePath}: ${err.message}`);
    }
  }

  /**
   * Refresh all open tabs (called after AI applies changes).
   */
  async function refreshOpenFiles() {
    for (const tab of _openTabs) {
      try {
        const file = await Api.readFile(_projectId, tab.path);
        tab.content = file.content;
        tab.dirty   = false;
      } catch {/* file may have been deleted */}
    }
    if (_activeTab) {
      const tab = _openTabs.find((t) => t.path === _activeTab);
      if (tab) _renderCodeContent(tab);
    }
    renderTabs();
  }

  /**
   * Save the currently active file.
   */
  async function saveActive() {
    const tab = _openTabs.find((t) => t.path === _activeTab);
    if (!tab) return;

    const currentContent = _getEl('code-editor').value;
    try {
      await Api.writeFile(_projectId, tab.path, currentContent);
      tab.content = currentContent;
      tab.dirty   = false;
      renderTabs();
      Toast.success('Saved');
      if (_previewMode === 'preview') refreshPreview();
    } catch (err) {
      Toast.error(`Save failed: ${err.message}`);
    }
  }

  /**
   * Toggle between code and preview mode.
   *
   * @param {'preview'|'code'} mode
   */
  function setMode(mode) {
    _previewMode = mode;
    const codePaneEl    = _getEl('code-pane');
    const previewPaneEl = _getEl('preview-pane');
    const previewBtn    = _getEl('preview-toggle');
    const codeBtn       = _getEl('code-toggle');

    if (mode === 'preview') {
      codePaneEl.style.display    = 'none';
      previewPaneEl.style.display = 'flex';
      previewBtn.classList.add('active');
      codeBtn.classList.remove('active');
      refreshPreview();
    } else {
      codePaneEl.style.display    = 'flex';
      previewPaneEl.style.display = 'none';
      codeBtn.classList.add('active');
      previewBtn.classList.remove('active');
    }
  }

  /**
   * Refresh the preview iframe with current project files.
   * We fetch index.html and inject it into the iframe via a blob URL.
   */
  async function refreshPreview() {
    const iframe  = _getEl('preview-iframe');
    const overlay = _getEl('preview-overlay');
    const urlEl   = _getEl('preview-url');

    overlay.classList.remove('hidden');

    try {
      // Fetch the main HTML file
      let htmlContent;
      try {
        const file = await Api.readFile(_projectId, 'index.html');
        htmlContent = file.content;
      } catch {
        // Try src/index.html for React projects
        const file = await Api.readFile(_projectId, 'src/main.jsx');
        htmlContent = `<!DOCTYPE html>
<html><body>
<div id="root"><p style="font-family:sans-serif;padding:2rem;color:#94a3b8">
React preview: open in a local dev server with <code>npm run dev</code>
</p></div></body></html>`;
      }

      // Revoke previous blob URL to avoid memory leaks
      if (iframe._blobUrl) URL.revokeObjectURL(iframe._blobUrl);

      const blob = new Blob([htmlContent], { type: 'text/html' });
      const blobUrl = URL.createObjectURL(blob);
      iframe._blobUrl = blobUrl;

      iframe.src = blobUrl;
      urlEl.textContent = 'preview://project';

      iframe.onload = () => {
        overlay.classList.add('hidden');
      };
    } catch {
      overlay.classList.add('hidden');
    }
  }

  // ── Private ──────────────────────────────────────────────────────────────────

  function _activateTab(filePath) {
    _activeTab = filePath;
    const tab  = _openTabs.find((t) => t.path === filePath);
    if (!tab) return;

    _renderCodeContent(tab);
    renderTabs();
    FileTree.setActive(filePath);

    // Update header
    _getEl('open-file-name').textContent = filePath;
    _getEl('lang-badge').textContent = tab.language || '';
  }

  function _renderCodeContent(tab) {
    const textarea = _getEl('code-editor');
    textarea.value = tab.content || '';

    // Show/hide save button
    const saveBtn = _getEl('save-file-btn');
    saveBtn.classList.toggle('hidden', !tab.dirty);

    // Tab-key handling — insert 2 spaces instead of moving focus
    textarea.onkeydown = (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        const start = textarea.selectionStart;
        const end   = textarea.selectionEnd;
        textarea.value = textarea.value.substring(0, start) + '  ' + textarea.value.substring(end);
        textarea.selectionStart = textarea.selectionEnd = start + 2;
      }
      // Ctrl+S to save
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        saveActive();
      }
    };

    // Track dirty state
    textarea.oninput = () => {
      const currentTab = _openTabs.find((t) => t.path === _activeTab);
      if (!currentTab) return;
      const isDirty = textarea.value !== currentTab.content;
      if (isDirty !== currentTab.dirty) {
        currentTab.dirty = isDirty;
        renderTabs();
        _getEl('save-file-btn').classList.toggle('hidden', !isDirty);
      }
    };
  }

  function renderTabs() {
    const container = _getEl('editor-tabs');
    container.innerHTML = '';

    for (const tab of _openTabs) {
      const el = document.createElement('div');
      el.className = `editor-tab ${tab.path === _activeTab ? 'active' : ''}`;
      el.title = tab.path;

      const name = document.createElement('span');
      name.textContent = tab.path.split('/').pop() + (tab.dirty ? ' ●' : '');

      const close = document.createElement('span');
      close.className = 'editor-tab-close';
      close.textContent = '✕';
      close.title = 'Close tab';
      close.addEventListener('click', (e) => {
        e.stopPropagation();
        _closeTab(tab.path);
      });

      el.append(name, close);
      el.addEventListener('click', () => _activateTab(tab.path));
      container.appendChild(el);
    }
  }

  function _closeTab(filePath) {
    const idx = _openTabs.findIndex((t) => t.path === filePath);
    if (idx === -1) return;

    _openTabs.splice(idx, 1);

    if (_activeTab === filePath) {
      const next = _openTabs[idx] || _openTabs[idx - 1] || null;
      _activeTab = next ? next.path : null;
      if (_activeTab) {
        _activateTab(_activeTab);
      } else {
        _getEl('code-editor').value = '';
        _getEl('open-file-name').textContent = '';
        _getEl('lang-badge').textContent = '';
      }
    }
    renderTabs();
  }

  function _getEl(id) { return document.getElementById(id); }

  return { init, openFile, refreshOpenFiles, saveActive, setMode, refreshPreview };
})();
