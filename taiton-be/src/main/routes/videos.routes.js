const express = require('express');
const router = express.Router();
const videosController = require('../controllers/videos.controller');

// Videos CRUD & visibility endpoints
router.get('/videos', (req, res) => videosController.getVideos(req, res));
router.get('/videos/sub-categories', (req, res) => videosController.getSubCategories(req, res));
router.get('/videos/subcategories', (req, res) => videosController.getSubCategories(req, res));
router.get('/videos/:id', (req, res) => videosController.getVideoById(req, res));
router.post('/videos', (req, res) => videosController.createVideo(req, res));
router.put('/videos/:id', (req, res) => videosController.updateVideo(req, res));
router.patch('/videos/:id', (req, res) => videosController.updateVideo(req, res));
router.delete('/videos/:id', (req, res) => videosController.deleteVideo(req, res));
router.patch('/videos/:id/view', (req, res) => videosController.toggleView(req, res));
router.patch('/videos/:id/toggle-view', (req, res) => videosController.toggleView(req, res));

module.exports = router;
