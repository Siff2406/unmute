const express = require("express");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const db = require("../db");
const { loginLimiter, resetLimiter } = require("../middleware/rateLimit");
const { sendVerifyEmail, sendPasswordResetEmail } = require("../mailer");

const router = express.Router();

// hash ปลอม ใช้ตอนไม่พบอีเมล (อธิบายใน POST /login)
const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString("hex"), 12);

// ลิงก์รีเซ็ตรหัสผ่านใช้ได้กี่นาที
const RESET_MINUTES = 30;

// เก็บ token ในฐานข้อมูลเป็น hash (SHA-256) ไม่เก็บตัวจริง
// ถ้าฐานข้อมูลหลุด คนร้ายก็เอา hash ไปใช้เป็นลิงก์ไม่ได้
function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

// สุ่ม token สำหรับลิงก์ในอีเมล (64 ตัวอักษร) ตัวจริงส่งไปในอีเมล, hash เก็บในฐานข้อมูล
function newToken() {
  return crypto.randomBytes(32).toString("hex");
}

// ① แสดงฟอร์มสมัครสมาชิก
router.get("/register", (req, res) => {
  if (req.session.user) {
    return res.redirect("/dashboard");
  }
  res.render("register", { errors: [], values: {} });
});

// ② รับข้อมูลจากฟอร์ม
router.post("/register", async (req, res) => {
  // อ่านค่าจากฟอร์ม + ตัดช่องว่างหัวท้าย
  const displayName = (req.body.displayName || "").trim();
  const email = (req.body.email || "").trim().toLowerCase();
  const password = req.body.password || "";
  const confirmPassword = req.body.confirmPassword || "";

  // ตรวจข้อมูล
  const errors = [];
  if (displayName.length < 2 || displayName.length > 50) {
    errors.push("ชื่อที่แสดงต้องยาว 2–50 ตัวอักษร");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.push("รูปแบบอีเมลไม่ถูกต้อง");
  }
  if (password.length < 8) {
    errors.push("รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร");
  }
  if (password !== confirmPassword) {
    errors.push("รหัสผ่านทั้งสองช่องไม่ตรงกัน");
  }

  // ล้างบัญชีที่สมัครแล้วไม่ยืนยันเกิน 24 ชั่วโมง (อีเมลปลอม / อีเมลที่ไม่ใช่ของผู้สมัคร)
  await db.query(
    "DELETE FROM users WHERE email_verified_at IS NULL AND created_at < NOW() - INTERVAL 1 DAY"
  );

  // เช็กอีเมลซ้ำ: ซ้ำกับบัญชีที่ "ยืนยันแล้ว" เท่านั้นถึงสมัครไม่ได้
  // ถ้ายังไม่ยืนยัน ให้สมัครทับได้ (เจ้าของอีเมลตัวจริงจะได้ไม่ถูกคนอื่นจองอีเมลไว้)
  let unverifiedUser = null;
  if (errors.length === 0) {
    const [existing] = await db.query("SELECT id, email_verified_at FROM users WHERE email = ?", [email]);
    if (existing.length > 0) {
      if (existing[0].email_verified_at) {
        errors.push("อีเมลนี้ถูกใช้สมัครแล้ว");
      } else {
        unverifiedUser = existing[0];
      }
    }
  }

  // ถ้ามี error ส่งฟอร์มกลับไปพร้อมข้อความ และค่าที่กรอกไว้
  if (errors.length > 0) {
    return res.status(400).render("register", {
      errors: errors,
      values: { displayName, email },
    });
  }

  // ผ่านทุกข้อ: แฮชรหัสผ่าน แล้วบันทึก (email_verified_at ยังเป็น NULL = ยังไม่ยืนยัน)
  const passwordHash = await bcrypt.hash(password, 12);
  const verifyToken = newToken();
  if (unverifiedUser) {
    // สมัครทับบัญชีที่ยังไม่ยืนยัน: ใช้ชื่อ รหัสผ่าน และลิงก์ใหม่ (ลิงก์เก่าใช้ไม่ได้แล้ว)
    await db.query(
      "UPDATE users SET display_name = ?, password_hash = ?, verify_token_hash = ?, created_at = NOW() WHERE id = ?",
      [displayName, passwordHash, hashToken(verifyToken), unverifiedUser.id]
    );
  } else {
    await db.query(
      "INSERT INTO users (display_name, email, password_hash, verify_token_hash) VALUES (?, ?, ?, ?)",
      [displayName, email, passwordHash, hashToken(verifyToken)]
    );
  }

  // ส่งลิงก์ยืนยันอีเมล (เบื้องหลัง) ต้องกดลิงก์ก่อนถึงจะล็อกอินได้
  // → พิสูจน์ว่าอีเมลนี้มีจริง และผู้สมัครเป็นเจ้าของ
  sendVerifyEmail({ to: email, displayName, token: verifyToken });

  res.redirect("/login?registered=1");
});

