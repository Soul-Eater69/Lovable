/**
 * API Client
 *
 * Thin wrapper around fetch() that:
 * - Automatically injects the JWT Authorization header
 * - Normalises error responses into thrown Error objects
 * - Provides typed methods for each API endpoint
 */

const API_BASE = '/api';

const Api = (() => {
  // ── Internal helpers ──────────────────────────────────────────────────────

  function getToken() {
    return localStorage.getItem('auth_token');
  }

  function setToken(token) {
    localStorage.setItem('auth_token', token);
  }

  function removeToken() {
    localStorage.removeItem('auth_token');
    localStorage.removeItem('auth_user');
  }

  async function request(method, path, body = null) {
    const headers = { 'Content-Type': 'application/json' };
    const token = getToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const opts = { method, headers };
    if (body !== null) opts.body = JSON.stringify(body);

    const res = await fetch(`${API_BASE}${path}`, opts);
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      const err = new Error(data.error || `HTTP ${res.status}`);
      err.status = res.status;
      err.data   = data;
      throw err;
    }
    return data;
  }

  const get    = (path)        => request('GET',    path);
  const post   = (path, body)  => request('POST',   path, body);
  const put    = (path, body)  => request('PUT',    path, body);
  const del    = (path, body)  => request('DELETE', path, body);

  // ── Auth ──────────────────────────────────────────────────────────────────

  async function register(email, username, password) {
    const { data } = await post('/auth/register', { email, username, password });
    setToken(data.token);
    localStorage.setItem('auth_user', JSON.stringify(data.user));
    return data;
  }

  async function login(email, password) {
    const { data } = await post('/auth/login', { email, password });
    setToken(data.token);
    localStorage.setItem('auth_user', JSON.stringify(data.user));
    return data;
  }

  function logout() {
    removeToken();
  }

  async function verifyToken() {
    try {
      const { data } = await get('/auth/verify');
      return data;
    } catch {
      removeToken();
      return null;
    }
  }

  function getStoredUser() {
    try {
      return JSON.parse(localStorage.getItem('auth_user')) || null;
    } catch { return null; }
  }

  // ── Projects ──────────────────────────────────────────────────────────────

  async function listProjects() {
    const { data } = await get('/projects');
    return data.projects;
  }

  async function createProject(name, description, framework) {
    const { data } = await post('/projects', { name, description, framework });
    return data.project;
  }

  async function getProject(id) {
    const { data } = await get(`/projects/${id}`);
    return data.project;
  }

  async function deleteProject(id) {
    return del(`/projects/${id}`);
  }

  async function getMessages(projectId, limit = 50, offset = 0) {
    const { data } = await get(`/projects/${projectId}/messages?limit=${limit}&offset=${offset}`);
    return data.messages;
  }

  function exportProject(projectId) {
    // Trigger a file download by navigating to the export URL with the auth token
    const token = getToken();
    const a = document.createElement('a');
    a.href = `${API_BASE}/projects/${projectId}/export`;
    // The token is in the header, so we need a fetch-based download
    fetch(`${API_BASE}/projects/${projectId}/export`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.blob())
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        a.href = url;
        a.download = `project-${projectId}.zip`;
        a.click();
        URL.revokeObjectURL(url);
      });
  }

  // ── Files ─────────────────────────────────────────────────────────────────

  async function getFileTree(projectId) {
    const { data } = await get(`/files/${projectId}/tree`);
    return data.tree;
  }

  async function readFile(projectId, filePath) {
    const { data } = await get(
      `/files/${projectId}/read?path=${encodeURIComponent(filePath)}`
    );
    return data.file;
  }

  async function writeFile(projectId, filePath, content) {
    const { data } = await post(`/files/${projectId}/write`, { path: filePath, content });
    return data.file;
  }

  async function deleteFile(projectId, filePath) {
    return del(`/files/${projectId}/file`, { path: filePath });
  }

  async function renameFile(projectId, oldPath, newPath) {
    const { data } = await put(`/files/${projectId}/rename`, { oldPath, newPath });
    return data.file;
  }

  // ── AI (HTTP fallback) ────────────────────────────────────────────────────

  async function sendMessageHttp(projectId, message) {
    const { data } = await post(`/ai/${projectId}/message`, { message });
    return data;
  }

  return {
    // Token management
    getToken, setToken, removeToken, getStoredUser,
    // Auth
    register, login, logout, verifyToken,
    // Projects
    listProjects, createProject, getProject, deleteProject, getMessages, exportProject,
    // Files
    getFileTree, readFile, writeFile, deleteFile, renameFile,
    // AI
    sendMessageHttp,
  };
})();
