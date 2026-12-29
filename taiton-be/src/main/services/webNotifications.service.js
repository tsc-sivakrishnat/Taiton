const { pool } = require('../../resources/connection');
const { logAudit } = require('../utils/auditLogger');

class WebNotificationsService {
  constructor() {
    this._tableEnsured = false;
  }

  async ensureTable() {
    if (this._tableEnsured) return;
    await pool.query(`
      CREATE TABLE IF NOT EXISTS tb_web_notifications (
        id INT AUTO_INCREMENT PRIMARY KEY,
        org_code VARCHAR(50) NOT NULL DEFAULT 'taiton',
        title VARCHAR(255) NOT NULL,
        description TEXT NULL,
        link VARCHAR(1000) NULL,
        image_url VARCHAR(1000) NULL,
        view ENUM('view', 'hide') NOT NULL DEFAULT 'view',
        status VARCHAR(50) NOT NULL DEFAULT 'draft',
        sort_order INT NOT NULL DEFAULT 0,
        content_version INT NOT NULL DEFAULT 1,
        created_by INT DEFAULT 0,
        created_by_name VARCHAR(255) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_org_status (org_code, status)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    const requiredCols = [
      ['org_code', "VARCHAR(50) NOT NULL DEFAULT 'taiton'"],
      ['title', 'VARCHAR(255) NOT NULL'],
      ['description', 'TEXT NULL'],
      ['link', 'VARCHAR(1000) NULL'],
      ['image_url', 'VARCHAR(1000) NULL'],
      ['view', "ENUM('view', 'hide') NOT NULL DEFAULT 'view'"],
      ['status', "VARCHAR(50) NOT NULL DEFAULT 'draft'"],
      ['sort_order', 'INT NOT NULL DEFAULT 0'],
      ['content_version', 'INT NOT NULL DEFAULT 1'],
      ['created_by', 'INT DEFAULT 0'],
      ['created_by_name', 'VARCHAR(255) NULL'],
      ['created_at', 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP'],
      ['updated_at', 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'],
    ];
    const [existingCols] = await pool.query('SHOW COLUMNS FROM `tb_web_notifications`');
    const existingSet = new Set((existingCols || []).map((r) => String(r.Field || '').toLowerCase()));
    for (const [colName, colDef] of requiredCols) {
      if (!existingSet.has(colName.toLowerCase())) {
        await pool.query(`ALTER TABLE \`tb_web_notifications\` ADD COLUMN \`${colName}\` ${colDef}`);
      }
    }
    this._tableEnsured = true;
  }

  /**
   * Move web notifications older than 7 days to 'inactive' so they no longer appear live
   */
  async expireOldNotifications() {
    try {
      await pool.query(
        `UPDATE tb_web_notifications
         SET status = 'inactive'
         WHERE status IN ('live', 'ready_to_live', 'approved')
           AND COALESCE(updated_at, created_at) < DATE_SUB(NOW(), INTERVAL 7 DAY)`
      );
    } catch (_) {}
  }

  /**
   * Get all web notifications for an organization
   */
  async getNotifications(orgCode, { status, q, limit = 100, offset = 0 } = {}) {
    await this.ensureTable();
    await this.expireOldNotifications();
    const cleanOrg = orgCode || null;
    let sql = `
      SELECT id, org_code, title, description, link, image_url,
             view, status, sort_order, content_version,
             created_by, created_by_name, created_at, updated_at
      FROM tb_web_notifications
      WHERE (LOWER(org_code) = LOWER(?) OR ? IS NULL)
        AND LOWER(TRIM(COALESCE(status, ''))) NOT IN ('deleted', 'inactive', 'archived')
    `;
    const params = [cleanOrg, cleanOrg];

    if (status && status !== 'all' && status !== 'any') {
      sql += ` AND LOWER(status) = ?`;
      params.push(String(status).toLowerCase());
    }

    if (q) {
      sql += ` AND (LOWER(title) LIKE ? OR LOWER(description) LIKE ? OR LOWER(link) LIKE ?)`;
      const term = `%${String(q).toLowerCase()}%`;
      params.push(term, term, term);
    }

    sql += ` ORDER BY sort_order ASC, id DESC LIMIT ${Number(limit)} OFFSET ${Number(offset)}`;

    const [rows] = await pool.execute(sql, params);
    return rows;
  }

  /**
   * Get single web notification by ID
   */
  async getNotificationById(id, orgCode) {
    await this.ensureTable();
    const cleanOrg = orgCode || null;
    const [rows] = await pool.execute(
      `SELECT id, org_code, title, description, link, image_url,
              view, status, sort_order, content_version,
              created_by, created_by_name, created_at, updated_at
       FROM tb_web_notifications
       WHERE id = ? AND (LOWER(org_code) = LOWER(?) OR ? IS NULL)
         AND LOWER(TRIM(COALESCE(status, ''))) NOT IN ('deleted', 'archived')
       LIMIT 1`,
      [id, cleanOrg, cleanOrg]
    );
    return rows.length > 0 ? rows[0] : null;
  }

  /**
   * Create a web notification entry
   */
  async createNotification(orgCode, data, user = {}) {
    await this.ensureTable();
    const cleanOrg = orgCode || 'taiton';
    const title = String(data.title || '').trim();
    const description = data.description ? String(data.description).trim() : null;
    const link = (data.link || data.notification_link || data.url || '').trim() || null;
    const imageUrl = (data.image_url || data.imageUrl || data.image || '').trim() || null;
    const view = data.view === 'hide' ? 'hide' : 'view';
    const status = data.status || 'draft';
    const sortOrder = Number(data.sort_order ?? 0) || 0;

    const userId = user.id || 0;
    const userName = user.fullName || user.displayName || user.name || user.email || 'Admin';

    const [result] = await pool.execute(
      `INSERT INTO tb_web_notifications
       (org_code, title, description, link, image_url, view, status, sort_order, created_by, created_by_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [cleanOrg, title, description, link, imageUrl, view, status, sortOrder, userId, userName]
    );

    const notificationId = result.insertId;

    await logAudit({
      orgCode: cleanOrg,
      tableName: 'tb_web_notifications',
      recordId: notificationId,
      action: 'create',
      maker: userName,
      message: `Created Web Notification "${title}"`,
      newVal: { notificationId, title, link, status, view },
      createdBy: userId,
    });

    return await this.getNotificationById(notificationId, cleanOrg);
  }

  /**
   * Update a web notification entry
   */
  async updateNotification(id, orgCode, data, user = {}) {
    await this.ensureTable();
    const cleanOrg = orgCode || 'taiton';
    const existing = await this.getNotificationById(id, cleanOrg);
    if (!existing) {
      throw new Error(`Web Notification #${id} not found`);
    }

    const title = (data.title ?? existing.title).trim();
    const description = data.description !== undefined
      ? (data.description ? String(data.description).trim() : null)
      : existing.description;
    const link = (data.link !== undefined || data.notification_link !== undefined || data.url !== undefined)
      ? (String(data.link ?? data.notification_link ?? data.url ?? '').trim() || null)
      : existing.link;
    const imageUrl = (data.image_url !== undefined || data.imageUrl !== undefined || data.image !== undefined)
      ? (String(data.image_url ?? data.imageUrl ?? data.image ?? '').trim() || null)
      : existing.image_url;
    const status = data.status || existing.status;
    const view = data.view === 'hide' ? 'hide' : (data.view === 'view' ? 'view' : existing.view);
    const sortOrder = data.sort_order !== undefined ? (Number(data.sort_order) || 0) : existing.sort_order;

    await pool.execute(
      `UPDATE tb_web_notifications
       SET title = ?, description = ?, link = ?, image_url = ?,
           status = ?, view = ?, sort_order = ?, content_version = content_version + 1,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND (LOWER(org_code) = LOWER(?) OR ? IS NULL)`,
      [title, description, link, imageUrl, status, view, sortOrder, id, cleanOrg, cleanOrg]
    );

    const userName = user.fullName || user.displayName || user.name || user.email || 'Admin';
    await logAudit({
      orgCode: cleanOrg,
      tableName: 'tb_web_notifications',
      recordId: id,
      action: 'update',
      maker: userName,
      message: `Updated Web Notification #${id} ("${title}")`,
      oldVal: { title: existing.title, status: existing.status, view: existing.view },
      newVal: { title, status, view, link },
      createdBy: user.id || 0,
    });

    return await this.getNotificationById(id, cleanOrg);
  }

  /**
   * Soft delete web notification
   */
  async deleteNotification(id, orgCode, user = {}) {
    await this.ensureTable();
    const cleanOrg = orgCode || 'taiton';
    const existing = await this.getNotificationById(id, cleanOrg);
    await pool.execute(
      `UPDATE tb_web_notifications SET status = 'deleted', updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND (LOWER(org_code) = LOWER(?) OR ? IS NULL)`,
      [id, cleanOrg, cleanOrg]
    );

    const userName = user.fullName || user.displayName || user.name || user.email || 'Admin';
    await logAudit({
      orgCode: cleanOrg,
      tableName: 'tb_web_notifications',
      recordId: id,
      action: 'delete',
      maker: userName,
      message: `Deleted Web Notification #${id} ("${existing?.title || 'Untitled'}")`,
      oldVal: existing ? { title: existing.title, status: existing.status } : null,
      createdBy: user.id || 0,
    });

    return true;
  }

  /**
   * Toggle website visibility
   */
  async toggleView(id, orgCode, nextView, user = {}) {
    await this.ensureTable();
    const cleanOrg = orgCode || 'taiton';
    const viewVal = nextView === 'hide' ? 'hide' : 'view';
    await pool.execute(
      `UPDATE tb_web_notifications SET view = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND (LOWER(org_code) = LOWER(?) OR ? IS NULL)`,
      [viewVal, id, cleanOrg, cleanOrg]
    );

    const userName = user.fullName || user.displayName || user.name || user.email || 'Admin';
    await logAudit({
      orgCode: cleanOrg,
      tableName: 'tb_web_notifications',
      recordId: id,
      action: 'update',
      maker: userName,
      message: `Toggled Web Notification #${id} visibility to '${viewVal}'`,
      newVal: { view: viewVal },
      createdBy: user.id || 0,
    });

    return { id, view: viewVal };
  }

  /**
   * Public live notifications list
   */
  async getPublicNotifications(orgCode = 'taiton') {
    await this.ensureTable();
    await this.expireOldNotifications();
    const [rows] = await pool.execute(
      `SELECT id, title, description, link, image_url, sort_order, created_at, updated_at
       FROM tb_web_notifications
       WHERE (LOWER(org_code) = LOWER(?) OR LOWER(org_code) IN ('tait', 'taiton'))
         AND status = 'live' AND view = 'view'
         AND COALESCE(updated_at, created_at) >= DATE_SUB(NOW(), INTERVAL 7 DAY)
       ORDER BY sort_order ASC, id DESC`,
      [orgCode]
    );
    return rows;
  }
}

module.exports = new WebNotificationsService();

