const fs = require('fs');
const path = require('path');
const { pool, prodPool, prodDbName } = require('../../resources/connection');
const { logAudit } = require('../utils/auditLogger');
const { dropVariantUniqueConstraints } = require('../utils/variantSchemaHelper');

function generateUuid() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function safeSqlJson(val) {
  if (val === null || val === undefined) return null;
  if (typeof val === 'object') {
    return JSON.stringify(val);
  }
  return val;
}

function ensureValidJsonOrNull(val, asArray = false) {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'object') return JSON.stringify(val);
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;
    try {
      JSON.parse(trimmed);
      return trimmed;
    } catch {
      if (asArray) {
        return JSON.stringify(trimmed.split(',').map((s) => s.trim()).filter(Boolean));
      }
      return JSON.stringify(trimmed);
    }
  }
  if (typeof val === 'number') {
    return asArray ? JSON.stringify([val]) : String(val);
  }
  return JSON.stringify(val);
}

class ReleaseSyncService {
  constructor() {
    this._prodCatalogHasPricedCol = null;
    this.backupDir = path.join(__dirname, '../../../../backups');
    if (!fs.existsSync(this.backupDir)) {
      try {
        fs.mkdirSync(this.backupDir, { recursive: true });
      } catch (e) {
        console.error('[ReleaseSyncService] Failed to create backup directory:', e.message);
      }
    }
  }

  async ensureProdTableKeys() {
    if (this._prodKeysReady === true || !prodPool) return true;
    const specs = [
      ['tb_ui_components', 'synced_at DESC'],
      ['tb_ui_templates', 'synced_at DESC'],
      ['tb_ui_page_components', "(status = 'live') DESC, synced_at DESC"],
      ['tb_ui_component_content', "synced_at DESC, (status = 'live') DESC"],
      ['tb_ui_themes', 'id DESC'],
      ['tb_web_blogs', 'synced_at DESC'],
      ['tb_web_blog_content', 'synced_at DESC'],
      ['tb_web_careers', 'synced_at DESC'],
      ['tb_web_catalogs', 'synced_at DESC'],
      ['tb_web_cart', 'id DESC'],
      ['tb_web_customers', 'id DESC'],
      ['tb_web_feed', 'id DESC'],
      ['tb_web_order_items', 'id DESC'],
      ['tb_web_orders', 'id DESC'],
      ['tb_web_response_attachments', 'id DESC'],
      ['tb_web_responses', 'id DESC'],
      ['tb_web_seo', 'id DESC'],
      ['tb_web_sync_log', 'id DESC'],
      ['tb_web_uploads', 'id DESC'],
      ['tb_web_wishlist', 'id DESC'],
    ];
    try {
      for (const [tableName, orderExpr] of specs) {
        try {
          const [idx] = await prodPool.query(`SHOW INDEX FROM \`${tableName}\``);
          if (Array.isArray(idx) && idx.some((i) => i.Key_name === 'PRIMARY')) continue;
          const tmp = `__dedup_${tableName}`;
          await prodPool.query(`DROP TABLE IF EXISTS \`${tmp}\``);
          await prodPool.query(`CREATE TABLE \`${tmp}\` LIKE \`${tableName}\``);
          await prodPool.query(`ALTER TABLE \`${tmp}\` ADD PRIMARY KEY (id)`);
          await prodPool.query(`INSERT IGNORE INTO \`${tmp}\` SELECT * FROM \`${tableName}\` ORDER BY ${orderExpr}`);
          await prodPool.query(`TRUNCATE TABLE \`${tableName}\``);
          await prodPool.query(`ALTER TABLE \`${tableName}\` MODIFY COLUMN id BIGINT(20) UNSIGNED NOT NULL AUTO_INCREMENT, ADD PRIMARY KEY (id)`);
          await prodPool.query(`INSERT INTO \`${tableName}\` SELECT * FROM \`${tmp}\``);
          await prodPool.query(`DROP TABLE \`${tmp}\``);
        } catch (tErr) {
          console.warn(`[ReleaseSyncService.ensureProdTableKeys] ${tableName}:`, tErr.message);
        }
      }
      this._prodKeysReady = true;
      return true;
    } catch (e) {
      console.warn('[ReleaseSyncService.ensureProdTableKeys] Warning:', e.message);
      return false;
    }
  }

