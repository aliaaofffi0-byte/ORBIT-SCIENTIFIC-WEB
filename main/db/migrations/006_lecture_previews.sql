-- Secure preview support for paid lecture videos.
-- Full media file paths are never returned to unauthorised users.
ALTER TABLE lectures ADD COLUMN preview_video_url TEXT;
