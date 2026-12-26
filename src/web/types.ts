export interface User {
  id: number;
  name: string;
  email: string;
}
export interface Board {
  id: number;
  name: string;
  ownerId: number;
}
export interface Card {
  id: number;
  listId: number;
  title: string;
  description: string;
  dueDate: string | null;
  assigneeId: number | null;
  position: number;
}
export interface List {
  id: number;
  name: string;
  position: number;
  cards: Card[];
}
export interface BoardContents extends Board {
  members: User[];
  lists: List[];
}
