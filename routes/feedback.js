const express = require("express");
const db = require("../db");
const requireLogin = require("../middleware/requireLogin");
const FEEDBACK_TYPES = require("../feedbackTypes");
const { awardBadges } = require("../badges");
const { sendNewFeedbackEmail } = require("../mailer");

const router = express.Router();

// ทุก route ที่ขึ้นต้นด้วย /feedback ต้องล็อกอินก่อน
router.use("/feedback", requireLogin);

const MESSAGE_MIN = 10;
const MESSAGE_MAX = 1000;
const DAILY_LIMIT_PER_PERSON = 3; // ส่งให้คนเดิมในกลุ่มเดิมได้กี่ครั้งต่อ 24 ชั่วโมง

// เช็กว่าผู้ใช้คนนี้เป็นสมาชิกกลุ่มนี้ไหม (true / false)
async function isMember(teamId, userId) {
  const [rows] = await db.query(
    "SELECT user_id FROM team_members WHERE team_id = ? AND user_id = ?",
    [teamId, userId]
  );
  return rows.length > 0;
}

// ดึงกลุ่มทั้งหมดของฉัน พร้อมรายชื่อเพื่อนในแต่ละกลุ่ม (ไม่รวมตัวเอง)
// ใช้ใน pop-up "เขียนฟีดแบ็ก": เลือกกลุ่มแล้วรายชื่อเพื่อนเปลี่ยนตาม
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

