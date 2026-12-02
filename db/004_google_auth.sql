ALTER TABLE users
ADD COLUMN google_sub VARCHAR(255)
CHARACTER SET ascii COLLATE ascii_bin NULL;

ALTER TABLE users
ADD UNIQUE INDEX uq_users_google_sub (google_sub);
