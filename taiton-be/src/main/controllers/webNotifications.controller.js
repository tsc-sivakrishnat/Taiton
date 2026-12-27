const jwt = require('jsonwebtoken');
const { pool } = require('../../resources/connection');
const webNotificationsService = require('../services/webNotifications.service');

function extractUserFromReq(req) {
  if (req?.user) return req.user;
  const authHeader = req?.headers?.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    try {
      const secret = process.env.JWT_SECRET || 'dev-only-change-in-production';
      const decoded = jwt.verify(token, secret);
      if (decoded) return decoded;
    } catch {
      try {
        const decoded = jwt.decode(token);
        if (decoded) return decoded;
      } catch {}
    }
  }
  return null;
}

async function getUserFullName(req) {
  const user = extractUserFromReq(req);
  const userEmail = user?.email;
  const userId = user?.id;

  if (userEmail || userId) {
    try {
      const [uRows] = await pool.execute(
        'SELECT full_name FROM tb_board_users WHERE LOWER(email) = LOWER(?) OR id = ? LIMIT 1',
        [String(userEmail || ''), Number(userId) || 0]
      );
      if (uRows.length > 0 && uRows[0].full_name) {
        return uRows[0].full_name;
      }
    } catch (e) {
      console.error('[WebNotificationsController.getUserFullName] Error:', e.message);
    }
  }
  return user?.fullName || user?.full_name || user?.displayName || user?.email || 'User';
}

function normalizeRole(r) {
  const s = String(r || '').toLowerCase().trim().replace(/\s+/g, '_');
  if (s === 'org_admin' || s === 'organization_admin') return 'organization_admin';
  if (s === 'super_admin' || s === 'sys_admin' || s === 'system_admin') return 'super_admin';
  if (s === 'super_employee') return 'super_employee';
  if (s === 'employee' || s === 'employee_2') return 'employee';
  return s;
}

