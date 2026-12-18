const studentService = require("../services/studentService");

function handle(res, error) {
  return res.status(error.status || 400).json({ error: error.message || "Requête invalide." });
}

async function me(req, res) {
  try {
    res.json(await studentService.getMine(req.auth.sub));
  } catch (error) {
    handle(res, error);
  }
}

async function onboarding(req, res) {
  try {
    res.json(await studentService.saveOnboarding(req.auth.sub, req.body));
  } catch (error) {
    handle(res, error);
  }
}

async function identity(req, res) {
  try {
    res.json(await studentService.updateIdentity(req.auth.sub, req.body));
  } catch (error) {
    handle(res, error);
  }
}

async function avatar(req, res) {
  try {
    res.json(await studentService.saveAvatar(req.auth.sub, req.body.image));
  } catch (error) {
    handle(res, error);
  }
}

async function blockers(req, res) {
  try {
    await studentService.assertCanView(req.auth, req.params.id);
    res.json(await require("../services/applicationBlockersService").reasonsFor(req.params.id));
  } catch (error) {
    handle(res, error);
  }
}

async function detail(req, res) {
  try {
    res.json(await studentService.getDetail(req.auth, req.params.id));
  } catch (error) {
    handle(res, error);
  }
}

async function list(req, res) {
  try {
    res.json(await studentService.listStudents(req.auth, req.query));
  } catch (error) {
    handle(res, error);
  }
}

async function assign(req, res) {
  try {
    res.json(await studentService.assignSales(req.auth, req.params.id, req.body.salesId));
  } catch (error) {
    handle(res, error);
  }
}

async function destination(req, res) {
  try {
    res.json(await studentService.setStudyDestination(req.auth, req.params.id, req.body || {}));
  } catch (error) {
    handle(res, error);
  }
}

// Espace étudiant : « Préparer mon départ » et reçus de paiement (PDF).
const extras = require("../services/studentExtrasService");
async function departure(req, res) {
  try { res.json(await extras.getDeparture(req.auth)); } catch (error) { handle(res, error); }
}
async function departureItem(req, res) {
  try { res.json(await extras.setDepartureItem(req.auth, String(req.params.key || ""), Boolean(req.body?.done))); } catch (error) { handle(res, error); }
}
async function departureDate(req, res) {
  try { res.json(await extras.setDepartureDate(req.auth, req.body?.date || null)); } catch (error) { handle(res, error); }
}
async function receipt(req, res) {
  try {
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="recu-${String(req.params.id).slice(0, 8)}.pdf"`);
    await extras.renderReceipt(req.auth, req.params.id, res);
  } catch (error) {
    // PDF déjà commencé : on ne peut plus répondre en JSON, on ferme proprement.
    if (res.headersSent) return res.end();
    res.removeHeader("Content-Disposition");
    res.setHeader("Content-Type", "application/json");
    handle(res, error);
  }
}

// L'étudiant a vu l'écran de bienvenue de son espace (il ne s'affiche plus).
async function welcomeSeen(req, res) {
  try {
    await require("../../db").query("UPDATE student_profiles SET welcome_seen_at = COALESCE(welcome_seen_at, NOW()) WHERE user_id = $1", [req.auth.sub]);
    res.json({ ok: true });
  } catch (error) {
    handle(res, error);
  }
}

async function staffProfile(req, res) {
  try {
    res.json(await studentService.staffUpdateProfile(req.auth, req.params.id, req.body || {}));
  } catch (error) {
    handle(res, error);
  }
}

async function profileHistory(req, res) {
  try {
    res.json(await studentService.profileHistory(req.auth, req.params.id));
  } catch (error) {
    handle(res, error);
  }
}

async function close(req, res) {
  try {
    res.json(await studentService.closeStudent(req.auth, req.params.id, req.body?.reason));
  } catch (error) {
    handle(res, error);
  }
}

async function reopen(req, res) {
  try {
    res.json(await studentService.reopenStudent(req.auth, req.params.id));
  } catch (error) {
    handle(res, error);
  }
}

module.exports = { departure, departureItem, departureDate, receipt, welcomeSeen, staffProfile, profileHistory, me, detail, onboarding, identity, avatar, list, assign, blockers, destination, close, reopen };
