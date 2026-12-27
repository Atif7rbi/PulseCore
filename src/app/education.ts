export const topics = [
  {
    title: "الهضم والامتصاص",
    body: "يُفتّت المضغ الطعام، وتفكّك الإنزيمات مكوّناته إلى جزيئات أصغر. تمتص الأمعاء الدقيقة معظم المغذّيات، وينتقل بعضها إلى الدم وبعضها عبر الجهاز اللمفاوي.",
    source: "NIDDK · الجهاز الهضمي",
    url: "https://www.niddk.nih.gov/health-information/digestive-diseases/digestive-system-how-it-works",
  },
  {
    title: "تنظيم الجلوكوز",
    body: "الجلوكوز أحد مصادر طاقة الخلايا. يساعد الإنسولين على دخول الجلوكوز إلى خلايا عديدة، ويساعد الجلوكاجون الكبد على إطلاق الجلوكوز عند انخفاض مستواه في الدم.",
    source: "Cleveland Clinic · الجليكوجين",
    url: "https://my.clevelandclinic.org/health/body/23509-glycogen",
  },
  {
    title: "الإنسولين",
    body: "يُفرز البنكرياس الإنسولين. يساعد هذا الهرمون الخلايا على استخدام الجلوكوز، ويساهم في تخزين جزء منه. معرفة الوقت منذ الوجبة وحدها لا تكشف مستوى الإنسولين.",
    source: "NIDDK · الجلوكوز والإنسولين",
    url: "https://www.niddk.nih.gov/health-information/diabetes/overview/what-is-diabetes",
  },
  {
    title: "وظائف الكبد",
    body: "يُنتج الكبد العصارة الصفراوية التي تساعد في هضم الدهون. ويخزّن جزءًا من الجلوكوز على شكل جليكوجين، ما يساهم في تنظيم سكر الدم.",
    source: "Cleveland Clinic · الكبد",
    url: "https://my.clevelandclinic.org/health/body/21481-liver",
  },
  {
    title: "الجليكوجين",
    body: "الجليكوجين شكل مخزّن من الجلوكوز. يساعد مخزون الكبد في تنظيم سكر الدم، بينما تستخدم العضلات مخزونها لتوفير الطاقة اللازمة لانقباضها.",
    source: "Cleveland Clinic · الجليكوجين",
    url: "https://my.clevelandclinic.org/health/body/23509-glycogen",
  },
  {
    title: "الطاقة والأيض",
    body: "الأيض هو مجموعة التفاعلات التي تستخدمها الخلايا لتفكيك المواد وبناء مواد جديدة. يحتاج الجسم إلى الطاقة حتى في الراحة، مثلًا للتنفس وعمل القلب.",
    source: "Cleveland Clinic · الأيض",
    url: "https://my.clevelandclinic.org/health/body/21893-metabolism",
  },
  {
    title: "الأحماض الدهنية",
    body: "يُنتج هضم الدهون أحماضًا دهنية وجليسرول. يمكن للخلايا استخدام الأحماض الدهنية مصدرًا للطاقة، وتساعد الدهون الغذائية على امتصاص بعض الفيتامينات.",
    source: "MSD Manuals · المغذّيات",
    url: "https://www.msdmanuals.com/home/disorders-of-nutrition/overview-of-nutrition/carbohydrates%2C-proteins%2C-and-fats",
  },
  {
    title: "الكيتونات",
    body: "الكيتونات مركّبات تنتج عند تفكيك الدهون للحصول على الطاقة. لا يحدد المؤقت وجودها أو مستواها. ويمكن أن يكون تراكمها الشديد خطرًا، خصوصًا لدى المصابين بالسكري.",
    source: "MedlinePlus · الكيتونات في الدم",
    url: "https://medlineplus.gov/lab-tests/ketones-in-blood/",
  },
  {
    title: "الترطيب",
    body: "يساعد الماء في تنظيم حرارة الجسم والتخلّص من الفضلات. تختلف الحاجة إلى السوائل باختلاف النشاط والطقس، وتساهم الأطعمة والمشروبات في كمية السوائل اليومية.",
    source: "CDC · الماء والمشروبات",
    url: "https://www.cdc.gov/healthy-weight-growth/water-healthy-drinks/index.html",
  },
  {
    title: "التغذية والسلامة",
    body: "يدعم تنوّع الأطعمة الحصول على مغذّيات مختلفة. يمكن إنهاء الجلسة في أي وقت. عند الشعور بالتوعك، الأولوية للسلامة وطلب المساعدة عند الحاجة.",
    source: "WHO · التغذية الصحية",
    safety: "https://www.nhs.uk/conditions/dehydration/",
    url: "https://www.who.int/news-room/fact-sheets/detail/healthy-diet",
  },
];
export function rotatingTopic(start: string | undefined, now: number) {
  if (!start) return 0;
  return (
    Math.floor(Math.max(0, now - Date.parse(start)) / 3600000) % topics.length
  );
}
