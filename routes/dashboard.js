const express = require("express");
const db = require("../db");
const requireLogin = require("../middleware/requireLogin");
const FEEDBACK_TYPES = require("../feedbackTypes");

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

  // ⑤ จำนวนฟีดแบ็กที่ได้รับทั้งหมด (โชว์ที่ลิงก์ "ดูทั้งหมด (N รายการ)")
  const [feedbackTotalRows] = await db.query(
    "SELECT COUNT(*) AS total FROM feedback WHERE receiver_id = ?",
    [userId]
  );

  // ⑥ ฟีดแบ็กล่าสุด 2 รายการ (คอลัมน์เดียวกับหน้าฟีดแบ็ก จึงใช้การ์ด partials/feedback-card ร่วมกันได้)
  //    ไม่ SELECT sender_id เหมือนหน้าฟีดแบ็ก: ฟีดแบ็กไม่ระบุตัวตนจึงไม่มีชื่อผู้ส่งหลุดมาถึงหน้าเว็บ
  const [recentFeedback] = await db.query(
    `SELECT f.id, f.type, f.message, f.is_read, f.created_at,
            t.name AS group_name,
            CASE WHEN f.is_anonymous THEN NULL ELSE sender.display_name END AS sender_name,
            EXISTS (SELECT 1 FROM reflections r WHERE r.feedback_id = f.id) AS reflected
     FROM feedback f
     JOIN users sender ON sender.id = f.sender_id
     JOIN teams t ON t.id = f.team_id
     WHERE f.receiver_id = ?
     ORDER BY f.created_at DESC
     LIMIT 2`,
    [userId]
  );

  // ⑦ กลุ่มที่อยู่ (สูงสุด 4 กลุ่ม) พร้อมจำนวนสมาชิกของแต่ละกลุ่ม
  const [myGroups] = await db.query(
    `SELECT t.id, t.name, COUNT(all_members.user_id) AS member_count
     FROM team_members my
     JOIN teams t ON t.id = my.team_id
     JOIN team_members all_members ON all_members.team_id = t.id
     WHERE my.user_id = ?
     GROUP BY t.id
     ORDER BY t.created_at DESC
     LIMIT 4`,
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

  res.render("dashboard", {
    monthCounts: monthCounts,
    monthReflections: reflectionRows[0].total,
    types: FEEDBACK_TYPES,
    todos: todos,
    feedbackTotal: feedbackTotalRows[0].total,
    recentFeedback: recentFeedback,
    myGroups: myGroups,
    groupCount: groupRows[0].total,
  });
});

module.exports = router;
