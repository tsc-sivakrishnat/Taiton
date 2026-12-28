const fs = require('fs');
const os = require('os');
const { pool } = require('../../resources/connection');
const DASHBOARD_QUERIES = require('../queries/dashboard.queries');
const { ensureCpanelSyncTables, ensureMissedNightlySyncRan } = require('./webDataSync.service');

let _prevCpuTimes = null;
let _prevIoSnapshot = null;
let _prevMetricsHistory = null;

function sampleCpuPercent() {
  const cpus = os.cpus() || [];
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    const t = cpu.times || {};
    const cpuTotal = (t.user || 0) + (t.nice || 0) + (t.sys || 0) + (t.irq || 0) + (t.idle || 0);
    idle += t.idle || 0;
    total += cpuTotal;
  }
  if (_prevCpuTimes && total > _prevCpuTimes.total) {
    const diffIdle = idle - _prevCpuTimes.idle;
    const diffTotal = total - _prevCpuTimes.total;
    _prevCpuTimes = { idle, total };
    return Math.min(100, Math.max(0, Math.round(((diffTotal - diffIdle) / diffTotal) * 1000) / 10));
  }
  _prevCpuTimes = { idle, total };
  const cpuCount = Math.max(1, cpus.length);
  const load1m = Number((os.loadavg && os.loadavg()[0]) || 0);
  if (load1m > 0) {
    return Math.min(100, Math.max(0, Math.round((load1m / cpuCount) * 1000) / 10));
  }
  return Math.min(100, Math.max(0, Math.round(((total - idle) / Math.max(1, total)) * 1000) / 10));
}

function readProcIoStats() {
  try {
    if (!fs.existsSync('/proc/self/io')) return null;
    const raw = fs.readFileSync('/proc/self/io', 'utf8');
    const map = {};
    for (const line of raw.split('\n')) {
      const [k, v] = line.split(':');
      if (k && v) map[k.trim()] = Number(v.trim()) || 0;
    }
    return {
      bytes: (map.read_bytes || 0) + (map.write_bytes || 0),
      ops: (map.syscr || 0) + (map.syscw || 0),
    };
  } catch {
    return null;
  }
}

function readLinuxProcessCount() {
  try {
    if (!fs.existsSync('/proc')) return null;
    const entries = fs.readdirSync('/proc');
    return entries.filter((name) => /^\d+$/.test(name)).length;
  } catch {
    return null;
  }
}

function buildWebOrgFilter(col, orgCode) {
  if (!orgCode) return { clause: '1=1', params: [] };
  const clean = String(orgCode).trim().toLowerCase();
  if (clean === 'tait' || clean === 'taiton' || clean === 'org_taiton' || clean === 'techtrole') {
    return { clause: `LOWER(${col}) IN ('tait', 'taiton', 'org_taiton')`, params: [] };
  }
  return { clause: `LOWER(${col}) = LOWER(?)`, params: [clean] };
}

function normalizeRole(r) {
  const s = String(r || '').toLowerCase().trim().replace(/[\s-]+/g, '_');
  if (s === 'org_admin' || s === 'organization_admin') return 'organization_admin';
  if (s === 'super_admin' || s === 'sys_admin' || s === 'system_admin') return 'super_admin';
  if (s === 'super_employee' || s === 'superemployee') return 'super_employee';
  if (s === 'employee' || s === 'employee_2' || s === 'employee2') return 'employee';
  return s;
}

