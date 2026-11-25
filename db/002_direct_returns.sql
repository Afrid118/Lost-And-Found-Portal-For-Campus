-- Safe to reapply during Docker restarts. Existing database and reports are retained.
ALTER TABLE claims MODIFY COLUMN status ENUM('pending','info_requested','approved','declined','awaiting_desk','ready_for_pickup','completed','direct_arranging','direct_disputed') NOT NULL DEFAULT 'pending';
ALTER TABLE claims ADD COLUMN return_method ENUM('security','direct') NULL;
CREATE TABLE IF NOT EXISTS direct_returns (
 claim_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
 meeting_location VARCHAR(120) NULL,
 meeting_at DATETIME NULL,
 proposed_by BIGINT UNSIGNED NULL,
 accepted_by BIGINT UNSIGNED NULL,
 accepted_at DATETIME NULL,
 owner_confirmed_at DATETIME NULL,
 finder_confirmed_at DATETIME NULL,
 dispute_reason VARCHAR(1000) NULL,
 disputed_by BIGINT UNSIGNED NULL,
 disputed_at DATETIME NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY (claim_id) REFERENCES claims(id) ON DELETE CASCADE,
 FOREIGN KEY (proposed_by) REFERENCES users(id),
 FOREIGN KEY (accepted_by) REFERENCES users(id),
 FOREIGN KEY (disputed_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS direct_messages (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 claim_id BIGINT UNSIGNED NOT NULL,
 author_id BIGINT UNSIGNED NOT NULL,
 message VARCHAR(1500) NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (claim_id) REFERENCES claims(id) ON DELETE CASCADE,
 FOREIGN KEY (author_id) REFERENCES users(id),
 INDEX ix_direct_messages (claim_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
