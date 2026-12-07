const express = require("express");
const db = require("../db");
const requireLogin = require("../middleware/requireLogin");

const router = express.Router();

router.use("/reflections", requireLogin);

const CONTENT_MAX = 1000;

async function findMyFeedback(feedbackId, userId) {
  if (!Number.isInteger(feedbackId) || feedbackId < 1) return null;

  const [rows] = await db.query(
    "SELECT id, message FROM feedback WHERE id = ? AND receiver_id = ?",
    [feedbackId, userId]
  );
  return rows[0] || null;
}

async function renderReflectionsPage(res, userId, options = {}, status = 200) {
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

// บันทึกทบทวน
router.get("/reflections", async (req, res) => {
  const userId = req.session.user.id;
  const linkedFeedback = await findMyFeedback(Number(req.query.feedback), userId);

  let notice = null;
  if (req.query.saved === "1") notice = "บันทึกการทบทวนของคุณเรียบร้อยแล้ว";
  if (req.query.deleted === "1") notice = "ลบบันทึกแล้ว";

  await renderReflectionsPage(res, userId, { linkedFeedback, notice });
});

// เพิ่มบันทึก
router.post("/reflections", async (req, res) => {
  const userId = req.session.user.id;

  const content = (req.body.content || "").trim();
  const values = { content };
  const errors = [];

  // ตรวจข้อมูล
  if (content.length === 0) {
    errors.push("กรุณาเขียนบันทึกก่อนกดบันทึก");
  } else if (content.length > CONTENT_MAX) {
    errors.push(`บันทึกต้องไม่เกิน ${CONTENT_MAX} ตัวอักษร`);
  }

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

// ลบบันทึก
router.post("/reflections/:id/delete", async (req, res) => {
  const userId = req.session.user.id;
  const reflectionId = Number(req.params.id);

  const notFound = () =>
    res.status(404).render("error", {
      title: "ไม่พบบันทึก",
      message: "ไม่พบบันทึกนี้ หรือบันทึกนี้ไม่ใช่ของคุณ",
    });

  if (!Number.isInteger(reflectionId) || reflectionId < 1) {
    return notFound();
  }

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
