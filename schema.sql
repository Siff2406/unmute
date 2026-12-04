-- ให้ MySQL อ่านไฟล์นี้เป็น UTF-8 (ไม่งั้นภาษาไทยจะเพี้ยน)
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS users (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  display_name   VARCHAR(50)  NOT NULL,
  email          VARCHAR(255) NOT NULL UNIQUE,
  password_hash  VARCHAR(255) NOT NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS teams (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  name         VARCHAR(80)  NOT NULL,
  description  VARCHAR(255) NULL,
  invite_code  CHAR(6)      NOT NULL UNIQUE,
  max_members  INT          NOT NULL DEFAULT 10,
  owner_id     INT          NOT NULL,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS team_members (
  team_id    INT NOT NULL,
  user_id    INT NOT NULL,
  role       ENUM('owner', 'member') NOT NULL DEFAULT 'member',
  joined_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (team_id, user_id),
  FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS feedback (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  team_id       INT NOT NULL,
  sender_id     INT NOT NULL,
  receiver_id   INT NOT NULL,
  type          ENUM('appreciation', 'improvement', 'encouragement') NOT NULL,
  message       TEXT NOT NULL,
  is_anonymous  BOOLEAN  NOT NULL DEFAULT FALSE,
  is_read       BOOLEAN  NOT NULL DEFAULT FALSE,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
  FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_feedback_receiver (receiver_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS reflections (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  user_id      INT  NOT NULL,
  feedback_id  INT  NULL,
  learned      TEXT NOT NULL,
  strengths    TEXT NOT NULL,
  improve      TEXT NOT NULL,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (feedback_id) REFERENCES feedback(id) ON DELETE SET NULL,
  INDEX idx_reflections_user (user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ป้ายความสำเร็จที่ระบบมอบให้อัตโนมัติ (รายชื่อป้ายและเงื่อนไขอยู่ใน badges.js)
-- PRIMARY KEY (user_id, badge_key) = ป้ายเดียวกันได้คนละครั้งเดียว ฐานข้อมูลกันซ้ำให้เอง
CREATE TABLE IF NOT EXISTS user_badges (
  user_id    INT         NOT NULL,
  badge_key  VARCHAR(40) NOT NULL,
  earned_at  DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  is_seen    BOOLEAN     NOT NULL DEFAULT FALSE,
  PRIMARY KEY (user_id, badge_key),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ลิงก์รีเซ็ตรหัสผ่าน (เก็บ hash ของ token ไม่เก็บตัวจริง)
CREATE TABLE IF NOT EXISTS password_resets (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
