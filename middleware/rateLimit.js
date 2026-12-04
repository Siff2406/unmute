// ============================================================
// จำกัดการกรอกผิดซ้ำ ๆ (กันการเดารหัสผ่าน)
// ============================================================
// เก็บไว้ในหน่วยความจำ (Map): key → { count, resetAt }
// key = IP + อีเมล → คนร้ายเดารหัสของบัญชีหนึ่งได้ไม่เกิน MAX ครั้งต่อช่วงเวลา
// โดยไม่กระทบคนอื่นที่ใช้ Wi-Fi เดียวกัน (IP เดียวกันแต่อีเมลคนละอัน)
// หมายเหตุ: รีสตาร์ทเซิร์ฟเวอร์แล้วตัวนับจะเริ่มใหม่ ถือว่าพอสำหรับเว็บขนาดนี้
function createLimiter(maxAttempts, windowMinutes) {
  const attempts = new Map();
  const windowMs = windowMinutes * 60 * 1000;

  return {
    // ถูกบล็อกอยู่ไหม
    isBlocked(key) {
      const entry = attempts.get(key);
      if (entry && entry.resetAt <= Date.now()) {
        attempts.delete(key); // หมดเวลาแล้ว ล้างทิ้ง
        return false;
      }
      return Boolean(entry) && entry.count >= maxAttempts;
    },
    // นับเพิ่ม 1 ครั้ง
    hit(key) {
      const entry = attempts.get(key) || { count: 0, resetAt: Date.now() + windowMs };
      entry.count += 1;
      attempts.set(key, entry);
    },
    // ทำสำเร็จ ล้างตัวนับ
    reset(key) {
      attempts.delete(key);
    },
  };
}

// ล็อกอินผิดได้ 5 ครั้งใน 15 นาที
const loginLimiter = createLimiter(5, 15);
// ขอลิงก์รีเซ็ตรหัสผ่านได้ 3 ครั้งใน 15 นาที (กันใช้เว็บเราส่งอีเมลรบกวนคนอื่น)
const resetLimiter = createLimiter(3, 15);

module.exports = { loginLimiter, resetLimiter };
