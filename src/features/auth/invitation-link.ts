export function invitationMagicLinkBody(email: string) {
  return {
    email,
    callbackURL: "/set-password",
    errorCallbackURL: `/invitation-expired?email=${encodeURIComponent(email)}`,
  };
}
