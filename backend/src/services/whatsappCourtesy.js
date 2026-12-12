// Un message du client qui n'est qu'un remerciement, un « ok » ou un emoji n'appelle pas de réponse :
// il n'ouvre pas d'attente dans les statistiques et ne rouvre pas une conversation terminée.
// Dès qu'il y a une vraie phrase (même collée à un « merci »), ce n'est plus de la courtoisie.
const WORDS = new Set([
  "merci", "mrc", "mercii", "beaucoup", "bcp", "infiniment", "vraiment", "bien", "recu", "recue", "recus", "noted", "note", "d", "accord", "dac", "dacc", "ok", "oki", "okay", "okey", "daccord",
  "parfait", "super", "top", "genial", "excellent", "cool", "nickel", "entendu", "compris", "ca", "marche", "bonne", "journee", "soiree", "continuation", "a", "vous", "aussi", "toi",
  "thanks", "thank", "you", "thx", "ty", "alright", "great", "perfect", "got", "it",
  "shukran", "choukran", "chokran", "barakallah", "baraka", "allah", "fik", "fikoum", "yaatik", "saha", "yezzik", "yezik", "3aslema", "aslema", "tamam", "mrhba",
  "شكرا", "شكراً", "تمام", "بارك", "الله", "فيك", "فيكم", "يعطيك", "الصحة", "ممتاز", "حاضر", "اوكي", "أوكي", "مشكور", "جزاك", "خيرا"
]);

function isCourtesyOnly(type, body) {
  if (type && type !== "text") return false; // une photo, un document ou un vocal peut être utile
  const text = String(body || "").trim();
  if (!text) return false;
  const letters = text
    .normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, " ")
    .replace(/'/g, " ");
  const tokens = letters.split(/\s+/).filter(Boolean);
  if (!tokens.length) return true; // uniquement des emojis / ponctuation
  if (tokens.length > 7) return false;
  return tokens.every((token) => WORDS.has(token));
}

module.exports = { isCourtesyOnly };
