const express = require('express');
const router = express.Router();
const webNotificationsController = require('../controllers/webNotifications.controller');

// Web Notifications CRUD & visibility endpoints
router.get('/web-notifications', (req, res) => webNotificationsController.getNotifications(req, res));
router.get('/web-notifications/:id', (req, res) => webNotificationsController.getNotificationById(req, res));
router.post('/web-notifications', (req, res) => webNotificationsController.createNotification(req, res));
router.put('/web-notifications/:id', (req, res) => webNotificationsController.updateNotification(req, res));
router.patch('/web-notifications/:id', (req, res) => webNotificationsController.updateNotification(req, res));
router.delete('/web-notifications/:id', (req, res) => webNotificationsController.deleteNotification(req, res));
router.patch('/web-notifications/:id/view', (req, res) => webNotificationsController.toggleView(req, res));

module.exports = router;

