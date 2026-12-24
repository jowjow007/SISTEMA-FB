CREATE TABLE wa_delivery_status (
 provider_id TEXT PRIMARY KEY,
 status TEXT NOT NULL CHECK(status IN ('sent','delivered','read','failed')),
 error_code INTEGER,
 updated_at INTEGER NOT NULL
);
ALTER TABLE wa_messages ADD COLUMN error_code INTEGER;
ALTER TABLE wa_outbox ADD COLUMN suggestion_id TEXT REFERENCES wa_suggestions(id);
CREATE UNIQUE INDEX wa_one_send_per_suggestion ON wa_outbox(suggestion_id);
ALTER TABLE wa_suggestions ADD COLUMN kind TEXT NOT NULL DEFAULT 'manual' CHECK(kind IN ('manual','ai'));
CREATE INDEX wa_knowledge_scope ON wa_knowledge(scope,client_id,state);
