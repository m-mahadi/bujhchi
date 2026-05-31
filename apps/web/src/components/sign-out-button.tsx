import { logoutAction } from "../lib/auth/logout";

export function SignOutButton() {
  return (
    <form action={logoutAction}>
      <button type="submit" className="link-button">
        Sign out
      </button>
    </form>
  );
}
