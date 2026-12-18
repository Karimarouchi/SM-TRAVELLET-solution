const siteThemeService = require("../services/siteThemeService");

// Vitrine (public) : état du thème saisonnier à afficher.
const getPublic = async (_req, res) => {
  try {
    res.json(await siteThemeService.getPublic());
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Admin : lecture de la configuration complète.
const getAdmin = async (_req, res) => {
  try {
    res.json(await siteThemeService.getAdmin());
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Admin : enregistrement de la configuration.
const update = async (req, res) => {
  try {
    res.json(await siteThemeService.update(req.body || {}));
  } catch (error) {
    res.status(error.status || 400).json({ error: error.message });
  }
};

module.exports = { getPublic, getAdmin, update };
