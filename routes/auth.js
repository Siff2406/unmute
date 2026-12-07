const express = require("express");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const db = require("../db");
const { loginLimiter, resetLimiter } = require("../middleware/rateLimit");
const { sendVerifyEmail, sendPasswordResetEmail } = require("../mailer");

const router = express.Router();

const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString("hex"), 12);

const RESET_MINUTES = 30;

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function newToken() {
  return crypto.randomBytes(32).toString("hex");
}

// สมัครสมาชิก
router.get("/register", (req, res) => {
  if (req.session.user) {
    return res.redirect("/dashboard");
  }
  res.render("register", { errors: [], values: {} });
});

router.post("/register", async (req, res) => {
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

  // ลบบัญชีที่ไม่ยืนยันเกิน 24 ชม.
  await db.query(
    "DELETE FROM users WHERE email_verified_at IS NULL AND created_at < NOW() - INTERVAL 1 DAY"
  );

  // เช็กอีเมลซ้ำ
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

  if (errors.length > 0) {
    return res.status(400).render("register", {
      errors: errors,
      values: { displayName, email },
    });
  }

  // บันทึก
  const passwordHash = await bcrypt.hash(password, 12);
  const verifyToken = newToken();
  if (unverifiedUser) {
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

  // ส่งอีเมลยืนยัน
  sendVerifyEmail({ to: email, displayName, token: verifyToken });

  res.redirect("/login?registered=1");
});

// เข้าสู่ระบบ
router.get("/login", (req, res) => {
  if (req.session.user) {
    return res.redirect("/dashboard");
  }
  if (req.query.need !== "1" && req.query.registered !== "1") {
    delete req.session.returnTo;
  }

  res.render("login", {
    error: null,
    values: {},
    registered: req.query.registered === "1",
    verified: req.query.verified === "1",
    needLogin: req.query.need === "1",
    passwordReset: req.query.reset === "1",
  });
});

router.post("/login", async (req, res, next) => {
  const email = (req.body.email || "").trim().toLowerCase();
  const password = req.body.password || "";

  // จำกัดการเดารหัสผ่าน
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

  const passwordOk = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);

  if (!user || !passwordOk) {
    loginLimiter.hit(limitKey);
    return res.status(401).render("login", {
      error: "อีเมลหรือรหัสผ่านไม่ถูกต้อง",
      values: { email },
      registered: false,
      needLogin: false,
    });
  }

  // ยังไม่ยืนยันอีเมล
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

  // หน้าที่จะพากลับไป
  const returnTo = req.session.returnTo;
  const safeReturnTo =
    typeof returnTo === "string" && returnTo.startsWith("/") && !returnTo.startsWith("//")
      ? returnTo
      : "/dashboard";

  loginLimiter.reset(limitKey);

  req.session.regenerate((err) => {
    if (err) return next(err);
    req.session.user = { id: user.id, displayName: user.display_name, email: user.email };

    if (req.body.remember !== "on") {
      req.session.cookie.maxAge = null;
    }

    res.redirect(safeReturnTo);
  });
});

// ออกจากระบบ
router.post("/logout", (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie("unmute.sid");
    res.redirect("/");
  });
});

// ยืนยันอีเมล
router.get("/verify-email/:token", async (req, res) => {
  const token = req.params.token;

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

// ลืมรหัสผ่าน
router.get("/forgot-password", (req, res) => {
  res.render("forgot-password", { sent: false, error: null, values: {} });
});

router.post("/forgot-password", async (req, res) => {
  const email = (req.body.email || "").trim().toLowerCase();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).render("forgot-password", {
      sent: false,
      error: "รูปแบบอีเมลไม่ถูกต้อง",
      values: { email },
    });
  }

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
    await db.query("DELETE FROM password_resets WHERE user_id = ?", [user.id]);

    const token = crypto.randomBytes(32).toString("hex");
    await db.query(
      `INSERT INTO password_resets (user_id, token_hash, expires_at)
       VALUES (?, ?, NOW() + INTERVAL ? MINUTE)`,
      [user.id, hashToken(token), RESET_MINUTES]
    );
    sendPasswordResetEmail({ to: email, displayName: user.display_name, token });
  }

  res.render("forgot-password", { sent: true, error: null, values: {} });
});

async function findValidReset(token) {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const [rows] = await db.query(
    `SELECT id, user_id FROM password_resets
     WHERE token_hash = ? AND expires_at > NOW() AND used_at IS NULL`,
    [hashToken(token)]
  );
  return rows[0] || null;
}

// ตั้งรหัสผ่านใหม่
router.get("/reset-password/:token", async (req, res) => {
  const reset = await findValidReset(req.params.token);
  res.status(reset ? 200 : 400).render("reset-password", {
    valid: Boolean(reset),
    token: req.params.token,
    errors: [],
  });
});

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

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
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