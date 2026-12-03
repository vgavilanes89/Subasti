-- Vehicle parts: which vehicles a listing fits (each fitment is one line:
-- make, model, year range, trim, engine litres, drivetrain), or universal.
ALTER TABLE items ADD COLUMN IF NOT EXISTS fits_all BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE items ADD COLUMN IF NOT EXISTS fitments JSONB NOT NULL DEFAULT '[]'::jsonb;

-- A person's garage: the vehicles they own, so parts that fit can be pointed out.
-- Only the vehicle is kept. Owner details from the registry are never stored.
CREATE TABLE IF NOT EXISTS user_vehicles (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  plate TEXT,
  make TEXT NOT NULL,
  model TEXT NOT NULL,
  year INTEGER NOT NULL,
  trim TEXT,
  engine NUMERIC(3,1),
  drivetrain TEXT,
  nickname TEXT,
  source TEXT NOT NULL DEFAULT 'manual',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_vehicles_user ON user_vehicles (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_vehicles_plate ON user_vehicles (user_id, plate) WHERE plate IS NOT NULL;
