const { pool } = require('../../resources/connection');
const VIDEOS_QUERIES = require('../queries/videos.queries');
const { logAudit } = require('../utils/auditLogger');

class VideosService {
  /**
   * Get all videos for an organization
   */
  async getVideos(orgCode, { status, category, q, limit = 100, offset = 0 } = {}) {
    const cleanOrg = orgCode || null;
    let sql = `
      SELECT id, org_code, title, subtitle, category, sub_category, year, duration,
             description, thumbnail_img, video_url, featured_type, featured_tag,
             view, status, sort_order, content_version, created_by, created_by_name,
             created_at, updated_at
      FROM tb_web_videos
      WHERE (LOWER(org_code) = LOWER(?) OR ? IS NULL)
        AND LOWER(TRIM(COALESCE(status, ''))) NOT IN ('deleted', 'inactive', 'archived')
    `;
    const params = [cleanOrg, cleanOrg];

    if (status && status !== 'all' && status !== 'any') {
      sql += ` AND LOWER(status) = ?`;
      params.push(status.toLowerCase());
    }

    if (category && category !== 'all') {
      sql += ` AND LOWER(category) = ?`;
      params.push(category.toLowerCase());
    }

    if (q) {
      sql += ` AND (LOWER(title) LIKE ? OR LOWER(description) LIKE ? OR LOWER(category) LIKE ? OR LOWER(sub_category) LIKE ?)`;
      const term = `%${q.toLowerCase()}%`;
      params.push(term, term, term, term);
    }

    sql += ` ORDER BY sort_order ASC, id DESC LIMIT ${Number(limit)} OFFSET ${Number(offset)}`;

    const [rows] = await pool.execute(sql, params);
    return rows;
  }

  /**
   * Get single video by ID
   */
  async getVideoById(id, orgCode) {
    const cleanOrg = orgCode || null;
    const [rows] = await pool.execute(VIDEOS_QUERIES.GET_VIDEO_BY_ID, [id, cleanOrg, cleanOrg]);
    return rows.length > 0 ? rows[0] : null;
  }

  /**
   * Get distinct sub-categories for videos
   */
  async getSubCategories(orgCode) {
    const cleanOrg = orgCode || null;
    const [rows] = await pool.execute(
      `SELECT DISTINCT sub_category FROM tb_web_videos
       WHERE (LOWER(org_code) = LOWER(?) OR ? IS NULL)
         AND sub_category IS NOT NULL AND TRIM(sub_category) != ''
         AND LOWER(TRIM(COALESCE(status, ''))) NOT IN ('deleted', 'inactive', 'archived')
       ORDER BY sub_category ASC`,
      [cleanOrg, cleanOrg]
    );
    return rows.map((r) => r.sub_category);
  }

  /**
   * Create a video entry
   */
  async createVideo(orgCode, data, user = {}) {
    const cleanOrg = orgCode || 'taiton';
    const title = String(data.title || '').trim();
    const subtitle = data.subtitle ? String(data.subtitle).trim() : null;
    const category = String(data.category || 'products').trim().toLowerCase();
    const subCategory = data.sub_category || data.subCategory ? String(data.sub_category || data.subCategory).trim() : null;
    const year = data.year ? String(data.year).trim() : String(new Date().getFullYear());
    const duration = data.duration ? String(data.duration).trim() : null;
    const description = data.description ? String(data.description).trim() : null;
    const thumbnailImg = (data.thumbnail_img || data.thumbnail || '').trim() || null;
    const videoUrl = String(data.video_url || data.videoUrl || '').trim();
    const featuredType = ['main', 'sub', 'none'].includes(String(data.featured_type || data.featuredType || 'none').toLowerCase())
      ? String(data.featured_type || data.featuredType || 'none').toLowerCase()
      : 'none';
    const featuredTag = data.featured_tag || data.featuredTag || (featuredType === 'main' ? category.toUpperCase() : null);
    const view = data.view === 'hide' ? 'hide' : 'view';
    const status = data.status || 'draft';
    const sortOrder = Number(data.sort_order ?? 0) || 0;

    const userId = user.id || 0;
    const userName = user.fullName || user.displayName || user.name || user.email || 'Admin';

    // If marking as 'main' featured, demote existing 'main' to 'none' within the org so only 1 main featured exists
    if (featuredType === 'main') {
      await pool.execute(
        `UPDATE tb_web_videos SET featured_type = 'none' WHERE LOWER(org_code) = LOWER(?) AND featured_type = 'main'`,
        [cleanOrg]
      );
    }

    const [result] = await pool.execute(VIDEOS_QUERIES.INSERT_VIDEO, [
      cleanOrg,
      title,
      subtitle,
      category,
      subCategory,
      year,
      duration,
      description,
      thumbnailImg,
      videoUrl,
      featuredType,
      featuredTag,
      view,
      status,
      sortOrder,
      userId,
      userName,
    ]);

    const videoId = result.insertId;

    await logAudit({
      orgCode: cleanOrg,
      tableName: 'tb_web_videos',
      recordId: videoId,
      action: 'create',
      maker: userName,
      message: `Created Video "${title}" (${category})`,
      newVal: { videoId, title, category, subCategory, featuredType, status },
      createdBy: userId,
    });

    return await this.getVideoById(videoId, cleanOrg);
  }

