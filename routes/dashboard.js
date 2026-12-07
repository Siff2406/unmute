const express = require("express");
const db = require("../db");
const requireLogin = require("../middleware/requireLogin");
const FEEDBACK_TYPES = require("../feedbackTypes");

const router = express.Router();

router.get("/dashboard", requireLogin, async (req, res) => {
  const userId = req.session.user.id;

  // สรุปเดือนนี้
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

  const [reflectionRows] = await db.query(
    `SELECT COUNT(*) AS total
     FROM reflections
     WHERE user_id = ? AND created_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01')`,
    [userId]
  );

  // จำนวนกลุ่ม
  const [groupRows] = await db.query(
    "SELECT COUNT(*) AS total FROM team_members WHERE user_id = ?",
    [userId]
  );

  // ฟีดแบ็กที่ยังไม่ได้ทบทวน
  const [unreflected] = await db.query(
    `SELECT f.id
     FROM feedback f
     WHERE f.receiver_id = ?
       AND NOT EXISTS (SELECT 1 FROM reflections r WHERE r.feedback_id = f.id)
     ORDER BY f.created_at DESC`,
    [userId]
  );

  // จำนวนฟีดแบ็กทั้งหมด
  const [feedbackTotalRows] = await db.query(
    "SELECT COUNT(*) AS total FROM feedback WHERE receiver_id = ?",
    [userId]
  );

  // ฟีดแบ็กล่าสุด
  const [recentFeedback] = await db.query(
    `SELECT f.id, f.type, f.message, f.is_read, f.created_at,
            t.name AS group_name,
            CASE WHEN f.is_anonymous THEN NULL ELSE sender.display_name END AS sender_name
     FROM feedback f
     JOIN users sender ON sender.id = f.sender_id
     JOIN teams t ON t.id = f.team_id
     WHERE f.receiver_id = ?
     ORDER BY f.created_at DESC
     LIMIT 2`,
    [userId]
  );

  // กลุ่มของฉัน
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

  // สิ่งที่ควรทำต่อ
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
