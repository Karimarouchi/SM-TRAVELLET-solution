const service = require("../services/universityApplicationService");

function handle(res, error) {
  res.status(error.status || 400).json({ error: error.message || "Requête invalide." });
}

async function listForStudent(req, res) {
  try {
    res.json(await service.listForStudent(req.auth, req.params.id));
  } catch (error) {
    handle(res, error);
  }
}

async function listMine(req, res) {
  try {
    res.json(await service.listForStudent(req.auth, req.auth.sub));
  } catch (error) {
    handle(res, error);
  }
}

async function markCelebrated(req, res) {
  try {
    res.json(await service.markCelebrated(req.auth, req.params.id, req.body?.kind));
  } catch (error) {
    handle(res, error);
  }
}

async function historyForStudent(req, res) {
  try {
    res.json(await service.getHistoryForStudent(req.auth, req.params.id));
  } catch (error) {
    handle(res, error);
  }
}

async function markTranslationDone(req, res) {
  try {
    res.json(await service.markTranslationDone(req.auth, req.params.id));
  } catch (error) {
    handle(res, error);
  }
}

async function depositRecap(req, res) {
  try {
    res.json(await service.depositRecap(req.auth, req.params.id));
  } catch (error) {
    handle(res, error);
  }
}

async function markApplied(req, res) {
  try {
    res.json(await service.markApplied(req.auth, req.params.id, req.body));
  } catch (error) {
    handle(res, error);
  }
}

async function correctUniversity(req, res) {
  try {
    res.json(await service.correctDepositedApplication(req.auth, req.params.id, req.body));
  } catch (error) {
    handle(res, error);
  }
}

async function removeDeposited(req, res) {
  try {
    res.json(await service.removeDepositedApplication(req.auth, req.params.id));
  } catch (error) {
    handle(res, error);
  }
}

async function updatePortalAccount(req, res) {
  try {
    res.json(await service.updatePortalAccount(req.auth, req.params.id, req.body));
  } catch (error) {
    handle(res, error);
  }
}

async function scheduleInterview(req, res) {
  try {
    res.json(await service.scheduleInterview(req.auth, req.params.id, req.body));
  } catch (error) {
    handle(res, error);
  }
}

async function completeInterview(req, res) {
  try {
    res.json(await service.completeInterview(req.auth, req.params.id));
  } catch (error) {
    handle(res, error);
  }
}

async function markAccepted(req, res) {
  try {
    res.json(await service.markAccepted(req.auth, req.params.id, req.body));
  } catch (error) {
    handle(res, error);
  }
}

async function markRejected(req, res) {
  try {
    res.json(await service.markRejected(req.auth, req.params.id, req.body.reason));
  } catch (error) {
    handle(res, error);
  }
}

async function closeApplication(req, res) {
  try {
    res.json(await service.closeApplication(req.auth, req.params.id, req.body.comment));
  } catch (error) {
    handle(res, error);
  }
}

async function reapply(req, res) {
  try {
    res.status(201).json(await service.reapply(req.auth, req.params.id, req.body));
  } catch (error) {
    handle(res, error);
  }
}

async function markPaymentContacted(req, res) {
  try {
    res.json(await service.markPaymentContacted(req.auth, req.params.id));
  } catch (error) {
    handle(res, error);
  }
}

async function setPaymentFollowup(req, res) {
  try {
    res.json(await service.setPaymentFollowup(req.auth, req.params.id, req.body?.date));
  } catch (error) {
    handle(res, error);
  }
}

async function postpone(req, res) {
  try {
    res.json(await service.postpone(req.auth, req.params.id, req.body || {}));
  } catch (error) {
    handle(res, error);
  }
}

async function retryPostponed(req, res) {
  try {
    res.status(201).json(await service.retryPostponed(req.auth, req.params.id));
  } catch (error) {
    handle(res, error);
  }
}

async function assignRdv(req, res) {
  try {
    res.json(await service.assignRdv(req.auth, req.params.id, req.body));
  } catch (error) {
    handle(res, error);
  }
}

async function suggestRdv(req, res) {
  try {
    res.json(await service.suggestRdv(req.auth, req.params.id));
  } catch (error) {
    handle(res, error);
  }
}

async function markVisaSubmitted(req, res) {
  try {
    res.json(await service.markVisaSubmitted(req.auth, req.params.id));
  } catch (error) {
    handle(res, error);
  }
}

async function markVisaAccepted(req, res) {
  try {
    res.json(await service.markVisaAccepted(req.auth, req.params.id, req.body));
  } catch (error) {
    handle(res, error);
  }
}

async function markVisaRejected(req, res) {
  try {
    res.json(await service.markVisaRejected(req.auth, req.params.id, req.body.reason));
  } catch (error) {
    handle(res, error);
  }
}

async function listMineForRdv(req, res) {
  try {
    res.json(await service.listMineForRdv(req.auth, req.params.id));
  } catch (error) {
    handle(res, error);
  }
}

async function scheduleStaffMeet(req, res) {
  try {
    res.json(await service.scheduleStaffMeet(req.auth, req.params.id, req.body));
  } catch (error) {
    handle(res, error);
  }
}

async function createMeetLink(req, res) {
  try {
    res.status(201).json(await service.createMeetLink(req.auth, req.params.id, req.body));
  } catch (error) {
    handle(res, error);
  }
}

async function launchVisaExplainMeet(req, res) {
  try {
    res.status(201).json(await service.launchVisaExplainMeet(req.auth, req.params.id));
  } catch (error) {
    handle(res, error);
  }
}

async function scheduleVisaPrepMeeting(req, res) {
  try {
    res.json(await service.scheduleVisaPrepMeeting(req.auth, req.params.id, req.body));
  } catch (error) {
    handle(res, error);
  }
}

async function scheduleVisaEmbassyAppointment(req, res) {
  try {
    res.json(await service.scheduleVisaEmbassyAppointment(req.auth, req.params.id, req.body));
  } catch (error) {
    handle(res, error);
  }
}

module.exports = {
  markCelebrated,
  updatePortalAccount,
  correctUniversity,
  removeDeposited,
  assignRdv,
  suggestRdv,
  listMineForRdv,
  listForStudent,
  listMine,
  historyForStudent,
  markTranslationDone,
  depositRecap,
  markApplied,
  scheduleInterview,
  completeInterview,
  markAccepted,
  markRejected,
  closeApplication,
  reapply,
  markPaymentContacted,
  setPaymentFollowup,
  postpone,
  retryPostponed,
  scheduleStaffMeet,
  markVisaSubmitted,
  markVisaAccepted,
  markVisaRejected,
  createMeetLink,
  scheduleVisaPrepMeeting,
  launchVisaExplainMeet,
  scheduleVisaEmbassyAppointment
};
