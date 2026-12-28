const { pool, prodPool, prodDbName } = require('../../resources/connection');

const IST_OFFSET_MS = 330 * 60 * 1000;
const TARGET_IST_HOUR = 0; // 9:10 AM IST (testing schedule)
const TARGET_IST_MINUTE = 35;

let _tablesReady = false;
let _isSyncRunning = false;
let _nightlyTimer = null;
let _lastCatchUpCheckMs = 0;
let _inFlightCatchUpPromise = null;

function toSqlDateTime(val) {
  if (!val) return null;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)) return trimmed;
  }
  const d = val instanceof Date ? val : new Date(val);
  if (Number.isNaN(d.getTime())) return null;
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function getLatestScheduledIstCutoffUtcMs(nowMs = Date.now()) {
  const istNow = new Date(nowMs + IST_OFFSET_MS);
  const y = istNow.getUTCFullYear();
  const m = istNow.getUTCMonth();
  const d = istNow.getUTCDate();

  let cutoffUtcMs = Date.UTC(y, m, d, TARGET_IST_HOUR, TARGET_IST_MINUTE, 0, 0) - IST_OFFSET_MS;
  if (cutoffUtcMs > nowMs) {
    cutoffUtcMs = Date.UTC(y, m, d - 1, TARGET_IST_HOUR, TARGET_IST_MINUTE, 0, 0) - IST_OFFSET_MS;
  }
  return cutoffUtcMs;
}

function getNextIstRunDelayMs(nowMs = Date.now()) {
  const istNow = new Date(nowMs + IST_OFFSET_MS);
  const y = istNow.getUTCFullYear();
  const m = istNow.getUTCMonth();
  const d = istNow.getUTCDate();

  let targetUtcMs = Date.UTC(y, m, d, TARGET_IST_HOUR, TARGET_IST_MINUTE, 0, 0) - IST_OFFSET_MS;
  if (targetUtcMs <= nowMs + 1000) {
    targetUtcMs = Date.UTC(y, m, d + 1, TARGET_IST_HOUR, TARGET_IST_MINUTE, 0, 0) - IST_OFFSET_MS;
  }
  return {
    delayMs: Math.max(1000, targetUtcMs - nowMs),
    nextRunIsoIst: new Date(targetUtcMs + IST_OFFSET_MS).toISOString().replace('T', ' ').slice(0, 19) + ' IST',
  };
}

