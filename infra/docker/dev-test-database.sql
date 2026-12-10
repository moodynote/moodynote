-- Run once by the Postgres of infra/docker-compose.dev.yml, when its volume is first filled.
-- The database the integration tests empty between tests (infra/test.env).
CREATE DATABASE moodynote_test;