// ③ แสดงฟอร์มล็อกอิน
router.get("/login", (req, res) => {
  if (req.session.user) {
    return res.redirect("/dashboard");
  }
  // เข้าหน้า login เองจากปุ่ม "เข้าสู่ระบบ" (ไม่ได้ถูก requireLogin ส่งมา)
  // → ลบหน้าที่เคยจดไว้นานแล้วทิ้ง จะได้ไม่พาไปหน้าที่ผู้ใช้ไม่ได้ตั้งใจ
  // (ยกเว้นมาจากหน้าสมัครเสร็จ ?registered=1 ให้เก็บไว้ พาไปหน้าที่ตั้งใจได้ต่อ)
  if (req.query.need !== "1" && req.query.registered !== "1") {
    delete req.session.returnTo;
  }

  res.render("login", {
    error: null,
    values: {},
    registered: req.query.registered === "1",
    verified: req.query.verified === "1", // เพิ่งกดลิงก์ยืนยันอีเมลสำเร็จ
    needLogin: req.query.need === "1", // ถูกส่งมาจาก requireLogin
    passwordReset: req.query.reset === "1", // เพิ่งตั้งรหัสผ่านใหม่สำเร็จ
  });
});

// ④ ตรวจอีเมลและรหัสผ่าน
router.post("/login", async (req, res, next) => {
  const email = (req.body.email || "").trim().toLowerCase();
  const password = req.body.password || "";

  // ด่านกันเดารหัสผ่าน: บัญชีนี้จาก IP นี้ ผิดครบ 5 ครั้งแล้ว → รอ 15 นาที
  const limitKey = `${req.ip}|${email}`;
  if (loginLimiter.isBlocked(limitKey)) {
    return res.status(429).render("login", {
      error: "กรอกรหัสผ่านผิดหลายครั้งเกินไป รอ 15 นาทีแล้วลองใหม่ หรือกด \"ลืมรหัสผ่าน\"",
      values: { email },
      registered: false,
      needLogin: false,
    });
  }

  const [rows] = await db.query(
    "SELECT id, display_name, email, password_hash, email_verified_at FROM users WHERE email = ?",
    [email]
  );
  const user = rows[0];

  // ถึงไม่มีอีเมลนี้ ก็ยัง bcrypt.compare กับ hash ปลอม ให้ใช้เวลาเท่ากัน
  // คนร้ายจะจับเวลาไม่ได้ว่าอีเมลไหนมีในระบบ
  const passwordOk = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);

  if (!user || !passwordOk) {
    loginLimiter.hit(limitKey); // นับครั้งที่ผิด
    return res.status(401).render("login", {
      error: "อีเมลหรือรหัสผ่านไม่ถูกต้อง",
      values: { email },
      registered: false,
      needLogin: false,
    });
  }

  // รหัสถูก แต่ยังไม่ได้กดลิงก์ยืนยันอีเมล → ยังไม่ให้เข้า และส่งลิงก์ใหม่ให้อีกครั้ง
  // (ลิงก์เก่าใช้ไม่ได้แล้ว เพราะ verify_token_hash ถูกเขียนทับ)
  if (!user.email_verified_at) {
    const verifyToken = newToken();
    await db.query("UPDATE users SET verify_token_hash = ? WHERE id = ?", [hashToken(verifyToken), user.id]);
    sendVerifyEmail({ to: user.email, displayName: user.display_name, token: verifyToken });
    return res.status(403).render("login", {
      error: `ยังไม่ได้ยืนยันอีเมล เราส่งลิงก์ยืนยันใหม่ไปที่ ${user.email} แล้ว กดลิงก์ในอีเมลก่อนเข้าสู่ระบบ`,
      values: { email },
      registered: false,
      needLogin: false,
    });
  }

  // หน้าที่ผู้ใช้ตั้งใจจะเข้าก่อนโดนส่งมาล็อกอิน (requireLogin เก็บไว้)
  // ต้องอ่านก่อน regenerate เพราะ regenerate จะล้าง session เก่าทิ้งทั้งหมด
  // รับเฉพาะ path ในเว็บเรา ("/..." แต่ไม่ใช่ "//...") กันการพาไปเว็บอื่น
  const returnTo = req.session.returnTo;
  const safeReturnTo =
    typeof returnTo === "string" && returnTo.startsWith("/") && !returnTo.startsWith("//")
      ? returnTo
      : "/dashboard";

  loginLimiter.reset(limitKey); // ล็อกอินผ่าน ล้างตัวนับ

  // ล็อกอินผ่าน: สร้าง session ใหม่ แล้วเก็บข้อมูลผู้ใช้
  req.session.regenerate((err) => {
    if (err) return next(err);
    req.session.user = { id: user.id, displayName: user.display_name, email: user.email };

    // ไม่ติ๊ก "จดจำการเข้าสู่ระบบ" → คุกกี้หายเมื่อปิดเบราว์เซอร์
    // ติ๊ก → ใช้ maxAge 7 วันตามที่ตั้งไว้ใน app.js
    if (req.body.remember !== "on") {
      req.session.cookie.maxAge = null;
    }

    res.redirect(safeReturnTo);
  });
});

