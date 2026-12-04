/**
 * Centralized SQL Queries for Web Videos (tb_web_videos)
 */

const VIDEOS_QUERIES = {
  GET_VIDEO_BY_ID: `
    SELECT id, org_code, title, subtitle, category, sub_category, year, duration,
           description, thumbnail_img, video_url, featured_type, featured_tag,
           view, status, sort_order, content_version, created_by, created_by_name,
           created_at, updated_at
    FROM tb_web_videos
    WHERE id = ? AND (LOWER(org_code) = LOWER(?) OR ? IS NULL)
  `,

  INSERT_VIDEO: `
    INSERT INTO tb_web_videos (
      org_code, title, subtitle, category, sub_category, year, duration,
      description, thumbnail_img, video_url, featured_type, featured_tag,
      view, status, sort_order, created_by, created_by_name
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `,

  UPDATE_VIDEO: `
    UPDATE tb_web_videos
    SET title = ?,
        subtitle = ?,
        category = ?,
        sub_category = ?,
        year = ?,
        duration = ?,
        description = ?,
        thumbnail_img = ?,
        video_url = ?,
        featured_type = ?,
        featured_tag = ?,
        status = ?,
        view = ?,
        sort_order = ?,
        content_version = content_version + 1,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ? AND (LOWER(org_code) = LOWER(?) OR ? IS NULL)
  `,

  DELETE_VIDEO: `
    UPDATE tb_web_videos
    SET status = 'deleted', updated_at = CURRENT_TIMESTAMP
    WHERE id = ? AND (LOWER(org_code) = LOWER(?) OR ? IS NULL)
  `,

  TOGGLE_VIDEO_VIEW: `
    UPDATE tb_web_videos
    SET view = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ? AND (LOWER(org_code) = LOWER(?) OR ? IS NULL)
  `,
};

module.exports = VIDEOS_QUERIES;
