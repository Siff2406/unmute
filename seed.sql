-- ให้ MySQL อ่านไฟล์นี้เป็น UTF-8 (ไม่งั้นภาษาไทยจะเพี้ยน)
SET NAMES utf8mb4;

-- ข้อมูลตัวอย่างสำหรับทดลองในเครื่อง (ห้ามนำเข้าบนเว็บจริง)
-- นำเข้าหลัง schema.sql:  mysql -u root unmute < seed.sql
-- ทุกบัญชีใช้รหัสผ่าน: unmute1234

-- บัญชีตัวอย่างถือว่ายืนยันอีเมลแล้ว (email_verified_at = NOW())
INSERT INTO users (id, display_name, email, password_hash, email_verified_at) VALUES
  (901, 'มายด์', 'mind@example.com', '$2b$12$oBrbJOc6dCJZwlQUrPm6T.vWYSrYVi3RxgZHwte7MU3deJbhbQ4KW', NOW()),
  (902, 'ต้น',   'ton@example.com',  '$2b$12$oBrbJOc6dCJZwlQUrPm6T.vWYSrYVi3RxgZHwte7MU3deJbhbQ4KW', NOW()),
  (903, 'ฝน',    'fon@example.com',  '$2b$12$oBrbJOc6dCJZwlQUrPm6T.vWYSrYVi3RxgZHwte7MU3deJbhbQ4KW', NOW());

-- กลุ่มตัวอย่าง รหัสเชิญ TEAM42 (มายด์เป็นเจ้าของ)
INSERT INTO teams (id, name, description, invite_code, max_members, owner_id) VALUES
  (901, 'กลุ่มโปรเจกต์เว็บ', 'ทีมทำงานไฟนอล', 'TEAM42', 10, 901);

INSERT INTO team_members (team_id, user_id, role) VALUES
  (901, 901, 'owner'),
  (901, 902, 'member'),
  (901, 903, 'member');

INSERT INTO feedback (team_id, sender_id, receiver_id, type, message, is_anonymous) VALUES
  (901, 902, 901, 'appreciation',  'ขอบคุณที่ช่วยแบ่งงานให้ทุกคนชัดเจน ทำให้ทีมไม่สับสน', FALSE),
  (901, 903, 901, 'improvement',   'ลองพูดช้าลงตอนนำเสนอ จะฟังง่ายขึ้นมาก', TRUE),
  (901, 901, 902, 'encouragement', 'ส่วนหลังบ้านที่ทำอยู่ออกมาดีมาก สู้ต่อนะ', FALSE),
  (901, 901, 903, 'appreciation',  'ออกแบบหน้าเว็บสวยและใช้ง่ายมาก', FALSE);

INSERT INTO reflections (user_id, feedback_id, content) VALUES
  (901, NULL, 'เพื่อนเห็นว่าฉันวางแผนและแบ่งงานได้ดี ต่อไปจะฝึกพูดนำเสนอให้ช้าและชัดขึ้น');