// ⑤ ล็อกเอาต์
router.post("/logout", (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie("unmute.sid");
    res.redirect("/");
  });
});

// ⑥ กดลิงก์ยืนยันอีเมล (จากอีเมลที่ส่งตอนสมัคร)
router.get("/verify-email/:token", async (req, res) => {
  const token = req.params.token;

  // ต้องเป็น token รูปแบบที่เราสร้าง (64 ตัว 0-9 a-f) ถึงจะถามฐานข้อมูล
  // UPDATE เฉพาะแถวที่ hash ตรงกัน แล้วลบ hash ทิ้ง = ลิงก์ใช้ได้ครั้งเดียว
  let affected = 0;
  if (/^[a-f0-9]{64}$/.test(token)) {
    const [result] = await db.query(
      `UPDATE users SET email_verified_at = NOW(), verify_token_hash = NULL
       WHERE verify_token_hash = ? AND email_verified_at IS NULL`,
      [hashToken(token)]
    );
    affected = result.affectedRows;
  }

  if (affected === 0) {
    return res.status(400).render("error", {
      title: "ลิงก์ยืนยันใช้ไม่ได้",
      message: "ลิงก์นี้ถูกใช้ไปแล้วหรือไม่ถูกต้อง ลองเข้าสู่ระบบอีกครั้ง ถ้ายังไม่ได้ยืนยัน ระบบจะส่งลิงก์ใหม่ให้",
    });
  }

  res.redirect("/login?verified=1");
});

// ⑦ ลืมรหัสผ่าน: แสดงฟอร์มกรอกอีเมล
router.get("/forgot-password", (req, res) => {
  res.render("forgot-password", { sent: false, error: null, values: {} });
});

