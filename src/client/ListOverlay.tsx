import type { List, User } from "./api";
import { cardClass, CardFace } from "./CardFace";

interface Props {
  list: List;
  members: User[];
  today: string;
}

/** A picture of a List, which follows the pointer while the List is dragged. */
export function ListOverlay({ list, members, today }: Props) {
  return (
    <div className="list overlay" aria-hidden="true">
      <div className="list-title">
        <h2>{list.name}</h2>
      </div>
      <ul className="cards">
        {list.cards.map((card) => (
          <li key={card.id}>
            <div className={cardClass(card, today)}>
              <CardFace card={card} members={members} today={today} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
