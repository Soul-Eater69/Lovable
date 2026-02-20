'use strict';

const router = require('express').Router();
const fileController = require('../controllers/file.controller');
const { authenticate } = require('../middleware/auth.middleware');

router.use(authenticate);

router.get('/:id/tree',   fileController.getFileTree);
router.get('/:id/read',   fileController.readFile);     // ?path=src/App.jsx
router.post('/:id/write', fileController.writeFile);
router.delete('/:id/file', fileController.deleteFile);
router.put('/:id/rename', fileController.renameFile);

module.exports = router;
