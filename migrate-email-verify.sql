-- เพิ่มระบบยืนยันอีเมล ให้ฐานข้อมูลที่สร้างไว้ก่อนแล้ว (ในเครื่อง + เว็บจริงใน phpMyAdmin)
-- รันครั้งเดียว และต้องรัน "ก่อน" อัปโหลดโค้ดใหม่
SET NAMES utf8mb4;

ALTER TABLE users
  ADD COLUMN email_verified_at DATETIME NULL AFTER password_hash,
  ADD COLUMN verify_token_hash CHAR(64) NULL UNIQUE AFTER email_verified_at;

-- บัญชีที่มีอยู่แล้วทั้งหมด ถือว่ายืนยันแล้ว จะได้ล็อกอินได้ตามเดิม
UPDATE users SET email_verified_at = NOW() WHERE email_verified_at IS NULL;
