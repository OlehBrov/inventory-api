## Agent skills

### Issue tracker

Issues and specs live as local markdown files under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

The five canonical roles with their default names, recorded in each issue's `Status:` line. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Ticket workflow

After `/implement`, a ticket waits for the user's review. Mark it done only when the user says the review has passed. Then:

1. Commit all of the ticket's uncommitted changes.
2. Tick the checkboxes (`- [x]`) of the acceptance criteria in the ticket once all of them have been verified. If any has not, leave it unticked and tell the user before closing the ticket.
3. Close the ticket in its tracker:
   - **Markdown file**: set `Status: done`, commit that change together with the ticked checkboxes, then push the commits.
   - **GitHub Issues**: push the commits, then close the issue.

Write commit messages in English, in Conventional Commits format. In a ticket's commits, reference the ticket by number and name (e.g. `01-register`); for GitHub Issues, use the issue number.
