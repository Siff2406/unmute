function requireLogin(req, res, next) {
  if (!req.session.user) {
    if (req.method === "GET") {
      req.session.returnTo = req.originalUrl;
    }
    return res.redirect("/login?need=1");
  }
  res.locals.memberArea = true;
  next();
}

module.exports = requireLogin;
