// Practice profile, built from Dr. Anup Lata's CV.
// Edit this file to change what the About page and the home page say.
// Fees and book prices live in the database and are edited from /admin.

const profile = {
  name: 'Dr. Anup Lata',
  brand: 'KKG AyurYoga',
  tagline: 'Ayurveda physician, yoga educator and public health professional',
  city: 'Panipat, Haryana – 132103',
  phone: process.env.CONTACT_PHONE || '+91 88160 09563',
  email: process.env.CONTACT_EMAIL || 'hitenanup@gmail.com',
  regNo: '21082',
  teacherCode: 'AYPH00012',
  yogaAllianceId: '28307',
  summary:
    'Ayurveda physician, yoga educator and public health professional with training in BAMS, Hospital & Health Care Management, Yoga and Meditation, and a Master of Public Health. Her work spans clinical Ayurveda, government medical service, teaching BAMS students, yoga education, community wellness and health writing.',
  coreAreas: [
    'Ayurveda & clinical practice',
    'Yoga education & wellness',
    'Swasthavritta & preventive health',
    'Public health',
    'Teaching & academic development',
    'Health-care management',
    'Health writing & publications',
  ],
  experience: [
    { role: 'Assistant Professor (Swasthavritta)', org: 'Satya Ayurvedic Medical College', period: 'Dec 2024 – Aug 2026' },
    { role: 'Ayurvedic Medical Officer', org: 'Govt. Ayurvedic Dispensary, Buana Lakhu', period: 'Apr 2020 – Jul 2021' },
    { role: 'Ayurvedic Medical Officer', org: 'Sardana Hospital & Orthopaedic Centre', period: 'Jan 2015 – Feb 2020' },
    { role: 'Private Consultant', org: 'Narayana Ayurvedic, Ahmedabad; Safal; other locations', period: '2006 – 2015' },
    { role: 'Ayurveda & Yoga Consultant', org: 'Medilink Hospital, Ahmedabad', period: 'Jun 2005 – May 2006' },
    { role: 'Ayurveda Medical Officer', org: 'G.C. Gupta Hospital', period: 'Apr 2003 – Mar 2005' },
    { role: 'Faculty for Medical Terminology', org: 'IIMT (Medical Transcription)', period: '2000 – 2001' },
  ],
  education: [
    { title: 'Master of Public Health (MPH)', org: 'MUIT, Lucknow', year: '2022–2024' },
    { title: 'NTET', org: 'NITA, Delhi', year: '2024' },
    { title: 'M.Sc. Preksha Meditation & Yoga', org: 'JVBI, Ladnun', year: '2007–2009' },
    { title: 'Diploma in Yoga', org: 'Gurukul Kangri University, Haridwar', year: '2004' },
    { title: 'PG Diploma in Hospital & Health Care Management', org: 'Symbiosis Centre for Health Care, Pune', year: '2003' },
    { title: 'BAMS', org: 'MDU Rohtak', year: '1997–2001' },
  ],
  training: [
    '500-hour Yoga Teacher Training, Shubh Yoga Foundation – Yoga Alliance certified (YSID 28307), 2022',
    '200-hour Yoga Teacher Training Course, 2022',
    'Pre- & Post-Natal Yoga Teacher Training, 2022',
    'Kids Yoga Instructor Course, 2023–24',
    'Reiki Healing Levels 1, 2 and 3 (2012, 2013, 2014)',
    'Ultrasound Technician Training Program, 80 hours (2001)',
  ],
  articles: [
    'Yoga for Sciatica – Gentle & Effective Yoga (IJCRT, 2026)',
    'Effect of Sour Taste: Soothe Anxiousness (WJPR, Vol. 15, Issue 11, 2026)',
    'IEC in Ayurveda Education: Implementation of NCISM (IJCRT, 2026)',
    'Complementary Yoga Approach for Backache (IJCRT, 2025)',
    'National-level paper presentation, Charak Saptah 2025, Aagaar Foundation',
  ],
  writing: [
    'Articles in Nirala Jog magazine, 1998–2017',
    'Regular Ayurveda columns in Amar Ujala, 2020–2021',
    'Ayurveda article in Dainik Bhaskar, 2002',
    'Best Writer in Herbal World, 2000',
  ],
  recognition: [
    'Certificate of Appreciation, Ministry of AYUSH – every International Day of Yoga since the 6th IDY',
    'Certificate of Appreciation for outstanding service during COVID-19 – CMO, 26 Jan 2021',
    '3rd position, National Yog Sport Championship – Haryana Yog Sport Association, 2017',
    'First position, Panipat District Yogasana Sport Championship (2019, 2022)',
    'Participant, Haryana State Yoga Championship 2023–24',
    'Guest of Honour, Piet Sanskriti Sr. Sec. School, NFL Township – for Ayurveda & Yoga work during COVID-19',
  ],
  workshops: [
    'Workshop on Marma Chikitsa – Lal Bahadur Shastri Mahila Ayurvedic College, 2025',
    'FDP on ICT Tools for Effective Teaching & Learning – Kamla Nehru Vishwavidyalaya, 2022',
    'FDP on Research Methodology – Kamla Nehru Vishwavidyalaya, 2022',
  ],
};

