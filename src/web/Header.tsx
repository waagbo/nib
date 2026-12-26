import { useState } from 'react';
import type { User } from '../shared/types.js';
import { messageOf } from './api.js';
import { Link } from './components.js';

export interface SignedInProps {
  user: User;
  onLogOut: () => Promise<void>;
}

export function Header({ title, user, onLogOut }: SignedInProps & { title: string }) {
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
      {error && (
        <p role="alert" className="error">
          You are still logged in. {error}
        </p>
      )}
    </header>
  );
}
