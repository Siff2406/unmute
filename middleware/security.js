const crypto = require("crypto");

// Security headers
function securityHeaders(req, res, next) {
  res.set({
    "Content-Security-Policy":
      "default-src 'self'; " +
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
      "font-src 'self' https://fonts.gstatic.com; " +
      "img-src 'self' data:; script-src 'self'; object-src 'none'; " +
      "base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "same-origin",
  });
  next();
}

// CSRF
function newCsrfToken() {
  return crypto.randomBytes(32).toString("hex");
}

function csrfProtection(req, res, next) {
  if (!req.session.csrfToken) {
    req.session.csrfToken = newCsrfToken();
  }
  res.locals.csrfToken = req.session.csrfToken;

  if (req.method === "POST") {
    const sent = req.body && req.body._csrf;
    const expected = req.session.csrfToken;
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
