-- Compte « Manager » : voit tout comme l'admin, mais seulement les pages que l'admin lui accorde.
-- users.role accepte MANAGER ; les pages autorisées sont dans manager_pages.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN ('STUDENT', 'SALES', 'ADMIN', 'RDV', 'MANAGER'));

CREATE TABLE IF NOT EXISTS manager_pages (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  page VARCHAR(20) NOT NULL CHECK (page IN ('dashboard', 'finance', 'users', 'vitrine', 'archive', 'whatsapp', 'rh', 'settings')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, page)
);
