-- One row for each failed login, and for each attempt that the server examines now.
CREATE TABLE login_failures (
  id        integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email     text NOT NULL,
  address   text NOT NULL,
  failed_at timestamptz NOT NULL
);

CREATE INDEX login_failures_key ON login_failures (email, address);
CREATE INDEX login_failures_failed_at ON login_failures (failed_at);

-- A session stops after 30 days without use.
ALTER TABLE sessions ADD COLUMN last_used_at timestamptz NOT NULL DEFAULT now();