async function evaluateWebNotificationApprovalRule({ orgCode, title, insertId, req, action = 'created' }) {
  try {
    const user = extractUserFromReq(req);
    const userRole = user?.role || user?.roleCode || user?.role_code || 'organization_admin';
    const userId = user?.id || 0;
    const userName = await getUserFullName(req);

    const normUserRole = normalizeRole(userRole);
    const rawUserRole = String(userRole || '').toLowerCase().trim().replace(/[\s-]+/g, '_');

    const [ruleRows] = await pool.execute(
      `SELECT r.*, cr.route as route_path, cr.page as route_name FROM tb_org_rules r
       LEFT JOIN tb_config_routes cr ON r.route_id = cr.id
       WHERE LOWER(r.org_code) = LOWER(?) AND r.status = 'active'
       ORDER BY r.id DESC`,
      [orgCode]
    );

    const matchingResourceRules = ruleRows.filter((rule) => {
      const routeStr = String(rule.route_path || '').toLowerCase();
      const routeName = String(rule.route_name || '').toLowerCase();
      return routeStr.includes('web-notification') || routeName.includes('web notification');
    });

    let hasMatchingMakerRule = false;
    const allCheckerRoles = [];

    for (const rule of matchingResourceRules) {
      let makerRoles = [];
      try {
        makerRoles = typeof rule.maker_role_ids === 'string'
          ? JSON.parse(rule.maker_role_ids)
          : (rule.maker_role_ids || []);
      } catch {
        makerRoles = typeof rule.maker_role_ids === 'string' ? rule.maker_role_ids.split(',').map((s) => s.trim()) : [];
      }
      const normMakerRoles = makerRoles.map(normalizeRole);
      const rawMakerRoles = makerRoles.map((m) => String(m || '').toLowerCase().trim().replace(/[\s-]+/g, '_'));

      if (
        normMakerRoles.includes('*') ||
        normMakerRoles.includes('all') ||
        normMakerRoles.includes(normUserRole) ||
        rawMakerRoles.includes(rawUserRole)
      ) {
        hasMatchingMakerRule = true;
        let checkers = [];
        try {
          checkers = typeof rule.check_role_ids === 'string'
            ? JSON.parse(rule.check_role_ids)
            : (rule.check_role_ids || []);
        } catch {
          checkers = typeof rule.check_role_ids === 'string' ? rule.check_role_ids.split(',').map((s) => s.trim()) : [];
        }
        allCheckerRoles.push(...checkers);
      }
    }

    if (!hasMatchingMakerRule) {
      return 'ready_to_live';
    }

    const actionVerb = String(action || '').toLowerCase() === 'edited' ? 'Edited' : 'Created';
    const notifAction = actionVerb === 'Edited' ? 'edited' : 'created';

    await pool.execute(
      `INSERT INTO tb_org_approvals (org_code, table_name, type, title, record_id, maker, maker_name, message, approval_status)
       VALUES (?, 'tb_web_notifications', 'web_notification', ?, ?, ?, ?, ?, 'pending')`,
      [orgCode, title, insertId, userId, userName, `${actionVerb} notification "${title}" and submitted for approval`]
    );

    if (allCheckerRoles.length > 0) {
      try {
        const rawCheckers = allCheckerRoles.map((r) => String(r || '').toLowerCase().trim().replace(/[\s-]+/g, '_'));
        const normCheckers = allCheckerRoles.map(normalizeRole);
        const allCheckerTerms = Array.from(new Set([...rawCheckers, ...normCheckers]));
        const placeholders = allCheckerTerms.map(() => '?').join(',');

        const [checkerUsers] = await pool.execute(
          `SELECT id FROM tb_board_users WHERE LOWER(org_code) = LOWER(?) AND LOWER(role) IN (${placeholders})`,
          [orgCode, ...allCheckerTerms]
        );

        const notifMsg = `Approval required: ${userName} (${userRole}) ${notifAction} web notification "${title}" for approval.`;
        for (const u of checkerUsers) {
          if (Number(u.id) !== Number(userId)) {
            await pool.execute(
              `INSERT INTO tb_org_notifications (org_code, sent_by, sent_to, message) VALUES (?, ?, ?, ?)`,
              [orgCode, userId, u.id, notifMsg]
            );
          }
        }
      } catch (nErr) {
        console.error('[evaluateWebNotificationApprovalRule] Notification error:', nErr.message);
      }
    }

    return 'pending_approval';
  } catch (e) {
    console.error('[evaluateWebNotificationApprovalRule] Error:', e.message);
    return 'ready_to_live';
  }
}

function mapNotificationItem(n) {
  return {
    id: n.id,
    orgCode: n.org_code,
    type: 'web_notification',
    title: n.title,
    description: n.description || '',
    link: n.link || '',
    image_url: n.image_url || '',
    imageUrl: n.image_url || '',
    summary: n.description || n.link || n.title || '',
    status: n.status,
    view: n.view,
    sort_order: n.sort_order,
    payload: {
      id: n.id,
      title: n.title,
      description: n.description || '',
      link: n.link || '',
      image_url: n.image_url || '',
      imageUrl: n.image_url || '',
      status: n.status,
      view: n.view,
      sort_order: n.sort_order,
    },
    createdBy: n.created_by_name || 'Admin',
    created_by_name: n.created_by_name || 'Admin',
    createdAt: n.created_at,
    updatedAt: n.updated_at,
  };
}

