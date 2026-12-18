/**
 * Seed script and helper to ensure UI Layouts routes, components, and templates
 * for:
 * 1. Index Page (Heroic, Solution & Application Areas, Featured Products, Landmark Projects, Client Testimonials)
 * 2. Awards and Achievements (Awards Blogs Selection)
 * 3. Exhibitions and Events (Exhibitions & Events Blogs Selection)
 * 4. About Us (About Hero, Brand Journey Timeline, Pillars & Values, Leadership Team)
 */

async function seedUiLayouts(connection, prodPool = null, options = {}) {
  try {
    // 0. Ensure target organizations exist in tb_board_organizations to satisfy foreign key constraints
    await connection.query(
      `INSERT INTO tb_board_organizations (org_code, org_name, status) 
       VALUES ('tait', 'Taiton', 'active') 
       ON DUPLICATE KEY UPDATE status = 'active'`
    );
    await connection.query(
      `INSERT INTO tb_board_organizations (org_code, org_name, status) 
       VALUES ('taiton', 'Taiton', 'active') 
       ON DUPLICATE KEY UPDATE status = 'active'`
    );

    // 1. Ensure Web Routes in tb_config_routes
    const targetRoutes = [
      { page: 'Index Page', route: '/' },
      { page: 'Blogs Page', route: '/blogs' },
      { page: 'Awards and Achievements', route: '/awards' },
      { page: 'Exhibitions and Events', route: '/events' },
      { page: 'AboutUs Page', route: '/about-us' },
      { page: 'Videos Page', route: '/videos' },
      { page: 'New Arrivals Page', route: '/new-arrivals' },
    ];

    for (const tr of targetRoutes) {
      const [existing] = await connection.query(
        `SELECT id FROM tb_config_routes WHERE type = 'web' AND (route = ? OR LOWER(page) = LOWER(?)) LIMIT 1`,
        [tr.route, tr.page]
      );
      if (existing.length === 0) {
        await connection.query(
          `INSERT INTO tb_config_routes (type, page, route, status) VALUES ('web', ?, ?, 'active')`,
          [tr.page, tr.route]
        );
      } else {
        await connection.query(
          `UPDATE tb_config_routes SET page = ?, route = ?, status = 'active' WHERE id = ?`,
          [tr.page, tr.route, existing[0].id]
        );
      }
    }

    // Retrieve route IDs
    const [indexRouteRows] = await connection.query(
      `SELECT id FROM tb_config_routes WHERE type = 'web' AND (route = '/' OR LOWER(page) LIKE '%index%') LIMIT 1`
    );
    const indexRouteId = indexRouteRows[0]?.id || 23;

    const [awardsRouteRows] = await connection.query(
      `SELECT id FROM tb_config_routes WHERE type = 'web' AND (route = '/awards' OR LOWER(page) LIKE '%awards%') LIMIT 1`
    );
    const awardsRouteId = awardsRouteRows[0]?.id || 36;

    const [eventsRouteRows] = await connection.query(
      `SELECT id FROM tb_config_routes WHERE type = 'web' AND (route = '/events' OR LOWER(page) LIKE '%event%' OR LOWER(page) LIKE '%exhibition%') LIMIT 1`
    );
    const eventsRouteId = eventsRouteRows[0]?.id || 37;

    const [aboutRouteRows] = await connection.query(
      `SELECT id FROM tb_config_routes WHERE type = 'web' AND (route = '/about-us' OR LOWER(page) LIKE '%about%') LIMIT 1`
    );
    const aboutRouteId = aboutRouteRows[0]?.id || 24;

    const [videosRouteRows] = await connection.query(
      `SELECT id FROM tb_config_routes WHERE type = 'web' AND (route = '/videos' OR LOWER(page) LIKE '%video%') LIMIT 1`
    );
    const videosRouteId = videosRouteRows[0]?.id || 39;

    const [blogsRouteRows] = await connection.query(
      `SELECT id FROM tb_config_routes WHERE type = 'web' AND (route = '/blogs' OR LOWER(page) LIKE '%blog%') LIMIT 1`
    );
    const blogsRouteId = blogsRouteRows[0]?.id || 25;

    const [newArrivalsRouteRows] = await connection.query(
      `SELECT id FROM tb_config_routes WHERE type = 'web' AND (route = '/new-arrivals' OR LOWER(page) LIKE '%new arrival%') LIMIT 1`
    );
    const newArrivalsRouteId = newArrivalsRouteRows[0]?.id || null;

    // 2. Define Components & Templates Structure
    const componentDefs = [
      // === Index Page Components ===
      {
        pageRouteId: indexRouteId,
        componentKey: 'heroic',
        label: 'Heroic Page',
        sortOrder: 1,
        templates: [
          {
            templateKey: 'large-premium-banner',
            label: 'Image Heroic (With or Without Content)',
            schema: { type: 'heroic', mediaType: 'image' },
          },
          {
            templateKey: 'full-page-video',
            label: 'Video Heroic (With or Without Content)',
            schema: { type: 'heroic', mediaType: 'video' },
          },
        ],
        defaultConfig: {
          layoutId: 'large-premium-banner',
          data: {
            autoplayInterval: 5000,
            slides: [
              {
                id: 'slide-1',
                mediaType: 'image',
                contentMode: 'with_content',
                backgroundImage: '/Taiton/banners/1.webp',
                videoUrl: '',
                posterImage: '',
                overlayStyle: 'none',
                content: {
                  tag: '',
                  title: '',
                  titleAccent: '',
                  subtitle: '',
                },
                cta: {
                  label: '',
                  url: '',
                  icon: '',
                },
                ctaLinks: [],
              },
            ],
          },
        },
      },
      {
        pageRouteId: indexRouteId,
        componentKey: 'solution-application-areas',
        label: 'Solution & Application Areas',
        sortOrder: 2,
        templates: [
          {
            templateKey: 'solutions-grid',
            label: 'Solutions & Application Areas Grid',
            schema: { type: 'solutions' },
          },
        ],
        defaultConfig: {
          layoutId: 'solutions-grid',
          title: 'SOLUTIONS / APPLICATION AREAS',
          items: [
            { id: 1, title: 'Residential Spaces', image: '/images/solutions/residential-spaces.webp', link: '/products' },
            { id: 2, title: 'Corporate & Workspaces', image: '/images/solutions/corporate-workspaces.webp', link: '/products' },
            { id: 3, title: 'Retail & Commercial', image: '/images/solutions/retail-commercial.webp', link: '/products' },
            { id: 4, title: 'Hospitality & Leisure', image: '/images/solutions/hospitality-leisure.webp', link: '/products' },
            { id: 5, title: 'Healthcare & Wellness', image: '/images/solutions/healthcare-wellness.webp', link: '/products' },
            { id: 6, title: 'Education & Institutions', image: '/images/solutions/education-institutions.webp', link: '/products' },
          ],
        },
      },
      {
        pageRouteId: indexRouteId,
        componentKey: 'featured-products',
        label: 'Featured Products',
        sortOrder: 3,
        templates: [
          {
            templateKey: 'featured-products-grid',
            label: 'Featured Products Grid',
            schema: { type: 'products' },
          },
        ],
        defaultConfig: {
          layoutId: 'featured-products-grid',
          title: 'Featured Products',
          rangeUrl: '/products',
          selectedProductIds: [],
          items: [],
        },
      },
      {
        pageRouteId: indexRouteId,
        componentKey: 'landmark-projects',
        label: 'Landmark Projects',
        sortOrder: 4,
        templates: [
          {
            templateKey: 'landmark-projects-grid',
            label: 'Landmark Projects Showcase',
            schema: { type: 'blogs' },
          },
        ],
        defaultConfig: {
          layoutId: 'landmark-projects-grid',
          title: 'Landmark Projects',
          knowMoreText: 'Know More',
          knowMoreUrl: '/about#locations-sec',
          selectedBlogIds: [],
          items: [],
        },
      },
      {
        pageRouteId: indexRouteId,
        componentKey: 'client-testimonials',
        label: 'Client Testimonials',
        sortOrder: 5,
        templates: [
          {
            templateKey: 'testimonials-slider',
            label: 'Client Testimonials Slider',
            schema: { type: 'testimonials' },
          },
        ],
        defaultConfig: {
          layoutId: 'testimonials-slider',
          title: 'Client Testimonials',
          selectedTestimonialIds: [],
          items: [],
        },
      },

      // === Awards and Achievements Page Component ===
      ...(awardsRouteId
        ? [
            {
              pageRouteId: awardsRouteId,
              componentKey: 'awards-and-achievements',
              label: 'Awards and Achievements',
              sortOrder: 1,
              templates: [
                {
                  templateKey: 'awards-blogs-grid',
                  label: 'Awards Blogs Selection',
                  schema: { type: 'blogs' },
                },
              ],
              defaultConfig: {
                layoutId: 'awards-blogs-grid',
                title: 'Awards & Achievements',
                selectedBlogIds: [],
                items: [],
              },
            },
          ]
        : []),

      // === Exhibitions and Events Page Components ===
      ...(eventsRouteId
        ? [
            {
              pageRouteId: eventsRouteId,
              componentKey: 'exhibitions-and-events',
              label: 'Exhibitions and Events',
              sortOrder: 1,
              templates: [
                {
                  templateKey: 'events-blogs-grid',
                  label: 'Exhibitions & Events Blogs Selection',
                  schema: { type: 'blogs' },
                },
              ],
              defaultConfig: {
                layoutId: 'events-blogs-grid',
                title: 'Exhibitions & Events',
                selectedBlogIds: [],
                items: [],
              },
            },
            {
              pageRouteId: eventsRouteId,
              componentKey: 'upcoming-events',
              label: 'Upcoming Events',
              sortOrder: 2,
              templates: [
                {
                  templateKey: 'upcoming-events-showcase',
                  label: 'Upcoming Events Showcase',
                  schema: { type: 'upcoming_events' },
                },
              ],
              defaultConfig: {
                layoutId: 'upcoming-events-showcase',
                kicker: 'UPCOMING EVENTS',
                title: 'NEXT EVENT',
                subtitle: 'Join us at the next exhibition',
                events: [],
              },
            },
          ]
        : []),

      // === About Us Page Components ===
      ...(aboutRouteId
        ? [
            {
              pageRouteId: aboutRouteId,
              componentKey: 'about-hero',
              label: 'About Hero',
              sortOrder: 1,
              templates: [
                {
                  templateKey: 'about-hero-banner',
                  label: 'About Hero Banner',
                  schema: { type: 'banner' },
                },
              ],
              defaultConfig: {
                layoutId: 'about-hero-banner',
                title: 'Crafting Architectural Elegance',
                subtitle: 'Precision hardware engineering that transforms glass and spatial design worldwide.',
                backgroundImage: '/Taiton/banners/about.webp',
              },
            },
            {
              pageRouteId: aboutRouteId,
              componentKey: 'brand-journey',
              label: 'Brand Journey Timeline',
              sortOrder: 2,
              templates: [
                {
                  templateKey: 'brand-journey-timeline',
                  label: 'Brand Journey Timeline',
                  schema: { type: 'timeline' },
                },
              ],
              defaultConfig: {
                layoutId: 'brand-journey-timeline',
                title: 'Our Journey',
                milestones: [
                  { year: '2010', title: 'Foundation', description: 'Established with a focus on high-precision architectural fittings.' },
                  { year: '2016', title: 'Nationwide Expansion', description: 'Extended operations across major architectural hubs in India.' },
                  { year: '2023', title: 'Global Standards', description: 'Achieved world-class certifications and next-gen product lines.' },
                ],
              },
            },
            {
              pageRouteId: aboutRouteId,
              componentKey: 'pillars-values',
              label: 'Pillars & Values',
              sortOrder: 3,
              templates: [
                {
                  templateKey: 'pillars-values-grid',
                  label: 'Pillars & Values Grid',
                  schema: { type: 'values' },
                },
              ],
              defaultConfig: {
                layoutId: 'pillars-values-grid',
                title: 'Pillars & Values',
                items: [
                  { id: 1, title: 'Precision Engineering', description: 'Crafted to micron-level tolerance for seamless durability.' },
                  { id: 2, title: 'Modern Aesthetics', description: 'Harmonious designs that blend with contemporary luxury.' },
                  { id: 3, title: 'Customer Trust', description: 'End-to-end support for architects, builders, and developers.' },
                ],
              },
            },
            {
              pageRouteId: aboutRouteId,
              componentKey: 'leadership-team',
              label: 'Leadership Team',
              sortOrder: 4,
              templates: [
                {
                  templateKey: 'leadership-team-grid',
                  label: 'Leadership Team Grid',
                  schema: { type: 'team' },
                },
              ],
              defaultConfig: {
                layoutId: 'leadership-team-grid',
                title: 'Leadership Team',
                members: [
                  { id: 1, name: 'Executive Leadership', designation: 'Managing Director', image: '/images/team/member1.webp' },
                ],
              },
            },
          ]
        : []),

      // === Blogs Page Components ===
      ...(blogsRouteId
        ? [
            {
              pageRouteId: blogsRouteId,
              componentKey: 'blogs-page-hero',
              label: 'Blogs Hero & Featured Post',
              sortOrder: 1,
              templates: [
                {
                  templateKey: 'blogs-hero-featured',
                  label: 'Blogs Banner + Featured Article',
                  schema: { type: 'blogs-hero' },
                },
              ],
              defaultConfig: {
                layoutId: 'blogs-hero-featured',
                backgroundImage: '',
                featuredBlogId: null,
                featuredBlog: null,
              },
            },
          ]
        : []),

      // === Videos Page Components ===
      ...(videosRouteId
        ? [
            {
              pageRouteId: videosRouteId,
              componentKey: 'featured-videos',
              label: 'Featured Video Spotlight',
              sortOrder: 1,
              templates: [
                {
                  templateKey: 'featured-videos-spotlight',
                  label: 'Featured Video + Right-Side Videos',
                  schema: { type: 'featured-videos', mainMax: 1, subMax: 2 },
                },
              ],
              defaultConfig: {
                layoutId: 'featured-videos-spotlight',
                title: 'FEATURED VIDEO',
                mainVideoId: null,
                mainVideo: null,
                subVideoIds: [],
                subVideos: [],
              },
            },
          ]
        : []),

      // === New Arrivals Page Component ===
      ...(newArrivalsRouteId
        ? [
            {
              pageRouteId: newArrivalsRouteId,
              componentKey: 'new-arrivals',
              label: 'New Arrivals Products',
              sortOrder: 1,
              templates: [
                {
                  templateKey: 'new-arrivals-grid',
                  label: 'New Arrivals Products Showcase',
                  schema: { type: 'products', maxItems: 50 },
                },
              ],
              defaultConfig: {
                layoutId: 'new-arrivals-grid',
                title: 'New Arrivals',
                rangeUrl: '/new-arrivals',
                selectedProductIds: [],
                items: [],
              },
            },
          ]
        : []),
    ];

    const targetOrgs = ['tait', 'taiton'];

    // 3. Process insertion for Main Database
    for (const cDef of componentDefs) {
      if (!cDef.pageRouteId) continue;

      // Check if old solutions key exists and migrate it
      if (cDef.componentKey === 'solution-application-areas') {
        const [oldSol] = await connection.query(
          `SELECT id FROM tb_ui_components WHERE page_route_id = ? AND component_key = 'solutions' LIMIT 1`,
          [cDef.pageRouteId]
        );
        if (oldSol.length > 0) {
          await connection.query(
            `UPDATE tb_ui_components SET component_key = 'solution-application-areas', label = ?, status = 'active' WHERE id = ?`,
            [cDef.label, oldSol[0].id]
          );
        }
      }

      // 3a. Ensure Component in tb_ui_components
      const [compRows] = await connection.query(
        `SELECT id FROM tb_ui_components WHERE page_route_id = ? AND component_key = ? LIMIT 1`,
        [cDef.pageRouteId, cDef.componentKey]
      );

      let componentId;
      if (compRows.length === 0) {
        const [insComp] = await connection.query(
          `INSERT INTO tb_ui_components (component_key, label, page_route_id, status) VALUES (?, ?, ?, 'active')`,
          [cDef.componentKey, cDef.label, cDef.pageRouteId]
        );
        componentId = insComp.insertId;
      } else {
        componentId = compRows[0].id;
        await connection.query(
          `UPDATE tb_ui_components SET label = ?, status = 'active' WHERE id = ?`,
          [cDef.label, componentId]
        );
      }

      // 3b. Ensure Templates in tb_ui_templates
      let firstTemplateId = null;
      for (const tDef of cDef.templates) {
        const schemaStr = JSON.stringify(tDef.schema || {});
        const [tmplRows] = await connection.query(
          `SELECT id FROM tb_ui_templates WHERE component_id = ? AND template_key = ? LIMIT 1`,
          [componentId, tDef.templateKey]
        );

        let templateId;
        if (tmplRows.length === 0) {
          const [insTmpl] = await connection.query(
            `INSERT INTO tb_ui_templates (component_id, template_key, label, schema_json, status) VALUES (?, ?, ?, ?, 'active')`,
            [componentId, tDef.templateKey, tDef.label, schemaStr]
          );
          templateId = insTmpl.insertId;
        } else {
          templateId = tmplRows[0].id;
          await connection.query(
            `UPDATE tb_ui_templates SET label = ?, schema_json = ?, status = 'active' WHERE id = ?`,
            [tDef.label, schemaStr, templateId]
          );
        }

        if (!firstTemplateId) firstTemplateId = templateId;
      }

      // 3c & 3d. Ensure tb_ui_page_components and tb_ui_component_content for each target tenant
      for (const org of targetOrgs) {
        const [pcRows] = await connection.query(
          `SELECT id, active_template_id FROM tb_ui_page_components WHERE org_code = ? AND page_route_id = ? AND component_id = ? LIMIT 1`,
          [org, cDef.pageRouteId, componentId]
        );

        let pageComponentId;
        if (pcRows.length === 0) {
          const [insPc] = await connection.query(
            `INSERT INTO tb_ui_page_components (org_code, page_route_id, component_id, active_template_id, sort_order, status, content_version)
             VALUES (?, ?, ?, ?, ?, 'live', 1)`,
            [org, cDef.pageRouteId, componentId, firstTemplateId, cDef.sortOrder || 0]
          );
          pageComponentId = insPc.insertId;
        } else {
          pageComponentId = pcRows[0].id;
          await connection.query(
            `UPDATE tb_ui_page_components SET active_template_id = ?, sort_order = ?, status = 'live' WHERE id = ?`,
            [firstTemplateId, cDef.sortOrder || 0, pageComponentId]
          );
        }

        // Ensure tb_ui_component_content if no live content exists or if forceOverwrite is requested
        const [contentRows] = await connection.query(
          `SELECT id FROM tb_ui_component_content WHERE page_component_id = ? AND status = 'live' LIMIT 1`,
          [pageComponentId]
        );

        const defaultJsonStr = JSON.stringify(cDef.defaultConfig);
        if (contentRows.length === 0) {
          await connection.query(
            `INSERT INTO tb_ui_component_content (org_code, page_component_id, template_id, content_json, content_version, status)
             VALUES (?, ?, ?, ?, 1, 'live')`,
            [org, pageComponentId, firstTemplateId, defaultJsonStr]
          );
        } else if (options && options.forceOverwrite) {
          await connection.query(
            `UPDATE tb_ui_component_content SET content_json = ?, template_id = ?, status = 'live', content_version = content_version + 1 WHERE id = ?`,
            [defaultJsonStr, firstTemplateId, contentRows[0].id]
          );
          // Also overwrite draft content so editor immediately loads fresh defaults
          await connection.query(
            `UPDATE tb_ui_component_content SET content_json = ?, template_id = ? WHERE page_component_id = ? AND status = 'draft'`,
            [defaultJsonStr, firstTemplateId, pageComponentId]
          );
        }
      }
    }

    // 4. Also mirror/sync components, templates, and page components to prodPool (if connected)
    if (prodPool) {
      try {
        const [allComps] = await connection.query(`SELECT * FROM tb_ui_components WHERE status = 'active'`);
        for (const c of allComps) {
          await prodPool.query(
            `INSERT INTO tb_ui_components (id, component_key, label, page_route_id, status, synced_at)
             VALUES (?, ?, ?, ?, ?, NOW())
             ON DUPLICATE KEY UPDATE component_key = VALUES(component_key), label = VALUES(label), page_route_id = VALUES(page_route_id), status = VALUES(status), synced_at = NOW()`,
            [c.id, c.component_key, c.label, c.page_route_id, c.status]
          );
        }

        const [allTmpls] = await connection.query(`SELECT * FROM tb_ui_templates WHERE status = 'active'`);
        for (const t of allTmpls) {
          let tmplSchemaStr = '{}';
          try {
            if (typeof t.schema_json === 'string') {
              JSON.parse(t.schema_json); // verify valid json
              tmplSchemaStr = t.schema_json;
            } else if (typeof t.schema_json === 'object' && t.schema_json !== null) {
              tmplSchemaStr = JSON.stringify(t.schema_json);
            }
          } catch {
            tmplSchemaStr = '{}';
          }

          await prodPool.query(
            `INSERT INTO tb_ui_templates (id, component_id, template_key, label, schema_json, status, synced_at)
             VALUES (?, ?, ?, ?, ?, ?, NOW())
             ON DUPLICATE KEY UPDATE component_id = VALUES(component_id), template_key = VALUES(template_key), label = VALUES(label), schema_json = VALUES(schema_json), status = VALUES(status), synced_at = NOW()`,
            [t.id, t.component_id, t.template_key, t.label, tmplSchemaStr, t.status]
          );
        }

        const [allPcs] = await connection.query(`SELECT * FROM tb_ui_page_components`);
        for (const pc of allPcs) {
          await prodPool.query(
            `INSERT INTO tb_ui_page_components (id, org_code, page_route_id, component_id, active_template_id, sort_order, status, content_version, synced_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())
             ON DUPLICATE KEY UPDATE active_template_id = VALUES(active_template_id), sort_order = VALUES(sort_order), status = VALUES(status), synced_at = NOW()`,
            [pc.id, pc.org_code, pc.page_route_id, pc.component_id, pc.active_template_id, pc.sort_order, pc.status, pc.content_version]
          );
        }

        const [allContents] = await connection.query(`SELECT * FROM tb_ui_component_content WHERE status = 'live'`);
        for (const cnt of allContents) {
          let cntJsonStr = '{}';
          try {
            if (typeof cnt.content_json === 'string') {
              JSON.parse(cnt.content_json);
              cntJsonStr = cnt.content_json;
            } else if (typeof cnt.content_json === 'object' && cnt.content_json !== null) {
              cntJsonStr = JSON.stringify(cnt.content_json);
            }
          } catch {
            cntJsonStr = '{}';
          }

          await prodPool.query(
            `INSERT INTO tb_ui_component_content (id, org_code, page_component_id, template_id, content_json, content_version, status, synced_at)
             VALUES (?, ?, ?, ?, ?, ?, 'live', NOW())
             ON DUPLICATE KEY UPDATE template_id = VALUES(template_id), content_json = VALUES(content_json), status = 'live', synced_at = NOW()`,
            [cnt.id, cnt.org_code, cnt.page_component_id, cnt.template_id, cntJsonStr, cnt.content_version]
          );
        }
      } catch (prodSyncErr) {
        console.warn('[seedUiLayouts] Notice - could not mirror to prodPool:', prodSyncErr.message);
      }
    }

    console.log('[seedUiLayouts] UI Layout routes, components, and templates seeded successfully for all pages.');
  } catch (err) {
    console.error('[seedUiLayouts] Error:', err.message);
    throw err;
  }
}

module.exports = { seedUiLayouts };