async function ensureCpanelSyncTables() {
  if (_tablesReady) return;

  await pool.query(`
    CREATE TABLE IF NOT EXISTS tb_cpanel_sync_watermarks (
      source_key varchar(64) NOT NULL,
      last_synced_at datetime DEFAULT NULL,
      last_synced_id bigint(20) unsigned NOT NULL DEFAULT 0,
      last_run_at datetime DEFAULT NULL,
      last_synced_count int(11) NOT NULL DEFAULT 0,
      last_error text DEFAULT NULL,
      updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (source_key)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS tb_cpanel_web_users (
      id bigint(20) unsigned NOT NULL,
      org_code varchar(40) NOT NULL DEFAULT 'taiton',
      name varchar(200) NOT NULL DEFAULT '',
      email varchar(200) NOT NULL DEFAULT '',
      status varchar(30) DEFAULT 'active',
      created_at datetime DEFAULT NULL,
      updated_at datetime DEFAULT NULL,
      synced_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY ix_web_users_org_email (org_code, email)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS tb_web_analytics (
      id int NOT NULL AUTO_INCREMENT,
      web_analytics_id bigint(20) unsigned DEFAULT NULL,
      org_code varchar(100) NOT NULL DEFAULT 'taiton',
      page_route varchar(255) NOT NULL,
      page_title varchar(255) DEFAULT NULL,
      item_type varchar(50) NOT NULL DEFAULT 'page',
      item_id varchar(100) DEFAULT NULL,
      views_count int NOT NULL DEFAULT 1,
      created_at timestamp NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uq_cpanel_analytics_route (org_code, item_type, page_route),
      KEY idx_org_analytics (org_code, item_type)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  try {
    const [cols] = await pool.query('SHOW COLUMNS FROM tb_web_analytics');
    const colSet = new Set((cols || []).map((c) => String(c.Field || '').toLowerCase()));
    const requiredCols = [
      ['web_analytics_id', 'bigint(20) unsigned DEFAULT NULL AFTER id'],
      ['org_code', "varchar(100) NOT NULL DEFAULT 'taiton'"],
      ['page_route', "varchar(255) NOT NULL DEFAULT '/'"],
      ['page_title', 'varchar(255) DEFAULT NULL'],
      ['item_type', "varchar(50) NOT NULL DEFAULT 'page'"],
      ['item_id', 'varchar(100) DEFAULT NULL'],
      ['views_count', 'int NOT NULL DEFAULT 1'],
      ['created_at', 'timestamp NULL DEFAULT CURRENT_TIMESTAMP'],
      ['updated_at', 'timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'],
    ];
    for (const [colName, colDef] of requiredCols) {
      if (!colSet.has(colName)) {
        await pool.query(`ALTER TABLE tb_web_analytics ADD COLUMN \`${colName}\` ${colDef}`);
        colSet.add(colName);
      }
    }

    const [idxRows] = await pool.query('SHOW INDEX FROM tb_web_analytics');
    const hasUnique = Array.isArray(idxRows) && idxRows.some((r) => String(r.Key_name || '') === 'uq_cpanel_analytics_route');
    if (!hasUnique) {
      await pool.query(`
        UPDATE tb_web_analytics
        SET org_code = COALESCE(NULLIF(TRIM(org_code), ''), 'taiton'),
            item_type = COALESCE(NULLIF(TRIM(item_type), ''), 'page')
      `);
      // Keep highest-id rows if pre-existing duplicates exist before adding unique key
      await pool.query(`
        DELETE a1 FROM tb_web_analytics a1
        INNER JOIN tb_web_analytics a2
          ON a1.org_code = a2.org_code
         AND a1.item_type = a2.item_type
         AND a1.page_route = a2.page_route
         AND a1.id < a2.id
      `);
      await pool.query(
        'ALTER TABLE tb_web_analytics ADD UNIQUE KEY uq_cpanel_analytics_route (org_code, item_type, page_route)'
      );
    }
  } catch (alterErr) {
    console.warn('[WebDataSync.ensureCpanelSyncTables] tb_web_analytics index warning:', alterErr.message);
  }

  _tablesReady = true;
}

async function getWatermark(sourceKey) {
  const [rows] = await pool.query(
    `SELECT DATE_FORMAT(last_synced_at, '%Y-%m-%d %H:%i:%s') AS last_synced_at, last_synced_id
     FROM tb_cpanel_sync_watermarks
     WHERE source_key = ?
     LIMIT 1`,
    [sourceKey]
  );
  return rows[0] || { last_synced_at: null, last_synced_id: 0 };
}

async function saveWatermark(sourceKey, { lastSyncedAt, lastSyncedId, syncedCount, errorMsg = null }) {
  await pool.query(
    `INSERT INTO tb_cpanel_sync_watermarks
      (source_key, last_synced_at, last_synced_id, last_run_at, last_synced_count, last_error)
     VALUES (?, ?, ?, NOW(), ?, ?)
     ON DUPLICATE KEY UPDATE
       last_synced_at = COALESCE(VALUES(last_synced_at), last_synced_at),
       last_synced_id = IF(VALUES(last_synced_at) IS NOT NULL, VALUES(last_synced_id), last_synced_id),
       last_run_at = NOW(),
       last_synced_count = VALUES(last_synced_count),
       last_error = VALUES(last_error)`,
    [sourceKey, lastSyncedAt, Number(lastSyncedId) || 0, Number(syncedCount) || 0, errorMsg]
  );
}

async function tableExistsInProd(tableName) {
  const [rows] = await prodPool.query('SHOW TABLES LIKE ?', [tableName]);
  return Array.isArray(rows) && rows.length > 0;
}

