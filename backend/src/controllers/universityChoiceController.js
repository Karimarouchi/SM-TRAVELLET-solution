const choiceService = require("../services/universityChoiceService");
const interviewService = require("../services/studentInterviewService");
const rdvPipelineService = require("../services/rdvPipelineService");

function handle(res, error, fallback = 500) {
  res.status(error.status || fallback).json({ error: error.message || "Erreur serveur." });
}

async function listMine(req, res) {
  try {
    res.json(await choiceService.listMine(req.auth.sub));
  } catch (error) {
    handle(res, error);
  }
}

async function listForStudent(req, res) {
  try {
    res.json(await choiceService.listForStudent(req.auth, req.params.id));
  } catch (error) {
    handle(res, error);
  }
}

async function picker(req, res) {
  try {
    res.json(await choiceService.pickerForCountry(req.params.countryId));
  } catch (error) {
    handle(res, error);
  }
}

async function addMine(req, res) {
  try {
    res.status(201).json(await choiceService.addChoice(req.auth, req.auth.sub, req.body || {}));
  } catch (error) {
    handle(res, error, 400);
  }
}

async function addForStudent(req, res) {
  try {
    res.status(201).json(await choiceService.addChoice(req.auth, req.params.id, req.body || {}));
  } catch (error) {
    handle(res, error, 400);
  }
}

async function remove(req, res) {
  try {
    res.json(await choiceService.removeChoice(req.auth, req.params.id));
  } catch (error) {
    handle(res, error, 400);
  }
}

async function listInterviewsMine(req, res) {
  try {
    res.json(await interviewService.listForStudent(req.auth.sub));
  } catch (error) {
    handle(res, error);
  }
}

async function listInterviewsForRdv(req, res) {
  try {
    res.json(await interviewService.listMineForRdv(req.auth));
  } catch (error) {
    handle(res, error);
  }
}

async function scheduleInterview(req, res) {
  try {
    res.json(await interviewService.schedule(req.auth, req.params.id, req.body || {}));
  } catch (error) {
    handle(res, error, 400);
  }
}

async function chooseInterviewUniversities(req, res) {
  try {
    res.json(await interviewService.chooseUniversities(req.auth, req.params.id, req.body || {}));
  } catch (error) {
    handle(res, error, 400);
  }
}

async function listInterviewsForStaff(req, res) {
  try {
    res.json(await interviewService.listForStaff(req.auth, req.params.id));
  } catch (error) {
    handle(res, error);
  }
}

async function assignInterviewRdv(req, res) {
  try {
    res.json(await interviewService.assignRdv(req.auth, req.params.id, req.body || {}));
  } catch (error) {
    handle(res, error, 400);
  }
}

async function rdvPipeline(req, res) {
  try {
    res.json(await rdvPipelineService.getMine(req.auth, req.params.id));
  } catch (error) {
    handle(res, error);
  }
}

module.exports = { rdvPipeline, listInterviewsForStaff, assignInterviewRdv, listInterviewsMine, listInterviewsForRdv, scheduleInterview, chooseInterviewUniversities, listMine, listForStudent, picker, addMine, addForStudent, remove };
