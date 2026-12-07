const { pool, testConnection } = require('./connection');

const ORG_CODE = 'tait';
const MAKER_ID = 4;
const MAKER_NAME = 'Rakes';
const TARGET_STATUS = 'ready_to_live';

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '');
}

async function seedCategoriesHierarchy() {
  const roots = [
    {
      category: 'Glass Hardware',
      slug: 'glass-hardware',
      description: 'Precision engineered architectural glass fittings, clamps, and patch assemblies for frameless doors.',
      img: '/uploads/cat_glass_hardware.jpg',
      subs: [
        {
          category: 'Patch Fittings',
          slug: 'patch-fittings',
          description: 'Heavy-duty top, bottom, and hydraulic patch fittings for toughened glass doors.',
          img: '/uploads/prod_heavy_duty_hinge.jpg',
          s2c: [
            { category: 'Top & Bottom Patch Fittings', slug: 'top-bottom-patch-fittings' },
            { category: 'Hydraulic Patch Sets', slug: 'hydraulic-patch-sets' },
            { category: 'L-Shaped Corner Overpanels', slug: 'l-shaped-corner-overpanels' },
          ],
        },
        {
          category: '90 Degree Glass Hinges',
          slug: '90-degree-glass-hinges',
          description: 'Dual-action glass-to-glass and wall-to-glass hinges engineered for effortless smooth swing.',
          img: '/uploads/cat_90_degree_hinges.jpg',
          s2c: [
            { category: '90 Degree Dual-Action Hinges', slug: '90-degree-dual-action-hinges' },
            { category: '180 Degree Inline Glass Clamps', slug: '180-degree-inline-glass-clamps' },
          ],
        },
      ],
    },
    {
      category: 'Shower Hardware Systems',
      slug: 'shower-hardware-systems',
      description: 'Water-resistant SS 304 and solid brass fittings crafted for luxury frameless shower cubicles.',
      img: '/uploads/cat_shower_hinges.jpg',
      subs: [
        {
          category: 'Wall-to-Glass Shower Hinges',
          slug: 'wall-to-glass-shower-hinges',
          description: 'Self-centering bevel and square-edge shower hinges with silicone gaskets.',
          img: '/uploads/prod_installed_shower.jpg',
          s2c: [
            { category: 'Heavy Bevel Shower Hinges', slug: 'heavy-bevel-shower-hinges' },
            { category: 'Frameless Pivot Clamps', slug: 'frameless-pivot-clamps' },
          ],
        },
        {
          category: 'Shower Sliding Kits',
          slug: 'shower-sliding-kits',
          description: 'Compact corrosion-proof rollers and towel bar kits for wet bath enclosures.',
          img: '/uploads/cat_sliding_systems.jpg',
          s2c: [
            { category: 'Frameless Glass Shower Sliders', slug: 'frameless-glass-shower-sliders' },
          ],
        },
      ],
    },
    {
      category: 'Sliding & Folding Systems',
      slug: 'sliding-and-folding-systems',
      description: 'Whisper-quiet architectural sliding door tracks with integrated dual soft-close dampers.',
      img: '/uploads/cat_sliding_systems.jpg',
      subs: [
        {
          category: 'Soft-Close Sliding Doors',
          slug: 'soft-close-sliding-doors',
          description: 'Single and double soft-closing rollers rated up to 150 kg door weight.',
          img: '/uploads/prod_sliding_installed.jpg',
          s2c: [
            { category: 'Concealed Aluminum Track Sliders', slug: 'concealed-aluminum-track-sliders' },
            { category: 'Heavy 150kg Pocket Rollers', slug: 'heavy-150kg-pocket-rollers' },
          ],
        },
        {
          category: 'Telescopic & Synchro Sliders',
          slug: 'telescopic-and-synchro-sliders',
          description: 'Simultaneous synchronized bi-parting and 3-panel telescopic glass door kits.',
          img: '/uploads/prod_sliding_installed.jpg',
          s2c: [
            { category: 'Dual-Sided Synchro Belt Systems', slug: 'dual-sided-synchro-belt-systems' },
            { category: 'Telescopic 3-Panel Synchronizers', slug: 'telescopic-3-panel-synchronizers' },
          ],
        },
      ],
    },
    {
      category: 'Door Control Systems',
      slug: 'door-control-systems',
      description: 'EN 1154 tested floor springs and hydraulic cam-action overhead door closers.',
      img: '/uploads/cat_door_controls.jpg',
      subs: [
        {
          category: 'Heavy-Duty Floor Springs',
          slug: 'heavy-duty-floor-springs',
          description: 'Concealed hydraulic floor springs with dual speed valve control and hold-open options.',
          img: '/uploads/prod_floor_spring.jpg',
          s2c: [
            { category: 'EN-3 Commercial Floor Springs', slug: 'en-3-commercial-floor-springs' },
            { category: 'EN-4 Heavy Architectural Springs', slug: 'en-4-heavy-architectural-springs' },
          ],
        },
        {
          category: 'Overhead Hydraulic Closers',
          slug: 'overhead-hydraulic-closers',
          description: 'Rack-and-pinion and slim cam-action closers for wood, aluminum, and fire-rated doors.',
          img: '/uploads/cat_door_controls.jpg',
          s2c: [
            { category: 'CAM-Action Overhead Closers', slug: 'cam-action-overhead-closers' },
          ],
        },
      ],
    },
    {
      category: 'Spider & Canopy Glazing',
      slug: 'spider-and-canopy-glazing',
      description: 'Precision cast SS 316 point-fixed glazing spiders, routels, and canopy tension hardware.',
      img: '/uploads/prod_spider_facade.jpg',
      subs: [
        {
          category: '1-Way to 4-Way Spider Fittings',
          slug: '1-way-to-4-way-spider-fittings',
          description: 'Structural curtain wall spider castings with articulated swivel routels.',
          img: '/uploads/prod_spider_facade.jpg',
          s2c: [
            { category: '220mm SS 316 Spider Castings', slug: '220mm-ss-316-spider-castings' },
          ],
        },
        {
          category: 'Canopy Tension Rods & Fin Fittings',
          slug: 'canopy-tension-rods',
          description: 'High-tensile tie rods and wall clevis brackets for architectural entrance canopies.',
          img: '/uploads/prod_dimension_spec.jpg',
          s2c: [
            { category: 'Articulated Tie Rod Assemblies', slug: 'articulated-tie-rod-assemblies' },
          ],
        },
      ],
    },
    {
      category: 'Glass Pull Handles & Locks',
      slug: 'glass-pull-handles-and-locks',
      description: 'Ergonomic SS 304 architectural pull handles, patch locks, and minimalist deadbolts.',
      img: '/uploads/prod_pull_handle.jpg',
      subs: [
        {
          category: 'Designer SS Pull Handles',
          slug: 'designer-ss-pull-handles',
          description: 'Back-to-back H-type, D-type, and offset pulls in 7 architectural PVD finishes.',
          img: '/uploads/prod_pull_handle.jpg',
          s2c: [
            { category: 'Tubular H-Type Pull Handles', slug: 'tubular-h-type-pull-handles' },
          ],
        },
        {
          category: 'Glass Patch & Magnetic Locks',
          slug: 'glass-patch-and-magnetic-locks',
          description: 'Keyed Euro-profile patch locks and silent magnetic latch assemblies.',
          img: '/uploads/cat_glass_hardware.jpg',
          s2c: [
            { category: 'Glass Door Thumb-Turn Deadbolts', slug: 'glass-door-thumb-turn-deadbolts' },
          ],
        },
      ],
    },
  ];

  const catMap = {};
  const scMap = {};
  const s2cMap = {};
  let sortCounter = 1;

  async function upsertCategoryRow({ type, parentId, category, slug, description, img, bannerImg }) {
    const [existing] = await pool.query(
      `SELECT id FROM tb_pdt_categories WHERE org_code = ? AND url_slug = ? AND status != 'deleted' LIMIT 1`,
      [ORG_CODE, slug]
    );
    if (existing.length > 0) {
      return existing[0].id;
    }
    const [res] = await pool.query(
      `INSERT INTO tb_pdt_categories
        (org_code, type, parent_id, category, description, img, banner_img, url_slug, sort_order, status, view, content_version)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'view', 1)`,
      [ORG_CODE, type, parentId, category, description || category, img, bannerImg || img, slug, sortCounter++, TARGET_STATUS]
    );
    return res.insertId;
  }

  for (const r of roots) {
    const rootId = await upsertCategoryRow({
      type: 'cat',
      parentId: 0,
      category: r.category,
      slug: r.slug,
      description: r.description,
      img: r.img,
    });
    catMap[r.slug] = rootId;

    for (const sc of r.subs) {
      const scId = await upsertCategoryRow({
        type: 'sc',
        parentId: rootId,
        category: sc.category,
        slug: sc.slug,
        description: sc.description,
        img: sc.img,
      });
      scMap[sc.slug] = scId;

      for (const s2 of sc.s2c) {
        const s2Id = await upsertCategoryRow({
          type: 's2c',
          parentId: scId,
          category: s2.category,
          slug: s2.slug,
          description: `${s2.category} engineered for commercial and luxury residential glass installations.`,
          img: sc.img,
        });
        s2cMap[s2.slug] = s2Id;
      }
    }
  }

  return { catMap, scMap, s2cMap };
}

