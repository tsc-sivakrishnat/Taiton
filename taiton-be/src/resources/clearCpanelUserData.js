const mysql = require('mysql2/promise');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const isDryRun = process.argv.includes('--dry-run');

/**
 * Tables intentionally PRESERVED in the cPanel DB:
 * - Auth, organization, roles, navs, rules, routes, icons
 * - UI component schemas, templates, and page-component slots
 */
const PRESERVED_TABLES = [
  'tb_board_organizations',
  'tb_board_users',
  'tb_board_roles',
  'tb_board_navs',
  'tb_org_rules',
  'tb_config_icons',
  'tb_config_routes',
  'tb_ui_components',
  'tb_ui_templates',
  'tb_ui_page_components',
];

/**
 * Tables containing user-added / user-generated cPanel data to CLEAR
 * (ordered child-first; missing optional tables are automatically skipped).
 */
const TABLES_TO_CLEAR = [
  // User-entered content inside UI Components (keeps ui-components & templates intact)
  'tb_ui_component_content',

  // Products, Categories, Variants & Product Commons
  'tb_pdt_variants',
  'tb_pdt_product_info',
  'tb_pdt_products',
  'tb_pdt_sub_categories',
  'tb_pdt_categories',
  'tb_cpanel_sub_categories',
  'tb_cpanel_categories',
  'tb_pdt_commons_colors',
  'tb_pdt_commons_kits',
  'tb_pdt_commons_brands',

  // Website CMS content managed in cPanel
  'tb_web_blog_content',
  'tb_web_blogs',
  'tb_web_careers',
  'tb_web_catalogs',
  'tb_web_seo',
  'tb_web_feed',
  'tb_web_uielements',
  'tb_ui_elements',
  'tb_web_space_hotspots',
  'tb_web_spaces',
  'tb_web_videos',
  'tb_web_testimonials',
  'tb_web_contact',
  'tb_web_analytics',

  // Support tickets, approvals, notifications, audits, password resets & release logs
  'tb_cs_attachments',
  'tb_cs_comments',
  'tb_cs_history',
  'tb_cs_tickets',
  'tb_org_readrecepits',
  'tb_org_notifications',
  'tb_org_approvals',
  'tb_board_audit_logs',
  'sync_revert_logs',
  'tb_cpanel_release_batch_items',
  'tb_cpanel_release_batches',
  'tb_sync_releases',
  'tb_password_resets',
];

async function clearCpanelUserData() {
  const dbName = process.env.DB_NAME;
  if (!dbName) {
    throw new Error('DB_NAME is not set in backend/.env');
  }

  const connection = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: dbName,
  });

  try {
    console.log(`[ClearCPanel] Connected to cPanel DB: ${dbName} (${isDryRun ? 'DRY RUN' : 'LIVE CLEANUP'})`);

    const [existingTableRows] = await connection.query(
      `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = ?`,
      [dbName]
    );
    const existingTables = new Set(existingTableRows.map((r) => String(r.TABLE_NAME)));

    console.log(`[ClearCPanel] Preserving ${PRESERVED_TABLES.length} system/config/UI-component tables:`);
    for (const table of PRESERVED_TABLES) {
      if (existingTables.has(table)) {
        const [cntRows] = await connection.query(`SELECT COUNT(*) AS cnt FROM \`${table}\``);
        console.log(`  KEEP  ${table} (${cntRows[0]?.cnt ?? 0} rows)`);
      }
    }

    if (!isDryRun) {
      await connection.query('SET FOREIGN_KEY_CHECKS = 0');
      await connection.beginTransaction();
    }

    console.log(`[ClearCPanel] ${isDryRun ? 'Previewing' : 'Clearing'} user-added data tables:`);
    let totalCleared = 0;
    const clearedTables = [];

    for (const table of TABLES_TO_CLEAR) {
      if (!existingTables.has(table)) {
        continue;
      }

      const [cntRows] = await connection.query(`SELECT COUNT(*) AS cnt FROM \`${table}\``);
      const count = Number(cntRows[0]?.cnt ?? 0);

      if (isDryRun) {
        console.log(`  WOULD CLEAR  ${table} (${count} rows)`);
        totalCleared += count;
        continue;
      }

      await connection.query(`DELETE FROM \`${table}\``);
      clearedTables.push(table);
      totalCleared += count;
      console.log(`  CLEARED      ${table} (${count} rows removed)`);
    }

    // Reset component slot statuses back to draft while keeping components & page bindings
    if (existingTables.has('tb_ui_page_components')) {
      if (isDryRun) {
        console.log('  WOULD RESET  tb_ui_page_components -> status = draft, content_version = 1');
      } else {
        await connection.query(
          `UPDATE \`tb_ui_page_components\` SET status = 'draft', content_version = 1`
        );
        console.log('  RESET        tb_ui_page_components -> status = draft, content_version = 1');
      }
    }

    if (!isDryRun) {
      await connection.commit();
      for (const table of clearedTables) {
        await connection.query(`ALTER TABLE \`${table}\` AUTO_INCREMENT = 1`);
      }
    }

    console.log(
      `[ClearCPanel] Done. Total user-added rows ${isDryRun ? 'that would be removed' : 'removed'}: ${totalCleared}`
    );
  } catch (err) {
    if (!isDryRun) {
      try {
        await connection.rollback();
      } catch (_) {}
    }
    throw err;
  } finally {
    if (!isDryRun) {
      try {
        await connection.query('SET FOREIGN_KEY_CHECKS = 1');
      } catch (_) {}
    }
    await connection.end();
  }
}

clearCpanelUserData().catch((err) => {
  console.error('[ClearCPanel] Failed:', err.message);
  process.exit(1);
});
