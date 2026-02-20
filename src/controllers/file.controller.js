'use strict';

const fileService = require('../services/file.service');

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

exports.getFileTree = asyncHandler(async (req, res) => {
  const tree = fileService.getFileTree(req.params.id);
  res.json({ success: true, data: { tree } });
});

exports.readFile = asyncHandler(async (req, res) => {
  // filePath is sent as a query param to avoid URL encoding issues with nested paths
  const { path: filePath } = req.query;
  if (!filePath) {
    return res.status(400).json({ success: false, error: 'path query param is required' });
  }
  const file = fileService.readFile(req.params.id, filePath);
  res.json({ success: true, data: { file } });
});

exports.writeFile = asyncHandler(async (req, res) => {
  const { path: filePath, content } = req.body;
  if (!filePath) {
    return res.status(400).json({ success: false, error: 'path is required' });
  }
  const file = fileService.writeFile(req.params.id, filePath, content || '');
  res.json({ success: true, data: { file } });
});

exports.deleteFile = asyncHandler(async (req, res) => {
  const { path: filePath } = req.body;
  if (!filePath) {
    return res.status(400).json({ success: false, error: 'path is required' });
  }
  fileService.deleteFile(req.params.id, filePath);
  res.json({ success: true, message: 'File deleted' });
});

exports.renameFile = asyncHandler(async (req, res) => {
  const { oldPath, newPath } = req.body;
  if (!oldPath || !newPath) {
    return res.status(400).json({ success: false, error: 'oldPath and newPath are required' });
  }
  const file = fileService.renameFile(req.params.id, oldPath, newPath);
  res.json({ success: true, data: { file } });
});
