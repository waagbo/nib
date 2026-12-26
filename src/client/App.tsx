import { useEffect, useState } from "react";
import { api, onLoginEnded, type User } from "./api";
import { AuthScreen } from "./AuthScreen";
import { MyBoards } from "./MyBoards";

export function App() {
  // undefined until the server has said whether anyone is logged in
  const [user, setUser] = useState<User | null>();
  const [error, setError] = useState("");

  useEffect(() => {
    onLoginEnded(() => setUser(null));
    const check = () => {
      api<User>("GET", "/me").then(
        (me) => {
          setError("");
          setUser(me);
        },
        (failure) => {
          if (failure.status !== 401) setError(failure.message);
        },
      );
    };
    check();
    // The login may have ended while the User was away, for example in another tab.
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, []);

  if (user === undefined) {
    return (
      error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )
    );
  }
  if (user === null) return <AuthScreen onLogin={setUser} />;
  return <MyBoards user={user} onLogout={() => setUser(null)} />;
}
