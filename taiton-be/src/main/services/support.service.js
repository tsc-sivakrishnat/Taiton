const { pool, prodPool } = require('../../resources/connection');
const SUPPORT_QUERIES = require('../queries/support.queries');

class SupportService {
  // Fetch all tickets for org from tb_cs_tickets
  async getTickets(orgCode) {
    const cleanOrg = orgCode ?? null;
    const [tickets] = await pool.execute(SUPPORT_QUERIES.GET_ALL_TICKETS, [cleanOrg, cleanOrg]);
    for (const t of tickets) {
      try {
        const [atts] = await pool.execute(SUPPORT_QUERIES.GET_ATTACHMENTS_BY_TICKET, [t.id]);
        const [comments] = await pool.execute(SUPPORT_QUERIES.GET_COMMENTS_BY_TICKET, [t.id]);
        const [history] = await pool.execute(SUPPORT_QUERIES.GET_HISTORY_BY_TICKET, [t.id]);
        t.attachments = atts || [];
        t.comments = comments || [];
        t.history = history || [];
      } catch (e) {
        t.attachments = [];
        t.comments = [];
        t.history = [];
      }
    }
    return tickets;
  }

  // Fetch ticket detail by ID from tb_cs_tickets
  async getTicketById(id, orgCode) {
    const cleanOrg = orgCode ?? null;
    const [rows] = await pool.execute(SUPPORT_QUERIES.GET_TICKET_BY_ID, [id, cleanOrg, cleanOrg]);
    if (rows.length === 0) return null;
    const ticket = rows[0];
    try {
      const [atts] = await pool.execute(SUPPORT_QUERIES.GET_ATTACHMENTS_BY_TICKET, [ticket.id]);
      const [comments] = await pool.execute(SUPPORT_QUERIES.GET_COMMENTS_BY_TICKET, [ticket.id]);
      const [history] = await pool.execute(SUPPORT_QUERIES.GET_HISTORY_BY_TICKET, [ticket.id]);
      ticket.attachments = atts || [];
      ticket.comments = comments || [];
      ticket.history = history || [];
    } catch (e) {
      ticket.attachments = [];
      ticket.comments = [];
      ticket.history = [];
    }
    return ticket;
  }

  // Create new ticket in tb_cs_tickets
  async createTicket(orgCode, data) {
    const cleanOrg = orgCode ?? null;
    const {
      web_ticket_id = Date.now() + Math.floor(Math.random() * 1000),
      request_type = 'Issue',
      customer_name = 'Customer',
      raised_by = 'Customer',
      email = '',
      mobile = '',
      subject = 'Support Request',
      message = '',
      status = 'raised',
      priority = 'normal',
      assigned_to = 'Techtrole Support Team',
    } = data;

    const [result] = await pool.execute(SUPPORT_QUERIES.INSERT_TICKET, [
      web_ticket_id,
      cleanOrg,
      request_type,
      customer_name,
      raised_by,
      email,
      mobile,
      subject,
      message,
      status,
      priority,
      assigned_to,
    ]);

    const ticketId = result.insertId;

    // Log initial history entry
    await pool.execute(SUPPORT_QUERIES.INSERT_HISTORY, [
      ticketId,
      'Created',
      raised_by,
      `Ticket #${web_ticket_id} submitted`,
    ]);

    return {
      id: ticketId,
      web_ticket_id,
      org_code: cleanOrg,
      request_type,
      customer_name,
      raised_by,
      email,
      mobile,
      subject,
      message,
      status,
      priority,
      assigned_to,
    };
  }

  // Update status (e.g. in_progress, resolved, closed)
  async updateStatus(id, orgCode, status, updatedBy = 'Admin') {
    const cleanOrg = orgCode ?? null;
    const [result] = await pool.execute(SUPPORT_QUERIES.UPDATE_TICKET_STATUS, [status, id, cleanOrg, cleanOrg]);
    if (result.affectedRows > 0) {
      await pool.execute(SUPPORT_QUERIES.INSERT_HISTORY, [
        id,
        'Status Change',
        updatedBy,
        `Status updated to '${status}'`,
      ]);
    }
    return result.affectedRows > 0;
  }

  // Update assigned person/team
  async assignTicket(id, orgCode, assignedTo, assignedBy = 'Admin') {
    const cleanOrg = orgCode ?? null;
    const [result] = await pool.execute(SUPPORT_QUERIES.UPDATE_TICKET_ASSIGNED, [assignedTo, id, cleanOrg, cleanOrg]);
    if (result.affectedRows > 0) {
      await pool.execute(SUPPORT_QUERIES.INSERT_HISTORY, [
        id,
        'Assigned',
        assignedBy,
        `Assigned to '${assignedTo}'`,
      ]);
    }
    return result.affectedRows > 0;
  }

