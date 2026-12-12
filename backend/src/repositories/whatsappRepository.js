const { query } = require("../../db");

// Responsable effectif d'une conversation : le conseiller de l'étudiant lié
// (s'il est actif), sinon le sales attribué directement au contact. Calculé
// à la volée pour que la conversation suive automatiquement toute
// réaffectation de l'étudiant, quel que soit le chemin (glisser-déposer,
// transfert, code d'activation...).
const CONVERSATIONS_CTE = `
  WITH conv AS (
    SELECT wc.*,
      COALESCE(CASE WHEN ss.is_active THEN sp.assigned_sales_id END, wc.assigned_sales_id) AS owner_id,
      su.prenom AS student_prenom,
      su.nom AS student_nom
    FROM whatsapp_contacts wc
    LEFT JOIN users su ON su.id = wc.student_id
    LEFT JOIN student_profiles sp ON sp.user_id = wc.student_id
    LEFT JOIN users ss ON ss.id = sp.assigned_sales_id
  )`;

async function upsertContact(phone, profileName) {
  const result = await query(
    `INSERT INTO whatsapp_contacts (phone, profile_name)
     VALUES ($1, $2)
     ON CONFLICT (phone) DO UPDATE
       SET profile_name = COALESCE(EXCLUDED.profile_name, whatsapp_contacts.profile_name),
           updated_at = NOW()
     RETURNING *`,
    [phone, profileName || null]
  );
  return result.rows[0];
}

async function setReceivingNumber(contactId, phoneNumberId, displayPhone) {
  await query(
    "UPDATE whatsapp_contacts SET wa_phone_number_id = $2, wa_display_phone = $3 WHERE id = $1",
    [contactId, phoneNumberId, displayPhone || null]
  );
}

// Numéros WhatsApp de l'agence vus à l'arrivée des messages (diagnostic).
async function listReceivingNumbers() {
  const result = await query(
    `SELECT wa_phone_number_id, wa_display_phone, COUNT(*)::int AS contacts, MAX(last_inbound_at) AS last_inbound_at
     FROM whatsapp_contacts WHERE wa_phone_number_id IS NOT NULL
     GROUP BY wa_phone_number_id, wa_display_phone ORDER BY MAX(last_inbound_at) DESC NULLS LAST`
  );
  return result.rows;
}

// Messages depuis une remise à zéro, ou sur les dernières 24 h si aucune date n'est donnée.
async function outboundStats(since) {
  const windowSql = since ? "created_at > $1" : "created_at > NOW() - INTERVAL '24 hours'";
  const params = since ? [since] : [];
  const counts = await query(
    `SELECT direction, is_auto, status, COUNT(*)::int AS n
     FROM whatsapp_messages
     WHERE ${windowSql}
     GROUP BY direction, is_auto, status`,
    params
  );
  const failedWindow = since ? "m.created_at > $1" : "m.created_at > NOW() - INTERVAL '24 hours'";
  const failed = await query(
    `SELECT m.created_at, m.error, c.phone
     FROM whatsapp_messages m JOIN whatsapp_contacts c ON c.id = m.contact_id
     WHERE m.direction = 'out' AND m.status = 'failed' AND ${failedWindow}
     ORDER BY m.created_at DESC LIMIT 5`,
    params
  );
  return { counts: counts.rows, failed: failed.rows };
}

async function findContactByStudent(studentId) {
  const result = await query(
    "SELECT * FROM whatsapp_contacts WHERE student_id = $1 ORDER BY updated_at DESC LIMIT 1",
    [studentId]
  );
  return result.rows[0] || null;
}

async function findContactByPhone(phone) {
  const result = await query("SELECT * FROM whatsapp_contacts WHERE phone = $1", [phone]);
  return result.rows[0] || null;
}

async function findConversation(contactId) {
  const result = await query(`${CONVERSATIONS_CTE} SELECT * FROM conv WHERE id = $1`, [contactId]);
  return result.rows[0] || null;
}

