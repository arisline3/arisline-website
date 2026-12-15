#!/usr/bin/env python3
"""Independently calculate fixed answers and reproducible interactive examples."""

import csv
import datetime
import json
import statistics
from collections import Counter, defaultdict
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "data" / "college_town_home_sales.csv"
LOW_PRICE = 10_000
HIGH_PRICE = 5_000_000


def median(values):
    return statistics.median(values) if values else None


def year_of(row):
    return row["sale_date"][:4] if row["sale_date"] else None


def eligible_price(row):
    return LOW_PRICE <= int(row["sale_price"]) <= HIGH_PRICE


def group_rows(rows, field):
    groups = defaultdict(list)
    for row in rows:
        key = f"{row['city']}, {row['state']}" if field == "city" else row[field]
        groups[key].append(row)
    return groups


def money(value):
    return round(value, 2) if value is not None else None


with SOURCE.open(newline="", encoding="utf-8-sig") as file:
    sales = list(csv.DictReader(file))

prices = [int(row["sale_price"]) for row in sales]
valid_sales = [row for row in sales if eligible_price(row)]

q1 = []
for city, rows in group_rows(valid_sales, "city").items():
    q1.append({
        "city": city,
        "state": rows[0]["state"],
        "sales": len(rows),
        "median": median([int(row["sale_price"]) for row in rows]),
    })
q1.sort(key=lambda result: (-result["median"], result["city"]))

q2 = []
for city, rows in group_rows(sales, "city").items():
    city_prices = [int(row["sale_price"]) for row in rows]
    city_median = median(city_prices)
    q2.append({
        "city": city,
        "sales": len(rows),
        "mean": money(statistics.mean(city_prices)),
        "median": city_median,
        "gap_pct": money((statistics.mean(city_prices) - city_median) / city_median * 100),
        "maximum": max(city_prices),
        "maximum_count": city_prices.count(max(city_prices)),
    })
q2.sort(key=lambda result: (-result["gap_pct"], result["city"]))
outlier_city = q2[0]["city"]
all_mean_by_city = {
    city: statistics.mean(int(row["sale_price"]) for row in rows)
    for city, rows in group_rows(sales, "city").items()
}
rule_mean_by_city = {
    city: statistics.mean(int(row["sale_price"]) for row in rows)
    for city, rows in group_rows(valid_sales, "city").items()
}
all_mean_rank = sorted(all_mean_by_city, key=lambda city: (-all_mean_by_city[city], city)).index(outlier_city) + 1
rule_mean_rank = sorted(rule_mean_by_city, key=lambda city: (-rule_mean_by_city[city], city)).index(outlier_city) + 1
outlier_city_rows = group_rows(sales, "city")[outlier_city]
outlier_city_valid = [row for row in outlier_city_rows if eligible_price(row)]

q3_all = sorted(
    ((city, statistics.mean(int(row["sale_price"]) for row in rows))
     for city, rows in group_rows(sales, "city").items()),
    key=lambda item: (-item[1], item[0]),
)
q3_rule = sorted(
    ((city, statistics.mean(int(row["sale_price"]) for row in rows))
     for city, rows in group_rows(
         [row for row in sales if LOW_PRICE <= int(row["sale_price"]) <= HIGH_PRICE],
         "city",
     ).items()),
    key=lambda item: (-item[1], item[0]),
)
q3_all_rank = {city: index for index, (city, _) in enumerate(q3_all, 1)}
q3_rule_rank = {city: index for index, (city, _) in enumerate(q3_rule, 1)}
q3 = [
    {
        "city": city,
        "all_rank": q3_all_rank[city],
        "filtered_rank": q3_rule_rank[city],
        "change": q3_rule_rank[city] - q3_all_rank[city],
    }
    for city, _ in q3_all
]

q4 = []
for campus, rows in group_rows(valid_sales, "university").items():
    yearly = {
        year: median([
            int(row["sale_price"]) for row in rows
            if year_of(row) == year
        ])
        for year in ("2024", "2025")
    }
    if yearly["2024"] is not None and yearly["2025"] is not None:
        q4.append({
            "campus": campus,
            "median_2024": yearly["2024"],
            "median_2025": yearly["2025"],
            "change_pct": money((yearly["2025"] - yearly["2024"]) / yearly["2024"] * 100),
        })
q4.sort(key=lambda result: (-result["change_pct"], result["campus"]))

q5_groups = defaultdict(list)
for row in valid_sales:
    if row["list_date"] and row["contract_date"]:
        days = (datetime.date.fromisoformat(row["contract_date"])
                - datetime.date.fromisoformat(row["list_date"])).days
        q5_groups[row["university"]].append(days)
