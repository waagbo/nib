/** The columns of a card as the API gives it. */
// The due date leaves the database as text. As a `Date`, the time zone of the server could change the day.
export const cardColumns = `cards.id, cards.list_id AS "listId", cards.title, cards.description,
  to_char(cards.due_date, 'YYYY-MM-DD') AS "dueDate",
  cards.assignee_id AS "assigneeId", cards.position`;

/** The columns of a list as the API gives it. */
export const listColumns = 'id, name, position';
