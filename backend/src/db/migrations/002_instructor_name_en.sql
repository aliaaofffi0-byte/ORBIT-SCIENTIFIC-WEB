-- Adds an English name field for instructors, alongside the existing Arabic `name` column.
-- Additive only - does not touch existing data.
ALTER TABLE instructors ADD COLUMN name_en TEXT;
