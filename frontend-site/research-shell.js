
(function(){
  const AR_TO_EN = {
    'الخدمات':'Services','طلباتي':'My orders','انضم كخبير':'Join as an expert','الإدارة':'Admin',
    'ابدأ مشروعك':'Start your project','أول سوق عراقي متخصص بالخدمات البحثية':'Iraq’s first specialized research services marketplace',
    'خبراء علميون يساعدونك على إنجاز بحثك باحتراف':'Scientific experts who help you complete your research professionally',
    'اختر خبيرًا معتمدًا، اتفق على النطاق والسعر، وادفع بأمان من داخل Orbit.':'Choose a verified expert, agree on scope and price, and pay securely through Orbit.',
    'بحث':'Search','✓ خبراء مدققون':'✓ Verified experts','✓ أموال محمية':'✓ Protected funds','✓ محادثات داخلية':'✓ Internal messaging','✓ دعم ونزاعات':'✓ Support and disputes',
    'اطلب خدمتك خلال دقائق':'Order your service in minutes','1. اختر الخدمة والخبير':'1. Choose the service and expert',
    '2. أرسل تفاصيل المشروع':'2. Send project details','3. استلم العرض وادفع':'3. Receive the offer and pay','4. تابع التنفيذ والتسليم':'4. Track execution and delivery',
    'إرسال طلب جديد':'Create a new request','استكشف الخدمات البحثية':'Explore research services',
    'تصنيفات مصممة لتغطي مراحل البحث من البيانات إلى النشر.':'Categories designed to cover the research journey from data to publication.',
    'خبراء موصى بهم':'Recommended experts','يظهر هنا الخبراء المقبولون والمدققون فقط.':'Only approved and verified experts are shown here.',
    'قدّم كخبير':'Apply as an expert','حماية الدفع':'Payment protection','المبلغ يبقى لدى Orbit حتى إتمام العمل.':'Funds remain protected with Orbit until the work is completed.',
    'اعتماد حقيقي':'Real verification','CV وشهادة وبحوث ونماذج أعمال.':'CV, degree, publications, and portfolio samples.',
    'تواصل منظم':'Organized communication','جميع المحادثات والملفات داخل المنصة.':'All conversations and files stay inside the platform.',
    'حل النزاعات':'Dispute resolution','فريق الإدارة يراجع العرض والتسليم.':'The administration reviews offers and deliveries.',
    'Orbit Scientific — جميع الحقوق محفوظة. يمنع الاتفاق أو الدفع خارج المنصة.':'Orbit Scientific — All rights reserved. Off-platform agreements and payments are prohibited.',
    'لا يوجد خبراء منشورون بعد':'No published experts yet','سيظهر الخبراء بعد موافقة الإدارة وتدقيق رسم الاعتماد.':'Experts will appear after administrative approval and activation-fee verification.',
    '✓ خبير معتمد':'✓ Verified expert','خدمات بحثية متخصصة':'Specialized research services','اطلب عرضًا':'Request a quote','عرض ملف الخبير':'View expert profile',
    'التحليل الإحصائي SPSS وR':'Statistical Analysis — SPSS & R','المراجعة والتحرير باللغة الإنجليزية':'English Editing & Proofreading',
    'تصميم الرسوم والأشكال العلمية':'Scientific Figures Design','تصميم Graphical Abstract':'Graphical Abstract Design',
    'تنسيق رسائل الماجستير والأطاريح':'Thesis & Dissertation Formatting','تنسيق المراجع':'Reference Formatting',
    'المراجعة العلمية والفنية قبل النشر':'Scientific & Technical Pre-publication Review',
    'تنظيف البيانات، الاختبارات، الجداول والنتائج':'Data cleaning, tests, tables, and results',
    'تدقيق وإعادة صياغة أكاديمية':'Academic proofreading and rewriting','أشكال عالية الدقة للنشر':'Publication-ready high-resolution figures',
    'ملخص بصري احترافي':'Professional visual summary','تنسيق كامل حسب دليل الجامعة':'Full formatting according to university guidelines',
    'APA وVancouver وHarvard وغيرها':'APA, Vancouver, Harvard, and more','مراجعة البحث ومتطلبات المجلة':'Review of the manuscript and journal requirements',
    'سوق الخبراء':'Expert Marketplace','السوق':'Marketplace','لوحتي':'My dashboard','العودة إلى Orbit':'Back to Orbit',
    'ابدأ مشروعك مع هذا الخبير':'Start your project with this expert','أرسل التفاصيل والموعد والميزانية. سيصلك عرض رسمي داخل المنصة.':'Send the details, deadline, and budget. You will receive an official offer inside the platform.',
    'طلب خدمة':'Request a service','استشارة أولية':'Initial consultation','لا تظهر بيانات التواصل الشخصية.':'Personal contact details are not displayed.',
    'الدفع حصريًا عبر Orbit.':'Payments are exclusively handled through Orbit.','يمكنك فتح نزاع عند الحاجة.':'You may open a dispute when needed.',
    'الخدمات التي يقدمها':'Services offered','نماذج الأعمال':'Portfolio','آراء العملاء':'Client reviews','نبذة مهنية':'Professional overview',
    'سنوات الخبرة':'Years of experience','الأعمال المكتملة':'Completed orders','متوسط التقييم':'Average rating','معدل الإنجاز':'Completion rate',
    'لا توجد خدمات منشورة':'No published services','لا توجد نماذج عامة حاليًا':'No public portfolio samples yet','لا توجد تقييمات بعد':'No reviews yet',
    'لوحة Orbit Research Experts':'Orbit Research Experts Dashboard','حساب Orbit':'Orbit account','عميل':'Client','خبير':'Expert','نظرة عامة':'Overview',
    'الطلبات والعروض':'Requests & offers','الأعمال والمحادثات':'Orders & messages','لوحة الخبير':'Expert dashboard','الاعتماد':'Verification',
    'مرحبًا بك في سوق الخبراء':'Welcome to the expert marketplace','أدر مشاريعك البحثية من مكان واحد.':'Manage your research projects in one place.',
    'تصفح الخبراء':'Browse experts','الطلبات':'Requests','الأعمال':'Orders','قيد التنفيذ':'In progress','إجمالي القيمة':'Total value',
    'خطوات العمل الذكية':'Smart workflow','اختر الخبير ← أرسل الملفات ← استلم العرض ← ادفع عبر Orbit ← تابع التنفيذ ← وافق أو اطلب تعديلًا.':'Choose an expert ← Send files ← Receive an offer ← Pay through Orbit ← Track progress ← Approve or request a revision.',
    'إنشاء طلب خدمة':'Create a service request','كلما كان الوصف واضحًا كان العرض أدق.':'The clearer the description, the more accurate the offer.',
    'محمي داخل Orbit':'Protected inside Orbit','الخبير':'Expert','الخدمة':'Service','عنوان المشروع':'Project title','التفاصيل':'Details','الموعد':'Deadline',
    'الميزانية المتوقعة':'Expected budget','ملاحظات السرية':'Confidentiality notes','ملفات المشروع':'Project files','إرسال الطلب':'Submit request',
    'إدارة الطلبات والمبيعات والأرباح.':'Manage requests, sales, and earnings.','تحديث ملف الاعتماد':'Update verification profile',
    'طلبات تنتظر عرضًا':'Requests awaiting an offer','صافي مستحقاتك':'Your net earnings','عمولة Orbit':'Orbit commission','قواعد العمل':'Work rules',
    'كل الاتفاقات والتسليمات والدفع داخل Orbit. مشاركة بيانات تواصل خارجية تؤدي إلى تعليق الحساب مؤقتًا لغرض التدقيق.':'All agreements, deliveries, and payments must remain inside Orbit. Sharing external contact details results in temporary account suspension for review.',
    'طلب اعتماد الخبير':'Expert verification application','فتح الاستمارة':'Open application','رسم الاعتماد: 50,000 د.ع':'Verification fee: IQD 50,000',
    'طريقة الدفع':'Payment method','إثبات التحويل':'Payment proof','إرسال الإثبات':'Submit proof','لا توجد طلبات حاليًا.':'No requests at the moment.',
    'لا توجد أعمال حاليًا.':'No active orders at the moment.','إرسال عرض':'Send offer','عرض العروض':'View offers','المحادثة':'Messages','الدفع':'Pay',
    'تسليم العمل':'Deliver work','قبول التسليم':'Approve delivery','طلب تعديل':'Request revision',
    'محادثة الطلب':'Order conversation','إغلاق':'Close','إرسال':'Send','استمارة اعتماد الخبير':'Expert verification application',
    'جميع البيانات الخاصة تستخدم للتدقيق ولا تظهر للعملاء.':'Private information is used for verification and is not shown to clients.',
    'الاسم الرباعي بالعربية *':'Full Arabic name *','الاسم بالإنجليزية':'Name in English','الهاتف للإدارة *':'Phone for administration *','واتساب للإدارة':'WhatsApp for administration',
    'البريد *':'Email *','الدولة والمحافظة':'Country and governorate','اللقب العلمي *':'Academic title *','أعلى شهادة *':'Highest degree *',
    'الاختصاص العام *':'General specialty *','الاختصاص الدقيق *':'Precise specialty *','الجامعة والكلية':'University and college','جهة العمل والمنصب':'Workplace and position',
    'اللغات':'Languages','النبذة المهنية *':'Professional bio *','الخبرة التدريسية والإشرافية':'Teaching and supervision experience',
    'الخدمات التي تقدمها':'Services you offer','الصورة الرسمية *':'Official photo *','CV كامل PDF *':'Complete CV PDF *','الشهادة الأعلى PDF *':'Highest degree PDF *',
    '5 بحوث منشورة PDF على الأقل *':'At least 5 published research PDFs *','3 نماذج أعمال على الأقل *':'At least 3 portfolio samples *',
    'أوافق على عمولة Orbit 35%.':'I agree to Orbit’s 35% commission.','أقر بصحة المعلومات.':'I confirm the accuracy of the information.',
    'أتعهد بعدم مشاركة تواصل أو دفع خارج Orbit.':'I undertake not to share contact or payment information outside Orbit.',
    'إرسال طلب الاعتماد':'Submit verification application','اعتماد مهني وأكاديمي':'Professional and academic verification',
    'حوّل خبرتك العلمية إلى خدمات احترافية':'Turn your scientific expertise into professional services',
    'صفحة خبير موثقة، طلبات حقيقية، دفع محمي، ومستحقات في محفظة Orbit.':'A verified expert profile, real requests, protected payments, and earnings in your Orbit wallet.',
    'الهوية والاتصال':'Identity & contact','المؤهلات الأكاديمية':'Academic qualifications','الخدمات والخبرة':'Services & experience','البحوث والنماذج':'Publications & portfolio','الإقرارات':'Declarations',
    'الدفع 50,000 د.ع لا يظهر إلا بعد الموافقة الأولية.':'The IQD 50,000 fee appears only after preliminary approval.',
    'لوحة الإدارة':'Admin dashboard','صلاحيات كاملة':'Full permissions','لوحة المؤشرات':'Analytics dashboard','طلبات الخبراء':'Expert applications',
    'المدفوعات والأعمال':'Payments & orders','المخالفات':'Violations','المستحقات':'Payouts','النزاعات':'Disputes',
    'مؤشرات Research Experts':'Research Experts metrics','طلبات اعتماد الخبراء':'Expert verification applications','الطلبات والمدفوعات':'Orders & payments',
    'مركز المخالفات':'Violations center','مستحقات الخبراء':'Expert earnings','مركز النزاعات':'Dispute center',
    'طلب معلومات':'Request information','موافقة أولية':'Preliminary approval','رفض':'Reject','تأكيد 50,000 وتفعيل':'Verify IQD 50,000 & activate',
    'تأكيد الدفع وحجزه':'Verify & hold payment','رفع التعليق':'Lift suspension','تثبيت المخالفة':'Confirm violation','إضافة إلى محفظة الخبير':'Credit expert wallet','إصدار قرار':'Issue decision',
    'سجّل دخولك لإكمال الطلب':'Sign in to continue','بعد تسجيل الدخول سنرجعك مباشرة إلى نفس الخطوة بدون ما تعيد أي شيء.':'After signing in, you will return directly to the same step.',
    'البريد الإلكتروني':'Email','كلمة المرور':'Password','رمز التحقق':'Verification code','تسجيل الدخول والمتابعة':'Sign in and continue',
    'إنشاء حساب جديد':'Create a new account','نسيت كلمة المرور؟':'Forgot password?','جارٍ تسجيل الدخول...':'Signing in…',
    'تم تسجيل الدخول بنجاح':'Signed in successfully','بيانات الدخول غير صحيحة':'Incorrect login details',
    'سجّل دخولك حتى تقدم كخبير':'Sign in to apply as an expert','بعد تسجيل الدخول ستفتح الاستمارة فورًا ولن تحتاج للرجوع لأي صفحة.':'After signing in, the application will open immediately.',
    'سجّل دخولك لإرسال الطلب':'Sign in to submit the request','الخبير المحدد محفوظ، وبعد الدخول ستنتقل مباشرة إلى نموذج الطلب.':'Your selected expert is saved; after signing in, you will go directly to the request form.',
    'سجّل دخولك لبدء الاستشارة':'Sign in to start the consultation','بعد الدخول ستكمل مع نفس الخبير مباشرة.':'After signing in, you will continue with the same expert.',
    'سجّل دخولك إلى لوحة Research Experts':'Sign in to the Research Experts dashboard','بعد تسجيل الدخول ستفتح نفس اللوحة ونفس الخطوة مباشرة.':'After signing in, the same dashboard and step will open.',
    'قيد المراجعة':'Under review','موافقة أولية':'Preliminary approval','مقبول ونشط':'Approved & active','مرفوض':'Rejected','موقوف':'Suspended',
    'submitted':'Submitted','under_review':'Under review','needs_information':'Needs information','preliminary_approved':'Preliminary approval',
    'awaiting_activation_payment':'Awaiting activation payment','activation_payment_review':'Payment under review','active':'Active','rejected':'Rejected','suspended':'Suspended',
    'awaiting_payment':'Awaiting payment','payment_review':'Payment under review','paid_escrow':'Paid & held','in_progress':'In progress','delivered':'Delivered',
    'revision_requested':'Revision requested','completed':'Completed','expert_payable':'Expert payable','expert_paid':'Expert paid','dispute':'Dispute','refunded':'Refunded',
    'open':'Open','closed':'Closed','pending':'Pending','paid':'Paid','frozen':'Frozen'
  };
  const EN_TO_AR = Object.fromEntries(Object.entries(AR_TO_EN).map(([a,e])=>[e,a]));
  const PLACEHOLDERS = {
    'ابحث: تحليل SPSS، تحرير إنجليزي، Graphical Abstract...':'Search: SPSS analysis, English editing, Graphical Abstract…',
    'مثال: تحليل بيانات تجربة مختبرية باستخدام SPSS':'Example: Analyze experimental data using SPSS',
    'عدد العينات، المتغيرات، الاختبارات المطلوبة، شكل التسليم...':'Sample size, variables, required tests, and expected deliverables…',
    'بالدينار العراقي':'In Iraqi dinars','اكتب رسالتك داخل Orbit':'Write your message inside Orbit'
  };
  let locale=(window.OrbitI18n&&window.OrbitI18n.getLocale&&window.OrbitI18n.getLocale()) || localStorage.getItem('orbit_locale') || localStorage.getItem('ore_locale') || 'ar'; /* fix78: follow the site-wide language */
  function dynamic(text,to){
    if(to==='en'){
      return text
        .replace(/^\((\d+)\s*طلب مكتمل\)$/,'($1 completed orders)')
        .replace(/^(\d+)\s*سنوات خبرة$/,'$1 years of experience')
        .replace(/^ابتداءً من\s*([\d,]+)\s*د\.ع$/,'Starting at IQD $1')
        .replace(/^([\d,]+)\s*د\.ع$/,'IQD $1')
        .replace(/^الحالة:\s*/,'Status: ')
        .replace(/^درجة التحقق:\s*/,'Verification score: ');
    }
    return text;
  }
  function translateString(value,to){
    const trimmed=value.trim();
    if(!trimmed)return value;
    const map=to==='en'?AR_TO_EN:EN_TO_AR;
    const translated=map[trimmed] || dynamic(trimmed,to);
    if(translated===trimmed)return value;
    return value.replace(trimmed,translated);
  }
  function walk(root=document.body){
    if(!root)return;
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{
      acceptNode(node){
        if(!node.parentElement)return NodeFilter.FILTER_REJECT;
        if(['SCRIPT','STYLE','NOSCRIPT'].includes(node.parentElement.tagName))return NodeFilter.FILTER_REJECT;
        return node.nodeValue.trim()?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_REJECT;
      }
    });
    const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
    nodes.forEach(n=>{n.nodeValue=translateString(n.nodeValue,locale)});
    root.querySelectorAll?.('[placeholder]').forEach(el=>{
      const p=el.getAttribute('placeholder');
      if(locale==='en'&&PLACEHOLDERS[p])el.setAttribute('placeholder',PLACEHOLDERS[p]);
      else if(locale==='ar'){const rev=Object.fromEntries(Object.entries(PLACEHOLDERS).map(([a,e])=>[e,a]));if(rev[p])el.setAttribute('placeholder',rev[p])}
    });
    root.querySelectorAll?.('option').forEach(el=>{el.textContent=translateString(el.textContent,locale)});
  }
  function applyLocale(next=locale){
    locale=next;localStorage.setItem('ore_locale',locale);localStorage.setItem('orbit_locale',locale);
    document.documentElement.lang=locale;document.documentElement.dir=locale==='ar'?'rtl':'ltr';
    document.body?.setAttribute('dir',locale==='ar'?'rtl':'ltr');
    walk(document.body);
    const b=document.getElementById('oreLanguageToggle');if(b)b.textContent=locale==='ar'?'English':'العربية';
    document.dispatchEvent(new CustomEvent('ore:localechange',{detail:{locale}}));
  }
  function controls(){
    if(document.getElementById('oreGlobalControls'))return;
    const wrap=document.createElement('div');wrap.id='oreGlobalControls';wrap.className='ore-global-controls';
    wrap.innerHTML=`<button type="button" id="oreBackButton" aria-label="Back">←</button>
      <a id="oreHomeButton" href="/" aria-label="Exit to main website">×</a>
      <button type="button" id="oreLanguageToggle">${locale==='ar'?'English':'العربية'}</button>`;
    document.body.appendChild(wrap);
    wrap.querySelector('#oreBackButton').onclick=()=>{
      if(history.length>1)history.back();else location.href='/';
    };
    wrap.querySelector('#oreLanguageToggle').onclick=()=>{const n=locale==='ar'?'en':'ar';try{window.OrbitI18n&&window.OrbitI18n.setLocale(n)}catch(_){}applyLocale(n)};(function(){var st=document.createElement('style');st.textContent='#orbit-language-toggle{display:none!important}';document.head.appendChild(st)})();
  }
  let observer;
  function start(){
    controls();applyLocale(locale);
    let translateTimer=null;
    observer=new MutationObserver(records=>{
      if(translateTimer)clearTimeout(translateTimer);
      translateTimer=setTimeout(()=>{
        for(const r of records)for(const n of r.addedNodes)if(n.nodeType===1)walk(n);
      },80);
    });
    observer.observe(document.body,{childList:true,subtree:true});
  }
  window.OREI18N={get locale(){return locale},applyLocale,t:(ar,en)=>locale==='ar'?ar:en,walk};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
