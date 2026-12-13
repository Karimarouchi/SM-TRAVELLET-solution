const adminService = require("../services/adminService");

function handle(res, error) {
  return res.status(error.status || 400).json({ error: error.message || "Requête invalide." });
}

async function dashboard(req, res) {
  try {
    res.json(await adminService.getDashboard(req.query, req.auth));
  } catch (error) {
    handle(res, error);
  }
}

async function indicatorList(req, res) {
  try {
    res.json(await require("../services/insightsService").indicatorList(req.params.kind));
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
}

async function universityStudents(req, res) {
  try {
    res.json(await require("../services/insightsService").universityStudents(req.params.id, req.query.year));
  } catch (error) {
    handle(res, error);
  }
}

async function insights(req, res) {
  try {
    res.json(await require("../services/insightsService").getInsights());
  } catch (error) {
    handle(res, error);
  }
}

async function universitySuccess(req, res) {
  try {
    res.json(await require("../services/insightsService").universitySuccess(req.query.year));
  } catch (error) {
    handle(res, error);
  }
}

async function board(req, res) {
  try {
    res.json(await adminService.getBoard());
  } catch (error) {
    handle(res, error);
  }
}

async function studentsOverview(req, res) {
  try {
    res.json(await adminService.getStudentsOverview());
  } catch (error) {
    handle(res, error);
  }
}

async function setStudentActive(req, res) {
  try {
    res.json(await adminService.setStudentActive(req.params.id, Boolean(req.body.isActive)));
  } catch (error) {
    handle(res, error);
  }
}

async function getSettings(req, res) {
  try {
    res.json(await adminService.getSettings());
  } catch (error) {
    handle(res, error);
  }
}

async function updateSettings(req, res) {
  try {
    res.json(await adminService.updateSettings(req.body));
  } catch (error) {
    handle(res, error);
  }
}

async function createSales(req, res) {
  try {
    res.status(201).json(await adminService.createSales(req.body));
  } catch (error) {
    handle(res, error);
  }
}

async function setSalesActive(req, res) {
  try {
    res.json(await adminService.setSalesActive(req.params.id, Boolean(req.body.isActive)));
  } catch (error) {
    handle(res, error);
  }
}

async function transferSales(req, res) {
  try {
    res.json(await adminService.transferAndBlockSales(req.params.id, req.body.toSalesId));
  } catch (error) {
    handle(res, error);
  }
}

async function deleteSales(req, res) {
  try {
    res.json(await adminService.deleteSales(req.params.id));
  } catch (error) {
    handle(res, error);
  }
}

async function getUserAccess(req, res) {
  try {
    res.json(await adminService.getUserAccess(req.params.id));
  } catch (error) {
    handle(res, error);
  }
}

async function setUserRoles(req, res) {
  try {
    res.json(await adminService.setUserRoles(req.params.id, req.body.roles));
  } catch (error) {
    handle(res, error);
  }
}

async function setUserPermissions(req, res) {
  try {
    res.json(await adminService.setUserPermissions(req.params.id, req.body.permissions));
  } catch (error) {
    handle(res, error);
  }
}

async function createRdv(req, res) {
  try {
    res.status(201).json(await adminService.createRdv(req.body));
  } catch (error) {
    handle(res, error);
  }
}

async function listRdv(req, res) {
  try {
    res.json(await adminService.listRdv());
  } catch (error) {
    handle(res, error);
  }
}

async function listUnassignedVisaApplications(req, res) {
  try {
    res.json(await adminService.listUnassignedVisaApplications());
  } catch (error) {
    handle(res, error);
  }
}

async function listRdvAssignments(req, res) {
  try {
    res.json(await adminService.listRdvAssignments());
  } catch (error) {
    handle(res, error);
  }
}

async function setRdvCountries(req, res) {
  try {
    res.json(await adminService.setRdvCountries(req.params.id, req.body.countryIds));
  } catch (error) {
    handle(res, error);
  }
}

async function listRdvStudents(req, res) {
  try {
    res.json(await adminService.listRdvStudents(req.params.id));
  } catch (error) {
    handle(res, error);
  }
}

// Import des anciens étudiants (fichier Excel lu dans le navigateur, lignes envoyées en JSON).
const studentImport = require("../services/studentImportService");
async function importStudentsPreview(req, res) {
  try { res.json(await studentImport.preview(req.body || {})); } catch (error) { handle(res, error); }
}
async function importStudents(req, res) {
  try { res.status(201).json(await studentImport.importRows(req.auth, req.body || {})); } catch (error) { handle(res, error); }
}
async function listStudentImports(req, res) {
  try { res.json(await studentImport.listBatches()); } catch (error) { handle(res, error); }
}
async function deleteStudentImport(req, res) {
  try { res.json(await studentImport.deleteBatch(req.auth, req.params.id)); } catch (error) { handle(res, error); }
}

async function listRdvOrientations(req, res) {
  try {
    res.json(await adminService.listRdvOrientations(req.params.id));
  } catch (error) {
    handle(res, error);
  }
}

async function studentDeletionPreview(req, res) {
  try {
    res.json(await adminService.getStudentDeletionPreview(req.params.id));
  } catch (error) {
    handle(res, error);
  }
}

async function deleteStudent(req, res) {
  try {
    res.json(await adminService.deleteStudent(req.auth.sub, req.params.id));
  } catch (error) {
    handle(res, error);
  }
}

async function autoAssignShares(req, res) {
  try {
    res.json(await require("../services/autoAssignService").getSettings());
  } catch (error) {
    handle(res, error);
  }
}

async function saveAutoAssignShares(req, res) {
  try {
    res.json(await require("../services/autoAssignService").saveSettings(req.body));
  } catch (error) {
    handle(res, error);
  }
}

async function teamPerformance(req, res) {
  try {
    res.json(await require("../services/performanceService").getTeamPerformance(req.query.period));
  } catch (error) {
    handle(res, error);
  }
}

async function userPerformance(req, res) {
  try {
    res.json(await require("../services/performanceService").getUserPerformance(req.params.id, req.query.period));
  } catch (error) {
    handle(res, error);
  }
}

async function updateStaffAccount(req, res) {
  try {
    res.json(await adminService.updateStaffAccount(req.auth, req.params.id, req.body || {}));
  } catch (error) {
    handle(res, error);
  }
}

async function sendStaffPasswordReset(req, res) {
  try {
    res.json(await adminService.sendStaffPasswordReset(req.params.id));
  } catch (error) {
    handle(res, error);
  }
}

async function impersonateStaff(req, res) {
  try {
    res.json(await adminService.impersonateStaff(req.auth, req.params.id));
  } catch (error) {
    handle(res, error);
  }
}

const managerService = require("../services/managerService");
const priorityActions = require("../services/priorityActionService");
const actOnPriority = managerHandler_(async (req) => priorityActions.act(req.auth, req.auth.role === "ADMIN" || (req.auth.roles || []).includes("ADMIN") ? "ADMIN" : "RDV", req.body || {}));
const myPriorityActions = managerHandler_(async (req) => ({ items: await priorityActions.itemsForUser(req.auth, { role: "RDV" }) }));
function managerHandler_(fn) {
  return async (req, res) => {
    try {
      res.json(await fn(req));
    } catch (error) {
      handle(res, error);
    }
  };
}
const managerHandler = (fn, status = 200) => async (req, res) => {
  try {
    res.status(status).json(await fn(req));
  } catch (error) {
    handle(res, error);
  }
};
const listManagers = managerHandler(() => managerService.list());
const createManager = managerHandler((req) => managerService.create(req.auth, req.body || {}), 201);
const setManagerPages = managerHandler((req) => managerService.setPages(req.auth, req.params.id, (req.body || {}).pages));
const setManagerActive = managerHandler((req) => managerService.setActive(req.auth, req.params.id, (req.body || {}).isActive));
const resetManagerPassword = managerHandler((req) => managerService.resetPassword(req.auth, req.params.id, (req.body || {}).password));
const deleteManager = managerHandler((req) => managerService.remove(req.auth, req.params.id));

module.exports = {
  actOnPriority, myPriorityActions,
  listManagers, createManager, setManagerPages, setManagerActive, resetManagerPassword, deleteManager,
  updateStaffAccount,
  sendStaffPasswordReset,
  impersonateStaff,
  insights, universitySuccess, universityStudents, indicatorList, dashboard, board, studentsOverview, setStudentActive, getSettings, updateSettings, teamPerformance, userPerformance, autoAssignShares, saveAutoAssignShares, studentDeletionPreview, deleteStudent, createSales, setSalesActive, transferSales, deleteSales, getUserAccess, setUserRoles, setUserPermissions, createRdv, listRdv, listRdvAssignments, listRdvStudents, listRdvOrientations, importStudentsPreview, importStudents, listStudentImports, deleteStudentImport, setRdvCountries, listUnassignedVisaApplications };
