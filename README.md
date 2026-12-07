# UNMUTE — Speak Freely. Grow Together.

เว็บแอปให้ฟีดแบ็กกันในทีม: สร้างกลุ่ม เชิญเพื่อนด้วยรหัส 6 ตัว ส่งฟีดแบ็ก (ระบุชื่อหรือไม่ระบุตัวตนก็ได้) และเขียนบันทึกทบทวน

เว็บจริง: https://unmute.alwaysdata.net

## เทคโนโลยี

Node.js (20 ขึ้นไป) · Express 5 · EJS · MySQL (mysql2) · express-session เก็บ session ใน MySQL · bcryptjs · nodemailer (Gmail)

## ติดตั้งในเครื่อง

1. ติดตั้งไลบรารี
   ```bash
   npm install
   ```
2. สร้างฐานข้อมูลและ user ใน MySQL (เปลี่ยนรหัสผ่านเป็นของตัวเอง)
   ```sql
   CREATE DATABASE unmute CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE USER 'unmute_app'@'127.0.0.1' IDENTIFIED BY 'รหัสผ่านของคุณ';
   GRANT ALL PRIVILEGES ON unmute.* TO 'unmute_app'@'127.0.0.1';
   ```
3. สร้างตาราง และใส่ข้อมูลตัวอย่าง (ถ้าต้องการ)
   ```bash
   mysql -u root unmute < schema.sql
   mysql -u root unmute < seed.sql
   ```
   ถ้าฐานข้อมูลในเครื่องสร้างไว้นานแล้ว (ตารางหรือคอลัมน์ไม่ครบ): `DROP DATABASE unmute;` แล้ว `CREATE DATABASE` ตามข้อ 2 และรัน 2 คำสั่งด้านบนใหม่
4. สร้างไฟล์ `.env` ไว้ที่โฟลเดอร์โปรเจกต์ (ห้ามอัปโหลดขึ้น GitHub)
   ```
   DB_HOST=127.0.0.1
   DB_PORT=3306
   DB_USER=unmute_app
   DB_PASSWORD=รหัสผ่านฐานข้อมูลของคุณ
   DB_NAME=unmute
   SESSION_SECRET=ค่าที่สุ่มได้
   SMTP_USER=
   SMTP_PASS=
   APP_URL=http://localhost:3000
   ```
   | ตัวแปร | ใช้ทำอะไร |
   |---|---|
   | `DB_*` | เชื่อมต่อ MySQL |
   | `SESSION_SECRET` | รหัสลับของ session สุ่มด้วย `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
   | `SMTP_USER`, `SMTP_PASS` | Gmail + App Password 16 ตัว (เว้นว่างได้ อีเมลจะแสดงใน terminal แทน) |
   | `APP_URL` | ที่อยู่เว็บ ใช้ทำลิงก์ในอีเมล |
   | `NODE_ENV`, `PORT` | ตั้งเฉพาะบนเว็บจริง (`NODE_ENV=production`) |
5. รัน แล้วเปิด http://localhost:3000
   ```bash
   npm run dev
   ```

### บัญชีตัวอย่าง (จาก seed.sql)

| อีเมล | รหัสผ่าน | หมายเหตุ |
|---|---|---|
| mind@example.com | unmute1234 | เจ้าของกลุ่ม "กลุ่มโปรเจกต์เว็บ" |
| ton@example.com | unmute1234 | สมาชิก |
| fon@example.com | unmute1234 | สมาชิก |

รหัสเชิญกลุ่มตัวอย่าง: `TEAM42`

## โครงสร้างไฟล์

```
app.js               จุดเริ่ม: ตั้งค่า Express, session, middleware, ผูก routes
db.js                pool เชื่อมต่อ MySQL
mailer.js            ส่งอีเมล 2 แบบ: ลิงก์ยืนยันอีเมลหลังสมัคร, ลิงก์รีเซ็ตรหัสผ่าน
feedbackTypes.js     หมวดฟีดแบ็ก 3 แบบ
middleware/          requireLogin, security (CSRF + headers), rateLimit
routes/              auth, dashboard, groups, feedback, reflections
views/               หน้า EJS (partials/ = header, footer, csrf ฯลฯ)
public/              CSS และ JS ฝั่งเบราว์เซอร์
schema.sql           โครงสร้างตาราง
seed.sql             ข้อมูลตัวอย่าง (เฉพาะในเครื่อง)
```

## การไหลของข้อมูล (route → EJS)

คำขอเข้ามา → `routes/*.js` ตรวจเงื่อนไขและ query ฐานข้อมูล → `res.render("ชื่อหน้า", { ข้อมูล })` → ไฟล์ใน `views/` แสดงค่าด้วย `<%= %>` และใช้ `<% %>` สำหรับ if / loop

ตัวอย่าง: `GET /dashboard` ใน `routes/dashboard.js` นับฟีดแบ็กเดือนนี้ + ดึงฟีดแบ็กล่าสุด → ส่ง `monthCounts`, `recentFeedback` ไปที่ `views/dashboard.ejs`

## เงื่อนไขหลังบ้านที่สำคัญ

- ส่งฟีดแบ็ก: หมวดต้องถูก, ข้อความ 10–1000 ตัว, ห้ามส่งให้ตัวเอง, ผู้ส่งและผู้รับต้องอยู่กลุ่มเดียวกัน, ส่งให้คนเดิมได้ไม่เกิน 3 ครั้ง / 24 ชม.
- ไม่ระบุตัวตน: ฐานข้อมูลยังเก็บ `sender_id` แต่ SQL แปลงชื่อเป็น NULL ก่อนส่งไปหน้าเว็บ
- เข้ากลุ่ม: รหัสต้องมีจริง, ยังไม่เป็นสมาชิก, กลุ่มยังไม่เต็ม (ใช้ transaction + `FOR UPDATE` กันคนเข้าพร้อมกันจนเกิน)
- อัปเดตอัตโนมัติ: เปิดหน้าฟีดแบ็ก → เปลี่ยนเป็นอ่านแล้ว
- ยืนยันอีเมล: สมัครแล้วต้องกดลิงก์ในอีเมลก่อนจึงล็อกอินได้ (ลิงก์ใช้ครั้งเดียว ล็อกอินตอนยังไม่ยืนยันจะได้ลิงก์ใหม่)
- ความปลอดภัย: bcrypt, CSRF token ทุกฟอร์ม, จำกัดล็อกอินผิด 5 ครั้ง / 15 นาที, ลิงก์รีเซ็ตรหัสใช้ครั้งเดียวภายใน 30 นาที

## Deploy (alwaysdata)

1. อัปโหลดโค้ดไปที่ `~/unmute` (ไม่ต้องส่ง `node_modules` และ `.env`) แล้วรัน `npm ci --omit=dev` บนเซิร์ฟเวอร์
2. ตั้ง Environment ในหน้า Web → Sites: `NODE_ENV=production`, `APP_URL`, `DB_*`, `SESSION_SECRET`, `SMTP_USER`, `SMTP_PASS`
3. กด **Restart** ทุกครั้งหลังอัปโหลด (production จำหน้า EJS ไว้)
4. ถ้ามีตารางใหม่ใน `schema.sql` ให้นำเข้าใน phpMyAdmin ของเว็บจริงด้วย
