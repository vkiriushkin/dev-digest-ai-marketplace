# Sample marketplace

Test data for the site. `npm run dev` shows it, and the tests read it. It is never published.

- It has the same layout as this repository.
- All scripts in it only print a text. Nothing runs them.
- Keep the names: tests of several packages use them.

| Plugin | What it covers |
|---|---|
| `complete-tools` | One of each component and two skills. Every fact of the artifact page |
| `simple-skill` | One skill without a description. No category |
| `needs-others` | A dependency on `simple-skill`, and a skill name that `complete-tools` also has |
| `untrusted-text` | Raw HTML, bad links, an image from another host and a wide table |
