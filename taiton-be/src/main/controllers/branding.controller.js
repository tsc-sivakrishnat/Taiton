const { pool, prodPool } = require('../../resources/connection');

const VALID_PRICE_MODES = ['logged_in', 'hidden', 'all'];

class BrandingController {
  async ensureWebSettingsTable() {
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
      console.warn('[BrandingController.ensureWebSettingsTable] Warning:', e.message);
    }
  }

  resolveTargetOrgCode(rawOrgCode) {
    const clean = String(rawOrgCode || '').trim();
    if (!clean || clean.toLowerCase() === 'techtrole' || clean.toLowerCase() === 'taiton' || clean.toLowerCase() === 'org_taiton') {
      return 'tait';
    }
    return clean;
  }

  // Helper to load branding for org
  async loadBrandingForOrg(orgCode) {
    const cleanOrg = this.resolveTargetOrgCode(orgCode);
    let livePriceVisibility = null;
    try {
      await this.ensureWebSettingsTable();
      const [sRows] = await prodPool.query(
        `SELECT setting_value FROM tb_web_settings WHERE setting_key = 'price_visibility' LIMIT 1`
      );
      if (sRows.length > 0 && VALID_PRICE_MODES.includes(sRows[0].setting_value)) {
        livePriceVisibility = sRows[0].setting_value;
      }
    } catch (_) {}

    const fallbackPriceVisibility = livePriceVisibility || 'logged_in';

    try {
      const [rows] = await pool.execute(
        `SELECT org_code, org_name, ui_prefs FROM tb_board_organizations WHERE LOWER(org_code) = LOWER(?) LIMIT 1`,
        [cleanOrg]
      );
      if (rows.length === 0) {
        return {
          appName: cleanOrg.toUpperCase(),
          logoUrl: '',
          logoUrlCollapsed: '',
          logoProfile: 'horizontal',
          primaryColor: '#3b82f6',
          priceVisibility: fallbackPriceVisibility,
          livePriceVisibility: fallbackPriceVisibility,
          priceVisibilityPendingLive: false,
        };
      }
      const org = rows[0];
      let prefs = {};
      if (org.ui_prefs) {
        try {
          prefs = typeof org.ui_prefs === 'string' ? JSON.parse(org.ui_prefs) : org.ui_prefs;
        } catch (e) {}
      }
      const branding = prefs.branding || prefs || {};
      const configuredPriceVisibility = VALID_PRICE_MODES.includes(branding.priceVisibility)
        ? branding.priceVisibility
        : fallbackPriceVisibility;
      const isPendingLive =
        Boolean(branding.priceVisibilityPendingLive) ||
        configuredPriceVisibility !== (livePriceVisibility || 'logged_in');

      return {
        appName: branding.appName || org.org_name || cleanOrg.toUpperCase(),
        logoUrl: branding.logoUrl || '',
        logoUrlCollapsed: branding.logoUrlCollapsed || '',
        logoProfile: branding.logoProfile || 'horizontal',
        primaryColor: branding.primaryColor || '#3b82f6',
        theme: branding.theme || null,
        priceVisibility: configuredPriceVisibility,
        livePriceVisibility: fallbackPriceVisibility,
        priceVisibilityPendingLive: isPendingLive,
      };
    } catch (err) {
      console.error('[loadBrandingForOrg] Error:', err.message);
      return {
        appName: 'Taiton Hardware',
        logoUrl: '',
        logoUrlCollapsed: '',
        logoProfile: 'horizontal',
        primaryColor: '#3b82f6',
        priceVisibility: fallbackPriceVisibility,
        livePriceVisibility: fallbackPriceVisibility,
        priceVisibilityPendingLive: false,
      };
    }
  }

  // GET /cpanel-api/public/branding
  async getPublicBranding(req, res) {
    try {
      const orgCode = this.resolveTargetOrgCode(req.query.org_code || 'tait');
      const branding = await this.loadBrandingForOrg(orgCode);
      return res.status(200).json({ success: true, branding });
    } catch (err) {
      console.error('[BrandingController.getPublicBranding] Error:', err);
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  // GET /cpanel-api/org/branding
  async getOrgBranding(req, res) {
    try {
      const orgCode = this.resolveTargetOrgCode(req.query.org_code || req.user?.org_code || 'tait');
      const branding = await this.loadBrandingForOrg(orgCode);
      return res.status(200).json({ success: true, branding });
    } catch (err) {
      console.error('[BrandingController.getOrgBranding] Error:', err);
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  // POST /cpanel-api/org/branding/logo
  async uploadLogo(req, res) {
    try {
      const file = req.file;
      if (!file) {
        return res.status(400).json({ success: false, message: 'No file uploaded' });
      }

      const orgCode = req.user?.org_code || req.query.org_code || 'taiton';
      const slot = req.body?.slot === 'collapsed' ? 'collapsed' : 'wide';
      const relativePath = `/uploads/branding/${file.filename}`;

      // Fetch existing branding
      const currentBranding = await this.loadBrandingForOrg(orgCode);
      const updatedBranding = {
        ...currentBranding,
        [slot === 'collapsed' ? 'logoUrlCollapsed' : 'logoUrl']: relativePath,
      };

      // Save to database tb_board_organizations.ui_prefs
      const [existingRows] = await pool.execute(
        `SELECT ui_prefs FROM tb_board_organizations WHERE LOWER(org_code) = LOWER(?) LIMIT 1`,
        [orgCode]
      );
      let prefs = {};
      if (existingRows.length > 0 && existingRows[0].ui_prefs) {
        try {
          prefs = typeof existingRows[0].ui_prefs === 'string' ? JSON.parse(existingRows[0].ui_prefs) : existingRows[0].ui_prefs;
        } catch (e) {}
      }
      prefs.branding = updatedBranding;

      await pool.execute(
        `UPDATE tb_board_organizations SET ui_prefs = ? WHERE LOWER(org_code) = LOWER(?)`,
        [JSON.stringify(prefs), orgCode]
      );

      return res.status(200).json({
        success: true,
        message: 'Logo uploaded successfully',
        branding: updatedBranding,
      });
    } catch (err) {
      console.error('[BrandingController.uploadLogo] Error:', err);
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  // PATCH /cpanel-api/org/branding
  async updateOrgBranding(req, res) {
    try {
      const rawOrg = req.body?.org_code || req.query.org_code || req.user?.org_code || 'tait';
      const orgCode = this.resolveTargetOrgCode(rawOrg);
      const { appName, logoUrl, logoUrlCollapsed, logoProfile, primaryColor, theme, priceVisibility } = req.body || {};

      const currentBranding = await this.loadBrandingForOrg(orgCode);
      const nextPriceVisibility = VALID_PRICE_MODES.includes(priceVisibility)
        ? priceVisibility
        : currentBranding.priceVisibility;
      const isPriceUpdate = priceVisibility !== undefined && VALID_PRICE_MODES.includes(priceVisibility);

      // Publish price_visibility directly to prodPool tb_web_settings so all 3 visibility modes apply immediately
      let syncedLivePrice = currentBranding.livePriceVisibility || 'logged_in';
      let pricePending = Boolean(currentBranding.priceVisibilityPendingLive);
      if (isPriceUpdate) {
        try {
          await this.ensureWebSettingsTable();
          await prodPool.query(
            `INSERT INTO tb_web_settings (setting_key, setting_value)
             VALUES ('price_visibility', ?)
             ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_at = CURRENT_TIMESTAMP`,
            [nextPriceVisibility]
          );
          syncedLivePrice = nextPriceVisibility;
          pricePending = false;
        } catch (syncErr) {
          console.warn('[BrandingController.updateOrgBranding] Could not sync tb_web_settings directly:', syncErr.message);
          pricePending = nextPriceVisibility !== syncedLivePrice;
        }
      }

      const updatedBranding = {
        ...currentBranding,
        ...(appName !== undefined && { appName: String(appName).trim() }),
        ...(logoUrl !== undefined && { logoUrl }),
        ...(logoUrlCollapsed !== undefined && { logoUrlCollapsed }),
        ...(logoProfile !== undefined && { logoProfile }),
        ...(primaryColor !== undefined && { primaryColor }),
        ...(theme !== undefined && { theme }),
        ...(isPriceUpdate && {
          priceVisibility: nextPriceVisibility,
          livePriceVisibility: syncedLivePrice,
          priceVisibilityPendingLive: pricePending,
        }),
      };

      const [existingRows] = await pool.execute(
        `SELECT ui_prefs FROM tb_board_organizations WHERE LOWER(org_code) = LOWER(?) LIMIT 1`,
        [orgCode]
      );
      let prefs = {};
      if (existingRows.length > 0 && existingRows[0].ui_prefs) {
        try {
          prefs = typeof existingRows[0].ui_prefs === 'string' ? JSON.parse(existingRows[0].ui_prefs) : existingRows[0].ui_prefs;
        } catch (e) {}
      }
      prefs.branding = updatedBranding;

      await pool.execute(
        `UPDATE tb_board_organizations SET ui_prefs = ?, updated_at = CURRENT_TIMESTAMP WHERE LOWER(org_code) = LOWER(?)`,
        [JSON.stringify(prefs), orgCode]
      );

      updatedBranding.priceVisibilityPendingLive = isPriceUpdate ? pricePending : Boolean(currentBranding.priceVisibilityPendingLive);

      return res.status(200).json({
        success: true,
        message: isPriceUpdate && !pricePending
          ? 'Price visibility updated and published to storefront'
          : 'Branding updated successfully',
        branding: updatedBranding,
      });
    } catch (err) {
      console.error('[BrandingController.updateOrgBranding] Error:', err);
      return res.status(500).json({ success: false, error: err.message });
    }
  }
}

module.exports = new BrandingController();
