https://github.com/sizijaxer/CMS/issues/22

## Problem Statement

Every new CMS user starts with the same system default password, and 重設為預設密碼 Reset Password to Default gives it to a user again. Nothing asks them to change it. Anyone who knows the default password can sign in as any user who never changed theirs, Admins included, and everything they do is recorded under that user's name.

## Solution

A user who signs in with the system default password must choose their own password before they can use anything else.

- **Change password page**: after login, the only page that opens. It has no sidebar, only an explanation, the password form and logout. After the change the user goes straight on to the page they asked for.
- **API**: until the password is changed, the user's token is refused everywhere except for changing the password, so the rule cannot be avoided by calling the API directly.
- **Earlier sessions end**: changing or resetting a password ends every session opened before it. Someone who signed in with the default password does not gain access when the real user changes it.

It applies however the user got the default password: created in the CMS, loaded by a script, or reset by an Admin.

## User Stories

### Signing in with the default password

1. As a new user, I want to be told to change the default password when I first sign in, so that nobody else can sign in as me.
2. As a user whose password an Admin has just reset, I want the same request at my next login, so that the shared password does not stay in use.
3. As a user loaded into the database by a script, I want the same rule, so that it does not depend on how my account was made.
4. As a user with the default password, I want the page to say why I am there, so that I don't think the system is broken.
5. As a user with the default password, I want to see the password rule up front, so that I can choose a valid password the first time.
6. As a user with the default password, I want a wrong current password, a weak new password or a mismatched confirmation shown on its field, so that I can correct it.
7. As a user with the default password, I want to be refused if I choose the default password again, so that the change means something.
8. As a user who has changed the password, I want to go on without signing in again, so that I can start work at once.
9. As a user who opened a link before login, I want to reach that link after the change, so that I don't have to find it again.
10. As a user with the default password, I want to log out without changing it, so that I can leave a shared computer.
11. As a user with the default password, I want a refresh or a typed URL to bring me back to the change password page, so that I always know what to do next.
12. As a user with my own password, I want to sign in as before, so that the rule does not get in my way.
13. As a user with my own password, I want the change password page to send me home, so that I use 我的資料 My Profile for ordinary changes.

### Protecting the system

14. As a system owner, I want the API itself to refuse users with the default password, so that the rule holds outside the CMS pages too.
15. As a system owner, I want new endpoints to be covered by the rule without extra work, so that none is left open by mistake.
16. As a system owner, I want a token issued before a password change to stop working, so that an intruder is shut out when the real user changes the password.
17. As a system owner, I want a deleted user's token to stop working, so that deletion takes effect at once.
18. As a user, I want changing my password on 我的資料 My Profile to sign out my other sessions, so that I can shut out someone who knows my old password.
19. As a user, I want to stay signed in on the tab where I changed my password, so that I can go on working.
20. As a user, I want 我的資料 My Profile to refuse the default password as a new one, so that I don't lock myself out of the other pages.

### Admins and operators

21. As an Admin, I want resetting a user's password to end that user's sessions at once, so that a reset helps when an account is misused.
22. As an Admin with the default password, I want to be held to the same rule, so that the most powerful accounts are not the exception.
23. As an auditor, I want password changes and resets recorded as they are today, so that I can see who changed what and when.
24. As an operator, I want no schema change and no script, so that the release is a deployment only.
25. As an operator, I want users to be able to sign in when no default password is configured, so that a configuration mistake does not stop the whole CMS.
26. As an operator, I want a warning in the log in that case, so that I notice the rule is not being applied.

## Implementation Decisions

### Who must change the password

- A user must change the password when their stored password hash is that of the default password now in the system configuration. This is worked out on each request; there is no flag and no schema change.
- If the configured default password is changed later, users still on the old one are no longer asked. This limit is accepted.
- If no default password is configured, nobody is asked, and a warning is logged at login.

### Tokens

