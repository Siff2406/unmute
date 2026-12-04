const mysql = require("mysql2/promise");

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  charset: "utf8mb4",
  allowPublicKeyRetrieval: process.env.DB_HOST === "127.0.0.1", // 🆕 อนุญาตเฉพาะในเครื่อง
});

module.exports = pool;