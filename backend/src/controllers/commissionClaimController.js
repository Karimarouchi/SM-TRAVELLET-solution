const service = require("../services/commissionClaimService");

function handle(res, error) {
  res.status(error.status || 400).json({ error: error.message || "Requête invalide." });
}
const wrap = (fn) => async (req, res) => {
  try { res.json(await fn(req)); } catch (error) { handle(res, error); }
};

module.exports = {
  create: wrap((req) => service.create(req.auth, req.body || {})),
  listMine: wrap((req) => service.listMine(req.auth)),
  myStudents: wrap((req) => service.myStudents(req.auth)),
  listAll: wrap((req) => service.listAll(req.query.status)),
  resolve: wrap((req) => service.resolve(req.auth, req.params.id, req.body || {}))
};
