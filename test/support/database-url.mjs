/** A database the tests may connect to, with a role that can create databases. */
export const adminUrl = process.env.TEST_DATABASE_URL ?? "postgres://taskboard:taskboard@127.0.0.1:5432/taskboard";
