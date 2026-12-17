# 1. Menu assignments do not restrict the business APIs

Status: accepted (dynamic menu spec, #3)

## Context

選單權限 Menu Authorization lets an Admin choose which menu items each AppRole sees. The name suggests access
control, and someone reading it may expect a user without 課程 Course to be refused `/api/courses`.

## Decision

Menu assignments decide the sidebar and which pages open in the app. They are not a data security boundary: every
business API and lookup accepts any signed-in user. Only role, user and menu management require the `Admin` role.

## Consequences

- A user can read and change data outside their menu by calling the API directly. This is accepted, not a bug.
- `AuthorizationTests.Token_for_a_non_admin_role_is_accepted` keeps it that way.
- Making menus a security boundary later means an authorization check per endpoint, mapped from API routes to menu
  pages. That is a new decision, which would replace this one.