async function seedProductsAndVariants({ s2cMap, scMap }) {
  const productSeeds = [
    {
      pdt_code: 'TT-PF-101',
      product: 'Heavy Duty Top Patch Fitting',
      parentSlug: 'top-bottom-patch-fittings',
      primary_img: '/uploads/prod_heavy_duty_hinge.jpg',
      gallery: ['/uploads/prod_heavy_duty_hinge.jpg', '/uploads/prod_heavy_duty_hinge_side.jpg', '/uploads/prod_dimension_spec.jpg'],
      brand: 'Taiton Core',
      default_colour: 'Satin Stainless Steel',
      colours: ['Satin Stainless Steel', 'Matte Black', 'Polished Chrome'],
      price: 2450,
      desc: 'Precision-cast SS 304 top patch fitting with replaceable pivot bush for frameless tempered glass doors (10mm–12mm).',
      specs: [
        { key: 'Material Grade', value: 'AISI 304 Stainless Steel Core' },
        { key: 'Glass Thickness', value: '10mm – 12mm Toughened Glass' },
        { key: 'Max Door Weight', value: '120 kg' },
        { key: 'Max Door Width', value: '1100 mm' },
        { key: 'Warranty', value: '5 Years' },
      ],
      features: [
        'Solid cast aluminum internal chassis with brushed SS 304 clip-on cover plates',
        'Anti-slip neoprene gaskets prevent direct metal-to-glass contact',
        'Non-handed reversible installation for left or right opening doors',
      ],
      variants: [
        { suffix: 'SSS', name: 'Satin Stainless Steel (SSS)', colour: 'Satin Stainless Steel', price: 2450, discount: 10, img: '/uploads/var_satin_nickel.jpg' },
        { suffix: 'MB', name: 'Matte Black PVD (MB)', colour: 'Matte Black', price: 2790, discount: 5, img: '/uploads/var_matte_black.jpg' },
        { suffix: 'PSS', name: 'Polished Stainless Steel (PSS)', colour: 'Polished Chrome', price: 2650, discount: 8, img: '/uploads/var_polished_chrome.jpg' },
      ],
    },
    {
      pdt_code: 'TT-PF-102',
      product: 'Bottom Patch Fitting with Pivot Insert',
      parentSlug: 'top-bottom-patch-fittings',
      primary_img: '/uploads/prod_heavy_duty_hinge_side.jpg',
      gallery: ['/uploads/prod_heavy_duty_hinge_side.jpg', '/uploads/prod_dimension_spec.jpg'],
      brand: 'Taiton Core',
      default_colour: 'Satin Stainless Steel',
      colours: ['Satin Stainless Steel', 'Matte Black', 'Brushed Gold'],
      price: 2650,
      desc: 'Universal bottom patch compatible with European standard flat-taper floor spring spindles.',
      specs: [
        { key: 'Material Grade', value: 'SS 304 + Brass Insert' },
        { key: 'Spindle Compatibility', value: 'EN Standard Flat Taper' },
        { key: 'Max Door Weight', value: '120 kg' },
      ],
      features: [
        'Precision CNC-machined insert for zero play',
        'Allen-locked clamping bolts resist shear slip',
      ],
      variants: [
        { suffix: 'SSS', name: 'Satin Stainless Steel', colour: 'Satin Stainless Steel', price: 2650, discount: 5, img: '/uploads/var_satin_nickel.jpg' },
        { suffix: 'BG', name: 'Brushed Gold PVD', colour: 'Brushed Gold', price: 3150, discount: 10, img: '/uploads/var_brushed_gold.jpg' },
      ],
    },
    {
      pdt_code: 'TT-HPF-201',
      product: 'Hydraulic Patch Fitting Set (No Floor Digging)',
      parentSlug: 'hydraulic-patch-sets',
      primary_img: '/uploads/cat_glass_hardware.jpg',
      gallery: ['/uploads/cat_glass_hardware.jpg', '/uploads/prod_dimension_spec.jpg'],
      brand: 'Taiton Luxe',
      default_colour: 'Matte Black',
      colours: ['Matte Black', 'Satin Stainless Steel', 'Gunmetal'],
      price: 9800,
      desc: 'Surface-mounted hydraulic closer concealed directly inside the bottom patch housing — zero floor cutting required.',
      specs: [
        { key: 'Cycle Tested', value: '500,000+ Open/Close Cycles' },
        { key: 'Hold Open Angle', value: '90° Both Directions' },
        { key: 'Dual Speed Valves', value: 'Latch & Sweep Independent' },
      ],
      features: [
        'Ideal for post-tiling retrofits and marble flooring',
        'Thermal-compensated hydraulic fluid operates cleanly from -15°C to 50°C',
      ],
      variants: [
        { suffix: 'MB', name: 'Matte Black PVD', colour: 'Matte Black', price: 9800, discount: 12, img: '/uploads/var_matte_black.jpg' },
        { suffix: 'SSS', name: 'Satin Stainless Steel', colour: 'Satin Stainless Steel', price: 9200, discount: 10, img: '/uploads/var_satin_nickel.jpg' },
        { suffix: 'GM', name: 'Gunmetal Grey PVD', colour: 'Gunmetal', price: 10200, discount: 8, img: '/uploads/var_gunmetal.jpg' },
      ],
    },
    {
      pdt_code: 'TT-LPF-104',
      product: 'L-Shaped Corner Overpanel Patch Fitting',
      parentSlug: 'l-shaped-corner-overpanels',
      primary_img: '/uploads/prod_dimension_spec.jpg',
      gallery: ['/uploads/prod_dimension_spec.jpg', '/uploads/cat_glass_hardware.jpg'],
      brand: 'Taiton Core',
      default_colour: 'Satin Stainless Steel',
      colours: ['Satin Stainless Steel', 'Polished Chrome'],
      price: 3450,
      desc: 'Three-point L-patch linking top transom glass, fixed side panel, and pivoting glass door wing.',
      specs: [
        { key: 'Glass Thickness', value: '10mm – 12mm' },
        { key: 'Pivot Pin Material', value: 'Hardened SS 304' },
      ],
      features: ['Integrated brass collar bushing', 'Flush hairline cover cap'],
      variants: [
        { suffix: 'SSS', name: 'Satin Stainless Steel', colour: 'Satin Stainless Steel', price: 3450, discount: 0, img: '/uploads/var_satin_nickel.jpg' },
        { suffix: 'PSS', name: 'Polished Stainless Steel', colour: 'Polished Chrome', price: 3650, discount: 5, img: '/uploads/var_polished_chrome.jpg' },
      ],
    },
    {
      pdt_code: 'TT-GH-90',
      product: '90° Glass-to-Glass Heavy Swing Hinge',
      parentSlug: '90-degree-dual-action-hinges',
      primary_img: '/uploads/cat_90_degree_hinges.jpg',
      gallery: ['/uploads/cat_90_degree_hinges.jpg', '/uploads/prod_installed_shower.jpg'],
      brand: 'Taiton Core',
      default_colour: 'Polished Chrome',
      colours: ['Polished Chrome', 'Matte Black', 'Brushed Gold'],
      price: 3250,
      desc: 'Solid forged brass 90-degree glass-to-glass hinge with dual torsion spring self-closing from 25 degrees.',
      specs: [
        { key: 'Load Capacity', value: '50 kg per pair' },
        { key: 'Closing Angle', value: 'Self-centering at 0°' },
      ],
      features: ['Zero-leak beveled gasket geometry', 'Multi-layer PVD electroplating'],
      variants: [
        { suffix: 'PSS', name: 'Polished Chrome', colour: 'Polished Chrome', price: 3250, discount: 10, img: '/uploads/var_polished_chrome.jpg' },
        { suffix: 'MB', name: 'Matte Black', colour: 'Matte Black', price: 3600, discount: 10, img: '/uploads/var_matte_black.jpg' },
        { suffix: 'BG', name: 'Brushed Gold', colour: 'Brushed Gold', price: 3890, discount: 5, img: '/uploads/var_brushed_gold.jpg' },
      ],
    },
    {
      pdt_code: 'TT-GC-180',
      product: '180° Inline Glass-to-Glass Stabilizer Clamp',
      parentSlug: '180-degree-inline-glass-clamps',
      primary_img: '/uploads/prod_heavy_duty_hinge.jpg',
      gallery: ['/uploads/prod_heavy_duty_hinge.jpg'],
      brand: 'Trillions',
      default_colour: 'Satin Stainless Steel',
      colours: ['Satin Stainless Steel', 'Antique Bronze'],
      price: 1680,
      desc: 'Inline rigid glass panel connector ensuring flush alignment across modular office partitions.',
      specs: [
        { key: 'Material', value: 'Solid Forged Brass' },
        { key: 'Glass Thickness', value: '10mm – 12mm' },
      ],
      features: ['Flush hex countersunk fasteners', 'Micro-adjustment alignment shims included'],
      variants: [
        { suffix: 'SSS', name: 'Satin Nickel', colour: 'Satin Stainless Steel', price: 1680, discount: 0, img: '/uploads/var_satin_nickel.jpg' },
        { suffix: 'AB', name: 'Antique Bronze', colour: 'Antique Bronze', price: 1950, discount: 5, img: '/uploads/var_antique_bronze.jpg' },
      ],
    },
    {
      pdt_code: 'TT-SH-301',
      product: 'Bevel Edge Wall-to-Glass Shower Hinge',
      parentSlug: 'heavy-bevel-shower-hinges',
      primary_img: '/uploads/cat_shower_hinges.jpg',
      gallery: ['/uploads/cat_shower_hinges.jpg', '/uploads/prod_installed_shower.jpg'],
      brand: 'Taiton Luxe',
      default_colour: 'Rose Gold',
      colours: ['Rose Gold', 'Polished Chrome', 'Matte Black'],
      price: 2950,
      desc: 'Classic chamfered profile wall-mount shower hinge tested for 48-hour salt spray corrosion resistance.',
      specs: [
        { key: 'Salt Spray Rating', value: '96 Hours ASTM B117' },
        { key: 'Glass Thickness', value: '8mm – 12mm' },
      ],
      features: ['Stainless steel internal reversible springs', 'Silicone water-seal washers'],
      variants: [
        { suffix: 'RG', name: 'Rose Gold PVD', colour: 'Rose Gold', price: 2950, discount: 8, img: '/uploads/var_rose_gold.jpg' },
        { suffix: 'PSS', name: 'Mirror Chrome', colour: 'Polished Chrome', price: 2650, discount: 8, img: '/uploads/var_polished_chrome.jpg' },
        { suffix: 'MB', name: 'Matte Black', colour: 'Matte Black', price: 2850, discount: 8, img: '/uploads/var_matte_black.jpg' },
      ],
    },
    {
      pdt_code: 'TT-SH-302',
      product: 'Square Offset Pivot Shower Hinge',
      parentSlug: 'frameless-pivot-clamps',
      primary_img: '/uploads/prod_installed_shower.jpg',
      gallery: ['/uploads/prod_installed_shower.jpg'],
      brand: 'Taiton Luxe',
      default_colour: 'Brushed Gold',
      colours: ['Brushed Gold', 'Gunmetal'],
      price: 3850,
      desc: 'Top-and-bottom floor/header pivot hinge supporting extra-tall frameless glass shower enclosures.',
      specs: [
        { key: 'Max Door Weight', value: '60 kg per pair' },
        { key: 'Pivot Offset', value: '36mm Backset' },
      ],
      features: ['Minimized wall drilling footprint', 'Hardened stainless thrust bearing'],
      variants: [
        { suffix: 'BG', name: 'Brushed Gold', colour: 'Brushed Gold', price: 3850, discount: 10, img: '/uploads/var_brushed_gold.jpg' },
        { suffix: 'GM', name: 'Gunmetal Grey', colour: 'Gunmetal', price: 3750, discount: 10, img: '/uploads/var_gunmetal.jpg' },
      ],
    },
    {
      pdt_code: 'TT-SS-401',
      product: 'Nano Bar Sliding Shower Enclosure Kit',
      parentSlug: 'frameless-glass-shower-sliders',
      primary_img: '/uploads/cat_sliding_systems.jpg',
      gallery: ['/uploads/cat_sliding_systems.jpg', '/uploads/prod_installed_shower.jpg'],
      brand: 'Taiton Luxe',
      default_colour: 'Matte Black',
      colours: ['Matte Black', 'Polished Chrome'],
      price: 16500,
      desc: 'Minimal round tubular SS 304 track system with exposed ball-bearing wheels and anti-jump stoppers.',
      specs: [
        { key: 'Track Length', value: '2000mm Cuttable Bar' },
        { key: 'Material', value: 'SS 304 Precision Rod' },
      ],
      features: ['Whisper-quiet POM Delrin roller tyres', 'Includes floor guide & splash seals'],
      variants: [
        { suffix: 'MB', name: 'Matte Black Complete Kit', colour: 'Matte Black', price: 16500, discount: 10, img: '/uploads/var_matte_black.jpg' },
        { suffix: 'PSS', name: 'Polished Stainless Steel Kit', colour: 'Polished Chrome', price: 15800, discount: 10, img: '/uploads/var_polished_chrome.jpg' },
      ],
    },
    {
      pdt_code: 'TT-SL-501',
      product: 'Concealed Track Dual Soft-Close Glass Slider',
      parentSlug: 'concealed-aluminum-track-sliders',
      primary_img: '/uploads/prod_sliding_installed.jpg',
      gallery: ['/uploads/prod_sliding_installed.jpg', '/uploads/cat_sliding_systems.jpg'],
      brand: 'Taiton Core',
      default_colour: 'Satin Anodized',
      colours: ['Satin Anodized', 'Matte Black'],
      price: 14800,
      desc: 'Ceiling-recessed or wall-mounted architectural sliding track system with gentle soft close & soft open dampers.',
      specs: [
        { key: 'Door Weight Capacity', value: 'Up to 100 kg' },
        { key: 'Glass Clamp Mode', value: 'Non-drill Friction Clamp' },
      ],
      features: ['No glass holes needed thanks to serrated rubber vise clamps', 'Tested to 100,000 smooth cycles'],
      variants: [
        { suffix: 'ANO', name: 'Clear Anodized 2.4m', colour: 'Satin Anodized', price: 14800, discount: 12, img: '/uploads/var_satin_nickel.jpg' },
        { suffix: 'MB', name: 'Matte Black 2.4m', colour: 'Matte Black', price: 15900, discount: 10, img: '/uploads/var_matte_black.jpg' },
      ],
    },
    {
      pdt_code: 'TT-SL-505',
      product: 'Heavy 150kg Pocket & Partition Roller Set',
      parentSlug: 'heavy-150kg-pocket-rollers',
      primary_img: '/uploads/cat_sliding_systems.jpg',
      gallery: ['/uploads/cat_sliding_systems.jpg'],
      brand: 'Taiton Core',
      default_colour: 'Satin Anodized',
      colours: ['Satin Anodized'],
      price: 18900,
      desc: 'Twin four-wheel heavy tandem bogie rollers for oversized acoustic glass and solid timber partition doors.',
      specs: [
        { key: 'Max Leaf Weight', value: '150 kg' },
        { key: 'Bearing Type', value: 'Sealed Deep-Groove' },
      ],
      features: ['Height adjustment ±6mm post hanging', 'Extruded T6063 heavy aluminum rail'],
      variants: [
        { suffix: '3M', name: '3.0m Commercial Track Set', colour: 'Satin Anodized', price: 18900, discount: 8, img: '/uploads/var_satin_nickel.jpg' },
        { suffix: '4M', name: '4.0m Grand Span Set', colour: 'Satin Anodized', price: 22400, discount: 8, img: '/uploads/var_gunmetal.jpg' },
      ],
    },
    {
      pdt_code: 'TT-SYN-601',
      product: 'Bi-Parting Synchro Simultaneous Sliding System',
      parentSlug: 'dual-sided-synchro-belt-systems',
      primary_img: '/uploads/prod_sliding_installed.jpg',
      gallery: ['/uploads/prod_sliding_installed.jpg'],
      brand: 'Taiton Luxe',
      default_colour: 'Matte Black',
      colours: ['Matte Black', 'Gunmetal'],
      price: 26500,
      desc: 'Reinforced toothed-belt synchro drive opens both double doors smoothly when pulling only one handle.',
      specs: [
        { key: 'Drive System', value: 'Steel-Corded Synchronous Belt' },
        { key: 'Max Weight / Wing', value: '80 kg x 2 Doors' },
      ],
      features: ['Center-meeting cushioned magnetic seal option', 'Zero floor track obstruction'],
      variants: [
        { suffix: 'MB', name: 'Matte Black Synchro Kit', colour: 'Matte Black', price: 26500, discount: 10, img: '/uploads/var_matte_black.jpg' },
        { suffix: 'GM', name: 'Gunmetal Grey Kit', colour: 'Gunmetal', price: 27900, discount: 10, img: '/uploads/var_gunmetal.jpg' },
      ],
    },
    {
      pdt_code: 'TT-TEL-604',
      product: '3-Panel Telescopic Synchronized Sliding Kit',
      parentSlug: 'telescopic-3-panel-synchronizers',
      primary_img: '/uploads/prod_sliding_installed.jpg',
      gallery: ['/uploads/prod_sliding_installed.jpg'],
      brand: 'Taiton Luxe',
      default_colour: 'Satin Anodized',
      colours: ['Satin Anodized', 'Matte Black'],
      price: 34500,
      desc: 'Three cascading parallel glass panels maximize clear opening width in modern banquet halls and boardrooms.',
      specs: [
        { key: 'Panel Capacity', value: '3 x 80 kg Doors' },
        { key: 'Clear Opening Ratio', value: '66% Span Clear' },
      ],
      features: ['Integrated triple track fascia', 'Quiet Kevlar guide pulleys'],
      variants: [
        { suffix: 'ANO', name: 'Silver Anodized 3.6m', colour: 'Satin Anodized', price: 34500, discount: 5, img: '/uploads/var_satin_nickel.jpg' },
        { suffix: 'MB', name: 'Matte Black 3.6m', colour: 'Matte Black', price: 36800, discount: 5, img: '/uploads/var_matte_black.jpg' },
      ],
    },
    {
      pdt_code: 'TT-FS-84',
      product: 'Heavy Duty Floor Spring EN-3 (120kg)',
      parentSlug: 'en-3-commercial-floor-springs',
      primary_img: '/uploads/prod_floor_spring.jpg',
      gallery: ['/uploads/prod_floor_spring.jpg', '/uploads/cat_door_controls.jpg', '/uploads/prod_dimension_spec.jpg'],
      brand: 'Taiton Core',
      default_colour: 'Satin Stainless Steel',
      colours: ['Satin Stainless Steel', 'Matte Black', 'Polished Chrome'],
      price: 8900,
      desc: 'Commercial-grade double-action concealed floor spring certified to EN 1154 Size 3 with dual closing valves.',
      specs: [
        { key: 'EN Rating', value: 'EN 1154 Power Size 3' },
        { key: 'Closing Force', value: '20 Nm Standard' },
        { key: 'Endurance Test', value: '500,000 Cycles' },
        { key: 'Cement Box Adjustment', value: 'X: 6mm | Y: 6mm | Z: 4mm' },
      ],
      features: [
        'Independent sweep (130°–20°) and latch (20°–0°) hydraulic valves',
        'Includes 1.5mm heavy stainless top cover plate',
      ],
      variants: [
        { suffix: 'SSS', name: 'Brushed Steel Cover EN-3', colour: 'Satin Stainless Steel', price: 8900, discount: 15, img: '/uploads/var_satin_nickel.jpg' },
        { suffix: 'MB', name: 'Matte Black Cover EN-3', colour: 'Matte Black', price: 9400, discount: 10, img: '/uploads/var_matte_black.jpg' },
      ],
    },
    {
      pdt_code: 'TT-FS-150',
      product: 'Ultra Heavy Architectural Floor Spring EN-4 (180kg)',
      parentSlug: 'en-4-heavy-architectural-springs',
      primary_img: '/uploads/cat_door_controls.jpg',
      gallery: ['/uploads/cat_door_controls.jpg', '/uploads/prod_floor_spring.jpg'],
      brand: 'Taiton Core',
      default_colour: 'Satin Stainless Steel',
      colours: ['Satin Stainless Steel', 'Brushed Gold'],
      price: 12900,
      desc: 'High-torque dual piston hydraulic floor spring designed for tall double-height showroom and hotel lobby doors.',
      specs: [
        { key: 'EN Rating', value: 'EN 1154 Power Size 4' },
        { key: 'Max Door Weight', value: '180 kg' },
      ],
      features: ['Mechanical backcheck prevents wall impact', 'Non-hold open fire-door compliant variant available'],
      variants: [
        { suffix: 'NHO', name: 'Non Hold Open EN-4', colour: 'Satin Stainless Steel', price: 12900, discount: 10, img: '/uploads/var_satin_nickel.jpg' },
        { suffix: 'HO90', name: 'Hold Open 90° EN-4', colour: 'Brushed Gold', price: 13600, discount: 10, img: '/uploads/var_brushed_gold.jpg' },
      ],
    },
    {
      pdt_code: 'TT-DC-680',
      product: 'Slide-Arm CAM Action Overhead Door Closer',
      parentSlug: 'cam-action-overhead-closers',
      primary_img: '/uploads/cat_door_controls.jpg',
      gallery: ['/uploads/cat_door_controls.jpg'],
      brand: 'Taiton Luxe',
      default_colour: 'Silver Anodized',
      colours: ['Silver Anodized', 'Matte Black'],
      price: 7450,
      desc: 'Low opening-effort heart-shaped CAM closer with sleek concealed slide-channel track arm.',
      specs: [
        { key: 'Power Adjustment', value: 'EN 2–5 Adjustable Spring' },
        { key: 'Fire Certification', value: '2-Hour Fire Rated Compatible' },
      ],
      features: ['Wheelchair & barrier-free easy push resistance', 'Anti-tamper pressure relief valve'],
      variants: [
        { suffix: 'SIL', name: 'Anodized Silver Slide Closer', colour: 'Silver Anodized', price: 7450, discount: 10, img: '/uploads/var_satin_nickel.jpg' },
        { suffix: 'MB', name: 'Matte Black Slide Closer', colour: 'Matte Black', price: 8100, discount: 10, img: '/uploads/var_matte_black.jpg' },
      ],
    },
    {
      pdt_code: 'TT-SP-4220',
      product: '4-Way Heavy Facade Spider Fitting (220mm)',
      parentSlug: '220mm-ss-316-spider-castings',
      primary_img: '/uploads/prod_spider_facade.jpg',
      gallery: ['/uploads/prod_spider_facade.jpg', '/uploads/prod_dimension_spec.jpg'],
      brand: 'Trillions',
      default_colour: 'Satin Stainless Steel',
      colours: ['Satin Stainless Steel', 'Polished Chrome'],
      price: 6850,
      desc: 'Marine-grade SS 316 four-arm structural point-fixing spider with swivel countersunk routels.',
      specs: [
        { key: 'Alloy Grade', value: 'Investment Cast CF8M / SS 316' },
        { key: 'Hole Center Span', value: '220mm x 220mm' },
      ],
      features: ['Electropolished marine coastal finish option', 'Certified load rating 4.5 kN per arm'],
      variants: [
        { suffix: 'SSS', name: 'Satin 316 Spider 4-Way', colour: 'Satin Stainless Steel', price: 6850, discount: 5, img: '/uploads/var_satin_nickel.jpg' },
        { suffix: 'PSS', name: 'Mirror 316 Spider 4-Way', colour: 'Polished Chrome', price: 7350, discount: 5, img: '/uploads/var_polished_chrome.jpg' },
      ],
    },
    {
      pdt_code: 'TT-TR-316',
      product: 'Architectural Canopy Tie Rod & Clevis Set',
      parentSlug: 'articulated-tie-rod-assemblies',
      primary_img: '/uploads/prod_dimension_spec.jpg',
      gallery: ['/uploads/prod_dimension_spec.jpg', '/uploads/prod_spider_facade.jpg'],
      brand: 'Trillions',
      default_colour: 'Satin Stainless Steel',
      colours: ['Satin Stainless Steel'],
      price: 5400,
      desc: 'Turnbuckle adjustable stainless tension rod assembly for cantilevered laminated glass entrance canopies.',
      specs: [
        { key: 'Rod Diameter', value: '16mm Solid SS 316' },
        { key: 'Length Range', value: '1200mm – 1800mm Custom' },
      ],
      features: ['Left/right thread turnbuckle tensioner', 'Includes wall anchor clevis plate'],
      variants: [
        { suffix: '1200', name: '1200mm Canopy Tension Kit', colour: 'Satin Stainless Steel', price: 5400, discount: 0, img: '/uploads/var_satin_nickel.jpg' },
        { suffix: '1800', name: '1800mm Canopy Tension Kit', colour: 'Satin Stainless Steel', price: 6400, discount: 0, img: '/uploads/var_gunmetal.jpg' },
      ],
    },
    {
      pdt_code: 'TT-HDL-600',
      product: 'Architectural H-Type SS 304 Pull Handle (600mm)',
      parentSlug: 'tubular-h-type-pull-handles',
      primary_img: '/uploads/prod_pull_handle.jpg',
      gallery: ['/uploads/prod_pull_handle.jpg'],
      brand: 'Taiton Luxe',
      default_colour: 'Matte Black',
      colours: ['Matte Black', 'Brushed Gold', 'Satin Stainless Steel', 'Antique Bronze'],
      price: 4250,
      desc: 'Back-to-back 32mm heavy gauge tubular architectural pull handle for timber, aluminum, and glass doors.',
      specs: [
        { key: 'Center-to-Center', value: '450mm / Total 600mm' },
        { key: 'Tube Thickness', value: '1.5mm Seamless SS 304' },
      ],
      features: ['Universal glass + wooden door fixing spindle bolts included', 'Scratch-resistant PVD vacuum coating'],
      variants: [
        { suffix: 'MB', name: 'Matte Black PVD 600mm', colour: 'Matte Black', price: 4250, discount: 10, img: '/uploads/var_matte_black.jpg' },
        { suffix: 'BG', name: 'Brushed Gold PVD 600mm', colour: 'Brushed Gold', price: 4850, discount: 10, img: '/uploads/var_brushed_gold.jpg' },
        { suffix: 'AB', name: 'Antique Bronze 600mm', colour: 'Antique Bronze', price: 4650, discount: 8, img: '/uploads/var_antique_bronze.jpg' },
      ],
    },
    {
      pdt_code: 'TT-LCK-901',
      product: 'Euro-Profile Corner Patch Deadbolt Lock',
      parentSlug: 'glass-door-thumb-turn-deadbolts',
      primary_img: '/uploads/cat_glass_hardware.jpg',
      gallery: ['/uploads/cat_glass_hardware.jpg', '/uploads/prod_dimension_spec.jpg'],
      brand: 'Taiton Core',
      default_colour: 'Satin Stainless Steel',
      colours: ['Satin Stainless Steel', 'Matte Black', 'Rose Gold'],
      price: 3650,
      desc: 'Double-throw stainless bolt corner patch lock with dimple Euro-cylinder and ergonomic inside thumb-turn.',
      specs: [
        { key: 'Bolt Throw', value: '20mm Hardened Steel' },
        { key: 'Key Cylinder', value: '6-Pin Brass Dimple Keys (3x)' },
      ],
      features: ['Floor/frame dust-proof striker receptacle included', 'Replaceable Euro cylinder core'],
      variants: [
        { suffix: 'SSS', name: 'Satin Stainless Steel Lock', colour: 'Satin Stainless Steel', price: 3650, discount: 5, img: '/uploads/var_satin_nickel.jpg' },
        { suffix: 'MB', name: 'Matte Black Lock', colour: 'Matte Black', price: 3990, discount: 5, img: '/uploads/var_matte_black.jpg' },
        { suffix: 'RG', name: 'Rose Gold Lock', colour: 'Rose Gold', price: 4290, discount: 5, img: '/uploads/var_rose_gold.jpg' },
      ],
    },
  ];

  const insertedProducts = [];
  let sortIdx = 1;

  for (const p of productSeeds) {
    const parentId = s2cMap[p.parentSlug] || scMap[p.parentSlug] || Object.values(s2cMap)[0] || 1;
    const urlSlug = slugify(p.product);

    const [exist] = await pool.query(
      `SELECT id FROM tb_pdt_products WHERE org_code = ? AND pdt_code = ? AND status != 'deleted' LIMIT 1`,
      [ORG_CODE, p.pdt_code]
    );

    let pdtId;
    if (exist.length > 0) {
      pdtId = exist[0].id;
    } else {
      const [res] = await pool.query(
        `INSERT INTO tb_pdt_products
          (org_code, parent_id, pdt_code, product, primary_img, brand, default_colour, colours, url_slug, sort_order, status, content_version)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [
          ORG_CODE,
          parentId,
          p.pdt_code,
          p.product,
          p.primary_img,
          p.brand,
          p.default_colour,
          JSON.stringify(p.colours),
          urlSlug,
          sortIdx++,
          TARGET_STATUS,
        ]
      );
      pdtId = res.insertId;

      await pool.query(
        `INSERT INTO tb_pdt_product_info
          (pdt_id, \`desc\`, price, features, specs, pdt_imgs, brand, default_colour, colours, content_version)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [
          pdtId,
          p.desc,
          p.price,
          JSON.stringify({ type: 'points', data: p.features }),
          JSON.stringify({ type: 'key_values', data: p.specs }),
          JSON.stringify(p.gallery),
          p.brand,
          p.default_colour,
          JSON.stringify(p.colours),
        ]
      );
    }

    insertedProducts.push({ ...p, id: pdtId, url_slug: urlSlug });

    let vSort = 1;
    for (const v of p.variants) {
      const varCode = `${p.pdt_code}-${v.suffix}`;
      const [existVar] = await pool.query(
        `SELECT id FROM tb_pdt_variants WHERE var_code = ? AND status != 'deleted' LIMIT 1`,
        [varCode]
      );
      if (existVar.length === 0) {
        await pool.query(
          `INSERT INTO tb_pdt_variants
            (org_code, pdt_id, var_code, name, colour, price, discount, discount_type, sku, primary_img, imgs, url_slug, sort_order, status, content_version)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'percentage', ?, ?, ?, ?, ?, ?, 1)`,
          [
            ORG_CODE,
            pdtId,
            varCode,
            `${p.product} — ${v.name}`,
            v.colour,
            v.price,
            v.discount || 0,
            varCode,
            v.img,
            JSON.stringify([v.img, p.primary_img]),
            slugify(`${p.product}-${v.suffix}`),
            vSort++,
            TARGET_STATUS,
          ]
        );
      }
    }
  }

  return insertedProducts;
}

async function seedBlogs() {
  const blogs = [
    // Articles & Blogs
    {
      highlighter: 'PRODUCTS',
      title: 'Minimal Frames. Maximum Views. How Slim Aluminium Shapes Modern Glass',
      description: 'How concealed sliding tracks and ultra-slim patch hardware create seamless indoor-outdoor spaces.',
      written_by: 'TAITON Editorial Desk',
      primary_image: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1000&q=80',
      post_content: '<p>Modern hospitality and residential spaces demand unobstructed sightlines paired with silent mechanical precision. Concealed tracks and tested EN-standard hydraulic hardware bring structural elegance without bulk.</p>',
    },
    {
      highlighter: 'ARTICLES',
      title: 'Why Stainless Steel 304 & 316 Matter in Architectural Hardware',
      description: 'Understanding alloy corrosion resistance, salt spray endurance, and lifecycle durability for Indian climates.',
      written_by: 'Vikram Deshmukh, Chief Metallurgist',
      primary_image: '/uploads/prod_heavy_duty_hinge.jpg',
      post_content: '<p>Coastal humidity and high-traffic entrances punish sub-standard castings. Investing in SS 304 interior hardware and SS 316 marine exterior spider fittings protects project aesthetics for decades.</p>',
    },
    {
      highlighter: 'Door Handles',
      title: 'Choosing the Right Architectural Pull Handle Finish for Timber & Glass',
      description: 'A practical specification guide comparing PVD Matte Black, Brushed Gold, Gunmetal, and Satin Nickel.',
      written_by: 'Ananya Nair, Design Consultant',
      primary_image: '/uploads/prod_pull_handle.jpg',
      post_content: '<p>PVD vacuum-deposited finishes offer dramatically higher scratch and sweat resistance than wet lacquers, retaining tone consistency across pull handles, patch plates, and door closers.</p>',
    },
    {
      highlighter: 'Shower Solutions',
      title: 'Top 5 Frameless Shower Enclosure Configurations for Luxury Baths',
      description: 'Inline, 90-degree corner, neo-angle, and soft-close sliding layouts engineered for zero leakage.',
      written_by: 'TAITON Bath Studio',
      primary_image: '/uploads/prod_installed_shower.jpg',
      post_content: '<p>Careful hinge load matching and continuous magnetic sweeps prevent rattling and water egress across compact urban bathrooms and luxury spa suites.</p>',
    },
    // Landmark Projects (used in Landmark Projects UI Layout!)
    {
      highlighter: 'LANDMARK PROJECTS',
      title: 'Hitec Commercial Glass Tower',
      description: 'Full facade spider glazing, 180+ heavy-duty EN-4 floor springs, and acoustic office partitions across 24 floors.',
      written_by: 'Hyderabad, India',
      primary_image: '/uploads/prod_spider_facade.jpg',
      post_content: '<p>TAITON partnered with lead structural glazing contractors in HITEC City to supply tested SS 316 spider castings and dual-action acoustic sliding assemblies across 450,000 sq ft of Grade-A commercial workspace.</p>',
    },
    {
      highlighter: 'LANDMARK PROJECTS',
      title: 'Marina Bay Luxury Residences',
      description: 'Custom PVD Brushed Gold frameless shower enclosures and concealed synchro wardrobe doors across 160 penthouses.',
      written_by: 'Mumbai, India',
      primary_image: '/uploads/prod_installed_shower.jpg',
      post_content: '<p>Every residence received salt-spray certified bath fittings and whisper-quiet concealed aluminum sliding tracks engineered for marine coastal resilience.</p>',
    },
    {
      highlighter: 'LANDMARK PROJECTS',
      title: 'Prestige Atrium Business Campus',
      description: 'Telescopic 3-panel conference room partitions and touch-friendly CAM overhead door closers.',
      written_by: 'Bengaluru, India',
      primary_image: '/uploads/prod_sliding_installed.jpg',
      post_content: '<p>Designed flexible open-collaboration hubs utilizing TAITON synchronized telescopic glass systems capable of clearing 66% opening spans in a single motion.</p>',
    },
    {
      highlighter: 'LANDMARK PROJECTS',
      title: 'Grand Sapphire Convention Hotel',
      description: 'Ballroom entrance canopy tie-rod assemblies and 600mm architectural matte black pull handles.',
      written_by: 'Chennai, India',
      primary_image: 'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=900&q=80',
      post_content: '<p>Delivered bespoke architectural hardware finishes uniformly matched across public lobbies, banquet foyers, and 320 luxury guest rooms.</p>',
    },
    // Awards & Achievements (used in Awards & Achievements UI Layout!)
    {
      highlighter: 'AWARDS',
      title: 'Excellence in Architectural Hardware Brand 2025',
      description: 'Awarded by Indian Interior & Design Council for quality consistency and innovation.',
      written_by: 'New Delhi, India',
      primary_image: 'https://images.unsplash.com/photo-1578269174936-2709b6aeb913?auto=format&fit=crop&w=900&q=80',
      post_content: '<p>Recognized nationally for engineering multi-cycle tested patch fittings and sustainable zero-waste brass plating pipelines.</p>',
    },
    {
      highlighter: 'AWARDS',
      title: 'Best Hydraulic & Sliding System Innovation',
      description: 'Honored at the Asia BuildTech Summit for our zero floor-digging Hydraulic Patch System.',
      written_by: 'Mumbai, India',
      primary_image: '/uploads/prod_floor_spring.jpg',
      post_content: '<p>Judges praised the compact integrated hydraulic valve housing reducing on-site stone cutting downtime by 70%.</p>',
    },
    {
      highlighter: 'AWARDS',
      title: 'Architects Preferred Hardware Partner',
      description: 'Voted #1 in specifier support and live Experience Centre mockup consultation.',
      written_by: 'Bengaluru, India',
      primary_image: '/uploads/cat_door_controls.jpg',
      post_content: '<p>Selected by over 400 Indian architecture practices for BIM library accuracy and turnkey hardware scheduling.</p>',
    },
    {
      highlighter: 'AWARDS',
      title: 'ISO 9001 & EN 1154 Certified Manufacturing Milestone',
      description: 'Achieved 500,000-cycle third-party European endurance certification across our floor spring line.',
      written_by: 'Hyderabad, India',
      primary_image: '/uploads/prod_dimension_spec.jpg',
      post_content: '<p>Independent metallurgical and cyclic endurance testing ensures zero sag and smooth speed stability over commercial lifetimes.</p>',
    },
    // Exhibitions & Events (used in Exhibitions & Events UI Layout!)
    {
      highlighter: 'EVENTS',
      title: 'ACETECH Hyderabad 2026',
      description: 'Live architectural pavilion showcasing spider curtain walls, telescopic sliders, and hydraulic patch doors.',
      written_by: 'HITEX Exhibition Centre, Hyderabad',
      primary_image: 'https://images.unsplash.com/photo-1540575467063-178a50c2df87?auto=format&fit=crop&w=900&q=80',
      post_content: '<p>Over 5,000 architects, facade engineers, and builders interacted with working full-height TAITON assemblies at Hall 2 Pavilion A-14.</p>',
    },
    {
      highlighter: 'EVENTS',
      title: 'INDIAWOOD Bengaluru 2026',
      description: 'Unveiled new concealed synchro sliding hardware and matte PVD architectural pull handle series.',
      written_by: 'BIEC, Bengaluru',
      primary_image: 'https://images.unsplash.com/photo-1511578314322-379afb476865?auto=format&fit=crop&w=900&q=80',
      post_content: '<p>Introduced quick-clip furniture hinges and flush glass partition profiles crafted specifically for modern modular interiors.</p>',
    },
    {
      highlighter: 'EVENTS',
      title: 'ZAK Glass Technology Expo 2026',
      description: 'Demonstrated point-fixed canopy tie-rods, heavy EN-4 springs, and smart acoustic seal systems.',
      written_by: 'Bombay Exhibition Centre, Mumbai',
      primary_image: 'https://images.unsplash.com/photo-1475721027785-f74eccf877e2?auto=format&fit=crop&w=900&q=80',
      post_content: '<p>Hosted technical live installation workshops for glass processors and commercial facade contractors.</p>',
    },
  ];

  const byType = { articles: [], projects: [], awards: [], events: [], all: [] };

  for (const b of blogs) {
    const [existing] = await pool.query(
      `SELECT id FROM tb_web_blogs WHERE org_code = ? AND title = ? AND status != 'archived' LIMIT 1`,
      [ORG_CODE, b.title]
    );
    let blogId;
    if (existing.length > 0) {
      blogId = existing[0].id;
    } else {
      const [res] = await pool.query(
        `INSERT INTO tb_web_blogs (org_code, highlighter, title, description, written_by, status, content_version)
         VALUES (?, ?, ?, ?, ?, ?, 1)`,
        [ORG_CODE, b.highlighter, b.title, b.description, b.written_by, TARGET_STATUS]
      );
      blogId = res.insertId;
      await pool.query(
        `INSERT INTO tb_web_blog_content (blog_id, primary_image, post_content, content_version)
         VALUES (?, ?, ?, 1)
         ON DUPLICATE KEY UPDATE primary_image = VALUES(primary_image), post_content = VALUES(post_content)`,
        [blogId, b.primary_image, b.post_content]
      );
    }

    const rec = { id: blogId, ...b };
    byType.all.push(rec);
    if (b.highlighter === 'LANDMARK PROJECTS') byType.projects.push(rec);
    else if (b.highlighter === 'AWARDS') byType.awards.push(rec);
    else if (b.highlighter === 'EVENTS') byType.events.push(rec);
    else byType.articles.push(rec);
  }

  return byType;
}

async function seedCareers() {
  const jobs = [
    {
      title: 'Senior Architectural Hardware Sales Manager',
      department: 'Commercial Sales',
      location: 'Hyderabad, Telangana',
      employment_type: 'Full-Time',
      description: 'Lead specification and project closures with top architectural practices, facade consultants, and commercial developers across South India.',
      requirements: 'B.Tech / MBA with 5+ years in architectural glass hardware, facade systems, or building materials B2B project sales.',
    },
    {
      title: 'CAD & Mechanical Product Design Engineer',
      department: 'R&D and Product Engineering',
      location: 'Hyderabad, Telangana',
      employment_type: 'Full-Time',
      description: 'Design next-generation hydraulic patch closures, synchro sliding trolleys, and precision CNC fixtures in SolidWorks.',
      requirements: 'B.E/B.Tech in Mechanical Engineering, 3+ years GD&T experience in sheet metal, die-casting, and hydraulic mechanisms.',
    },
    {
      title: 'Technical Installation & Mockup Specialist',
      department: 'Field Engineering & Support',
      location: 'Bengaluru, Karnataka',
      employment_type: 'Full-Time',
      description: 'Conduct on-site glass hardware mockups, supervise contractor installations, and train fabricators on EN-standard adjustments.',
      requirements: 'Diploma / B.Tech in Mechanical or Civil, hands-on expertise with toughened glass doors, spiders, and floor springs.',
    },
    {
      title: 'Channel Partner & Distributor Lead',
      department: 'Distribution & Retail',
      location: 'Mumbai, Maharashtra',
      employment_type: 'Full-Time',
      description: 'Expand TAITON flagship dealers and architectural display showrooms across Maharashtra and Gujarat.',
      requirements: '4+ years channel management experience in hardware, glass fittings, or architectural interior finishes.',
    },
    {
      title: 'Quality Assurance Engineer (CNC & Metallurgy)',
      department: 'Quality Control',
      location: 'Hyderabad, Telangana',
      employment_type: 'Full-Time',
      description: 'Manage incoming SS 304/316 spectrometer checks, salt-spray testing, and cyclic endurance lab rigs.',
      requirements: 'B.Tech in Metallurgy/Mechanical Engineering with ISO 9001:2015 QMS & CMM inspection proficiency.',
    },
    {
      title: 'Experience Centre Architectural Consultant',
      department: 'Showroom & Specifier Advisory',
      location: 'Bengaluru, Karnataka',
      employment_type: 'Full-Time',
      description: 'Guide visiting architects, interior designers, and homeowners through live TAITON hardware systems and PVD finishes.',
      requirements: 'B.Arch / Interior Design graduate with strong knowledge of door schedules and spatial detailing.',
    },
    {
      title: 'Regional Project Sales Executive',
      department: 'Commercial Sales',
      location: 'Chennai, Tamil Nadu',
      employment_type: 'Full-Time',
      description: 'Track upcoming commercial towers, hospitals, and hotel builds to drive BOQ inclusion for TAITON hardware.',
      requirements: '2+ years building material field sales experience and fluency in Tamil & English.',
    },
    {
      title: 'Digital Brand & Technical Content Specialist',
      department: 'Marketing',
      location: 'Hyderabad, Telangana',
      employment_type: 'Full-Time',
      description: 'Produce installation tutorial videos, product spec sheets, BIM/catalog layouts, and trade expo campaign collateral.',
      requirements: '2+ years technical product marketing or architectural catalog production.',
    },
  ];

  let count = 0;
  for (const j of jobs) {
    const [exist] = await pool.query(
      `SELECT id FROM tb_web_careers WHERE org_code = ? AND title = ? AND status != 'archived' LIMIT 1`,
      [ORG_CODE, j.title]
    );
    if (exist.length === 0) {
      await pool.query(
        `INSERT INTO tb_web_careers
          (org_code, title, department, location, employment_type, description, requirements, apply_link, status, content_version)
         VALUES (?, ?, ?, ?, ?, ?, ?, '/careers#apply', ?, 1)`,
        [ORG_CODE, j.title, j.department, j.location, j.employment_type, j.description, j.requirements, TARGET_STATUS]
      );
      count++;
    }
  }
  return count;
}

async function seedCatalogs() {
  const baseCatalogPath = '/uploads/catalogs/FINAL MASTER CATALOGUE #EDITION 11 FEB-26_page-';
  const catalogs = [
    {
      name: 'TAITON Master Catalogue — Architectural Hardware 2026',
      category: 'Master Collection',
      file_url: '/uploads/1785993985565-996454294.pdf',
      file_url_priced: '/uploads/1795606930667-580368103.pdf',
      thumbnail_img: `${baseCatalogPath}0001.webp`,
      publish_year: '2026',
      page_name: 'Complete Hardware Index',
      image_1: `${baseCatalogPath}0002.webp`,
      image_2: `${baseCatalogPath}0003.webp`,
      page_groups: [
        { id: 1, pageName: 'Introduction & Quality Standards', image1: `${baseCatalogPath}0002.webp`, image2: `${baseCatalogPath}0003.webp` },
        { id: 2, pageName: 'Patch Fittings & Floor Springs', image1: `${baseCatalogPath}0004.webp`, image2: `${baseCatalogPath}0005.webp` },
        { id: 3, pageName: 'Shower Hinges & Enclosures', image1: `${baseCatalogPath}0006.webp`, image2: `${baseCatalogPath}0007.webp` },
      ],
    },
    {
      name: 'Patch Fittings & Floor Spring Technical Manual',
      category: 'Glass Hardware',
      file_url: '/uploads/1785996770431-265918036.pdf',
      file_url_priced: '/uploads/1786021794865-21250732.pdf',
      thumbnail_img: `${baseCatalogPath}0004.webp`,
      publish_year: '2026',
      page_name: 'Glass Cutout Templates',
      image_1: `${baseCatalogPath}0004.webp`,
      image_2: `${baseCatalogPath}0005.webp`,
      page_groups: [
        { id: 1, pageName: 'Top & Bottom Patch Cutouts', image1: `${baseCatalogPath}0004.webp`, image2: `${baseCatalogPath}0005.webp` },
        { id: 2, pageName: 'EN-3 / EN-4 Cement Box Dimensions', image1: `${baseCatalogPath}0008.webp`, image2: `${baseCatalogPath}0009.webp` },
      ],
    },
    {
      name: 'Frameless Shower Hinges & Nano Sliders Compendium',
      category: 'Shower Systems',
      file_url: '/uploads/1786021794865-21250732.pdf',
      file_url_priced: null,
      thumbnail_img: `${baseCatalogPath}0006.webp`,
      publish_year: '2026',
      page_name: 'Luxury Bath Systems',
      image_1: `${baseCatalogPath}0006.webp`,
      image_2: `${baseCatalogPath}0007.webp`,
      page_groups: [
        { id: 1, pageName: 'Bevel & Square Shower Hinges', image1: `${baseCatalogPath}0006.webp`, image2: `${baseCatalogPath}0007.webp` },
      ],
    },
    {
      name: 'Synchronized & Telescopic Sliding Systems Guide',
      category: 'Sliding Systems',
      file_url: '/uploads/1795606930667-580368103.pdf',
      file_url_priced: null,
      thumbnail_img: `${baseCatalogPath}0008.webp`,
      publish_year: '2026',
      page_name: 'Sliding Track Engineering',
      image_1: `${baseCatalogPath}0008.webp`,
      image_2: `${baseCatalogPath}0009.webp`,
      page_groups: [
        { id: 1, pageName: 'Concealed Track & Synchro Belt Layouts', image1: `${baseCatalogPath}0008.webp`, image2: `${baseCatalogPath}0009.webp` },
      ],
    },
    {
      name: 'Spider Facade & Canopy Glazing Engineering Book',
      category: 'Spider Glazing',
      file_url: '/uploads/1785993985565-996454294.pdf',
      file_url_priced: null,
      thumbnail_img: `${baseCatalogPath}0010.webp`,
      publish_year: '2025',
      page_name: 'Structural Facade Details',
      image_1: `${baseCatalogPath}0010.webp`,
      image_2: `${baseCatalogPath}0011.webp`,
      page_groups: [
        { id: 1, pageName: '1-Way to 4-Way SS 316 Spiders', image1: `${baseCatalogPath}0010.webp`, image2: `${baseCatalogPath}0011.webp` },
      ],
    },
    {
      name: 'Architectural Pull Handles & PVD Finish Swatch Book',
      category: 'Handles & Locks',
      file_url: '/uploads/1785996770431-265918036.pdf',
      file_url_priced: '/uploads/1786021794865-21250732.pdf',
      thumbnail_img: `${baseCatalogPath}0013.webp`,
      publish_year: '2026',
      page_name: 'PVD Swatches & Pull Series',
      image_1: `${baseCatalogPath}0013.webp`,
      image_2: `${baseCatalogPath}0014.webp`,
      page_groups: [
        { id: 1, pageName: 'Tubular Pulls & Mortise Patch Locks', image1: `${baseCatalogPath}0013.webp`, image2: `${baseCatalogPath}0014.webp` },
      ],
    },
    {
      name: 'EN 1154 Hydraulic Door Closers Specification Leaflet',
      category: 'Door Controls',
      file_url: '/uploads/1786021794865-21250732.pdf',
      file_url_priced: null,
      thumbnail_img: `${baseCatalogPath}0015.webp`,
      publish_year: '2025',
      page_name: 'CAM Action Closers',
      image_1: `${baseCatalogPath}0015.webp`,
      image_2: `${baseCatalogPath}0016.webp`,
      page_groups: [
        { id: 1, pageName: 'Concealed & Track Arm Closers', image1: `${baseCatalogPath}0015.webp`, image2: `${baseCatalogPath}0016.webp` },
      ],
    },
    {
      name: 'Commercial Partition & Office Acoustics Brochure',
      category: 'Partition Hardware',
      file_url: '/uploads/1795606930667-580368103.pdf',
      file_url_priced: null,
      thumbnail_img: `${baseCatalogPath}0002.webp`,
      publish_year: '2026',
      page_name: 'Demountable Glazing Channels',
      image_1: `${baseCatalogPath}0002.webp`,
      image_2: `${baseCatalogPath}0003.webp`,
      page_groups: [
        { id: 1, pageName: 'Aluminium Partition Profiles', image1: `${baseCatalogPath}0002.webp`, image2: `${baseCatalogPath}0003.webp` },
      ],
    },
  ];

  let count = 0;
  for (const cat of catalogs) {
    const [exist] = await pool.query(
      `SELECT id FROM tb_web_catalogs WHERE org_code = ? AND name = ? AND status != 'archived' LIMIT 1`,
      [ORG_CODE, cat.name]
    );
    if (exist.length === 0) {
      await pool.query(
        `INSERT INTO tb_web_catalogs
          (org_code, name, category, file_url, file_url_priced, thumbnail_img, publish_year, product_page_thumbnail, page_name, image_1, image_2, page_groups, status, content_version)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [
          ORG_CODE,
          cat.name,
          cat.category,
          cat.file_url,
          cat.file_url_priced,
          cat.thumbnail_img,
          cat.publish_year,
          cat.thumbnail_img,
          cat.page_name,
          cat.image_1,
          cat.image_2,
          JSON.stringify(cat.page_groups),
          TARGET_STATUS,
        ]
      );
      count++;
    }
  }
  return count;
}

