const uiLayoutService = require('../services/uiLayout.service');
const uiLayoutQueries = require('../queries/uiLayout.queries');
const { logAudit } = require('../utils/auditLogger');

function getOrgCode(req) {
  const explicit =
    req.headers?.['x-org-code'] ||
    req.query?.org_code ||
    req.query?.orgCode ||
    req.body?.org_code ||
    req.body?.orgCode;

  if (explicit) return explicit;

  const userOrg = req.user?.org_code || req.user?.orgCode;
  // If the user is a platform admin with 'techtrole' or unassigned, default tenant is 'tait'
  if (!userOrg || userOrg === 'techtrole') {
    return 'tait';
  }
  return userOrg;
}

function getUserId(req) {
  return req.user?.id || 0;
}

class UiLayoutController {
  // GET /cpanel-api/ui-layouts/pages
  async getPages(req, res) {
    try {
      const pages = await uiLayoutService.getPages();
      return res.status(200).json({
        success: true,
        pages,
      });
    } catch (error) {
      console.error('[UiLayoutController.getPages] Error:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to retrieve available pages',
        error: error.message,
      });
    }
  }

  // GET /cpanel-api/ui-layouts/pages/:pageId/components
  async getComponentsByPage(req, res) {
    try {
      const { pageId } = req.params;
      const data = await uiLayoutService.getComponentsByPage(pageId);
      return res.status(200).json({
        success: true,
        ...data,
      });
    } catch (error) {
      console.error('[UiLayoutController.getComponentsByPage] Error:', error);
      return res.status(404).json({
        success: false,
        message: error.message || 'Failed to retrieve page components',
        error: error.message,
      });
    }
  }

  // GET /cpanel-api/ui-layouts/components/:componentId/layouts
  async getComponentLayouts(req, res) {
    try {
      const { componentId } = req.params;
      const data = await uiLayoutService.getComponentLayouts(componentId);
      return res.status(200).json({
        success: true,
        ...data,
      });
    } catch (error) {
      console.error('[UiLayoutController.getComponentLayouts] Error:', error);
      return res.status(404).json({
        success: false,
        message: error.message || 'Failed to retrieve component layouts',
        error: error.message,
      });
    }
  }

  // GET /cpanel-api/ui-layouts/pages/:pageId/components/:componentId/config
  async getComponentConfig(req, res) {
    try {
      const { pageId, componentId } = req.params;
      const orgCode = getOrgCode(req);
      const data = await uiLayoutService.getComponentConfig(orgCode, pageId, componentId);
      return res.status(200).json({
        success: true,
        ...data,
      });
    } catch (error) {
      console.error('[UiLayoutController.getComponentConfig] Error:', error);
      return res.status(404).json({
        success: false,
        message: error.message || 'Failed to retrieve component configuration',
        error: error.message,
      });
    }
  }

  // POST /cpanel-api/ui-layouts/pages/:pageId/components/:componentId/config
  async saveDraft(req, res) {
    try {
      const { pageId, componentId } = req.params;
      const { layoutId, configuration, status } = req.body;
      const orgCode = getOrgCode(req);
      const userId = getUserId(req);

      if (!layoutId) {
        return res.status(400).json({
          success: false,
          message: 'layoutId is required',
        });
      }

      // Check if user explicitly wants 'draft'
      let targetStatus = status || 'save';

      if (targetStatus !== 'draft') {
        const { evaluateApprovalRuleAndStatus } = require('./content.controller');
        const page = await uiLayoutQueries.getPageByIdOrRoute(pageId);
        const comp = await uiLayoutQueries.getComponentById(componentId);
        const compTitle = `UI Layout: ${comp ? comp.label : componentId} (${page ? page.name : `Page #${pageId}`})`;

        const { pool } = require('../../resources/connection');
        let isUiLayoutEdit = false;
        try {
          const [existingUi] = await pool.query(
            `SELECT pc.id FROM tb_ui_page_components pc
             INNER JOIN tb_ui_component_content cnt ON cnt.page_component_id = pc.id
             WHERE LOWER(pc.org_code) = LOWER(?) AND pc.page_route_id = ? AND pc.component_id = ?
             LIMIT 1`,
            [orgCode, Number(page?.id || pageId), Number(componentId)]
          );
          isUiLayoutEdit = existingUi.length > 0;
        } catch (_) {}

        // Evaluate if there are maker approval rules for this role on UI Layouts
        const evaluatedStatus = await evaluateApprovalRuleAndStatus({
          orgCode,
          type: 'ui_layout',
          title: compTitle,
          insertId: 0,
          tableName: 'tb_ui_component_content',
          req,
          action: isUiLayoutEdit ? 'edited' : 'created',
        });

        // If rule exists for maker: 'pending_approval'
        // If no rule matches (e.g. Org Admin / authorized): 'ready_to_live'
        targetStatus = evaluatedStatus || 'ready_to_live';
      }

      const result = await uiLayoutService.saveDraftConfig({
        orgCode,
        pageId,
        componentId,
        layoutId,
        configuration,
        status: targetStatus,
        userId,
      });

      // Update record_id in tb_org_approvals if one was created
      if (targetStatus === 'pending_approval' && result.contentId) {
        try {
          const { pool } = require('../../resources/connection');
          await pool.query(
            `UPDATE tb_org_approvals SET record_id = ? WHERE table_name = 'tb_ui_component_content' AND (record_id = 0 OR record_id IS NULL) AND org_code = ?`,
            [result.contentId, orgCode]
          );
        } catch (e) { }
      }

      await logAudit({
        orgCode,
        tableName: 'tb_ui_component_content',
        recordId: result.contentId,
        action: targetStatus === 'pending_approval' ? 'submit_approval' : targetStatus === 'ready_to_live' ? 'save_ready' : 'save_draft',
        maker: req.user?.fullName || req.user?.email || 'User',
        message: `${targetStatus === 'pending_approval' ? 'Submitted for approval' : targetStatus === 'ready_to_live' ? 'Saved ready for release' : 'Saved draft'} for component #${componentId} (Layout: ${layoutId}, status: ${result.status})`,
        newVal: configuration,
        createdBy: userId,
      });

      return res.status(200).json(result);
    } catch (error) {
      console.error('[UiLayoutController.saveDraft] Error:', error);
      return res.status(400).json({
        success: false,
        message: error.message || 'Failed to save component configuration',
        error: error.message,
      });
    }
  }

  // POST /cpanel-api/ui-layouts/pages/:pageId/components/:componentId/publish
  async publish(req, res) {
    try {
      const { pageId, componentId } = req.params;
      const { layoutId, configuration } = req.body;
      const orgCode = getOrgCode(req);
      const userId = getUserId(req);

      if (!layoutId) {
        return res.status(400).json({
          success: false,
          message: 'layoutId is required',
        });
      }

      const result = await uiLayoutService.publishConfig({
        orgCode,
        pageId,
        componentId,
        layoutId,
        configuration,
        userId,
      });

      await logAudit({
        orgCode,
        tableName: 'tb_ui_component_content',
        recordId: result.contentId,
        action: 'publish',
        maker: req.user?.fullName || req.user?.email || 'User',
        message: `Published configuration for component #${componentId} (Layout: ${layoutId}) to live`,
        newVal: configuration,
        createdBy: userId,
      });

      return res.status(200).json(result);
    } catch (error) {
      console.error('[UiLayoutController.publish] Error:', error);
      return res.status(400).json({
        success: false,
        message: error.message || 'Failed to publish component configuration',
        error: error.message,
      });
    }
  }

  // POST /cpanel-api/ui-layouts/restore-defaults
  async restoreDefaults(req, res) {
    try {
      const { pool, prodPool } = require('../../resources/connection');
      const { seedUiLayouts } = require('../../resources/seedUiLayouts');
      const connection = await pool.getConnection();
      try {
        await seedUiLayouts(connection, prodPool, { forceOverwrite: true });
        return res.status(200).json({
          success: true,
          message: 'UI Layouts successfully restored to default configuration in database.',
        });
      } finally {
        connection.release();
      }
    } catch (error) {
      console.error('[UiLayoutController.restoreDefaults] Error:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to restore UI Layouts defaults',
        error: error.message,
      });
    }
  }

  // GET /cpanel-api/ui-layouts/testimonials
  async getTestimonials(req, res) {
    try {
      const { pool } = require('../../resources/connection');
      const orgCode = getOrgCode(req);
      const [rows] = await pool.execute(
        `SELECT id, org_code, name, location, designation, description, image, sort_order, status, created_at
         FROM tb_web_testimonials
         WHERE status != 'deleted'
           AND (LOWER(org_code) = LOWER(?) OR (LOWER(?) IN ('tait', 'taiton', 'org_taiton') AND LOWER(org_code) IN ('tait', 'taiton', 'org_taiton')))
         ORDER BY sort_order ASC, id DESC`,
        [orgCode, orgCode]
      );
      return res.status(200).json({ success: true, testimonials: rows, items: rows });
    } catch (error) {
      if (error.code === 'ER_NO_SUCH_TABLE') {
        return res.status(200).json({ success: true, testimonials: [], items: [] });
      }
      console.error('[UiLayoutController.getTestimonials] Error:', error);
      return res.status(500).json({ success: false, message: 'Failed to load testimonials', error: error.message });
    }
  }

  // POST /cpanel-api/ui-layouts/testimonials
  async createTestimonial(req, res) {
    try {
      const { pool } = require('../../resources/connection');
      const orgCode = getOrgCode(req);
      const name = String(req.body?.name || '').trim();
      const location = req.body?.location ? String(req.body.location).trim() : null;
      const designation = req.body?.designation ? String(req.body.designation).trim() : null;
      const description = String(req.body?.description || req.body?.quote || '').trim();
      const image = req.body?.image ? String(req.body.image).trim() : null;
      if (!name || !description) {
        return res.status(400).json({ success: false, message: 'Client name and description are required.' });
      }
      const [result] = await pool.execute(
        `INSERT INTO tb_web_testimonials (org_code, name, location, designation, description, image, status)
         VALUES (?, ?, ?, ?, ?, ?, 'active')`,
        [orgCode, name, location, designation, description, image]
      );
      const [rows] = await pool.execute(`SELECT * FROM tb_web_testimonials WHERE id = ?`, [result.insertId]);
      return res.status(201).json({ success: true, testimonial: rows[0] });
    } catch (error) {
      console.error('[UiLayoutController.createTestimonial] Error:', error);
      return res.status(500).json({ success: false, message: 'Failed to save testimonial', error: error.message });
    }
  }

  // DELETE /cpanel-api/ui-layouts/testimonials/:id
  async deleteTestimonial(req, res) {
    try {
      const { pool } = require('../../resources/connection');
      const { id } = req.params;
      const [rows] = await pool.execute(
        `SELECT id, org_code, name FROM tb_web_testimonials WHERE id = ? LIMIT 1`,
        [id]
      );
      const row = rows[0];
      const orgCode = row?.org_code || getOrgCode(req) || 'taiton';
      const { evaluateApprovalRuleAndStatus, cleanupDeactivatedReferences } = require('./content.controller');
      const approvalStatus = await evaluateApprovalRuleAndStatus({
        orgCode,
        type: 'testimonial',
        title: row?.name || `Testimonial #${id}`,
        insertId: Number(id),
        tableName: 'tb_web_testimonials',
        req,
        action: 'deleted',
      });
      if (approvalStatus === 'pending_approval') {
        return res.status(200).json({
          success: true,
          pendingApproval: true,
          status: 'pending_approval',
          message: 'Testimonial deletion submitted for approval',
        });
      }
      await pool.execute(`UPDATE tb_web_testimonials SET status = 'deleted' WHERE id = ?`, [id]);
      await cleanupDeactivatedReferences({ type: 'testimonial', recordId: id });
      return res.status(200).json({ success: true, pendingApproval: false, message: 'Testimonial deleted' });
    } catch (error) {
      console.error('[UiLayoutController.deleteTestimonial] Error:', error);
      return res.status(500).json({ success: false, message: 'Failed to delete testimonial', error: error.message });
    }
  }

  // GET /cpanel-api/public/ui-layouts/page/:pageSlug
  // (Also accessible via /api/public/ui-layouts/page/:pageSlug)
  async getPublishedPageConfig(req, res) {
    try {
      const pageSlug = req.params.pageSlug || req.query.page || 'home';
      const orgCode = getOrgCode(req);
      const data = await uiLayoutService.getPublishedPageConfig(orgCode, pageSlug);
      return res.status(200).json({
        success: true,
        ...data,
      });
    } catch (error) {
      console.error('[UiLayoutController.getPublishedPageConfig] Error:', error);
      return res.status(404).json({
        success: false,
        message: error.message || 'Failed to retrieve published page configuration',
        error: error.message,
      });
    }
  }
}

module.exports = new UiLayoutController();
