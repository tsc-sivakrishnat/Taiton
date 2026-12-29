const jwt = require('jsonwebtoken');
const { pool } = require('../../resources/connection');
const videosService = require('../services/videos.service');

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
      console.error('[VideosController.getUserFullName] Error:', e.message);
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

async function evaluateVideoApprovalRule({ orgCode, title, insertId, req, action = 'created' }) {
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
      return routeStr.includes('video') || routeName.includes('video');
    });

    let hasMatchingMakerRule = false;
    let allCheckerRoles = [];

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
       VALUES (?, 'tb_web_videos', 'video', ?, ?, ?, ?, ?, 'pending')`,
      [orgCode, title, insertId, userId, userName, `${actionVerb} video "${title}" and submitted for approval`]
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

        const notifMsg = `Approval required: ${userName} (${userRole}) ${notifAction} video "${title}" for approval.`;
        for (const u of checkerUsers) {
          if (Number(u.id) !== Number(userId)) {
            await pool.execute(
              `INSERT INTO tb_org_notifications (org_code, sent_by, sent_to, message) VALUES (?, ?, ?, ?)`,
              [orgCode, userId, u.id, notifMsg]
            );
          }
        }
      } catch (nErr) {
        console.error('[evaluateVideoApprovalRule] Notification error:', nErr.message);
      }
    }

    return 'pending_approval';
  } catch (e) {
    console.error('[evaluateVideoApprovalRule] Error:', e.message);
    return 'ready_to_live';
  }
}

function mapVideoItem(v) {
  return {
    id: v.id,
    orgCode: v.org_code,
    type: 'video',
    title: v.title,
    subtitle: v.subtitle,
    category: v.category,
    sub_category: v.sub_category,
    year: v.year,
    duration: v.duration,
    description: v.description,
    thumbnail_img: v.thumbnail_img,
    video_url: v.video_url,
    featured_type: v.featured_type,
    featured_tag: v.featured_tag,
    summary: v.description || v.subtitle || `${v.category || 'video'} (${v.duration || '—'})`,
    status: v.status,
    view: v.view,
    sort_order: v.sort_order,
    payload: {
      id: v.id,
      title: v.title,
      subtitle: v.subtitle,
      category: v.category,
      sub_category: v.sub_category,
      year: v.year,
      duration: v.duration,
      description: v.description,
      thumbnail_img: v.thumbnail_img,
      video_url: v.video_url,
      featured_type: v.featured_type,
      featured_tag: v.featured_tag,
      status: v.status,
      view: v.view,
      sort_order: v.sort_order,
    },
    createdBy: v.created_by_name || 'Admin',
    created_by_name: v.created_by_name || 'Admin',
    createdAt: v.created_at,
    updatedAt: v.updated_at,
  };
}

class VideosController {
  // GET /cpanel-api/videos
  async getVideos(req, res) {
    try {
      const user = extractUserFromReq(req);
      const orgCode = req.query.org_code || req.body?.org_code || user?.org_code || req.user?.org_code || 'taiton';
      const status = req.query.status ? String(req.query.status).trim() : undefined;
      const category = req.query.category ? String(req.query.category).trim() : undefined;
      const q = req.query.q ? String(req.query.q).trim() : undefined;
      const limit = Math.max(1, Number(req.query.limit) || 100);
      const offset = Math.max(0, Number(req.query.offset) || 0);

      const videos = await videosService.getVideos(orgCode, { status, category, q, limit, offset });
      const items = videos.map(mapVideoItem);

      return res.status(200).json({
        success: true,
        type: 'video',
        data: items,
        items,
        total: items.length,
      });
    } catch (error) {
      console.error('[VideosController.getVideos] Error:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to fetch videos',
        error: error.message,
      });
    }
  }

  // GET /cpanel-api/videos/sub-categories
  async getSubCategories(req, res) {
    try {
      const user = extractUserFromReq(req);
      const orgCode = req.query.org_code || user?.org_code || req.user?.org_code || 'taiton';
      const subCategories = await videosService.getSubCategories(orgCode);
      return res.status(200).json({
        success: true,
        subCategories,
        data: subCategories,
      });
    } catch (error) {
      return res.status(500).json({ success: false, message: 'Failed to fetch video sub-categories' });
    }
  }

  // GET /cpanel-api/videos/:id
  async getVideoById(req, res) {
    try {
      const { id } = req.params;
      const user = extractUserFromReq(req);
      const orgCode = req.query.org_code || user?.org_code || req.user?.org_code || 'taiton';

      const video = await videosService.getVideoById(id, orgCode);
      if (!video) {
        return res.status(404).json({ success: false, message: `Video #${id} not found` });
      }
      const mapped = mapVideoItem(video);
      return res.status(200).json({
        success: true,
        data: mapped,
        item: mapped,
      });
    } catch (error) {
      console.error('[VideosController.getVideoById] Error:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to fetch video details',
        error: error.message,
      });
    }
  }

  // POST /cpanel-api/videos
  async createVideo(req, res) {
    try {
      const user = extractUserFromReq(req);
      const orgCode = req.body.org_code || user?.org_code || req.user?.org_code || 'taiton';
      const payloadData = req.body.payload && typeof req.body.payload === 'object' ? { ...req.body.payload, ...req.body } : req.body;

      const title = String(payloadData.title || '').trim();
      const videoUrl = String(payloadData.video_url || payloadData.videoUrl || '').trim();

      if (!title) {
        return res.status(400).json({ success: false, message: 'Video title is required' });
      }
      if (!videoUrl) {
        return res.status(400).json({ success: false, message: 'Video file or embed URL is required' });
      }

      const userName = await getUserFullName(req);
      const userInfo = {
        id: user?.id || 0,
        fullName: userName,
        role: user?.role || user?.roleCode || 'organization_admin',
      };

      const requestedStatus = payloadData.status || 'ready_to_live';
      const created = await videosService.createVideo(orgCode, {
        ...payloadData,
        status: requestedStatus,
      }, userInfo);

      const finalStatus = requestedStatus === 'draft'
        ? 'draft'
        : await evaluateVideoApprovalRule({ orgCode, title, insertId: created.id, req, action: 'created' });

      if (finalStatus !== requestedStatus) {
        await pool.execute(`UPDATE tb_web_videos SET status = ? WHERE id = ?`, [finalStatus, created.id]);
        created.status = finalStatus;
      }

      const mapped = mapVideoItem(created);
      return res.status(201).json({
        success: true,
        message: finalStatus === 'pending_approval' ? 'Video submitted for approval' : 'Video saved successfully',
        data: mapped,
        item: mapped,
      });
    } catch (error) {
      console.error('[VideosController.createVideo] Error:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to create video',
        error: error.message,
      });
    }
  }

  // PUT/PATCH /cpanel-api/videos/:id
  async updateVideo(req, res) {
    try {
      const { id } = req.params;
      const user = extractUserFromReq(req);
      const orgCode = req.body.org_code || user?.org_code || req.user?.org_code || 'taiton';
      const payloadData = req.body.payload && typeof req.body.payload === 'object' ? { ...req.body.payload, ...req.body } : req.body;
      const existing = await videosService.getVideoById(id, orgCode);
      const nextTitle = (payloadData.title || payloadData.name || existing?.title || `Video #${id}`).trim();
      const requestedStatus = String(payloadData.status || '').toLowerCase();
      const isDeactivating = ['inactive', 'deleted', 'archived'].includes(requestedStatus);

      const finalStatus = isDeactivating
        ? requestedStatus
        : (requestedStatus === 'draft'
            ? 'draft'
            : await evaluateVideoApprovalRule({
                orgCode,
                title: nextTitle,
                insertId: Number(id),
                req,
                action: 'edited',
              }));

      const userName = await getUserFullName(req);
      const userInfo = {
        id: user?.id || 0,
        fullName: userName,
        role: user?.role || user?.roleCode || 'organization_admin',
      };

      const updated = await videosService.updateVideo(id, orgCode, { ...payloadData, status: finalStatus }, userInfo);
      if (isDeactivating) {
        const { cleanupDeactivatedReferences } = require('./content.controller');
        await cleanupDeactivatedReferences({ type: 'video', recordId: id });
      }
      const mapped = mapVideoItem(updated);

      return res.status(200).json({
        success: true,
        message: 'Video updated successfully',
        data: mapped,
        item: mapped,
      });
    } catch (error) {
      console.error('[VideosController.updateVideo] Error:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to update video',
        error: error.message,
      });
    }
  }

  // DELETE /cpanel-api/videos/:id
  async deleteVideo(req, res) {
    try {
      const { id } = req.params;
      const user = extractUserFromReq(req);
      const orgCode = req.query.org_code || user?.org_code || req.user?.org_code || 'taiton';
      const existing = await videosService.getVideoById(id, orgCode);
      if (!existing) {
        return res.status(404).json({ success: false, message: `Video #${id} not found` });
      }
      if (existing.status === 'pending_approval') {
        return res.status(400).json({
          success: false,
          error: 'Record Locked',
          message: 'This video is currently pending approval and cannot be modified until reviewed by a checker.',
        });
      }

      const { evaluateApprovalRuleAndStatus } = require('./content.controller');
      const approvalStatus = await evaluateApprovalRuleAndStatus({
        orgCode: existing.org_code || orgCode,
        type: 'video',
        title: existing.title || `Video #${id}`,
        insertId: Number(id),
        tableName: 'tb_web_videos',
        req,
        action: 'deleted',
      });

      if (approvalStatus === 'pending_approval') {
        await pool.execute(
          `UPDATE tb_web_videos SET status = 'pending_approval', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
          [id]
        );
        return res.status(200).json({
          success: true,
          pendingApproval: true,
          status: 'pending_approval',
          message: `Video "${existing.title || `#${id}`}" deletion submitted for approval`,
        });
      }

      const userName = await getUserFullName(req);

      await videosService.deleteVideo(id, orgCode, {
        id: user?.id || 0,
        fullName: userName,
      });

      const { cleanupDeactivatedReferences } = require('./content.controller');
      await cleanupDeactivatedReferences({ type: 'video', recordId: id });

      return res.status(200).json({
        success: true,
        pendingApproval: false,
        message: `Video #${id} deleted successfully`,
      });
    } catch (error) {
      console.error('[VideosController.deleteVideo] Error:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to delete video',
        error: error.message,
      });
    }
  }

  // PATCH /cpanel-api/videos/:id/view
  async toggleView(req, res) {
    try {
      const { id } = req.params;
      const { view } = req.body;
      const user = extractUserFromReq(req);
      const orgCode = req.body.org_code || user?.org_code || req.user?.org_code || 'taiton';
      const userName = await getUserFullName(req);

      const result = await videosService.toggleView(id, orgCode, view, {
        id: user?.id || 0,
        fullName: userName,
      });

      return res.status(200).json({
        success: true,
        message: `Video visibility updated to ${result.view}`,
        data: result,
      });
    } catch (error) {
      console.error('[VideosController.toggleView] Error:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to toggle visibility',
        error: error.message,
      });
    }
  }

  // GET /cpanel-api/public/videos
  async getPublicVideos(req, res) {
    try {
      const orgCode = req.query.org_code || 'taiton';
      const videos = await videosService.getPublicVideos(orgCode);
      return res.status(200).json({
        success: true,
        data: videos,
        videos,
      });
    } catch (error) {
      console.error('[VideosController.getPublicVideos] Error:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to fetch public videos',
        error: error.message,
      });
    }
  }
}

module.exports = new VideosController();
