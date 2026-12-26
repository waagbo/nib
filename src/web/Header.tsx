import { useState } from 'react';
import type { User } from '../shared/types.js';
import { messageOf } from './api.js';
import { Link } from './components.js';

export interface SignedInProps {
  user: User;
  onLogOut: () => Promise<void>;
  /** Something that happened elsewhere, which the user has to hear of. */
  notice?: string;
}

export function Header({ title, user, onLogOut, notice }: SignedInProps & { title: string }) {
  const [error, setError] = useState<string>();
  const logOut = () => {
    setError(undefined);
    onLogOut().catch((caught: unknown) => setError(messageOf(caught)));
  };
  return (
    <header>
      <nav>
        <Link to="/">My boards</Link>
      </nav>
      <h1>{title}</h1>
      <span className="who">{user.name}</span>
      <button type="button" onClick={logOut}>
        Log out
      </button>
      {notice && (
        <p role="alert" className="notice">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="error">
          You are still logged in. {error}
        </p>
      )}
    </header>
  );
}