// ⑧ รับอีเมล → สร้างลิงก์รีเซ็ตแล้วส่งอีเมล
router.post("/forgot-password", async (req, res) => {
  const email = (req.body.email || "").trim().toLowerCase();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).render("forgot-password", {
      sent: false,
      error: "รูปแบบอีเมลไม่ถูกต้อง",
      values: { email },
    });
  }

  // จำกัดการขอ: อีเมลเดียวกันจาก IP เดียวกัน ได้ 3 ครั้งใน 15 นาที
  const limitKey = `${req.ip}|${email}`;
  if (resetLimiter.isBlocked(limitKey)) {
    return res.status(429).render("forgot-password", {
      sent: false,
      error: "ขอลิงก์บ่อยเกินไป รอ 15 นาทีแล้วลองใหม่",
      values: { email },
    });
  }
  resetLimiter.hit(limitKey);

  const [rows] = await db.query("SELECT id, display_name FROM users WHERE email = ?", [email]);
  const user = rows[0];

  if (user) {
    // ลบลิงก์เก่าที่ยังไม่ได้ใช้ทิ้ง ให้มีลิงก์ที่ใช้ได้แค่อันล่าสุด
    await db.query("DELETE FROM password_resets WHERE user_id = ?", [user.id]);

    const token = crypto.randomBytes(32).toString("hex"); // ตัวจริง ส่งไปในอีเมล
    await db.query(
      `INSERT INTO password_resets (user_id, token_hash, expires_at)
       VALUES (?, ?, NOW() + INTERVAL ? MINUTE)`,
      [user.id, hashToken(token), RESET_MINUTES]
    );
    sendPasswordResetEmail({ to: email, displayName: user.display_name, token });
  }

  // ตอบเหมือนกันทุกกรณี ไม่ว่ามีอีเมลนี้หรือไม่ (ไม่บอกคนนอกว่าใครเป็นสมาชิก)
  res.render("forgot-password", { sent: true, error: null, values: {} });
});

// หา token ที่ยังใช้ได้: ตรงกับ hash, ยังไม่หมดอายุ, ยังไม่ถูกใช้
async function findValidReset(token) {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const [rows] = await db.query(
    `SELECT id, user_id FROM password_resets
     WHERE token_hash = ? AND expires_at > NOW() AND used_at IS NULL`,
    [hashToken(token)]
  );
  return rows[0] || null;
}

// ⑨ เปิดลิงก์จากอีเมล → ฟอร์มตั้งรหัสผ่านใหม่
router.get("/reset-password/:token", async (req, res) => {
  const reset = await findValidReset(req.params.token);
  res.status(reset ? 200 : 400).render("reset-password", {
    valid: Boolean(reset),
    token: req.params.token,
    errors: [],
  });
});

// ⑩ บันทึกรหัสผ่านใหม่
router.post("/reset-password/:token", async (req, res) => {
  const token = req.params.token;
  const password = req.body.password || "";
  const confirmPassword = req.body.confirmPassword || "";

  const reset = await findValidReset(token);
  if (!reset) {
    return res.status(400).render("reset-password", { valid: false, token, errors: [] });
  }

  const errors = [];
  if (password.length < 8) errors.push("รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร");
  if (password !== confirmPassword) errors.push("รหัสผ่านทั้งสองช่องไม่ตรงกัน");
  if (errors.length > 0) {
    return res.status(400).render("reset-password", { valid: true, token, errors });
  }

  const passwordHash = await bcrypt.hash(password, 12);

  // อัปเดต 2 ตารางพร้อมกัน: เปลี่ยนรหัสผ่าน + ทำให้ลิงก์ใช้ซ้ำไม่ได้
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    // กดลิงก์จากอีเมลได้ = เป็นเจ้าของอีเมลจริง จึงนับเป็นยืนยันอีเมลไปด้วย (ถ้ายังไม่เคยยืนยัน)
    await connection.query(
      "UPDATE users SET password_hash = ?, email_verified_at = COALESCE(email_verified_at, NOW()) WHERE id = ?",
      [passwordHash, reset.user_id]
    );
    await connection.query("UPDATE password_resets SET used_at = NOW() WHERE id = ?", [reset.id]);
    await connection.commit();
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }

  res.redirect("/login?reset=1");
});

module.exports = router;