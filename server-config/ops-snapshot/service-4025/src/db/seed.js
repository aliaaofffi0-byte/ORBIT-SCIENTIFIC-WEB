'use strict';
require('dotenv').config();
const bcrypt = require('bcryptjs');
const { db } = require('./runtime');

const services = [['spss-r','التحليل الإحصائي SPSS وR','Statistical Analysis','تحليل البيانات وكتابة النتائج'],['english-editing','المراجعة والتحرير باللغة الإنجليزية','English Editing','تحرير لغوي وأكاديمي'],['figures','تصميم الرسوم والأشكال العلمية','Scientific Figures','رسوم قابلة للنشر'],['graphical-abstract','تصميم Graphical Abstract','Graphical Abstract','ملخص بصري احترافي'],['thesis-formatting','تنسيق الرسائل والأطاريح','Thesis Formatting','تنسيق كامل حسب دليل الجامعة'],['references','تنسيق المراجع','Reference Formatting','APA وVancouver وغيرها'],['prepublication-review','المراجعة قبل النشر','Pre-publication Review','مراجعة علمية وفنية']];

async function seed() {
  const insertService = db.prepare(
    'INSERT OR IGNORE INTO services(slug,name_ar,name_en,description_ar,sort_order) VALUES(?,?,?,?,?)'
  );
  services.forEach((service, index) => insertService.run(...service, index));

  const adminExists = db.prepare("SELECT 1 FROM users WHERE role='admin' LIMIT 1").get();
  if (!adminExists) {
    const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const password = String(process.env.ADMIN_PASSWORD || '');

    if (email && password && !password.includes('CHANGE_THIS')) {
      db.prepare("INSERT INTO users(role,name,email,password_hash) VALUES('admin','Orbit Admin',?,?)")
        .run(email, await bcrypt.hash(password, 12));
      console.log(`[seed] created admin account: ${email}`);
    } else {
      console.warn('[seed] admin account not created: set ADMIN_EMAIL and ADMIN_PASSWORD explicitly if initialization requires one');
    }
  }

  console.log('[seed] done');
}

if (require.main === module) {
  seed()
    .then(() => db.close())
    .catch((error) => {
      console.error('[seed] failed:', error.message);
      try { db.close(); } catch {}
      process.exitCode = 1;
    });
}

module.exports = { seed };
