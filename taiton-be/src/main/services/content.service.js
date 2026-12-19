const { pool } = require('../../resources/connection');
const CONTENT_QUERIES = require('../queries/content.queries');

class ContentService {
  async ensureBlogColumns() {
    if (this._blogColsReady) return;
    let allOk = true;
    try {
      const [existingCols] = await pool.query('SHOW COLUMNS FROM `tb_web_blogs`');
      const existingSet = new Set((existingCols || []).map((r) => String(r.Field || '').toLowerCase()));
      if (!existingSet.has('view')) {
        await pool.query("ALTER TABLE `tb_web_blogs` ADD COLUMN `view` VARCHAR(20) NOT NULL DEFAULT 'view'");
      }
    } catch (e) {
      allOk = false;
      console.warn('[ContentService.ensureBlogColumns] warning:', e.message);
    }
    if (allOk) this._blogColsReady = true;
  }

  // Blogs
  async getBlogs(orgCode) {
    await this.ensureBlogColumns();
    const cleanOrg = orgCode ?? null;
    const [rows] = await pool.execute(CONTENT_QUERIES.GET_ALL_BLOGS, [cleanOrg, cleanOrg || '', cleanOrg]);
    return rows.map((r) => {
      let parsedLocation = r.location || '';
      if (!parsedLocation && r.post_content && typeof r.post_content === 'string' && r.post_content.trim().startsWith('{')) {
        try {
          const parsed = JSON.parse(r.post_content);
          parsedLocation = parsed.location || parsed.project_location || '';
        } catch (_) {}
      }
      return {
        ...r,
        location: parsedLocation || '',
      };
    });
  }

  async getBlogById(id, orgCode) {
    await this.ensureBlogColumns();
    const cleanOrg = orgCode ?? null;
    const [rows] = await pool.execute(CONTENT_QUERIES.GET_BLOG_BY_ID, [id, cleanOrg, cleanOrg]);
    return rows.length > 0 ? rows[0] : null;
  }

