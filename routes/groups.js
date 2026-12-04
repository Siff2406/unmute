const express = require("express");
const crypto = require("crypto");
const db = require("../db");
const { awardBadges } = require("../badges");
const requireLogin = require("../middleware/requireLogin");

const router = express.Router();

// ทุก route ในไฟล์นี้ต้องล็อกอินก่อน
router.use("/groups", requireLogin);

// สุ่มรหัสเชิญ 6 ตัว (ไม่มี 0 O 1 I เพราะอ่านแล้วสับสน)
function generateInviteCode() {
  const characters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += characters[crypto.randomInt(characters.length)];
  }
  return code;
}

// ดึงกลุ่มทั้งหมดที่ผู้ใช้คนนี้เป็นสมาชิก พร้อมจำนวนสมาชิกของแต่ละกลุ่ม
async function getMyGroups(userId) {
  const [groups] = await db.query(
    `SELECT t.id, t.name, t.invite_code, t.max_members, my.role,
            COUNT(all_members.user_id) AS member_count
     FROM team_members my
     JOIN teams t ON t.id = my.team_id
     JOIN team_members all_members ON all_members.team_id = t.id
     WHERE my.user_id = ?
     GROUP BY t.id, my.role
     ORDER BY t.created_at DESC`,
    [userId]
  );
  return groups;
}

// แสดงหน้า "กลุ่มของฉัน"
// options ใช้บอกว่าจะเปิด pop-up ไหนค้างไว้ และมี error หรือค่าที่กรอกไว้อะไรบ้าง
async function renderGroupsPage(res, userId, options = {}, status = 200) {
  const groups = await getMyGroups(userId);

  res.status(status).render("groups", {
    groups: groups,
    openModal: options.openModal || null,
    createErrors: options.createErrors || [],
    createValues: options.createValues || {},
    joinError: options.joinError || null,
    joinValues: options.joinValues || {},
  });
}

// ① กลุ่มของฉัน (มี pop-up สร้างกลุ่มและเข้าร่วมกลุ่มอยู่ในหน้านี้)
router.get("/groups", async (req, res) => {
  // /groups?open=create หรือ /groups?open=join จะเปิด pop-up นั้นให้ทันที
  let openModal = null;
  if (req.query.open === "create") openModal = "create-modal";
  if (req.query.open === "join") openModal = "join-modal";

  await renderGroupsPage(res, req.session.user.id, { openModal });
});

// ลิงก์เก่าที่เคยเป็นหน้าแยก ให้พากลับไปหน้ากลุ่มแล้วเปิด pop-up แทน
router.get("/groups/new", (req, res) => {
  res.redirect("/groups?open=create");
});

router.get("/groups/join", (req, res) => {
  res.redirect("/groups?open=join");
});

// ② บันทึกกลุ่มใหม่
router.post("/groups/new", async (req, res) => {
  const userId = req.session.user.id;
  const name = (req.body.name || "").trim();
  const description = (req.body.description || "").trim();
  const maxMembers = Number(req.body.maxMembers);

  const errors = [];
  if (name.length < 2 || name.length > 80) {
    errors.push("ชื่อกลุ่มต้องยาว 2–80 ตัวอักษร");
  }
  if (description.length > 255) {
    errors.push("คำอธิบายต้องไม่เกิน 255 ตัวอักษร");
  }
  if (!Number.isInteger(maxMembers) || maxMembers < 2 || maxMembers > 50) {
    errors.push("จำนวนสมาชิกสูงสุดต้องอยู่ระหว่าง 2–50 คน");
  }

  // มี error: แสดงหน้ากลุ่มของฉัน แล้วเปิด pop-up สร้างกลุ่มค้างไว้พร้อมข้อความ
  if (errors.length > 0) {
    return renderGroupsPage(
      res,
      userId,
      {
        openModal: "create-modal",
        createErrors: errors,
        createValues: { name, description, maxMembers: req.body.maxMembers },
      },
      400
    );
  }

  // สุ่มรหัสจนกว่าจะได้รหัสที่ยังไม่มีใครใช้
  let inviteCode;
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = generateInviteCode();
    const [taken] = await db.query("SELECT id FROM teams WHERE invite_code = ?", [candidate]);
    if (taken.length === 0) {
      inviteCode = candidate;
      break;
    }
  }
  if (!inviteCode) {
    throw new Error("Could not generate a unique invite code");
  }

  // บันทึก 2 ตารางพร้อมกันด้วย Transaction
  const connection = await db.getConnection();
  let newTeamId;
  try {
    await connection.beginTransaction();

    const [result] = await connection.query(
      "INSERT INTO teams (name, description, invite_code, max_members, owner_id) VALUES (?, ?, ?, ?, ?)",
      [name, description || null, inviteCode, maxMembers, userId]
    );
    newTeamId = result.insertId;

    await connection.query(
      "INSERT INTO team_members (team_id, user_id, role) VALUES (?, ?, 'owner')",
      [newTeamId, userId]
    );

    await connection.commit();
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }

  // สร้างกลุ่มแรก → ป้าย "ก้าวแรก"
  await awardBadges(userId);

  res.redirect(`/groups/${newTeamId}?created=1`);
});

