# The Campus Market

A public, static analysis website for the College-town home sales dataset. It answers ten business questions about city and campus-area prices, sale timing, property taxes, and campus distance, with an interactive exploration area and a methods section.

## Live site

https://arisline3.github.io/arisline-website/

## What is on the site

- **Q1–Q6:** fixed comparisons computed from the full dataset under each question's stated scope.
- **Q7–Q10:** interactive answers recalculated from the selected bedroom count, price interval, city/year, or campus/budget settings.
- **Explore:** filters for campus area, city, sale year, bedrooms, inclusive price range, campus distance, garage, basement, and fireplace; a median-coordinate city map; key numbers; a sortable table; and two-city comparison.
- **Insights:** a measured example of how the price-scope rule affects means and rankings, and the researcher's reflection on using a coding agent.
- **Data & methods:** price rules, date handling, missing-value treatment, campus assignment, and the dataset citation.

The site uses plain HTML, CSS, and JavaScript. The browser reads the original CSV directly; no build step or generated data file is required. The map places cities at the medians of their recorded sale coordinates, not at campus landmarks.

## Data notes and definitions

For standard price analyses, a valid sale price is **$10,000 through $5,000,000 inclusive**. This is an analysis scope, not a claim that every sale outside the range is erroneous. Q2 explicitly uses all rows. Q3 compares all rows with the valid-price range. Q9 uses every row with a recorded sale date, regardless of price.

Q1, Q4–Q8, and Q10 use valid-price sales. Q5 and Q8 additionally require both listing and contract dates. Days on market is `contract_date - list_date`; a row without either date is not used in a DOM median. Q6 sums tax and sale prices over the same rows: valid sale price, annual tax greater than zero, and annual tax less than 10% of the sale price. Blank garage, basement, and fireplace values are treated as Unknown in the filters. Other missing values are excluded only from calculations that need them.

Cities are grouped and labeled by city and state together. No rows are removed because addresses repeat; `listing_id` identifies each sale.

The collection source reports values that have not been independently verified against county records. Addresses are not unique; the site retains each sale row and does not deduplicate by address.

## Independently check the calculations

Run the standard-library Python reference script from the repository root:

```sh
python3 scripts/analyze_home_sales.py
```

It reads `data/college_town_home_sales.csv` as text, independently calculates Q1–Q6 and P1, and prints JSON with reproducible example settings for Q7–Q10 (3 bedrooms; $300,000–$600,000; Gainesville, FL in 2025; and Purdue, $500,000 maximum, at least 3 bedrooms). No generated values are hard-coded into the website.

## Publishing

GitHub Pages publishes the repository root using `.github/workflows/pages.yml`. The workflow runs on pushes to `main`; merge changes into `main` for the public site to update. Configure **Settings → Pages → Build and deployment → Source: GitHub Actions**.

## Citation

College-town home sales dataset, version 1.0 (2026). University of Illinois-Deloitte Foundation Center for Business Emerging Technologies. Data collected March 2026.

## Tools

Plain HTML, CSS, and JavaScript; DM Sans and DM Serif Display from Google Fonts; Python 3 standard library for independent verification.
