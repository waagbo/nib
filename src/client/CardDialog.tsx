import { useEffect, useId, useRef, useState } from "react";
import type { Card, User } from "../shared/types.js";
import { api } from "./api.js";
import { useUnsaved } from "./drafts.js";
import type { BoardState } from "./useBoard.js";
import { Confirm, DeleteButton, focusIfLost, Modal, useSubmit } from "./ui.js";
import styles from "./ui.module.css";

interface Fields { title: string; description: string; dueDate: string; assigneeId: string }
const KEYS = ["title", "description", "dueDate", "assigneeId"] as const;
const LABELS: Record<keyof Fields, string> = {
  title: "Title", description: "Description", dueDate: "Due date", assigneeId: "Assigned to",
};

const fieldsOf = (card: Card): Fields => ({
  title: card.title,
  description: card.description,
  dueDate: card.dueDate ?? "",
  assigneeId: card.assigneeId === null ? "" : String(card.assigneeId),
});

/** `saved` moves to `next`; fields the user has not changed follow it. */
function follow(form: { saved: Fields; typed: Fields }, next: Fields, sent: Fields = form.saved) {
  const typed = { ...form.typed };
  for (const key of KEYS) if (typed[key] === sent[key]) typed[key] = next[key];
  return { saved: next, typed };
}

export function CardDialog({ opened, card, members, state, onClose }: {
  /** The card as it was when it was opened. */
  opened: Card;
  /** The card as the board has it now; missing once someone deleted it. */
  card: Card | undefined;
  members: User[];
  state: BoardState;
  onClose(): void;
}) {
  const [form, setForm] = useState(() => ({ saved: fieldsOf(opened), typed: fieldsOf(opened) }));
  const [asking, setAsking] = useState(false);
  const [status, setStatus] = useState("");
  const [problem, setProblem] = useState("");
  const date = useRef<HTMLInputElement>(null);
  const { busy, error, submit } = useSubmit(state.recover);
  const id = useId();
  const changed = KEYS.filter((key) => form.typed[key] !== form.saved[key]);
  const dirty = changed.length > 0;
  const gone = !card;
  /** A field's value as the user sees it, for showing what was not saved. */
  const shown = (key: keyof Fields) => {
    const value = form.typed[key];
    if (key !== "assigneeId") return value || "(cleared)";
    if (!value) return "Nobody";
    return members.find((member) => String(member.id) === value)?.name ?? "No longer a member";
  };
  const discard = useUnsaved(dirty ? changed.map((key) => `${LABELS[key]}: ${shown(key)}`).join(" · ") : null);

  const latest = card && JSON.stringify(fieldsOf(card));
  useEffect(() => {
    if (latest) setForm((now) => follow(now, JSON.parse(latest)));
  }, [latest]);

  const set = (key: keyof Fields, value: string) => {
    setStatus("");
    setForm((now) => ({ ...now, typed: { ...now.typed, [key]: value } }));
  };
  // A half-typed date reads as empty, so it does not show as a change.
  const close = () => (dirty || date.current?.validity.badInput ? setAsking(true) : onClose());

  function save() {
    // A half-typed date reads as empty, which would clear the saved one.
    if (date.current?.validity.badInput) return setProblem("Finish the due date, or clear it.");
    setProblem("");
    if (!dirty) return;
    const sent = form.typed;
    const body: Record<string, unknown> = {};
    for (const key of changed) {
      body[key] = key === "dueDate" ? sent[key] || null
        : key === "assigneeId" ? (sent[key] ? Number(sent[key]) : null)
        : sent[key];
    }
    void submit(async () => {
      setStatus("");
      const saved = await api<Card>("PATCH", `/api/cards/${opened.id}`, body);
      setForm((now) => follow(now, fieldsOf(saved), sent));
      setStatus("Saved");
      void state.reload();
    });
  }

  return (
    <Modal label="Card" onClose={close} className={styles.wide}>
      <form noValidate className={styles.stack} onSubmit={(event) => { event.preventDefault(); save(); }}>
        {gone && (
          <p role="alert" className="error">
            Someone else deleted this card. What you typed is still here, so you can copy it.
          </p>
        )}
        <label htmlFor={`${id}t`}>{LABELS.title}</label>
        <input id={`${id}t`} value={form.typed.title} autoFocus autoComplete="off"
          onChange={(e) => set("title", e.target.value)} />
        <label htmlFor={`${id}d`}>{LABELS.description}</label>
        <textarea id={`${id}d`} rows={8} value={form.typed.description}
          onChange={(e) => set("description", e.target.value)} />
        <label htmlFor={`${id}u`}>{LABELS.dueDate}</label>
        <input id={`${id}u`} ref={date} type="date" value={form.typed.dueDate}
          onChange={(e) => set("dueDate", e.target.value)} />
        <label htmlFor={`${id}a`}>{LABELS.assigneeId}</label>
        <select id={`${id}a`} value={form.typed.assigneeId} onChange={(e) => set("assigneeId", e.target.value)}>
          <option value="">Nobody</option>
          {members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
          {form.typed.assigneeId && !members.some((m) => String(m.id) === form.typed.assigneeId) && (
            <option value={form.typed.assigneeId}>No longer a member</option>
          )}
        </select>
        {(problem || error) && <p role="alert" className="error">{problem || error}</p>}
        <p role="status">{status}</p>
        <div className={styles.row}>
          {!gone && (
            <DeleteButton label="Delete card" question="Delete this card?" disabled={busy} onDelete={() => submit(async () => {
              await api("DELETE", `/api/cards/${opened.id}`);
              discard();
              onClose();
              void state.reload().then(focusIfLost);
            })} />
          )}
          <button type="button" onClick={close}>Close</button>
          <button type="submit" className="primary" disabled={busy || gone}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
      {asking && (
        <Confirm question="Discard your changes?" action="Discard changes" cancel="Keep editing"
          onCancel={() => setAsking(false)} onConfirm={() => { discard(); onClose(); }} />
      )}
    </Modal>
  );
}