class DashboardService {
  async getPendingApprovalCountForRole(cleanOrg, userRole) {
    try {
      let appSql = `SELECT * FROM tb_org_approvals WHERE approval_status = 'pending'`;
      const appParams = [];
      if (cleanOrg) {
        appSql += ` AND LOWER(org_code) = LOWER(?)`;
        appParams.push(cleanOrg);
      }
      const [rows] = await pool.execute(appSql, appParams);
      if (!rows || rows.length === 0) return 0;

      const normUserRole = normalizeRole(userRole || 'employee');
      const rawUserRole = String(userRole || '').toLowerCase().trim().replace(/[\s-]+/g, '_');
      const isSuperAdmin = ['super_admin', 'sys_admin'].includes(normUserRole);

      let ruleRows = [];
      if (cleanOrg) {
        try {
          const [rRes] = await pool.execute(
            `SELECT r.*, cr.route as route_path, cr.page as route_name FROM tb_org_rules r
             LEFT JOIN tb_config_routes cr ON r.route_id = cr.id
             WHERE LOWER(r.org_code) = LOWER(?) AND r.status = 'active'`,
            [cleanOrg]
          );
          ruleRows = rRes || [];
        } catch (e) {}
      }

      let count = 0;
      for (const r of rows) {
        const itemType = String(r.type || r.table_name || '').toLowerCase();

        const matchedRule = ruleRows.find((rule) => {
          const rPath = String(rule.route_path || '').toLowerCase();
          const rName = String(rule.route_name || '').toLowerCase();
          return (
            rPath.includes(itemType) ||
            rName.includes(itemType) ||
            itemType.includes(rPath.replace('/app/', '')) ||
            (itemType.includes('pdt') && (rPath.includes('product') || rName.includes('product'))) ||
            (itemType.includes('user') && (rPath.includes('user') || rName.includes('user') || rPath.includes('account') || rName.includes('account'))) ||
            (itemType.includes('career') && (rPath.includes('career') || rName.includes('career') || rPath.includes('job') || rName.includes('job'))) ||
            (itemType.includes('blog') && (rPath.includes('blog') || rName.includes('blog'))) ||
            (itemType.includes('catalog') && (rPath.includes('catalog') || rName.includes('catalog'))) ||
            (itemType.includes('seo') && (rPath.includes('seo') || rName.includes('seo'))) ||
            (itemType.includes('space') && (rPath.includes('space') || rName.includes('space'))) ||
            (itemType.includes('video') && (rPath.includes('video') || rName.includes('video'))) ||
            (itemType.includes('web_notification') && (rPath.includes('web-notification') || rName.includes('web notification') || rPath.includes('notification'))) ||
            ((itemType.includes('web_response') || itemType.includes('customer_request')) && (rPath.includes('web-response') || rName.includes('web response') || rPath.includes('customer-request'))) ||
            ((itemType.includes('approval_rule') || itemType === 'rule') && (rPath.includes('approval-rule') || rName.includes('rule'))) ||
            ((itemType.includes('ui_layout') || itemType.includes('layout') || itemType.includes('testimonial')) && (rPath.includes('ui-layout') || rPath.includes('layout') || rName.includes('layout'))) ||
            (itemType.includes('ui') && (rPath.includes('ui') || rName.includes('ui') || rPath.includes('element') || rName.includes('element') || rule?.route_id === 22))
          );
        });

        if (matchedRule) {
          let checkerRoles = [];
          try {
            checkerRoles = typeof matchedRule.check_role_ids === 'string'
              ? JSON.parse(matchedRule.check_role_ids)
              : (matchedRule.check_role_ids || []);
          } catch (e) {
            checkerRoles = typeof matchedRule.check_role_ids === 'string'
              ? matchedRule.check_role_ids.split(',').map(s => s.trim())
              : [];
          }
          const normCheckers = checkerRoles.map(normalizeRole);
          const rawCheckers = checkerRoles.map((x) => String(x || '').toLowerCase().trim().replace(/[\s-]+/g, '_'));

          const isChecker =
            isSuperAdmin ||
            normCheckers.includes('*') ||
            normCheckers.includes('all') ||
            normCheckers.includes(normUserRole) ||
            rawCheckers.includes(rawUserRole) ||
            normCheckers.includes(rawUserRole) ||
            rawCheckers.includes(normUserRole);

          if (isChecker) {
            count++;
          }
        } else if (isSuperAdmin) {
          count++;
        }
      }

      return count;
    } catch (e) {
      console.error('[DashboardService.getPendingApprovalCountForRole] Error:', e.message);
      return 0;
    }
  }