async function seedExploreSpaces(products) {
  const byCode = (code) => products.find((p) => p.pdt_code === code) || products[0];

  const spaces = [
    {
      title: 'Luxury Modern Kitchen & Pantry',
      description: 'Interactive kitchen environment featuring acoustic glass sliders, PVD pull handles, and hydraulic door closers.',
      image_url: 'https://images.unsplash.com/photo-1556911220-e15b29be8c8f?auto=format&fit=crop&w=1600&q=80',
      hotspots: [
        { code: 'TT-SL-501', label: 'Dual Soft-Close Glass Slider', x: 34.0, y: 38.0 },
        { code: 'TT-HDL-600', label: 'H-Type Architectural Pull Handle', x: 52.0, y: 54.0 },
        { code: 'TT-GC-180', label: '180° Inline Glass Stabilizer', x: 64.5, y: 42.0 },
        { code: 'TT-DC-680', label: 'CAM Action Pantry Closer', x: 22.0, y: 28.0 },
      ],
    },
    {
      title: 'Master Frameless Glass En-Suite Bathroom',
      description: 'Salt-spray certified SS 304 shower hinges, pivot clamps, and nano sliding wet enclosures.',
      image_url: '/uploads/prod_installed_shower.jpg',
      hotspots: [
        { code: 'TT-SH-301', label: 'Bevel Wall-to-Glass Hinge', x: 32.5, y: 35.0 },
        { code: 'TT-GH-90', label: '90° Glass-to-Glass Hinge', x: 58.0, y: 46.5 },
        { code: 'TT-SH-302', label: 'Offset Pivot Shower Hinge', x: 48.0, y: 22.0 },
        { code: 'TT-SS-401', label: 'Nano Bar Sliding Shower Kit', x: 70.0, y: 30.0 },
      ],
    },
    {
      title: 'Corporate Acoustic Boardroom & Cabin',
      description: 'Frameless office partition glazing powered by synchronized sliding systems and patch locks.',
      image_url: '/uploads/prod_sliding_installed.jpg',
      hotspots: [
        { code: 'TT-SYN-601', label: 'Bi-Parting Synchro Sliding Door', x: 49.0, y: 25.0 },
        { code: 'TT-TEL-604', label: '3-Panel Telescopic Synchronizer', x: 68.0, y: 34.0 },
        { code: 'TT-LCK-901', label: 'Euro-Profile Corner Patch Lock', x: 42.0, y: 66.0 },
        { code: 'TT-PF-101', label: 'Heavy Duty Top Patch Fitting', x: 30.0, y: 20.0 },
      ],
    },
    {
      title: '5-Star Architectural Hotel Lobby Entrance',
      description: 'Double-height frameless glass entrance equipped with EN-4 floor springs and hydraulic patch hardware.',
      image_url: 'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1600&q=80',
      hotspots: [
        { code: 'TT-FS-150', label: 'EN-4 Heavy Architectural Floor Spring', x: 46.0, y: 78.0 },
        { code: 'TT-PF-102', label: 'Universal Bottom Patch Pivot', x: 52.0, y: 72.0 },
        { code: 'TT-LPF-104', label: 'L-Shaped Corner Overpanel Patch', x: 50.0, y: 24.0 },
        { code: 'TT-HDL-600', label: '600mm Brushed Gold Pull Handle', x: 39.5, y: 51.0 },
      ],
    },
    {
      title: 'Commercial Curtain Wall & Canopy Facade',
      description: 'Point-fixed structural glazing utilizing SS 316 4-way spiders and articulated canopy tension tie rods.',
      image_url: '/uploads/prod_spider_facade.jpg',
      hotspots: [
        { code: 'TT-SP-4220', label: '4-Way Heavy 220mm SS 316 Spider', x: 44.0, y: 45.0 },
        { code: 'TT-TR-316', label: 'Architectural Canopy Tie Rod', x: 62.0, y: 31.0 },
        { code: 'TT-HPF-201', label: 'Hydraulic Patch Entry Door', x: 35.0, y: 70.0 },
      ],
    },
    {
      title: 'Walk-In Fluted Glass Wardrobe & Dressing Studio',
      description: 'Whisper-silent soft-close partition sliders and 150kg pocket rollers paired with PVD pulls.',
      image_url: 'https://images.unsplash.com/photo-1616594039964-ae9021a400a0?auto=format&fit=crop&w=1600&q=80',
      hotspots: [
        { code: 'TT-SL-505', label: 'Heavy 150kg Pocket Roller Set', x: 38.0, y: 24.0 },
        { code: 'TT-SL-501', label: 'Concealed Soft-Close Track', x: 58.0, y: 24.0 },
        { code: 'TT-FS-84', label: 'EN-3 Commercial Floor Spring', x: 26.0, y: 74.0 },
        { code: 'TT-HDL-600', label: 'Matte Black Tubular Pull Handle', x: 48.0, y: 52.0 },
      ],
    },
  ];

  let sortOrder = 1;
  let inserted = 0;

  for (const sp of spaces) {
    const [exist] = await pool.query(
      `SELECT id FROM tb_web_spaces WHERE org_code = ? AND title = ? AND status != 'deleted' LIMIT 1`,
      [ORG_CODE, sp.title]
    );
    if (exist.length > 0) continue;

    const [res] = await pool.query(
      `INSERT INTO tb_web_spaces
        (org_code, title, description, image_url, status, view, sort_order, content_version, created_by, created_by_name)
       VALUES (?, ?, ?, ?, ?, 'view', ?, 1, ?, ?)`,
      [ORG_CODE, sp.title, sp.description, sp.image_url, TARGET_STATUS, sortOrder++, MAKER_ID, MAKER_NAME]
    );
    const spaceId = res.insertId;
    inserted++;

    let hOrder = 1;
    for (const hs of sp.hotspots) {
      const pdt = byCode(hs.code);
      await pool.query(
        `INSERT INTO tb_web_space_hotspots
          (space_id, product_id, product_code, x_pos, y_pos, label, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [spaceId, pdt.id, pdt.pdt_code, hs.x, hs.y, hs.label, hOrder++]
      );
    }
  }

  return inserted;
}

async function seedVideos() {
  const videos = [
    {
      title: 'Premium Architectural Door Handle & PVD Collection',
      subtitle: 'Discover the elegance and scratch-resistant durability of TAITON PVD handle ranges across modern commercial spaces.',
      category: 'products',
      sub_category: 'Glass Door Handles',
      year: '2026',
      duration: '04:32',
      description: 'Deep dive into SS 304 seamless pull handles in Matte Black, Brushed Gold, Gunmetal, and Satin Nickel finishes.',
      thumbnail_img: '/uploads/prod_pull_handle.jpg',
      video_url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
      featured_tag: 'PRODUCTS',
    },
    {
      title: 'Hydraulic Patch Fitting — Zero Floor Cutting',
      subtitle: 'Retrofit hydraulic door closing directly inside the patch body with dual speed control valves.',
      category: 'functionality',
      sub_category: 'Patch Fittings',
      year: '2026',
      duration: '03:18',
      description: 'See how internal dual hydraulic pistons regulate sweep and latch speeds without digging stone flooring.',
      thumbnail_img: '/uploads/cat_glass_hardware.jpg',
      video_url: 'https://www.youtube.com/watch?v=YE7VzlLtp-4',
    },
    {
      title: 'Step-by-Step Frameless Glass Door Installation Guide',
      subtitle: 'Master floor spring alignment, top pivot centering, and safe 12mm toughened glass clamping.',
      category: 'installation',
      sub_category: 'Glass Fittings',
      year: '2026',
      duration: '05:45',
      description: 'Complete field technician walkthrough covering cutout verification, gasket torque, and EN-3 valve tuning.',
      thumbnail_img: '/uploads/prod_heavy_duty_hinge.jpg',
      video_url: 'https://www.youtube.com/watch?v=LXb3EKWsInQ',
    },
    {
      title: 'Synchronized Bi-Parting Sliding Track Demo',
      subtitle: null,
      category: 'functionality',
      sub_category: 'Sliding Systems for Glass Doors',
      year: '2026',
      duration: '02:54',
      description: 'Smooth steel-corded synchronous movement opening double partition doors simultaneously with dual soft close.',
      thumbnail_img: '/uploads/prod_sliding_installed.jpg',
      video_url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    },
    {
      title: '3-Panel Telescopic Partition Engineering',
      subtitle: null,
      category: 'products',
      sub_category: 'Specialized Slidings',
      year: '2025',
      duration: '03:40',
      description: 'Cascading parallel glass panels engineered for hotel conference halls and executive boardrooms.',
      thumbnail_img: '/uploads/cat_sliding_systems.jpg',
      video_url: 'https://www.youtube.com/watch?v=YE7VzlLtp-4',
    },
    {
      title: 'EN 1154 Heavy Floor Spring Endurance Test',
      subtitle: null,
      category: 'functionality',
      sub_category: 'Door Closing Devices',
      year: '2025',
      duration: '04:12',
      description: 'Inside the TAITON endurance lab testing 500,000 continuous open-close door cycles without thermal drift.',
      thumbnail_img: '/uploads/prod_floor_spring.jpg',
      video_url: 'https://www.youtube.com/watch?v=LXb3EKWsInQ',
    },
    {
      title: '4-Way SS 316 Spider Facade Assembly Tutorial',
      subtitle: null,
      category: 'installation',
      sub_category: 'Spider & Canopy Fittings',
      year: '2025',
      duration: '06:05',
      description: 'Structural point-fixed curtain wall assembly with articulated swivel routels and canopy tie-rod tensioning.',
      thumbnail_img: '/uploads/prod_spider_facade.jpg',
      video_url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    },
    {
      title: 'Frameless Luxury Shower Cubicle Waterproof Sealing',
      subtitle: null,
      category: 'installation',
      sub_category: 'Glass Door Accessories',
      year: '2026',
      duration: '03:15',
      description: 'Proper hinge gasket trimming and polycarbonate water barrier placement around 90-degree wet zones.',
      thumbnail_img: '/uploads/prod_installed_shower.jpg',
      video_url: 'https://www.youtube.com/watch?v=YE7VzlLtp-4',
    },
    {
      title: 'Hitec Commercial Tower Glazing Case Study',
      subtitle: null,
      category: 'projects',
      sub_category: 'Corporate & Workspaces',
      year: '2026',
      duration: '04:50',
      description: '450,000 sq ft commercial workspace outfitted with TAITON acoustic partitions and EN-4 architectural floor springs.',
      thumbnail_img: '/uploads/prod_spider_facade.jpg',
      video_url: 'https://www.youtube.com/watch?v=LXb3EKWsInQ',
    },
    {
      title: 'TAITON Pavilion Highlights — ACETECH 2026',
      subtitle: null,
      category: 'events',
      sub_category: 'Trade Shows & Exhibitions',
      year: '2026',
      duration: '02:25',
      description: 'Architect interactions, live product mockups, and new PVD collection unveilings at ACETECH Hyderabad.',
      thumbnail_img: 'https://images.unsplash.com/photo-1540575467063-178a50c2df87?auto=format&fit=crop&w=800&q=80',
      video_url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    },
    {
      title: 'INDIAWOOD 2026 Live Hardware Showcase',
      subtitle: null,
      category: 'events',
      sub_category: 'INFRAME EXPO',
      year: '2026',
      duration: '02:48',
      description: 'Recap of hands-on dealer demonstrations and slim sliding track prototypes in Bengaluru.',
      thumbnail_img: 'https://images.unsplash.com/photo-1511578314322-379afb476865?auto=format&fit=crop&w=800&q=80',
      video_url: 'https://www.youtube.com/watch?v=YE7VzlLtp-4',
    },
    {
      title: 'Inside the TAITON Experience Centre',
      subtitle: null,
      category: 'company',
      sub_category: 'Experience Centres',
      year: '2025',
      duration: '03:55',
      description: 'Walk through our interactive showroom designed for architects, specifiers, and luxury developers.',
      thumbnail_img: '/uploads/cat_door_controls.jpg',
      video_url: 'https://www.youtube.com/watch?v=LXb3EKWsInQ',
    },
    {
      title: 'Architect Perspectives: Specifying Minimal Glass Hardware',
      subtitle: null,
      category: 'stories',
      sub_category: 'Architect Reviews',
      year: '2025',
      duration: '04:10',
      description: 'Lead studio architects share how TAITON hardware delivers crisp lines and trouble-free site execution.',
      thumbnail_img: '/uploads/cat_shower_hinges.jpg',
      video_url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    },
    {
      title: 'Acoustic Glass Partition Sealing & DB Reduction Insights',
      subtitle: null,
      category: 'insights',
      sub_category: 'Technical Briefs',
      year: '2026',
      duration: '05:20',
      description: 'Engineering STC acoustic isolation across double-glazed sliding office systems using perimeter drop seals.',
      thumbnail_img: '/uploads/prod_dimension_spec.jpg',
      video_url: 'https://www.youtube.com/watch?v=YE7VzlLtp-4',
    },
  ];

  const inserted = [];
  let sort = 1;
  for (const v of videos) {
    const [exist] = await pool.query(
      `SELECT id FROM tb_web_videos WHERE org_code = ? AND title = ? AND status != 'deleted' LIMIT 1`,
      [ORG_CODE, v.title]
    );
    let vidId;
    if (exist.length > 0) {
      vidId = exist[0].id;
    } else {
      const [res] = await pool.query(
        `INSERT INTO tb_web_videos
          (org_code, title, subtitle, category, sub_category, year, duration, description, thumbnail_img, video_url, featured_type, featured_tag, view, status, sort_order, content_version, created_by, created_by_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'none', ?, 'view', ?, ?, 1, ?, ?)`,
        [
          ORG_CODE,
          v.title,
          v.subtitle || null,
          v.category,
          v.sub_category,
          v.year,
          v.duration,
          v.description,
          v.thumbnail_img,
          v.video_url,
          v.featured_tag || null,
          TARGET_STATUS,
          sort++,
          MAKER_ID,
          MAKER_NAME,
        ]
      );
      vidId = res.insertId;
    }
    inserted.push({ ...v, id: vidId });
  }
  return inserted;
}

async function seedTestimonials() {
  const testimonials = [
    {
      name: 'Ar. Siddharth Rao',
      location: 'Hyderabad',
      designation: 'Principal Architect, Studio Axis',
      description: 'TAITON hydraulic patch fittings and brushed gold pull handles gave our commercial lobbies crisp sightlines with zero floor-cutting hassle.',
      image: '/uploads/var_brushed_gold.jpg',
    },
    {
      name: 'Priya Menon',
      location: 'Bengaluru',
      designation: 'Director of Interiors, Verve Spaces',
      description: 'The synchronized bi-parting glass sliders glide effortlessly and our clients love the silent dual soft-close dampening.',
      image: '/uploads/var_satin_nickel.jpg',
    },
    {
      name: 'Vikramaditya Kapoor',
      location: 'Mumbai',
      designation: 'VP Facades, Crestline Developers',
      description: 'Consistent SS 316 metallurgy across 200+ shower cubicles and spider canopies even in high-humidity coastal blocks.',
      image: '/uploads/var_matte_black.jpg',
    },
    {
      name: 'Kiran Deshpande',
      location: 'Pune',
      designation: 'Project Head, Zenith Builders',
      description: 'Quick site technical mockups and exact cutout templates cut our glass installation turnaround time in half.',
      image: '/uploads/var_gunmetal.jpg',
    },
    {
      name: 'Meenakshi Sundaram',
      location: 'Chennai',
      designation: 'Lead Specifier, Meridian Hospitality',
      description: 'Having matching PVD Rose Gold and Antique Bronze finishes across patch locks, hinges, and handles unified our hotel suites.',
      image: '/uploads/var_rose_gold.jpg',
    },
    {
      name: 'Rohan Malhotra',
      location: 'New Delhi',
      designation: 'Founder, ArchForm Associates',
      description: 'Reliable EN-4 floor spring stock availability and responsive post-installation support across multiple flagship retail rollouts.',
      image: '/uploads/var_antique_bronze.jpg',
    },
  ];

  const inserted = [];
  let sort = 1;
  for (const t of testimonials) {
    const [exist] = await pool.query(
      `SELECT id, name, location, designation, description, image FROM tb_web_testimonials WHERE org_code = ? AND name = ? AND status != 'deleted' LIMIT 1`,
      [ORG_CODE, t.name]
    );
    if (exist.length > 0) {
      inserted.push(exist[0]);
    } else {
      const [res] = await pool.query(
        `INSERT INTO tb_web_testimonials (org_code, name, location, designation, description, image, sort_order, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'active')`,
        [ORG_CODE, t.name, t.location, t.designation, t.description, t.image, sort++]
      );
      inserted.push({ id: res.insertId, ...t });
    }
  }
  return inserted;
}

async function seedUiLayoutsWithDbRefs({ products, blogs, videos, testimonials }) {
  const upsertComponentContent = async (componentKey, configObj, status = 'approved') => {
    const [pcRows] = await pool.query(
      `SELECT pc.id, pc.active_template_id
       FROM tb_ui_page_components pc
       JOIN tb_ui_components c ON pc.component_id = c.id
       WHERE pc.org_code = ? AND c.component_key = ?
       LIMIT 1`,
      [ORG_CODE, componentKey]
    );
    if (pcRows.length === 0) return;

    const { id: pageComponentId, active_template_id: templateId } = pcRows[0];
    const jsonStr = JSON.stringify(configObj);

    const [existingDraft] = await pool.query(
      `SELECT id FROM tb_ui_component_content
       WHERE page_component_id = ? AND status IN ('draft', 'ready_to_live', 'approved', 'pending_approval')
       LIMIT 1`,
      [pageComponentId]
    );

    if (existingDraft.length > 0) {
      await pool.query(
        `UPDATE tb_ui_component_content SET content_json = ?, status = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [jsonStr, status, MAKER_ID, existingDraft[0].id]
      );
    } else {
      await pool.query(
        `INSERT INTO tb_ui_component_content (org_code, page_component_id, template_id, content_json, content_version, status, updated_by)
         VALUES (?, ?, ?, ?, 1, ?, ?)`,
        [ORG_CODE, pageComponentId, templateId, jsonStr, status, MAKER_ID]
      );
    }
  };

  // 1. Heroic (2 slides matching onboarding multiple slides)
  await upsertComponentContent('heroic', {
    layoutId: 'large-premium-banner',
    data: {
      contentMode: 'with_content',
      autoplayInterval: 5000,
      slides: [
        {
          id: 'slide-1',
          mediaType: 'image',
          contentMode: 'with_content',
          backgroundImage: '/uploads/prod_spider_facade.jpg',
          videoUrl: '',
          posterImage: '',
          overlayStyle: 'light',
          content: {
            tag: 'PREMIUM GLASS & HARDWARE SOLUTIONS',
            title: 'Crafting the Future of Glass & Spaces',
            titleAccent: '',
            subtitle: 'Innovative Systems, Elegant designs and precision engineering for modern living',
          },
          cta: { label: 'Explore Catalogues', url: '/catalogues', icon: 'fas fa-arrow-right' },
          ctaLinks: [
            { label: 'Virtual Showroom', url: '/explore-spaces', icon: 'fas fa-cube' },
            { label: 'Project Inquiries', url: '#contact-sec', icon: 'fas fa-paper-plane' },
            { label: 'Product Range', url: '/products', icon: 'fas fa-layer-group' },
          ],
        },
        {
          id: 'slide-2',
          mediaType: 'image',
          contentMode: 'with_content',
          backgroundImage: '/uploads/prod_sliding_installed.jpg',
          videoUrl: '',
          posterImage: '',
          overlayStyle: 'light',
          content: {
            tag: 'SYNCHRONIZED SLIDING ARCHITECTURE',
            title: 'Silent Motion for Expansive Interiors',
            titleAccent: '',
            subtitle: 'Certified dual soft-close sliding tracks and concealed hydraulic patch assemblies',
          },
          cta: { label: 'Browse Products', url: '/products', icon: 'fas fa-arrow-right' },
          ctaLinks: [
            { label: 'Watch Videos', url: '/videos', icon: 'fas fa-play' },
          ],
        },
      ],
    },
  });

  // 2. Solution Areas
  await upsertComponentContent('solution-application-areas', {
    layoutId: 'solutions-grid',
    title: 'SOLUTIONS / APPLICATION AREAS',
    items: [
      { id: 1, title: 'Residential Spaces', image: '/uploads/prod_installed_shower.jpg', link: '/products' },
      { id: 2, title: 'Corporate & Workspaces', image: '/uploads/prod_sliding_installed.jpg', link: '/products' },
      { id: 3, title: 'Retail & Commercial', image: '/uploads/prod_spider_facade.jpg', link: '/products' },
      { id: 4, title: 'Hospitality & Leisure', image: '/uploads/cat_door_controls.jpg', link: '/products' },
      { id: 5, title: 'Luxury Baths & Showers', image: '/uploads/cat_shower_hinges.jpg', link: '/products' },
      { id: 6, title: 'Architectural Entrances', image: '/uploads/prod_floor_spring.jpg', link: '/products' },
    ],
  });

  // 3. Featured Products (6 real products from DB)
  const featuredProdSlice = products.slice(0, 6);
  await upsertComponentContent('featured-products', {
    layoutId: 'featured-products-grid',
    title: 'Featured Products',
    rangeUrl: '/products',
    selectedProductIds: featuredProdSlice.map((p) => p.id),
    productIds: featuredProdSlice.map((p) => p.id),
    items: featuredProdSlice.map((p) => ({
      id: p.id,
      pdt_code: p.pdt_code,
      code: p.pdt_code,
      product: p.product,
      title: p.product,
      desc: p.desc,
      description: p.desc,
      primary_img: p.primary_img,
      image: p.primary_img,
      linkUrl: `/product-detail?code=${encodeURIComponent(p.pdt_code)}`,
    })),
  });

  // 4. Landmark Projects (4 real Landmark Project blogs from DB)
  const landmarkSlice = blogs.projects.slice(0, 4);
  await upsertComponentContent('landmark-projects', {
    layoutId: 'landmark-projects-grid',
    title: 'Landmark Projects',
    knowMoreText: 'Know More',
    knowMoreUrl: '/about#locations-sec',
    selectedBlogIds: landmarkSlice.map((b) => b.id),
    blogIds: landmarkSlice.map((b) => b.id),
    items: landmarkSlice.map((b) => ({
      id: b.id,
      title: b.title,
      location: b.written_by,
      written_by: b.written_by,
      image: b.primary_image,
      primary_image: b.primary_image,
      description: b.description,
      link: `/blog-detail?id=${b.id}`,
    })),
  });

  // 5. Client Testimonials (6 real dynamic testimonials from tb_web_testimonials!)
  await upsertComponentContent('client-testimonials', {
    layoutId: 'testimonials-slider',
    title: 'Client Testimonials',
    selectedTestimonialIds: testimonials.map((t) => t.id),
    items: testimonials.map((t) => ({
      id: t.id,
      name: t.name,
      clientName: t.name,
      author: t.name,
      location: t.location,
      designation: t.designation || '',
      description: t.description,
      quote: t.description,
      image: t.image || '',
    })),
  });

  // 6. Awards & Achievements
  await upsertComponentContent('awards-and-achievements', {
    layoutId: 'awards-blogs-grid',
    title: 'Awards and Achievements',
    selectedBlogIds: blogs.awards.map((b) => b.id),
    blogIds: blogs.awards.map((b) => b.id),
    items: blogs.awards.map((b) => ({
      id: b.id,
      title: b.title,
      author: b.written_by,
      written_by: b.written_by,
      category: b.highlighter,
      image: b.primary_image,
      primary_image: b.primary_image,
      description: b.description,
      desc: b.description,
      link: `/blog-detail?id=${b.id}`,
    })),
  });

  // 7. Exhibitions & Events
  await upsertComponentContent('exhibitions-and-events', {
    layoutId: 'events-blogs-grid',
    title: 'Exhibitions and Events',
    selectedBlogIds: blogs.events.map((b) => b.id),
    blogIds: blogs.events.map((b) => b.id),
    items: blogs.events.map((b) => ({
      id: b.id,
      title: b.title,
      author: b.written_by,
      written_by: b.written_by,
      category: b.highlighter,
      image: b.primary_image,
      primary_image: b.primary_image,
      description: b.description,
      desc: b.description,
      link: `/blog-detail?id=${b.id}`,
    })),
  });

  // 8. Videos Page -> Featured Video Spotlight (Main + Right Side 2 Videos!)
  const mainVid = videos[0];
  const subVids = videos.slice(1, 3);
  if (mainVid) {
    const mapVid = (v) => ({
      id: v.id,
      title: v.title,
      subtitle: v.subtitle || v.description || '',
      description: v.description || '',
      category: v.category,
      sub_category: v.sub_category || '',
      tag: String(v.featured_tag || v.category || 'FEATURED').toUpperCase(),
      year: v.year || '2026',
      duration: v.duration || '',
      thumbnail: v.thumbnail_img || '',
      thumbnail_img: v.thumbnail_img || '',
      videoUrl: v.video_url || '',
      video_url: v.video_url || '',
    });

    await upsertComponentContent('featured-videos', {
      layoutId: 'featured-videos-spotlight',
      title: 'FEATURED VIDEO',
      mainVideoId: mainVid.id,
      mainVideo: mapVid(mainVid),
      subVideoIds: subVids.map((v) => v.id),
      subVideos: subVids.map(mapVid),
    });
  }
}