// Seeded once into the database on first start. Fees are in rupees here.
// `modes` lists how a service can be held; without it: online video call. All sessions are online.
const services = [
  // Consultations
  { slug: 'ayurveda-consultation', category: 'consultation', title: 'Ayurveda consultation',
    summary: 'Prakriti and vikriti assessment, diet and herbal guidance for your condition, by text messages or voice call.',
    details: 'A 15-minute one-to-one consultation on WhatsApp text messages or a voice call, covering your health history, prakriti (constitution), current imbalance and lifestyle. You receive a written plan with diet (pathya–apathya), daily routine and, where appropriate, Ayurvedic medicines. Follow-up within 15 days is included.',
    duration: '15 minutes', fee: 1000, sort: 1,
    modes: ['Text messages (WhatsApp chat)', 'Voice call'], where: 'WhatsApp text messages or a voice call' },
  { slug: 'yoga-consultation', category: 'consultation', title: 'Yoga therapy consultation',
    summary: 'A yoga plan for back pain, sciatica, stress, weight, PCOD, diabetes and other conditions.',
    details: 'We assess posture, breathing, mobility and your health goals, then build a practice of asana, pranayama and relaxation you can do at home. Suited to backache, sciatica, anxiety and lifestyle disorders.',
    duration: '45 minutes', fee: 1000, sort: 2 },
  { slug: 'reiki-healing', category: 'consultation', title: 'Reiki healing with consultation',
    summary: 'A Reiki session by a Level 3 practitioner, preceded by a short Ayurvedic consultation.',
    details: 'Each session starts with a brief consultation to understand your concerns, followed by a Reiki healing session. Given as distance Reiki over a video call.',
    duration: '60 minutes', fee: 1500, sort: 3 },

  // Teaching
  { slug: 'ayurveda-teaching', category: 'teaching', title: 'Ayurveda classes',
    summary: 'Foundations of Ayurveda for enthusiasts: doshas, dinacharya, ritucharya, ahara and home remedies.',
    details: 'A monthly course of live classes covering Ayurvedic principles and how to apply them in everyday life. Includes notes and question sessions. Fee is per month (8 classes).',
    duration: '8 classes / month', fee: 4000, sort: 4 },
  { slug: 'yoga-teaching', category: 'teaching', title: 'Yoga classes',
    summary: 'Personal or small-group yoga classes from a Yoga Alliance certified 500-hour teacher.',
    details: 'Structured classes in asana, pranayama, meditation and relaxation, adapted to your level. Fee is per month (12 classes). Online batches by video call.',
    duration: '12 classes / month', fee: 5000, sort: 5 },
  { slug: 'prenatal-yoga', category: 'teaching', title: 'Pre- & post-natal yoga',
    summary: 'Safe yoga and breathing for pregnancy and recovery after childbirth.',
    details: 'Trimester-appropriate practice, breathing and relaxation for expecting mothers, and gentle recovery sessions after delivery. Fee is per month (8 classes).',
    duration: '8 classes / month', fee: 6000, sort: 6 },
  { slug: 'kids-yoga', category: 'teaching', title: 'Kids yoga',
    summary: 'Playful yoga for children to build focus, flexibility and calm.',
    details: 'Age-appropriate yoga through games, stories and breathing exercises. Fee is per month (8 classes).',
    duration: '8 classes / month', fee: 6500, sort: 7 },
  { slug: 'bams-tuition', category: 'teaching', title: 'BAMS student teaching',
    summary: 'Tuition for BAMS students: Swasthavritta, Ashtanga Hridayam, Samhitas, MCQ and exam preparation.',
    details: 'Taught by an Assistant Professor of Swasthavritta and author of BAMS textbooks. Covers syllabus subjects, practical records, viva and MCQ practice for university exams and entrance/competitive tests. Fee is per month.',
    duration: '12 classes / month', fee: 5000, sort: 8 },

  // Dinacharya
  { slug: 'dinacharya-schedule', category: 'dinacharya', title: 'Personal dinacharya schedule',
    summary: 'A written daily routine matched to your prakriti, work hours and season.',
    details: 'After a short consultation you receive a written daily schedule: waking time, cleansing routines, exercise, meal timings, work and sleep, adjusted for your constitution and the current ritu (season).',
    duration: 'Written plan + 30-min call', fee: 700, sort: 9 },
  { slug: 'dinacharya-30-day', category: 'dinacharya', title: '30-day dinacharya programme',
    summary: 'A personal schedule plus weekly check-ins for a month to make the routine stick.',
    details: 'Includes the personal dinacharya schedule, four weekly follow-up calls, adjustments as you go, and seasonal (ritucharya) guidance.',
    duration: '30 days, 4 follow-ups', fee: 2100, sort: 10 },
];

