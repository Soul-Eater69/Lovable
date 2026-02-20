'use strict';

const router = require('express').Router();
const projectController = require('../controllers/project.controller');
const { authenticate } = require('../middleware/auth.middleware');
const {
  createProjectValidator,
  updateProjectValidator,
  paginationValidator,
} = require('../middleware/validation.middleware');

// All project routes require authentication
router.use(authenticate);

router.get('/',          paginationValidator, projectController.list);
router.post('/',         createProjectValidator, projectController.create);
router.get('/:id',       projectController.getById);
router.put('/:id',       updateProjectValidator, projectController.update);
router.delete('/:id',    projectController.delete);
router.get('/:id/messages', paginationValidator, projectController.getMessages);
router.get('/:id/export',   projectController.exportZip);

module.exports = router;