// ③ เข้าร่วมกลุ่มด้วยรหัสเชิญ (ตรวจ 4 ด่าน)
router.post("/groups/join", async (req, res) => {
  const userId = req.session.user.id;
  const inviteCode = (req.body.inviteCode || "").trim().toUpperCase();

  // ด่าน ①: รูปแบบรหัสต้องเป็นตัวอักษรหรือตัวเลข 6 ตัว
  if (!/^[A-Z0-9]{6}$/.test(inviteCode)) {
    return renderGroupsPage(
      res,
      userId,
      {
        openModal: "join-modal",
        joinError: "รหัสเชิญต้องเป็นตัวอักษรหรือตัวเลข 6 ตัว",
        joinValues: { inviteCode },
      },
      400
    );
  }

  let errorMessage = null;
  let team = null;

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    // ด่าน ②: มีกลุ่มที่ใช้รหัสนี้ไหม
    // FOR UPDATE = ล็อกแถวของกลุ่มนี้ไว้จนจบ transaction
    // คนอื่นที่เข้ากลุ่มเดียวกันพร้อมกันต้องรอคิว จะได้นับจำนวนสมาชิกไม่พลาด
    const [teams] = await connection.query(
      "SELECT id, name, max_members, owner_id FROM teams WHERE invite_code = ? FOR UPDATE",
      [inviteCode]
    );
    team = teams[0];
    if (!team) {
      errorMessage = "ไม่พบกลุ่มที่ใช้รหัสนี้";
    }

    // ด่าน ③: เป็นสมาชิกอยู่แล้วหรือเปล่า
    if (!errorMessage) {
      const [existing] = await connection.query(
        "SELECT user_id FROM team_members WHERE team_id = ? AND user_id = ?",
        [team.id, userId]
      );
      if (existing.length > 0) {
        errorMessage = "คุณเป็นสมาชิกกลุ่มนี้อยู่แล้ว";
      }
    }

    // ด่าน ④: กลุ่มเต็มหรือยัง
    if (!errorMessage) {
      const [countRows] = await connection.query(
        "SELECT COUNT(*) AS memberCount FROM team_members WHERE team_id = ?",
        [team.id]
      );
      const memberCount = countRows[0].memberCount;
      if (memberCount >= team.max_members) {
        errorMessage = `กลุ่มนี้เต็มแล้ว (${memberCount}/${team.max_members} คน)`;
      }
    }

    // ผ่านทุกด่าน: เพิ่มเป็นสมาชิก / ไม่ผ่าน: ยกเลิก transaction
    if (errorMessage) {
      await connection.rollback();
    } else {
      await connection.query(
        "INSERT INTO team_members (team_id, user_id, role) VALUES (?, ?, 'member')",
        [team.id, userId]
      );
      await connection.commit();
    }
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }

  if (errorMessage) {
    return renderGroupsPage(
      res,
      userId,
      {
        openModal: "join-modal",
        joinError: errorMessage,
        joinValues: { inviteCode },
      },
      400
    );
  }

  // อัปเดตข้อมูลที่เกี่ยวข้องอัตโนมัติ: การเข้ากลุ่ม 1 ครั้งกระทบ 2 คน
  // คนที่เข้าร่วม (อาจได้ป้าย "ก้าวแรก") และเจ้าของกลุ่ม (สมาชิกเพิ่ม อาจได้ป้าย "ผู้สร้างทีม")
  await awardBadges(userId);
  await awardBadges(team.owner_id);

  res.redirect(`/groups/${team.id}?joined=1`);
});

// ④ รายละเอียดกลุ่ม (ต้องอยู่หลัง /groups/new และ /groups/join เสมอ)
router.get("/groups/:id", async (req, res) => {
  const userId = req.session.user.id;
  const teamId = Number(req.params.id);

  const notFound = () =>
    res.status(404).render("error", {
      title: "ไม่พบกลุ่ม",
      message: "ไม่พบกลุ่มนี้ หรือคุณไม่ได้เป็นสมาชิกของกลุ่ม",
    });

  if (!Number.isInteger(teamId) || teamId < 1) {
    return notFound();
  }

  // JOIN กับ team_members ของ "ฉัน" ถ้าไม่ได้เป็นสมาชิกจะไม่ได้แถวกลับมาเลย
  const [teams] = await db.query(
    `SELECT t.id, t.name, t.description, t.invite_code, t.max_members, my.role AS my_role
     FROM teams t
     JOIN team_members my ON my.team_id = t.id AND my.user_id = ?
     WHERE t.id = ?`,
    [userId, teamId]
  );
  const group = teams[0];
  if (!group) {
    return notFound();
  }

  const [members] = await db.query(
    `SELECT u.id, u.display_name, m.role, m.joined_at
     FROM team_members m
     JOIN users u ON u.id = m.user_id
     WHERE m.team_id = ?
     ORDER BY m.role = 'owner' DESC, m.joined_at ASC`,
    [teamId]
  );

  let notice = null;
  if (req.query.created === "1") notice = "สร้างกลุ่มเรียบร้อยแล้ว ส่งรหัสเชิญให้เพื่อนได้เลย";
  if (req.query.joined === "1") notice = "เข้าร่วมกลุ่มเรียบร้อยแล้ว";

  res.render("group-detail", {
    group: group,
    members: members,
    notice: notice,
  });
});

module.exports = router;
