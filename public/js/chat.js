/**
 * Chat Module
 *
 * Manages:
 * - WebSocket connection to the server
 * - Sending user messages
 * - Rendering streaming AI responses
 * - Displaying changed file chips
 */

const Chat = (() => {
  let _socket    = null;
  let _projectId = null;
  let _streaming = false;
  let _streamingEl = null; // The DOM element being streamed into

  // ── WebSocket Connection ──────────────────────────────────────────────────

  /**
   * Connect to the server via Socket.io and join the project room.
   *
   * @param {string} projectId
   */
  function connect(projectId) {
    _projectId = projectId;

    if (_socket) {
      _socket.disconnect();
    }

    _socket = io({ transports: ['websocket', 'polling'] });
    _updateWsIndicator('connecting');

    _socket.on('connect', () => {
      _updateWsIndicator('connected');
      // Authenticate and join the project room
      _socket.emit('join:project', {
        projectId,
        token: Api.getToken(),
      });
    });

    _socket.on('disconnect', () => {
      _updateWsIndicator('disconnected');
    });

    _socket.on('connect_error', () => {
      _updateWsIndicator('disconnected');
    });

    // ── AI stream events ────────────────────────────────────────────────────

    _socket.on('ai:stream:start', () => {
      _streaming = true;
      _streamingEl = _appendAssistantMessage('', true);
    });

    _socket.on('ai:stream:chunk', ({ chunk }) => {
      if (!_streamingEl) {
        _streamingEl = _appendAssistantMessage('', true);
      }
      const bubble = _streamingEl.querySelector('.message-bubble');
      if (bubble) bubble.textContent += chunk;
      _scrollToBottom();
    });

    _socket.on('ai:stream:done', ({ message, filesChanged, fileTree }) => {
      _streaming = false;

      // Replace streaming bubble with final parsed message
      if (_streamingEl) {
        const bubble = _streamingEl.querySelector('.message-bubble');
        if (bubble) bubble.textContent = message.content || '';
        _streamingEl.classList.remove('streaming');
      }

      // Show changed files
      if (filesChanged && filesChanged.length > 0) {
        _appendFilesChanged(filesChanged);
      }

      // Show suggestions
      if (message.suggestions && message.suggestions.length > 0) {
        _updateSuggestions(message.suggestions);
      }

      // Refresh file tree and open changed files
      if (filesChanged && filesChanged.length > 0) {
        FileTree.render();
        // Auto-open the first changed HTML/JSX/CSS file
        const mainFile = filesChanged.find((f) =>
          /\.(html|jsx|tsx|js|css)$/i.test(f)
        ) || filesChanged[0];
        if (mainFile) Editor.openFile(mainFile);
        Editor.refreshOpenFiles();
        Editor.refreshPreview();
      }

      _setInputEnabled(true);
      _streamingEl = null;
      _scrollToBottom();
    });

    _socket.on('ai:stream:error', ({ error }) => {
      _streaming = false;
      if (_streamingEl) {
        const bubble = _streamingEl.querySelector('.message-bubble');
        if (bubble) {
          bubble.textContent = `Error: ${error}`;
          bubble.style.color = '#fca5a5';
        }
        _streamingEl.classList.remove('streaming');
      }
      _setInputEnabled(true);
      _streamingEl = null;
    });

    _socket.on('error', ({ message }) => {
      Toast.error(message);
    });

    // ── Ping / keep-alive ───────────────────────────────────────────────────
    setInterval(() => {
      if (_socket && _socket.connected) _socket.emit('ping');
    }, 30000);
  }

  /**
   * Send a message to the AI.
   *
   * @param {string} text
   */
  function sendMessage(text) {
    if (!text.trim() || _streaming) return;

    const cleaned = text.trim();

    // Append user message to chat
    _appendUserMessage(cleaned);
    _setInputEnabled(false);
    _clearSuggestions();

    if (_socket && _socket.connected) {
      _socket.emit('ai:message', { projectId: _projectId, message: cleaned });
    } else {
      // Fallback to HTTP if WebSocket isn't available
      Toast.info('Using HTTP fallback (WebSocket disconnected)');
      Api.sendMessageHttp(_projectId, cleaned).then((result) => {
        _appendAssistantMessage(result.content);
        if (result.filesChanged && result.filesChanged.length > 0) {
          _appendFilesChanged(result.filesChanged);
          FileTree.render();
          Editor.refreshOpenFiles();
          Editor.refreshPreview();
        }
        _setInputEnabled(true);
      }).catch((err) => {
        Toast.error(err.message);
        _setInputEnabled(true);
      });
    }
  }

  /**
   * Load existing message history into the chat panel.
   *
   * @param {object[]} messages
   */
  async function loadHistory(messages) {
    const container = document.getElementById('chat-messages');
    // Clear the welcome message
    container.innerHTML = '';

    for (const msg of messages) {
      if (msg.role === 'user') {
        _appendUserMessage(msg.content);
      } else if (msg.role === 'assistant') {
        _appendAssistantMessage(msg.content, false);
        const files = msg.files_changed;
        if (files) {
          try {
            _appendFilesChanged(JSON.parse(files));
          } catch {/* ignore */}
        }
      }
    }
    _scrollToBottom();
  }

  /**
   * Clear the chat UI (not the server-side history).
   */
  function clear() {
    const container = document.getElementById('chat-messages');
    container.innerHTML = `
      <div class="chat-welcome">
        <div class="welcome-icon">✨</div>
        <p>Describe changes or features you want to add.<br />I'll update the code in real-time.</p>
      </div>`;
  }

  /**
   * Disconnect the WebSocket.
   */
  function disconnect() {
    if (_socket) {
      _socket.disconnect();
      _socket = null;
    }
  }

  // ── Private DOM helpers ───────────────────────────────────────────────────

  function _appendUserMessage(text) {
    const container = document.getElementById('chat-messages');
    const el = document.createElement('div');
    el.className = 'message user';
    el.innerHTML = `
      <div class="message-bubble">${_escHtml(text)}</div>
      <div class="message-meta">${_timeNow()}</div>`;
    container.appendChild(el);
    _scrollToBottom();
  }

  function _appendAssistantMessage(text, streaming = false) {
    const container = document.getElementById('chat-messages');

    // Remove welcome message on first response
    const welcome = container.querySelector('.chat-welcome');
    if (welcome) welcome.remove();

    const el = document.createElement('div');
    el.className = `message assistant ${streaming ? 'streaming' : ''}`;
    el.innerHTML = `
      <div class="message-bubble">${_escHtml(text)}</div>
      <div class="message-meta">Lovable · ${_timeNow()}</div>`;
    container.appendChild(el);
    _scrollToBottom();
    return el;
  }

  function _appendFilesChanged(files) {
    const container = document.getElementById('chat-messages');
    const el = document.createElement('div');
    el.className = 'message assistant';
    el.innerHTML = `<div class="files-changed">
      ${files.map((f) =>
        `<span class="file-chip" data-path="${_escHtml(f)}" title="Click to open">${_escHtml(f)}</span>`
      ).join('')}
    </div>`;
    container.appendChild(el);

    // Make chips clickable
    el.querySelectorAll('.file-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        Editor.openFile(chip.dataset.path);
        Editor.setMode('code');
        document.getElementById('code-toggle').classList.add('active');
        document.getElementById('preview-toggle').classList.remove('active');
      });
    });
    _scrollToBottom();
  }

  function _updateSuggestions(suggestions) {
    const container = document.getElementById('chat-suggestions');
    container.innerHTML = suggestions
      .slice(0, 4)
      .map((s) => `<button class="suggestion-chip" data-msg="${_escHtml(s)}">${_escHtml(s)}</button>`)
      .join('');
    // Re-attach listeners
    container.querySelectorAll('.suggestion-chip').forEach((btn) => {
      btn.addEventListener('click', () => sendMessage(btn.dataset.msg));
    });
  }

  function _clearSuggestions() {
    document.getElementById('chat-suggestions').innerHTML = '';
  }

  function _setInputEnabled(enabled) {
    const textarea = document.getElementById('chat-input');
    const sendBtn  = document.getElementById('send-btn');
    textarea.disabled = !enabled;
    sendBtn.disabled  = !enabled;
    if (enabled) textarea.focus();
  }

  function _scrollToBottom() {
    const container = document.getElementById('chat-messages');
    container.scrollTop = container.scrollHeight;
  }

  function _updateWsIndicator(state) {
    const el = document.getElementById('ws-indicator');
    el.className = `ws-indicator ${state}`;
    el.title = state === 'connected'
      ? 'Connected — real-time streaming active'
      : state === 'connecting'
        ? 'Connecting...'
        : 'Disconnected — will retry';
  }

  function _escHtml(str) {
    const d = document.createElement('div');
    d.appendChild(document.createTextNode(str));
    return d.innerHTML;
  }

  function _timeNow() {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  return { connect, sendMessage, loadHistory, clear, disconnect };
})();
