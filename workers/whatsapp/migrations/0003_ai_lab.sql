-- Aggregate test request count only. No contact, conversation or prompt content.
CREATE TABLE wa_ai_lab_usage (
 day TEXT PRIMARY KEY,
 attempts INTEGER NOT NULL CHECK(attempts BETWEEN 0 AND 20)
);
