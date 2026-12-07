const express = require("express");
const crypto = require("crypto");
const db = require("../db");
const requireLogin = require("../middleware/requireLogin");

const router = express.Router();

router.use("/groups", requireLogin);

const NAME_MIN = 2;
const NAME_MAX = 50;
const DESCRIPTION_MAX = 200;
const MEMBERS_MIN = 2;
const MEMBERS_MAX = 50;

function generateInviteCode() {
  const characters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += characters[crypto.randomInt(characters.length)];
  }
  return code;
}

// ตรวจข้อมูลกลุ่ม
function validateGroup(name, description, maxMembers) {
  const errors = [];
  if (name.length < NAME_MIN || name.length > NAME_MAX) {
    errors.push(`ชื่อกลุ่มต้องยาว ${NAME_MIN}–${NAME_MAX} ตัวอักษร`);
  }
  if (description.length > DESCRIPTION_MAX) {
    errors.push(`คำอธิบายต้องไม่เกิน ${DESCRIPTION_MAX} ตัวอักษร`);
  }
  if (!Number.isInteger(maxMembers) || maxMembers < MEMBERS_MIN || maxMembers > MEMBERS_MAX) {
    errors.push(`จำนวนสมาชิกสูงสุดต้องอยู่ระหว่าง ${MEMBERS_MIN}–${MEMBERS_MAX} คน`);
  }
  return errors;
}

async function newUniqueInviteCode() {
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = generateInviteCode();
    const [taken] = await db.query("SELECT id FROM teams WHERE invite_code = ?", [candidate]);
    if (taken.length === 0) {
      return candidate;
    }
  }
  throw new Error("Could not generate a unique invite code");
}

// หากลุ่มที่เราเป็นสมาชิก
async function findMyGroup(teamId, userId) {
  if (!Number.isInteger(teamId) || teamId < 1) return null;
  const [rows] = await db.query(
    `SELECT t.id, t.name, t.description, t.invite_code, t.max_members, my.role AS my_role
     FROM teams t
     JOIN team_members my ON my.team_id = t.id AND my.user_id = ?
     WHERE t.id = ?`,
    [userId, teamId]
  );
  return rows[0] || null;
}

async function getMembers(teamId) {
  const [members] = await db.query(
    `SELECT u.id, u.display_name, m.role, m.joined_at
     FROM team_members m
     JOIN users u ON u.id = m.user_id
     WHERE m.team_id = ?
     ORDER BY m.role = 'owner' DESC, m.joined_at ASC`,
    [teamId]
  );
  return members;
}

function groupNotFound(res) {
  return res.status(404).render("error", {
    title: "ไม่พบกลุ่ม",
    message: "ไม่พบกลุ่มนี้ หรือคุณไม่ได้เป็นสมาชิกของกลุ่ม",
  });
}

function ownerOnly(res) {
  return res.status(403).render("error", {
    title: "เฉพาะเจ้าของกลุ่ม",
    message: "เฉพาะเจ้าของกลุ่มเท่านั้นที่จัดการกลุ่มนี้ได้",
  });
}