  // Add comment/reply to ticket
  async addComment(ticketId, { userName, userRole, message }) {
    const [result] = await pool.execute(SUPPORT_QUERIES.INSERT_COMMENT, [
      ticketId,
      userName || 'Support Agent',
      userRole || 'agent',
      message,
    ]);
    return result.insertId;
  }

  // Add attachment to ticket
  async addAttachment(ticketId, { filePath, fileName, uploadedBy }) {
    const [result] = await pool.execute(SUPPORT_QUERIES.INSERT_ATTACHMENT, [
      ticketId,
      filePath,
      fileName,
      uploadedBy || 'User',
    ]);
    return result.insertId;
  }

  // Web contact form responses
  async getWebResponses(orgCode) {
    const cleanOrg = orgCode ?? null;
    const allRows = [];

    const parseRow = (r, source = 'cpanel') => {
      let metadata = null;
      if (r.metadata_json) {
        try {
          metadata = typeof r.metadata_json === 'string' ? JSON.parse(r.metadata_json) : r.metadata_json;
        } catch {
          metadata = null;
        }
      }
      return {
        ...r,
        metadata,
        source_db: source,
      };
    };

    try {
      const [rows] = await pool.execute(SUPPORT_QUERIES.GET_ALL_WEB_RESPONSES, [cleanOrg, cleanOrg, cleanOrg]);
      allRows.push(...rows.map((r) => parseRow(r, 'cpanel')));
    } catch (e) {
      if (e.code === 'ER_NO_SUCH_TABLE' || e.code === 'ER_BAD_FIELD_ERROR') {
        try {
          await pool.execute(`
            CREATE TABLE IF NOT EXISTS tb_web_contact (
              id INT AUTO_INCREMENT PRIMARY KEY,
              org_code VARCHAR(100) NULL,
              request_type VARCHAR(50) DEFAULT 'inquiry',
              full_name VARCHAR(255) NULL,
              email VARCHAR(255) NULL,
              phone VARCHAR(100) NULL,
              subject VARCHAR(255) NULL,
              message TEXT NULL,
              metadata_json LONGTEXT NULL,
              resume_url VARCHAR(500) NULL,
              status VARCHAR(50) DEFAULT 'new',
              is_read TINYINT(1) DEFAULT 0,
              created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
          `);
          try { await pool.execute(`ALTER TABLE tb_web_contact ADD COLUMN metadata_json LONGTEXT NULL AFTER message`); } catch {}
          const [rows] = await pool.execute(SUPPORT_QUERIES.GET_ALL_WEB_RESPONSES, [cleanOrg, cleanOrg, cleanOrg]);
          allRows.push(...rows.map((r) => parseRow(r, 'cpanel')));
        } catch (createErr) {
          console.error('[getWebResponses] Auto-create table failed:', createErr.message);
        }
      } else {
        console.error('[getWebResponses] Error:', e.message);
      }
    }

    // Also pull live submissions from prodPool (tb_web_contact or tb_web_responses) if configured
    if (prodPool) {
      try {
        const [pRows] = await prodPool.execute(SUPPORT_QUERIES.GET_ALL_WEB_RESPONSES, [cleanOrg, cleanOrg, cleanOrg]);
        for (const r of pRows) {
          allRows.push(parseRow({ ...r, id: `prod_${r.id}`, raw_id: r.id }, 'prod_contact'));
        }
      } catch (e) { /* table might not exist yet in prodPool */ }

      try {
        const [wrRows] = await prodPool.execute(
          `SELECT id, org_code, form_type AS request_type, guest_name AS full_name, guest_email AS email,
                  guest_mobile AS phone, subject, message, status, created_at
           FROM tb_web_responses
           WHERE (? IS NULL OR LOWER(org_code) = LOWER(?) OR (LOWER(?) IN ('tait', 'taiton', 'org_taiton') AND LOWER(org_code) IN ('tait', 'taiton', 'org_taiton')))
           ORDER BY id DESC`,
          [cleanOrg, cleanOrg, cleanOrg]
        );
        for (const r of wrRows) {
          allRows.push(parseRow({ ...r, id: `wr_${r.id}`, raw_id: r.id, is_read: r.status === 'new' ? 0 : 1 }, 'prod_responses'));
        }
      } catch (e) { /* ignore if tb_web_responses missing */ }
    }

    allRows.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
    return allRows;
  }

