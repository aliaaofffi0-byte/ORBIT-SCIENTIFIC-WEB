// fix83: publish weekly journal issue 2026-1 (runs as the app user, inside /root/backend)
const Database=require('/root/backend/node_modules/better-sqlite3');
const db=new Database(process.argv[2]);
const [cover,pdf]=[process.argv[3],process.argv[4]];
const ex=db.prepare("SELECT id,status FROM magazine_issues WHERE slug='weekly-2026-1' OR (year=2026 AND issue_number=1)").get();
if(ex){ console.log('  STOP: issue 2026-1 already exists (id '+ex.id+', '+ex.status+') — nothing changed'); process.exit(0); }
const admin=db.prepare("SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1").get();
const A=admin?admin.id:null;
const tx=db.transaction(()=>{
  db.prepare("UPDATE magazine_issues SET featured=0 WHERE featured=1").run();
  const r=db.prepare(`INSERT INTO magazine_issues(issue_number,year,slug,title_ar,title_en,subtitle_ar,subtitle_en,description_ar,description_en,editor_note_ar,editor_note_en,category_ar,category_en,tags,cover_file,pdf_file,pages_count,publish_date,status,featured,allow_download,require_login,created_by,updated_by,published_at)
   VALUES(1,2026,'weekly-2026-1',?,?,?,?,?,?,?,?,?,?,?,?,?,36,'2026-12-21','published',1,1,0,?,?,datetime('now'))`).run(
   'من مياه الرافدين إلى مختبرات الطب الحديث',
   'From the Waters of Mesopotamia to Modern Medicine Labs',
   'العدد الأول: التلوث البيئي وصحة الإنسان والعلاجات المستجدة',
   'Issue 1: environmental pollution, human health and new therapies',
   'العدد الأول من المجلة العلمية الأسبوعية لأوربت. بحث العدد مراجعة عراقية محكّمة من جامعة الكوفة عن تلوث الأسماك والإنسان بالعناصر الثقيلة، منشورة كاملة، مع ملخصات مبسطة لأبحاث حديثة: العناصر الثقيلة في الفرات، اللدائن الدقيقة، علاج مناعي لألزهايمر، دواء Mim8 للهيموفيليا A، وتجربة SURPASS-CVOT للسكري والقلب.',
   'Issue 1 of the Orbit weekly scientific journal. Lead paper: a peer-reviewed Iraqi review from the University of Kufa on heavy metal pollution in fish and humans (full text), with plain-language summaries of recent research on the Euphrates, microplastics, Alzheimer immunotherapy, Mim8 for hemophilia A and the SURPASS-CVOT trial.',
   'صحة الإنسان تبدأ من بيئته وغذائه، وتمتد إلى ما تقدمه المختبرات اليوم من علاجات جديدة. الملخصات مبسطة لأغراض تعليمية ولا تغني عن قراءة البحث الأصلي.',
   'Human health starts with environment and food and extends to the new therapies coming out of labs today. Summaries are simplified for education and do not replace the original papers.',
   'الطب الحديث والبيئة','Modern medicine and environment',
   'heavy metals,fish,Iraq,Euphrates,microplastics,Alzheimer,hemophilia,diabetes',
   cover,pdf,A,A);
  const id=r.lastInsertRowid;
  const art=db.prepare("INSERT INTO magazine_articles(issue_id,sort_order,title_ar,title_en,author_ar,author_en,summary_ar,summary_en,category_ar,category_en,page_from,page_to) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)");
  const L=[
   [1,'تلوث الأسماك والإنسان بالعناصر الثقيلة: مراجعة شاملة من التراكم الحيوي إلى السميّة','Heavy Metal Pollution in Fish and Humans: A Comprehensive Review from Bioaccumulation to Toxicity','علياء مجيد رشيد، علا الزبيبي، علي عبد الرضا الدرويش — جامعة الكوفة','Alyaa Majeed Rashid, Aoula Al-Zebeeby, Ali A.R. AL-Darwesh — University of Kufa','مراجعة لمصادر العناصر الثقيلة وتراكمها في الأسماك وانتقالها للإنسان، مع تركيز على دجلة والفرات والأهوار والأسواق العراقية. النص الكامل (EJABF 30(4):185–212) من الصفحة 9.','Review of heavy metal sources, accumulation in fish and transfer to humans, focused on Iraq. Full text (EJABF 30(4):185–212) from page 9.','بحث العدد','Lead paper',3,36],
   [2,'العناصر الثقيلة في مياه ورواسب الفرات عند مدينة الحمزة','Heavy metals in water and sediment of the Euphrates at Al-Hamza City','Al-Safi وآخرون (2026)','Al-Safi et al. (2026)','ملخص دراسة عن العناصر الثقيلة كضغوط سمية مستمرة على نهر الفرات جنوب العراق.','Summary: heavy metals as persistent stressors in the Euphrates, southern Iraq.','بيئة العراق','Iraq environment',4,4],
   [3,'اللدائن الدقيقة: سميّة متعددة الأعضاء والتداخل بين الأعضاء','Microplastic-induced multi-organ toxicity','Zheng وآخرون (2026)','Zheng et al. (2026)','ملخص مراجعة عن أضرار اللدائن الدقيقة على أعضاء متعددة وحملها لملوثات مثل العناصر الثقيلة.','Summary of a review on multi-organ toxicity of microplastics.','الصحة العامة','Public health',5,5],
   [4,'ألزهايمر: علاج مناعي بجسم مضاد قصير الأمد لـ PD-L1','Short-lived anti-PD-L1 antibody in Alzheimer disease (phase 1b)','Croese وآخرون (2026)','Croese et al. (2026)','ملخص تجربة أولى على البشر: الدواء مقبول التحمل مع إشارات استكشافية، والتجربة لم تصمم لإثبات الفاعلية.','Summary of a first-in-human phase 1b trial.','علم الأعصاب','Neuroscience',6,6],
   [5,'الهيموفيليا A: الوقاية بالجسم المضاد Mim8','Mim8 prophylaxis in hemophilia A (FRONTIER2)','NEJM 2026','NEJM 2026','ملخص تجربة من المرحلة الثالثة على 254 مريضاً: انخفاض كبير في النزف مع حقن أسبوعية أو شهرية تحت الجلد.','Summary of a phase 3 trial in 254 patients.','أمراض الدم','Hematology',7,7],
   [6,'السكري والقلب: تيرزيباتايد مقابل دولاغلوتايد (SURPASS-CVOT)','Tirzepatide vs dulaglutide (SURPASS-CVOT)','NEJM 2025','NEJM 2025','ملخص تجربة على أكثر من 13 ألف مريض: تيرزيباتايد ليس أقل فاعلية قلبياً من دولاغلوتايد.','Summary of SURPASS-CVOT.','السكري والقلب','Diabetes and heart',8,8]
  ];
  for(const a of L) art.run(id,...a);
  return id;
});
const id=tx();
const row=db.prepare("SELECT id,status,featured FROM magazine_issues WHERE id=?").get(id);
console.log('  PASS issue added: id '+row.id+' status '+row.status+' featured '+row.featured+' articles '+db.prepare('SELECT COUNT(*) c FROM magazine_articles WHERE issue_id=?').get(id).c);
