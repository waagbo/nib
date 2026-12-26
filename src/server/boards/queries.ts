export const boardColumns = `id, name, owner_id AS "ownerId"`;
export const cardColumns = `id, list_id AS "listId", title, description,
  to_char(due_date, 'YYYY-MM-DD') AS "dueDate", assignee_id AS "assigneeId", position`;
