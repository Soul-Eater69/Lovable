'use strict';

const projectService = require('../services/project.service');

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

exports.list = asyncHandler(async (req, res) => {
  const projects = projectService.listByUser(req.user.userId);
  res.json({ success: true, data: { projects } });
});

exports.create = asyncHandler(async (req, res) => {
  const { name, description, framework } = req.body;
  const project = projectService.create(req.user.userId, { name, description, framework });
  res.status(201).json({ success: true, data: { project } });
});

exports.getById = asyncHandler(async (req, res) => {
  const project = projectService.getById(req.params.id, req.user.userId);
  res.json({ success: true, data: { project } });
});

exports.update = asyncHandler(async (req, res) => {
  const project = projectService.update(req.params.id, req.user.userId, req.body);
  res.json({ success: true, data: { project } });
});

exports.delete = asyncHandler(async (req, res) => {
  projectService.delete(req.params.id, req.user.userId);
  res.json({ success: true, message: 'Project deleted' });
});

exports.getMessages = asyncHandler(async (req, res) => {
  const { limit = 50, offset = 0 } = req.query;
  const messages = projectService.getMessages(
    req.params.id,
    req.user.userId,
    { limit: parseInt(limit, 10), offset: parseInt(offset, 10) }
  );
  res.json({ success: true, data: { messages } });
});

exports.exportZip = asyncHandler(async (req, res) => {
  projectService.exportZip(req.params.id, req.user.userId, res);
});
