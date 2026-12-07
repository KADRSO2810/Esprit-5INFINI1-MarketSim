-- Corrige les comptes créés via l'inscription publique qui recevaient le rôle ADMIN par erreur.
-- L'administrateur dédié est provisionné par AdminBootstrapInitializer (admin@marketsimulator.com).
UPDATE users
SET role = 'USER'
WHERE role = 'ADMIN'
  AND LOWER(email) <> 'admin@marketsimulator.com';
