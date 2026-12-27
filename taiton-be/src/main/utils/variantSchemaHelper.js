/**
 * Drops any non-PRIMARY UNIQUE indexes on tb_pdt_variants covering
 * var_code, sku, name, or url_slug so variants (including inactive ones)
 * can freely reuse variant codes, SKUs, and names without ER_DUP_ENTRY errors.
 */
async function dropVariantUniqueConstraints(targetPool) {
  const [idxRows] = await targetPool.query(`SHOW INDEX FROM tb_pdt_variants`);
  const byKey = new Map();
  for (const r of idxRows || []) {
    const keyName = String(r.Key_name || '');
    if (!keyName || keyName === 'PRIMARY') continue;
    if (!byKey.has(keyName)) {
      byKey.set(keyName, { nonUnique: Number(r.Non_unique), cols: [] });
    }
    byKey.get(keyName).cols.push({ seq: Number(r.Seq_in_index || 0), col: String(r.Column_name || '') });
  }

  const targetCols = new Set(['var_code', 'sku', 'name', 'url_slug']);
  const existingNonUniqueSignatures = new Set();
  for (const info of byKey.values()) {
    const sortedCols = [...info.cols].sort((a, b) => a.seq - b.seq).map((c) => c.col.toLowerCase());
    if (info.nonUnique === 1) {
      existingNonUniqueSignatures.add(sortedCols.join(','));
    }
  }

  for (const [keyName, info] of byKey.entries()) {
    if (info.nonUnique !== 0) continue;
    const sortedCols = [...info.cols].sort((a, b) => a.seq - b.seq).map((c) => c.col);
    if (!sortedCols.some((c) => targetCols.has(c.toLowerCase()))) continue;

    const sig = sortedCols.map((c) => c.toLowerCase()).join(',');
    if (!existingNonUniqueSignatures.has(sig)) {
      const idxName = `ix_${keyName}`.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 60);
      const colSql = sortedCols.map((c) => `\`${c}\``).join(', ');
      try {
        await targetPool.query(`ALTER TABLE tb_pdt_variants ADD INDEX \`${idxName}\` (${colSql})`);
        existingNonUniqueSignatures.add(sig);
      } catch (addIdxErr) {
        console.warn(`[dropVariantUniqueConstraints] ADD INDEX ${idxName}:`, addIdxErr.message);
      }
    }
    await targetPool.query(`ALTER TABLE tb_pdt_variants DROP INDEX \`${keyName}\``);
  }
}

module.exports = { dropVariantUniqueConstraints };
