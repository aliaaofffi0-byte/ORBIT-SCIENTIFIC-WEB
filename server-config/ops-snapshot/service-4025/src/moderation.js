const AR='٠١٢٣٤٥٦٧٨٩';
function nd(v=''){return String(v).replace(/[٠-٩]/g,d=>String(AR.indexOf(d)))}
function norm(v=''){return nd(v).toLowerCase().replace(/[\u200b-\u200f\u202a-\u202e]/g,'').replace(/\s+/g,' ').trim()}
const words=['واتس','واتساب','whatsapp','wa.me','تليكرام','تلغرام','تيليجرام','telegram','t.me','رقمي','معرفي','يوزر','راسلني خاص','تواصل خاص','اتصل بي','حول مباشرة','تحويل مباشر','بطاقتي','محفظتي','iban','visa','mastercard','gmail','yahoo','outlook','instagram','facebook','linkedin','discord','skype'];
const numwords=['صفر','واحد','اثنين','اثنان','ثلاثة','اربعة','أربعة','خمسة','ستة','سبعة','ثمانية','تسعة','zero','one','two','three','four','five','six','seven','eight','nine'];
const phone=/(?:\+?\d[\s\-().]*){8,16}/, email=/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i, user=/(^|\s)@[a-z0-9_]{4,}/i, url=/(https?:\/\/|www\.)\S+/i, card=/(?:\d[\s-]*){13,19}/;
function inspectMessage(message,recent=[]){
 const c=norm(message), h=recent.slice(-8).map(norm).join(' '), j=`${h} ${c}`, reasons=[];
 if(email.test(c))reasons.push('email'); if(user.test(c))reasons.push('username');
 if(url.test(c)&&words.some(w=>c.includes(w)))reasons.push('contact_link');
 if(phone.test(c))reasons.push('phone'); if(card.test(c))reasons.push('payment_card');
 if(words.some(w=>c.includes(w)))reasons.push('contact_language');
 const digits=nd(j).replace(/\D/g,'');
 if(digits.length>=9&&digits.length<=48&&words.some(w=>j.includes(w)))reasons.push('split_number');
 if(numwords.filter(w=>j.includes(w)).length>=5&&words.some(w=>j.includes(w)))reasons.push('number_words');
 const scientific=/^(?:\s*(?:n\s*=\s*\d+|p\s*[<=>]\s*0?\.\d+|\d+\s*x|q[1-4]|20\d{2})[\s,;.]*)+$/i.test(c);
 return {blocked:reasons.length>0&&!scientific,reasons:[...new Set(reasons)]}
}
module.exports={inspectMessage};