  async getSummary(orgCode, userId = 0, userRole = '') {
    try {
      const cleanOrg = orgCode ?? null;

      // Helper function to safely execute count queries
      const safeQueryCount = async (sql, params = []) => {
        try {
          const [[row]] = await pool.execute(sql, params);
          return Number(row?.count || 0);
        } catch (e) {
          return 0;
        }
      };

      const [
        activeMembers,
        totalRoles,
        totalProducts,
        totalCategories,
        totalSubCategories,
        totalVariants,
        totalBlogs,
        liveBlogs,
        totalCatalogs,
        liveCatalogs,
        totalCareers,
        totalApplications,
        unreadNotifications,
        pendingApprovals,
        totalOrganizations,
        totalMembersAllOrgs,
      ] = await Promise.all([
        safeQueryCount(DASHBOARD_QUERIES.GET_USER_COUNT_BY_ORG, [cleanOrg, cleanOrg]),
        safeQueryCount(DASHBOARD_QUERIES.GET_ROLES_COUNT_BY_ORG, [cleanOrg, cleanOrg]),
        safeQueryCount(DASHBOARD_QUERIES.GET_PRODUCT_COUNT_BY_ORG, [cleanOrg, cleanOrg]),
        safeQueryCount(DASHBOARD_QUERIES.GET_CATEGORY_COUNT_BY_ORG, [cleanOrg, cleanOrg]),
        safeQueryCount(DASHBOARD_QUERIES.GET_SUBCATEGORY_COUNT_BY_ORG, [cleanOrg, cleanOrg]),
        safeQueryCount(DASHBOARD_QUERIES.GET_VARIANT_COUNT_BY_ORG, [cleanOrg, cleanOrg]),
        safeQueryCount(DASHBOARD_QUERIES.GET_BLOG_COUNT_BY_ORG, [cleanOrg, cleanOrg]),
        safeQueryCount(DASHBOARD_QUERIES.GET_LIVE_BLOG_COUNT_BY_ORG, [cleanOrg, cleanOrg]),
        safeQueryCount(DASHBOARD_QUERIES.GET_CATALOG_COUNT_BY_ORG, [cleanOrg, cleanOrg]),
        safeQueryCount(DASHBOARD_QUERIES.GET_LIVE_CATALOG_COUNT_BY_ORG, [cleanOrg, cleanOrg]),
        safeQueryCount(DASHBOARD_QUERIES.GET_CAREER_COUNT_BY_ORG, [cleanOrg, cleanOrg]),
        safeQueryCount(DASHBOARD_QUERIES.GET_APPLICATIONS_COUNT_BY_ORG, [cleanOrg, cleanOrg]),
        safeQueryCount(DASHBOARD_QUERIES.GET_UNREAD_NOTIFICATION_COUNT, [userId, cleanOrg, cleanOrg, userId]),
        this.getPendingApprovalCountForRole(cleanOrg, userRole),
        safeQueryCount(DASHBOARD_QUERIES.GET_TOTAL_ORGANIZATIONS_COUNT),
        safeQueryCount(DASHBOARD_QUERIES.GET_TOTAL_MEMBERS_ALL_ORGS_COUNT),
      ]);

      try {
        await ensureCpanelSyncTables();
        await Promise.race([
          ensureMissedNightlySyncRan({ trigger: 'dashboard-catchup' }),
          new Promise((resolve) => setTimeout(resolve, 6000)),
        ]);
      } catch (_) {}

      // Web visits, product visits, and registered web users synced into CPanel DB
      const orgFilter = buildWebOrgFilter('org_code', cleanOrg);
      let totalWebVisits = 0;
      let mostVisitedPages = [];
      let mostVisitedProducts = [];
      let totalRegisteredWebUsers = 0;
      let registeredWebUsers = [];

      try {
        const [visitRows] = await pool.execute(
          `SELECT page_route, page_title, SUM(views_count) as total_views 
           FROM tb_web_analytics 
           WHERE ${orgFilter.clause}
             AND (item_type = 'page' OR item_type IS NULL)
           GROUP BY page_route, page_title 
           ORDER BY total_views DESC 
           LIMIT 25`,
          orgFilter.params
        );
        if (visitRows && visitRows.length > 0) {
          mostVisitedPages = visitRows.map((r) => ({
            route: r.page_route,
            title: r.page_title || r.page_route,
            views: Number(r.total_views || 0),
          }));
          totalWebVisits = mostVisitedPages.reduce((acc, curr) => acc + curr.views, 0);
        }
      } catch (e) {}

      try {
        const [productVisitRows] = await pool.execute(
          `SELECT page_route, page_title, SUM(views_count) as total_views 
           FROM tb_web_analytics 
           WHERE ${orgFilter.clause}
             AND item_type = 'product'
           GROUP BY page_route, page_title 
           ORDER BY total_views DESC 
           LIMIT 25`,
          orgFilter.params
        );
        if (productVisitRows && productVisitRows.length > 0) {
          mostVisitedProducts = productVisitRows.map((r) => ({
            route: r.page_route,
            title: r.page_title || r.page_route,
            views: Number(r.total_views || 0),
          }));
        }
      } catch (e) {}

      try {
        const [[userCountRow]] = await pool.execute(
          `SELECT COUNT(*) as count FROM tb_cpanel_web_users WHERE ${orgFilter.clause}`,
          orgFilter.params
        );
        totalRegisteredWebUsers = Number(userCountRow?.count || 0);

        const [webUserRows] = await pool.execute(
          `SELECT name, email
           FROM tb_cpanel_web_users
           WHERE ${orgFilter.clause}
           ORDER BY id DESC
           LIMIT 500`,
          orgFilter.params
        );
        registeredWebUsers = (webUserRows || []).map((u) => ({
          name: u.name || '',
          email: u.email || '',
        }));
      } catch (e) {}

      return {
        summary: {
          unreadNotifications,
          activeMembers,
          totalRoles,
          totalProducts,
          totalCategories,
          totalSubCategories,
          totalVariants,
          totalBlogs,
          liveBlogs,
          totalCatalogs,
          liveCatalogs,
          totalCareers,
          totalApplications,
          pendingApprovals,
          totalOrganizations,
          totalMembersAllOrgs,
          totalWebVisits,
          totalRegisteredWebUsers,
          mostVisitedPages,
          mostVisitedProducts,
          registeredWebUsers,
        },
      };
    } catch (error) {
      console.error('[DashboardService.getSummary] Error:', error);
      return {
        summary: {
          unreadNotifications: 0,
          activeMembers: 0,
          totalRoles: 0,
          totalProducts: 0,
          totalCategories: 0,
          totalSubCategories: 0,
          totalVariants: 0,
          totalBlogs: 0,
          liveBlogs: 0,
          totalCatalogs: 0,
          liveCatalogs: 0,
          totalCareers: 0,
          totalApplications: 0,
          pendingApprovals: 0,
          totalOrganizations: 0,
          totalMembersAllOrgs: 0,
          totalWebVisits: 0,
          totalRegisteredWebUsers: 0,
          mostVisitedPages: [],
          mostVisitedProducts: [],
          registeredWebUsers: [],
        },
      };
    }
  }

