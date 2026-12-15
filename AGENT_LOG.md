# Agent log

Add a dated entry each time you work with your AI coding agent, with the newest entry at the bottom. Each entry records what you asked the agent, what it produced, and what you checked or changed. Paste your key prompts in exactly as you typed them. Include at least one time the agent got something wrong, and how you caught it.

Copy this outline for each entry:

```markdown
## YYYY-MM-DD: What you worked on

- **Asked:** "Paste your prompt here."
- **Agent produced:** What it made or changed.
- **Checked or changed:** How you checked it, and what you fixed.
```

## 2026-12-13: Comparing top-decile home sales

- **Asked:** "The task in the screenshot is only an example: Read AGENTS.md and docs/data_description_sheet.md first. Then replace the placeholder index.html with a page that shows the top 10% of all houses sold in each city, and compares these figures between cities and states"
- **Agent produced:** Replaced the placeholder with a responsive dashboard that reads the CSV, ranks city and state top-decile sale groups, and compares their median prices and cohort floors. Excluded prices below $1,000 and above $5 million.
- **Checked or changed:** Compared the browser output with independently computed CSV results and tested city/state switching and a 390px mobile viewport. My first browser-evaluation call incorrectly assumed a `page` object was available and raised a ReferenceError; I reran the check using the page's document APIs.

## 2026-12-15: Building the Part 2 analysis website

- **Asked:** "Build a public website that analyzes the college-town home sales dataset." The request specified Q1–Q10, an Insights section, interactive filters and map, shareable state, accessibility, responsive layouts, themes, and three separately committed design rounds.
- **Agent produced:** Added the static analysis website, an independent Python reference script, documentation, and four branch commits: the first working version followed by three design rounds. The P2 reflection uses only the experience the researcher supplied.
- **Checked or changed:** Compared Q1–Q6 and the Q7–Q10 examples with `python3 scripts/analyze_home_sales.py`; verified inclusive price filtering, the $5 million cap, URL restoration, map selection, feature filters, sorting, light/dark mode, and fixed Q1 results under changed filters. Browser checks at 320px and 390px found no horizontal overflow. An early browser run caught URL-state code mistakenly placed in the CSV parser; I moved it to URL serialization and reran the checks. The commit guard also caught a malformed co-author trailer on the first design-round attempt; I retried with a valid trailer.
