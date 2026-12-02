-- Ensure all sports supported by the app exist in the sports catalog
INSERT INTO sports (name, category, typical_team_size)
VALUES
  ('Basketball', 'team', 5),
  ('Tennis', 'racquet', 1),
  ('Soccer', 'team', 11),
  ('Volleyball', 'team', 6),
  ('Football', 'team', 7),
  ('Frisbee', 'team', 7),
  ('Rock Climbing', 'individual', 1),
  ('Spikeball', 'team', 2)
ON CONFLICT (name) DO NOTHING;
