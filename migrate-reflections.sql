SET NAMES utf8mb4;
-- แปลงตาราง reflections จาก 3 ช่อง (learned / strengths / improve) เป็นช่องเดียว (content)
-- รันครั้งเดียว ทั้งในเครื่องที่มีฐานข้อมูลเก่า และบนเว็บจริง (phpMyAdmin → SQL)
-- บันทึกเดิมไม่หาย: รวม 3 ช่องเป็นข้อความเดียว

ALTER TABLE reflections ADD COLUMN content TEXT NULL AFTER feedback_id;

UPDATE reflections
SET content = CONCAT('สิ่งที่ได้เรียนรู้: ', learned, '\n',
                     'จุดแข็งของฉัน: ', strengths, '\n',
                     'สิ่งที่อยากพัฒนาต่อ: ', improve);

ALTER TABLE reflections
  MODIFY content TEXT NOT NULL,
  DROP COLUMN learned,
  DROP COLUMN strengths,
  DROP COLUMN improve;
