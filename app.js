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
app.disable("x-powered-by"); // ไม่บอกคนนอกว่าเว็บนี้ใช้ Express

// บน server จริง (alwaysdata) มี proxy รับ HTTPS อยู่ด้านหน้า
// ต้องบอก Express ให้เชื่อ proxy ไม่งั้นคุกกี้ secure จะไม่ถูกส่ง = ล็อกอินไม่ติด
if (process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}

// ค่าเริ่มต้นที่ header.ejs ต้องใช้ ใส่ไว้ก่อนเลย
// ถ้ามี error ก่อนถึง middleware ด้านล่าง หน้า error ก็ยังแสดงได้
app.use((req, res, next) => {
  res.locals.currentUser = null;
  res.locals.currentPath = req.path;
  res.locals.unreadCount = 0;
  res.locals.newBadgeCount = 0;
  res.locals.csrfToken = "";
  next();
});

app.use(securityHeaders);
app.use(express.static(path.join(__dirname, "public"))); // ส่งไฟล์ในโฟลเดอร์ public (CSS, JS, รูป)
app.use(express.urlencoded({ extended: false, limit: "20kb" })); // อ่านข้อมูลฟอร์มเข้า req.body (จำกัดขนาด)

// ตั้งค่า session ให้เก็บใน MySQL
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

// รู้ว่าใครล็อกอินอยู่ตั้งแต่ตรงนี้ หน้า error จาก CSRF ด้านล่างจะได้แสดงเมนูถูกแบบ
app.use((req, res, next) => {
  res.locals.currentUser = req.session.user || null;
  next();
});

// ทุกฟอร์ม POST ต้องมี CSRF token ที่ถูกต้อง (ดู middleware/security.js)
app.use(csrfProtection);

// ส่งข้อมูลผู้ใช้ที่ล็อกอินอยู่ไปให้ EJS ทุกหน้า
// และนับฟีดแบ็กที่ยังไม่อ่าน ไว้แสดงตัวเลขบนเมนูทุกหน้า
app.use(async (req, res, next) => {
  res.locals.currentUser = req.session.user || null;

  if (req.session.user) {
    const [rows] = await db.query(
      "SELECT COUNT(*) AS unread FROM feedback WHERE receiver_id = ? AND is_read = FALSE",
      [req.session.user.id]
    );
    res.locals.unreadCount = rows[0].unread;

    // ป้ายความสำเร็จที่ได้มาแต่ยังไม่เคยเห็น → ขึ้นจุด "ใหม่" ที่เมนูแดชบอร์ด
    const [badgeRows] = await db.query(
      "SELECT COUNT(*) AS fresh FROM user_badges WHERE user_id = ? AND is_seen = FALSE",
      [req.session.user.id]
    );
    res.locals.newBadgeCount = badgeRows[0].fresh;
  }

  next();
});

// หน้าแรกและหน้าเกี่ยวกับเรา เปิดได้ทุกคน ไม่ต้องล็อกอิน
// (ปุ่มในหน้าแรกจะเปลี่ยนเองตาม currentUser ที่ส่งไปให้ EJS ทุกหน้าแล้ว)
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

// ไม่มี route ไหนตรงกับ URL นี้เลย → หน้า 404
app.use((req, res) => {
  res.status(404).render("error", {
    title: "ไม่พบหน้านี้",
    message: "ลิงก์อาจพิมพ์ผิด หรือหน้านี้ถูกย้ายไปแล้ว",
  });
});

// ตัวจับ error สุดท้าย (มี 4 พารามิเตอร์ Express จึงรู้ว่าเป็นตัวจัดการ error)
// เช่น ฐานข้อมูลล่ม หรือโค้ดพัง → แสดงหน้า error ของเราแทนหน้า error ดิบ ๆ
// รายละเอียด error พิมพ์ลง terminal ให้เราดูเท่านั้น ไม่โชว์ให้ผู้ใช้เห็น
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) {
    return next(err);
  }
  // error ฝั่งผู้ใช้ เช่น ส่งฟอร์มใหญ่เกิน (413) ใช้ status เดิม อย่างอื่นเป็น 500
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  res.status(status).render("error", {
    title: status === 500 ? "ขออภัย ระบบขัดข้อง" : "ส่งข้อมูลไม่สำเร็จ",
    message:
      status === 500
        ? "เกิดข้อผิดพลาดบางอย่าง ลองใหม่อีกครั้งในอีกสักครู่"
        : "ข้อมูลที่ส่งมาไม่ถูกต้องหรือใหญ่เกินไป",
  });
});

// บน server จะได้ PORT มาจากผู้ให้บริการ ในเครื่องเราใช้ 3000
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
