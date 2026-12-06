const express = require("express");
const db = require("../db");
const requireLogin = require("../middleware/requireLogin");

const router = express.Router();

router.use("/reflections", requireLogin);

// ความยาวบันทึก (ตัวอักษร)
const CONTENT_MAX = 1000;

// หาฟีดแบ็กที่จะนำมาทบทวน ต้องเป็นฟีดแบ็กที่ "ฉัน" ได้รับเท่านั้น
// ถ้าไม่ใช่ของฉันหรือไม่มีอยู่จริง จะได้ null
async function findMyFeedback(feedbackId, userId) {
  if (!Number.isInteger(feedbackId) || feedbackId < 1) return null;

  const [rows] = await db.query(
    "SELECT id, message FROM feedback WHERE id = ? AND receiver_id = ?",
    [feedbackId, userId]
  );
  return rows[0] || null;
}

// แสดงหน้าบันทึกทบทวน: ฟอร์มเขียนใหม่ + บันทึกย้อนหลังทั้งหมดของฉัน
async function renderReflectionsPage(res, userId, options = {}, status = 200) {
  // LEFT JOIN: บันทึกที่ไม่ได้อ้างถึงฟีดแบ็กก็ยังแสดง (feedback_message จะเป็น NULL)
  const [reflections] = await db.query(
    `SELECT r.id, r.content, r.created_at,
            f.message AS feedback_message
     FROM reflections r
     LEFT JOIN feedback f ON f.id = r.feedback_id
     WHERE r.user_id = ?
     ORDER BY r.created_at DESC`,
    [userId]
  );

  res.status(status).render("reflections", {
    reflections: reflections,
    contentMax: CONTENT_MAX,
    linkedFeedback: options.linkedFeedback || null,
    errors: options.errors || [],
    values: options.values || {},
    notice: options.notice || null,
  });
}

// ① หน้าบันทึกทบทวน
//    /reflections?feedback=4 → เขียนบันทึกโดยอ้างถึงฟีดแบ็ก id 4
router.get("/reflections", async (req, res) => {
  const userId = req.session.user.id;
  const linkedFeedback = await findMyFeedback(Number(req.query.feedback), userId);

  let notice = null;
  if (req.query.saved === "1") notice = "บันทึกการทบทวนของคุณเรียบร้อยแล้ว";
  if (req.query.deleted === "1") notice = "ลบบันทึกแล้ว";

  await renderReflectionsPage(res, userId, { linkedFeedback, notice });
});

// ② บันทึกการทบทวน
router.post("/reflections", async (req, res) => {
  const userId = req.session.user.id;

  // รับข้อความจากช่อง <textarea name="content"> (trim = ตัดช่องว่างหัวท้าย)
  const content = (req.body.content || "").trim();
  const values = { content };
  const errors = [];

  // ด่าน ①: ต้องพิมพ์อะไรบ้าง และไม่ยาวเกินกำหนด
  if (content.length === 0) {
    errors.push("กรุณาเขียนบันทึกก่อนกดบันทึก");
  } else if (content.length > CONTENT_MAX) {
    errors.push(`บันทึกต้องไม่เกิน ${CONTENT_MAX} ตัวอักษร`);
  }

  // ด่าน ②: ถ้าอ้างถึงฟีดแบ็ก ฟีดแบ็กนั้นต้องเป็นของฉัน
  let linkedFeedback = null;
  if (req.body.feedbackId) {
    linkedFeedback = await findMyFeedback(Number(req.body.feedbackId), userId);
    if (!linkedFeedback) {
      errors.push("ไม่พบฟีดแบ็กที่ต้องการนำมาทบทวน");
    }
  }

  if (errors.length > 0) {
    return renderReflectionsPage(res, userId, { linkedFeedback, errors, values }, 400);
  }

  await db.query(
    "INSERT INTO reflections (user_id, feedback_id, content) VALUES (?, ?, ?)",
    [userId, linkedFeedback ? linkedFeedback.id : null, content]
  );

  res.redirect("/reflections?saved=1");
});

// ③ ลบบันทึก (ลบได้เฉพาะบันทึกของตัวเอง)
router.post("/reflections/:id/delete", async (req, res) => {
  const userId = req.session.user.id;
  const reflectionId = Number(req.params.id);

  const notFound = () =>
    res.status(404).render("error", {
      title: "ไม่พบบันทึก",
      message: "ไม่พบบันทึกนี้ หรือบันทึกนี้ไม่ใช่ของคุณ",
    });

  // id ต้องเป็นจำนวนเต็มบวก (ถ้าเป็น "abc" → NaN → MySQL error) จึงเช็กก่อนส่งไปฐานข้อมูล
  if (!Number.isInteger(reflectionId) || reflectionId < 1) {
    return notFound();
  }

  // WHERE มีทั้ง id และ user_id: ถ้าเป็นบันทึกของคนอื่น จะลบไม่ได้ 0 แถว
  const [result] = await db.query(
    "DELETE FROM reflections WHERE id = ? AND user_id = ?",
    [reflectionId, userId]
  );

  if (result.affectedRows === 0) {
    return notFound();
  }

  res.redirect("/reflections?deleted=1");
});

module.exports = router;
