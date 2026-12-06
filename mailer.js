// ============================================================
// ส่งอีเมลผ่าน Gmail (SMTP) ด้วย nodemailer
// ============================================================
// ต้องตั้งค่าใน .env:  SMTP_USER = อีเมล Gmail ที่ใช้ส่ง
//                     SMTP_PASS = App Password 16 ตัวของ Gmail (ไม่ใช่รหัสผ่าน Gmail ปกติ)
//                     APP_URL   = ที่อยู่เว็บ ใช้ทำลิงก์ในอีเมล เช่น http://localhost:3000
// ถ้ายังไม่ตั้ง: เว็บยังทำงานได้ปกติ แต่อีเมลจะถูกพิมพ์ลง terminal แทนการส่งจริง
const nodemailer = require("nodemailer");

const SMTP_USER = process.env.SMTP_USER;
const SMTP_PASS = process.env.SMTP_PASS;
const APP_URL = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");

const transporter =
  SMTP_USER && SMTP_PASS
    ? nodemailer.createTransport({
        host: "smtp.gmail.com",
        port: 465,
        secure: true,
        auth: { user: SMTP_USER, pass: SMTP_PASS },
      })
    : null;

if (!transporter) {
  console.warn("SMTP_USER / SMTP_PASS ยังไม่ได้ตั้ง: อีเมลจะแสดงใน terminal แทนการส่งจริง");
}

// กันชื่อที่ผู้ใช้พิมพ์ ไม่ให้กลายเป็นโค้ด HTML ในอีเมล
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// แม่แบบอีเมล: หัวข้อ + ย่อหน้า + ปุ่ม 1 ปุ่ม (ทุกอีเมลหน้าตาเดียวกัน)
function layout({ heading, paragraphs, buttonText, buttonUrl }) {
  const body = paragraphs.map((p) => `<p style="margin:0 0 14px;line-height:1.7">${p}</p>`).join("");
  return `
  <div style="background:#faf7fc;padding:32px 16px;font-family:Tahoma,sans-serif;color:#1d1b21">
    <div style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #e7e0ee;border-radius:20px;padding:32px">
      <p style="margin:0 0 20px;font-weight:bold;letter-spacing:1px">UN<span style="color:#674ba7">MUTE</span></p>
      <h1 style="font-size:22px;margin:0 0 16px">${heading}</h1>
      ${body}
      <p style="margin:24px 0 8px"><a href="${buttonUrl}" style="display:inline-block;background:#674ba7;color:#fff;text-decoration:none;padding:12px 24px;border-radius:999px;font-weight:bold">${buttonText}</a></p>
      <p style="margin:24px 0 0;font-size:12px;color:#5f5a68">อีเมลนี้ส่งอัตโนมัติจาก UNMUTE — Speak Freely. Grow Together.</p>
    </div>
  </div>`;
}

async function sendMail({ to, subject, html, text }) {
  if (!transporter) {
    console.log(`\n[อีเมลไม่ได้ส่งจริง: ยังไม่ตั้ง SMTP]\nถึง: ${to}\nเรื่อง: ${subject}\n${text}\n`);
    return;
  }
  await transporter.sendMail({ from: `"UNMUTE" <${SMTP_USER}>`, to, subject, html, text });
}

// ส่งเบื้องหลัง: ไม่ให้ผู้ใช้รอ และถ้าส่งไม่สำเร็จ เว็บต้องไม่พัง (แค่บันทึก error ไว้)
function sendInBackground(message) {
  sendMail(message).catch((err) => console.error("ส่งอีเมลไม่สำเร็จ:", err.message));
}

// ① ต้อนรับ + ลิงก์ยืนยันอีเมล (ส่งหลังสมัคร และตอนล็อกอินแต่ยังไม่ได้ยืนยัน)
function sendVerifyEmail({ to, displayName, token }) {
  const link = `${APP_URL}/verify-email/${token}`;
  sendInBackground({
    to,
    subject: "ยืนยันอีเมลของคุณ — UNMUTE",
    text: `สวัสดี ${displayName} กดลิงก์นี้เพื่อยืนยันอีเมลและเริ่มใช้ UNMUTE: ${link}`,
    html: layout({
      heading: `ยินดีต้อนรับ ${escapeHtml(displayName)} 👋`,
      paragraphs: [
        "อีกขั้นเดียว: กดปุ่มด้านล่างเพื่อยืนยันว่าอีเมลนี้เป็นของคุณ แล้วเข้าสู่ระบบได้เลย",
        "ถ้าคุณไม่ได้สมัคร UNMUTE ไม่ต้องทำอะไร บัญชีนี้จะใช้งานไม่ได้",
      ],
      buttonText: "ยืนยันอีเมล",
      buttonUrl: link,
    }),
  });
}

// ② ลิงก์รีเซ็ตรหัสผ่าน
function sendPasswordResetEmail({ to, displayName, token }) {
  const link = `${APP_URL}/reset-password/${token}`;
  sendInBackground({
    to,
    subject: "ตั้งรหัสผ่านใหม่สำหรับ UNMUTE",
    text: `กดลิงก์นี้เพื่อตั้งรหัสผ่านใหม่ (ใช้ได้ครั้งเดียว ภายใน 30 นาที): ${link}`,
    html: layout({
      heading: "ตั้งรหัสผ่านใหม่",
      paragraphs: [
        `สวัสดี ${escapeHtml(displayName)} เราได้รับคำขอตั้งรหัสผ่านใหม่สำหรับบัญชีของคุณ`,
        "ลิงก์นี้ใช้ได้ <b>ครั้งเดียว</b> และหมดอายุภายใน <b>30 นาที</b>",
        "ถ้าคุณไม่ได้ขอ ไม่ต้องทำอะไร รหัสผ่านเดิมยังใช้ได้ตามปกติ",
      ],
      buttonText: "ตั้งรหัสผ่านใหม่",
      buttonUrl: link,
    }),
  });
}

module.exports = { sendVerifyEmail, sendPasswordResetEmail };