// Numéros enregistrés sur les profils étudiants, normalisés comme ceux de
// Meta (chiffres seuls, sans "00" initial, indicatif 216 ajouté aux numéros
// tunisiens locaux à 8 chiffres).
async function findStudentByPhone(phone) {
  const result = await query(
    `SELECT u.id, sp.assigned_sales_id
     FROM student_profiles sp
     JOIN users u ON u.id = sp.user_id
     WHERE u.role = 'STUDENT'
       AND sp.phone IS NOT NULL
       AND (
         CASE
           WHEN length(regexp_replace(regexp_replace(sp.phone, '[^0-9]', '', 'g'), '^00', '')) = 8
             THEN '216' || regexp_replace(regexp_replace(sp.phone, '[^0-9]', '', 'g'), '^00', '')
           ELSE regexp_replace(regexp_replace(sp.phone, '[^0-9]', '', 'g'), '^00', '')
         END
       ) = $1
     ORDER BY u.created_at DESC
     LIMIT 1`,
    [phone]
  );
  return result.rows[0] || null;
}

async function findStudentForLink(studentId) {
  const result = await query(
    `SELECT u.id, sp.assigned_sales_id
     FROM users u
     LEFT JOIN student_profiles sp ON sp.user_id = u.id
     WHERE u.id = $1 AND u.role = 'STUDENT'`,
    [studentId]
  );
  return result.rows[0] || null;
}

async function setStudent(contactId, studentId) {
  await query(
    "UPDATE whatsapp_contacts SET student_id = $2, updated_at = NOW() WHERE id = $1",
    [contactId, studentId]
  );
}

async function setMuted(contactId, userId) {
  await query(
    "UPDATE whatsapp_contacts SET muted_at = CASE WHEN $2::uuid IS NULL THEN NULL ELSE NOW() END, muted_by = $2, updated_at = NOW() WHERE id = $1",
    [contactId, userId]
  );
}

async function setBlocked(contactId, userId) {
  await query(
    "UPDATE whatsapp_contacts SET blocked_at = CASE WHEN $2::uuid IS NULL THEN NULL ELSE NOW() END, blocked_by = $2, updated_at = NOW() WHERE id = $1",
    [contactId, userId]
  );
}

async function setAssignedSales(contactId, salesId) {
  await query(
    "UPDATE whatsapp_contacts SET assigned_sales_id = $2, updated_at = NOW() WHERE id = $1",
    [contactId, salesId]
  );
}

async function isActiveSales(userId) {
  const result = await query(
    "SELECT 1 FROM users WHERE id = $1 AND role = 'SALES' AND is_active = TRUE",
    [userId]
  );
  return result.rowCount > 0;
}

async function findLeastLoadedActiveSales() {
  const result = await query(
    `${CONVERSATIONS_CTE}
     SELECT u.id, COUNT(c.id)::int AS load
     FROM users u
     LEFT JOIN conv c ON c.owner_id = u.id
     WHERE u.role = 'SALES' AND u.is_active = TRUE
     GROUP BY u.id, u.created_at
     ORDER BY load ASC, u.created_at ASC
     LIMIT 1`
  );
  return result.rows[0] || null;
}

async function insertMessage({ contactId, waMessageId, direction, type, body, status, sentBy, sentAs, createdAt, isAuto = false, mediaPath = null, mediaName = null, mediaMime = null, coverLeaveId = null }) {
  const result = await query(
    `INSERT INTO whatsapp_messages (contact_id, wa_message_id, direction, type, body, status, sent_by, sent_as_id, created_at, is_auto, media_path, media_name, media_mime, cover_leave_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, COALESCE($9, NOW()), $10, $11, $12, $13, $14)
     ON CONFLICT (wa_message_id) DO NOTHING
     RETURNING *`,
    [contactId, waMessageId || null, direction, type, body, status, sentBy || null, sentAs || null, createdAt || null, isAuto, mediaPath, mediaName, mediaMime, coverLeaveId]
  );
  return result.rows[0] || null;
}

async function messageExists(waMessageId) {
  if (!waMessageId) return false;
  const result = await query("SELECT 1 FROM whatsapp_messages WHERE wa_message_id = $1 LIMIT 1", [waMessageId]);
  return result.rowCount > 0;
}