class WebNotificationsController {
  // GET /cpanel-api/web-notifications
  async getNotifications(req, res) {
    try {
      const user = extractUserFromReq(req);
      const orgCode = req.query.org_code || req.body?.org_code || user?.org_code || req.user?.org_code || 'taiton';
      const status = req.query.status ? String(req.query.status).trim() : undefined;
      const q = req.query.q ? String(req.query.q).trim() : undefined;
      const limit = Math.max(1, Number(req.query.limit) || 100);
      const offset = Math.max(0, Number(req.query.offset) || 0);

      const rows = await webNotificationsService.getNotifications(orgCode, { status, q, limit, offset });
      const items = rows.map(mapNotificationItem);

      return res.status(200).json({
        success: true,
        type: 'web_notification',
        data: items,
        items,
        total: items.length,
      });
    } catch (error) {
      console.error('[WebNotificationsController.getNotifications] Error:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to fetch notifications',
        error: error.message,
      });
    }
  }

  // GET /cpanel-api/web-notifications/:id
  async getNotificationById(req, res) {
    try {
      const { id } = req.params;
      const user = extractUserFromReq(req);
      const orgCode = req.query.org_code || user?.org_code || req.user?.org_code || 'taiton';

      const row = await webNotificationsService.getNotificationById(id, orgCode);
      if (!row) {
        return res.status(404).json({ success: false, message: `Web Notification #${id} not found` });
      }
      const mapped = mapNotificationItem(row);
      return res.status(200).json({
        success: true,
        data: mapped,
        item: mapped,
      });
    } catch (error) {
      console.error('[WebNotificationsController.getNotificationById] Error:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to fetch notification details',
        error: error.message,
      });
    }
  }

  // POST /cpanel-api/web-notifications
  async createNotification(req, res) {
    try {
      const user = extractUserFromReq(req);
      const orgCode = req.body.org_code || user?.org_code || req.user?.org_code || 'taiton';
      const payloadData = req.body.payload && typeof req.body.payload === 'object'
        ? { ...req.body.payload, ...req.body }
        : req.body;

      const title = String(payloadData.title || '').trim();
      if (!title) {
        return res.status(400).json({ success: false, message: 'Notification Title is required' });
      }

      const userName = await getUserFullName(req);
      const userInfo = {
        id: user?.id || 0,
        fullName: userName,
        role: user?.role || user?.roleCode || 'organization_admin',
      };

      const requestedRaw = String(payloadData.status || 'ready_to_live').toLowerCase();
      const requestedStatus = requestedRaw === 'draft' ? 'draft' : 'ready_to_live';

      const created = await webNotificationsService.createNotification(orgCode, {
        ...payloadData,
        status: requestedStatus,
      }, userInfo);

      const finalStatus = requestedStatus === 'draft'
        ? 'draft'
        : await evaluateWebNotificationApprovalRule({ orgCode, title, insertId: created.id, req, action: 'created' });

      if (finalStatus !== requestedStatus) {
        await pool.execute(`UPDATE tb_web_notifications SET status = ? WHERE id = ?`, [finalStatus, created.id]);
        created.status = finalStatus;
      }

      const mapped = mapNotificationItem(created);
      return res.status(201).json({
        success: true,
        message: finalStatus === 'pending_approval'
          ? 'Notification submitted for approval'
          : (finalStatus === 'draft' ? 'Notification saved as draft' : 'Notification ready for Go Live'),
        data: mapped,
        item: mapped,
      });
    } catch (error) {
      console.error('[WebNotificationsController.createNotification] Error:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to create notification',
        error: error.message,
      });
    }
  }

  // PUT/PATCH /cpanel-api/web-notifications/:id
  async updateNotification(req, res) {
    try {
      const { id } = req.params;
      const user = extractUserFromReq(req);
      const orgCode = req.body.org_code || user?.org_code || req.user?.org_code || 'taiton';
      const payloadData = req.body.payload && typeof req.body.payload === 'object'
        ? { ...req.body.payload, ...req.body }
        : req.body;

      const existing = await webNotificationsService.getNotificationById(id, orgCode);
      if (!existing) {
        return res.status(404).json({ success: false, message: `Web Notification #${id} not found` });
      }

      const nextTitle = (payloadData.title || payloadData.name || existing.title || `Notification #${id}`).trim();
      const requestedRaw = String(payloadData.status || existing.status || 'ready_to_live').toLowerCase();
      const isDeactivating = ['inactive', 'deleted', 'archived'].includes(requestedRaw);

      let finalStatus;
      if (isDeactivating || requestedRaw === 'draft') {
        finalStatus = requestedRaw;
      } else {
        finalStatus = await evaluateWebNotificationApprovalRule({
          orgCode,
          title: nextTitle,
          insertId: Number(id),
          req,
          action: 'edited',
        });
      }

      const userName = await getUserFullName(req);
      const userInfo = {
        id: user?.id || 0,
        fullName: userName,
        role: user?.role || user?.roleCode || 'organization_admin',
      };

      const updated = await webNotificationsService.updateNotification(id, orgCode, {
        ...payloadData,
        status: finalStatus,
      }, userInfo);

      const mapped = mapNotificationItem(updated);
      return res.status(200).json({
        success: true,
        message: finalStatus === 'pending_approval'
          ? 'Notification submitted for approval'
          : (finalStatus === 'draft' ? 'Notification saved as draft' : 'Notification updated & ready for Go Live'),
        data: mapped,
        item: mapped,
      });
    } catch (error) {
      console.error('[WebNotificationsController.updateNotification] Error:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to update notification',
        error: error.message,
      });
    }
  }

  // DELETE /cpanel-api/web-notifications/:id
  async deleteNotification(req, res) {
    try {
      const { id } = req.params;
      const user = extractUserFromReq(req);
      const orgCode = req.query.org_code || user?.org_code || req.user?.org_code || 'taiton';
      const existing = await webNotificationsService.getNotificationById(id, orgCode);
      if (!existing) {
        return res.status(404).json({ success: false, message: `Web Notification #${id} not found` });
      }
      if (existing.status === 'pending_approval') {
        return res.status(400).json({
          success: false,
          error: 'Record Locked',
          message: 'This notification is currently pending approval and cannot be modified until reviewed by a checker.',
        });
      }

      const { evaluateApprovalRuleAndStatus } = require('./content.controller');
      const approvalStatus = await evaluateApprovalRuleAndStatus({
        orgCode: existing.org_code || orgCode,
        type: 'web_notification',
        title: existing.title || `Notification #${id}`,
        insertId: Number(id),
        tableName: 'tb_web_notifications',
        req,
        action: 'deleted',
      });

      if (approvalStatus === 'pending_approval') {
        await pool.execute(
          `UPDATE tb_web_notifications SET status = 'pending_approval', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
          [id]
        );
        return res.status(200).json({
          success: true,
          pendingApproval: true,
          status: 'pending_approval',
          message: `Notification "${existing.title || `#${id}`}" deletion submitted for approval`,
        });
      }

      const userName = await getUserFullName(req);

      await webNotificationsService.deleteNotification(id, orgCode, {
        id: user?.id || 0,
        fullName: userName,
      });

      return res.status(200).json({
        success: true,
        pendingApproval: false,
        message: `Web Notification #${id} deleted successfully`,
      });
    } catch (error) {
      console.error('[WebNotificationsController.deleteNotification] Error:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to delete notification',
        error: error.message,
      });
    }
  }

  // PATCH /cpanel-api/web-notifications/:id/view
  async toggleView(req, res) {
    try {
      const { id } = req.params;
      const { view } = req.body;
      const user = extractUserFromReq(req);
      const orgCode = req.body.org_code || user?.org_code || req.user?.org_code || 'taiton';
      const userName = await getUserFullName(req);

      const result = await webNotificationsService.toggleView(id, orgCode, view, {
        id: user?.id || 0,
        fullName: userName,
      });

      return res.status(200).json({
        success: true,
        message: `Notification visibility updated to ${result.view}`,
        data: result,
      });
    } catch (error) {
      console.error('[WebNotificationsController.toggleView] Error:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to toggle visibility',
        error: error.message,
      });
    }
  }

  // GET /cpanel-api/public/web-notifications
  async getPublicNotifications(req, res) {
    try {
      const orgCode = req.query.org_code || 'taiton';
      const notifications = await webNotificationsService.getPublicNotifications(orgCode);
      return res.status(200).json({
        success: true,
        data: notifications,
        notifications,
      });
    } catch (error) {
      console.error('[WebNotificationsController.getPublicNotifications] Error:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to fetch public notifications',
        error: error.message,
      });
    }
  }
}

module.exports = new WebNotificationsController();