  /**
   * Update a video entry
   */
  async updateVideo(id, orgCode, data, user = {}) {
    const cleanOrg = orgCode || 'taiton';
    const existing = await this.getVideoById(id, cleanOrg);
    if (!existing) {
      throw new Error(`Video #${id} not found`);
    }

    const title = (data.title ?? existing.title).trim();
    const subtitle = data.subtitle !== undefined ? (data.subtitle ? String(data.subtitle).trim() : null) : existing.subtitle;
    const category = String(data.category ?? existing.category ?? 'products').trim().toLowerCase();
    const subCategory = (data.sub_category !== undefined || data.subCategory !== undefined)
      ? (String(data.sub_category ?? data.subCategory ?? '').trim() || null)
      : existing.sub_category;
    const year = data.year !== undefined ? (String(data.year || '').trim() || null) : existing.year;
    const duration = data.duration !== undefined ? (String(data.duration || '').trim() || null) : existing.duration;
    const description = data.description !== undefined ? (data.description ? String(data.description).trim() : null) : existing.description;
    const thumbnailImg = (data.thumbnail_img !== undefined || data.thumbnail !== undefined)
      ? (String(data.thumbnail_img ?? data.thumbnail ?? '').trim() || null)
      : existing.thumbnail_img;
    const videoUrl = (data.video_url !== undefined || data.videoUrl !== undefined)
      ? String(data.video_url ?? data.videoUrl ?? '').trim()
      : existing.video_url;
    const rawFeat = data.featured_type ?? data.featuredType ?? existing.featured_type ?? 'none';
    const featuredType = ['main', 'sub', 'none'].includes(String(rawFeat).toLowerCase()) ? String(rawFeat).toLowerCase() : 'none';
    const featuredTag = (data.featured_tag !== undefined || data.featuredTag !== undefined)
      ? (String(data.featured_tag ?? data.featuredTag ?? '').trim() || null)
      : existing.featured_tag;
    const status = data.status || existing.status;
    const view = data.view === 'hide' ? 'hide' : (data.view === 'view' ? 'view' : existing.view);
    const sortOrder = data.sort_order !== undefined ? (Number(data.sort_order) || 0) : existing.sort_order;

    if (featuredType === 'main') {
      await pool.execute(
        `UPDATE tb_web_videos SET featured_type = 'none' WHERE LOWER(org_code) = LOWER(?) AND featured_type = 'main' AND id != ?`,
        [cleanOrg, id]
      );
    }

    await pool.execute(VIDEOS_QUERIES.UPDATE_VIDEO, [
      title,
      subtitle,
      category,
      subCategory,
      year,
      duration,
      description,
      thumbnailImg,
      videoUrl,
      featuredType,
      featuredTag,
      status,
      view,
      sortOrder,
      id,
      cleanOrg,
      cleanOrg,
    ]);

    const userName = user.fullName || user.displayName || user.name || user.email || 'Admin';
    await logAudit({
      orgCode: cleanOrg,
      tableName: 'tb_web_videos',
      recordId: id,
      action: 'update',
      maker: userName,
      message: `Updated Video #${id} ("${title}")`,
      oldVal: { title: existing.title, status: existing.status, category: existing.category },
      newVal: { title, status, category, view, featuredType },
      createdBy: user.id || 0,
    });

    return await this.getVideoById(id, cleanOrg);
  }

  /**
   * Soft delete video
   */
  async deleteVideo(id, orgCode, user = {}) {
    const cleanOrg = orgCode || 'taiton';
    const existing = await this.getVideoById(id, cleanOrg);
    await pool.execute(VIDEOS_QUERIES.DELETE_VIDEO, [id, cleanOrg, cleanOrg]);

    const userName = user.fullName || user.displayName || user.name || user.email || 'Admin';
    await logAudit({
      orgCode: cleanOrg,
      tableName: 'tb_web_videos',
      recordId: id,
      action: 'delete',
      maker: userName,
      message: `Deleted Video #${id} ("${existing?.title || 'Untitled'}")`,
      oldVal: existing ? { title: existing.title, status: existing.status } : null,
      createdBy: user.id || 0,
    });

    return true;
  }

  /**
   * Toggle website visibility
   */
  async toggleView(id, orgCode, nextView, user = {}) {
    const cleanOrg = orgCode || 'taiton';
    const viewVal = nextView === 'hide' ? 'hide' : 'view';
    await pool.execute(VIDEOS_QUERIES.TOGGLE_VIDEO_VIEW, [viewVal, id, cleanOrg, cleanOrg]);

    const userName = user.fullName || user.displayName || user.name || user.email || 'Admin';
    await logAudit({
      orgCode: cleanOrg,
      tableName: 'tb_web_videos',
      recordId: id,
      action: 'update',
      maker: userName,
      message: `Toggled Video #${id} visibility to '${viewVal}'`,
      newVal: { view: viewVal },
      createdBy: user.id || 0,
    });

    return { id, view: viewVal };
  }

  /**
   * Public live videos list
   */
  async getPublicVideos(orgCode = 'taiton') {
    const [rows] = await pool.execute(
      `SELECT id, title, subtitle, category, sub_category, year, duration,
              description, thumbnail_img, video_url, featured_type, featured_tag, sort_order
       FROM tb_web_videos
       WHERE (LOWER(org_code) = LOWER(?) OR LOWER(org_code) IN ('tait', 'taiton'))
         AND status = 'live' AND view = 'view'
       ORDER BY sort_order ASC, id DESC`,
      [orgCode]
    );
    return rows;
  }
}

module.exports = new VideosService();
