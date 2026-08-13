import { logoutAction } from "../lib/auth/logout";
import { Button } from "./ui/button";
import { LogOut } from "lucide-react";

export function SignOutButton() {
  return (
    <form action={logoutAction}>
      <Button type="submit" variant="ghost" size="sm" className="link-button">
        <LogOut aria-hidden="true" size={15} />
        Sign out
      </Button>
    </form>
  );
}
