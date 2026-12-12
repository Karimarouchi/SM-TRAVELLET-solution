const { Pool } = require("pg");

const connectionString =
  process.env.DATABASE_URL ||
  "postgresql://postgres:Karim123@localhost:5432/sm_travel";

const pool = new Pool({
  connectionString,
  max: 10
});

// Erreur PostgreSQL → message neutre pour le navigateur (jamais de nom de table, de colonne ni de
// contrainte). Le code SQLSTATE (error.code) est conservé pour les services qui le testent (23505, 23503…),
// et le message d'origine reste dans error.dbMessage et dans la pile (error.stack) pour les journaux.
function sanitizeDbError(error) {
  if (!error || typeof error.code !== "string" || !/^[0-9A-Z]{5}$/.test(error.code) || error.dbMessage) return error;
  error.dbMessage = error.message;
  const family = error.code.slice(0, 2);
  if (family === "22") {
    // Identifiant mal formé, date ou nombre invalide, texte trop long…
    error.status = 400;
    error.message = "Valeur invalide dans la requête.";
  } else if (family === "23") {
    error.status = 409;
    error.message = "Cette opération entre en conflit avec des données existantes.";
  } else {
    error.status = 500;
    error.message = "Erreur serveur.";
  }
  return error;
}

async function query(text, params) {
  try {
    return await pool.query(text, params);
  } catch (error) {
    throw sanitizeDbError(error);
  }
}

// Exécute fn(client) dans une transaction : tout est validé, ou rien.
async function transaction(fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw sanitizeDbError(error);
  } finally {
    client.release();
  }
}

function adminConnectionString() {
  const url = new URL(connectionString);
  url.pathname = "/postgres";
  return url.toString();
}

async function ensureDatabase() {
  const dbName = new URL(connectionString).pathname.replace("/", "") || "sm_travel";
  const admin = new Pool({ connectionString: adminConnectionString(), max: 1 });
  try {
    const existing = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [dbName]);
    if (!existing.rowCount) {
      // Nom issu de DATABASE_URL : on refuse tout caractère qui sortirait d'un identifiant SQL.
      if (!/^[A-Za-z0-9_]+$/.test(dbName)) throw new Error("Nom de base de données invalide dans DATABASE_URL.");
      await admin.query(`CREATE DATABASE "${dbName}"`);
    }
  } finally {
    await admin.end();
  }
}

async function ensureUsersTable() {
  await query(`
    CREATE TABLE IF NOT EXISTS users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      nom VARCHAR(40) NOT NULL,
      prenom VARCHAR(40) NOT NULL,
      email VARCHAR(150) UNIQUE NOT NULL,
      date_naissance DATE NOT NULL,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

module.exports = { pool, query, transaction, ensureDatabase, ensureUsersTable, sanitizeDbError };