// Réponse automatique : une seule par période de fermeture et par contact.
async function getLastAutoReplyAt(contactId) {
  const result = await query("SELECT last_auto_reply_at FROM whatsapp_contacts WHERE id = $1", [contactId]);
  return result.rows[0]?.last_auto_reply_at || null;
}

// Réserve l'envoi du message de bienvenue : vrai une seule fois par contact, même si deux messages arrivent ensemble.
async function claimWelcome(contactId) {
  const result = await query("UPDATE whatsapp_contacts SET welcome_sent_at = NOW() WHERE id = $1 AND welcome_sent_at IS NULL", [contactId]);
  return result.rowCount > 0;
}

async function releaseWelcome(contactId) {
  await query("UPDATE whatsapp_contacts SET welcome_sent_at = NULL WHERE id = $1", [contactId]);
}

async function setLastAutoReplyAt(contactId) {
  await query("UPDATE whatsapp_contacts SET last_auto_reply_at = NOW() WHERE id = $1", [contactId]);
}

// Conversations dont le dernier message humain est celui du client.
async function listAwaitingReplyContactIds() {
  const result = await query(
    `SELECT c.id
     FROM whatsapp_contacts c
     WHERE c.blocked_at IS NULL
       AND (
         SELECT m.direction
         FROM whatsapp_messages m
         WHERE m.contact_id = c.id AND m.is_auto = FALSE
         ORDER BY m.created_at DESC
         LIMIT 1
       ) = 'in'`
  );
  return result.rows.map((row) => row.id);
}

// Fichier d'un message (jamais exposé en lien public : servi par une route authentifiée).
async function findMessageMedia(contactId, messageId) {
  const result = await query(
    "SELECT media_path, media_name, media_mime FROM whatsapp_messages WHERE id = $1 AND contact_id = $2 AND media_path IS NOT NULL",
    [messageId, contactId]
  );
  return result.rows[0] || null;
}

async function touchInbound(contactId, at) {
  await query(
    `UPDATE whatsapp_contacts
     SET last_inbound_at = GREATEST(COALESCE(last_inbound_at, $2), $2),
         last_message_at = GREATEST(COALESCE(last_message_at, $2), $2),
         updated_at = NOW()
     WHERE id = $1`,
    [contactId, at]
  );
}

async function touchOutbound(contactId) {
  await query(
    "UPDATE whatsapp_contacts SET last_message_at = NOW(), updated_at = NOW() WHERE id = $1",
    [contactId]
  );
}

// Meta peut livrer les statuts dans le désordre : un statut ne fait jamais
// reculer un message (read ne redevient pas delivered), sauf "failed".
async function updateStatus(waMessageId, status, error) {
  await query(
    `UPDATE whatsapp_messages
     SET status = $2, error = $3
     WHERE wa_message_id = $1
       AND direction = 'out'
       AND (
         $2 = 'failed'
         OR (CASE $2 WHEN 'sent' THEN 1 WHEN 'delivered' THEN 2 WHEN 'read' THEN 3 ELSE 0 END)
          > (CASE status WHEN 'sent' THEN 1 WHEN 'delivered' THEN 2 WHEN 'read' THEN 3 ELSE 0 END)
       )`,
    [waMessageId, status, error || null]
  );
}

