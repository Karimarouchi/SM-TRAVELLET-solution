-- Espace RH découpé : une case par sous-page. Les managers qui avaient « rh » gardent tout l'espace RH.
ALTER TABLE manager_pages DROP CONSTRAINT IF EXISTS manager_pages_page_check;
ALTER TABLE manager_pages ADD CONSTRAINT manager_pages_page_check
  CHECK (page IN ('dashboard', 'finance', 'users', 'vitrine', 'archive', 'whatsapp', 'rh', 'rh_employees', 'rh_leave', 'rh_attendance', 'rh_payroll', 'rh_absences', 'rh_settings', 'settings'));
INSERT INTO manager_pages (user_id, page)
  SELECT mp.user_id, p.page FROM manager_pages mp
  CROSS JOIN (VALUES ('rh_employees'), ('rh_leave'), ('rh_attendance'), ('rh_payroll'), ('rh_absences'), ('rh_settings')) AS p(page)
  WHERE mp.page = 'rh'
  ON CONFLICT DO NOTHING;