async function syncCustomersIncremental(forceFull = false) {
  const sourceKey = 'web_customers';
  const hasTable = await tableExistsInProd('tb_web_customers');
  if (!hasTable) {
    return { synced: 0, skipped: true, reason: 'tb_web_customers missing in web DB' };
  }

  const wm = forceFull ? { last_synced_at: null, last_synced_id: 0 } : await getWatermark(sourceKey);
  const wmDate = toSqlDateTime(wm.last_synced_at);
  const wmId = Number(wm.last_synced_id) || 0;

  let querySql = `
    SELECT id, COALESCE(NULLIF(TRIM(org_code), ''), 'taiton') AS org_code,
           COALESCE(name, '') AS name, COALESCE(email, '') AS email,
           COALESCE(status, 'active') AS status,
           DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
           DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') AS updated_at,
           DATE_FORMAT(COALESCE(updated_at, created_at, NOW()), '%Y-%m-%d %H:%i:%s') AS watermark_ts
    FROM tb_web_customers
  `;
  const params = [];
  if (wmDate) {
    querySql += ` WHERE COALESCE(updated_at, created_at, NOW()) > ? OR (COALESCE(updated_at, created_at, NOW()) = ? AND id > ?)`;
    params.push(wmDate, wmDate, wmId);
  }
  querySql += ` ORDER BY watermark_ts ASC, id ASC`;

  const [rows] = await prodPool.query(querySql, params);
  if (!rows || rows.length === 0) {
    await saveWatermark(sourceKey, { lastSyncedAt: null, lastSyncedId: wmId, syncedCount: 0, errorMsg: null });
    return { synced: 0, skipped: false };
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const batchSize = 200;
    for (let i = 0; i < rows.length; i += batchSize) {
      const chunk = rows.slice(i, i + batchSize);
      const placeholders = chunk.map(() => '(?, ?, ?, ?, ?, ?, ?)').join(', ');
      const values = [];
      for (const r of chunk) {
        values.push(
          Number(r.id),
          String(r.org_code || 'taiton').slice(0, 40),
          String(r.name || '').slice(0, 200),
          String(r.email || '').slice(0, 200),
          String(r.status || 'active').slice(0, 30),
          toSqlDateTime(r.created_at),
          toSqlDateTime(r.updated_at || r.created_at)
        );
      }
      await conn.query(
        `INSERT INTO tb_cpanel_web_users (id, org_code, name, email, status, created_at, updated_at)
         VALUES ${placeholders}
         ON DUPLICATE KEY UPDATE
           org_code = VALUES(org_code),
           name = VALUES(name),
           email = VALUES(email),
           status = VALUES(status),
           updated_at = VALUES(updated_at),
           synced_at = CURRENT_TIMESTAMP`,
        values
      );
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  const lastRow = rows[rows.length - 1];
  const nextWmAt = toSqlDateTime(lastRow.watermark_ts);
  const nextWmId = Number(lastRow.id) || 0;
  await saveWatermark(sourceKey, {
    lastSyncedAt: nextWmAt,
    lastSyncedId: nextWmId,
    syncedCount: rows.length,
    errorMsg: null,
  });

  return { synced: rows.length, skipped: false, lastSyncedAt: nextWmAt, lastSyncedId: nextWmId };
}

async function syncAnalyticsIncremental(forceFull = false) {
  const sourceKey = 'web_analytics';
  const hasTable = await tableExistsInProd('tb_web_analytics');
  if (!hasTable) {
    return { synced: 0, skipped: true, reason: 'tb_web_analytics missing in web DB' };
  }

  const wm = forceFull ? { last_synced_at: null, last_synced_id: 0 } : await getWatermark(sourceKey);
  const wmDate = toSqlDateTime(wm.last_synced_at);
  const wmId = Number(wm.last_synced_id) || 0;

  let querySql = `
    SELECT id, COALESCE(NULLIF(TRIM(org_code), ''), 'taiton') AS org_code,
           page_route, page_title,
           COALESCE(NULLIF(TRIM(item_type), ''), 'page') AS item_type,
           item_id, COALESCE(views_count, 1) AS views_count,
           DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
           DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') AS updated_at,
           DATE_FORMAT(COALESCE(updated_at, created_at, NOW()), '%Y-%m-%d %H:%i:%s') AS watermark_ts
    FROM tb_web_analytics
  `;
  const params = [];
  if (wmDate) {
    querySql += ` WHERE COALESCE(updated_at, created_at, NOW()) > ? OR (COALESCE(updated_at, created_at, NOW()) = ? AND id > ?)`;
    params.push(wmDate, wmDate, wmId);
  }
  querySql += ` ORDER BY watermark_ts ASC, id ASC`;

  const [rows] = await prodPool.query(querySql, params);
  if (!rows || rows.length === 0) {
    await saveWatermark(sourceKey, { lastSyncedAt: null, lastSyncedId: wmId, syncedCount: 0, errorMsg: null });
    return { synced: 0, skipped: false };
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const batchSize = 200;
    for (let i = 0; i < rows.length; i += batchSize) {
      const chunk = rows.slice(i, i + batchSize);
      const placeholders = chunk.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
      const values = [];
      for (const r of chunk) {
        values.push(
          Number(r.id),
          String(r.org_code || 'taiton').slice(0, 100),
          String(r.page_route || '/').slice(0, 255),
          r.page_title ? String(r.page_title).slice(0, 255) : null,
          String(r.item_type || 'page').slice(0, 50),
          r.item_id ? String(r.item_id).slice(0, 100) : null,
          Number(r.views_count) || 0,
          toSqlDateTime(r.created_at),
          toSqlDateTime(r.updated_at || r.created_at)
        );
      }
      await conn.query(
        `INSERT INTO tb_web_analytics
          (web_analytics_id, org_code, page_route, page_title, item_type, item_id, views_count, created_at, updated_at)
         VALUES ${placeholders}
         ON DUPLICATE KEY UPDATE
           web_analytics_id = VALUES(web_analytics_id),
           page_title = COALESCE(NULLIF(VALUES(page_title), ''), page_title),
           item_id = COALESCE(NULLIF(VALUES(item_id), ''), item_id),
           views_count = VALUES(views_count),
           updated_at = VALUES(updated_at)`,
        values
      );
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  const lastRow = rows[rows.length - 1];
  const nextWmAt = toSqlDateTime(lastRow.watermark_ts);
  const nextWmId = Number(lastRow.id) || 0;
  await saveWatermark(sourceKey, {
    lastSyncedAt: nextWmAt,
    lastSyncedId: nextWmId,
    syncedCount: rows.length,
    errorMsg: null,
  });

  return { synced: rows.length, skipped: false, lastSyncedAt: nextWmAt, lastSyncedId: nextWmId };
}

async function syncWebDataToCpanel({ forceFull = false, trigger = 'manual' } = {}) {
  if (_isSyncRunning) {
    return { success: false, skipped: true, reason: 'Sync already in progress' };
  }
  if (!prodDbName || !process.env.PROD_DB_HOST || !process.env.PROD_DB_USER) {
    return { success: false, skipped: true, reason: 'Web DB (PROD_DB_*) environment variables are not configured' };
  }

  _isSyncRunning = true;
  const startedAt = Date.now();
  try {
    await ensureCpanelSyncTables();
    await prodPool.query('SELECT 1');

    const customers = await syncCustomersIncremental(forceFull);
    const analytics = await syncAnalyticsIncremental(forceFull);

    return {
      success: true,
      trigger,
      forceFull,
      durationMs: Date.now() - startedAt,
      customers,
      analytics,
    };
  } catch (err) {
    console.error(`[WebDataSync] (${trigger}) Error:`, err.message);
    try {
      await ensureCpanelSyncTables();
      await saveWatermark('web_customers', { lastSyncedAt: null, lastSyncedId: 0, syncedCount: 0, errorMsg: err.message });
    } catch (_) { }
    return {
      success: false,
      trigger,
      durationMs: Date.now() - startedAt,
      error: err.message,
    };
  } finally {
    _isSyncRunning = false;
  }
}

function scheduleNextIstRun() {
  if (_nightlyTimer) {
    clearTimeout(_nightlyTimer);
    _nightlyTimer = null;
  }
  const { delayMs, nextRunIsoIst } = getNextIstRunDelayMs();
  console.log(`[WebDataSync] Next nightly Web -> CPanel incremental sync scheduled for ${nextRunIsoIst}`);
  _nightlyTimer = setTimeout(async () => {
    try {
      const res = await syncWebDataToCpanel({ forceFull: false, trigger: 'nightly-ist' });
      console.log('[WebDataSync] Nightly IST run result:', JSON.stringify(res));
    } finally {
      scheduleNextIstRun();
    }
  }, delayMs);
  if (typeof _nightlyTimer.unref === 'function') {
    _nightlyTimer.unref();
  }
}

/**
 * Checks whether today's 12:35 AM IST scheduled run (or any prior run) was missed
 * while the Node process was asleep/stopped (e.g. Hostinger Passenger idle sleep),
 * and runs an incremental catch-up sync if needed.
 */
async function ensureMissedNightlySyncRan({ trigger = 'missed-schedule-catchup' } = {}) {
  const nowMs = Date.now();
  if (_inFlightCatchUpPromise) return _inFlightCatchUpPromise;
  if (_isSyncRunning) return { success: true, skipped: true, reason: 'Sync already in progress' };
  if (nowMs - _lastCatchUpCheckMs < 2 * 60 * 1000) {
    return { success: true, skipped: true, reason: 'Checked recently' };
  }

  _inFlightCatchUpPromise = (async () => {
    try {
      _lastCatchUpCheckMs = Date.now();
      if (!prodDbName || !process.env.PROD_DB_HOST || !process.env.PROD_DB_USER) {
        return { success: false, skipped: true, reason: 'Web DB (PROD_DB_*) not configured' };
      }

      await ensureCpanelSyncTables();
      const [rows] = await pool.query(
        `SELECT source_key, UNIX_TIMESTAMP(last_run_at) AS last_run_epoch, last_error
         FROM tb_cpanel_sync_watermarks
         WHERE source_key IN ('web_customers', 'web_analytics')`
      );

      const cutoffUtcMs = getLatestScheduledIstCutoffUtcMs(Date.now());
      const byKey = new Map((rows || []).map((r) => [r.source_key, r]));
      const needsSync = ['web_customers', 'web_analytics'].some((k) => {
        const rec = byKey.get(k);
        if (!rec || !rec.last_run_epoch) return true;
        if (rec.last_error) return true;
        const lastRunUtcMs = Number(rec.last_run_epoch) * 1000;
        return lastRunUtcMs < cutoffUtcMs;
      });

      if (!needsSync) {
        return { success: true, skipped: true, reason: `Already synced after latest ${String(TARGET_IST_HOUR).padStart(2, '0')}:${String(TARGET_IST_MINUTE).padStart(2, '0')} IST cutoff` };
      }

      const res = await syncWebDataToCpanel({ forceFull: false, trigger });
      console.log(`[WebDataSync] Catch-up sync (${trigger}) result:`, JSON.stringify(res));
      return res;
    } catch (err) {
      console.warn('[WebDataSync] Catch-up check failed:', err.message);
      return { success: false, error: err.message };
    } finally {
      _inFlightCatchUpPromise = null;
    }
  })();

  return _inFlightCatchUpPromise;
}

function startNightlyWebDataSyncScheduler() {
  scheduleNextIstRun();
  ensureMissedNightlySyncRan({ trigger: 'startup-catchup' }).catch(() => { });
}

function stopNightlyWebDataSyncScheduler() {
  if (_nightlyTimer) {
    clearTimeout(_nightlyTimer);
    _nightlyTimer = null;
  }
}

module.exports = {
  ensureCpanelSyncTables,
  syncWebDataToCpanel,
  ensureMissedNightlySyncRan,
  startNightlyWebDataSyncScheduler,
  stopNightlyWebDataSyncScheduler,
  getNextIstRunDelayMs,
};
