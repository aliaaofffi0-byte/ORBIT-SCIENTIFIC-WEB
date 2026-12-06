const bcrypt = require('bcryptjs');
const db = require('./connection');

function upsertTier(t) {
  const existing = db.prepare('SELECT id FROM membership_tiers WHERE code = ?').get(t.code);
  if (existing) return;
  db.prepare(`
    INSERT INTO membership_tiers
      (code, name_ar, name_en, monthly_price_cents, annual_price_cents, discount_percent, open_access_level,
       includes_consultations, includes_trips, trip_tier, all_courses_open, referral_enabled, referral_percent, sort_order)
    VALUES (@code, @name_ar, @name_en, @monthly_price_cents, @annual_price_cents, @discount_percent, @open_access_level,
       @includes_consultations, @includes_trips, @trip_tier, @all_courses_open, @referral_enabled, @referral_percent, @sort_order)
  `).run(t);
}

function seed() {
  // ---- Membership tiers (prices match the approved frontend design) ----
  upsertTier({ code: 'bronze', name_ar: 'برونزي', name_en: 'Bronze', monthly_price_cents: 3000, annual_price_cents: 30000,
    discount_percent: 5, open_access_level: 'basic', includes_consultations: 1, includes_trips: 0,
    trip_tier: null, all_courses_open: 0, referral_enabled: 0, referral_percent: 0, sort_order: 1 });
  upsertTier({ code: 'gold', name_ar: 'ذهبي', name_en: 'Gold', monthly_price_cents: 5000, annual_price_cents: 50000,
    discount_percent: 20, open_access_level: 'full', includes_consultations: 1, includes_trips: 1,
    trip_tier: 'gold', all_courses_open: 0, referral_enabled: 0, referral_percent: 0, sort_order: 2 });
  upsertTier({ code: 'diamond', name_ar: 'ماسي', name_en: 'Diamond', monthly_price_cents: 10000, annual_price_cents: 100000,
    discount_percent: 0, open_access_level: 'full', includes_consultations: 1, includes_trips: 1,
    trip_tier: 'diamond', all_courses_open: 1, referral_enabled: 1, referral_percent: 1, sort_order: 3 });

  // ---- Default settings ----
  const settingsDefaults = {
    free_preview_seconds: '120',
    competition_trigger_step: '2',
    competition_time_limit_seconds: '600',
    referral_validity_days: '365',
    platform_name: 'Orbit',
    platform_tagline_ar: 'حيث يلتقي العلم في الطب والتكنولوجيا الحديثة',
    platform_tagline_en: 'Where science meets modern medicine and technology',
  };
  for (const [k, v] of Object.entries(settingsDefaults)) {
    const existing = db.prepare('SELECT key FROM settings WHERE key = ?').get(k);
    if (!existing) db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run(k, v);
  }

  // ---- First admin account (explicit credentials only) ----
  // Never create an administrator from fallback/default credentials.
  const adminExists = db.prepare(`SELECT 1 FROM users WHERE role = 'admin'`).get();
  if (!adminExists) {
    const email = String(process.env.SEED_ADMIN_EMAIL || '').trim().toLowerCase();
    const password = String(process.env.SEED_ADMIN_PASSWORD || '');

    if (email && password) {
      const hash = bcrypt.hashSync(password, 12);
      db.prepare(`
        INSERT INTO users (email, password_hash, first_name, last_name, role, status, locale, referral_code)
        VALUES (?, ?, 'Admin', 'Orbit', 'admin', 'active', 'ar', 'ADMIN001')
      `).run(email, hash);
      console.log(`[seed] created admin account: ${email}`);
    } else {
      console.warn('[seed] admin account not created: set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD explicitly if initialization requires one');
    }
  }

  // ---- Real instructors ----
  const instructorCount = db.prepare('SELECT COUNT(*) c FROM instructors').get().c;
  if (instructorCount === 0) {
    db.prepare(`INSERT INTO instructors (name, name_en, bio, specialty_tag, sort_order) VALUES (?, ?, ?, ?, ?)`)
      .run('د. حذيفة الصالح', 'Dr. Hutheyfa Al-Saleh', 'أستاذ مساعد دكتور في التقطيع النسيجي، يعمل أكاديميًا في جامعة الكوفة، ومدير مختبر يوجين. متخصص في معالجة الأنسجة والتقنيات النسيجية والتشخيص المختبري.', 'التقطيع النسيجي', 1);
    db.prepare(`INSERT INTO instructors (name, name_en, bio, specialty_tag, sort_order) VALUES (?, ?, ?, ?, ?)`)
      .run('أ.م.د. علي هادي النعماني', 'Dr. Ali Hadi Al-Numani', 'أستاذ مساعد دكتور في جامعة الكوفة، حاصل على الدكتوراه في البايوإنفورماتكس، ومتخصص في البيولوجيا الحاسوبية وتحليل البيانات الجينومية وقواعد البيانات الحيوية.', 'البايو إنفورماتكس', 2);
    db.prepare(`INSERT INTO instructors (name, name_en, bio, specialty_tag, sort_order) VALUES (?, ?, ?, ?, ?)`)
      .run('الأستاذ حسين الخفاجي', 'Mr. Hussein Al-Khafaji', 'مهندس تقنيات الاتصالات ومتخصص في الذكاء الاصطناعي وأدواته، ومدير فرع شركة المربع للحلول البرمجية في كربلاء، مع خبرة في الحلول البرمجية والتحول الرقمي وتطوير المشاريع.', 'الذكاء الاصطناعي والتسويق الرقمي', 3);
  }

  // ---- Approved bundled course catalog (idempotent) ----
  // Existing production IDs are preserved by reusing the original primary slugs.
  const instrHutheyfa = db.prepare(`SELECT id FROM instructors WHERE specialty_tag = 'التقطيع النسيجي'`).get();
  const instrAli = db.prepare(`SELECT id FROM instructors WHERE specialty_tag = 'البايو إنفورماتكس'`).get();
  const instrHussein = db.prepare(`SELECT id FROM instructors WHERE specialty_tag = 'الذكاء الاصطناعي والتسويق الرقمي'`).get();

  const approvedCourses = [
    {
      title_ar: 'برنامج معالجة الأنسجة المرضية',
      title_en: 'Pathological Tissue Processing Program',
      slug: 'histopathology-theoretical',
      category: 'علم الأمراض النسيجي',
      price_cents: 30000,
      instructor_id: instrHutheyfa ? instrHutheyfa.id : null,
      description_ar: 'برنامج متكامل يجمع الجانب النظري والتطبيق العملي لمعالجة الأنسجة المرضية، من اختيار العينة وتثبيتها إلى التقطيع والصبغ بـ H&E والكيمياء المناعية وقراءة الشرائح.',
      description_en: 'A complete theoretical and practical program covering pathological tissue processing from sample selection and fixation through sectioning, H&E staining, immunohistochemistry, and slide interpretation.',
      sort_order: 1,
    },
    {
      title_ar: 'البرنامج المتكامل في المعلوماتية الحيوية',
      title_en: 'Complete Bioinformatics Program',
      slug: 'bioinformatics-beginner',
      category: 'المعلوماتية الحيوية',
      price_cents: 15000,
      instructor_id: instrAli ? instrAli.id : null,
      description_ar: 'باقة واحدة تجمع المستوى التأسيسي والمتقدم، من قواعد البيانات وتحليل التسلسلات إلى الطفرات والتعبير الجيني والمسارات الحيوية والتطبيقات الطبية.',
      description_en: 'One complete package combining beginner and advanced levels, from biological databases and sequence analysis to variants, gene expression, pathways, and medical applications.',
      sort_order: 2,
    },
    {
      title_ar: 'برنامج التسويق الرقمي للمشاريع الطبية والعلمية باستخدام الذكاء الاصطناعي',
      title_en: 'Digital Marketing for Medical and Scientific Ventures Using AI',
      slug: 'ai-digital-marketing-startups',
      category: 'التسويق الطبي والعلمي والذكاء الاصطناعي',
      price_cents: 5000,
      instructor_id: instrHussein ? instrHussein.id : null,
      description_ar: 'لا تطلق مشروعك الطبي أو العلمي قبل أن تمتلك خطة واضحة للوصول إلى عملائك. برنامج عملي بإشراف أساتذة مختصين يرافقك في تأسيس المشروع وبناء هويته وخطته التسويقية وإطلاقه، وتستمر المتابعة حتى يبدأ المشروع فعليًا بجذب عملائه الأوائل.',
      description_en: 'Do not launch your medical or scientific venture without a clear client-acquisition plan. This hands-on program, supervised by specialized instructors, supports you through setup, branding, marketing strategy, launch, and continues until the venture begins attracting its first clients.',
      sort_order: 3,
    },
  ];

  const findCourse = db.prepare('SELECT id FROM courses WHERE slug = ?');
  const insertCourse = db.prepare(`
    INSERT INTO courses (title_ar, title_en, slug, description_ar, description_en, price_cents, currency, free_seconds, instructor_id, category, status, sort_order)
    VALUES (@title_ar, @title_en, @slug, @description_ar, @description_en, @price_cents, 'USD', @free_seconds, @instructor_id, @category, 'active', @sort_order)
  `);
  const updateCourse = db.prepare(`
    UPDATE courses SET title_ar=@title_ar, title_en=@title_en, description_ar=@description_ar,
      description_en=@description_en, price_cents=@price_cents, currency='USD', instructor_id=@instructor_id,
      category=@category, status='active', sort_order=@sort_order, free_seconds=@free_seconds
    WHERE slug=@slug
  `);

  for (const course of approvedCourses) {
    const row = { ...course, free_seconds: course.slug === 'bioinformatics-beginner' ? 120 : 600 };
    if (findCourse.get(course.slug)) updateCourse.run(row); else insertCourse.run(row);
  }

  // The former split entries are now included in the bundled programs and are hidden as separate cards.
  db.prepare(`UPDATE courses SET status='archived' WHERE slug IN ('histopathology-practical','bioinformatics-advanced')`).run();

  // Rebuild career tags for the three approved programs without duplicating rows.
  const approvedTagMap = {
    'histopathology-theoretical': ['histopathology', 'medical_labs'],
    'bioinformatics-beginner': ['bioinformatics', 'medical_research'],
    'ai-digital-marketing-startups': ['ai', 'digital_marketing', 'startup_development'],
  };
  const insertApprovedTag = db.prepare('INSERT OR IGNORE INTO course_career_categories (course_id, category) VALUES (?, ?)');
  for (const [slug, cats] of Object.entries(approvedTagMap)) {
    const course = db.prepare('SELECT id FROM courses WHERE slug = ?').get(slug);
    if (course) cats.forEach(cat => insertApprovedTag.run(course.id, cat));
  }

  // ---- Bioinformatics beginner lectures (idempotent) ----
  // Bunny Stream library: 707458
  // The full paid episodes are hosted on Bunny Stream. Only their video GUIDs are
  // stored in the database using the safe marker `bunny:<guid>`.
  // The public introduction remains a physically separate two-minute local file:
  //   media/bioinformatics/lecture-01-preview.mp4
  const bioBeginner = db.prepare(`SELECT id FROM courses WHERE slug = 'bioinformatics-beginner'`).get();
  if (bioBeginner) {
    const lectureRows = [
      {
        title_ar: 'الحلقة الأولى: مقدمة في البايوإنفورماتكس',
        title_en: 'Episode 1: Introduction to Bioinformatics',
        video_url: 'bunny:e055758c-eea5-4659-96bf-0e3750693896',
        preview_video_url: 'bunny:e055758c-eea5-4659-96bf-0e3750693896',
        sort_order: 1,
        duration_seconds: 7054,
      },
      {
        title_ar: 'الحلقة الثانية: البايوإنفورماتكس والجينوميات',
        title_en: 'Episode 2: Bioinformatics and Genomics',
        video_url: 'bunny:67a35b3e-06cc-4d22-92a2-4de2a1872590',
        preview_video_url: null,
        sort_order: 2,
        duration_seconds: 4269,
      },
      {
        title_ar: 'الحلقة الثالثة: مقدمة إلى قاعدة بيانات NCBI',
        title_en: 'Episode 3: Introduction to NCBI Database',
        video_url: 'bunny:e8532371-f5fb-46d1-812b-dbd6071274c9',
        preview_video_url: null,
        sort_order: 3,
        duration_seconds: 0,
      },
    ];

    const existingLecture = db.prepare('SELECT id FROM lectures WHERE course_id = ? AND sort_order = ?');
    const insertLecture = db.prepare(`
      INSERT INTO lectures
        (course_id, title_ar, title_en, video_url, preview_video_url, sort_order, duration_seconds)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const updateLecture = db.prepare(`
      UPDATE lectures SET title_ar = ?, title_en = ?, video_url = ?, preview_video_url = ?, duration_seconds = ?
      WHERE id = ?
    `);

    for (const lecture of lectureRows) {
      const existing = existingLecture.get(bioBeginner.id, lecture.sort_order);
      if (existing) {
        updateLecture.run(
          lecture.title_ar,
          lecture.title_en,
          lecture.video_url,
          lecture.preview_video_url,
          lecture.duration_seconds,
          existing.id
        );
      } else {
        insertLecture.run(
          bioBeginner.id,
          lecture.title_ar,
          lecture.title_en,
          lecture.video_url,
          lecture.preview_video_url,
          lecture.sort_order,
          lecture.duration_seconds
        );
      }
    }

    // Preserve any advanced-level lectures that are merged into this bundled program.
  }

  // Merge legacy split-course lectures and subscriptions into their bundled parent programs.
  const histMain = db.prepare(`SELECT id FROM courses WHERE slug='histopathology-theoretical'`).get();
  const histLegacy = db.prepare(`SELECT id FROM courses WHERE slug='histopathology-practical'`).get();
  const bioMain = db.prepare(`SELECT id FROM courses WHERE slug='bioinformatics-beginner'`).get();
  const bioLegacy = db.prepare(`SELECT id FROM courses WHERE slug='bioinformatics-advanced'`).get();

  const mergeLegacyCourse = db.transaction((mainId, legacyId) => {
    if (!mainId || !legacyId || mainId === legacyId) return;
    const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order),0) m FROM lectures WHERE course_id=?').get(mainId).m;
    db.prepare('UPDATE lectures SET course_id=?, sort_order=sort_order+? WHERE course_id=?').run(mainId, maxOrder + 10, legacyId);
    const legacySubs = db.prepare('SELECT * FROM subscriptions WHERE course_id=?').all(legacyId);
    const insertSub = db.prepare(`INSERT OR IGNORE INTO subscriptions
      (user_id, course_id, status, payment_method, proof_image_url, price_paid_cents, discount_percent_applied, reviewed_by, reviewed_at, rejection_reason, created_at, updated_at)
      VALUES (@user_id, @course_id, @status, @payment_method, @proof_image_url, @price_paid_cents, @discount_percent_applied, @reviewed_by, @reviewed_at, @rejection_reason, @created_at, @updated_at)`);
    for (const sub of legacySubs) insertSub.run({ ...sub, course_id: mainId });
  });
  if (histMain && histLegacy) mergeLegacyCourse(histMain.id, histLegacy.id);
  if (bioMain && bioLegacy) mergeLegacyCourse(bioMain.id, bioLegacy.id);

  // ---- Demo question bank entries for competitions ----
  const qCount = db.prepare('SELECT COUNT(*) c FROM question_bank').get().c;
  if (qCount === 0) {
    const insertQ = db.prepare(`
      INSERT INTO question_bank (question_text_ar, question_text_en, choices_json, correct_index, category)
      VALUES (?, ?, ?, ?, ?)
    `);
    insertQ.run('ما هو العضو المسؤول عن ضخ الدم في جسم الإنسان؟', 'Which organ pumps blood in the human body?',
      JSON.stringify(['الكبد', 'القلب', 'الكلية', 'الرئة']), 1, 'عام');
    insertQ.run('كم عدد الكروموسومات في الخلية البشرية الطبيعية؟', 'How many chromosomes in a normal human cell?',
      JSON.stringify(['42', '44', '46', '48']), 2, 'بيولوجيا');
  }

  console.log('[seed] done');
}

if (require.main === module) {
  seed();
}

module.exports = { seed };