async function runBulkSeed() {
  await testConnection();
  const { catMap, scMap, s2cMap } = await seedCategoriesHierarchy();
  const products = await seedProductsAndVariants({ s2cMap, scMap });
  const blogs = await seedBlogs();
  const careersInserted = await seedCareers();
  const catalogsInserted = await seedCatalogs();
  const spacesInserted = await seedExploreSpaces(products);
  const videos = await seedVideos();
  const testimonials = await seedTestimonials();
  await seedUiLayoutsWithDbRefs({ products, blogs, videos, testimonials });

  const [counts] = await pool.query(`
    SELECT
      (SELECT COUNT(*) FROM tb_pdt_categories WHERE org_code = 'tait' AND type = 'cat' AND status != 'deleted') AS root_cats,
      (SELECT COUNT(*) FROM tb_pdt_categories WHERE org_code = 'tait' AND type = 'sc' AND status != 'deleted') AS sub_cats,
      (SELECT COUNT(*) FROM tb_pdt_categories WHERE org_code = 'tait' AND type = 's2c' AND status != 'deleted') AS sub_sub_cats,
      (SELECT COUNT(*) FROM tb_pdt_products WHERE org_code = 'tait' AND status != 'deleted') AS products,
      (SELECT COUNT(*) FROM tb_pdt_variants WHERE org_code = 'tait' AND status != 'deleted') AS variants,
      (SELECT COUNT(*) FROM tb_web_blogs WHERE org_code = 'tait' AND status != 'archived') AS blogs,
      (SELECT COUNT(*) FROM tb_web_careers WHERE org_code = 'tait' AND status != 'archived') AS careers,
      (SELECT COUNT(*) FROM tb_web_catalogs WHERE org_code = 'tait' AND status != 'archived') AS catalogs,
      (SELECT COUNT(*) FROM tb_web_spaces WHERE org_code = 'tait' AND status != 'deleted') AS spaces,
      (SELECT COUNT(*) FROM tb_web_space_hotspots h JOIN tb_web_spaces s ON s.id = h.space_id WHERE s.org_code = 'tait') AS hotspots,
      (SELECT COUNT(*) FROM tb_web_videos WHERE org_code = 'tait' AND status != 'deleted') AS videos,
      (SELECT COUNT(*) FROM tb_web_testimonials WHERE org_code = 'tait' AND status != 'deleted') AS testimonials,
      (SELECT COUNT(*) FROM tb_ui_component_content WHERE org_code = 'tait' AND status IN ('approved', 'ready_to_live')) AS ui_layout_drafts
  `);

  return {
    catCount: Object.keys(catMap).length,
    scCount: Object.keys(scMap).length,
    s2cCount: Object.keys(s2cMap).length,
    careersInserted,
    catalogsInserted,
    spacesInserted,
    dbTotals: counts[0],
  };
}

if (require.main === module) {
  runBulkSeed()
    .then((summary) => {
      console.log('BULK_SEED_SUCCESS:', JSON.stringify(summary, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error('BULK_SEED_ERROR:', err);
      process.exit(1);
    });
}

module.exports = { runBulkSeed };
