/**
 * File Tree Module
 * Renders the project file tree and handles selection events.
 */

const FileTree = (() => {
  let _projectId   = null;
  let _onFileClick = null;
  let _openDirs    = new Set();

  const FILE_ICONS = {
    // Web
    html: '🌐', htm: '🌐',
    css: '🎨', scss: '🎨', sass: '🎨', less: '🎨',
    js: '📜', mjs: '📜', cjs: '📜',
    ts: '🔷', tsx: '🔷',
    jsx: '⚛️',
    json: '📋', jsonc: '📋',
    // Docs
    md: '📝', mdx: '📝', txt: '📄',
    // Config
    yaml: '⚙️', yml: '⚙️', toml: '⚙️', env: '🔑',
    // Backend
    py: '🐍', go: '🔵', rs: '🦀', java: '☕',
    // Media (treat as binary)
    png: '🖼️', jpg: '🖼️', jpeg: '🖼️', gif: '🖼️', svg: '🖼️', ico: '🖼️',
    // Archive
    zip: '📦',
    // Default
    default: '📄',
  };

  const DIR_ICON_CLOSED = '📁';
  const DIR_ICON_OPEN   = '📂';

  function getIcon(name, isDir) {
    if (isDir) return _openDirs.has(name) ? DIR_ICON_OPEN : DIR_ICON_CLOSED;
    const ext = (name.split('.').pop() || '').toLowerCase();
    return FILE_ICONS[ext] || FILE_ICONS.default;
  }

  /**
   * Initialise the file tree for a project.
   *
   * @param {string}   projectId
   * @param {Function} onFileClick  - called with filePath when a file is clicked
   */
  function init(projectId, onFileClick) {
    _projectId   = projectId;
    _onFileClick = onFileClick;
    render();
  }

  /**
   * Refresh the file tree from the server.
   */
  async function render() {
    const container = document.getElementById('file-tree');
    if (!container) return;

    try {
      const tree = await Api.getFileTree(_projectId);
      container.innerHTML = '';
      if (tree.length === 0) {
        container.innerHTML = '<div class="loading-state">No files yet</div>';
        return;
      }
      renderNodes(tree, container, 0);
    } catch (err) {
      container.innerHTML = `<div class="loading-state">Error loading files</div>`;
    }
  }

  /**
   * Render an array of tree nodes into a container element.
   *
   * @param {object[]} nodes
   * @param {Element}  container
   * @param {number}   depth
   */
  function renderNodes(nodes, container, depth) {
    for (const node of nodes) {
      const item = document.createElement('div');
      item.className = `tree-item ${node.type === 'directory' ? 'directory' : ''}`;
      item.style.paddingLeft = `${16 + depth * 12}px`;
      item.dataset.path = node.path;
      item.dataset.type = node.type;

      const icon = document.createElement('span');
      icon.className = 'tree-icon';
      icon.textContent = getIcon(node.name, node.type === 'directory');

      const name = document.createElement('span');
      name.className = 'tree-name';
      name.textContent = node.name;

      item.append(icon, name);
      container.appendChild(item);

      if (node.type === 'directory') {
        const childWrapper = document.createElement('div');
        childWrapper.className = 'tree-children';
        childWrapper.style.display = _openDirs.has(node.path) ? 'block' : 'none';
        container.appendChild(childWrapper);

        if (node.children && node.children.length > 0) {
          renderNodes(node.children, childWrapper, depth + 1);
        }

        item.addEventListener('click', () => {
          if (_openDirs.has(node.path)) {
            _openDirs.delete(node.path);
            childWrapper.style.display = 'none';
            icon.textContent = DIR_ICON_CLOSED;
          } else {
            _openDirs.add(node.path);
            childWrapper.style.display = 'block';
            icon.textContent = DIR_ICON_OPEN;
          }
        });
      } else {
        item.addEventListener('click', () => {
          // Update active state
          document.querySelectorAll('.tree-item').forEach((el) => el.classList.remove('active'));
          item.classList.add('active');
          if (_onFileClick) _onFileClick(node.path);
        });
      }
    }
  }

  /**
   * Set the active file in the tree (called when tab changes).
   *
   * @param {string} filePath
   */
  function setActive(filePath) {
    document.querySelectorAll('.tree-item').forEach((el) => {
      el.classList.toggle('active', el.dataset.path === filePath);
    });
  }

  return { init, render, setActive };
})();
