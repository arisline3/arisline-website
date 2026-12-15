# Analysis scripts

`analyze_home_sales.py` independently calculates the fixed Q1–Q6 answers, the P1 price-quality effect, and example settings for Q7–Q10 from `data/college_town_home_sales.csv`. It uses only Python's standard library and prints JSON to standard output:

```sh
python3 scripts/analyze_home_sales.py
```

The website itself reads the CSV in the browser. The script does not modify any dataset file or create generated website data.
