// ใส่หน้า route ที่ต้องล็อกอินก่อน เช่น router.get("/groups", requireLogin, ...)
function requireLogin(req, res, next) {
  if (!req.session.user) {
    // จำไว้ว่าผู้ใช้ตั้งใจจะเข้าหน้าไหน (เฉพาะการเปิดหน้า GET)
    // พอล็อกอินเสร็จ routes/auth.js จะพากลับมาหน้านี้แทนแดชบอร์ด
    if (req.method === "GET") {
      req.session.returnTo = req.originalUrl;
    }
    // ?need=1 บอกหน้า login ให้ขึ้นข้อความ "เข้าสู่ระบบก่อนนะ"
    return res.redirect("/login?need=1");
  }
  // บอก EJS ว่าเป็น "พื้นที่สมาชิก" → header.ejs/footer.ejs จะใส่แถบเมนูด้านข้างให้
  res.locals.memberArea = true;
  next();
}

module.exports = requireLogin;
