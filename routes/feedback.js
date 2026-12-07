const express = require("express");
const db = require("../db");
const requireLogin = require("../middleware/requireLogin");
const FEEDBACK_TYPES = require("../feedbackTypes");

const router = express.Router();

router.use("/feedback", requireLogin);

const MESSAGE_MIN = 10;
const MESSAGE_MAX = 500;
const DAILY_LIMIT_PER_PERSON = 3;

async function isMember(teamId, userId) {
  if (!Number.isInteger(teamId) || !Number.isInteger(userId)) return false;
  const [rows] = await db.query(
    "SELECT user_id FROM team_members WHERE team_id = ? AND user_id = ?",
    [teamId, userId]
  );
  return rows.length > 0;
}

async function getMyGroupsWithMembers(userId) {
  const [groups] = await db.query(
    `SELECT t.id, t.name, t.invite_code
     FROM team_members my
     JOIN teams t ON t.id = my.team_id
     WHERE my.user_id = ?
     ORDER BY t.name`,
    [userId]
  );
  const [memberRows] = await db.query(
    `SELECT m.team_id, u.id, u.display_name
     FROM team_members my
     JOIN team_members m ON m.team_id = my.team_id
     JOIN users u ON u.id = m.user_id
     WHERE my.user_id = ? AND m.user_id <> ?
     ORDER BY u.display_name`,
    [userId, userId]
  );
  groups.forEach((group) => {
    group.members = memberRows.filter((row) => row.team_id === group.id);
  });
  return groups;
}

// แสดงหน้าฟีดแบ็ก
async function renderFeedbackPage(res, userId, options = {}, status = 200) {
  const activeType = options.activeType || null;

  // ฟีดแบ็กที่ได้รับ
  let sql = `
    SELECT f.id, f.type, f.message, f.is_read, f.created_at,
           t.name AS group_name,
           CASE WHEN f.is_anonymous THEN NULL ELSE sender.display_name END AS sender_name,
           EXISTS (SELECT 1 FROM reflections r WHERE r.feedback_id = f.id) AS reflected
    FROM feedback f
    JOIN users sender ON sender.id = f.sender_id
    JOIN teams t ON t.id = f.team_id
    WHERE f.receiver_id = ?`;
  const params = [userId];
  if (activeType) {
    sql += " AND f.type = ?";
    params.push(activeType);
  }
  sql += " ORDER BY f.created_at DESC";
  const [feedbackList] = await db.query(sql, params);

  // จำนวนแต่ละหมวด
  const [countRows] = await db.query(
    "SELECT type, COUNT(*) AS total FROM feedback WHERE receiver_id = ? GROUP BY type",
    [userId]
  );
  const counts = { all: 0 };
  countRows.forEach((row) => {
    counts[row.type] = row.total;
    counts.all += row.total;
  });

  // อ่านแล้ว
  const unreadIds = feedbackList.filter((item) => !item.is_read).map((item) => item.id);
  if (unreadIds.length > 0) {
    await db.query(
      "UPDATE feedback SET is_read = TRUE WHERE receiver_id = ? AND id IN (?)",
      [userId, unreadIds]
    );
    res.locals.unreadCount -= unreadIds.length;
  }

  // ข้อมูล pop-up เขียนฟีดแบ็ก
  const groups = await getMyGroupsWithMembers(userId);
  const values = options.values || {};
  const selectedGroup =
    groups.find((group) => group.id === values.groupId) || groups[0] || null;

  res.status(status).render("feedback", {
    feedbackList: feedbackList,
    counts: counts,
    activeType: activeType,
    types: FEEDBACK_TYPES,
    groups: groups,
    selectedGroupId: selectedGroup ? selectedGroup.id : null,
    messageMin: MESSAGE_MIN,
    messageMax: MESSAGE_MAX,
    openSend: options.openSend || false,
    values: values,
    errors: options.errors || [],
    notice: options.notice || null,
  });
}

// หน้าฟีดแบ็ก
router.get("/feedback", async (req, res) => {
  await renderFeedbackPage(res, req.session.user.id, {
    activeType: FEEDBACK_TYPES[req.query.type] ? req.query.type : null,
    openSend: req.query.send === "1",
    values: { groupId: Number(req.query.group), receiverId: Number(req.query.to) },
    notice: req.query.sent === "1" ? "ส่งฟีดแบ็กเรียบร้อยแล้ว ขอบคุณที่ร่วมแบ่งปันความจริงใจ" : null,
  });
});

// ส่งฟีดแบ็ก
router.post("/feedback", async (req, res) => {
  const senderId = req.session.user.id;
  const teamId = Number(req.body.groupId);
  const receiverId = Number(req.body.receiverId);
  const type = req.body.type;
  const message = (req.body.message || "").trim();
  const isAnonymous = req.body.isAnonymous === "on";

  const errors = [];

  // ตรวจข้อมูล
  if (!FEEDBACK_TYPES[type]) {
    errors.push("กรุณาเลือกหมวดหมู่ฟีดแบ็ก");
  }

  if (message.length < MESSAGE_MIN || message.length > MESSAGE_MAX) {
    errors.push(`ข้อความต้องยาว ${MESSAGE_MIN}–${MESSAGE_MAX} ตัวอักษร`);
  }

  if (!Number.isInteger(receiverId)) {
    errors.push("กรุณาเลือกเพื่อนที่จะส่งให้");
  } else if (receiverId === senderId) {
    errors.push("ส่งฟีดแบ็กให้ตัวเองไม่ได้");
  }

  const senderInGroup = await isMember(teamId, senderId);
  if (!senderInGroup) {
    errors.push("คุณไม่ได้เป็นสมาชิกของกลุ่มนี้");
  }

  if (senderInGroup && Number.isInteger(receiverId) && receiverId !== senderId) {
    const receiverInGroup = await isMember(teamId, receiverId);
    if (!receiverInGroup) {
      errors.push("กรุณาเลือกเพื่อนที่อยู่ในกลุ่มนี้");
    }
  }

  if (errors.length === 0) {
    const [countRows] = await db.query(
      `SELECT COUNT(*) AS sentToday
       FROM feedback
       WHERE sender_id = ? AND receiver_id = ? AND team_id = ?
         AND created_at > NOW() - INTERVAL 1 DAY`,
      [senderId, receiverId, teamId]
    );
    if (countRows[0].sentToday >= DAILY_LIMIT_PER_PERSON) {
      errors.push(
        `คุณส่งฟีดแบ็กให้เพื่อนคนนี้ครบ ${DAILY_LIMIT_PER_PERSON} ครั้งใน 24 ชั่วโมงแล้ว ลองใหม่พรุ่งนี้นะ`
      );
    }
  }

  if (errors.length > 0) {
    return renderFeedbackPage(
      res,
      senderId,
      {
        openSend: true,
        errors: errors,
        values: { groupId: teamId, receiverId, type, message, isAnonymous },
      },
      400
    );
  }

  // บันทึก
  await db.query(
    `INSERT INTO feedback (team_id, sender_id, receiver_id, type, message, is_anonymous)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [teamId, senderId, receiverId, type, message, isAnonymous]
  );

  res.redirect("/feedback?sent=1");
});

module.exports = router;