async function getMyGroups(userId) {
  const [groups] = await db.query(
    `SELECT t.id, t.name, t.description, t.invite_code, t.max_members, my.role,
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

async function renderGroupsPage(res, userId, options = {}, status = 200) {
  const groups = await getMyGroups(userId);

  res.status(status).render("groups", {
    groups: groups,
    openModal: options.openModal || null,
    createErrors: options.createErrors || [],
    createValues: options.createValues || {},
    joinError: options.joinError || null,
    joinValues: options.joinValues || {},
    notice: options.notice || null,
    limits: { NAME_MIN, NAME_MAX, DESCRIPTION_MAX, MEMBERS_MIN, MEMBERS_MAX },
  });
}

// กลุ่มของฉัน
router.get("/groups", async (req, res) => {
  let openModal = null;
  if (req.query.open === "create") openModal = "create-modal";
  if (req.query.open === "join") openModal = "join-modal";

  let notice = null;
  if (req.query.deleted === "1") notice = "ลบกลุ่มเรียบร้อยแล้ว";
  if (req.query.left === "1") notice = "ออกจากกลุ่มเรียบร้อยแล้ว";

  await renderGroupsPage(res, req.session.user.id, { openModal, notice });
});

// สร้างกลุ่ม
router.post("/groups/new", async (req, res) => {
  const userId = req.session.user.id;
  const name = (req.body.name || "").trim();
  const description = (req.body.description || "").trim();
  const maxMembers = Number(req.body.maxMembers);

  const errors = validateGroup(name, description, maxMembers);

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

  const inviteCode = await newUniqueInviteCode();

  // บันทึก (transaction)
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

  res.redirect(`/groups/${newTeamId}?created=1`);
});

// เข้าร่วมกลุ่ม
router.post("/groups/join", async (req, res) => {
  const userId = req.session.user.id;
  const inviteCode = (req.body.inviteCode || "").trim().toUpperCase();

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

    const [teams] = await connection.query(
      "SELECT id, name, max_members FROM teams WHERE invite_code = ? FOR UPDATE",
      [inviteCode]
    );
    team = teams[0];
    if (!team) {
      errorMessage = "ไม่พบกลุ่มที่ใช้รหัสนี้";
    }

    if (!errorMessage) {
      const [existing] = await connection.query(
        "SELECT user_id FROM team_members WHERE team_id = ? AND user_id = ?",
        [team.id, userId]
      );
      if (existing.length > 0) {
        errorMessage = "คุณเป็นสมาชิกกลุ่มนี้อยู่แล้ว";
      }
    }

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

  res.redirect(`/groups/${team.id}?joined=1`);
});

// รายละเอียดกลุ่ม
router.get("/groups/:id", async (req, res) => {
  const userId = req.session.user.id;
  const group = await findMyGroup(Number(req.params.id), userId);
  if (!group) {
    return groupNotFound(res);
  }

  const members = await getMembers(group.id);

  let notice = null;
  if (req.query.created === "1") notice = "สร้างกลุ่มเรียบร้อยแล้ว ส่งรหัสเชิญให้เพื่อนได้เลย";
  if (req.query.joined === "1") notice = "เข้าร่วมกลุ่มเรียบร้อยแล้ว";

  res.render("group-detail", {
    group: group,
    members: members,
    notice: notice,
  });
});

// ตั้งค่ากลุ่ม (เจ้าของ)
async function renderSettings(res, group, options = {}, status = 200) {
  const members = await getMembers(group.id);
  res.status(status).render("group-settings", {
    group: group,
    members: members,
    errors: options.errors || [],
    values: options.values || {
      name: group.name,
      description: group.description || "",
      maxMembers: group.max_members,
    },
    notice: options.notice || null,
    limits: { NAME_MIN, NAME_MAX, DESCRIPTION_MAX, MEMBERS_MIN, MEMBERS_MAX },
  });
}

router.get("/groups/:id/settings", async (req, res) => {
  const group = await findMyGroup(Number(req.params.id), req.session.user.id);
  if (!group) return groupNotFound(res);
  if (group.my_role !== "owner") return ownerOnly(res);

  let notice = null;
  if (req.query.saved === "1") notice = "บันทึกการตั้งค่าเรียบร้อยแล้ว";
  if (req.query.code === "1") notice = "สร้างรหัสเชิญใหม่แล้ว รหัสเดิมใช้ไม่ได้อีก";
  if (req.query.removed === "1") notice = "นำสมาชิกออกจากกลุ่มแล้ว";

  await renderSettings(res, group, { notice });
});

// แก้ไขกลุ่ม
router.post("/groups/:id/settings", async (req, res) => {
  const group = await findMyGroup(Number(req.params.id), req.session.user.id);
  if (!group) return groupNotFound(res);
  if (group.my_role !== "owner") return ownerOnly(res);

  const name = (req.body.name || "").trim();
  const description = (req.body.description || "").trim();
  const maxMembers = Number(req.body.maxMembers);

  const errors = validateGroup(name, description, maxMembers);

  const [countRows] = await db.query(
    "SELECT COUNT(*) AS memberCount FROM team_members WHERE team_id = ?",
    [group.id]
  );
  const memberCount = countRows[0].memberCount;
  if (Number.isInteger(maxMembers) && maxMembers < memberCount) {
    errors.push(`ตอนนี้กลุ่มมีสมาชิก ${memberCount} คน จำนวนสูงสุดต้องไม่น้อยกว่านี้`);
  }

  if (errors.length > 0) {
    return renderSettings(
      res,
      group,
      { errors, values: { name, description, maxMembers: req.body.maxMembers } },
      400
    );
  }

  await db.query(
    "UPDATE teams SET name = ?, description = ?, max_members = ? WHERE id = ?",
    [name, description || null, maxMembers, group.id]
  );

  res.redirect(`/groups/${group.id}/settings?saved=1`);
});

// สร้างรหัสเชิญใหม่
router.post("/groups/:id/invite-code", async (req, res) => {
  const group = await findMyGroup(Number(req.params.id), req.session.user.id);
  if (!group) return groupNotFound(res);
  if (group.my_role !== "owner") return ownerOnly(res);

  const inviteCode = await newUniqueInviteCode();
  await db.query("UPDATE teams SET invite_code = ? WHERE id = ?", [inviteCode, group.id]);

  res.redirect(`/groups/${group.id}/settings?code=1`);
});

// นำสมาชิกออก
router.post("/groups/:id/members/:userId/remove", async (req, res) => {
  const group = await findMyGroup(Number(req.params.id), req.session.user.id);
  if (!group) return groupNotFound(res);
  if (group.my_role !== "owner") return ownerOnly(res);

  const [result] = await db.query(
    "DELETE FROM team_members WHERE team_id = ? AND user_id = ? AND role = 'member'",
    [group.id, Number(req.params.userId)]
  );

  res.redirect(`/groups/${group.id}/settings${result.affectedRows > 0 ? "?removed=1" : ""}`);
});

// ลบกลุ่ม
router.post("/groups/:id/delete", async (req, res) => {
  const group = await findMyGroup(Number(req.params.id), req.session.user.id);
  if (!group) return groupNotFound(res);
  if (group.my_role !== "owner") return ownerOnly(res);

  await db.query("DELETE FROM teams WHERE id = ?", [group.id]);

  res.redirect("/groups?deleted=1");
});

// ออกจากกลุ่ม (สมาชิก)
router.post("/groups/:id/leave", async (req, res) => {
  const userId = req.session.user.id;
  const group = await findMyGroup(Number(req.params.id), userId);
  if (!group) return groupNotFound(res);
  if (group.my_role === "owner") {
    return res.status(400).render("error", {
      title: "เจ้าของกลุ่มออกจากกลุ่มไม่ได้",
      message: "ถ้าไม่ต้องการกลุ่มนี้แล้ว ให้ลบกลุ่มในหน้าตั้งค่ากลุ่ม",
    });
  }

  await db.query("DELETE FROM team_members WHERE team_id = ? AND user_id = ?", [group.id, userId]);

  res.redirect("/groups?left=1");
});

module.exports = router;
