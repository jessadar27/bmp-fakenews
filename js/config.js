/**
 * การตั้งค่าหลักของแอป BMP Fake News Week (โรงเรียนเบญจมเทพอุทิศจังหวัดเพชรบุรี)
 * คุณครูสามารถแก้ไข URL ของ Google Apps Script หรือเกณฑ์คะแนนได้ที่ไฟล์นี้โดยตรง
 */
window.BMP_CONFIG = {
  appTitle: "จับโป๊ะข่าวปลอม · ม.3",
  schoolName: "โรงเรียนเบญจมเทพอุทิศจังหวัดเพชรบุรี",
  schoolShort: "BMP",
  subjectLabel: "วิทยาการคำนวณ ม.3 · ว 4.2 ม.3/3, ม.3/4",
  mentorName: "ครูเจษ",
  mentorRole: "คอมพิวเตอร์ BMP",

  // ใส่ URL ของ Google Apps Script Web App ที่ Deploy แล้ว (ลงท้ายด้วย /exec)
  // หรือให้ครูกดตั้งค่าจากปุ่ม "ตั้งค่าครู" ในหน้าแรกของแอป (บันทึกใน localStorage ของเครื่อง)
  googleSheetsUrl: "https://script.google.com/macros/s/AKfycbw9-n0WUfGKiJU7xlZSWYGzRmiZlLe1-rezp_OmozgCaqHkrBq3bcuy5V0_xodI3TzU/exec",

  // คีย์เก็บข้อมูลในเครื่อง (ไม่ส่งออกนอกจากตอนนักเรียนกดส่งคะแนน)
  storageKey: "bmp_fakenews_state_v1",
  teacherSettingsKey: "bmp_fakenews_teacher_settings_v1",
  historyQueueKey: "bmp_fakenews_pending_sheets_v1",

  // ค่าเริ่มต้นของเกม
  startingTrust: 100,
  dailyChecks: 2,

  // เกณฑ์คะแนน
  scoring: {
    feedCorrect: 5,
    feedWrong: -5,
    feedLikeFake: -2,
    feedLikeReal: 1,
    feedShareFake: -10,
    feedShareWarning: 4,
    feedShareReal: 2,
    scenarioCorrect: 10,
    scenarioWrong: -5,
    verifyUseful: 5,
    verifyIrrelevant: 0,
    verifySuspicious: -5,
    trustPenaltyFeedShareFake: -12,
    trustPenaltyFeedWrong: -4,
    trustPenaltyScenarioWrong: -15,
    trustBonusCorrect: 2
  },

  // ฉายาผู้เล่นตามคะแนนและอัตราความแม่นยำ
  titles: [
    { minStars: 3, minTrust: 85, name: "สุดยอดนักสืบสื่อ BMP", badge: "🏆", desc: "วิเคราะห์แม่นยำ ไม่ตกเป็นเหยื่อข่าวปลอม และรับผิดชอบต่อสังคมได้ดีเยี่ยม" },
    { minStars: 3, minTrust: 0, name: "นักสืบข่าวสายรอบคอบ", badge: "🛡️", desc: "แยกแยะข่าวได้เฉียบคม แม้จะมีพลาดบ้างแต่แก้สถานการณ์ได้ดี" },
    { minStars: 2, minTrust: 0, name: "สายเช็กชัวร์กำลังโต", badge: "🔎", desc: "เริ่มจับสังเกตข่าวปลอมได้หลายรูปแบบ ลองเช็กแหล่งที่มามากขึ้นอีกนิดจะเป๊ะเลย" },
    { minStars: 1, minTrust: 0, name: "นักอ่านข่าวฝึกหัด", badge: "🌱", desc: "ยังเผลอเชื่อข่าวปั่นอารมณ์อยู่บ้าง ลองทบทวนสูตร “หยุด-ส่อง-เช็ก-คิด-ช่วย” แล้วเล่นใหม่อีกครั้งนะ" }
  ]
};
