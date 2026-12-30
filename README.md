# World Conflict Zone

Interactive 3D atlas of wars and military actions, 1900–2026.

- Pick any year and see the conflicts active then, what happened that year, who was involved, why, and the outcome.
- Full timeline for each conflict; click a date to jump to that year.
- Both sides highlighted on a 3D globe (present-day borders).
- Filter by region, type, country or keyword.

## Run

Open `index.html` in a browser. The globe library loads from jsDelivr, so the globe needs a connection.

To publish with GitHub Pages: repository **Settings → Pages → Deploy from a branch → `main` / root**.

## Edit the data

Edit `data/src/`, then run `python3 tools/build.py` to regenerate `data/data.js`.

```
@Name|start|end or - if ongoing|type|region|lat,lng
A: party; party
B: party
W: why it happened
O: outcome
1914-06-28 dated milestone
```

`data/src/events.json` holds individual attacks and operations from the original starter dataset, with their source links.

Before committing event-data edits, run the structural validation checks:

```bash
python3 tools/test_events.py
```

The validator checks required fields, year indexes, duplicate year/title pairs, HTTPS source links, and date/year alignment warnings. Passing it does **not** independently verify historical claims or the contents of cited sources.

## Accuracy and limits

- Data is current to 30 December 2026. It is **not exhaustive**, especially for internal conflicts.
- Conflict summaries were compiled as short reference notes and have **not each been independently verified**. Check them before citing.
- Many conflict-years have no dated milestone; the app says so rather than inventing one.
- Causes are condensed and often disputed. Start and end years vary between historians.
- Borders: Natural Earth via [world-atlas](https://github.com/topojson/world-atlas).

## Timeline sources

`data/src/sourced/` holds timeline entries with source links, mostly for 2000–2026. Format: `date text | https://url` under `@Conflict name`. Run `python3 tools/build.py` after editing. Entries shown as "no source yet" were written without one. Sourced entries were collected from page summaries and, in some cases, search headlines, and have not been independently spot-checked.
