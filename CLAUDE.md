# UNMUTE — notes for Claude

Final class project (peer-feedback web app). Read README.md for setup, file layout and backend rules.

## How to work with the developer

- Reply in Thai. The developer is learning: explain what a change does and where data flows (route → query → `res.render` → EJS) before or while editing.
- They must be able to explain and live-fix the code in a presentation, so keep code simple and readable; prefer plain Express/EJS over new libraries or abstractions.
- Code comments are in Thai and short; keep that style.
- Don't commit, push or deploy unless asked. Never print values from `.env`.

## Stack and conventions

- Express 5 (async route errors go to the error handler in app.js), EJS 7, mysql2/promise pool in `db.js`, CommonJS.
- Table for groups is `teams` (`groups` is a reserved word in MySQL).
- Every POST form must include `<%- include("partials/csrf") %>`; requests without a valid `_csrf` get 403.
- CSP is `script-src 'self'`: no inline `<script>` or `onclick=`; put JS in `public/js/`. No EJS inside `style="..."` attributes either.
- Validate ids with `Number.isInteger(id) && id > 0` before querying.
- Member-only routes use `middleware/requireLogin.js`.
- After any action that can change badge stats, call `awardBadges(userId)` from `badges.js` (for every user affected).
- Emails go through `mailer.js` and are sent in the background; without SMTP settings they print to the terminal.
- New tables: add to `schema.sql` (InnoDB, utf8mb4) and remind the developer to import it on the live site too.

## Running

- `npm run dev` (watch mode, reads `.env`), `npm start` in production.
- Demo data: `seed.sql` (password `unmute1234` for all demo accounts), local only.
- Live: https://unmute.alwaysdata.net — after uploading, the site owner must press Restart in alwaysdata.
