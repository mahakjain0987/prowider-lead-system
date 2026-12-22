INSERT INTO services (id, name) VALUES (1,'Service 1'), (2,'Service 2'), (3,'Service 3')
  ON CONFLICT DO NOTHING;

INSERT INTO providers (id, name)
  SELECT i, 'Provider ' || i FROM generate_series(1, 8) AS i
  ON CONFLICT DO NOTHING;

INSERT INTO provider_services (provider_id, service_id)
  SELECT i, CASE WHEN i <= 4 THEN 1 ELSE 2 END FROM generate_series(1, 8) AS i
  UNION ALL SELECT i, 3 FROM generate_series(1, 8) AS i
  ON CONFLICT DO NOTHING;

INSERT INTO allocation_rules (service_id, provider_id, rule_type) VALUES
  (1,1,'mandatory'), (1,2,'pool'), (1,3,'pool'), (1,4,'pool'),
  (2,5,'mandatory'), (2,6,'pool'), (2,7,'pool'), (2,8,'pool'),
  (3,1,'mandatory'), (3,4,'mandatory'),
  (3,2,'pool'), (3,3,'pool'), (3,5,'pool'), (3,6,'pool'), (3,7,'pool'), (3,8,'pool')
  ON CONFLICT DO NOTHING;

INSERT INTO rotation_state (service_id) VALUES (1), (2), (3) ON CONFLICT DO NOTHING;
