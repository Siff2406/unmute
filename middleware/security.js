const crypto = require("crypto");

// ============================================================
// ① Security headers: บอกเบราว์เซอร์ให้ป้องกันการโจมตีพื้นฐาน
// ============================================================
function securityHeaders(req, res, next) {
  res.set({
    // อนุญาตให้โหลดไฟล์จากเว็บเราเอง + ฟอนต์จาก Google เท่านั้น
    // script-src 'self' = ห้ามรัน JavaScript ที่ฝังในหน้า (กัน XSS อีกชั้น)
    "Content-Security-Policy":
      "default-src 'self'; " +
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
      "font-src 'self' https://fonts.gstatic.com; " +
      "img-src 'self' data:; script-src 'self'; object-src 'none'; " +
      "base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff", // ห้ามเดาชนิดไฟล์เอง
    "X-Frame-Options": "DENY", // ห้ามเว็บอื่นเอาเว็บเราไปใส่ใน <iframe> (กันหลอกให้กด)
    "Referrer-Policy": "same-origin", // ไม่ส่ง URL ของเราไปให้เว็บอื่น
  });
  next();
}

// ============================================================
// ② CSRF: กันเว็บอื่นแอบส่งฟอร์มมาที่เว็บเราแทนผู้ใช้
// ============================================================
// หลักการ: ทุก session มี "รหัสลับ" (token) 1 ตัว
//   - EJS ใส่ token ไว้ในฟอร์มทุกฟอร์มเป็น <input type="hidden" name="_csrf">
//   - ตอนส่งฟอร์ม (POST) เช็กว่า token ที่ส่งมา ตรงกับใน session ไหม
//   เว็บอื่นอ่าน token ในหน้าเว็บเราไม่ได้ จึงปลอมฟอร์มที่ผ่านการตรวจไม่ได้
function newCsrfToken() {
  return crypto.randomBytes(32).toString("hex");
}

function csrfProtection(req, res, next) {
  if (!req.session.csrfToken) {
    req.session.csrfToken = newCsrfToken();
  }
  res.locals.csrfToken = req.session.csrfToken; // ส่งให้ EJS ทุกหน้า

  if (req.method === "POST") {
    const sent = req.body && req.body._csrf;
    const expected = req.session.csrfToken;
    // timingSafeEqual = เทียบแบบใช้เวลาเท่ากันเสมอ คนร้ายจับเวลาเดาทีละตัวไม่ได้
    const ok =
      typeof sent === "string" &&
      sent.length === expected.length &&
      crypto.timingSafeEqual(Buffer.from(sent), Buffer.from(expected));

    if (!ok) {
      return res.status(403).render("error", {
        title: "ฟอร์มหมดอายุ",
        message: "หน้านี้เปิดค้างไว้นานเกินไป หรือฟอร์มไม่ได้มาจากเว็บของเรา ลองรีเฟรชหน้าแล้วส่งใหม่อีกครั้ง",
      });
    }
  }
  next();
}

module.exports = { securityHeaders, csrfProtection, newCsrfToken };