async function listConversations({ userId, ownerId, search, contactId = null, answeredIsRead = false }) {
  const result = await query(
    `${CONVERSATIONS_CTE}
     SELECT c.id, c.phone, c.profile_name, c.student_id, c.student_prenom, c.student_nom,
            c.owner_id, ou.prenom AS owner_prenom, ou.nom AS owner_nom,
            c.last_inbound_at, c.last_message_at, c.muted_at, c.blocked_at,
            c.closed_at, c.closed_reason, c.closed_follow_up_on,
            lm.body AS last_body, lm.direction AS last_direction, lm.status AS last_status,
            lm.hidden_at IS NOT NULL AS last_hidden,
            (SELECT COUNT(*)::int FROM whatsapp_messages m
             WHERE m.contact_id = c.id AND m.direction = 'in'
               AND m.created_at > GREATEST(COALESCE(r.last_read_at, 'epoch'::timestamptz), CASE WHEN $5 THEN COALESCE((SELECT MAX(o.created_at) FROM whatsapp_messages o WHERE o.contact_id = c.id AND o.direction = 'out' AND o.is_auto = FALSE), 'epoch'::timestamptz) ELSE 'epoch'::timestamptz END)) AS unread
     FROM conv c
     LEFT JOIN users ou ON ou.id = c.owner_id
     LEFT JOIN whatsapp_reads r ON r.contact_id = c.id AND r.user_id = $1
     LEFT JOIN LATERAL (
       -- Aperçu : dernier message humain (bienvenue et réponses automatiques ignorées).
       SELECT body, direction, status, hidden_at FROM whatsapp_messages
       WHERE contact_id = c.id ORDER BY is_auto ASC, created_at DESC LIMIT 1
     ) lm ON TRUE
     WHERE ($2::uuid IS NULL OR c.owner_id = $2 OR leave_handler(c.owner_id, COALESCE(c.student_id, c.id), 'SALES') = $2)
       AND ($4::uuid IS NULL OR c.id = $4)
       AND (
         $3 = ''
         OR c.phone ILIKE '%' || $3 || '%'
         OR c.profile_name ILIKE '%' || $3 || '%'
         OR (c.student_prenom || ' ' || c.student_nom) ILIKE '%' || $3 || '%'
       )
     ORDER BY c.last_message_at DESC NULLS LAST
     LIMIT 300`,
    [userId, ownerId, search, contactId, answeredIsRead]
  );
  return result.rows;
}

async function listMessages(contactId, { before, limit }) {
  const result = await query(
    `SELECT m.id, m.direction, m.type, m.body, m.status, m.error, m.created_at, m.is_auto, m.media_name, m.media_mime,
            -- Auteur AFFICHÉ : le conseiller au nom de qui l'admin a répondu, sinon l'expéditeur réel.
            COALESCE(sa.prenom, u.prenom) AS sender_prenom, COALESCE(sa.nom, u.nom) AS sender_nom,
            (m.sent_as_id IS NOT NULL AND m.sent_as_id IS DISTINCT FROM m.sent_by AND m.cover_leave_id IS NULL) AS sent_by_admin,
            -- Envoyé par un remplaçant pendant le congé du conseiller : visible par toute l'équipe.
            CASE WHEN m.cover_leave_id IS NOT NULL THEN TRIM(u.prenom || ' ' || u.nom) END AS cover_author_name,
            m.hidden_at, h.prenom AS hidden_prenom, h.nom AS hidden_nom
     FROM whatsapp_messages m
     LEFT JOIN users u ON u.id = m.sent_by
     LEFT JOIN users sa ON sa.id = m.sent_as_id
     LEFT JOIN users h ON h.id = m.hidden_by
     WHERE m.contact_id = $1 AND ($2::timestamptz IS NULL OR m.created_at < $2)
     ORDER BY m.created_at DESC
     LIMIT $3`,
    [contactId, before, limit]
  );
  return result.rows.reverse();
}

async function findMessage(contactId, messageId) {
  const result = await query(
    "SELECT id, direction, hidden_at FROM whatsapp_messages WHERE id = $1 AND contact_id = $2",
    [messageId, contactId]
  );
  return result.rows[0] || null;
}

async function hideMessage(messageId, userId) {
  await query(
    "UPDATE whatsapp_messages SET hidden_at = NOW(), hidden_by = $2 WHERE id = $1 AND hidden_at IS NULL",
    [messageId, userId]
  );
}

async function markRead(contactId, userId) {
  await query(
    `INSERT INTO whatsapp_reads (contact_id, user_id, last_read_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (contact_id, user_id) DO UPDATE SET last_read_at = NOW()`,
    [contactId, userId]
  );
}