  async createBlog(orgCode, data) {
    await this.ensureBlogColumns();
    const cleanOrg = orgCode ?? null;
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      const {
        highlighter = null,
        title,
        description = null,
        written_by = null,
        status = 'draft',
        primary_image = null,
        post_content = null,
        related_links = null,
        related_posts = null,
      } = data;

      const [blogResult] = await connection.execute(CONTENT_QUERIES.INSERT_BLOG, [
        cleanOrg,
        highlighter,
        title,
        description,
        written_by,
        status,
      ]);

      const blogId = blogResult.insertId;

      await connection.execute(CONTENT_QUERIES.INSERT_BLOG_CONTENT, [
        blogId,
        primary_image,
        post_content,
        related_links ? JSON.stringify(related_links) : null,
        related_posts ? JSON.stringify(related_posts) : null,
      ]);

      await connection.commit();

      return {
        id: blogId,
        org_code: cleanOrg,
        title,
        status,
      };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async deleteBlog(id, orgCode) {
    const cleanOrg = orgCode ?? null;
    const [result] = await pool.execute(CONTENT_QUERIES.DELETE_BLOG, [id, cleanOrg, cleanOrg]);
    return result.affectedRows > 0;
  }

  async ensureCareerColumns() {
    if (this._careerColsReady) return;
    const colsToEnsure = [
      ['experience', 'VARCHAR(160) NULL'],
      ['qualification', 'VARCHAR(255) NULL'],
      ['salary_range', 'VARCHAR(160) NULL'],
      ['view', "VARCHAR(20) NOT NULL DEFAULT 'view'"],
    ];
    let allOk = true;
    try {
      const [existingCols] = await pool.query('SHOW COLUMNS FROM `tb_web_careers`');
      const existingSet = new Set((existingCols || []).map((r) => String(r.Field || '').toLowerCase()));
      for (const [col, def] of colsToEnsure) {
        if (!existingSet.has(col.toLowerCase())) {
          await pool.query(`ALTER TABLE \`tb_web_careers\` ADD COLUMN \`${col}\` ${def}`);
        }
      }
    } catch (e) {
      allOk = false;
      console.warn('[ContentService.ensureCareerColumns] warning:', e.message);
    }
    if (allOk) this._careerColsReady = true;
  }

  // Careers
  async getCareers(orgCode) {
    await this.ensureCareerColumns();
    const cleanOrg = orgCode ?? null;
    const [rows] = await pool.execute(CONTENT_QUERIES.GET_ALL_CAREERS, [cleanOrg, cleanOrg]);
    return rows;
  }

  async createCareer(orgCode, data) {
    await this.ensureCareerColumns();
    const cleanOrg = orgCode ?? null;
    const {
      title,
      department = null,
      location = null,
      employment_type = null,
      experience = null,
      qualification = null,
      salary_range = null,
      description = null,
      requirements = null,
      apply_link = null,
      status = 'draft',
    } = data;

    const [result] = await pool.execute(CONTENT_QUERIES.INSERT_CAREER, [
      cleanOrg,
      title,
      department,
      location,
      employment_type,
      experience,
      qualification,
      salary_range,
      description,
      requirements,
      apply_link,
      status,
    ]);

    return {
      id: result.insertId,
      org_code: cleanOrg,
      title,
      status,
    };
  }

  async deleteCareer(id, orgCode) {
    const cleanOrg = orgCode ?? null;
    const [result] = await pool.execute(CONTENT_QUERIES.DELETE_CAREER, [id, cleanOrg, cleanOrg]);
    return result.affectedRows > 0;
  }

  async ensureCatalogColumns() {
    if (this._catalogColsReady) return;
    const colsToEnsure = [
      ['orientation', "VARCHAR(20) NOT NULL DEFAULT 'portrait'"],
      ['edition', 'VARCHAR(120) NULL'],
      ['page_count', 'VARCHAR(120) NULL'],
      ['updated_badge', 'VARCHAR(120) NULL'],
      ['summary', 'TEXT NULL'],
    ];
    let allOk = true;
    try {
      const [existingCols] = await pool.query('SHOW COLUMNS FROM `tb_web_catalogs`');
      const existingSet = new Set((existingCols || []).map((r) => String(r.Field || '').toLowerCase()));
      for (const [col, def] of colsToEnsure) {
        if (!existingSet.has(col.toLowerCase())) {
          await pool.query(`ALTER TABLE \`tb_web_catalogs\` ADD COLUMN \`${col}\` ${def}`);
        }
      }
    } catch (e) {
      allOk = false;
      console.warn('[ContentService.ensureCatalogColumns]:', e.message);
    }
    if (allOk) {
      this._catalogColsReady = true;
    }
  }

  // Catalogs
  async getCatalogs(orgCode) {
    await this.ensureCatalogColumns();
    const cleanOrg = orgCode ?? null;
    const [rows] = await pool.execute(CONTENT_QUERIES.GET_ALL_CATALOGS, [cleanOrg, cleanOrg, cleanOrg]);
    return rows;
  }

  async createCatalog(orgCode, data) {
    await this.ensureCatalogColumns();
    const cleanOrg = orgCode ?? null;
    const {
      name,
      category = null,
      orientation = 'portrait',
      edition = null,
      page_count = null,
      updated_badge = null,
      summary = null,
      file_url = '#',
      file_url_priced = null,
      thumbnail_img = null,
      publish_year = null,
      product_page_thumbnail = null,
      page_name = null,
      image_1 = null,
      image_2 = null,
      page_groups = null,
      status = 'draft',
    } = data;

    const normalizedOrientation = String(orientation || '').trim().toLowerCase() === 'landscape' ? 'landscape' : 'portrait';

    const [result] = await pool.execute(CONTENT_QUERIES.INSERT_CATALOG, [
      cleanOrg,
      name,
      category,
      normalizedOrientation,
      edition || null,
      page_count || null,
      updated_badge || null,
      summary || null,
      file_url,
      file_url_priced,
      thumbnail_img,
      publish_year,
      product_page_thumbnail,
      page_name,
      image_1,
      image_2,
      page_groups ? (typeof page_groups === 'object' ? JSON.stringify(page_groups) : String(page_groups)) : null,
      status,
    ]);

    return {
      id: result.insertId,
      org_code: cleanOrg,
      name,
      status,
    };
  }

  async deleteCatalog(id, orgCode) {
    const cleanOrg = orgCode ?? null;
    const [result] = await pool.execute(CONTENT_QUERIES.DELETE_CATALOG, [id, cleanOrg, cleanOrg]);
    return result.affectedRows > 0;
  }
}

module.exports = new ContentService();
