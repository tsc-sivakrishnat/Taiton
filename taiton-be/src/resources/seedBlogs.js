const mysql = require('mysql2/promise');
const dotenv = require('dotenv');
const path = require('path');
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const BLOGS_DATA = [
  // Landmark Projects
  {
    org_code: 'taiton',
    highlighter: 'Landmark Project',
    title: 'Chhatrapati Shivaji Maharaj International Airport (T2)',
    description: 'Engineered spider glazing systems, heavy-duty automatic sliding entrance solutions, and frameless glass facades installed across the departures terminal.',
    written_by: 'Mumbai, Maharashtra',
    status: 'ready_to_live',
    primary_image: 'https://images.unsplash.com/photo-1542296332-2e4473faf563?auto=format&fit=crop&w=800&q=80',
    post_content: '<p>Taiton supplied heavy-duty architectural hardware and glass fittings for Mumbai International Airport Terminal 2. The project included high-traffic automatic sensor doors, point-fixed spider glazing for terminal facades, and frameless glass balustrades ensuring ultimate passenger safety and aesthetic elegance.</p>'
  },
  {
    org_code: 'taiton',
    highlighter: 'Landmark Project',
    title: 'ITC Grand Chola Luxury Hotel',
    description: 'Custom architectural hardware, luxury shower enclosures, and acoustic glass partitions complementing classic royal Dravidian architecture.',
    written_by: 'Chennai, Tamil Nadu',
    status: 'ready_to_live',
    primary_image: 'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=800&q=80',
    post_content: '<p>For the iconic ITC Grand Chola in Chennai, Taiton provided custom-finished brass and PVD gold coated hardware across premium suites, banquet entrances, and luxury spa shower cubicles, harmonizing grandeur with flawless functional durability.</p>'
  },
  {
    org_code: 'taiton',
    highlighter: 'Landmark Project',
    title: 'Jio World Centre & Convention Center',
    description: 'Massive frameless glass railing assemblies, soft-close sliding folding partitions, and smart digital access systems.',
    written_by: 'BKC, Mumbai',
    status: 'ready_to_live',
    primary_image: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=800&q=80',
    post_content: '<p>Located in the heart of Mumbai’s commercial capital, Jio World Centre features Taiton’s heavy-duty sliding folding glass systems, acoustic moveable walls, and architectural glass hardware designed for mammoth convention halls and exhibition pavilions.</p>'
  },
  {
    org_code: 'taiton',
    highlighter: 'Landmark Project',
    title: 'DLF Cyber Park & Tech Campus',
    description: 'High-traffic hydraulic door closer hardware, heavy floor springs, and frameless glass office balustrades.',
    written_by: 'Gurugram, Haryana',
    status: 'ready_to_live',
    primary_image: 'https://images.unsplash.com/photo-1577495508048-b635879837f1?auto=format&fit=crop&w=800&q=80',
    post_content: '<p>DLF Cyber Park represents modern corporate architecture at its peak. Taiton installed thousands of high-durability Grade 316 floor springs, patch fittings, and synchronized sliding partitions across multiple multi-national headquarters.</p>'
  },
  {
    org_code: 'taiton',
    highlighter: 'Landmark Project',
    title: 'City World Towers & Financial Hub',
    description: 'Ultra-modern point-fixed spider glazing facades, automatic sensor doors, and contemporary office space systems.',
    written_by: 'Bengaluru, Karnataka',
    status: 'ready_to_live',
    primary_image: 'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=800&q=80',
    post_content: '<p>Engineered for high thermal resistance and acoustic quiet, the City World Towers glass envelope utilizes Taiton stainless steel spider brackets, canopy tension rods, and seamless double-glazed partitioning systems.</p>'
  },
  {
    org_code: 'taiton',
    highlighter: 'Landmark Project',
    title: 'Taj Palace & Convention Hotel',
    description: 'Heritage-compliant premium brass finishes, synchronised telescopic sliding glass doors, and luxury hardware.',
    written_by: 'New Delhi',
    status: 'ready_to_live',
    primary_image: 'https://images.unsplash.com/photo-1582719508461-905c673771fd?auto=format&fit=crop&w=800&q=80',
    post_content: '<p>A masterpiece of diplomatic luxury, Taj Palace in New Delhi selected Taiton for bespoke hardware retrofitting, high-weight-capacity concealed door closers, and ultra-quiet synchronised sliding glass panels.</p>'
  },

  // Awards & Achievements
  {
    org_code: 'taiton',
    highlighter: 'Award & Recognition',
    title: 'Excellence in Architectural Hardware Design 2024',
    description: 'Awarded for pioneering innovations in concealed hydraulic door hardware and sleek frameless glass fittings.',
    written_by: 'Architecture Design Council',
    status: 'ready_to_live',
    primary_image: 'https://images.unsplash.com/photo-1579783902614-a3fb3927b675?auto=format&fit=crop&w=800&q=80',
    post_content: '<p>At the National Architecture & Infrastructure Summit 2024, TAITON was presented with the coveted Excellence in Architectural Hardware Design Award, recognizing two decades of relentless craftsmanship and mechanical innovation.</p>'
  },
  {
    org_code: 'taiton',
    highlighter: 'Award & Recognition',
    title: 'Best Architectural Hardware Brand of the Year',
    description: 'Honored for outstanding quality, durability, and nationwide implementation across premium commercial infrastructure.',
    written_by: 'Builders & Architects Forum',
    status: 'ready_to_live',
    primary_image: 'https://images.unsplash.com/photo-1567427017947-545c5f8d16ad?auto=format&fit=crop&w=800&q=80',
    post_content: '<p>Voted by over 5,000 certified architects and interior contractors across India, Taiton secured the Top Brand recognition for superior product longevity, precision Grade 304/316 metallurgy, and impeccable after-sales support.</p>'
  },
  {
    org_code: 'taiton',
    highlighter: 'Award & Recognition',
    title: 'National Innovation Trophy for Soft-Close Sliding Systems',
    description: 'Recognized for patented hydraulic dampening mechanisms providing ultra-quiet operation under heavy load ratings.',
    written_by: 'National Hardware Expo',
    status: 'ready_to_live',
    primary_image: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=800&q=80',
    post_content: '<p>Taiton’s proprietary dual-directional soft-stop technology was felicitated with the National Innovation Trophy. Tested to over 200,000 cycles, the mechanism sets new standards for durability and whisper-quiet performance.</p>'
  },

  // Exhibitions & Events
  {
    org_code: 'taiton',
    highlighter: 'Exhibition & Event',
    title: 'ACETECH Hyderabad Expo 2026',
    description: 'Showcasing next-generation architectural glass fittings, automatic sliding systems, and IoT digital locks.',
    written_by: 'HITEX Exhibition Centre',
    status: 'ready_to_live',
    primary_image: 'https://images.unsplash.com/photo-1511578314322-379afb476865?auto=format&fit=crop&w=800&q=80',
    post_content: '<p>Join TAITON at Booth H3-C12 at ACETECH Hyderabad. Experience live demonstrations of our synchronised telescopic sliding doors, minimalist shower profiles, and smart Bluetooth-enabled RFID commercial locks.</p>'
  },
  {
    org_code: 'taiton',
    highlighter: 'Exhibition & Event',
    title: 'INDIAWOOD International Trade Fair 2026',
    description: 'Displaying cutting-edge furniture fittings, wardrobe sliding mechanisms, and synchronised pocket door solutions.',
    written_by: 'BIEC Bengaluru',
    status: 'ready_to_live',
    primary_image: 'https://images.unsplash.com/photo-1540575467063-178a50c2df87?auto=format&fit=crop&w=800&q=80',
    post_content: '<p>At INDIAWOOD 2026, Taiton unveils our premier collection of premium interior architectural hardware, including magnetic soft-close sliding kits, flush handles in matte PVD finishes, and concealed hinge systems.</p>'
  },
  {
    org_code: 'taiton',
    highlighter: 'Exhibition & Event',
    title: 'Zak Doors & Windows International Expo 2026',
    description: 'South Asia’s leading expo on facade engineering, automatic doors, structural glazing, and architectural fittings.',
    written_by: 'Pragati Maidan, New Delhi',
    status: 'ready_to_live',
    primary_image: 'https://images.unsplash.com/photo-1475721027785-f74eccf877e2?auto=format&fit=crop&w=800&q=80',
    post_content: '<p>Visit TAITON at Hall 5, Pragati Maidan. Our technical engineers will showcase heavy-duty spider glazing systems, wind-load resistant point fittings, and premium canopy hardware designed for commercial towers.</p>'
  },
  {
    org_code: 'taiton',
    highlighter: 'Exhibition & Event',
    title: 'CHENNAIWOOD Architecture & Interiors 2026',
    description: 'Connecting architects, interior designers, and hardware specialists with TAITON’s latest luxury hardware line.',
    written_by: 'Chennai Trade Centre',
    status: 'ready_to_live',
    primary_image: 'https://images.unsplash.com/photo-1505373877841-8d25f7d46678?auto=format&fit=crop&w=800&q=80',
    post_content: '<p>Taiton participated in CHENNAIWOOD 2026, engaging with leading Southern India architects and luxury interior designers with live experiential hardware displays and hands-on structural testing stations.</p>'
  },

  // Architectural Insights
  {
    org_code: 'taiton',
    highlighter: 'Architectural Insight',
    title: 'The Evolution of Frameless Glass Hardware in Modern Architecture',
    description: 'An in-depth exploration of structural glass minimalism, load distribution, and stainless steel Grade 316 fittings.',
    written_by: 'Taiton Design Studio',
    status: 'ready_to_live',
    primary_image: 'https://images.unsplash.com/photo-1600585154526-990dced4db0d?auto=format&fit=crop&w=800&q=80',
    post_content: '<p>Frameless glass assemblies have transformed contemporary architectural spaces from mere functional enclosures into light-filled, open-plan sanctuaries. This article delves into the structural physics behind cantilevered glass canopies, spider-bracket facade engineering, and corrosion-resistant alloys.</p>'
  },
  {
    org_code: 'taiton',
    highlighter: 'Engineering Guide',
    title: 'Acoustic Insulation & Synchronization in Interior Glass Partitions',
    description: 'How synchronised telescopic sliding mechanisms maximize clear openings while ensuring optimum acoustic privacy.',
    written_by: 'Technical Research Lab',
    status: 'ready_to_live',
    primary_image: 'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=800&q=80',
    post_content: '<p>Modern workplace design demands flexibility without compromising acoustical comfort. Synchronized telescopic sliding glass systems allow multiple glass leaves to glide simultaneously with minimal manual effort, latching securely into perimeter sound-dampening seals.</p>'
  }
];