// Books by Dr. Anup Lata. Each is bought from its seller (buyUrl, store); the site only links to it.
// cover: image under public/img/books (optional). formatLabel: shown on the card and book page.
const books = [
  { slug: 'yoga-pranayam-chikitsa-rahasya', subject: 'Yoga therapy', title: 'Yoga and Pranayam Chikitsa Rahasya',
    titleLocal: 'योग एवं प्राणायाम चिकित्सा रहस्य',
    publisher: 'Chaukhambha Orientalia, Varanasi', language: 'Hindi', format: 'print',
    formatLabel: 'Paperback', store: 'Chaukhambha', cover: '/img/books/yoga-pranayam-chikitsa-rahasya.jpg',
    description: 'A Hindi book by Dr. Anup Lata on yoga and pranayama in therapy (chikitsa). A reference book for BAMS Swasthavritta students and for readers who practise yoga for health. Published by Chaukhambha Orientalia, Varanasi.',
    buyUrl: 'https://www.chaukhambha.com/product/yoga-chikitsa-udar-rog-nivaran/' },
  { slug: 'short-notes-rasashastra', subject: 'Rasashastra, BAMS 2nd year', title: 'A Short Notes of Rasashastra',
    titleLocal: 'संक्षिप्त रसशास्त्र',
    publisher: 'Chaukhambha Orientalia, Varanasi', language: 'Hindi', format: 'print',
    formatLabel: 'Paperback', store: 'Chaukhambha', cover: '/img/books/short-notes-rasashastra.jpg',
    description: 'A short, to-the-point study of Rasashastra in Hindi by Dr. Anup Lata, written to help students prepare for entrance exams (प्रवेश परीक्षाओं हेतु रसशास्त्र का सारगर्भित अध्ययन). A textbook for BAMS 2nd year Rasashastra and Bhaishajya Kalpana. Published by Chaukhambha Orientalia, Varanasi, in the Jaikrishnadas Ayurveda Granthmala series (no. 138).',
    buyUrl: 'https://www.chaukhambha.com/product/a-short-notes-of-rasashastra-hindi-2/' },
  { slug: 'ashtanga-hridaya', subject: 'Ayurveda classics, BAMS', title: 'Ashtanga Hridaya',
    titleLocal: 'संक्षिप्त अष्टाङ्गहृदय (सूत्रस्थान)',
    publisher: 'Manakarnika Publication', language: 'Hindi', format: 'print',
    formatLabel: 'Paperback', store: 'Manakarnika', cover: '/img/books/ashtanga-hridaya.jpg',
    description: 'A concise Hindi guide to the Sutrasthana of Ashtanga Hridaya, the classic text of Ayurveda, with objective questions (वस्तुनिष्ठ प्रश्न सहित) for revision and exam practice. By Dr. Anup Lata, for BAMS students. Published by Manakarnika Publication.',
    buyUrl: 'https://www.manakarnikapublication.com/products/ashtangrudya-h-by-dr-anup-lata' },
  { slug: 'bhajan-prabhati', subject: 'Devotional songs', title: 'Bhajan Prabhati Om',
    titleLocal: 'भजन प्रभाती ॐ',
    publisher: 'Randhir Prakashan, Haridwar', language: 'Hindi', format: 'print',
    formatLabel: 'Paperback', store: 'Flipkart', cover: '/img/books/bhajan-prabhati.jpg',
    description: 'A collection of morning bhajans (prabhati) in Hindi, written and compiled by Dr. Anup Lata. Devotional songs for the start of the day, such as “Jeevan mein sachcha dharm”, “Bhagwan teri sharan” and “Uth jaag musafir”. 96 pages. Published by Randhir Prakashan, Haridwar.',
    buyUrl: 'https://www.flipkart.com/bhajan-prabhati-om-morning-sangrah-hindi-book/p/itmd15881ad0a2ed' },
  { slug: 'recognising-ultimate-truth', subject: 'Spirituality', title: 'Recognising Ultimate Truth',
    publisher: 'Kindle Edition', language: 'English', format: 'kindle', formatLabel: 'Kindle eBook', store: 'Amazon',
    cover: '/img/books/recognising-ultimate-truth.jpg',
    description: 'Recognising Self, Ultimate Truth (Solution to Every Problem): a book on spirituality and self-knowledge by Dr. Anup Lata, Ayurvedacharya and M.Sc. Yoga. Available as a Kindle eBook on Amazon. Read it on the free Kindle app on your phone, tablet or computer, or on a Kindle device.',
    buyUrl: 'https://www.amazon.in/RECOGNISING-ULTIMATE-TRUTH-SOLUTION-PROBLEM-ebook/dp/B0B86H1GM2' },
];

module.exports = { profile, services, books };
