CREATE TABLE IF NOT EXISTS users (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 registration_no VARCHAR(50) NOT NULL UNIQUE,
 full_name VARCHAR(120) NOT NULL,
 email VARCHAR(190) NULL,
 role ENUM('student','staff') NOT NULL DEFAULT 'student',
 password_hash VARCHAR(255) NULL,
 active BOOLEAN NOT NULL DEFAULT FALSE,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 INDEX ix_user_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sessions (
 sid VARCHAR(128) PRIMARY KEY,
 sess JSON NOT NULL,
 expires_at DATETIME NOT NULL,
 INDEX ix_sessions_expiry (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS password_tokens (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 user_id BIGINT UNSIGNED NOT NULL,
 token_hash CHAR(64) NOT NULL UNIQUE,
 kind ENUM('activate','reset') NOT NULL,
 expires_at DATETIME NOT NULL,
 consumed_at DATETIME NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
 INDEX ix_token_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS reports (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 ref_no VARCHAR(30) NOT NULL UNIQUE,
 owner_id BIGINT UNSIGNED NOT NULL,
 idempotency_key VARCHAR(80) NOT NULL,
 kind ENUM('lost','found') NOT NULL,
 title VARCHAR(120) NOT NULL,
 category VARCHAR(60) NOT NULL,
 category_other VARCHAR(80) NULL,
 incident_date DATE NOT NULL,
 incident_time TIME NULL,
 location VARCHAR(80) NOT NULL,
 location_other VARCHAR(120) NULL,
 description VARCHAR(1200) NOT NULL,
 private_detail VARCHAR(1200) NOT NULL,
 image_path VARCHAR(150) NULL,
 image_mime VARCHAR(30) NULL,
 custody ENUM('finder','security') NULL,
 desk_location VARCHAR(120) NULL,
 desk_confirmed_at DATETIME NULL,
 desk_confirmed_by BIGINT UNSIGNED NULL,
 status ENUM('pending_review','changes_requested','published','withdrawn','recovered','returned','rejected') NOT NULL DEFAULT 'pending_review',
 staff_note VARCHAR(1200) NULL,
 approved_claim_id BIGINT UNSIGNED NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE KEY uq_report_retry (owner_id,idempotency_key),
 INDEX ix_report_public (status,kind,incident_date),
 INDEX ix_report_owner (owner_id,status),
 FOREIGN KEY (owner_id) REFERENCES users(id),
 FOREIGN KEY (desk_confirmed_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS claims (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 ref_no VARCHAR(30) NOT NULL UNIQUE,
 found_report_id BIGINT UNSIGNED NOT NULL,
 claimant_id BIGINT UNSIGNED NOT NULL,
 linked_lost_report_id BIGINT UNSIGNED NULL,
 evidence TEXT NOT NULL,
 status ENUM('pending','info_requested','approved','declined','awaiting_desk','ready_for_pickup','completed') NOT NULL DEFAULT 'pending',
 pickup_instructions TEXT NULL,
 reviewed_by BIGINT UNSIGNED NULL,
 reviewed_at DATETIME NULL,
 handed_over_by BIGINT UNSIGNED NULL,
 handed_over_at DATETIME NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE KEY uq_claim_item_student (found_report_id,claimant_id),
 INDEX ix_claim_queue (status,created_at),
 FOREIGN KEY (found_report_id) REFERENCES reports(id),
 FOREIGN KEY (linked_lost_report_id) REFERENCES reports(id),
 FOREIGN KEY (claimant_id) REFERENCES users(id),
 FOREIGN KEY (reviewed_by) REFERENCES users(id),
 FOREIGN KEY (handed_over_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS claim_messages (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 claim_id BIGINT UNSIGNED NOT NULL,
 author_id BIGINT UNSIGNED NOT NULL,
 message TEXT NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (claim_id) REFERENCES claims(id) ON DELETE CASCADE,
 FOREIGN KEY (author_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS report_links (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 lost_report_id BIGINT UNSIGNED NOT NULL,
 found_report_id BIGINT UNSIGNED NOT NULL,
 created_by BIGINT UNSIGNED NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE KEY uq_report_link (lost_report_id,found_report_id),
 FOREIGN KEY (lost_report_id) REFERENCES reports(id),
 FOREIGN KEY (found_report_id) REFERENCES reports(id),
 FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS notifications (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 user_id BIGINT UNSIGNED NOT NULL,
 body VARCHAR(255) NOT NULL,
 target_path VARCHAR(160) NOT NULL,
 read_at DATETIME NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
 INDEX ix_notif_user (user_id,read_at,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_events (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 actor_id BIGINT UNSIGNED NULL,
 action VARCHAR(80) NOT NULL,
 subject_type VARCHAR(25) NOT NULL,
 subject_id BIGINT UNSIGNED NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL,
 INDEX ix_audit_subj (subject_type,subject_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
