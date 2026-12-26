import type { useBoard } from "./useBoard.js";

export type Change = ReturnType<typeof useBoard>["change"];
