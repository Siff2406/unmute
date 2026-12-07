// จำกัดจำนวนครั้ง
function createLimiter(maxAttempts, windowMinutes) {
  const attempts = new Map();
  const windowMs = windowMinutes * 60 * 1000;

  return {
    isBlocked(key) {
      const entry = attempts.get(key);
      if (entry && entry.resetAt <= Date.now()) {
        attempts.delete(key);
        return false;
      }
      return Boolean(entry) && entry.count >= maxAttempts;
    },
    hit(key) {
      const entry = attempts.get(key) || { count: 0, resetAt: Date.now() + windowMs };
      entry.count += 1;
      attempts.set(key, entry);
    },
    reset(key) {
      attempts.delete(key);
    },
  };
}

// ล็อกอิน: 5 ครั้ง / 15 นาที
const loginLimiter = createLimiter(5, 15);
// ขอลิงก์รีเซ็ต: 3 ครั้ง / 15 นาที
const resetLimiter = createLimiter(3, 15);

module.exports = { loginLimiter, resetLimiter };
