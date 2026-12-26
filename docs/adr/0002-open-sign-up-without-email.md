# Open sign-up, and the app sends no email

Taskboard may be on the public internet, and anyone who can reach it can sign up. The app sends no email, because that needs an outside mail service and the design runs it with only the server and PostgreSQL. So it does not verify email addresses, and an owner adds a member by email at once, with no invitation to accept.

## Consequences

- A person can sign up with another person's email address and be added to boards as that person.
- A user can be added to a board by a stranger. The user can leave the board, but the owner can add the user again.
- There is no password reset.
- Rate limits and size caps slow abuse but do not stop it. The operator removes users directly in the database.

Email verification or invitations can come later. Addresses that signed up before then are still unverified.
