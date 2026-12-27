-- One row for each login that failed, or that is still under way (`failed` is false). `key` is a
-- hash of the email and the address it came from.
CREATE TABLE login_failures (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  key bytea NOT NULL,
  failed boolean NOT NULL DEFAULT false,
  attempted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX login_failures_key ON login_failures (key, attempted_at);
CREATE INDEX login_failures_attempted_at ON login_failures (attempted_at);
