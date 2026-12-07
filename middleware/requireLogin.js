function requireLogin(req, res, next) {
  if (!req.session.user) {
    // จำหน้าที่จะเข้า
    if (req.method === "GET") {
      req.session.returnTo = req.originalUrl;
    }
    return res.redirect("/login?need=1");
  }
  // พื้นที่สมาชิก
  res.locals.memberArea = true;
  next();
}

module.exports = requireLogin;
