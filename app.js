const path = require("path");
const express = require("express");
const session = require("express-session");
const MySQLStore = require("express-mysql-session")(session);
const db = require("./db");
const { securityHeaders, csrfProtection } = require("./middleware/security");
const authRoutes = require("./routes/auth");
const dashboardRoutes = require("./routes/dashboard");
const groupRoutes = require("./routes/groups");
const feedbackRoutes = require("./routes/feedback");
const reflectionRoutes = require("./routes/reflections");

const app = express();

app.set("view engine", "ejs");
app.disable("x-powered-by");

// proxy (alwaysdata)
if (process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}

// ค่าเริ่มต้นสำหรับ header
app.use((req, res, next) => {
  res.locals.currentUser = null;
  res.locals.currentPath = req.path;
  res.locals.unreadCount = 0;
  res.locals.csrfToken = "";
  next();
});

app.use(securityHeaders);
app.use(express.static(path.join(__dirname, "public")));
app.use(express.urlencoded({ extended: false, limit: "20kb" }));

// session (เก็บใน MySQL)
app.use(
  session({
    name: "unmute.sid",
    secret: process.env.SESSION_SECRET,
    store: new MySQLStore({ createDatabaseTable: true }, db),
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 1000 * 60 * 60 * 24 * 7,
    },
  })
);

// ผู้ใช้ที่ล็อกอินอยู่
app.use((req, res, next) => {
  res.locals.currentUser = req.session.user || null;
  next();
});

// CSRF
app.use(csrfProtection);

// จำนวนฟีดแบ็กที่ยังไม่อ่าน
app.use(async (req, res, next) => {
  if (req.session.user) {
    const [rows] = await db.query(
      "SELECT COUNT(*) AS unread FROM feedback WHERE receiver_id = ? AND is_read = FALSE",
      [req.session.user.id]
    );
    res.locals.unreadCount = rows[0].unread;
  }

  next();
});

// หน้าแรก / เกี่ยวกับเรา
app.get("/", (req, res) => {
  res.render("home");
});

app.get("/about", (req, res) => {
  res.render("about");
});

app.use(authRoutes);
app.use(dashboardRoutes);
app.use(groupRoutes);
app.use(feedbackRoutes);
app.use(reflectionRoutes);

// 404
app.use((req, res) => {
  res.status(404).render("error", {
    title: "ไม่พบหน้านี้",
    message: "ลิงก์อาจพิมพ์ผิด หรือหน้านี้ถูกย้ายไปแล้ว",
  });
});

// จัดการ error
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) {
    return next(err);
  }
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  res.status(status).render("error", {
    title: status === 500 ? "ขออภัย ระบบขัดข้อง" : "ส่งข้อมูลไม่สำเร็จ",
    message:
      status === 500
        ? "เกิดข้อผิดพลาดบางอย่าง ลองใหม่อีกครั้งในอีกสักครู่"
        : "ข้อมูลที่ส่งมาไม่ถูกต้องหรือใหญ่เกินไป",
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
