// ============================================================
// ป้ายความสำเร็จ (Badges) — ระบบตรวจเงื่อนไขแล้วมอบให้อัตโนมัติ
// ============================================================
// ทุกป้ายใช้กติกาเดียวกัน: ตัวเลข stats[stat] ของผู้ใช้ ถึง goal เมื่อไหร่ = ได้ป้าย
// อยากเพิ่มป้ายใหม่ แค่เพิ่ม 1 บรรทัดในรายการนี้ (ถ้าใช้ตัวเลขใหม่ ต้องเพิ่มใน getBadgeStats ด้วย)
const db = require("./db");

const BADGES = [
  { key: "first_step",   icon: "🌱", label: "ก้าวแรก",        description: "สร้างหรือเข้าร่วมกลุ่มแรก",               stat: "groupCount",  goal: 1 },
  { key: "first_voice",  icon: "🎙️", label: "เปิดไมค์",        description: "ส่งฟีดแบ็กครั้งแรก",                       stat: "sent",        goal: 1 },
  { key: "kind_voice",   icon: "💜", label: "เสียงที่ใจดี",    description: "ส่งคำชื่นชมหรือกำลังใจครบ 5 ครั้ง",        stat: "kindSent",    goal: 5 },
  { key: "open_ears",    icon: "👂", label: "หูที่เปิดกว้าง",  description: "ได้รับฟีดแบ็กครบ 5 ครั้ง",                  stat: "received",    goal: 5 },
  { key: "reflector",    icon: "📓", label: "นักทบทวน",       description: "เขียนบันทึกทบทวนครบ 3 ครั้ง",               stat: "reflections", goal: 3 },
  { key: "team_builder", icon: "🤝", label: "ผู้สร้างทีม",     description: "กลุ่มที่คุณสร้างมีสมาชิกครบ 3 คน",         stat: "biggestTeam", goal: 3 },
];

// นับตัวเลขทั้งหมดที่ป้ายต้องใช้ ในคำสั่ง SQL เดียว (subquery ละ 1 ตัวเลข)
async function getBadgeStats(userId) {
  const [rows] = await db.query(
    `SELECT
       (SELECT COUNT(*) FROM team_members WHERE user_id = ?) AS groupCount,
       (SELECT COUNT(*) FROM feedback WHERE sender_id = ?) AS sent,
       (SELECT COUNT(*) FROM feedback
          WHERE sender_id = ? AND type IN ('appreciation', 'encouragement')) AS kindSent,
       (SELECT COUNT(*) FROM feedback WHERE receiver_id = ?) AS received,
       (SELECT COUNT(*) FROM reflections WHERE user_id = ?) AS reflections,
       -- กลุ่มที่ฉันเป็นเจ้าของ กลุ่มที่สมาชิกเยอะที่สุดมีกี่คน (ไม่มีกลุ่ม = 0)
       (SELECT COALESCE(MAX(member_count), 0) FROM (
          SELECT COUNT(*) AS member_count
          FROM teams t
          JOIN team_members m ON m.team_id = t.id
          WHERE t.owner_id = ?
          GROUP BY t.id
        ) AS owned) AS biggestTeam`,
    [userId, userId, userId, userId, userId, userId]
  );
  // COUNT จาก MySQL อาจมาเป็น string/BigInt จึงแปลงเป็น Number ให้หมด
  const stats = {};
  Object.keys(rows[0]).forEach((name) => {
    stats[name] = Number(rows[0][name]);
  });
  return stats;
}

// หัวใจของระบบ: เรียกทุกครั้งหลังบันทึกข้อมูลที่อาจทำให้ได้ป้าย
// 1) นับตัวเลขล่าสุด  2) เช็กทุกป้ายว่าถึงเป้าหรือยัง  3) บันทึกป้ายที่ถึงเป้า
// INSERT IGNORE + PRIMARY KEY (user_id, badge_key) → ถ้าเคยได้แล้ว MySQL ข้ามให้เอง ไม่ซ้ำ
async function awardBadges(userId) {
  const stats = await getBadgeStats(userId);
  const reached = BADGES.filter((badge) => stats[badge.stat] >= badge.goal);

  for (const badge of reached) {
    await db.query("INSERT IGNORE INTO user_badges (user_id, badge_key) VALUES (?, ?)", [
      userId,
      badge.key,
    ]);
  }
}

// ข้อมูลสำหรับหน้าแดชบอร์ด: ป้ายทุกอัน + ได้แล้วหรือยัง + ความคืบหน้า
async function getBadgeBoard(userId) {
  const stats = await getBadgeStats(userId);
  const [earnedRows] = await db.query(
    "SELECT badge_key, earned_at, is_seen FROM user_badges WHERE user_id = ?",
    [userId]
  );
  const earnedByKey = {};
  earnedRows.forEach((row) => {
    earnedByKey[row.badge_key] = row;
  });

  return BADGES.map((badge) => {
    const earned = earnedByKey[badge.key];
    return {
      ...badge,
      earned: Boolean(earned),
      isNew: Boolean(earned) && !earned.is_seen,
      earnedAt: earned ? earned.earned_at : null,
      progress: Math.min(stats[badge.stat], badge.goal), // เช่น 2 จาก 3
    };
  });
}

// เปิดดูแดชบอร์ดแล้ว = เห็นป้ายใหม่แล้ว
async function markBadgesSeen(userId) {
  await db.query("UPDATE user_badges SET is_seen = TRUE WHERE user_id = ? AND is_seen = FALSE", [
    userId,
  ]);
}

module.exports = { BADGES, awardBadges, getBadgeBoard, markBadgesSeen };
