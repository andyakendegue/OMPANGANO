-- Justificatifs scannés (demande de Capp, 24 déc. 2026) : « Vérifié » exige la photo de la patente, de la place payée, du registre du
-- commerce ou de l'autorisation d'ouverture. Preuve en cas de litige : qui l'a ajoutée, quand, qui l'a contrôlée ou retirée. Jamais publique,
-- jamais de pièce d'identité.
CREATE TABLE justificatifs (
  id            text PRIMARY KEY,
  lieu_id       text NOT NULL,
  genre         text NOT NULL CHECK (genre IN ('patente', 'place', 'registre', 'autorisation')),
  chemin        text NOT NULL,                      -- stockage privé (prives/justificatifs/…), jamais montré
  octets        integer NOT NULL,
  empreinte     text NOT NULL,                      -- SHA-256 du fichier reçu : toute modification se voit
  fin           date,                               -- dernier jour de validité écrit sur le document ; après, il ne compte plus
  envoye_par    text NOT NULL,
  envoye_nom    text NOT NULL,                      -- nom au moment de l'envoi : la responsabilité reste établie
  created_at    timestamptz NOT NULL DEFAULT clock_timestamp(),
  controle_par  text,                               -- administrateur qui a relu le document
  controle_le   timestamptz,
  retire_par    text,
  retire_le     timestamptz,
  motif         text,
  CHECK ((retire_le IS NULL) = (retire_par IS NULL))
);
CREATE INDEX justificatifs_lieu_idx ON justificatifs (lieu_id);
CREATE INDEX justificatifs_empreinte_idx ON justificatifs (empreinte);
CREATE INDEX justificatifs_a_controler_idx ON justificatifs (created_at) WHERE controle_le IS NULL AND retire_le IS NULL;

-- « Vérifié » n'est plus une case : la base le calcule, quel que soit le chemin (app, console, import)
CREATE FUNCTION lieu_verifie_par_preuve() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.data := jsonb_set(NEW.data, '{verifie}', to_jsonb(EXISTS (SELECT 1 FROM justificatifs j WHERE j.lieu_id = NEW.id AND j.retire_le IS NULL AND (j.fin IS NULL OR j.fin >= (now() AT TIME ZONE 'Africa/Libreville')::date))));
  RETURN NEW;
END $$;
CREATE TRIGGER contenus_lieu_verifie BEFORE INSERT OR UPDATE ON contenus FOR EACH ROW WHEN (NEW.collection = 'lieux') EXECUTE FUNCTION lieu_verifie_par_preuve();
UPDATE contenus SET updated_at = clock_timestamp() WHERE collection = 'lieux' AND data->>'verifie' = 'true';

-- Abonnement des commerçants : 5 000 F par mois (décision de Capp, 24 déc. 2026), modifiable dans la console (Boutiques)
INSERT INTO contenus (collection, id, data, publie, statut) VALUES ('produits', 'boutique-mois',
  '{"id": "boutique-mois", "titre": "Boutique", "type": "boutique", "prix_fcfa": 5000, "periode": "mois", "boutiques": 1, "alertes_mois": 4, "publie": true}', true, 'publie')
  ON CONFLICT (collection, id) DO NOTHING;