  async createWebResponse(orgCode, data) {
    const cleanOrg = orgCode ?? null;
    const {
      request_type = data.requestType || 'inquiry',
      full_name = data.customerName || data.fullName || data.name || '',
      email = data.customerEmail || data.email || '',
      phone = data.customerPhone || data.phone || null,
      subject = null,
      message = data.message || '',
      metadata_json = data.metadata ? JSON.stringify(data.metadata) : (data.metadata_json ? (typeof data.metadata_json === 'string' ? data.metadata_json : JSON.stringify(data.metadata_json)) : null),
      resume_url = data.resume_url || data.resumeUrl || null,
      status = 'new',
    } = data;
    try {
      const [result] = await pool.execute(SUPPORT_QUERIES.INSERT_WEB_RESPONSE, [
        cleanOrg,
        request_type,
        full_name,
        email,
        phone,
        subject,
        message,
        metadata_json,
        resume_url,
        status,
      ]);
      return result.insertId;
    } catch (e) {
      if (e.code === 'ER_NO_SUCH_TABLE' || e.code === 'ER_BAD_FIELD_ERROR') {
        await pool.execute(`
          CREATE TABLE IF NOT EXISTS tb_web_contact (
            id INT AUTO_INCREMENT PRIMARY KEY,
            org_code VARCHAR(100) NULL,
            request_type VARCHAR(50) DEFAULT 'inquiry',
            full_name VARCHAR(255) NULL,
            email VARCHAR(255) NULL,
            phone VARCHAR(100) NULL,
            subject VARCHAR(255) NULL,
            message TEXT NULL,
            metadata_json LONGTEXT NULL,
            resume_url VARCHAR(500) NULL,
            status VARCHAR(50) DEFAULT 'new',
            is_read TINYINT(1) DEFAULT 0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        `);
        try { await pool.execute(`ALTER TABLE tb_web_contact ADD COLUMN metadata_json LONGTEXT NULL AFTER message`); } catch {}
        const [result] = await pool.execute(SUPPORT_QUERIES.INSERT_WEB_RESPONSE, [
          cleanOrg,
          request_type,
          full_name,
          email,
          phone,
          subject,
          message,
          metadata_json,
          resume_url,
          status,
        ]);
        return result.insertId;
      }
      throw e;
    }
  }

  async updateWebResponse(id, orgCode, data) {
    const cleanOrg = orgCode ?? null;
    const { status = null, is_read = 1 } = data;
    const idStr = String(id);
    if (idStr.startsWith('prod_') && prodPool) {
      const rawId = Number(idStr.replace('prod_', ''));
      await prodPool.execute(SUPPORT_QUERIES.UPDATE_WEB_RESPONSE, [status, is_read, rawId, cleanOrg, cleanOrg, cleanOrg]);
      return true;
    }
    if (idStr.startsWith('wr_') && prodPool) {
      const rawId = Number(idStr.replace('wr_', ''));
      await prodPool.execute(`UPDATE tb_web_responses SET status = COALESCE(?, status) WHERE id = ?`, [status, rawId]);
      return true;
    }
    await pool.execute(SUPPORT_QUERIES.UPDATE_WEB_RESPONSE, [
      status,
      is_read,
      id,
      cleanOrg,
      cleanOrg,
      cleanOrg,
    ]);
    return true;
  }

  async deleteWebResponse(id, orgCode) {
    const cleanOrg = orgCode ?? null;
    const idStr = String(id);
    if (idStr.startsWith('prod_') && prodPool) {
      const rawId = Number(idStr.replace('prod_', ''));
      await prodPool.execute(SUPPORT_QUERIES.DELETE_WEB_RESPONSE, [rawId, cleanOrg, cleanOrg, cleanOrg]);
      return true;
    }
    if (idStr.startsWith('wr_') && prodPool) {
      const rawId = Number(idStr.replace('wr_', ''));
      await prodPool.execute(`DELETE FROM tb_web_responses WHERE id = ?`, [rawId]);
      return true;
    }
    await pool.execute(SUPPORT_QUERIES.DELETE_WEB_RESPONSE, [
      id,
      cleanOrg,
      cleanOrg,
      cleanOrg,
    ]);
    return true;
  }

  async markWebResponseRead(id, orgCode) {
    return this.updateWebResponse(id, orgCode, { status: null, is_read: 1 });
  }
}

module.exports = new SupportService();