// แสดงหน้าฟีดแบ็ก = รายการที่ได้รับ + pop-up เขียนฟีดแบ็ก
// options: activeType, openSend, values, errors, notice
async function renderFeedbackPage(res, userId, options = {}, status = 200) {
  const activeType = options.activeType || null;

  // ① ฟีดแบ็กที่ฉันได้รับ
  // CASE: ถ้าผู้ส่งเลือกไม่ระบุตัวตน ให้ชื่อเป็น NULL ตั้งแต่ใน SQL
  // ไม่ SELECT sender_id ออกมาเลย ข้อมูลผู้ส่งจึงไม่ถึง EJS และไม่อยู่ในหน้าเว็บ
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

  // ② นับจำนวนแยกตามหมวด ไว้แสดงบนแท็บ เช่น "คำชื่นชม (3)"
  const [countRows] = await db.query(
    "SELECT type, COUNT(*) AS total FROM feedback WHERE receiver_id = ? GROUP BY type",
    [userId]
  );
  const counts = { all: 0 };
  countRows.forEach((row) => {
    counts[row.type] = row.total;
    counts.all += row.total;
  });

  // ③ เปิดอ่านแล้ว → เปลี่ยนฟีดแบ็กที่แสดงอยู่เป็น "อ่านแล้ว" อัตโนมัติ
  const unreadIds = feedbackList.filter((item) => !item.is_read).map((item) => item.id);
  if (unreadIds.length > 0) {
    await db.query(
      "UPDATE feedback SET is_read = TRUE WHERE receiver_id = ? AND id IN (?)",
      [userId, unreadIds]
    );
    // ตัวเลขบนเมนูถูกนับไว้ก่อนเข้า route นี้ จึงต้องลดลงเท่าจำนวนที่เพิ่งอ่าน
    res.locals.unreadCount -= unreadIds.length;
  }

  // ④ ข้อมูลสำหรับ pop-up เขียนฟีดแบ็ก
  const groups = await getMyGroupsWithMembers(userId);
  const values = options.values || {};
  // กลุ่มที่เลือกไว้: ต้องเป็นกลุ่มของฉันเท่านั้น ถ้าไม่ได้ระบุให้ใช้กลุ่มแรก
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

// ① หน้าฟีดแบ็ก
//    /feedback                         → ฟีดแบ็กที่ได้รับทั้งหมด
//    /feedback?type=improvement        → เฉพาะหมวดนั้น
//    /feedback?send=1&group=2&to=5     → เปิด pop-up เขียนฟีดแบ็ก เลือกกลุ่มและเพื่อนไว้ให้
//    /feedback?sent=1                  → แจ้งว่าส่งสำเร็จ
router.get("/feedback", async (req, res) => {
  await renderFeedbackPage(res, req.session.user.id, {
    activeType: FEEDBACK_TYPES[req.query.type] ? req.query.type : null,
    openSend: req.query.send === "1",
    values: { groupId: Number(req.query.group), receiverId: Number(req.query.to) },
    notice: req.query.sent === "1" ? "ส่งฟีดแบ็กเรียบร้อยแล้ว ขอบคุณที่ร่วมแบ่งปันความจริงใจ" : null,
  });
});

// ลิงก์เก่า /feedback/new → ส่งต่อไปเปิด pop-up ในหน้าฟีดแบ็ก
router.get("/feedback/new", (req, res) => {
  const group = Number(req.query.group) || "";
  const to = Number(req.query.to) || "";
  res.redirect(`/feedback?send=1&group=${group}&to=${to}`);
});

// ② บันทึกฟีดแบ็ก (ตรวจเงื่อนไขก่อนบันทึกทุกครั้ง)
router.post("/feedback", async (req, res) => {
  const senderId = req.session.user.id;
  const teamId = Number(req.body.groupId);
  const receiverId = Number(req.body.receiverId);
  const type = req.body.type;
  const message = (req.body.message || "").trim();
  const isAnonymous = req.body.isAnonymous === "on"; // checkbox ที่ติ๊กจะส่งค่า "on" มา

  const errors = [];

  // ด่าน ①: หมวดหมู่ต้องเป็น 1 ใน 3 แบบที่กำหนด
  if (!FEEDBACK_TYPES[type]) {
    errors.push("กรุณาเลือกหมวดหมู่ฟีดแบ็ก");
  }

  // ด่าน ②: ความยาวข้อความ
  if (message.length < MESSAGE_MIN || message.length > MESSAGE_MAX) {
    errors.push(`ข้อความต้องยาว ${MESSAGE_MIN}–${MESSAGE_MAX} ตัวอักษร`);
  }

  // ด่าน ③: ห้ามส่งให้ตัวเอง
  // (หน้าเว็บไม่มีชื่อตัวเองให้เลือกอยู่แล้ว แต่คนแก้ฟอร์มเองได้ backend จึงต้องเช็กซ้ำ)
  if (receiverId === senderId) {
    errors.push("ส่งฟีดแบ็กให้ตัวเองไม่ได้");
  }

  // ด่าน ④: ผู้ส่งต้องอยู่ในกลุ่มนี้
  const senderInGroup = await isMember(teamId, senderId);
  if (!senderInGroup) {
    errors.push("คุณไม่ได้เป็นสมาชิกของกลุ่มนี้");
  }

  // ด่าน ⑤: ผู้รับต้องอยู่ในกลุ่มเดียวกัน
  if (senderInGroup && receiverId !== senderId) {
    const receiverInGroup = await isMember(teamId, receiverId);
    if (!receiverInGroup) {
      errors.push("กรุณาเลือกเพื่อนที่อยู่ในกลุ่มนี้");
    }
  }

  // ด่าน ⑥: กันส่งรัว ๆ ให้คนเดิม (สูงสุด 3 ครั้งต่อ 24 ชั่วโมง ต่อกลุ่ม)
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

  // ไม่ผ่าน: แสดงหน้าเดิม เปิด pop-up ค้างไว้ พร้อม error และค่าที่กรอกไว้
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

  // ผ่านทุกด่าน: บันทึก (เก็บ sender_id เสมอ แม้จะเลือกไม่ระบุตัวตน)
  await db.query(
    `INSERT INTO feedback (team_id, sender_id, receiver_id, type, message, is_anonymous)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [teamId, senderId, receiverId, type, message, isAnonymous]
  );

  // อัปเดตข้อมูลที่เกี่ยวข้องอัตโนมัติ: ฟีดแบ็ก 1 ข้อความกระทบ 2 คน
  // ผู้ส่ง (อาจได้ป้าย "เปิดไมค์" / "เสียงที่ใจดี") และผู้รับ (อาจได้ป้าย "หูที่เปิดกว้าง")
  await awardBadges(senderId);
  await awardBadges(receiverId);

  // แจ้งผู้รับทางอีเมลอัตโนมัติ (ส่งเบื้องหลัง ผู้ส่งไม่ต้องรอ)
  // ไม่ระบุตัวตน → ส่ง senderName เป็น null อีเมลจะไม่บอกชื่อ
  const [infoRows] = await db.query(
    `SELECT receiver.email, receiver.display_name AS receiver_name, t.name AS group_name
     FROM users receiver
     JOIN teams t ON t.id = ?
     WHERE receiver.id = ?`,
    [teamId, receiverId]
  );
  const info = infoRows[0];
  sendNewFeedbackEmail({
    to: info.email,
    receiverName: info.receiver_name,
    senderName: isAnonymous ? null : req.session.user.displayName,
    typeLabel: FEEDBACK_TYPES[type].label,
    groupName: info.group_name,
  });

  res.redirect("/feedback?sent=1");
});

module.exports = router;