async function unreadCount({ userId, ownerId, answeredIsRead = false }) {
  const result = await query(
    `${CONVERSATIONS_CTE}
     SELECT
       COALESCE(SUM(u.n) FILTER (WHERE c.student_id IS NOT NULL), 0)::int AS registered,
       COALESCE(SUM(u.n) FILTER (WHERE c.student_id IS NULL), 0)::int AS prospects
     FROM conv c
     LEFT JOIN whatsapp_reads r ON r.contact_id = c.id AND r.user_id = $1
     CROSS JOIN LATERAL (
       SELECT COUNT(*) AS n FROM whatsapp_messages m
       WHERE m.contact_id = c.id AND m.direction = 'in'
         AND m.created_at > GREATEST(COALESCE(r.last_read_at, 'epoch'::timestamptz), CASE WHEN $3 THEN COALESCE((SELECT MAX(o.created_at) FROM whatsapp_messages o WHERE o.contact_id = c.id AND o.direction = 'out' AND o.is_auto = FALSE), 'epoch'::timestamptz) ELSE 'epoch'::timestamptz END)
     ) u
     WHERE ($2::uuid IS NULL OR c.owner_id = $2 OR leave_handler(c.owner_id, COALESCE(c.student_id, c.id), 'SALES') = $2)
       AND c.muted_at IS NULL AND c.blocked_at IS NULL`,
    [userId, ownerId, answeredIsRead]
  );
  const { registered, prospects } = result.rows[0];
  // « Inscrits » = conversation liée à un compte étudiant ; « prospects » = les autres.
  return { unread: registered + prospects, registered, prospects };
}

async function reassignAllFromSales(fromSalesId, toSalesId) {
  const result = await query(
    "UPDATE whatsapp_contacts SET assigned_sales_id = $2, updated_at = NOW() WHERE assigned_sales_id = $1",
    [fromSalesId, toSalesId]
  );
  return result.rowCount;
}

async function listContactIdsAssignedTo(salesId) {
  const result = await query(
    "SELECT id FROM whatsapp_contacts WHERE assigned_sales_id = $1 ORDER BY last_message_at DESC NULLS LAST",
    [salesId]
  );
  return result.rows.map((row) => row.id);
}

// Contacts sans responsable effectif actif : jamais attribués, ou attribués
// à un sales désormais inactif sans étudiant lié actif.
async function listOrphanContactIds() {
  const result = await query(
    `${CONVERSATIONS_CTE}
     SELECT c.id FROM conv c
     LEFT JOIN users ou ON ou.id = c.owner_id
     WHERE (c.owner_id IS NULL OR ou.is_active IS NOT TRUE) AND c.blocked_at IS NULL
     ORDER BY c.last_message_at DESC NULLS LAST`
  );
  return result.rows.map((row) => row.id);
}

// ── Conversations terminées ──────────────────────────────────────────────
async function closeContact({ contactId, reason, closedBy, auto, followUpOn, ownerId }) {
  await query(
    "UPDATE whatsapp_contacts SET closed_at = NOW(), closed_by = $2, closed_reason = $3, closed_follow_up_on = $4, updated_at = NOW() WHERE id = $1",
    [contactId, closedBy || null, reason, followUpOn || null]
  );
  await query("UPDATE whatsapp_closures SET reopened_at = NOW() WHERE contact_id = $1 AND reopened_at IS NULL", [contactId]);
  await query(
    "INSERT INTO whatsapp_closures (contact_id, reason, owner_id, closed_by, auto, follow_up_on) VALUES ($1, $2, $3, $4, $5, $6)",
    [contactId, reason, ownerId || null, closedBy || null, Boolean(auto), followUpOn || null]
  );
}

async function reopenContact(contactId) {
  await query(
    "UPDATE whatsapp_contacts SET closed_at = NULL, closed_by = NULL, closed_reason = NULL, closed_follow_up_on = NULL, updated_at = NOW() WHERE id = $1",
    [contactId]
  );
  await query("UPDATE whatsapp_closures SET reopened_at = NOW() WHERE contact_id = $1 AND reopened_at IS NULL", [contactId]);
}