  async getHostingMetrics() {
    const nowMs = Date.now();
    const cpuPct = sampleCpuPercent();

    const totalMemMb = Math.max(1, Math.round(os.totalmem() / (1024 * 1024)));
    const freeMemMb = Math.max(0, Math.round(os.freemem() / (1024 * 1024)));
    const usedMemMb = Math.max(0, totalMemMb - freeMemMb);

    let dbThreadsRunning = 1;
    let dbThreadsConnected = 1;
    let dbBytesTotal = 0;
    let dbQueriesTotal = 0;
    try {
      const [statusRows] = await pool.query(
        `SHOW GLOBAL STATUS WHERE Variable_name IN ('Threads_running', 'Threads_connected', 'Bytes_received', 'Bytes_sent', 'Questions')`
      );
      const statusMap = {};
      for (const r of statusRows || []) {
        statusMap[r.Variable_name] = Number(r.Value || 0);
      }
      dbThreadsRunning = Math.max(1, statusMap.Threads_running || 1);
      dbThreadsConnected = Math.max(1, statusMap.Threads_connected || 1);
      dbBytesTotal = (statusMap.Bytes_received || 0) + (statusMap.Bytes_sent || 0);
      dbQueriesTotal = statusMap.Questions || 0;
    } catch (_) {}

    const procIo = readProcIoStats();
    const currIoBytes = procIo ? procIo.bytes : dbBytesTotal;
    const currIoOps = procIo ? procIo.ops : dbQueriesTotal;

    let ioKbPerSec = 0;
    let iopsPerSec = 0;
    if (_prevIoSnapshot && nowMs > _prevIoSnapshot.ts) {
      const elapsedSec = Math.max(1, (nowMs - _prevIoSnapshot.ts) / 1000);
      ioKbPerSec = Math.max(0, Math.round(((currIoBytes - _prevIoSnapshot.bytes) / 1024 / elapsedSec) * 10) / 10);
      iopsPerSec = Math.max(0, Math.round(((currIoOps - _prevIoSnapshot.ops) / elapsedSec) * 10) / 10);
    }
    _prevIoSnapshot = { ts: nowMs, bytes: currIoBytes, ops: currIoOps };

    const procCount = readLinuxProcessCount();
    const activeProcCount = procCount !== null ? procCount : dbThreadsConnected;

    const currentSnapshot = {
      cpu: cpuPct,
      memory: usedMemMb,
      io: ioKbPerSec,
      iops: iopsPerSec,
      ep: dbThreadsRunning,
      nproc: activeProcCount,
    };

    const prev = _prevMetricsHistory || currentSnapshot;
    _prevMetricsHistory = currentSnapshot;

    return {
      cpu: { limit: 100, datapoints: [{ usage: prev.cpu }, { usage: currentSnapshot.cpu }] },
      memory: { limit: totalMemMb, datapoints: [{ usage: prev.memory }, { usage: currentSnapshot.memory }] },
      io: { limit: 10240, datapoints: [{ usage: prev.io }, { usage: currentSnapshot.io }] },
      iops: { limit: 1024, datapoints: [{ usage: prev.iops }, { usage: currentSnapshot.iops }] },
      ep: { limit: 20, datapoints: [{ usage: prev.ep }, { usage: currentSnapshot.ep }] },
      nproc: { limit: 100, datapoints: [{ usage: prev.nproc }, { usage: currentSnapshot.nproc }] },
    };
  }
}

module.exports = new DashboardService();