- A token carries the password time (`PasswordUpdatedTime`) of the user it was issued for. If that is no longer the stored time, or the token has none, the answer is 401. A user whose password was never changed has no stored time, which is a valid value of its own.
- This 401 means the token is no longer valid. It is not a business error, so it follows the rule that the UI signs out on any 401.
- A deleted user's token is also 401. An inactive user's token behaves as before, and role changes and renames still wait for the next login.
- The check reads the user's row on every request with a token. It is not cached, so a reset applies at once.
- A script that changes a password hash directly must change the password time too, or older tokens keep working.

### API contract

- Login answers 200 with the profile and token as before, plus `mustChangePassword`.
- While the password must be changed, every endpoint that needs a JWT answers 403 ProblemDetails with a Chinese `detail` and `code: "password_change_required"`. The check runs before role checks.
- The only exception is the change-password endpoint. Reading the current user and editing the profile are refused too. Login needs no token, and logout happens in the browser.
- Exceptions are marked on the endpoint, and the authorization tests list them, so adding one is a deliberate act.
- Change password checks, in order: the current password, complexity, that the new password is not the default one, then the confirmation. Each failure is a 400 keyed by field.
- A successful change returns the same body as login, with a new token, instead of 204.

### Report key

- Usage reports sent with a report key (ADR 0002, #14) are not covered by this rule. The key can only report usage, and refusing it would only lose records.
- Managing the key on 我的資料 My Profile uses a JWT, so it is covered.

### RowAudit

- Nothing new. A change or reset writes one `AppUser` Update row naming the changed columns, never the hash.

### Frontend

- The change password page sits outside the app shell. It has its own guard: signed-out users go to login, and users with their own password go home.
- The sign-in guard sends a user who must change the password to that page from every other page, keeping the page they asked for. The menu is not requested until the change is done.
- A 403 with `password_change_required` in the middle of a session leads to the same page.
- The password form is one component, shared by the change password page and 我的資料 My Profile. The current password is typed again, because carrying it over from login would mean keeping it in the browser.
- After a change, the session goes on with the new token and the user's list filters are kept.

### Rollout

- The API and the frontend must be deployed together.
- Everyone signs in once more after the release, because existing tokens have no password time. Users still on the default password are asked to change it then.

## Testing Decisions

Good tests here check what a caller or user can observe: responses, stored rows, visible text and where navigation ends up. They do not check private methods, SQL text or component internals.

**Seam 1: the HTTP API**, through the existing integration test fixture and its throwaway database.

- The rule: login says whether the password must be changed; other endpoints are refused and save nothing, for an Admin too; change password works and its new token opens the rest.
- The default password is refused as the new one, in a forced change and in a voluntary one.
- Tokens: ended by a reset, by the user's own change and by deletion; a token from the default password never becomes valid; a token with no password time is 401.
- Configuration: with no default password, nobody is asked.
- Exceptions: the authorization tests list the one endpoint that stays open.
- Report key: once usage reports (#14) exist, a user with the default password can still send them, but cannot manage the key.

Prior art: the login, change password, authorization and AppUser API tests. Test tokens now carry the password time.

**Seam 2: rendered Angular components with the API faked** (Karma + Jasmine).

- The real app shell, guards and services together: login with the default password, refresh and typed URLs, the change itself, logout, and a 403 in the middle of a session.
- The password form on 我的資料 My Profile, with its field errors and the new token.

Prior art: the app shell, guard, interceptor and profile specs.

## Out of Scope

- Passwords that expire after a time.
- Password history, or refusing a user's earlier passwords.
- A limit on failed logins.
- Showing in the AppUser list who still has the default password.
- Changing the password hash algorithm.
- A different starting password for each user, or sending one by email.
- Ending tokens on deactivation, role changes or renames.

## Further Notes

- This was implemented on the branch `feature-must-change-password` before the spec was published, and is waiting for review. Continue from that branch; do not start again.
- The report key work (#13) was merged to `develop` after the branch started. The two still have to be merged and tested together.
