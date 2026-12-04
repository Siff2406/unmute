const express = require("express");
const db = require("../db");
const requireLogin = require("../middleware/requireLogin");
const FEEDBACK_TYPES = require("../feedbackTypes");
const { awardBadges, getBadgeBoard, markBadgesSeen } = require("../badges");

const router = express.Router();

router.get("/dashboard", requireLogin, async (req, res) => {
  const userId = req.session.user.id;

  // ① สรุปเดือนนี้: ฟีดแบ็กที่ได้รับแยกตามหมวด
  //    DATE_FORMAT(CURDATE(), '%Y-%m-01') = วันที่ 1 ของเดือนนี้
  const [typeRows] = await db.query(
    `SELECT type, COUNT(*) AS total
     FROM feedback
     WHERE receiver_id = ? AND created_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01')
     GROUP BY type`,
    [userId]
  );
  const monthCounts = { appreciation: 0, improvement: 0, encouragement: 0 };
  typeRows.forEach((row) => {
    monthCounts[row.type] = row.total;
  });

  // ② สรุปเดือนนี้: จำนวนบันทึกทบทวน
  const [reflectionRows] = await db.query(
    `SELECT COUNT(*) AS total
     FROM reflections
     WHERE user_id = ? AND created_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01')`,
    [userId]
  );

  // ③ จำนวนกลุ่มที่อยู่ (ถ้า 0 = ผู้ใช้ใหม่ ต้องแนะนำให้เข้ากลุ่มก่อน)
  const [groupRows] = await db.query(
    "SELECT COUNT(*) AS total FROM team_members WHERE user_id = ?",
    [userId]
  );

  // ④ ฟีดแบ็กที่ยังไม่ได้นำไปทบทวน (เรียงใหม่สุดก่อน)
  const [unreflected] = await db.query(
    `SELECT f.id
     FROM feedback f
     WHERE f.receiver_id = ?
       AND NOT EXISTS (SELECT 1 FROM reflections r WHERE r.feedback_id = f.id)
     ORDER BY f.created_at DESC`,
    [userId]
  );

  // ⑤ เป้าหมายล่าสุด = ช่อง "สิ่งที่อยากพัฒนาต่อ" จากบันทึกทบทวนอันล่าสุด
  const [latestRows] = await db.query(
    `SELECT improve, created_at
     FROM reflections
     WHERE user_id = ?
     ORDER BY created_at DESC
     LIMIT 1`,
    [userId]
  );

  // สร้างรายการ "สิ่งที่ควรทำต่อ" ตามสถานะของผู้ใช้ (backend ตัดสินใจ EJS แค่แสดง)
  const todos = [];
  if (groupRows[0].total === 0) {
    todos.push({ text: "สร้างหรือเข้าร่วมกลุ่มแรกของคุณ", href: "/groups" });
  }
  if (res.locals.unreadCount > 0) {
    todos.push({ text: `อ่านฟีดแบ็กใหม่ ${res.locals.unreadCount} รายการ`, href: "/feedback" });
  }
  if (unreflected.length > 0) {
    todos.push({
      text: `ทบทวนฟีดแบ็กที่ยังไม่ได้ทบทวน ${unreflected.length} รายการ`,
      href: `/reflections?feedback=${unreflected[0].id}`,
    });
  }

  // ⑥ ป้ายความสำเร็จ: ดึงก่อน แล้วค่อยตั้งว่า "เห็นแล้ว"
  //    (ถ้าตั้งก่อน หน้านี้จะไม่รู้ว่าอันไหนใหม่ จึงต้องเรียงลำดับแบบนี้)
  //    awardBadges ตรงนี้เป็นตาข่ายกันพลาด: ข้อมูลที่มีอยู่ก่อนเพิ่มระบบป้าย ก็ได้ป้ายครบ
  await awardBadges(userId);
  const badges = await getBadgeBoard(userId);
  const newBadges = badges.filter((badge) => badge.isNew);
  await markBadgesSeen(userId);
  res.locals.newBadgeCount = 0; // เห็นแล้วในหน้านี้ ไม่ต้องขึ้นจุดที่เมนูซ้ำ

  res.render("dashboard", {
    badges: badges,
    newBadges: newBadges,
    monthCounts: monthCounts,
    monthReflections: reflectionRows[0].total,
    types: FEEDBACK_TYPES,
    todos: todos,
    latestGoal: latestRows[0] || null,
  });
});

module.exports = router;
