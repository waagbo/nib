// What a query selects to give the shapes in `shared/types`.
export const userColumns = "id, name, email";
export const boardColumns = `id, name, owner_id AS "ownerId"`;
export const listColumns = "id, name, position";
export const cardColumns = `id, list_id AS "listId", title, description,
  to_char(due_date, 'YYYY-MM-DD') AS "dueDate", assignee_id AS "assigneeId", position`;