async function seed() {
  const pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 5,
  });

  const connection = await pool.getConnection();
  try {
    console.log('Seeding blogs into tb_web_blogs and tb_web_blog_content...');
    
    // Also support techtrole as an alias if needed so both org codes have data
    const orgCodes = ['taiton', 'techtrole'];

    for (const org of orgCodes) {
      for (const blog of BLOGS_DATA) {
        // Check if blog already exists by title and org
        const [existing] = await connection.query(
          'SELECT id FROM tb_web_blogs WHERE title = ? AND org_code = ?',
          [blog.title, org]
        );

        let blogId;
        if (existing.length > 0) {
          blogId = existing[0].id;
          await connection.query(
            `UPDATE tb_web_blogs SET 
              highlighter = ?, 
              description = ?, 
              written_by = ?, 
              status = ?, 
              content_version = 1,
              updated_at = NOW() 
             WHERE id = ?`,
            [blog.highlighter, blog.description, blog.written_by, blog.status, blogId]
          );
          console.log(`Updated blog ID ${blogId}: "${blog.title}" (${org})`);
        } else {
          const [result] = await connection.query(
            `INSERT INTO tb_web_blogs 
              (org_code, highlighter, title, description, written_by, status, content_version, created_at, updated_at) 
             VALUES (?, ?, ?, ?, ?, ?, 1, NOW(), NOW())`,
            [org, blog.highlighter, blog.title, blog.description, blog.written_by, blog.status]
          );
          blogId = result.insertId;
          console.log(`Inserted blog ID ${blogId}: "${blog.title}" (${org})`);
        }

        // Now upsert tb_web_blog_content
        const [existingContent] = await connection.query(
          'SELECT id FROM tb_web_blog_content WHERE blog_id = ?',
          [blogId]
        );

        if (existingContent.length > 0) {
          await connection.query(
            `UPDATE tb_web_blog_content SET 
              primary_image = ?, 
              post_content = ?, 
              content_version = 1, 
              updated_at = NOW() 
             WHERE blog_id = ?`,
            [blog.primary_image, blog.post_content, blogId]
          );
        } else {
          await connection.query(
            `INSERT INTO tb_web_blog_content 
              (blog_id, primary_image, post_content, content_version, updated_at) 
             VALUES (?, ?, ?, 1, NOW())`,
            [blogId, blog.primary_image, blog.post_content]
          );
        }
      }
    }

    console.log('✅ Successfully seeded all blogs with valid images and rich content!');
  } finally {
    connection.release();
    await pool.end();
  }
}

seed().catch((err) => {
  console.error('❌ Failed to seed blogs:', err);
  process.exit(1);
});