  async ensureProdSettingsTable() {
    try {
      await prodPool.query(`
        CREATE TABLE IF NOT EXISTS tb_web_settings (
          setting_key varchar(100) NOT NULL,
          setting_value text DEFAULT NULL,
          updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (setting_key)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);
    } catch (e) {
      console.warn('[ReleaseSyncService.ensureProdSettingsTable] Warning:', e.message);
    }
  }

  async ensureColorSyncColumns() {
    if (this._colorSyncColsReady) return;
    const ensureOnPool = async (targetPool, label) => {
      const checks = [
        ['tb_pdt_commons_colors', 'status', "VARCHAR(30) NOT NULL DEFAULT 'ready_to_live'"],
        ['tb_pdt_products', 'colour_ids', 'TEXT NULL'],
        ['tb_pdt_products', 'default_colour_id', 'BIGINT UNSIGNED NULL'],
      ];
      for (const [table, col, def] of checks) {
        try {
          const [rows] = await targetPool.query(`SHOW COLUMNS FROM \`${table}\``);
          const exists = Array.isArray(rows) && rows.some((r) => String(r.Field || '').toLowerCase() === col.toLowerCase());
          if (!exists) {
            await targetPool.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${col}\` ${def}`);
          }
        } catch (e) {
          console.warn(`[ReleaseSyncService.ensureColorSyncColumns] ${label}.${table}.${col}:`, e.message);
        }
      }
      try {
        const [idxRows] = await targetPool.query(`SHOW INDEX FROM tb_pdt_products`);
        const hasUnique = Array.isArray(idxRows) && idxRows.some((r) => String(r.Key_name || '') === 'uq_org_pdt_code');
        const hasNonUnique = Array.isArray(idxRows) && idxRows.some((r) => String(r.Key_name || '') === 'ix_org_pdt_code');
        if (hasUnique) {
          if (!hasNonUnique) {
            await targetPool.query(`ALTER TABLE tb_pdt_products ADD INDEX ix_org_pdt_code (org_code, pdt_code)`);
          }
          await targetPool.query(`ALTER TABLE tb_pdt_products DROP INDEX uq_org_pdt_code`);
        }
      } catch (idxErr) {
        console.warn(`[ReleaseSyncService.ensureColorSyncColumns] ${label}.tb_pdt_products index:`, idxErr.message);
      }
      try {
        await dropVariantUniqueConstraints(targetPool);
      } catch (varIdxErr) {
        console.warn(`[ReleaseSyncService.ensureColorSyncColumns] ${label}.tb_pdt_variants index:`, varIdxErr.message);
      }
    };
    try {
      await prodPool.query(`
        CREATE TABLE IF NOT EXISTS tb_pdt_commons_colors (
          id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
          org_code varchar(40) NOT NULL DEFAULT 'taiton',
          name varchar(100) NOT NULL,
          image_url varchar(500) DEFAULT NULL,
          hex_code varchar(30) DEFAULT NULL,
          status varchar(30) NOT NULL DEFAULT 'live',
          created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);
    } catch (e) { }
    await ensureOnPool(pool, 'cpanel');
    await ensureOnPool(prodPool, 'web');
    this._colorSyncColsReady = true;
  }

  async ensureProdCatalogsColumns() {
    if (this._prodCatalogColsReady === true) return true;
    try {
      const cols = [
        ['orientation', "VARCHAR(20) NOT NULL DEFAULT 'portrait'"],
        ['file_url_priced', 'VARCHAR(500) NULL'],
        ['edition', 'VARCHAR(120) NULL'],
        ['page_count', 'VARCHAR(120) NULL'],
        ['updated_badge', 'VARCHAR(120) NULL'],
      ];
      const [existingCols] = await prodPool.query('SHOW COLUMNS FROM `tb_web_catalogs`');
      const existingSet = new Set((existingCols || []).map((r) => String(r.Field || '').toLowerCase()));
      for (const [colName, colDef] of cols) {
        if (!existingSet.has(colName.toLowerCase())) {
          await prodPool.query(`ALTER TABLE \`tb_web_catalogs\` ADD COLUMN \`${colName}\` ${colDef}`);
        }
      }
      this._prodCatalogColsReady = true;
      return true;
    } catch (e) {
      console.warn('[ReleaseSyncService] Could not add metadata columns to web_schema.tb_web_catalogs:', e.message);
      this._prodCatalogColsReady = false;
      return false;
    }
  }

  async ensureProdBlogsColumns() {
    if (this._prodBlogColsReady === true) return true;
    try {
      const [existingCols] = await prodPool.query('SHOW COLUMNS FROM `tb_web_blogs`');
      const existingSet = new Set((existingCols || []).map((r) => String(r.Field || '').toLowerCase()));
      if (!existingSet.has('view')) {
        await prodPool.query("ALTER TABLE `tb_web_blogs` ADD COLUMN `view` VARCHAR(20) NOT NULL DEFAULT 'view'");
      }
      this._prodBlogColsReady = true;
      return true;
    } catch (e) {
      console.warn('[ReleaseSyncService] Could not add view column to web_schema.tb_web_blogs:', e.message);
      this._prodBlogColsReady = false;
      return false;
    }
  }

  async ensureProdCareersColumns() {
    if (this._prodCareerColsReady === true) return true;
    try {
      const cols = [
        ['experience', 'VARCHAR(160) NULL'],
        ['qualification', 'VARCHAR(255) NULL'],
        ['salary_range', 'VARCHAR(160) NULL'],
        ['view', "VARCHAR(20) NOT NULL DEFAULT 'view'"],
        ['created_at', 'TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP'],
      ];
      const [existingCols] = await prodPool.query('SHOW COLUMNS FROM `tb_web_careers`');
      const existingSet = new Set((existingCols || []).map((r) => String(r.Field || '').toLowerCase()));
      for (const [colName, colDef] of cols) {
        if (!existingSet.has(colName.toLowerCase())) {
          await prodPool.query(`ALTER TABLE \`tb_web_careers\` ADD COLUMN \`${colName}\` ${colDef}`);
        }
      }
      this._prodCareerColsReady = true;
      return true;
    } catch (e) {
      console.warn('[ReleaseSyncService] Could not add columns to web_schema.tb_web_careers:', e.message);
      this._prodCareerColsReady = false;
      return false;
    }
  }

  // Fetch all items with status 'ready_to_live', 'approved', or deactivated items still live in production
  async getReadyToLiveItems(orgCode) {
    const cleanOrg = String(orgCode || '').trim();
    const isAll = !cleanOrg || cleanOrg.toLowerCase() === 'all';
    const isTaitonFamily = ['tait', 'taiton', 'org_taiton', 'techtrole'].includes(cleanOrg.toLowerCase());
    const orgWhere = isAll ? '' : isTaitonFamily ? "AND LOWER(org_code) IN ('tait', 'taiton', 'org_taiton')" : 'AND LOWER(org_code) = LOWER(?)';
    const orgWhereC = isAll ? '' : isTaitonFamily ? "AND LOWER(c.org_code) IN ('tait', 'taiton', 'org_taiton')" : 'AND LOWER(c.org_code) = LOWER(?)';
    const orgWhereP = isAll ? '' : isTaitonFamily ? "AND LOWER(p.org_code) IN ('tait', 'taiton', 'org_taiton')" : 'AND LOWER(p.org_code) = LOWER(?)';
    const orgWhereCnt = isAll ? '' : isTaitonFamily ? "AND LOWER(cnt.org_code) IN ('tait', 'taiton', 'org_taiton')" : 'AND LOWER(cnt.org_code) = LOWER(?)';
    const params = (isAll || isTaitonFamily) ? [] : [cleanOrg];
    const syncStatuses = "('ready_to_live', 'approved', 'inactive', 'deleted', 'archived')";

    // 1. Categories
    const [categories] = await pool.query(
      `SELECT id, org_code, category as name, category as summary, 'category' as type, status, view, updated_at, content_version
       FROM tb_pdt_categories 
       WHERE status IN ${syncStatuses} ${orgWhere}`,
      params
    );

    // 2. Subcategories (Joined with categories on cat_id)
    const [subcategories] = await pool.query(
      `SELECT sc.id, c.org_code, sc.sub_category as name, sc.sub_category as summary, 'subcategory' as type, sc.status, sc.updated_at, sc.content_version
       FROM tb_pdt_sub_categories sc
       JOIN tb_pdt_categories c ON sc.cat_id = c.id
       WHERE sc.status IN ${syncStatuses} ${orgWhereC}`,
      params
    );

    // 3. Products
    const [products] = await pool.query(
      `SELECT id, org_code, product as name, pdt_code as summary, 'product' as type, status, updated_at, content_version
       FROM tb_pdt_products 
       WHERE status IN ${syncStatuses} ${orgWhere}`,
      params
    );

    // 4. Variants (Joined with products on pdt_id)
    const [variants] = await pool.query(
      `SELECT v.id, p.org_code, v.name as name, v.var_code as summary, 'variant' as type, v.status, v.updated_at, v.content_version
       FROM tb_pdt_variants v
       JOIN tb_pdt_products p ON v.pdt_id = p.id
       WHERE v.status IN ${syncStatuses} ${orgWhereP}`,
      params
    );

    // 5. Blogs
    const [blogs] = await pool.query(
      `SELECT id, org_code, title as name, description as summary, 'blog' as type, status, updated_at, content_version
       FROM tb_web_blogs 
       WHERE status IN ${syncStatuses} ${orgWhere}`,
      params
    );

    // 6. Careers
    const [careers] = await pool.query(
      `SELECT id, org_code, title as name, department as summary, 'career' as type, status, updated_at, content_version
       FROM tb_web_careers 
       WHERE status IN ${syncStatuses} ${orgWhere}`,
      params
    );

    // 7. Catalogs
    const [catalogs] = await pool.query(
      `SELECT id, org_code, name, category as summary, 'catalog' as type, status, updated_at, content_version
       FROM tb_web_catalogs 
       WHERE status IN ${syncStatuses} ${orgWhere}`,
      params
    );

    // 8. SEO
    const [seo] = await pool.query(
      `SELECT id, org_code, title as name, COALESCE(route_ext, description) as summary, 'seo' as type, status, updated_at, content_version
       FROM tb_web_seo 
       WHERE status IN ${syncStatuses} ${orgWhere}`,
      params
    );

    // 9. UI Elements / Web Feed
    const [uiElements] = await pool.query(
      `SELECT id, org_code, title as name, summary, 'ui_element' as type, status, created_at as updated_at, content_version
       FROM tb_web_feed 
       WHERE status IN ${syncStatuses} ${orgWhere}`,
      params
    );

    // 10. UI Layout Configurations
    const [uiLayouts] = await pool.query(
      `SELECT 
         cnt.id,
         cnt.org_code,
         CONCAT(COALESCE(r.page, 'Page'), ' - ', COALESCE(c.label, 'Component')) as name,
         CONCAT('Layout: ', COALESCE(t.label, t.template_key, 'Template')) as summary,
         'ui_layout' as type,
         cnt.status,
         cnt.updated_at,
         cnt.content_version
       FROM tb_ui_component_content cnt
       JOIN tb_ui_page_components pc ON cnt.page_component_id = pc.id
       JOIN tb_ui_components c ON pc.component_id = c.id
       LEFT JOIN tb_config_routes r ON c.page_route_id = r.id
       LEFT JOIN tb_ui_templates t ON cnt.template_id = t.id
       WHERE (cnt.status = 'ready_to_live' OR cnt.status = 'approved') ${orgWhereCnt}`,
      params
    );

    // 11. Explore Spaces
    const [spaces] = await pool.query(
      `SELECT id, org_code, title as name, description as summary, 'space' as type, status, view, updated_at, content_version
       FROM tb_web_spaces 
       WHERE status IN ${syncStatuses} ${orgWhere}`,
      params
    );

    // 12. Videos
    let videos = [];
    try {
      const [vidRows] = await pool.query(
        `SELECT id, org_code, title as name, CONCAT(UPPER(category), COALESCE(CONCAT(' • ', duration), '')) as summary, 'video' as type, status, view, updated_at, content_version
         FROM tb_web_videos
         WHERE status IN ${syncStatuses} ${orgWhere}`,
        params
      );
      videos = vidRows;
    } catch (e) { }

    // 12b. Web Notifications (auto-expire after 7 days)
    let webNotifications = [];
    try {
      await pool.query(
        `UPDATE tb_web_notifications
         SET status = 'inactive'
         WHERE status IN ('live', 'ready_to_live', 'approved')
           AND COALESCE(updated_at, created_at) < DATE_SUB(NOW(), INTERVAL 7 DAY)`
      );
      if (prodPool) {
        await prodPool.query(
          `UPDATE tb_web_notifications
           SET status = 'inactive'
           WHERE status = 'live'
             AND COALESCE(updated_at, created_at) < DATE_SUB(NOW(), INTERVAL 7 DAY)`
        );
      }
    } catch (_) {}
    try {
      const [notifRows] = await pool.query(
        `SELECT id, org_code, title as name, COALESCE(description, link, '') as summary, 'web_notification' as type, status, view, updated_at, content_version
         FROM tb_web_notifications
         WHERE status IN ${syncStatuses} ${orgWhere}`,
        params
      );
      webNotifications = notifRows;
    } catch (e) { }

    // 13. Site Settings (e.g. Storefront Product Price Visibility)
    let siteSettings = [];
    try {
      await this.ensureProdSettingsTable();
      let livePriceMode = 'logged_in';
      const [liveSettingRows] = await prodPool.query(
        `SELECT setting_value FROM tb_web_settings WHERE setting_key = 'price_visibility' LIMIT 1`
      );
      if (liveSettingRows.length > 0 && liveSettingRows[0].setting_value) {
        livePriceMode = liveSettingRows[0].setting_value;
      }

      const [orgRows] = await pool.query(
        `SELECT id, org_code, org_name, ui_prefs, updated_at FROM tb_board_organizations ${isAll ? '' : 'WHERE LOWER(org_code) = LOWER(?)'}`,
        params
      );
      const MODE_LABELS = {
        logged_in: 'Logged-in users only',
        hidden: 'Hidden for all visitors',
        all: 'Visible for all visitors',
      };
      for (const org of orgRows) {
        let prefs = {};
        if (org.ui_prefs) {
          try {
            prefs = typeof org.ui_prefs === 'string' ? JSON.parse(org.ui_prefs) : org.ui_prefs;
          } catch (_) {}
        }
        const branding = prefs.branding || prefs || {};
        const draftMode = branding.priceVisibility;
        if (
          draftMode &&
          ['logged_in', 'hidden', 'all'].includes(draftMode) &&
          (branding.priceVisibilityPendingLive === true || draftMode !== livePriceMode)
        ) {
          siteSettings.push({
            id: org.id,
            org_code: org.org_code,
            name: 'Storefront Product Price Visibility',
            summary: `Mode: ${MODE_LABELS[draftMode] || draftMode}`,
            type: 'site_setting',
            status: 'ready_to_live',
            updated_at: org.updated_at || new Date(),
            content_version: 1,
          });
        }
      }
    } catch (e) { }

    // 14. Commons Colors
    let commonsColors = [];
    try {
      await this.ensureColorSyncColumns();
      const [ccRows] = await pool.query(
        `SELECT id, org_code, name, CONCAT('Hex: ', COALESCE(hex_code, 'N/A')) as summary, 'commons_color' as type, status, updated_at, 1 as content_version
         FROM tb_pdt_commons_colors
         WHERE status IN ${syncStatuses} ${orgWhere}`,
        params
      );
      commonsColors = ccRows;
    } catch (e) { }

    const rawList = [
      ...categories,
      ...subcategories,
      ...products,
      ...variants,
      ...commonsColors,
      ...blogs,
      ...careers,
      ...catalogs,
      ...seo,
      ...uiElements,
      ...uiLayouts,
      ...spaces,
      ...videos,
      ...webNotifications,
      ...siteSettings,
    ];

    // Determine operation type (CREATE vs UPDATE vs DELETE) by checking target production DB
    const deactivatedStatuses = new Set(['inactive', 'deleted', 'archived']);
    const resolvedItems = await Promise.all(
      rawList.map(async (item) => {
        const isDeactivating = deactivatedStatuses.has(String(item.status || '').toLowerCase());
        let opType = 'CREATE';
        try {
          if (item.type === 'site_setting') {
            const [sRows] = await prodPool.query(
              `SELECT setting_key FROM tb_web_settings WHERE setting_key = 'price_visibility' LIMIT 1`
            );
            opType = sRows.length > 0 ? 'UPDATE' : 'CREATE';
            return { ...item, operationType: opType };
          }
          const targetTable = this.getTargetTableName(item.type);
          if (targetTable) {
            const [existRows] = await prodPool.query(
              `SELECT id, status FROM ${targetTable} WHERE id = ? LIMIT 1`,
              [item.id]
            );
            if (existRows.length > 0) {
              if (isDeactivating) {
                if (!['live', 'active'].includes(String(existRows[0].status || '').toLowerCase())) {
                  return null;
                }
                opType = 'DELETE';
              } else {
                opType = 'UPDATE';
              }
            } else if (isDeactivating) {
              return null;
            }
          }
        } catch (e) {
          if (isDeactivating) return null;
        }
        return {
          ...item,
          operationType: opType,
        };
      })
    );

    const allItems = resolvedItems.filter(Boolean);
    const byType = (t) => allItems.filter((i) => i.type === t);

    return {
      total: allItems.length,
      categories: byType('category'),
      subcategories: byType('subcategory'),
      products: byType('product'),
      variants: byType('variant'),
      blogs: byType('blog'),
      careers: byType('career'),
      catalogs: byType('catalog'),
      seo: byType('seo'),
      uiElements: byType('ui_element'),
      uiLayout: byType('ui_layout'),
      uiLayouts: byType('ui_layout'),
      spaces: byType('space'),
      videos: byType('video'),
      webNotifications: byType('web_notification'),
      commonsColors: byType('commons_color'),
      siteSettings: byType('site_setting'),
      site_settings: byType('site_setting'),
      allItems,
    };
  }

  getTargetTableName(type) {
    const map = {
      category: 'tb_pdt_categories',
      subcategory: 'tb_pdt_sub_categories',
      product: 'tb_pdt_products',
      product_info: 'tb_pdt_product_info',
      variant: 'tb_pdt_variants',
      commons_color: 'tb_pdt_commons_colors',
      blog: 'tb_web_blogs',
      blog_content: 'tb_web_blog_content',
      career: 'tb_web_careers',
      catalog: 'tb_web_catalogs',
      seo: 'tb_web_seo',
      ui_element: 'tb_web_feed',
      ui_layout: 'tb_ui_component_content',
      ui: 'tb_web_feed',
      feed: 'tb_web_feed',
      space: 'tb_web_spaces',
      spaces: 'tb_web_spaces',
      explore_space: 'tb_web_spaces',
      video: 'tb_web_videos',
      videos: 'tb_web_videos',
      web_notification: 'tb_web_notifications',
      web_notifications: 'tb_web_notifications',
      notification: 'tb_web_notifications',
      site_setting: 'tb_web_settings',
      site_settings: 'tb_web_settings',
    };
    return map[type] || null;
  }

  // Create snapshot backup files of taiton_cpanel data before sync
  async createSchemaBackups(orgCode) {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupFileName = `snapshot_${orgCode || 'all'}_${timestamp}.json`;
    const backupPath = path.join(this.backupDir, backupFileName);

    const cleanOrg = String(orgCode || '').trim();
    const isAll = !cleanOrg || cleanOrg.toLowerCase() === 'all';
    const orgWhere = isAll ? '' : 'WHERE org_code = ?';
    const orgWhereC = isAll ? '' : 'WHERE c.org_code = ?';
    const orgWhereP = isAll ? '' : 'WHERE p.org_code = ?';
    const orgWhereB = isAll ? '' : 'WHERE b.org_code = ?';
    const params = isAll ? [] : [cleanOrg];

    const tablesToDump = [
      { name: 'tb_pdt_categories', query: `SELECT * FROM tb_pdt_categories ${orgWhere}` },
      { name: 'tb_pdt_sub_categories', query: `SELECT sc.* FROM tb_pdt_sub_categories sc JOIN tb_pdt_categories c ON sc.cat_id = c.id ${orgWhereC}` },
      { name: 'tb_pdt_products', query: `SELECT * FROM tb_pdt_products ${orgWhere}` },
      { name: 'tb_pdt_product_info', query: `SELECT pi.* FROM tb_pdt_product_info pi JOIN tb_pdt_products p ON pi.pdt_id = p.id ${orgWhereP}` },
      { name: 'tb_pdt_variants', query: `SELECT v.* FROM tb_pdt_variants v JOIN tb_pdt_products p ON v.pdt_id = p.id ${orgWhereP}` },
      { name: 'tb_web_blogs', query: `SELECT * FROM tb_web_blogs ${orgWhere}` },
      { name: 'tb_web_blog_content', query: `SELECT bc.* FROM tb_web_blog_content bc JOIN tb_web_blogs b ON bc.blog_id = b.id ${orgWhereB}` },
      { name: 'tb_web_careers', query: `SELECT * FROM tb_web_careers ${orgWhere}` },
      { name: 'tb_web_catalogs', query: `SELECT * FROM tb_web_catalogs ${orgWhere}` },
      { name: 'tb_web_seo', query: `SELECT * FROM tb_web_seo ${orgWhere}` },
      { name: 'tb_web_feed', query: `SELECT * FROM tb_web_feed ${orgWhere}` },
      { name: 'tb_web_spaces', query: `SELECT * FROM tb_web_spaces ${orgWhere}` },
      { name: 'tb_web_space_hotspots', query: `SELECT h.* FROM tb_web_space_hotspots h JOIN tb_web_spaces s ON h.space_id = s.id ${isAll ? '' : 'WHERE s.org_code = ?'}` },
      { name: 'tb_web_videos', query: `SELECT * FROM tb_web_videos ${orgWhere}` },
      { name: 'tb_web_notifications', query: `SELECT * FROM tb_web_notifications ${orgWhere}` },
    ];

    const snapshotData = { orgCode: cleanOrg, timestamp, tables: {} };
    for (const item of tablesToDump) {
      try {
        const [rows] = await pool.query(item.query, params);
        snapshotData.tables[item.name] = rows;
      } catch (err) {
        snapshotData.tables[item.name] = [];
      }
    }

    try {
      fs.writeFileSync(backupPath, JSON.stringify(snapshotData, null, 2), 'utf8');
    } catch (e) {
      console.error('[ReleaseSyncService] Failed writing backup file:', e.message);
    }
    return { success: true, backupFileName, backupPath };
  }

  // Execute Go-For-Live release (Transactional Outbox Pattern & Two-Phase Publish)
  async executeGoLiveRelease({
    orgCode,
    userId = 0,
    userName = 'Organization Admin',
    releaseNote = '',
    selectedItemKeys = [],
  }) {
    const cleanOrg = String(orgCode || '').trim();
    await this.ensureProdCatalogsColumns();
    const readyItems = await this.getReadyToLiveItems(cleanOrg);
    const itemMap = new Set(selectedItemKeys.map((k) => String(k).trim()));

    // 1. Generate pre-release snapshot file
    const backupResult = await this.createSchemaBackups(cleanOrg);

    // 2. Initialize Release Batch (Status: PREPARING)
    const batchUuid = generateUuid();
    const releaseVersion = `REL-${cleanOrg.toUpperCase()}-${Date.now()}`;
    const [batchRes] = await pool.execute(
      `INSERT INTO tb_cpanel_release_batches 
       (batch_uuid, org_code, release_version, status, total_items, release_note, backup_snapshot_path, created_by, created_by_name)
       VALUES (?, ?, ?, 'PREPARING', ?, ?, ?, ?, ?)`,
      [
        batchUuid,
        cleanOrg,
        releaseVersion,
        readyItems.allItems.length,
        releaseNote || `Production Release by ${userName}`,
        backupResult.backupFileName || backupResult.backupPath || '',
        userId,
        userName,
      ]
    );
    const batchId = batchRes.insertId;

    // 3. Populate Release Batch Items & Transition to SYNCING
    await pool.execute(`UPDATE tb_cpanel_release_batches SET status = 'SYNCING' WHERE id = ?`, [batchId]);

    let syncedCount = 0;
    const syncedBreakdown = {
      category: 0,
      subcategory: 0,
      product: 0,
      variant: 0,
      commons_color: 0,
      blog: 0,
      career: 0,
      catalog: 0,
      seo: 0,
      ui_element: 0,
      ui_layout: 0,
      space: 0,
      video: 0,
      web_notification: 0,
      site_setting: 0,
    };

    // 4. Safe Atomic Sync into Target Production DB (web_schema) + Undo Log Capture
    try {
      for (const item of readyItems.allItems) {
        const key = `${item.type}:${item.id}`;
        const isSelected = selectedItemKeys.length === 0 || itemMap.has(key) || itemMap.has(String(item.id));

        if (!isSelected) continue;

        if (item.type === 'site_setting') {
          await this.ensureProdSettingsTable();
          const [orgRows] = await pool.query(`SELECT id, org_code, ui_prefs FROM tb_board_organizations WHERE id = ? LIMIT 1`, [item.id]);
          if (orgRows.length === 0) continue;
          const orgRow = orgRows[0];
          let prefs = {};
          if (orgRow.ui_prefs) {
            try {
              prefs = typeof orgRow.ui_prefs === 'string' ? JSON.parse(orgRow.ui_prefs) : orgRow.ui_prefs;
            } catch (_) {}
          }
          const branding = prefs.branding || prefs || {};
          const priceMode = ['logged_in', 'hidden', 'all'].includes(branding.priceVisibility)
            ? branding.priceVisibility
            : 'logged_in';

          let previousState = null;
          let operationType = 'CREATE';
          try {
            const [prodSettingRows] = await prodPool.query(
              `SELECT * FROM tb_web_settings WHERE setting_key = 'price_visibility' LIMIT 1`
            );
            if (prodSettingRows.length > 0) {
              previousState = JSON.stringify(prodSettingRows[0]);
              operationType = 'UPDATE';
            }
          } catch (_) {}

          await pool.execute(
            `INSERT INTO sync_revert_logs (batch_id, table_name, record_id, previous_state, previous_status, previous_is_active)
             VALUES (?, 'tb_web_settings', ?, ?, 'ready_to_live', 1)`,
            [batchId, item.id, previousState]
          );

          await pool.execute(
            `INSERT INTO tb_cpanel_release_batch_items 
             (batch_id, content_type, table_name, record_id, title, operation_type, source_version, payload_json, status)
             VALUES (?, 'site_setting', 'tb_web_settings', ?, ?, ?, 1, ?, 'pending')`,
            [batchId, item.id, item.name || 'Storefront Product Price Visibility', operationType, JSON.stringify({ setting_key: 'price_visibility', setting_value: priceMode })]
          );

          await prodPool.query(
            `INSERT INTO tb_web_settings (setting_key, setting_value)
             VALUES ('price_visibility', ?)
             ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_at = CURRENT_TIMESTAMP`,
            [priceMode]
          );

          if (prefs.branding) {
            prefs.branding.priceVisibilityPendingLive = false;
          } else {
            prefs.priceVisibilityPendingLive = false;
          }
          await pool.execute(
            `UPDATE tb_board_organizations SET ui_prefs = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
            [JSON.stringify(prefs), item.id]
          );

          await pool.execute(
            `UPDATE tb_cpanel_release_batch_items SET status = 'applied' WHERE batch_id = ? AND record_id = ? AND table_name = 'tb_web_settings'`,
            [batchId, item.id]
          );

          syncedCount++;
          syncedBreakdown.site_setting++;
          continue;
        }

        const tableName = this.getTargetTableName(item.type);
        if (!tableName) continue;

        // Fetch full source row from taiton_cpanel
        const [sourceRows] = await pool.query(`SELECT * FROM ${tableName} WHERE id = ?`, [item.id]);
        if (sourceRows.length === 0) continue;
        const sourceRow = sourceRows[0];

        // Capture previous state in target web_schema (Undo Log)
        let previousState = null;
        let operationType = 'CREATE';
        try {
          const [prodRows] = await prodPool.query(`SELECT * FROM ${tableName} WHERE id = ?`, [item.id]);
          if (prodRows.length > 0) {
            previousState = JSON.stringify(prodRows[0]);
            operationType = 'UPDATE';
          }
        } catch (pErr) { }

        // Record into sync_revert_logs
        await pool.execute(
          `INSERT INTO sync_revert_logs (batch_id, table_name, record_id, previous_state, previous_status, previous_is_active)
           VALUES (?, ?, ?, ?, ?, 1)`,
          [batchId, tableName, item.id, previousState, sourceRow.status || 'ready_to_live']
        );

        // Record in release_batch_items
        const isDeactivatingItem = ['inactive', 'deleted', 'archived'].includes(String(sourceRow.status || '').toLowerCase());
        const batchOpType = isDeactivatingItem ? 'DELETE' : operationType;
        await pool.execute(
          `INSERT INTO tb_cpanel_release_batch_items 
           (batch_id, content_type, table_name, record_id, title, operation_type, source_version, payload_json, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
          [
            batchId,
            item.type,
            tableName,
            item.id,
            item.name || item.title || `${item.type} #${item.id}`,
            batchOpType,
            sourceRow.content_version || 1,
            JSON.stringify(sourceRow),
          ]
        );

        // Upsert into target web_schema (throws immediately if query/constraint fails)
        await this.upsertToProduction(item.type, tableName, sourceRow, cleanOrg);

        // Preserve deactivated statuses in cPanel so inactive/deleted records remain marked inactive
        if (!isDeactivatingItem) {
          await pool.execute(
            `UPDATE ${tableName} SET status = 'live', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
            [item.id]
          );
        }

        // Mark batch item as applied
        await pool.execute(
          `UPDATE tb_cpanel_release_batch_items SET status = 'applied' WHERE batch_id = ? AND record_id = ? AND table_name = ?`,
          [batchId, item.id, tableName]
        );

        syncedCount++;
        if (syncedBreakdown[item.type] !== undefined) {
          syncedBreakdown[item.type]++;
        }
      }

      // 5. Finalize Batch as COMMITTED
      await pool.execute(
        `UPDATE tb_cpanel_release_batches 
         SET status = 'COMMITTED', total_items = ?, synced_breakdown = ?, committed_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [syncedCount, JSON.stringify(syncedBreakdown), batchId]
      );

      // Also update legacy table for backward compatibility
      try {
        await pool.execute(
          `INSERT INTO tb_sync_releases (org_code, release_version, released_by, released_by_name, synced_counts, backup_snapshot_path, status)
           VALUES (?, ?, ?, ?, ?, ?, 'completed')`,
          [cleanOrg, releaseVersion, userId, userName, JSON.stringify(syncedBreakdown), backupResult.backupFileName || '']
        );
      } catch (e) { }

      // 6. Record Audit Trail
      await logAudit({
        orgCode: cleanOrg,
        tableName: 'tb_cpanel_release_batches',
        recordId: batchId,
        action: 'approval',
        maker: userName,
        message: `Executed Production Website Release ${releaseVersion} (${syncedCount} items published live)`,
        createdBy: userId,
        newVal: { batchUuid, releaseVersion, syncedBreakdown, totalItems: syncedCount },
      });

      return {
        success: true,
        batchId,
        batchUuid,
        releaseVersion,
        syncedCount,
        syncedBreakdown,
        backupFile: backupResult.backupFileName,
      };
    } catch (syncErr) {
      console.error(`[ReleaseSyncService] Go Live submission failed on batch #${batchId}:`, syncErr.message);

      // AUTOMATIC ROLLBACK: Revert any items that were modified during this failed batch
      try {
        await prodPool.query('SET FOREIGN_KEY_CHECKS = 0');
      } catch (e) { }

      try {
        const [partialLogs] = await pool.execute(
          `SELECT * FROM sync_revert_logs WHERE batch_id = ? ORDER BY id DESC`,
          [batchId]
        );

        for (const log of partialLogs) {
          try {
            if (log.table_name === 'tb_web_settings') {
              if (!log.previous_state) {
                await prodPool.query(`DELETE FROM tb_web_settings WHERE setting_key = 'price_visibility'`);
              } else {
                const prev = typeof log.previous_state === 'string' ? JSON.parse(log.previous_state) : log.previous_state;
                await this.restorePreviousState('tb_web_settings', log.record_id, prev);
              }
              try {
                const [orgRows] = await pool.query(`SELECT ui_prefs FROM tb_board_organizations WHERE id = ? LIMIT 1`, [log.record_id]);
                if (orgRows.length > 0 && orgRows[0].ui_prefs) {
                  const prefs = typeof orgRows[0].ui_prefs === 'string' ? JSON.parse(orgRows[0].ui_prefs) : orgRows[0].ui_prefs;
                  if (prefs.branding) prefs.branding.priceVisibilityPendingLive = true;
                  await pool.execute(`UPDATE tb_board_organizations SET ui_prefs = ? WHERE id = ?`, [JSON.stringify(prefs), log.record_id]);
                }
              } catch (_) {}
              continue;
            }
            if (!log.previous_state) {
              // Delete newly inserted row from web_schema
              await prodPool.query(`DELETE FROM ${log.table_name} WHERE id = ?`, [log.record_id]);
              if (log.table_name === 'tb_pdt_products') {
                await prodPool.query(`DELETE FROM tb_pdt_product_info WHERE pdt_id = ?`, [log.record_id]);
              } else if (log.table_name === 'tb_web_blogs') {
                await prodPool.query(`DELETE FROM tb_web_blog_content WHERE blog_id = ?`, [log.record_id]);
              } else if (log.table_name === 'tb_web_spaces') {
                await prodPool.query(`DELETE FROM tb_web_space_hotspots WHERE space_id = ?`, [log.record_id]);
              } else if (log.table_name === 'tb_ui_component_content') {
                // Restore previous archived content in web_schema if available
                try {
                  const [cntRows] = await pool.query('SELECT page_component_id FROM tb_ui_component_content WHERE id = ?', [log.record_id]);
                  if (cntRows.length > 0) {
                    await prodPool.query(
                      `UPDATE tb_ui_component_content SET status = 'live', synced_at = CURRENT_TIMESTAMP 
                       WHERE page_component_id = ? AND status = 'archived' ORDER BY id DESC LIMIT 1`,
                      [cntRows[0].page_component_id]
                    );
                  }
                } catch (e) {
                  console.warn('[ReleaseSyncService] Error restoring previous web_schema UI layout content:', e.message);
                }
              }
            } else {
              // Restore previous snapshot state into web_schema
              const prev = typeof log.previous_state === 'string' ? JSON.parse(log.previous_state) : log.previous_state;
              await this.restorePreviousState(log.table_name, log.record_id, prev);
            }

            // Determine correct revert status for cPanel table
            let revertStatus = log.previous_status || 'ready_to_live';
            if (log.table_name === 'tb_ui_component_content' || log.table_name === 'tb_ui_page_components') {
              revertStatus = (revertStatus === 'ready_to_live' || !revertStatus) ? 'approved' : revertStatus;
            } else if (log.table_name === 'tb_board_users') {
              revertStatus = 'active';
            }

            // Reset status in taiton_cpanel back to revertStatus
            await pool.execute(
              `UPDATE ${log.table_name} SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
              [revertStatus, log.record_id]
            );

            if (log.table_name === 'tb_ui_component_content') {
              try {
                const [cntRows] = await pool.query('SELECT page_component_id FROM tb_ui_component_content WHERE id = ?', [log.record_id]);
                if (cntRows.length > 0) {
                  const pcId = cntRows[0].page_component_id;
                  const [liveOther] = await pool.query("SELECT id FROM tb_ui_component_content WHERE page_component_id = ? AND status = 'live' AND id != ?", [pcId, log.record_id]);
                  const pcStatus = liveOther.length > 0 ? 'live' : 'approved';
                  await pool.execute(
                    `UPDATE tb_ui_page_components SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
                    [pcStatus, pcId]
                  );
                }
              } catch (pcErr) {
                console.warn('[ReleaseSyncService] Error reverting tb_ui_page_components status:', pcErr.message);
              }
            }
          } catch (rErr) {
            console.error(`[ReleaseSyncService] Rollback error for ${log.table_name} #${log.record_id}:`, rErr.message);
          }
        }
      } catch (revertErr) {
        console.error('[ReleaseSyncService] Critical error during partial rollback:', revertErr.message);
      }

      try {
        await prodPool.query('SET FOREIGN_KEY_CHECKS = 1');
      } catch (e) { }

      // Mark batch as FAILED
      await pool.execute(
        `UPDATE tb_cpanel_release_batches 
         SET status = 'FAILED', release_note = ? 
         WHERE id = ?`,
        [`Failed: ${syncErr.message}`, batchId]
      );

      // Record Audit Log for failure
      try {
        await logAudit({
          orgCode: cleanOrg,
          tableName: 'tb_cpanel_release_batches',
          recordId: batchId,
          action: 'rejection',
          maker: userName,
          message: `Production Website Release FAILED: ${syncErr.message}`,
          createdBy: userId,
          newVal: { batchUuid, releaseVersion, error: syncErr.message },
        });
      } catch (aErr) { }

      // Stop entire submission and throw failure error
      throw new Error(`Go to Live is failed: ${syncErr.message || 'Database release error.'}`);
    }
  }

  async ensureCategoryInProduction(catId, orgCode) {
    if (!catId) return;
    try {
      const [exists] = await prodPool.query(`SELECT id FROM tb_pdt_categories WHERE id = ?`, [catId]);
      if (exists.length === 0) {
        const [sourceRows] = await pool.query(`SELECT * FROM tb_pdt_categories WHERE id = ?`, [catId]);
        if (sourceRows.length > 0) {
          const row = sourceRows[0];
          await this.upsertToProduction('category', 'tb_pdt_categories', row, row.org_code || orgCode);
        }
      }
    } catch (e) { }
  }

  async ensureSubcategoryInProduction(subId, orgCode) {
    if (!subId) return;
    try {
      const [exists] = await prodPool.query(`SELECT id FROM tb_pdt_sub_categories WHERE id = ?`, [subId]);
      if (exists.length === 0) {
        const [sourceRows] = await pool.query(`SELECT * FROM tb_pdt_sub_categories WHERE id = ?`, [subId]);
        if (sourceRows.length > 0) {
          const row = sourceRows[0];
          if (row.cat_id) {
            await this.ensureCategoryInProduction(row.cat_id, orgCode);
          }
          await this.upsertToProduction('subcategory', 'tb_pdt_sub_categories', row, orgCode);
        }
      }
    } catch (e) { }
  }

  async ensureProductInProduction(pdtId, orgCode) {
    if (!pdtId) return;
    try {
      const [exists] = await prodPool.query(`SELECT id FROM tb_pdt_products WHERE id = ?`, [pdtId]);
      if (exists.length === 0) {
        const [sourceRows] = await pool.query(`SELECT * FROM tb_pdt_products WHERE id = ?`, [pdtId]);
        if (sourceRows.length > 0) {
          const row = sourceRows[0];
          await this.upsertToProduction('product', 'tb_pdt_products', row, row.org_code || orgCode);
        }
      }
    } catch (e) { }
  }

  // Upsert a record safely and idempotently into web_schema
  async upsertToProduction(type, tableName, row, orgCode) {
    try {
      await this.ensureProdTableKeys();
      try {
        await prodPool.query('SET FOREIGN_KEY_CHECKS = 0');
      } catch (e) { }

      const explicitOrg = orgCode && String(orgCode).toLowerCase() !== 'all' ? String(orgCode).trim() : '';
      const recordOrg = explicitOrg || row.org_code || '';
      const rowStatus = String(row.status || '').toLowerCase();
      const isDeactivated = rowStatus === 'inactive' || rowStatus === 'deleted' || rowStatus === 'archived';
      const isHidden = String(row.view || '').toLowerCase() === 'hide';
      const prodStatus = (isDeactivated || isHidden) ? 'archived' : 'live';
      const spaceProdStatus = isDeactivated ? 'archived' : 'live';

      if (tableName === 'tb_pdt_categories') {
        const catType = (row.type === 'sub category' || row.type === 'sc') ? 'sc' : (row.type === 'sub sub category' || row.type === 's2c') ? 's2c' : 'cat';
        const catDesc = row.description !== undefined && row.description !== null ? String(row.description) : '';
        const catCatalogId = (row.catalog_id !== undefined && row.catalog_id !== null && /^\d+$/.test(String(row.catalog_id).trim()))
          ? Number(String(row.catalog_id).trim())
          : null;

        await prodPool.query(
          `INSERT INTO tb_pdt_categories (id, org_code, type, parent_id, category, description, img, banner_img, catalog_id, url_slug, sort_order, status, content_version, synced_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
           ON DUPLICATE KEY UPDATE 
             org_code = VALUES(org_code),
             type = VALUES(type),
             parent_id = VALUES(parent_id),
             category = VALUES(category),
             description = VALUES(description),
             img = VALUES(img),
             banner_img = VALUES(banner_img),
             catalog_id = VALUES(catalog_id),
             url_slug = VALUES(url_slug),
             sort_order = VALUES(sort_order),
             status = VALUES(status),
             content_version = VALUES(content_version),
             synced_at = CURRENT_TIMESTAMP`,
          [row.id, recordOrg, catType, row.parent_id || 0, row.category, catDesc, row.img || null, row.banner_img || null, catCatalogId, row.url_slug || null, row.sort_order || row.id, prodStatus, row.content_version || 1]
        );
      } else if (tableName === 'tb_pdt_sub_categories') {
        if (row.cat_id) {
          await this.ensureCategoryInProduction(row.cat_id, recordOrg);
        }

        await prodPool.query(
          `INSERT INTO tb_pdt_sub_categories (id, cat_id, sub_category, img, status, content_version, synced_at)
           VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
           ON DUPLICATE KEY UPDATE 
             cat_id = VALUES(cat_id),
             sub_category = VALUES(sub_category),
             img = VALUES(img),
             status = VALUES(status),
             content_version = VALUES(content_version),
             synced_at = CURRENT_TIMESTAMP`,
          [row.id, row.cat_id, row.sub_category, row.img || null, prodStatus, row.content_version || 1]
        );
      } else if (tableName === 'tb_pdt_products') {
        await this.ensureColorSyncColumns();
        if (row.parent_id) {
          await this.ensureCategoryInProduction(row.parent_id, recordOrg);
        }
        if (row.sub_id) {
          await this.ensureSubcategoryInProduction(row.sub_id, recordOrg);
        }

        await prodPool.query(
          `INSERT INTO tb_pdt_products (id, org_code, parent_id, sub_id, pdt_code, product, primary_img, brand, default_colour, default_colour_id, colours, colour_ids, url_slug, sort_order, status, content_version, synced_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
           ON DUPLICATE KEY UPDATE 
             org_code = VALUES(org_code),
             parent_id = VALUES(parent_id),
             sub_id = VALUES(sub_id),
             pdt_code = VALUES(pdt_code),
             product = VALUES(product),
             primary_img = VALUES(primary_img),
             brand = VALUES(brand),
             default_colour = VALUES(default_colour),
             default_colour_id = VALUES(default_colour_id),
             colours = VALUES(colours),
             colour_ids = VALUES(colour_ids),
             url_slug = VALUES(url_slug),
             sort_order = VALUES(sort_order),
             status = VALUES(status),
             content_version = VALUES(content_version),
             synced_at = CURRENT_TIMESTAMP`,
          [
            row.id,
            recordOrg,
            row.parent_id || 0,
            row.sub_id || null,
            row.pdt_code || `PRD-${row.id}`,
            row.product || '',
            safeSqlJson(row.primary_img),
            row.brand || null,
            row.default_colour || null,
            row.default_colour_id || null,
            safeSqlJson(row.colours),
            safeSqlJson(row.colour_ids),
            row.url_slug || null,
            row.sort_order || row.id,
            prodStatus,
            row.content_version || 1,
          ]
        );

        // Also sync product info if exists
        const [infoRows] = await pool.query(`SELECT * FROM tb_pdt_product_info WHERE pdt_id = ?`, [row.id]);
        if (infoRows.length > 0) {
          const info = infoRows[0];
          await prodPool.query(
            `INSERT INTO tb_pdt_product_info (id, pdt_id, \`desc\`, price, features, specs, addl_features, pdt_imgs, acces, variants, accs, related_pdts, brand, default_colour, colours, kits, content_version, synced_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
             ON DUPLICATE KEY UPDATE 
               \`desc\` = VALUES(\`desc\`),
               price = VALUES(price),
               features = VALUES(features),
               specs = VALUES(specs),
               addl_features = VALUES(addl_features),
               pdt_imgs = VALUES(pdt_imgs),
               acces = VALUES(acces),
               variants = VALUES(variants),
               accs = VALUES(accs),
               related_pdts = VALUES(related_pdts),
               brand = VALUES(brand),
               default_colour = VALUES(default_colour),
               colours = VALUES(colours),
               kits = VALUES(kits),
               content_version = VALUES(content_version),
               synced_at = CURRENT_TIMESTAMP`,
            [
              info.id,
              info.pdt_id,
              info.desc || null,
              info.price ?? 0,
              ensureValidJsonOrNull(info.features),
              ensureValidJsonOrNull(info.specs),
              ensureValidJsonOrNull(info.addl_features),
              ensureValidJsonOrNull(info.pdt_imgs, true),
              info.acces || null,
              ensureValidJsonOrNull(info.variants, true),
              ensureValidJsonOrNull(info.accs || info.acces, true),
              ensureValidJsonOrNull(info.related_pdts, true),
              info.brand || row.brand || null,
              info.default_colour || row.default_colour || null,
              ensureValidJsonOrNull(info.colours || row.colours, true),
              ensureValidJsonOrNull(info.kits, true),
              info.content_version || 1,
            ]
          );
        }
      } else if (tableName === 'tb_pdt_variants') {
        if (row.pdt_id) {
          await this.ensureProductInProduction(row.pdt_id, recordOrg);
        }

        const varSyncSql = `INSERT INTO tb_pdt_variants (id, pdt_id, var_code, name, colour, price, discount, sku, primary_img, imgs, url_slug, sort_order, status, content_version, synced_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
           ON DUPLICATE KEY UPDATE 
             pdt_id = VALUES(pdt_id),
             var_code = VALUES(var_code),
             name = VALUES(name),
             colour = VALUES(colour),
             price = VALUES(price),
             discount = VALUES(discount),
             sku = VALUES(sku),
             primary_img = VALUES(primary_img),
             imgs = VALUES(imgs),
             url_slug = VALUES(url_slug),
             sort_order = VALUES(sort_order),
             status = VALUES(status),
             content_version = VALUES(content_version),
             synced_at = CURRENT_TIMESTAMP`;
        const varSyncParams = [
          row.id,
          row.pdt_id,
          row.var_code || `VAR-${row.id}`,
          row.name || '',
          row.colour || null,
          row.price ?? 0,
          row.discount ?? 0,
          row.sku || '',
          safeSqlJson(row.primary_img),
          safeSqlJson(row.imgs),
          row.url_slug || null,
          row.sort_order || row.id,
          prodStatus,
          row.content_version || 1,
        ];
        try {
          await prodPool.query(varSyncSql, varSyncParams);
        } catch (varSyncErr) {
          if (varSyncErr.code === 'ER_DUP_ENTRY') {
            await dropVariantUniqueConstraints(prodPool);
            await prodPool.query(varSyncSql, varSyncParams);
          } else {
            throw varSyncErr;
          }
        }

        // Sync commons colors swatch hex codes to web_schema so variant colors stay accurate
        try {
          await prodPool.query(`
            CREATE TABLE IF NOT EXISTS tb_pdt_commons_colors (
              id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
              org_code varchar(40) NOT NULL DEFAULT 'taiton',
              name varchar(100) NOT NULL,
              image_url varchar(500) DEFAULT NULL,
              hex_code varchar(30) DEFAULT NULL,
              created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
              updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              PRIMARY KEY (id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
          `);
          const [cRows] = await pool.query(`SELECT id, org_code, name, image_url, hex_code FROM tb_pdt_commons_colors`);
          for (const cc of cRows) {
            await prodPool.query(
              `INSERT INTO tb_pdt_commons_colors (id, org_code, name, image_url, hex_code)
               VALUES (?, ?, ?, ?, ?)
               ON DUPLICATE KEY UPDATE org_code = VALUES(org_code), name = VALUES(name), image_url = VALUES(image_url), hex_code = VALUES(hex_code)`,
              [cc.id, cc.org_code || 'taiton', cc.name, cc.image_url || null, cc.hex_code || null]
            );
          }
          const activeColorIds = cRows.map((c) => Number(c.id)).filter((n) => !isNaN(n) && n > 0);
          if (activeColorIds.length > 0) {
            await prodPool.query(`DELETE FROM tb_pdt_commons_colors WHERE id NOT IN (${activeColorIds.map(() => '?').join(',')})`, activeColorIds);
          } else {
            await prodPool.query(`DELETE FROM tb_pdt_commons_colors`);
          }
        } catch (ccErr) {
          console.warn('[ReleaseSyncService] Commons colors sync warning:', ccErr.message);
        }
      } else if (tableName === 'tb_pdt_commons_colors') {
        await this.ensureColorSyncColumns();
        await prodPool.query(
          `INSERT INTO tb_pdt_commons_colors (id, org_code, name, image_url, hex_code, status)
           VALUES (?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE org_code = VALUES(org_code), name = VALUES(name), image_url = VALUES(image_url), hex_code = VALUES(hex_code), status = VALUES(status)`,
          [row.id, recordOrg, row.name || '', row.image_url || null, row.hex_code || null, prodStatus]
        );
        // Propagate updated color name/ID across already-synced products in web_schema
        try {
          const numColorId = Number(row.id);
          const nextColorName = String(row.name || '').trim();
          const [cpanelLinkedProducts] = await pool.query(
            `SELECT id, default_colour, default_colour_id, colours, colour_ids FROM tb_pdt_products WHERE status != 'deleted'`
          );
          for (const cpP of cpanelLinkedProducts) {
            const ids = (() => {
              try {
                const parsed = typeof cpP.colour_ids === 'string' ? JSON.parse(cpP.colour_ids) : cpP.colour_ids;
                return Array.isArray(parsed) ? parsed.map(Number) : [];
              } catch { return []; }
            })();
            if (ids.includes(numColorId) || Number(cpP.default_colour_id) === numColorId) {
              await prodPool.query(
                `UPDATE tb_pdt_products SET default_colour = ?, default_colour_id = ?, colours = ?, colour_ids = ?, synced_at = CURRENT_TIMESTAMP WHERE id = ?`,
                [cpP.default_colour, cpP.default_colour_id, cpP.colours, cpP.colour_ids, cpP.id]
              );
              await prodPool.query(
                `UPDATE tb_pdt_product_info SET default_colour = ?, colours = ?, synced_at = CURRENT_TIMESTAMP WHERE pdt_id = ?`,
                [cpP.default_colour, cpP.colours, cpP.id]
              );
            }
          }
          if (nextColorName) {
            await prodPool.query(
              `UPDATE tb_pdt_variants SET colour = ? WHERE LOWER(TRIM(colour)) = LOWER(?)`,
              [nextColorName, nextColorName]
            );
          }
        } catch (propErr) {
          console.warn('[ReleaseSyncService] Commons color product propagation warning:', propErr.message);
        }
      } else if (tableName === 'tb_web_blogs') {
        const hasBlogView = await this.ensureProdBlogsColumns();
        const blogDesc = row.description !== undefined && row.description !== null
          ? String(row.description).slice(0, 500)
          : null;
        if (hasBlogView) {
          await prodPool.query(
            `INSERT INTO tb_web_blogs (id, org_code, highlighter, title, description, written_by, status, view, content_version, created_at, synced_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
             ON DUPLICATE KEY UPDATE 
               org_code = VALUES(org_code),
               highlighter = VALUES(highlighter),
               title = VALUES(title),
               description = VALUES(description),
               written_by = VALUES(written_by),
               status = VALUES(status),
               view = VALUES(view),
               content_version = VALUES(content_version),
               synced_at = CURRENT_TIMESTAMP`,
            [row.id, recordOrg, row.highlighter || null, row.title || '', blogDesc, row.written_by || null, prodStatus, row.view || 'view', row.content_version || 1, row.created_at || new Date()]
          );
        } else {
          await prodPool.query(
            `INSERT INTO tb_web_blogs (id, org_code, highlighter, title, description, written_by, status, content_version, created_at, synced_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
             ON DUPLICATE KEY UPDATE 
               org_code = VALUES(org_code),
               highlighter = VALUES(highlighter),
               title = VALUES(title),
               description = VALUES(description),
               written_by = VALUES(written_by),
               status = VALUES(status),
               content_version = VALUES(content_version),
               synced_at = CURRENT_TIMESTAMP`,
            [row.id, recordOrg, row.highlighter || null, row.title || '', blogDesc, row.written_by || null, prodStatus, row.content_version || 1, row.created_at || new Date()]
          );
        }

        // Also sync blog content if exists
        const [bcRows] = await pool.query(`SELECT * FROM tb_web_blog_content WHERE blog_id = ?`, [row.id]);
        if (bcRows.length > 0) {
          const bc = bcRows[0];
          await prodPool.query(
            `INSERT INTO tb_web_blog_content (id, blog_id, primary_image, post_content, related_links, related_posts, content_version, synced_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
             ON DUPLICATE KEY UPDATE 
               primary_image = VALUES(primary_image),
               post_content = VALUES(post_content),
               related_links = VALUES(related_links),
               related_posts = VALUES(related_posts),
               content_version = VALUES(content_version),
               synced_at = CURRENT_TIMESTAMP`,
            [
              bc.id,
              bc.blog_id,
              safeSqlJson(bc.primary_image),
              safeSqlJson(bc.post_content),
              safeSqlJson(bc.related_links),
              safeSqlJson(bc.related_posts),
              bc.content_version || 1,
            ]
          );
        }
      } else if (tableName === 'tb_web_careers') {
        const hasCareerCols = await this.ensureProdCareersColumns();
        if (hasCareerCols) {
          await prodPool.query(
            `INSERT INTO tb_web_careers (id, org_code, title, department, location, employment_type, experience, qualification, salary_range, description, requirements, apply_link, status, view, content_version, created_at, synced_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP), CURRENT_TIMESTAMP)
             ON DUPLICATE KEY UPDATE 
               org_code = VALUES(org_code),
               title = VALUES(title),
               department = VALUES(department),
               location = VALUES(location),
               employment_type = VALUES(employment_type),
               experience = VALUES(experience),
               qualification = VALUES(qualification),
               salary_range = VALUES(salary_range),
               description = VALUES(description),
               requirements = VALUES(requirements),
               apply_link = VALUES(apply_link),
               status = VALUES(status),
               view = VALUES(view),
               content_version = VALUES(content_version),
               created_at = COALESCE(VALUES(created_at), created_at),
               synced_at = CURRENT_TIMESTAMP`,
            [
              row.id,
              recordOrg,
              row.title || '',
              row.department || null,
              row.location || null,
              row.employment_type || null,
              row.experience || null,
              row.qualification || null,
              row.salary_range || null,
              safeSqlJson(row.description),
              safeSqlJson(row.requirements),
              row.apply_link || null,
              prodStatus,
              row.view || 'view',
              row.content_version || 1,
              row.created_at || null,
            ]
          );
        } else {
          await prodPool.query(
            `INSERT INTO tb_web_careers (id, org_code, title, department, location, employment_type, description, requirements, apply_link, status, content_version, synced_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
             ON DUPLICATE KEY UPDATE 
               org_code = VALUES(org_code),
               title = VALUES(title),
               department = VALUES(department),
               location = VALUES(location),
               employment_type = VALUES(employment_type),
               description = VALUES(description),
               requirements = VALUES(requirements),
               apply_link = VALUES(apply_link),
               status = VALUES(status),
               content_version = VALUES(content_version),
               synced_at = CURRENT_TIMESTAMP`,
            [
              row.id,
              recordOrg,
              row.title || '',
              row.department || null,
              row.location || null,
              row.employment_type || null,
              safeSqlJson(row.description),
              safeSqlJson(row.requirements),
              row.apply_link || null,
              prodStatus,
              row.content_version || 1,
            ]
          );
        }
      } else if (tableName === 'tb_web_catalogs') {
        const hasPricedCol = await this.ensureProdCatalogsColumns();
        const catOrientation = String(row.orientation || '').trim().toLowerCase() === 'landscape' ? 'landscape' : 'portrait';
        if (hasPricedCol) {
          await prodPool.query(
            `INSERT INTO tb_web_catalogs (id, org_code, name, category, orientation, edition, page_count, updated_badge, file_url, file_url_priced, thumbnail_img, publish_year, product_page_thumbnail, page_name, image_1, image_2, page_groups, status, content_version, synced_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
             ON DUPLICATE KEY UPDATE 
               org_code = VALUES(org_code),
               name = VALUES(name),
               category = VALUES(category),
               orientation = VALUES(orientation),
               edition = VALUES(edition),
               page_count = VALUES(page_count),
               updated_badge = VALUES(updated_badge),
               file_url = VALUES(file_url),
               file_url_priced = VALUES(file_url_priced),
               thumbnail_img = VALUES(thumbnail_img),
               publish_year = VALUES(publish_year),
               product_page_thumbnail = VALUES(product_page_thumbnail),
               page_name = VALUES(page_name),
               image_1 = VALUES(image_1),
               image_2 = VALUES(image_2),
               page_groups = VALUES(page_groups),
               status = VALUES(status),
               content_version = VALUES(content_version),
               synced_at = CURRENT_TIMESTAMP`,
            [
              row.id,
              recordOrg,
              row.name || '',
              row.category || null,
              catOrientation,
              row.edition || null,
              row.page_count || null,
              row.updated_badge || null,
              row.file_url || '',
              row.file_url_priced || null,
              safeSqlJson(row.thumbnail_img),
              row.publish_year || null,
              safeSqlJson(row.product_page_thumbnail),
              row.page_name || null,
              safeSqlJson(row.image_1),
              safeSqlJson(row.image_2),
              safeSqlJson(row.page_groups),
              prodStatus,
              row.content_version || 1,
            ]
          );
        } else {
          await prodPool.query(
            `INSERT INTO tb_web_catalogs (id, org_code, name, category, file_url, thumbnail_img, publish_year, product_page_thumbnail, page_name, image_1, image_2, page_groups, status, content_version, synced_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
             ON DUPLICATE KEY UPDATE 
               org_code = VALUES(org_code),
               name = VALUES(name),
               category = VALUES(category),
               file_url = VALUES(file_url),
               thumbnail_img = VALUES(thumbnail_img),
               publish_year = VALUES(publish_year),
               product_page_thumbnail = VALUES(product_page_thumbnail),
               page_name = VALUES(page_name),
               image_1 = VALUES(image_1),
               image_2 = VALUES(image_2),
               page_groups = VALUES(page_groups),
               status = VALUES(status),
               content_version = VALUES(content_version),
               synced_at = CURRENT_TIMESTAMP`,
            [
              row.id,
              recordOrg,
              row.name || '',
              row.category || null,
              row.file_url || '',
              safeSqlJson(row.thumbnail_img),
              row.publish_year || null,
              safeSqlJson(row.product_page_thumbnail),
              row.page_name || null,
              safeSqlJson(row.image_1),
              safeSqlJson(row.image_2),
              safeSqlJson(row.page_groups),
              prodStatus,
              row.content_version || 1,
            ]
          );
        }
      } else if (tableName === 'tb_web_seo') {
        await prodPool.query(
          `INSERT INTO tb_web_seo (id, org_code, route_id, route_ext, title, description, focus_keywords, keywords, img, img_alt, related_products, robot, canonical_url, og_title, og_description, schema_type, status, view, is_page_seo, content_version, synced_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
           ON DUPLICATE KEY UPDATE 
             org_code = VALUES(org_code),
             route_id = VALUES(route_id),
             route_ext = VALUES(route_ext),
             title = VALUES(title),
             description = VALUES(description),
             focus_keywords = VALUES(focus_keywords),
             keywords = VALUES(keywords),
             img = VALUES(img),
             img_alt = VALUES(img_alt),
             related_products = VALUES(related_products),
             robot = VALUES(robot),
             canonical_url = VALUES(canonical_url),
             og_title = VALUES(og_title),
             og_description = VALUES(og_description),
             schema_type = VALUES(schema_type),
             status = VALUES(status),
             view = VALUES(view),
             is_page_seo = VALUES(is_page_seo),
             content_version = VALUES(content_version),
             synced_at = CURRENT_TIMESTAMP`,
          [
            row.id,
            recordOrg,
            row.route_id || 1,
            row.route_ext || null,
            row.title || '',
            safeSqlJson(row.description),
            safeSqlJson(row.focus_keywords),
            safeSqlJson(row.keywords),
            safeSqlJson(row.img),
            row.img_alt || null,
            safeSqlJson(row.related_products),
            row.robot || 'index, follow',
            row.canonical_url || null,
            row.og_title || null,
            row.og_description || null,
            row.schema_type || null,
            prodStatus,
            row.view || 'view',
            row.is_page_seo ?? 1,
            row.content_version || 1,
          ]
        );
      } else if (tableName === 'tb_web_feed') {
        await prodPool.query(
          `INSERT INTO tb_web_feed (id, org_code, feed_type, ref_table, ref_id, title, summary, img, status, content_version, created_at, published_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
           ON DUPLICATE KEY UPDATE 
             org_code = VALUES(org_code),
             feed_type = VALUES(feed_type),
             ref_table = VALUES(ref_table),
             ref_id = VALUES(ref_id),
             title = VALUES(title),
             summary = VALUES(summary),
             img = VALUES(img),
             status = VALUES(status),
             content_version = VALUES(content_version),
             published_at = CURRENT_TIMESTAMP`,
          [row.id, recordOrg, row.feed_type || 'announcement', row.ref_table || 'tb_ui_element', row.ref_id || 0, row.title || '', safeSqlJson(row.summary), safeSqlJson(row.img), prodStatus, row.content_version || 1, row.created_at || new Date()]
        );
      } else if (tableName === 'tb_ui_component_content' || type === 'ui_layout') {
        const [contentRows] = await pool.query(
          `SELECT cnt.*, pc.page_route_id, pc.component_id, pc.active_template_id, COALESCE(pc.sort_order, 0) as pc_sort_order, c.component_key, c.label as comp_label, t.template_key, t.label as tmpl_label, t.schema_json
           FROM tb_ui_component_content cnt
           JOIN tb_ui_page_components pc ON cnt.page_component_id = pc.id
           JOIN tb_ui_components c ON pc.component_id = c.id
           LEFT JOIN tb_ui_templates t ON cnt.template_id = t.id
           WHERE cnt.id = ?`,
          [row.id]
        );

        if (contentRows.length > 0) {
          const item = contentRows[0];
          const schemaStr = item.schema_json ? (typeof item.schema_json === 'object' ? JSON.stringify(item.schema_json) : item.schema_json) : '{}';
          if (item.template_id) {
            await prodPool.query(
              `INSERT INTO tb_ui_templates (id, component_id, template_key, label, schema_json, status, synced_at)
               VALUES (?, ?, ?, ?, ?, 'active', CURRENT_TIMESTAMP)
               ON DUPLICATE KEY UPDATE component_id = VALUES(component_id), template_key = VALUES(template_key), label = VALUES(label), schema_json = VALUES(schema_json), synced_at = CURRENT_TIMESTAMP`,
              [item.template_id, item.component_id, item.template_key || '', item.tmpl_label || '', schemaStr]
            );
          }

          await prodPool.query(
            `INSERT INTO tb_ui_components (id, component_key, label, page_route_id, status, synced_at)
             VALUES (?, ?, ?, ?, 'active', CURRENT_TIMESTAMP)
             ON DUPLICATE KEY UPDATE component_key = VALUES(component_key), label = VALUES(label), page_route_id = VALUES(page_route_id), synced_at = CURRENT_TIMESTAMP`,
            [item.component_id, item.component_key, item.comp_label || '', item.page_route_id]
          );

          const [existPc] = await prodPool.query(
            `SELECT id FROM tb_ui_page_components WHERE org_code = ? AND page_route_id = ? AND component_id = ? LIMIT 1`,
            [recordOrg, item.page_route_id, item.component_id]
          );
          let prodPcId;
          if (existPc.length === 0) {
            const [insPc] = await prodPool.query(
              `INSERT INTO tb_ui_page_components (id, org_code, page_route_id, component_id, active_template_id, sort_order, status, content_version, synced_at)
               VALUES (?, ?, ?, ?, ?, ?, 'live', ?, CURRENT_TIMESTAMP)`,
              [item.page_component_id, recordOrg, item.page_route_id, item.component_id, item.template_id || item.active_template_id, item.pc_sort_order || 0, item.content_version || 1]
            );
            prodPcId = insPc.insertId || item.page_component_id;
          } else {
            prodPcId = existPc[0].id;
            await prodPool.query(
              `UPDATE tb_ui_page_components SET org_code = ?, active_template_id = ?, sort_order = ?, status = 'live', synced_at = CURRENT_TIMESTAMP WHERE id = ?`,
              [recordOrg, item.template_id || item.active_template_id, item.pc_sort_order || 0, prodPcId]
            );
          }

          await prodPool.query(
            `UPDATE tb_ui_component_content SET status = 'archived' WHERE page_component_id = ? AND status = 'live'`,
            [prodPcId]
          );

          const contentStr = typeof item.content_json === 'object' ? JSON.stringify(item.content_json) : (item.content_json || '{}');
          await prodPool.query(
            `INSERT INTO tb_ui_component_content (id, org_code, page_component_id, template_id, content_json, content_version, status, synced_at)
             VALUES (?, ?, ?, ?, ?, ?, 'live', CURRENT_TIMESTAMP)
             ON DUPLICATE KEY UPDATE org_code = VALUES(org_code), page_component_id = VALUES(page_component_id), template_id = VALUES(template_id), content_json = VALUES(content_json), status = 'live', synced_at = CURRENT_TIMESTAMP`,
            [item.id, recordOrg, prodPcId, item.template_id || item.active_template_id, contentStr, item.content_version || 1]
          );

          await pool.query(
            `UPDATE tb_ui_component_content SET status = 'live', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
            [item.id]
          );
          await pool.query(
            `UPDATE tb_ui_page_components SET status = 'live', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
            [item.page_component_id]
          );
        }
      } else if (tableName === 'tb_web_spaces' || type === 'space' || type === 'spaces' || type === 'explore_space') {
        await prodPool.query(
          `INSERT INTO tb_web_spaces (id, org_code, title, description, image_url, status, view, sort_order, content_version, created_by, created_by_name, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
           ON DUPLICATE KEY UPDATE 
             org_code = VALUES(org_code),
             title = VALUES(title),
             description = VALUES(description),
             image_url = VALUES(image_url),
             status = VALUES(status),
             view = VALUES(view),
             sort_order = VALUES(sort_order),
             content_version = VALUES(content_version),
             created_by = VALUES(created_by),
             created_by_name = VALUES(created_by_name),
             updated_at = CURRENT_TIMESTAMP`,
          [
            row.id,
            recordOrg,
            row.title || '',
            safeSqlJson(row.description),
            row.image_url || '',
            spaceProdStatus,
            row.view || 'view',
            row.sort_order || 0,
            row.content_version || 1,
            row.created_by || 0,
            row.created_by_name || null,
            row.created_at || new Date(),
          ]
        );

        // Also sync all hotspots for this space
        const [sourceHotspots] = await pool.query(
          `SELECT * FROM tb_web_space_hotspots WHERE space_id = ?`,
          [row.id]
        );

        await prodPool.query(`DELETE FROM tb_web_space_hotspots WHERE space_id = ?`, [row.id]);
        for (const h of sourceHotspots) {
          await prodPool.query(
            `INSERT INTO tb_web_space_hotspots (id, space_id, product_id, product_code, x_pos, y_pos, label, sort_order, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
            [
              h.id,
              h.space_id,
              h.product_id || null,
              h.product_code || null,
              h.x_pos || 0,
              h.y_pos || 0,
              h.label || null,
              h.sort_order || 0,
              h.created_at || new Date(),
            ]
          );
        }
      } else if (tableName === 'tb_web_videos' || type === 'video' || type === 'videos') {
        await prodPool.query(
          `INSERT INTO tb_web_videos (id, org_code, title, subtitle, category, sub_category, year, duration, description, thumbnail_img, video_url, featured_type, featured_tag, view, status, sort_order, content_version, created_by, created_by_name, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
           ON DUPLICATE KEY UPDATE
             org_code = VALUES(org_code),
             title = VALUES(title),
             subtitle = VALUES(subtitle),
             category = VALUES(category),
             sub_category = VALUES(sub_category),
             year = VALUES(year),
             duration = VALUES(duration),
             description = VALUES(description),
             thumbnail_img = VALUES(thumbnail_img),
             video_url = VALUES(video_url),
             featured_type = VALUES(featured_type),
             featured_tag = VALUES(featured_tag),
             view = VALUES(view),
             status = VALUES(status),
             sort_order = VALUES(sort_order),
             content_version = VALUES(content_version),
             updated_at = CURRENT_TIMESTAMP`,
          [
            row.id,
            recordOrg,
            row.title,
            row.subtitle || null,
            row.category || 'products',
            row.sub_category || null,
            row.year || null,
            row.duration || null,
            row.description || null,
            row.thumbnail_img || null,
            row.video_url || '',
            row.featured_type || 'none',
            row.featured_tag || null,
            row.view || 'view',
            spaceProdStatus,
            row.sort_order || 0,
            row.content_version || 1,
            row.created_by || 0,
            row.created_by_name || null,
            row.created_at || new Date(),
          ]
        );
      } else if (tableName === 'tb_web_notifications' || type === 'web_notification' || type === 'web_notifications') {
        await prodPool.query(`
          CREATE TABLE IF NOT EXISTS tb_web_notifications (
            id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
            org_code varchar(50) NOT NULL DEFAULT 'taiton',
            title varchar(255) NOT NULL,
            description text DEFAULT NULL,
            link varchar(1000) DEFAULT NULL,
            image_url varchar(1000) DEFAULT NULL,
            view enum('view','hide') NOT NULL DEFAULT 'view',
            status varchar(50) NOT NULL DEFAULT 'live',
            sort_order int(11) NOT NULL DEFAULT 0,
            content_version int(11) NOT NULL DEFAULT 1,
            created_by bigint(20) unsigned DEFAULT 0,
            created_by_name varchar(160) DEFAULT NULL,
            created_at timestamp NOT NULL DEFAULT current_timestamp(),
            updated_at timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
            PRIMARY KEY (id),
            KEY ix_web_notif_org_status (org_code, status)
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);
        try {
          const [prodNotifCols] = await prodPool.query('SHOW COLUMNS FROM `tb_web_notifications`');
          const prodNotifSet = new Set((prodNotifCols || []).map((r) => String(r.Field || '').toLowerCase()));
          for (const [colName, colDef] of [
            ['org_code', "varchar(50) NOT NULL DEFAULT 'taiton'"],
            ['title', 'varchar(255) NOT NULL'],
            ['description', 'text DEFAULT NULL'],
            ['link', 'varchar(1000) DEFAULT NULL'],
            ['image_url', 'varchar(1000) DEFAULT NULL'],
            ['view', "enum('view','hide') NOT NULL DEFAULT 'view'"],
            ['status', "varchar(50) NOT NULL DEFAULT 'live'"],
            ['sort_order', 'int(11) NOT NULL DEFAULT 0'],
            ['content_version', 'int(11) NOT NULL DEFAULT 1'],
            ['created_by', 'bigint(20) unsigned DEFAULT 0'],
            ['created_by_name', 'varchar(160) DEFAULT NULL'],
            ['created_at', 'timestamp NOT NULL DEFAULT current_timestamp()'],
            ['updated_at', 'timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()'],
          ]) {
            if (!prodNotifSet.has(colName.toLowerCase())) {
              await prodPool.query(`ALTER TABLE \`tb_web_notifications\` ADD COLUMN \`${colName}\` ${colDef}`);
            }
          }
        } catch (_) {}
        await prodPool.query(
          `INSERT INTO tb_web_notifications (id, org_code, title, description, link, image_url, view, status, sort_order, content_version, created_by, created_by_name, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
           ON DUPLICATE KEY UPDATE
             org_code = VALUES(org_code),
             title = VALUES(title),
             description = VALUES(description),
             link = VALUES(link),
             image_url = VALUES(image_url),
             view = VALUES(view),
             status = VALUES(status),
             sort_order = VALUES(sort_order),
             content_version = VALUES(content_version),
             updated_at = CURRENT_TIMESTAMP`,
          [
            row.id,
            recordOrg,
            row.title,
            row.description || null,
            row.link || null,
            row.image_url || null,
            row.view || 'view',
            spaceProdStatus,
            row.sort_order || 0,
            row.content_version || 1,
            row.created_by || 0,
            row.created_by_name || null,
            row.created_at || new Date(),
          ]
        );
      }
    } catch (upsertErr) {
      console.error(`[ReleaseSyncService.upsertToProduction] Failed upserting to ${tableName}:`, upsertErr.message);
      throw upsertErr;
    }
  }

  // Rollback the last release for an organization (Point-in-Time Undo Log Recovery)
  async rollbackLastRelease({ orgCode, userId = 0, userName = 'Organization Admin', batchId = null }) {
    const cleanOrg = String(orgCode || '').trim();

    let targetBatch = null;
    if (batchId) {
      const [bRows] = await pool.query(`SELECT * FROM tb_cpanel_release_batches WHERE id = ?`, [batchId]);
      if (bRows.length > 0) targetBatch = bRows[0];
    }

    if (!targetBatch) {
      const isAll = !cleanOrg || cleanOrg.toLowerCase() === 'all';
      const query = isAll
        ? `SELECT * FROM tb_cpanel_release_batches WHERE status = 'COMMITTED' ORDER BY id DESC LIMIT 1`
        : `SELECT * FROM tb_cpanel_release_batches WHERE LOWER(org_code) = LOWER(?) AND status = 'COMMITTED' ORDER BY id DESC LIMIT 1`;
      const params = isAll ? [] : [cleanOrg];
      const [rows] = await pool.query(query, params);
      if (rows.length > 0) targetBatch = rows[0];
    }

    if (!targetBatch) {
      throw new Error('No committed releases found to revert');
    }

    // 1. Mark batch as REVERTING
    await pool.execute(`UPDATE tb_cpanel_release_batches SET status = 'REVERTING' WHERE id = ?`, [targetBatch.id]);

    // 2. Fetch Undo Logs for this batch in reverse order (LIFO)
    const [undoLogs] = await pool.execute(
      `SELECT * FROM sync_revert_logs WHERE batch_id = ? ORDER BY id DESC`,
      [targetBatch.id]
    );

    let restoredCount = 0;
    const revertedActions = [];

    try {
      try {
        await prodPool.query('SET FOREIGN_KEY_CHECKS = 0');
      } catch (e) { }

      for (const log of undoLogs) {
        if (log.table_name === 'tb_web_settings') {
          if (!log.previous_state) {
            await prodPool.query(`DELETE FROM tb_web_settings WHERE setting_key = 'price_visibility'`);
          } else {
            const prev = typeof log.previous_state === 'string' ? JSON.parse(log.previous_state) : log.previous_state;
            await this.restorePreviousState('tb_web_settings', log.record_id, prev);
          }
          try {
            const [orgRows] = await pool.query(`SELECT ui_prefs FROM tb_board_organizations WHERE id = ? LIMIT 1`, [log.record_id]);
            if (orgRows.length > 0 && orgRows[0].ui_prefs) {
              const prefs = typeof orgRows[0].ui_prefs === 'string' ? JSON.parse(orgRows[0].ui_prefs) : orgRows[0].ui_prefs;
              if (prefs.branding) prefs.branding.priceVisibilityPendingLive = true;
              await pool.execute(`UPDATE tb_board_organizations SET ui_prefs = ? WHERE id = ?`, [JSON.stringify(prefs), log.record_id]);
            }
          } catch (_) {}
          revertedActions.push(log);
          restoredCount++;
          continue;
        }
        if (!log.previous_state) {
          // Record was newly inserted/created during Go Live -> DELETE from web_schema
          await prodPool.query(`DELETE FROM ${log.table_name} WHERE id = ?`, [log.record_id]);
          if (log.table_name === 'tb_pdt_products') {
            await prodPool.query(`DELETE FROM tb_pdt_product_info WHERE pdt_id = ?`, [log.record_id]);
          } else if (log.table_name === 'tb_web_blogs') {
            await prodPool.query(`DELETE FROM tb_web_blog_content WHERE blog_id = ?`, [log.record_id]);
          } else if (log.table_name === 'tb_web_spaces') {
            await prodPool.query(`DELETE FROM tb_web_space_hotspots WHERE space_id = ?`, [log.record_id]);
          } else if (log.table_name === 'tb_ui_component_content') {
            // Restore previous archived content in web_schema if available
            try {
              const [cntRows] = await pool.query('SELECT page_component_id FROM tb_ui_component_content WHERE id = ?', [log.record_id]);
              if (cntRows.length > 0) {
                await prodPool.query(
                  `UPDATE tb_ui_component_content SET status = 'live', synced_at = CURRENT_TIMESTAMP 
                   WHERE page_component_id = ? AND status = 'archived' ORDER BY id DESC LIMIT 1`,
                  [cntRows[0].page_component_id]
                );
              }
            } catch (e) {
              console.warn('[ReleaseSyncService] Error restoring previous web_schema UI layout content:', e.message);
            }
          }
        } else {
          // Record was updated during Go Live -> RESTORE all previous field values in web_schema
          const prev = typeof log.previous_state === 'string' ? JSON.parse(log.previous_state) : log.previous_state;
          await this.restorePreviousState(log.table_name, log.record_id, prev);
        }

        // Determine correct revert status for cPanel table
        let revertStatus = log.previous_status || 'ready_to_live';
        if (log.table_name === 'tb_ui_component_content' || log.table_name === 'tb_ui_page_components') {
          revertStatus = (revertStatus === 'ready_to_live' || !revertStatus) ? 'approved' : revertStatus;
        } else if (log.table_name === 'tb_board_users') {
          revertStatus = 'active';
        }

        // Reset status in taiton_cpanel back to revertStatus
        await pool.execute(
          `UPDATE ${log.table_name} SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
          [revertStatus, log.record_id]
        );

        if (log.table_name === 'tb_ui_component_content') {
          try {
            const [cntRows] = await pool.query('SELECT page_component_id FROM tb_ui_component_content WHERE id = ?', [log.record_id]);
            if (cntRows.length > 0) {
              const pcId = cntRows[0].page_component_id;
              const [liveOther] = await pool.query("SELECT id FROM tb_ui_component_content WHERE page_component_id = ? AND status = 'live' AND id != ?", [pcId, log.record_id]);
              const pcStatus = liveOther.length > 0 ? 'live' : 'approved';
              await pool.execute(
                `UPDATE tb_ui_page_components SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
                [pcStatus, pcId]
              );
            }
          } catch (pcErr) {
            console.warn('[ReleaseSyncService] Error reverting tb_ui_page_components status:', pcErr.message);
          }
        }

        revertedActions.push(log);
        restoredCount++;
      }

      try {
        await prodPool.query('SET FOREIGN_KEY_CHECKS = 1');
      } catch (e) { }

      // 3. Mark batch as REVERTED
      await pool.execute(
        `UPDATE tb_cpanel_release_batches 
         SET status = 'REVERTED', reverted_at = CURRENT_TIMESTAMP 
         WHERE id = ?`,
        [targetBatch.id]
      );

      // Also update legacy table
      try {
        await pool.execute(
          `UPDATE tb_sync_releases SET status = 'reverted' WHERE release_version = ?`,
          [targetBatch.release_version]
        );
      } catch (e) { }

      // 4. Record Audit Log
      await logAudit({
        orgCode: cleanOrg,
        tableName: 'tb_cpanel_release_batches',
        recordId: targetBatch.id,
        action: 'deactivate',
        maker: userName,
        message: `Reverted Production Website Release ${targetBatch.release_version} (${restoredCount} items deleted/restored to ready_to_live state)`,
        createdBy: userId,
        newVal: { batchId: targetBatch.id, releaseVersion: targetBatch.release_version, restoredCount },
      });

      return {
        success: true,
        revertedBatchId: targetBatch.id,
        revertedReleaseVersion: targetBatch.release_version,
        restoredCount,
        message: `Successfully reverted release ${targetBatch.release_version} (${restoredCount} items deleted/restored to ready_to_live state)`,
      };
    } catch (revertErr) {
      console.error(`[ReleaseSyncService] Revert failed on batch #${targetBatch.id}:`, revertErr.message);

      // Restore batch back to COMMITTED state in case of any failure
      try {
        await pool.execute(
          `UPDATE tb_cpanel_release_batches SET status = 'COMMITTED' WHERE id = ?`,
          [targetBatch.id]
        );
      } catch (e) { }

      // Stop entire revert and throw failure error
      throw new Error(`Revert is failed: ${revertErr.message || 'Database revert error.'}`);
    }
  }

  // Restore snapshot data back to production
  async restorePreviousState(tableName, recordId, prev) {
    try {
      if (tableName === 'tb_pdt_categories') {
        const catType = (prev.type === 'sub category' || prev.type === 'sc') ? 'sc' : (prev.type === 'sub sub category' || prev.type === 's2c') ? 's2c' : 'cat';
        const prevDesc = prev.description !== undefined && prev.description !== null ? String(prev.description) : '';
        await prodPool.query(
          `UPDATE tb_pdt_categories SET org_code = ?, type = ?, parent_id = ?, category = ?, description = ?, img = ?, status = ?, content_version = ? WHERE id = ?`,
          [prev.org_code, catType, prev.parent_id || 0, prev.category, prevDesc, prev.img || null, prev.status || 'live', prev.content_version || 1, recordId]
        );
      } else if (tableName === 'tb_pdt_sub_categories') {
        await prodPool.query(
          `UPDATE tb_pdt_sub_categories SET cat_id = ?, sub_category = ?, img = ?, status = ?, content_version = ? WHERE id = ?`,
          [prev.cat_id, prev.sub_category, prev.img || null, prev.status || 'live', prev.content_version || 1, recordId]
        );
      } else if (tableName === 'tb_pdt_products') {
        await prodPool.query(
          `UPDATE tb_pdt_products SET org_code = ?, parent_id = ?, sub_id = ?, pdt_code = ?, product = ?, primary_img = ?, brand = ?, default_colour = ?, default_colour_id = ?, colours = ?, colour_ids = ?, status = ?, content_version = ? WHERE id = ?`,
          [prev.org_code, prev.parent_id || 0, prev.sub_id || null, prev.pdt_code, prev.product, prev.primary_img || null, prev.brand || null, prev.default_colour || null, prev.default_colour_id || null, prev.colours || null, prev.colour_ids || null, prev.status || 'live', prev.content_version || 1, recordId]
        );

        if (prev._product_info) {
          const info = prev._product_info;
          await prodPool.query(
            `UPDATE tb_pdt_product_info SET \`desc\` = ?, price = ?, features = ?, specs = ?, addl_features = ?, pdt_imgs = ?, acces = ?, variants = ?, accs = ?, related_pdts = ?, content_version = ? WHERE pdt_id = ?`,
            [
              info.desc || null,
              info.price || 0,
              ensureValidJsonOrNull(info.features),
              ensureValidJsonOrNull(info.specs),
              ensureValidJsonOrNull(info.addl_features),
              ensureValidJsonOrNull(info.pdt_imgs, true),
              info.acces || null,
              ensureValidJsonOrNull(info.variants, true),
              ensureValidJsonOrNull(info.accs || info.acces, true),
              ensureValidJsonOrNull(info.related_pdts, true),
              info.content_version || 1,
              recordId,
            ]
          );
        }
      } else if (tableName === 'tb_pdt_variants') {
        await prodPool.query(
          `UPDATE tb_pdt_variants SET pdt_id = ?, var_code = ?, name = ?, colour = ?, price = ?, sku = ?, primary_img = ?, imgs = ?, status = ?, content_version = ? WHERE id = ?`,
          [prev.pdt_id, prev.var_code, prev.name, prev.colour || null, prev.price || 0, prev.sku || '', safeSqlJson(prev.primary_img), safeSqlJson(prev.imgs), prev.status || 'live', prev.content_version || 1, recordId]
        );
      } else if (tableName === 'tb_pdt_commons_colors') {
        await this.ensureColorSyncColumns();
        await prodPool.query(
          `INSERT INTO tb_pdt_commons_colors (id, org_code, name, image_url, hex_code, status)
           VALUES (?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE org_code = VALUES(org_code), name = VALUES(name), image_url = VALUES(image_url), hex_code = VALUES(hex_code), status = VALUES(status)`,
          [row.id, recordOrg, row.name || '', row.image_url || null, row.hex_code || null, prodStatus]
        );
        // Propagate updated color name/ID across already-synced products in web_schema
        try {
          const numColorId = Number(row.id);
          const nextColorName = String(row.name || '').trim();
          const [cpanelLinkedProducts] = await pool.query(
            `SELECT id, default_colour, default_colour_id, colours, colour_ids FROM tb_pdt_products WHERE status != 'deleted'`
          );
          for (const cpP of cpanelLinkedProducts) {
            const ids = (() => {
              try {
                const parsed = typeof cpP.colour_ids === 'string' ? JSON.parse(cpP.colour_ids) : cpP.colour_ids;
                return Array.isArray(parsed) ? parsed.map(Number) : [];
              } catch { return []; }
            })();
            if (ids.includes(numColorId) || Number(cpP.default_colour_id) === numColorId) {
              await prodPool.query(
                `UPDATE tb_pdt_products SET default_colour = ?, default_colour_id = ?, colours = ?, colour_ids = ?, synced_at = CURRENT_TIMESTAMP WHERE id = ?`,
                [cpP.default_colour, cpP.default_colour_id, cpP.colours, cpP.colour_ids, cpP.id]
              );
              await prodPool.query(
                `UPDATE tb_pdt_product_info SET default_colour = ?, colours = ?, synced_at = CURRENT_TIMESTAMP WHERE pdt_id = ?`,
                [cpP.default_colour, cpP.colours, cpP.id]
              );
            }
          }
          if (nextColorName) {
            await prodPool.query(
              `UPDATE tb_pdt_variants SET colour = ? WHERE LOWER(TRIM(colour)) = LOWER(?)`,
              [nextColorName, nextColorName]
            );
          }
        } catch (propErr) {
          console.warn('[ReleaseSyncService] Commons color product propagation warning:', propErr.message);
        }
      } else if (tableName === 'tb_web_blogs') {
        const hasBlogView = await this.ensureProdBlogsColumns();
        if (hasBlogView) {
          await prodPool.query(
            `UPDATE tb_web_blogs SET org_code = ?, title = ?, description = ?, written_by = ?, highlighter = ?, status = ?, view = ?, content_version = ? WHERE id = ?`,
            [prev.org_code, prev.title, safeSqlJson(prev.description), prev.written_by || null, prev.highlighter || null, prev.status || 'live', prev.view || 'view', prev.content_version || 1, recordId]
          );
        } else {
          await prodPool.query(
            `UPDATE tb_web_blogs SET org_code = ?, title = ?, description = ?, written_by = ?, highlighter = ?, status = ?, content_version = ? WHERE id = ?`,
            [prev.org_code, prev.title, safeSqlJson(prev.description), prev.written_by || null, prev.highlighter || null, prev.status || 'live', prev.content_version || 1, recordId]
          );
        }

        if (prev._blog_content) {
          const bc = prev._blog_content;
          await prodPool.query(
            `UPDATE tb_web_blog_content SET primary_image = ?, post_content = ?, related_links = ?, related_posts = ?, content_version = ? WHERE blog_id = ?`,
            [safeSqlJson(bc.primary_image), safeSqlJson(bc.post_content), safeSqlJson(bc.related_links), safeSqlJson(bc.related_posts), bc.content_version || 1, recordId]
          );
        }
      } else if (tableName === 'tb_web_careers') {
        const hasCareerCols = await this.ensureProdCareersColumns();
        if (hasCareerCols) {
          await prodPool.query(
            `UPDATE tb_web_careers SET org_code = ?, title = ?, department = ?, location = ?, employment_type = ?, experience = ?, qualification = ?, salary_range = ?, description = ?, requirements = ?, apply_link = ?, status = ?, view = ?, content_version = ? WHERE id = ?`,
            [prev.org_code, prev.title, prev.department || null, prev.location || null, prev.employment_type || null, prev.experience || null, prev.qualification || null, prev.salary_range || null, safeSqlJson(prev.description), safeSqlJson(prev.requirements), prev.apply_link || null, prev.status || 'live', prev.view || 'view', prev.content_version || 1, recordId]
          );
        } else {
          await prodPool.query(
            `UPDATE tb_web_careers SET org_code = ?, title = ?, department = ?, location = ?, employment_type = ?, description = ?, requirements = ?, apply_link = ?, status = ?, content_version = ? WHERE id = ?`,
            [prev.org_code, prev.title, prev.department || null, prev.location || null, prev.employment_type || null, safeSqlJson(prev.description), safeSqlJson(prev.requirements), prev.apply_link || null, prev.status || 'live', prev.content_version || 1, recordId]
          );
        }
      } else if (tableName === 'tb_web_catalogs') {
        await prodPool.query(
          `UPDATE tb_web_catalogs SET org_code = ?, name = ?, category = ?, orientation = ?, file_url = ?, thumbnail_img = ?, status = ?, content_version = ? WHERE id = ?`,
          [prev.org_code, prev.name, prev.category || null, prev.orientation || 'portrait', prev.file_url, safeSqlJson(prev.thumbnail_img), prev.status || 'live', prev.content_version || 1, recordId]
        );
      } else if (tableName === 'tb_web_seo') {
        await prodPool.query(
          `UPDATE tb_web_seo SET org_code = ?, route_id = ?, route_ext = ?, title = ?, description = ?, focus_keywords = ?, keywords = ?, img = ?, img_alt = ?, related_products = ?, robot = ?, canonical_url = ?, og_title = ?, og_description = ?, schema_type = ?, status = ?, view = ?, is_page_seo = ?, content_version = ? WHERE id = ?`,
          [prev.org_code, prev.route_id || 1, prev.route_ext || null, prev.title, safeSqlJson(prev.description), safeSqlJson(prev.focus_keywords), safeSqlJson(prev.keywords), safeSqlJson(prev.img), prev.img_alt || null, safeSqlJson(prev.related_products), prev.robot || 'index, follow', prev.canonical_url || null, prev.og_title || null, prev.og_description || null, prev.schema_type || null, prev.status || 'live', prev.view || 'view', prev.is_page_seo ?? 1, prev.content_version || 1, recordId]
        );
      } else if (tableName === 'tb_web_feed') {
        await prodPool.query(
          `UPDATE tb_web_feed SET org_code = ?, feed_type = ?, ref_table = ?, ref_id = ?, title = ?, summary = ?, img = ?, status = ?, content_version = ? WHERE id = ?`,
          [prev.org_code, prev.feed_type || 'announcement', prev.ref_table || 'tb_ui_element', prev.ref_id || 0, prev.title, safeSqlJson(prev.summary), safeSqlJson(prev.img), prev.status || 'live', prev.content_version || 1, recordId]
        );
      } else if (tableName === 'tb_web_spaces') {
        await prodPool.query(
          `UPDATE tb_web_spaces SET org_code = ?, title = ?, description = ?, image_url = ?, status = ?, view = ?, sort_order = ?, content_version = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
          [prev.org_code, prev.title, safeSqlJson(prev.description), prev.image_url, prev.status || 'live', prev.view || 'view', prev.sort_order || 0, prev.content_version || 1, recordId]
        );
      } else if (tableName === 'tb_web_videos') {
        await prodPool.query(
          `UPDATE tb_web_videos SET org_code = ?, title = ?, subtitle = ?, category = ?, sub_category = ?, year = ?, duration = ?, description = ?, thumbnail_img = ?, video_url = ?, featured_type = ?, featured_tag = ?, view = ?, status = ?, sort_order = ?, content_version = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
          [prev.org_code, prev.title, prev.subtitle || null, prev.category || 'products', prev.sub_category || null, prev.year || null, prev.duration || null, prev.description || null, prev.thumbnail_img || null, prev.video_url || '', prev.featured_type || 'none', prev.featured_tag || null, prev.view || 'view', prev.status || 'live', prev.sort_order || 0, prev.content_version || 1, recordId]
        );
      } else if (tableName === 'tb_web_notifications') {
        await prodPool.query(
          `UPDATE tb_web_notifications SET org_code = ?, title = ?, description = ?, link = ?, image_url = ?, view = ?, status = ?, sort_order = ?, content_version = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
          [prev.org_code, prev.title, prev.description || null, prev.link || null, prev.image_url || null, prev.view || 'view', prev.status || 'live', prev.sort_order || 0, prev.content_version || 1, recordId]
        );
      } else if (tableName === 'tb_ui_component_content') {
        const contentStr = typeof prev.content_json === 'object' ? JSON.stringify(prev.content_json) : (prev.content_json || '{}');
        await prodPool.query(
          `UPDATE tb_ui_component_content SET org_code = ?, page_component_id = ?, template_id = ?, content_json = ?, status = ?, content_version = ?, synced_at = CURRENT_TIMESTAMP WHERE id = ?`,
          [prev.org_code, prev.page_component_id, prev.template_id, contentStr, prev.status || 'live', prev.content_version || 1, recordId]
        );
      } else if (tableName === 'tb_web_settings') {
        await prodPool.query(
          `INSERT INTO tb_web_settings (setting_key, setting_value)
           VALUES (?, ?)
           ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_at = CURRENT_TIMESTAMP`,
          [prev.setting_key || 'price_visibility', prev.setting_value || 'logged_in']
        );
      }
    } catch (e) {
      console.error(`[ReleaseSyncService.restorePreviousState] Failed restoring ${tableName} #${recordId}:`, e.message);
    }
  }

  // Get full release history
  async getReleaseHistory(orgCode) {
    const cleanOrg = String(orgCode || '').trim();
    const isAll = !cleanOrg || cleanOrg.toLowerCase() === 'all';
    const query = isAll
      ? `SELECT * FROM tb_cpanel_release_batches ORDER BY id DESC LIMIT 50`
      : `SELECT * FROM tb_cpanel_release_batches WHERE LOWER(org_code) = LOWER(?) ORDER BY id DESC LIMIT 50`;
    const params = isAll ? [] : [cleanOrg];
    const [rows] = await pool.query(query, params);

    return rows.map((r) => {
      let breakdown = {};
      try {
        breakdown = typeof r.synced_breakdown === 'string' ? JSON.parse(r.synced_breakdown) : (r.synced_breakdown || {});
      } catch (e) { }

      return {
        id: r.id,
        batchUuid: r.batch_uuid,
        orgCode: r.org_code,
        releaseVersion: r.release_version,
        status: r.status,
        totalItems: r.total_items,
        syncedBreakdown: breakdown,
        createdBy: r.created_by,
        createdByName: r.created_by_name || 'Organization Admin',
        releaseNote: r.release_note,
        createdAt: r.created_at,
        committedAt: r.committed_at,
        revertedAt: r.reverted_at,
      };
    });
  }

  // Get items sent in a specific release batch
  async getBatchItems(batchId) {
    if (!batchId) return [];
    try {
      const [rows] = await pool.query(
        `SELECT id, batch_id as batchId, content_type as contentType, table_name as tableName, 
                record_id as recordId, title, operation_type as operationType, 
                source_version as sourceVersion, status, created_at as createdAt 
         FROM tb_cpanel_release_batch_items 
         WHERE batch_id = ? 
         ORDER BY id ASC`,
        [batchId]
      );
      return rows;
    } catch (err) {
      console.warn('[ReleaseSyncService.getBatchItems] Error:', err.message);
      return [];
    }
  }

  // Get items sent in the last committed release batch
  async getLastReleaseItems(orgCode) {
    const cleanOrg = String(orgCode || '').trim();
    const isAll = !cleanOrg || cleanOrg.toLowerCase() === 'all';
    try {
      const query = isAll
        ? `SELECT * FROM tb_cpanel_release_batches WHERE status = 'COMMITTED' ORDER BY id DESC LIMIT 1`
        : `SELECT * FROM tb_cpanel_release_batches WHERE LOWER(org_code) = LOWER(?) AND status = 'COMMITTED' ORDER BY id DESC LIMIT 1`;
      const params = isAll ? [] : [cleanOrg];
      const [rows] = await pool.query(query, params);
      
      let latestBatch = rows && rows.length > 0 ? rows[0] : null;
      if (!latestBatch) {
        // Fallback to latest batch regardless of status if no COMMITTED batch
        const fallbackQuery = isAll
          ? `SELECT * FROM tb_cpanel_release_batches ORDER BY id DESC LIMIT 1`
          : `SELECT * FROM tb_cpanel_release_batches WHERE LOWER(org_code) = LOWER(?) ORDER BY id DESC LIMIT 1`;
        const [fallbackRows] = await pool.query(fallbackQuery, params);
        if (fallbackRows && fallbackRows.length > 0) {
          latestBatch = fallbackRows[0];
        }
      }

      if (!latestBatch) {
        return { batch: null, items: [] };
      }

      const items = await this.getBatchItems(latestBatch.id);
      
      let breakdown = {};
      try {
        breakdown = typeof latestBatch.synced_breakdown === 'string' 
          ? JSON.parse(latestBatch.synced_breakdown) 
          : (latestBatch.synced_breakdown || {});
      } catch (e) { }

      return {
        batch: {
          id: latestBatch.id,
          batchUuid: latestBatch.batch_uuid,
          orgCode: latestBatch.org_code,
          releaseVersion: latestBatch.release_version,
          status: latestBatch.status,
          totalItems: latestBatch.total_items,
          syncedBreakdown: breakdown,
          createdBy: latestBatch.created_by,
          createdByName: latestBatch.created_by_name || 'Organization Admin',
          releaseNote: latestBatch.release_note,
          createdAt: latestBatch.created_at,
          committedAt: latestBatch.committed_at || latestBatch.created_at,
          revertedAt: latestBatch.reverted_at,
        },
        items,
      };
    } catch (err) {
      console.error('[ReleaseSyncService.getLastReleaseItems] Error:', err.message);
      return { batch: null, items: [] };
    }
  }

  // Get live status & health indicator
  async getLiveStatus(orgCode) {
    const cleanOrg = String(orgCode || '').trim();
    const isAll = !cleanOrg || cleanOrg.toLowerCase() === 'all';
    const query = isAll
      ? `SELECT * FROM tb_cpanel_release_batches WHERE status = 'COMMITTED' ORDER BY id DESC LIMIT 1`
      : `SELECT * FROM tb_cpanel_release_batches WHERE LOWER(org_code) = LOWER(?) AND status = 'COMMITTED' ORDER BY id DESC LIMIT 1`;
    const params = isAll ? [] : [cleanOrg];
    const [latest] = await pool.query(query, params);

    let activeBatch = latest[0] || null;

    let prodDbOnline = true;
    let prodItemCount = 0;
    try {
      const prodCountQuery = isAll
        ? `SELECT COUNT(*) as count FROM tb_pdt_products WHERE status = 'live'`
        : `SELECT COUNT(*) as count FROM tb_pdt_products WHERE status = 'live' AND LOWER(org_code) = LOWER(?)`;
      const [pRows] = await prodPool.query(prodCountQuery, params);
      prodItemCount = pRows[0]?.count || 0;
    } catch (e) {
      prodDbOnline = false;
    }

    return {
      activeReleaseVersion: activeBatch?.release_version || 'None (Initial State)',
      lastReleasedAt: activeBatch?.committed_at || activeBatch?.created_at || null,
      lastReleasedBy: activeBatch?.created_by_name || 'Organization Admin',
      productionDatabase: prodDbName,
      prodDbOnline,
      totalLiveProducts: prodItemCount,
    };
  }
}

module.exports = new ReleaseSyncService();