// Conversations terminées (ou rouvertes depuis) : une ligne par fermeture, avec qui, quand, pourquoi.
async function listClosures({ ownerId, reason, search, limit = 500 }) {
  const result = await query(
    `${CONVERSATIONS_CTE}
     SELECT cl.id, cl.contact_id, cl.reason, cl.auto, cl.follow_up_on, cl.closed_at, cl.reopened_at,
            cl.owner_id AS closure_owner_id, c.owner_id AS current_owner_id, c.phone, c.profile_name, c.student_id, c.student_prenom, c.student_nom,
            (cl.reopened_at IS NULL AND c.closed_at IS NOT NULL) AS is_current,
            ou.prenom AS owner_prenom, ou.nom AS owner_nom, bu.prenom AS by_prenom, bu.nom AS by_nom
     FROM whatsapp_closures cl
     JOIN conv c ON c.id = cl.contact_id
     LEFT JOIN users ou ON ou.id = COALESCE(cl.owner_id, c.owner_id)
     LEFT JOIN users bu ON bu.id = cl.closed_by
     WHERE ($1::uuid IS NULL OR COALESCE(cl.owner_id, c.owner_id) = $1)
       AND ($2 = '' OR cl.reason = $2)
       AND ($3 = '' OR c.phone ILIKE '%' || $3 || '%' OR c.profile_name ILIKE '%' || $3 || '%' OR (c.student_prenom || ' ' || c.student_nom) ILIKE '%' || $3 || '%')
     ORDER BY cl.closed_at DESC
     LIMIT $4`,
    [ownerId || null, reason || "", search || "", limit]
  );
  return result.rows;
}

// Conversations à clôturer automatiquement « Sans suite » : le dernier vrai message date de plus de N jours et
// le client n'a pas avancé (ni inscrit, ni message utile en attente de réponse du conseiller).
async function listStaleCandidates(days) {
  const result = await query(
    `${CONVERSATIONS_CTE}
     SELECT c.id, c.owner_id, lm.direction, lm.type, lm.body
     FROM conv c
     JOIN LATERAL (
       SELECT direction, type, LEFT(body, 200) AS body, created_at FROM whatsapp_messages
       WHERE contact_id = c.id AND is_auto = FALSE ORDER BY created_at DESC LIMIT 1
     ) lm ON TRUE
     WHERE c.closed_at IS NULL AND c.blocked_at IS NULL AND c.student_id IS NULL
       AND lm.created_at < NOW() - make_interval(days => $1)
       AND EXISTS (SELECT 1 FROM whatsapp_messages o WHERE o.contact_id = c.id AND o.direction = 'out' AND o.is_auto = FALSE)`,
    [days]
  );
  return result.rows;
}

// Conversations « À recontacter plus tard » dont la date est arrivée.
async function listFollowUpsDue() {
  const result = await query(
    `${CONVERSATIONS_CTE}
     SELECT c.id, c.owner_id, c.phone, c.profile_name, c.student_prenom, c.student_nom
     FROM conv c
     WHERE c.closed_at IS NOT NULL AND c.closed_reason = 'LATER' AND c.closed_follow_up_on IS NOT NULL AND c.closed_follow_up_on <= CURRENT_DATE`
  );
  return result.rows;
}

module.exports = {
  closeContact,
  reopenContact,
  listClosures,
  listStaleCandidates,
  listFollowUpsDue,
  upsertContact,
  findContactByPhone,
  findContactByStudent,
  setReceivingNumber,
  listReceivingNumbers,
  outboundStats,
  findConversation,
  findStudentByPhone,
  findStudentForLink,
  setStudent,
  setAssignedSales,
  setMuted,
  setBlocked,
  isActiveSales,
  findLeastLoadedActiveSales,
  insertMessage,
  touchInbound,
  touchOutbound,
  updateStatus,
  listConversations,
  listMessages,
  messageExists,
  getLastAutoReplyAt,
  setLastAutoReplyAt,
  claimWelcome,
  releaseWelcome,
  listAwaitingReplyContactIds,
  findMessageMedia,
  findMessage,
  hideMessage,
  markRead,
  unreadCount,
  reassignAllFromSales,
  listContactIdsAssignedTo,
  listOrphanContactIds,
  CONVERSATIONS_CTE
};