q5 = [
    {"campus": campus, "sales": len(days), "median_days": median(days)}
    for campus, days in q5_groups.items()
]
q5.sort(key=lambda result: (-result["median_days"], result["campus"]))

q6_groups = defaultdict(lambda: {"tax": 0.0, "price": 0, "sales": 0})
for row in valid_sales:
    price = int(row["sale_price"])
    tax = float(row["tax_annual_amount"]) if row["tax_annual_amount"] else 0
    if 0 < tax < price * 0.1:
        group = q6_groups[row["university"]]
        group["tax"] += tax
        group["price"] += price
        group["sales"] += 1
q6 = [
    {
        "campus": campus,
        "sales": values["sales"],
        "tax": round(values["tax"], 2),
        "price": values["price"],
        "rate_pct": money(values["tax"] / values["price"] * 100),
    }
    for campus, values in q6_groups.items()
]
q6.sort(key=lambda result: (-result["rate_pct"], result["campus"]))

sample_q7_groups = defaultdict(list)
for row in valid_sales:
    if int(row["beds"]) == 3:
        sample_q7_groups[f"{row['city']}, {row['state']}"].append(int(row["sale_price"]))
sample_q7 = sorted(
    [
        {"city": city, "sales": len(city_prices), "median": median(city_prices)}
        for city, city_prices in sample_q7_groups.items()
    ],
    key=lambda result: (result["median"], result["city"]),
)

sample_q8_groups = defaultdict(list)
for row in sales:
    price = int(row["sale_price"])
    if 300_000 <= price <= min(600_000, HIGH_PRICE) and row["list_date"] and row["contract_date"]:
        days = (datetime.date.fromisoformat(row["contract_date"])
                - datetime.date.fromisoformat(row["list_date"])).days
        sample_q8_groups[f"{row['city']}, {row['state']}"].append(days)
sample_q8 = sorted(
    [
        {"city": city, "sales": len(days), "median_days": median(days)}
        for city, days in sample_q8_groups.items()
    ],
    key=lambda result: (result["median_days"], result["city"]),
)

sample_q9_rows = [
    row for row in sales
    if row["city"] == "Gainesville" and row["state"] == "FL"
    and year_of(row) == "2025" and row["sale_date"]
]
sample_q9 = {
    f"{month:02}": Counter(row["sale_date"][5:7] for row in sample_q9_rows).get(f"{month:02}", 0)
    for month in range(1, 13)
}

sample_q10_rows = [
    row for row in valid_sales
    if row["university"] == "Purdue University"
    and int(row["sale_price"]) <= 500_000
    and int(row["beds"]) >= 3
]
sample_q10 = {
    "campus": "Purdue University",
    "budget": 500_000,
    "minimum_bedrooms": 3,
    "sales": len(sample_q10_rows),
    "median_distance_miles": median([float(row["miles_to_campus"]) for row in sample_q10_rows]),
}

below_floor = [price for price in prices if price < LOW_PRICE]
above_ceiling = [price for price in prices if price > HIGH_PRICE]
largest_gap = q2[0]
output = {
    "source": str(SOURCE.relative_to(ROOT)),
    "rows": len(sales),
    "cities": len({(row["city"], row["state"]) for row in sales}),
    "campuses": len({row["university"] for row in sales}),
    "price_rule": {"minimum": LOW_PRICE, "maximum": HIGH_PRICE, "inclusive": True},
    "q1": q1,
    "q2": q2,
    "q2_largest_gap": largest_gap,
    "q3": q3,
    "q4": q4,
    "q5": q5,
    "q6": q6,
    "p1_price_quality": {
        "below_10000": len(below_floor),
        "above_5000000": len(above_ceiling),
        "maximum_price": max(prices),
        "all_rows_median": median(prices),
        "rule_rows_median": median([int(row["sale_price"]) for row in valid_sales]),
        "valid_rows": len(valid_sales),
        "largest_gap_city": outlier_city,
        "largest_gap_city_mean_all": money(statistics.mean(int(row["sale_price"]) for row in outlier_city_rows)),
        "largest_gap_city_mean_after_rule": money(statistics.mean(int(row["sale_price"]) for row in outlier_city_valid)),
        "largest_gap_city_mean_rank_all": all_mean_rank,
        "largest_gap_city_mean_rank_after_rule": rule_mean_rank,
        "largest_gap_city_rows_removed": len(outlier_city_rows) - len(outlier_city_valid),
    },
    "samples": {
        "q7_three_bedrooms": sample_q7,
        "q8_300000_to_600000": sample_q8,
        "q9_gainesville_2025": sample_q9,
        "q10_purdue_500000_min_3_beds": sample_q10,
    },
}

print(json.dumps(output, indent=2, allow_nan=False))
