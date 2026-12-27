import { Link, usePath } from "./router.js";
import { BoardScreen } from "./screens/BoardScreen.js";
import { MyBoards } from "./screens/MyBoards.js";
import { SignedOut } from "./screens/SignedOut.js";
import { Failed, Loading } from "./status.js";
import { useSession } from "./useSession.js";

export function App() {
  const { user, notice, loadError, load, signedIn, logOut, loggingOut, logoutError } = useSession();
  const path = usePath();

  if (loadError || user === undefined) {
    return <main>{loadError ? <Failed message={loadError} onRetry={() => void load()} /> : <Loading />}</main>;
  }
  if (user === null) return <SignedOut notice={notice} onSignedIn={signedIn} />;

  const boardId = /^\/boards\/(\d+)$/.exec(path)?.[1];
  return (
    // What is typed during a logout would be cleared unasked, so take nothing.
    <div inert={loggingOut}>
      <header>
        <Link to="/">My boards</Link>
        <span>{user.name}</span>
        <button onClick={() => void logOut()} disabled={loggingOut}>
          {loggingOut ? "Logging out…" : "Log out"}
        </button>
      </header>
      {logoutError && (
        <p role="alert" className="error notice">
          {logoutError}
        </p>
      )}
      {boardId ? <BoardScreen key={boardId} id={Number(boardId)} userId={user.id} /> : <MyBoards />}
    </div>
  );
}
