CREATE TABLE category_technical_fields (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  body TEXT NOT NULL CHECK (json_valid(body))
);

INSERT INTO category_technical_fields VALUES (1, '{"category_technical_fields":{"casas":[{"id":"architects","builtin":"architects","kind":"fixed","label":"Arquitetura"},{"id":"interiores","kind":"fixed","label":"Interiores"},{"id":"paisagismo","kind":"fixed","label":"Paisagismo"},{"id":"location","builtin":"location","kind":"fixed","label":"Localização"},{"id":"year","builtin":"year","kind":"fixed","label":"Ano"}],"apartamentos":[{"id":"architects","builtin":"architects","kind":"fixed","label":"Arquitetura"},{"id":"interiores","kind":"fixed","label":"Interiores"},{"id":"location","builtin":"location","kind":"fixed","label":"Localização"},{"id":"year","builtin":"year","kind":"fixed","label":"Ano"}],"comerciais":[{"id":"architects","builtin":"architects","kind":"fixed","label":"Arquitetura"},{"id":"comercial_credito","kind":"choice","label":"Interiores","options":["Interiores","Paisagismo"]},{"id":"location","builtin":"location","kind":"fixed","label":"Localização"},{"id":"year","builtin":"year","kind":"fixed","label":"Ano"}],"paisagismo":[{"id":"architects","builtin":"architects","kind":"fixed","label":"Arquitetura"},{"id":"interiores","kind":"fixed","label":"Interiores"},{"id":"location","builtin":"location","kind":"fixed","label":"Localização"},{"id":"year","builtin":"year","kind":"fixed","label":"Ano"}]}}');

CREATE TRIGGER category_technical_fields_revision AFTER UPDATE ON category_technical_fields
WHEN OLD.body <> NEW.body BEGIN
  UPDATE revision SET value = value + 1 WHERE id = 1;
END;
