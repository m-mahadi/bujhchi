export function loginErrorMessage(code: string | undefined): string {
  if (code === "invalid_credentials" || code === "invalid_grant") {
    return "Email or password is incorrect.";
  }

  if (code === "email_not_confirmed") {
    return "Confirm your email before signing in. Check your inbox for the verification link.";
  }

  return "Sign-in failed. Please try again.";
}

export function networkErrorMessage(): string {
  return "Can't reach Bujhchi right now. Check your connection and try again.";
}

export function missingRoleMessage(): string {
  return "We couldn't load your account. Please contact support.";
}

export function teacherWrongSurfaceMessage(): string {
  return "Bujhchi for teachers runs on the web. Open it on a computer to manage your batches.";
}

export function validationErrorMessage(): string {
  return "Enter your email and password.";
}
