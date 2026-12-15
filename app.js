const DATA_URL = "data/college_town_home_sales.csv";
const PRICE_MIN = 10_000;
const PRICE_MAX = 5_000_000;
const US_STATES = {
  CA: "California", FL: "Florida", GA: "Georgia", IA: "Iowa", IL: "Illinois",
  IN: "Indiana", MI: "Michigan", NC: "North Carolina", PA: "Pennsylvania",
  VA: "Virginia", WI: "Wisconsin"
};
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const CURRENCY = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const NUMBER = new Intl.NumberFormat("en-US");
const PERCENT = new Intl.NumberFormat("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 2 });
let sales = [];
let fixedResults = null;
let tableSort = { key: "sales", direction: -1 };

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"' && field.length === 0) {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (quoted) throw new Error("The sales CSV has an unclosed quoted field.");
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function numberOrNull(value) {
  if (value === undefined || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseSales(csv) {
  const rows = parseCsv(csv.replace(/^\uFEFF/, ""));
  if (rows.length < 2) throw new Error("The sales CSV has no data rows.");
  const headers = rows[0];
  const required = ["city", "state", "university", "sale_price", "beds", "sale_date", "list_date", "contract_date", "latitude", "longitude", "miles_to_campus", "living_area_sqft", "has_garage", "has_basement", "has_fireplace", "tax_annual_amount"];
  const indexes = Object.fromEntries(headers.map((header, index) => [header, index]));
  const missing = required.filter(header => indexes[header] === undefined);
  if (missing.length) throw new Error(`The CSV is missing required columns: ${missing.join(", ")}.`);
  const result = [];
  for (const fields of rows.slice(1)) {
    if (fields.length !== headers.length) throw new Error("A CSV row has an unexpected number of columns.");
    const get = name => fields[indexes[name]];
    const salePrice = numberOrNull(get("sale_price"));
    const beds = numberOrNull(get("beds"));
    if (salePrice === null || beds === null) throw new Error("A sale has a missing or invalid sale price or bedroom count.");
    const listDate = get("list_date");
    const contractDate = get("contract_date");
    const dom = listDate && contractDate
      ? Math.round((Date.parse(`${contractDate}T00:00:00Z`) - Date.parse(`${listDate}T00:00:00Z`)) / 86400000)
      : null;
    result.push({
      city: get("city"),
      state: get("state"),
      campus: get("university"),
      price: salePrice,
      beds,
      saleDate: get("sale_date"),
      saleYear: get("sale_date") ? get("sale_date").slice(0, 4) : "",
      listDate,
      contractDate,
      dom: Number.isFinite(dom) ? dom : null,
      latitude: numberOrNull(get("latitude")),
      longitude: numberOrNull(get("longitude")),
      miles: numberOrNull(get("miles_to_campus")),
      living: numberOrNull(get("living_area_sqft")),
      garage: get("has_garage"),
      basement: get("has_basement"),
      fireplace: get("has_fireplace"),
      tax: numberOrNull(get("tax_annual_amount"))
    });
  }
  return result;
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function tied(a, b) {
  return Number.isFinite(a) && Number.isFinite(b)
    && Math.abs(a - b) <= Number.EPSILON * Math.max(1, Math.abs(a), Math.abs(b)) * 8;
}

function mean(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function validPrice(price) {
  return Number.isFinite(price) && price >= PRICE_MIN && price <= PRICE_MAX;
}

function groupBy(rows, keyFn) {
  const groups = new Map();
  for (const row of rows) {
    const key = keyFn(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return groups;
}

function cityKey(row) {
  return `${row.city}, ${row.state}`;
}

function cityGroups(rows, options = {}) {
  return [...groupBy(rows, cityKey)].map(([key, group]) => {
    const values = options.value ? group.map(options.value).filter(Number.isFinite) : group.map(row => row.price);
    return {
      key,
      city: group[0].city,
      state: group[0].state,
      campus: group[0].campus,
      rows: group,
      sales: group.length,
      median: median(values),
      mean: mean(values),
      dom: median(group.map(row => row.dom).filter(Number.isFinite))
    };
  });
}

function cityStatsForAll(selectedRows, valueForRow) {
  const grouped = groupBy(selectedRows, cityKey);
  return [...groupBy(sales, cityKey)].map(([key, allRows]) => {
    const rows = grouped.get(key) ?? [];
    return {
      key,
      city: allRows[0].city,
      state: allRows[0].state,
      sales: rows.length,
      median: rows.length ? median(rows.map(valueForRow).filter(Number.isFinite)) : null
    };
  });
}

function campusGroups(rows) {
  return [...groupBy(rows, row => row.campus)].map(([campus, group]) => ({ campus, rows: group }));
}

function currency(value) {
  return value === null || !Number.isFinite(value) ? "—" : CURRENCY.format(value);
}

function whole(value) {
  return value === null || !Number.isFinite(value) ? "—" : NUMBER.format(value);
}

function percentage(value, digits = 1) {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${new Intl.NumberFormat("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value)}%`;
}

function days(value) {
  return value === null || !Number.isFinite(value) ? "—" : `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value)} days`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function escapeXml(value) {
  return escapeHtml(value);
}

function dataTable(columns, rows, caption) {
  if (!rows.length) return `<p class="empty-state">No sales match these settings.</p>`;
  const headers = columns.map(column => `<th scope="col">${escapeHtml(column.label)}</th>`).join("");
  const body = rows.map(row => `<tr>${columns.map(column => {
    const value = column.render ? column.render(row) : row[column.key];
    return `<td data-label="${escapeHtml(column.label)}">${value ?? "—"}</td>`;
  }).join("")}</tr>`).join("");
  return `<div class="table-scroll"><table class="data-table"><caption>${escapeHtml(caption)}</caption><thead><tr>${headers}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function setAnswer(id, html) {
  document.getElementById(id).innerHTML = html;
}

function figure(title, subtitle, svg) {
  return `<figure class="chart-figure"><figcaption><strong>${escapeHtml(title)}</strong><span>${escapeHtml(subtitle)}</span></figcaption>${svg}</figure>`;
}

function svgStart(title, description, viewBox) {
  return `<svg class="chart-svg" viewBox="${viewBox}" role="img" aria-label="${escapeHtml(title)}. ${escapeHtml(description)}" xmlns="http://www.w3.org/2000/svg"><title>${escapeXml(title)}</title><desc>${escapeXml(description)}</desc>`;
}

function niceMoneyTick(value) {
  if (value >= 1_000_000) return `$${(value / 1_000_000).toLocaleString("en-US", { maximumFractionDigits: 1 })}m`;
  if (value >= 1_000) return `$${Math.round(value / 1_000)}k`;
  return currency(value);
}

function horizontalBars(items, config) {
  const maximum = config.max ?? Math.max(...items.map(item => item.value), 1);
  const scaleMax = maximum * 1.12 || 1;
  const ticks = Array.from({ length: 5 }, (_, index) => config.tickFormat(scaleMax * index / 4));
  const rows = items.map(item => {
    const value = Number.isFinite(item.value) ? item.value : 0;
    const width = Math.max(0, value / scaleMax * 100);
    const highlighted = config.highlight && config.highlight(item);
    return `<div class="bar-chart-row" role="listitem">
      <div class="bar-row-meta"><span class="bar-row-label">${escapeHtml(item.label)}</span><strong>${escapeHtml(config.valueFormat(item.value))}</strong></div>
      <div class="bar-track" aria-hidden="true"><span class="bar-fill${highlighted ? " bar-fill-highlight" : ""}" style="width:${width.toFixed(2)}%" title="${escapeHtml(item.label)}: ${escapeHtml(config.valueFormat(item.value))}"></span></div>
    </div>`;
  }).join("");
  const axis = ticks.map(tick => `<span>${escapeHtml(tick)}</span>`).join("");
  return figure(config.title, config.subtitle, `<div class="bar-chart" role="list" aria-label="${escapeHtml(config.description)}">
    <div class="bar-chart-axis-title">${escapeHtml(config.axisTitle)}</div>
    <div class="bar-chart-rows">${rows}</div>
    <div class="bar-axis-values" aria-hidden="true">${axis}</div>
    <div class="bar-chart-axis-title">${escapeHtml(config.axisTitle)}</div>
  </div>`);
}

function scatterChart(items) {
  const width = 920;
  const height = 560;
  const left = 82;
  const right = 34;
  const top = 35;
  const bottom = 75;
  const plotW = width - left - right;
  const plotH = height - top - bottom;
  const valid = items.filter(item => item.mean > 0 && item.median > 0);
  const values = valid.flatMap(item => [item.mean, item.median]);
  const maximumGap = Math.max(...items.map(item => item.gap));
  const minLog = Math.floor(Math.log10(Math.min(...values)));
  const maxLog = Math.ceil(Math.log10(Math.max(...values)));
  const coordinate = value => (Math.log10(value) - minLog) / Math.max(1, maxLog - minLog);
  let svg = svgStart("City mean and median sale prices", "One point per city. The diagonal marks equal mean and median; city means use all rows and include extreme sale prices.", `0 0 ${width} ${height}`);
  for (let exponent = minLog; exponent <= maxLog; exponent += 1) {
    const value = 10 ** exponent;
    const x = left + coordinate(value) * plotW;
    const y = top + (1 - coordinate(value)) * plotH;
    svg += `<line class="grid-line" x1="${x}" y1="${top}" x2="${x}" y2="${top + plotH}"/>`;
    svg += `<line class="grid-line" x1="${left}" y1="${y}" x2="${left + plotW}" y2="${y}"/>`;
    svg += `<text class="tick-label" x="${x}" y="${top + plotH + 22}" text-anchor="middle">${niceMoneyTick(value)}</text>`;
    svg += `<text class="tick-label" x="${left - 9}" y="${y + 4}" text-anchor="end">${niceMoneyTick(value)}</text>`;
  }
  svg += `<line class="reference-line" x1="${left}" y1="${top + plotH}" x2="${left + plotW}" y2="${top}"/>`;
  for (const item of valid) {
    const x = left + coordinate(item.median) * plotW;
    const y = top + (1 - coordinate(item.mean)) * plotH;
    svg += `<circle class="${tied(item.gap, maximumGap) ? "scatter-dot scatter-highlight" : "scatter-dot"}" cx="${x}" cy="${y}" r="6"><title>${escapeXml(item.key)}: mean ${currency(item.mean)}, median ${currency(item.median)}, gap ${percentage(item.gap, 1)}</title></circle>`;
  }
  svg += `<text class="axis-label" x="${left + plotW / 2}" y="${height - 12}" text-anchor="middle">Median sale price · logarithmic scale</text>`;
  svg += `<text class="axis-label" transform="translate(18 ${top + plotH / 2}) rotate(-90)" text-anchor="middle">Mean sale price · logarithmic scale</text></svg>`;
  return figure("Mean versus median · all rows", "Each city is a point; the dashed diagonal marks equal values. Hover or focus a dot for its exact values.", svg);
}

function slopeChart(items, config) {
  const width = 860;
  const rowGap = 44;
  const top = 47;
  const bottom = 46;
  const height = top + rowGap * items.length + bottom;
  const x1 = 240;
  const x2 = 570;
  let svg = svgStart(config.title, config.description, `0 0 ${width} ${height}`);
  svg += `<text class="axis-label" x="${x1}" y="22" text-anchor="middle">${escapeXml(config.leftTitle)}</text><text class="axis-label" x="${x2}" y="22" text-anchor="middle">${escapeXml(config.rightTitle)}</text>`;
  items.forEach((item, index) => {
    const y1 = top + item.leftRank * rowGap;
    const y2 = top + item.rightRank * rowGap;
    const active = config.highlight && config.highlight(item);
    svg += `<line class="${active ? "slope-line slope-highlight" : "slope-line"}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><title>${escapeXml(item.label)}: ${config.leftTitle} ${item.leftRank + 1}, ${config.rightTitle} ${item.rightRank + 1}</title></line>`;
    svg += `<circle class="${active ? "slope-dot slope-highlight" : "slope-dot"}" cx="${x1}" cy="${y1}" r="4"/>`;
    svg += `<circle class="${active ? "slope-dot slope-highlight" : "slope-dot"}" cx="${x2}" cy="${y2}" r="4"/>`;
    svg += `<text class="chart-place" x="${x1 - 14}" y="${y1 + 4}" text-anchor="end">${escapeXml(item.label)} · ${item.leftRank + 1}</text>`;
    svg += `<text class="chart-place" x="${x2 + 14}" y="${y2 + 4}">${item.rightRank + 1}</text>`;
  });
  svg += `<text class="axis-label" x="${(x1 + x2) / 2}" y="${height - 10}" text-anchor="middle">City rank by mean sale price · line direction shows rank change</text></svg>`;
  return figure(config.title, config.subtitle, svg);
}

function changeChart(items) {
  const width = 1000;
  const height = 500;
  const left = 96;
  const right = 28;
  const top = 35;
  const bottom = 67;
  const plotW = width - left - right;
  const plotH = height - top - bottom;
  const values = items.flatMap(item => [item.median2024, item.median2025]);
  const min = Math.floor(Math.min(...values) / 100_000) * 100_000;
  const max = Math.ceil(Math.max(...values) / 100_000) * 100_000;
  const y = value => top + (max - value) / Math.max(1, max - min) * plotH;
  const x1 = left + 100;
  const x2 = left + plotW - 25;
  let svg = svgStart("Campus-area median sale prices in 2024 and 2025", "Lines connect each campus area's median price in 2024 to its median price in 2025. All values use the standard price rule.", `0 0 ${width} ${height}`);
  for (let tick = 0; tick <= 4; tick += 1) {
    const value = min + (max - min) * tick / 4;
    const yy = y(value);
    svg += `<line class="grid-line" x1="${left}" y1="${yy}" x2="${left + plotW}" y2="${yy}"/><text class="tick-label" x="${left - 9}" y="${yy + 4}" text-anchor="end">${niceMoneyTick(value)}</text>`;
  }
  svg += `<text class="axis-label" x="${left + plotW / 2}" y="18" text-anchor="middle">Median sale price (USD)</text>`;
  svg += `<text class="axis-label" x="${x1}" y="${height - 35}" text-anchor="middle">2024</text><text class="axis-label" x="${x2}" y="${height - 35}" text-anchor="middle">2025</text>`;
  const maxIncrease = Math.max(...items.map(item => item.change));
  for (const item of items) {
    const highlighted = tied(item.change, maxIncrease) || item.change < 0;
    const lineClass = highlighted ? "slope-line slope-highlight" : "slope-line";
    const colorTitle = item.change < 0 ? "Decrease" : item.change === maxIncrease ? "Largest increase" : "Increase";
    svg += `<line class="${lineClass}" x1="${x1}" y1="${y(item.median2024)}" x2="${x2}" y2="${y(item.median2025)}"><title>${escapeXml(item.campus)}: ${currency(item.median2024)} in 2024 to ${currency(item.median2025)} in 2025, ${percentage(item.change)} (${colorTitle})</title></line>`;
    svg += `<circle class="slope-dot" cx="${x1}" cy="${y(item.median2024)}" r="4"/><circle class="slope-dot" cx="${x2}" cy="${y(item.median2025)}" r="4"/>`;
  }
  svg += `<text class="axis-label" x="${left + plotW / 2}" y="${height - 7}" text-anchor="middle">Sale year</text></svg>`;
  return figure("Median price change by campus area", "Each line connects 2024 and 2025 medians; hover or focus a line for its campus and exact values. The table below labels every line.", svg);
}

function shortCampus(campus) {
  const known = {
    "The Pennsylvania State University": "Penn State",
    "The University of Iowa": "Iowa",
    "The University of North Carolina at Chapel Hill": "UNC Chapel Hill",
    "University of California, Davis": "UC Davis",
    "University of Florida": "Florida",
    "University of Georgia": "Georgia",
    "University of Illinois Urbana-Champaign": "Illinois",
    "University of Michigan": "Michigan",
    "University of Virginia": "Virginia",
    "University of Wisconsin-Madison": "Wisconsin",
    "Purdue University": "Purdue"
  };
  return known[campus] || campus;
}

function monthlyBars(counts, city, year) {
  const width = 920;
  const height = 390;
  const left = 66;
  const right = 24;
  const top = 32;
  const bottom = 76;
  const plotW = width - left - right;
  const plotH = height - top - bottom;
  const max = Math.max(...counts, 1);
  let svg = svgStart(`${city} monthly sale closings in ${year}`, "All rows with a recorded sale date, grouped by calendar month.", `0 0 ${width} ${height}`);
  for (let tick = 0; tick <= 4; tick += 1) {
    const value = max * tick / 4;
    const yy = top + plotH - value / max * plotH;
    svg += `<line class="grid-line" x1="${left}" y1="${yy}" x2="${left + plotW}" y2="${yy}"/><text class="tick-label" x="${left - 9}" y="${yy + 4}" text-anchor="end">${Math.round(value)}</text>`;
  }
  const band = plotW / 12;
  counts.forEach((count, index) => {
    const barW = band * 0.62;
    const x = left + band * index + (band - barW) / 2;
    const barH = count / max * plotH;
    const monthName = MONTHS[index];
    svg += `<rect class="${count === max ? "bar-mark bar-highlight" : "bar-mark"}" x="${x}" y="${top + plotH - barH}" width="${barW}" height="${barH}" rx="4"><title>${monthName}: ${whole(count)} sales</title></rect>`;
    svg += `<text class="bar-value" x="${x + barW / 2}" y="${top + plotH - barH - 7}" text-anchor="middle">${count}</text>`;
    svg += `<text class="tick-label" transform="translate(${x + barW / 2} ${height - bottom + 12}) rotate(38)" text-anchor="start">${monthName.slice(0, 3)}</text>`;
  });
  svg += `<text class="axis-label" transform="translate(17 ${top + plotH / 2}) rotate(-90)" text-anchor="middle">Number of sales</text><text class="axis-label" x="${left + plotW / 2}" y="${height - 8}" text-anchor="middle">Month of sale date</text></svg>`;
  return figure(`${city} · monthly closings · ${year}`, "Sale count by month. Values above bars show the exact number of recorded sales.", svg);
}

function distanceHistogram(rows, medianValue) {
  if (!rows.length) return `<p class="empty-state">No sales match these settings.</p>`;
  const values = rows.map(row => row.miles).filter(Number.isFinite);
  if (!values.length) return `<p class="empty-state">No matching sales have a recorded campus distance.</p>`;
  const min = 0;
  const max = Math.max(2, Math.ceil(Math.max(...values) / 2) * 2);
  const binWidth = 2;
  const binCount = Math.ceil((max - min) / binWidth);
  const width = 920;
  const height = 380;
  const left = 70;
  const right = 28;
  const top = 30;
  const bottom = 65;
  const plotW = width - left - right;
  const plotH = height - top - bottom;
  const bins = Array.from({ length: binCount }, () => 0);
  values.forEach(value => bins[Math.min(binCount - 1, Math.floor((value - min) / binWidth))] += 1);
  const yMax = Math.max(...bins, 1);
  let svg = svgStart("Campus-distance distribution of matching sales", "Histogram of miles to campus for the selected campus, maximum budget, and minimum bedroom count. The dashed marker is the median distance.", `0 0 ${width} ${height}`);
  for (let tick = 0; tick <= 4; tick += 1) {
    const count = yMax * tick / 4;
    const yy = top + plotH - count / yMax * plotH;
    svg += `<line class="grid-line" x1="${left}" y1="${yy}" x2="${left + plotW}" y2="${yy}"/><text class="tick-label" x="${left - 9}" y="${yy + 4}" text-anchor="end">${Math.round(count)}</text>`;
  }
  const band = plotW / binCount;
  bins.forEach((count, index) => {
    const barH = count / yMax * plotH;
    const x = left + index * band + band * 0.08;
    svg += `<rect class="bar-mark" x="${x}" y="${top + plotH - barH}" width="${band * 0.84}" height="${barH}" rx="3"><title>${(min + index * binWidth).toFixed(1)}–${(min + (index + 1) * binWidth).toFixed(1)} miles: ${count} sales</title></rect>`;
  });
  for (let tick = 0; tick <= binCount; tick += 1) {
    const tickX = left + tick * band;
    const anchor = tick === 0 ? "start" : tick === binCount ? "end" : "middle";
    svg += `<text class="tick-label" x="${tickX}" y="${height - bottom + 18}" text-anchor="${anchor}">${tick * binWidth}</text>`;
  }
  const medianX = left + (medianValue - min) / (max - min || 1) * plotW;
  svg += `<line class="median-line" x1="${medianX}" y1="${top}" x2="${medianX}" y2="${top + plotH}"><title>Median distance: ${PERCENT.format(medianValue)} miles</title></line>`;
  svg += `<text class="median-label" x="${Math.min(medianX + 7, left + plotW - 10)}" y="${top + 15}">Median ${PERCENT.format(medianValue)} mi</text>`;
  svg += `<text class="axis-label" transform="translate(18 ${top + plotH / 2}) rotate(-90)" text-anchor="middle">Number of sales</text><text class="axis-label" x="${left + plotW / 2}" y="${height - 8}" text-anchor="middle">Straight-line distance to campus (miles)</text></svg>`;
  return figure("Miles to campus · matching sales", "Bars show the distance distribution; the dashed line marks the median.", svg);
}

function renderQ1(rows) {
  const groups = cityGroups(rows.filter(row => validPrice(row.price))).map(group => ({ ...group, median: median(group.rows.map(row => row.price)) }))
    .sort((a, b) => b.median - a.median || a.key.localeCompare(b.key));
  const winners = groups.filter(group => tied(group.median, groups[0].median));
  setAnswer("q1-answer", `The highest median is ${winners.map(group => `<strong>${escapeHtml(group.key)}</strong>`).join("; ")} at <strong>${currency(groups[0].median)}</strong>. The chart and table show the median for all ${groups.length} cities; each uses sales priced from $10,000 through $5,000,000 inclusive.`);
  document.getElementById("q1-chart").innerHTML = horizontalBars(
    groups.map(group => ({ label: group.key, value: group.median, key: group.key })),
    {
      title: "Median sale price by city",
      description: "Cities ranked from highest to lowest median under the standard price rule.",
      subtitle: "USD · bars show median sale price · accent marks the highest median",
      axisTitle: "Median sale price (USD)",
      tickFormat: niceMoneyTick,
      valueFormat: currency,
      highlight: item => winners.some(group => group.key === item.key)
    }
  );
  document.getElementById("q1-table").innerHTML = dataTable([
    { key: "key", label: "City", render: row => escapeHtml(row.key) },
    { key: "sales", label: "Eligible sales", render: row => whole(row.sales) },
    { key: "median", label: "Median sale price", render: row => currency(row.median) }
  ], groups, "Q1 · every city’s median sale price");
  return groups;
}

function renderQ2(rows) {
  const groups = cityGroups(rows).map(group => {
    const values = group.rows.map(row => row.price);
    const med = median(values);
    const maximum = Math.max(...values);
    return { ...group, mean: mean(values), median: med, gap: (mean(values) - med) / med * 100, maximum, maximumCount: values.filter(value => value === maximum).length };
  }).sort((a, b) => b.gap - a.gap || a.key.localeCompare(b.key));
  const leaders = groups.filter(group => tied(group.gap, groups[0].gap));
  const leaderDetails = leaders.map(group => `<strong>${escapeHtml(group.key)}</strong> (mean ${currency(group.mean)}, median ${currency(group.median)}, gap ${percentage(group.gap, 2)})`).join("; ");
  const maximumDescription = leaders.map(group => `${escapeHtml(group.key)}: ${whole(group.maximumCount)} sale${group.maximumCount === 1 ? "" : "s"} at ${currency(group.maximum)}`).join("; ");
  setAnswer("q2-answer", `${leaderDetails} ${leaders.length === 1 ? "has" : "have"} the largest mean–median gap as a percent of the median. The extreme sale${leaders.length === 1 ? "" : "s"} (${maximumDescription}) pull${leaders.length === 1 ? "s" : ""} the mean upward; the median is less sensitive to these values.`);
  document.getElementById("q2-chart").innerHTML = scatterChart(groups);
  document.getElementById("q2-table").innerHTML = dataTable([
    { key: "key", label: "City", render: row => escapeHtml(row.key) },
    { key: "sales", label: "All sales", render: row => whole(row.sales) },
    { key: "mean", label: "Mean sale price", render: row => currency(row.mean) },
    { key: "median", label: "Median sale price", render: row => currency(row.median) },
    { key: "gap", label: "Gap ÷ median", render: row => percentage(row.gap, 2) }
  ], groups, "Q2 · all-row mean, median, and percentage gap by city");
  return groups;
}

function renderQ3(rows) {
  const ranked = predicate => [...groupBy(rows.filter(predicate), cityKey)]
    .map(([key, group]) => ({ key, city: group[0].city, state: group[0].state, mean: mean(group.map(row => row.price)) }))
    .sort((a, b) => b.mean - a.mean || a.key.localeCompare(b.key));
  const all = ranked(() => true);
  const filtered = ranked(row => row.price >= PRICE_MIN && row.price <= PRICE_MAX);
  const allRanks = new Map(all.map((row, index) => [row.key, { rank: index + 1, mean: row.mean }]));
  const filteredRanks = new Map(filtered.map((row, index) => [row.key, { rank: index + 1, mean: row.mean }]));
  const groups = all.map(row => ({
    key: row.key,
    city: row.city,
    state: row.state,
    allMean: row.mean,
    filteredMean: filteredRanks.get(row.key)?.mean ?? null,
    allRank: allRanks.get(row.key).rank,
    filteredRank: filteredRanks.get(row.key)?.rank ?? null,
    change: (filteredRanks.get(row.key)?.rank ?? allRanks.get(row.key).rank) - allRanks.get(row.key).rank
  }));
  const changed = groups.filter(group => group.change !== 0).sort((a, b) => Math.abs(b.change) - Math.abs(a.change) || a.key.localeCompare(b.key));
  const changeText = changed.length
    ? changed.map(group => `${escapeHtml(group.key)} ${group.change > 0 ? "falls" : "rises"} ${Math.abs(group.change)} ${Math.abs(group.change) === 1 ? "place" : "places"} (${group.allRank} → ${group.filteredRank})`).join("; ")
    : "no city changes rank";
  setAnswer("q3-answer", `The changed ranks are: <strong>${changeText}</strong>. Means use all recorded sale prices in the first ranking and only $10,000–$5,000,000 inclusive in the second.`);
  const slopes = groups.map(group => ({ label: group.key, leftRank: group.allRank - 1, rightRank: group.filteredRank - 1, change: group.change }));
  document.getElementById("q3-chart").innerHTML = slopeChart(slopes, {
    title: "City ranks before and after the $10,000 price floor",
    subtitle: "Left: mean across all rows. Right: mean for $10,000–$5,000,000 sales. Lines sloping down move to a lower rank.",
    description: "Each line connects one city's rank in the all-row mean-price ranking to its rank after the inclusive ten-thousand dollar to five-million dollar filter.",
    leftTitle: "All rows · rank",
    rightTitle: "$10k–$5m · rank",
    highlight: item => item.change !== 0
  });
  document.getElementById("q3-table").innerHTML = dataTable([
    { key: "key", label: "City", render: row => escapeHtml(row.key) },
    { key: "allRank", label: "All-row rank" },
    { key: "filteredRank", label: "$10k–$5m rank" },
    { key: "allMean", label: "All-row mean", render: row => currency(row.allMean) },
    { key: "filteredMean", label: "$10k–$5m mean", render: row => currency(row.filteredMean) },
    { key: "change", label: "Rank change", render: row => row.change === 0 ? "No change" : `${row.change > 0 ? "+" : ""}${row.change} places` }
  ], groups, "Q3 · mean-price ranks and changes by city");
  return groups;
}

function renderQ4(rows) {
  const groups = campusGroups(rows.filter(row => validPrice(row.price))).map(group => {
    const pricesByYear = year => group.rows.filter(row => row.saleYear === year).map(row => row.price);
    const median2024 = median(pricesByYear("2024"));
    const median2025 = median(pricesByYear("2025"));
    return { campus: group.campus, median2024, median2025, change: median2024 && median2025 ? (median2025 - median2024) / median2024 * 100 : null };
  }).filter(group => group.change !== null).sort((a, b) => b.change - a.change || a.campus.localeCompare(b.campus));
  const largest = groups[0];
  const largestIncreases = groups.filter(group => tied(group.change, largest.change));
  const declines = groups.filter(group => group.change < 0);
  const increaseText = largestIncreases.map(group => `${escapeHtml(shortCampus(group.campus))}: ${currency(group.median2024)} in 2024 to ${currency(group.median2025)} in 2025 (${percentage(group.change, 2)})`).join("; ");
  setAnswer("q4-answer", `The largest increase was ${increaseText}. Campus areas with decreases: ${declines.length ? declines.map(group => `${escapeHtml(shortCampus(group.campus))} (${percentage(group.change, 2)})`).join(", ") : "none"}. Medians use sale dates in each year and the standard price rule.`);
  document.getElementById("q4-chart").innerHTML = changeChart(groups);
  document.getElementById("q4-table").innerHTML = dataTable([
    { key: "campus", label: "Campus area", render: row => escapeHtml(shortCampus(row.campus)) },
    { key: "median2024", label: "2024 median", render: row => currency(row.median2024) },
    { key: "median2025", label: "2025 median", render: row => currency(row.median2025) },
    { key: "change", label: "Change", render: row => percentage(row.change, 2) }
  ], groups, "Q4 · campus-area median price change, 2024 to 2025");
  return groups;
}

function renderQ5(rows) {
  const groups = campusGroups(rows.filter(row => validPrice(row.price) && Number.isFinite(row.dom))).map(group => ({
    campus: group.campus,
    sales: group.rows.length,
    median: median(group.rows.map(row => row.dom))
  })).sort((a, b) => b.median - a.median || a.campus.localeCompare(b.campus));
  const slowest = groups[0];
  const fastest = groups[groups.length - 1];
  const slowestAreas = groups.filter(group => tied(group.median, slowest.median));
  const fastestAreas = groups.filter(group => tied(group.median, fastest.median));
  setAnswer("q5-answer", `${slowestAreas.map(group => `<strong>${escapeHtml(shortCampus(group.campus))}</strong>`).join(", ")} ${slowestAreas.length === 1 ? "is" : "are"} slowest, with a median of ${days(slowest.median)}; ${fastestAreas.map(group => `<strong>${escapeHtml(shortCampus(group.campus))}</strong>`).join(", ")} ${fastestAreas.length === 1 ? "is" : "are"} fastest, with a median of ${days(fastest.median)}. Counts include only valid-price sales with both a list date and a contract date; missing dates are not treated as zero days.`);
  document.getElementById("q5-chart").innerHTML = horizontalBars(
    groups.map(group => ({ label: shortCampus(group.campus), value: group.median, campus: group.campus })),
    {
      title: "Median days on market by campus area",
      description: "Median difference between list_date and contract_date for rows with both dates.",
      subtitle: "Valid-price sales · days from listing to accepted contract · missing dates excluded",
      axisTitle: "Median days on market (days)",
      tickFormat: value => `${PERCENT.format(value)} d`,
      valueFormat: value => `${PERCENT.format(value)} days`,
      highlight: item => slowestAreas.some(group => group.campus === item.campus) || fastestAreas.some(group => group.campus === item.campus)
    }
  );
  document.getElementById("q5-table").innerHTML = dataTable([
    { key: "campus", label: "Campus area", render: row => escapeHtml(shortCampus(row.campus)) },
    { key: "sales", label: "Sales with both dates", render: row => whole(row.sales) },
    { key: "median", label: "Median days on market", render: row => days(row.median) }
  ], groups, "Q5 · median days on market by campus area");
  return groups;
}

function renderQ6(rows) {
  const groups = campusGroups(rows.filter(row => validPrice(row.price))).map(group => {
    const eligible = group.rows.filter(row => Number.isFinite(row.tax) && row.tax > 0 && row.tax < row.price * 0.1);
    const sumTax = eligible.reduce((sum, row) => sum + row.tax, 0);
    const sumPrice = eligible.reduce((sum, row) => sum + row.price, 0);
    return { campus: group.campus, sales: eligible.length, sumTax, sumPrice, rate: sumPrice ? sumTax / sumPrice * 100 : null };
  }).filter(group => group.rate !== null).sort((a, b) => b.rate - a.rate || a.campus.localeCompare(b.campus));
  const high = groups[0];
  const low = groups[groups.length - 1];
  const highest = groups.filter(group => tied(group.rate, high.rate));
  const lowest = groups.filter(group => tied(group.rate, low.rate));
  setAnswer("q6-answer", `${highest.map(group => `<strong>${escapeHtml(shortCampus(group.campus))}</strong>`).join(", ")} ${highest.length === 1 ? "has" : "have"} the highest burden at ${percentage(high.rate, 2)}; ${lowest.map(group => `<strong>${escapeHtml(shortCampus(group.campus))}</strong>`).join(", ")} ${lowest.length === 1 ? "is" : "are"} lowest at ${percentage(low.rate, 2)}. Each rate is total qualifying annual tax divided by total sale price for the same qualifying sales—not the average of individual tax rates.`);
  document.getElementById("q6-chart").innerHTML = horizontalBars(
    groups.map(group => ({ label: shortCampus(group.campus), value: group.rate, campus: group.campus })),
    {
      title: "Annual property tax as a share of sale price",
      description: "For each campus area, sum qualifying annual tax and divide by the sum of qualifying sale prices.",
      subtitle: "Weighted by sale price · tax must be greater than zero and less than 10% of sale price",
      axisTitle: "Total annual tax ÷ total sale price (%)",
      tickFormat: value => `${PERCENT.format(value)}%`,
      valueFormat: value => percentage(value, 2),
      highlight: item => highest.some(group => group.campus === item.campus) || lowest.some(group => group.campus === item.campus)
    }
  );
  document.getElementById("q6-table").innerHTML = dataTable([
    { key: "campus", label: "Campus area", render: row => escapeHtml(shortCampus(row.campus)) },
    { key: "sales", label: "Qualifying sales", render: row => whole(row.sales) },
    { key: "sumTax", label: "Annual tax sum", render: row => currency(row.sumTax) },
    { key: "sumPrice", label: "Sale-price sum", render: row => currency(row.sumPrice) },
    { key: "rate", label: "Tax burden", render: row => percentage(row.rate, 2) }
  ], groups, "Q6 · qualifying tax and sale-price totals by campus area");
  return groups;
}

function renderQ7() {
  const beds = Number(document.getElementById("q7-beds").value);
  const groups = cityStatsForAll(sales.filter(row => row.beds === beds && validPrice(row.price)), row => row.price)
    .sort((a, b) => {
      if (a.median === null) return b.median === null ? a.key.localeCompare(b.key) : 1;
      if (b.median === null) return -1;
      return a.median - b.median || a.key.localeCompare(b.key);
    });
  writeUrlState();
  const populated = groups.filter(group => group.sales > 0);
  if (!populated.length) {
    setAnswer("q7-answer", `No eligible sales were found with exactly ${beds} ${beds === 1 ? "bedroom" : "bedrooms"}.`);
    document.getElementById("q7-chart").innerHTML = `<p class="empty-state">No sales match this bedroom count.</p>`;
    document.getElementById("q7-table").innerHTML = dataTable([
      { key: "key", label: "City", render: row => escapeHtml(row.key) },
      { key: "sales", label: "Sales", render: row => whole(row.sales) },
      { key: "median", label: "Median sale price", render: row => currency(row.median) }
    ], groups, `Q7 · every city for exactly ${beds} bedrooms`);
    return;
  }
  const lowest = populated[0];
  const lowestCities = populated.filter(group => tied(group.median, lowest.median));
  setAnswer("q7-answer", `For exactly <strong>${beds} ${beds === 1 ? "bedroom" : "bedrooms"}</strong>, ${lowestCities.map(group => `<strong>${escapeHtml(group.key)}</strong>`).join("; ")} ${lowestCities.length === 1 ? "has" : "share"} the lowest median of <strong>${currency(lowest.median)}</strong> (${lowestCities.map(group => `${escapeHtml(group.key)}: ${whole(group.sales)} sales`).join("; ")}). The table shows every city.`);
  document.getElementById("q7-chart").innerHTML = horizontalBars(
    groups.map(group => ({ label: group.key, value: group.median, key: group.key })),
    {
      title: `Median sale price · exactly ${beds} ${beds === 1 ? "bedroom" : "bedrooms"}`,
      description: `City medians among sales with exactly ${beds} bedrooms and a valid price.`,
      subtitle: "Standard price rule · accent marks the city with the lowest median",
      axisTitle: "Median sale price (USD)",
      tickFormat: niceMoneyTick,
      valueFormat: currency,
      highlight: item => lowestCities.some(group => group.key === item.key)
    }
  );
  document.getElementById("q7-table").innerHTML = dataTable([
    { key: "key", label: "City", render: row => escapeHtml(row.key) },
    { key: "sales", label: "Sales", render: row => whole(row.sales) },
    { key: "median", label: "Median sale price", render: row => currency(row.median) }
  ], groups, `Q7 · city medians and counts for exactly ${beds} bedrooms`);
}

function boundedInputValue(id, fallback) {
  const input = document.getElementById(id);
  const parsed = input.value.trim() === "" ? fallback : Number(input.value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function renderQ8() {
  const inputMin = boundedInputValue("q8-price-min", PRICE_MIN);
  const inputMax = boundedInputValue("q8-price-max", PRICE_MAX);
  const minimum = Math.max(PRICE_MIN, inputMin);
  const maximum = Math.min(PRICE_MAX, inputMax);
  writeUrlState();
  if (maximum < minimum) {
    setAnswer("q8-answer", `No sale price falls within the selected range and the valid-price scope of ${currency(PRICE_MIN)}–${currency(PRICE_MAX)}.`);
    document.getElementById("q8-chart").innerHTML = `<p class="empty-state">No sales match this price range.</p>`;
    document.getElementById("q8-table").innerHTML = "";
    return;
  }
  const selected = sales.filter(row => validPrice(row.price) && row.price >= minimum && row.price <= maximum && Number.isFinite(row.dom));
  const groups = cityStatsForAll(selected, row => row.dom)
    .sort((a, b) => {
      if (a.median === null) return b.median === null ? a.key.localeCompare(b.key) : 1;
      if (b.median === null) return -1;
      return a.median - b.median || a.key.localeCompare(b.key);
    });
  const populated = groups.filter(group => group.sales > 0);
  if (!populated.length) {
    setAnswer("q8-answer", `No sales with both listing dates fall between ${currency(minimum)} and ${currency(maximum)}, inclusive.`);
    document.getElementById("q8-chart").innerHTML = `<p class="empty-state">No sales match this price range.</p>`;
    document.getElementById("q8-table").innerHTML = dataTable([
      { key: "key", label: "City", render: row => escapeHtml(row.key) },
      { key: "sales", label: "Sales with both dates", render: row => whole(row.sales) },
      { key: "median", label: "Median days on market", render: row => days(row.median) }
    ], groups, "Q8 · every city for the selected price range");
    return;
  }
  const shortest = populated[0];
  const shortestCities = populated.filter(group => tied(group.median, shortest.median));
  setAnswer("q8-answer", `Between <strong>${currency(minimum)} and ${currency(maximum)}</strong> inclusive, ${shortestCities.map(group => `<strong>${escapeHtml(group.key)}</strong>`).join("; ")} ${shortestCities.length === 1 ? "has" : "share"} the shortest median time of <strong>${days(shortest.median)}</strong> (${shortestCities.map(group => `${escapeHtml(group.key)}: ${whole(group.sales)} sales`).join("; ")}). Maximums above $5 million are capped at $5 million; prices below $10,000 are outside the standard scope.`);
  document.getElementById("q8-chart").innerHTML = horizontalBars(
    groups.map(group => ({ label: group.key, value: group.median, key: group.key })),
    {
      title: "Median days on market by city",
      description: `Valid-price sales from ${currency(minimum)} to ${currency(maximum)} inclusive with both list and contract dates.`,
      subtitle: "Valid-price interval · missing listing or contract dates excluded",
      axisTitle: "Median days on market (days)",
      tickFormat: value => `${PERCENT.format(value)} d`,
      valueFormat: value => `${PERCENT.format(value)} days`,
      highlight: item => shortestCities.some(group => group.key === item.key)
    }
  );
  document.getElementById("q8-table").innerHTML = dataTable([
    { key: "key", label: "City", render: row => escapeHtml(row.key) },
    { key: "sales", label: "Sales with both dates", render: row => whole(row.sales) },
    { key: "median", label: "Median days on market", render: row => days(row.median) }
  ], groups, "Q8 · every city’s days on market for the selected price range");
}

function renderQ9() {
  const selectedCity = document.getElementById("q9-city").value;
  const year = document.getElementById("q9-year").value;
  writeUrlState();
  const selected = sales.filter(row => cityKey(row) === selectedCity && row.saleYear === year && row.saleDate);
  const city = selectedCity;
  const counts = Array.from({ length: 12 }, (_, index) => selected.filter(row => Number(row.saleDate.slice(5, 7)) === index + 1).length);
  const maximum = Math.max(...counts);
  const maxIndexes = counts.map((count, index) => count === maximum ? index : -1).filter(index => index >= 0);
  const hottest = maxIndexes.map(index => `${MONTHS[index]} (${whole(counts[index])})`).join(", ");
  setAnswer("q9-answer", selected.length
    ? `<strong>${escapeHtml(hottest)}</strong> ${maxIndexes.length === 1 ? "has" : "are tied for"} the most closings, out of ${whole(selected.length)} sales with a recorded sale date for <strong>${escapeHtml(city)}</strong> in <strong>${escapeHtml(year)}</strong>. Every month is included, including months with zero sales.`
    : `No sales with a recorded sale date were found for ${escapeHtml(city)} in ${escapeHtml(year)}.`);
  document.getElementById("q9-chart").innerHTML = monthlyBars(counts, city, year);
  document.getElementById("q9-table").innerHTML = dataTable([
    { key: "month", label: "Month" },
    { key: "count", label: "Sales", render: row => whole(row.count) }
  ], MONTHS.map((month, index) => ({ month, count: counts[index] })), `Q9 · every month for ${city} in ${year}`);
}

function renderQ10() {
  const campus = document.getElementById("q10-campus").value;
  const budgetInput = boundedInputValue("q10-budget", PRICE_MAX);
  const budget = Math.min(PRICE_MAX, Math.max(0, budgetInput));
  const beds = Number(document.getElementById("q10-beds").value);
  writeUrlState();
  const selected = sales.filter(row => row.campus === campus && validPrice(row.price) && row.price <= budget && row.beds >= beds);
  const distance = median(selected.map(row => row.miles).filter(Number.isFinite));
  setAnswer("q10-answer", selected.length
    ? `At <strong>${escapeHtml(shortCampus(campus))}</strong>, homes priced up to <strong>${currency(budget)}</strong> with at least <strong>${beds} ${beds === 1 ? "bedroom" : "bedrooms"}</strong> have a median distance of <strong>${PERCENT.format(distance)} miles</strong> across <strong>${whole(selected.length)} sales</strong>. The budget is inclusive and capped at $5 million.`
    : `No eligible sales at ${escapeHtml(shortCampus(campus))} meet the inclusive budget of ${currency(budget)} and minimum ${beds}-bedroom requirement.`);
  document.getElementById("q10-chart").innerHTML = distanceHistogram(selected, distance);
  document.getElementById("q10-table").innerHTML = selected.length ? dataTable([
    { key: "campus", label: "Campus area", render: row => escapeHtml(shortCampus(row.campus)) },
    { key: "sales", label: "Matching sales", render: row => whole(row.sales) },
    { key: "median", label: "Median campus distance", render: row => `${PERCENT.format(row.median)} miles` },
    { key: "minimum", label: "Distance range", render: row => `${PERCENT.format(row.minimum)}–${PERCENT.format(row.maximum)} miles` }
  ], [{
    campus,
    sales: selected.length,
    median: distance,
    minimum: Math.min(...selected.map(row => row.miles).filter(Number.isFinite)),
    maximum: Math.max(...selected.map(row => row.miles).filter(Number.isFinite))
  }], "Q10 · matching sales and campus-distance summary") : "";
}

function renderP1(rows, q2) {
  const allPrices = rows.map(row => row.price);
  const eligible = rows.filter(row => validPrice(row.price));
  const invalidLow = rows.filter(row => row.price < PRICE_MIN);
  const invalidHigh = rows.filter(row => row.price > PRICE_MAX);
  const eligibleMedian = median(eligible.map(row => row.price));
  const sourceMedian = median(allPrices);
  const outlierCity = q2[0];
  const cityRows = rows.filter(row => cityKey(row) === outlierCity.key);
  const cityEligible = cityRows.filter(row => validPrice(row.price));
  const cityMeanAll = mean(cityRows.map(row => row.price));
  const cityMeanRule = mean(cityEligible.map(row => row.price));
  const rank = valueByCity => [...valueByCity.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).findIndex(([key]) => key === outlierCity.key) + 1;
  const allMeans = new Map([...groupBy(rows, cityKey)].map(([key, group]) => [key, mean(group.map(row => row.price))]));
  const ruleMeans = new Map([...groupBy(eligible, cityKey)].map(([key, group]) => [key, mean(group.map(row => row.price))]));
  const allRank = rank(allMeans);
  const ruleRank = rank(ruleMeans);
  const largestSale = rows.reduce((largest, row) => row.price > largest.price ? row : largest, rows[0]);
  setAnswer("p1-answer", `The data sheet warns that some sale prices are implausible. For comparable price analyses, the site uses the specified $10,000–$5,000,000 inclusive scope; this is an analysis boundary, not a claim that every sale outside it is wrong. Of ${whole(rows.length)} source rows, ${whole(invalidLow.length)} are below $10,000 and ${whole(invalidHigh.length)} exceed $5 million; the largest recorded sale is ${currency(largestSale.price)} in ${escapeHtml(cityKey(largestSale))}. The rule retains ${whole(eligible.length)} rows. The effect is clearest in ${escapeHtml(outlierCity.key)}, the city with Q2’s largest all-row mean–median gap: its mean changes from ${currency(cityMeanAll)} across ${whole(cityRows.length)} sales to ${currency(cityMeanRule)} across ${whole(cityEligible.length)} in-scope sales, and its mean-price rank shifts from ${allRank} to ${ruleRank}. The overall median changes from ${currency(sourceMedian)} to ${currency(eligibleMedian)}. The cutoff is applied consistently rather than classifying each sale one by one: the data sheet notes that some sales above $5 million may be real luxury homes. Extreme observations can move a mean substantially because their full dollar values enter the sum, while the median depends on the middle ordered sale. The chart and table make the change in mean, median, included rows, and rank checkable. Rows outside the scope remain in the source and still appear in analyses that explicitly use all rows, including Q2 and Q3’s all-row ranking.`);
  document.getElementById("p1-chart").innerHTML = horizontalBars([
    { label: `${outlierCity.key} · all rows`, value: cityMeanAll, key: "all" },
    { label: `${outlierCity.key} · valid-price scope`, value: cityMeanRule, key: "rule" },
    { label: "All-city median · all rows", value: sourceMedian, key: "medianAll" },
    { label: "All-city median · price rule", value: eligibleMedian, key: "medianRule" }
  ], {
    title: "Price filtering changes means more than medians",
    description: `The mean for ${outlierCity.key} is compared before and after applying the $10,000 to $5,000,000 price rule, alongside overall medians.`,
    subtitle: `The city mean rank changes from ${allRank} to ${ruleRank}; overall median stays ${currency(sourceMedian)}`,
    axisTitle: "Sale price statistic (USD)",
    tickFormat: niceMoneyTick,
    valueFormat: currency,
    highlight: item => item.key === "all" || item.key === "rule"
  });
  document.getElementById("p1-table").innerHTML = dataTable([
    { key: "statistic", label: "Statistic" },
    { key: "all", label: "All rows", render: row => row.all },
    { key: "rule", label: "After price rule", render: row => row.rule }
  ], [
    { statistic: "Sales included", all: whole(rows.length), rule: whole(eligible.length) },
    { statistic: "Sales below $10,000", all: whole(invalidLow.length), rule: "0" },
    { statistic: "Sales above $5 million", all: whole(invalidHigh.length), rule: "0" },
    { statistic: `${outlierCity.key} mean price`, all: currency(cityMeanAll), rule: currency(cityMeanRule) },
    { statistic: `${outlierCity.key} mean rank`, all: String(allRank), rule: String(ruleRank) },
    { statistic: "Overall median price", all: currency(sourceMedian), rule: currency(eligibleMedian) }
  ], "P1 · measured effect of filtering implausible sale prices");
}

function cityCoordinateGroups(rows) {
  return [...groupBy(rows, cityKey)].map(([key, group]) => ({
    key,
    city: group[0].city,
    state: group[0].state,
    campus: group[0].campus,
    latitude: median(group.map(row => row.latitude).filter(Number.isFinite)),
    longitude: median(group.map(row => row.longitude).filter(Number.isFinite))
  }));
}

function mapSvg(rows) {
  const width = 980;
  const height = 500;
  const x = longitude => 20 + (longitude + 126) / 60 * 940;
  const y = latitude => 18 + (50 - latitude) / 27 * 450;
  const outline = [
    [-124.7, 48.5], [-123.1, 48.2], [-123.0, 46.3], [-124.2, 42.0], [-123.0, 41.0], [-124.1, 40.3],
    [-123.5, 38.0], [-122.4, 37.3], [-120.0, 34.8], [-117.1, 32.5], [-114.8, 32.7], [-111.0, 31.3],
    [-109.0, 31.3], [-106.5, 31.8], [-103.0, 29.3], [-100.0, 28.0], [-97.2, 25.9], [-96.8, 28.2],
    [-94.5, 29.5], [-90.1, 29.1], [-89.5, 30.2], [-88.3, 30.3], [-87.5, 30.3], [-85.0, 30.1],
    [-82.0, 24.5], [-80.3, 25.3], [-80.0, 27.2], [-80.6, 29.0], [-80.9, 31.2], [-79.7, 33.0],
    [-78.4, 34.9], [-77.5, 36.5], [-75.8, 37.8], [-75.5, 39.7], [-74.7, 40.5], [-73.9, 40.9],
    [-72.3, 41.3], [-71.8, 41.8], [-70.6, 43.0], [-69.9, 45.0], [-71.5, 45.3], [-73.3, 45.0],
    [-74.7, 44.9], [-76.5, 43.6], [-78.9, 43.6], [-80.3, 42.5], [-82.7, 41.7], [-84.8, 41.7],
    [-86.8, 41.8], [-88.1, 41.9], [-90.0, 42.5], [-91.4, 43.5], [-92.5, 46.7], [-94.8, 49.0],
    [-97.1, 49.0], [-100.0, 49.0], [-103.0, 49.0], [-106.0, 49.0], [-110.0, 49.0], [-114.8, 49.0],
    [-117.0, 49.0], [-120.0, 49.0], [-123.0, 48.5]
  ];
  const polygon = outline.map(([longitude, latitude]) => `${x(longitude)},${y(latitude)}`).join(" ");
  let svg = `<svg class="map-svg" viewBox="0 0 ${width} ${height}" role="group" aria-label="Map of the contiguous United States showing cities at median recorded coordinates"><title>College-town city locations</title><path class="map-land" d="M${polygon} Z"/>`;
  for (let latitude = 30; latitude <= 45; latitude += 5) {
    svg += `<line class="map-grid" x1="${x(-126)}" y1="${y(latitude)}" x2="${x(-66)}" y2="${y(latitude)}"/>`;
  }
  for (const city of cityCoordinateGroups(rows)) {
    const markerX = x(city.longitude);
    const markerY = y(city.latitude);
    svg += `<g class="map-marker" role="button" tabindex="0" data-city="${escapeHtml(city.key)}" aria-label="Filter by ${escapeHtml(city.key)}; median recorded location"><circle class="map-hit-area" cx="${markerX}" cy="${markerY}" r="18"/><circle class="map-point" cx="${markerX}" cy="${markerY}" r="7"/><title>${escapeXml(city.key)} · select to filter</title></g>`;
  }
  svg += `<text class="map-axis-label" x="${width / 2}" y="${height - 5}" text-anchor="middle">Approximate U.S. locations · city median coordinates</text></svg>`;
  return svg;
}

function fillSelect(select, values, placeholder, labelFn = value => value) {
  const current = select.value;
  const options = [];
  if (placeholder !== null) options.push(`<option value="">${escapeHtml(placeholder)}</option>`);
  for (const value of values) options.push(`<option value="${escapeHtml(value)}">${escapeHtml(labelFn(value))}</option>`);
  select.innerHTML = options.join("");
  if (values.map(String).includes(current)) select.value = current;
}

function populateControls(rows) {
  const campuses = [...new Set(rows.map(row => row.campus))].sort();
  const cities = [...new Set(rows.map(cityKey))].sort();
  const years = [...new Set(rows.map(row => row.saleYear).filter(Boolean))].sort();
  const beds = [...new Set(rows.map(row => row.beds))].sort((a, b) => a - b);
  fillSelect(document.getElementById("filter-campus"), campuses, "All campus areas");
  fillSelect(document.getElementById("filter-city"), cities, "All cities");
  fillSelect(document.getElementById("filter-year"), years, "All years");
  fillSelect(document.getElementById("filter-beds"), beds, "Any number");
  fillSelect(document.getElementById("compare-city-a"), cities, null);
  fillSelect(document.getElementById("compare-city-b"), cities, null);
  fillSelect(document.getElementById("q7-beds"), beds, null);
  fillSelect(document.getElementById("q9-city"), cities, null);
  fillSelect(document.getElementById("q9-year"), years, null);
  fillSelect(document.getElementById("q10-campus"), campuses, null);
  fillSelect(document.getElementById("q10-beds"), beds, null);
  document.getElementById("compare-city-a").value = cities[0];
  document.getElementById("compare-city-b").value = cities[Math.min(1, cities.length - 1)];
  document.getElementById("q7-beds").value = "3";
  document.getElementById("q9-city").value = cities.find(city => city.startsWith("Gainesville, ")) ?? cities[0];
  document.getElementById("q9-year").value = years.includes("2025") ? "2025" : years[years.length - 1];
  document.getElementById("q10-campus").value = campuses.includes("Purdue University") ? "Purdue University" : campuses[0];
  document.getElementById("q10-beds").value = "3";
  const distanceValues = rows.map(row => row.miles).filter(Number.isFinite);
  const distanceMin = Math.min(...distanceValues);
  const distanceMax = Math.max(...distanceValues);
  for (const [id, value] of [["filter-distance-min", distanceMin], ["filter-distance-max", distanceMax]]) {
    const input = document.getElementById(id);
    input.min = String(distanceMin);
    input.max = String(distanceMax);
    input.value = value.toFixed(1);
  }
  for (const [id, value] of [["filter-distance-min-range", distanceMin], ["filter-distance-max-range", distanceMax]]) {
    const input = document.getElementById(id);
    input.min = String(distanceMin);
    input.max = String(distanceMax);
    input.step = "0.1";
    input.value = value.toFixed(1);
  }
  applyUrlState();
}

function allFilterElements() {
  return {
    campus: document.getElementById("filter-campus"),
    city: document.getElementById("filter-city"),
    year: document.getElementById("filter-year"),
    beds: document.getElementById("filter-beds"),
    priceMin: document.getElementById("filter-price-min"),
    priceMax: document.getElementById("filter-price-max"),
    distanceMin: document.getElementById("filter-distance-min"),
    distanceMax: document.getElementById("filter-distance-max"),
    garage: document.getElementById("filter-garage"),
    basement: document.getElementById("filter-basement"),
    fireplace: document.getElementById("filter-fireplace")
  };
}

function clampNumber(value, minimum, maximum, fallback) {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(maximum, Math.max(minimum, value));
}

function applyUrlState() {
  const params = new URLSearchParams(location.search);
  const elements = allFilterElements();
  const selectParams = {
    campus: "camp", city: "city", year: "year", beds: "beds", garage: "garage", basement: "basement", fireplace: "fireplace",
    compareA: "compareA", compareB: "compareB", q7Beds: "q7beds", q9City: "q9city", q9Year: "q9year",
    q10Campus: "q10camp", q10Beds: "q10beds"
  };
  const selectElements = {
    ...elements,
    compareA: document.getElementById("compare-city-a"),
    compareB: document.getElementById("compare-city-b"),
    q7Beds: document.getElementById("q7-beds"),
    q9City: document.getElementById("q9-city"),
    q9Year: document.getElementById("q9-year"),
    q10Campus: document.getElementById("q10-campus"),
    q10Beds: document.getElementById("q10-beds")
  };
  for (const [key, parameter] of Object.entries(selectParams)) {
    if (params.has(parameter)) {
      let value = params.get(parameter);
      if (! [...selectElements[key].options].some(option => option.value === value)
        && ["city", "compareA", "compareB", "q9City"].includes(key)) {
        const legacyRow = sales.find(row => row.city === value);
        if (legacyRow) value = cityKey(legacyRow);
      }
      if ([...selectElements[key].options].some(option => option.value === value)) selectElements[key].value = value;
    }
    const sortKey = params.get("sort");
    if (["city", "sales", "median", "dom"].includes(sortKey)) {
      tableSort.key = sortKey;
      tableSort.direction = params.get("sortDir") === "asc" ? 1 : -1;
    }
  }
  const assignments = [
    ["priceMin", "pmin", PRICE_MIN, PRICE_MAX, PRICE_MIN],
    ["priceMax", "pmax", PRICE_MIN, PRICE_MAX, PRICE_MAX],
    ["distanceMin", "dmin", Number(elements.distanceMin.min), Number(elements.distanceMin.max), Number(elements.distanceMin.min)],
    ["distanceMax", "dmax", Number(elements.distanceMax.min), Number(elements.distanceMax.max), Number(elements.distanceMax.max)]
  ];
  for (const [key, param, minimum, maximum, fallback] of assignments) {
    if (params.has(param)) elements[key].value = String(clampNumber(Number(params.get(param)), minimum, maximum, fallback));
  }
  for (const [id, param, fallback] of [
    ["q8-price-min", "q8min", 100_000],
    ["q8-price-max", "q8max", 600_000],
    ["q10-budget", "q10budget", 500_000]
  ]) {
    const input = document.getElementById(id);
    if (params.has(param)) {
      const value = Number(params.get(param));
      if (Number.isFinite(value)) input.value = String(value);
      else input.value = String(fallback);
    }
  }
  normalizeGlobalPriceInputs("filter-price-max");
  syncDistanceSliders();
  const theme = params.get("theme");
  if (theme === "dark" || theme === "light") setTheme(theme, false);
}

function syncDistanceSliders() {
  const minInput = document.getElementById("filter-distance-min");
  const maxInput = document.getElementById("filter-distance-max");
  let minimum = clampNumber(Number(minInput.value), Number(minInput.min), Number(maxInput.value), Number(minInput.min));
  let maximum = clampNumber(Number(maxInput.value), minimum, Number(maxInput.max), Number(maxInput.max));
  minInput.value = minimum.toFixed(1);
  maxInput.value = maximum.toFixed(1);
  document.getElementById("filter-distance-min-range").value = String(minimum);
  document.getElementById("filter-distance-max-range").value = String(maximum);
}

function readGlobalState() {
  const elements = allFilterElements();
  const minPrice = clampNumber(Number(elements.priceMin.value), PRICE_MIN, PRICE_MAX, PRICE_MIN);
  const maxPrice = clampNumber(Number(elements.priceMax.value), minPrice, PRICE_MAX, PRICE_MAX);
  const minDistance = Number(elements.distanceMin.value);
  const maxDistance = Number(elements.distanceMax.value);
  return {
    campus: elements.campus.value,
    city: elements.city.value,
    year: elements.year.value,
    beds: elements.beds.value === "" ? null : Number(elements.beds.value),
    priceMin: minPrice,
    priceMax: maxPrice,
    distanceMin: minDistance,
    distanceMax: maxDistance,
    garage: elements.garage.value,
    basement: elements.basement.value,
    fireplace: elements.fireplace.value
  };
}

function normalizeGlobalPriceInputs(changedId) {
  const minimum = document.getElementById("filter-price-min");
  const maximum = document.getElementById("filter-price-max");
  let minValue = clampNumber(Number(minimum.value), PRICE_MIN, PRICE_MAX, PRICE_MIN);
  let maxValue = clampNumber(Number(maximum.value), PRICE_MIN, PRICE_MAX, PRICE_MAX);
  if (minValue > maxValue) {
    if (changedId === minimum.id) maxValue = minValue;
    else minValue = maxValue;
  }
  minimum.value = String(minValue);
  maximum.value = String(maxValue);
}

function filteredRows(options = {}) {
  const state = readGlobalState();
  return sales.filter(row => {
    if (!options.ignoreCampus && state.campus && row.campus !== state.campus) return false;
    if (!options.ignoreCity && state.city && cityKey(row) !== state.city) return false;
    if (state.year && row.saleYear !== state.year) return false;
    if (state.beds !== null && row.beds !== state.beds) return false;
    if (!validPrice(row.price) || row.price < state.priceMin || row.price > state.priceMax) return false;
    if (!Number.isFinite(row.miles) || row.miles < state.distanceMin || row.miles > state.distanceMax) return false;
    if (!featureMatches(row.garage, state.garage)) return false;
    if (!featureMatches(row.basement, state.basement)) return false;
    if (!featureMatches(row.fireplace, state.fireplace)) return false;
    return true;
  });
}

function featureMatches(value, selected) {
  if (selected === "any") return true;
  if (selected === "unknown") return value === "";
  return value === selected;
}

function writeUrlState() {
  const params = new URLSearchParams();
  const state = readGlobalState();
  const keys = [
    ["camp", state.campus], ["city", state.city], ["year", state.year], ["beds", state.beds],
    ["pmin", state.priceMin], ["pmax", state.priceMax],
    ["dmin", state.distanceMin.toFixed(1)], ["dmax", state.distanceMax.toFixed(1)],
    ["garage", state.garage], ["basement", state.basement], ["fireplace", state.fireplace]
  ];
  keys.forEach(([key, value]) => {
    const defaults = { pmin: PRICE_MIN, pmax: PRICE_MAX, dmin: Number(document.getElementById("filter-distance-min").min).toFixed(1), dmax: Number(document.getElementById("filter-distance-max").max).toFixed(1), garage: "any", basement: "any", fireplace: "any" };
    if (value !== null && value !== "" && String(value) !== String(defaults[key])) params.set(key, String(value));
  });
  const questionSettings = [
    ["compareA", document.getElementById("compare-city-a").value],
    ["compareB", document.getElementById("compare-city-b").value],
    ["q7beds", document.getElementById("q7-beds").value],
    ["q8min", document.getElementById("q8-price-min").value],
    ["q8max", document.getElementById("q8-price-max").value],
    ["q9city", document.getElementById("q9-city").value],
    ["q9year", document.getElementById("q9-year").value],
    ["q10camp", document.getElementById("q10-campus").value],
    ["q10budget", document.getElementById("q10-budget").value],
    ["q10beds", document.getElementById("q10-beds").value]
  ];
  questionSettings.forEach(([key, value]) => {
    if (value !== "") params.set(key, value);
  });
  if (tableSort.key !== "sales" || tableSort.direction !== -1) {
    params.set("sort", tableSort.key);
    params.set("sortDir", tableSort.direction === 1 ? "asc" : "desc");
  }
  const theme = document.documentElement.dataset.theme;
  if (theme === "dark") params.set("theme", "dark");
  const query = params.toString();
  history.replaceState(null, "", `${location.pathname}${query ? `?${query}` : ""}${location.hash}`);
}

function renderExplore() {
  const rows = filteredRows();
  const priceMedian = median(rows.map(row => row.price));
  const domValues = rows.map(row => row.dom).filter(Number.isFinite);
  document.getElementById("explore-count").textContent = whole(rows.length);
  document.getElementById("explore-median").textContent = currency(priceMedian);
  document.getElementById("explore-dom").textContent = domValues.length ? `${days(median(domValues))} · ${whole(domValues.length)} dated` : "No dated sales";
  const aggregates = cityGroups(rows).map(group => ({ ...group, label: `${group.city}, ${group.state}` }));
  aggregates.sort((a, b) => {
    const left = tableSort.key === "city" ? a.key : a[tableSort.key];
    const right = tableSort.key === "city" ? b.key : b[tableSort.key];
    if (typeof left === "string") return left.localeCompare(right) * tableSort.direction;
    if (left === null) return 1;
    if (right === null) return -1;
    return (left - right) * tableSort.direction || a.key.localeCompare(b.key);
  });
  const tbody = document.getElementById("explore-table-body");
  tbody.innerHTML = aggregates.length ? aggregates.map(row => `<tr>
    <td data-label="City">${escapeHtml(row.city)}, ${escapeHtml(row.state)}</td>
    <td data-label="Sales">${whole(row.sales)}</td>
    <td data-label="Median price">${currency(row.median)}</td>
    <td data-label="Median DOM">${days(row.dom)}</td>
  </tr>`).join("") : `<tr><td class="empty-cell" colspan="4">No sales match the current filters. Try widening a range or clearing a filter.</td></tr>`;
  document.querySelectorAll("#explore-table thead th").forEach(header => {
    const active = header.dataset.sort === tableSort.key;
    header.setAttribute("aria-sort", active ? (tableSort.direction === 1 ? "ascending" : "descending") : "none");
    const icon = header.querySelector(".sort-icon");
    icon.innerHTML = `<svg viewBox="0 0 12 16" aria-hidden="true"><path class="${active && tableSort.direction === 1 ? "active" : ""}" d="M6 1 11 6H1z"/><path class="${active && tableSort.direction === -1 ? "active" : ""}" d="m1 10 10 0-5 5z"/></svg>`;
  });
  markActiveMapCity();
  renderComparison();
  writeUrlState();
}

function renderComparison() {
  const cityA = document.getElementById("compare-city-a").value;
  const cityB = document.getElementById("compare-city-b").value;
  const rows = filteredRows({ ignoreCampus: true, ignoreCity: true });
  const stats = [cityA, cityB].map(key => {
    const matching = rows.filter(row => cityKey(row) === key);
    return { city: key, sales: matching.length, median: median(matching.map(row => row.price)) };
  });
  document.getElementById("compare-results").innerHTML = stats.map((item, index) => `<article class="compare-result ${index === 0 ? "compare-result-a" : "compare-result-b"}">
    <span class="compare-city">${escapeHtml(item.city ?? "—")}</span>
    <strong>${currency(item.median)}</strong><span>Median sale price</span>
    <strong>${whole(item.sales)}</strong><span>Matching sales</span>
  </article>`).join("");
}

function renderMap(rows) {
  const container = document.getElementById("city-map");
  const cities = cityCoordinateGroups(rows).sort((a, b) => a.key.localeCompare(b.key));
  container.innerHTML = `${mapSvg(rows)}<div class="map-key" role="group" aria-label="Filter map and data by city"><span class="map-key-label">Choose a city</span>${cities.map(city => `<button type="button" class="map-city-button" data-city="${escapeHtml(city.key)}">${escapeHtml(city.key)}</button>`).join("")}</div>`;
  const markers = [...container.querySelectorAll(".map-marker"), ...container.querySelectorAll(".map-city-button")];
  markers.forEach(marker => {
    const selectCity = () => {
      document.getElementById("filter-city").value = marker.dataset.city;
      const cityRow = sales.find(row => cityKey(row) === marker.dataset.city);
      if (cityRow) document.getElementById("filter-campus").value = cityRow.campus;
      renderExplore();
      document.getElementById("explore").scrollIntoView({ behavior: "smooth", block: "start" });
    };
    marker.addEventListener("click", selectCity);
    marker.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        selectCity();
      }
    });
  });
  markActiveMapCity();
}

function markActiveMapCity() {
  const activeCity = document.getElementById("filter-city").value;
  document.querySelectorAll("#city-map [data-city]").forEach(marker => {
    const active = marker.dataset.city === activeCity;
    marker.classList.toggle("is-selected", active);
    marker.setAttribute("aria-pressed", String(active));
  });
}

function initializeFixedQuestions(rows) {
  const q1 = renderQ1(rows);
  const q2 = renderQ2(rows);
  const q3 = renderQ3(rows);
  const q4 = renderQ4(rows);
  const q5 = renderQ5(rows);
  const q6 = renderQ6(rows);
  fixedResults = { q1, q2, q3, q4, q5, q6 };
  renderP1(rows, q2);
}

function setTheme(theme, updateUrl = true) {
  document.documentElement.dataset.theme = theme;
  const dark = theme === "dark";
  document.getElementById("theme-toggle").setAttribute("aria-pressed", String(dark));
  document.getElementById("theme-label").textContent = dark ? "Light mode" : "Dark mode";
  document.getElementById("theme-icon").textContent = dark ? "☼" : "☾";
  document.querySelector('meta[name="theme-color"]').content = dark ? "#17231f" : "#f4f2ec";
  if (updateUrl && sales.length) writeUrlState();
}

function attachEvents() {
  const form = document.getElementById("global-filters");
  form.addEventListener("submit", event => event.preventDefault());
  form.querySelectorAll("select, input[type=number]").forEach(input => {
    input.addEventListener("change", () => {
      if (input.id === "filter-price-min" || input.id === "filter-price-max") normalizeGlobalPriceInputs(input.id);
      syncDistanceSliders();
      renderExplore();
    });
    if (input.type === "number") input.addEventListener("input", () => {
      syncDistanceSliders();
      renderExplore();
    });
  });
  document.getElementById("filter-distance-min-range").addEventListener("input", event => {
    const minInput = document.getElementById("filter-distance-min");
    const maxInput = document.getElementById("filter-distance-max");
    minInput.value = Math.min(Number(event.target.value), Number(maxInput.value)).toFixed(1);
    syncDistanceSliders();
    renderExplore();
  });
  document.getElementById("filter-distance-max-range").addEventListener("input", event => {
    const minInput = document.getElementById("filter-distance-min");
    const maxInput = document.getElementById("filter-distance-max");
    maxInput.value = Math.max(Number(event.target.value), Number(minInput.value)).toFixed(1);
    syncDistanceSliders();
    renderExplore();
  });
  document.getElementById("reset-filters").addEventListener("click", () => {
    const elements = allFilterElements();
    elements.campus.value = "";
    elements.city.value = "";
    elements.year.value = "";
    elements.beds.value = "";
    elements.priceMin.value = PRICE_MIN;
    elements.priceMax.value = PRICE_MAX;
    elements.garage.value = "any";
    elements.basement.value = "any";
    elements.fireplace.value = "any";
    elements.distanceMin.value = elements.distanceMin.min;
    elements.distanceMax.value = elements.distanceMax.max;
    syncDistanceSliders();
    renderExplore();
  });
  document.getElementById("clear-map-filter").addEventListener("click", () => {
    document.getElementById("filter-city").value = "";
    document.getElementById("filter-campus").value = "";
    renderExplore();
  });
  document.querySelectorAll("#explore-table thead th button").forEach(button => {
    button.addEventListener("click", () => {
      const key = button.closest("th").dataset.sort;
      tableSort = { key, direction: tableSort.key === key ? -tableSort.direction : (key === "city" ? 1 : -1) };
      renderExplore();
    });
  });
  document.getElementById("compare-city-a").addEventListener("change", () => { renderComparison(); writeUrlState(); });
  document.getElementById("compare-city-b").addEventListener("change", () => { renderComparison(); writeUrlState(); });
  document.getElementById("q7-beds").addEventListener("change", renderQ7);
  document.getElementById("q8-price-min").addEventListener("input", renderQ8);
  document.getElementById("q8-price-max").addEventListener("input", renderQ8);
  document.getElementById("q9-city").addEventListener("change", renderQ9);
  document.getElementById("q9-year").addEventListener("change", renderQ9);
  document.getElementById("q10-campus").addEventListener("change", renderQ10);
  document.getElementById("q10-budget").addEventListener("input", renderQ10);
  document.getElementById("q10-beds").addEventListener("change", renderQ10);
  document.getElementById("theme-toggle").addEventListener("click", () => {
    setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
  });
}

async function initialize() {
  const loading = document.getElementById("loading-message");
  try {
    const response = await fetch(DATA_URL);
    if (!response.ok) throw new Error(`Could not load the sales data (${response.status}).`);
    sales = parseSales(await response.text());
    if (!sales.length) throw new Error("The sales CSV has no usable data rows.");
    document.getElementById("dataset-total").textContent = `${whole(sales.length)} recorded sales`;
    document.getElementById("hero-city-count").textContent = whole(new Set(sales.map(cityKey)).size);
    document.getElementById("hero-campus-count").textContent = whole(new Set(sales.map(row => row.campus)).size);
    document.getElementById("hero-price-count").textContent = whole(sales.filter(row => validPrice(row.price)).length);
    populateControls(sales);
    attachEvents();
    initializeFixedQuestions(sales);
    renderMap(sales);
    renderExplore();
    renderQ7();
    renderQ8();
    renderQ9();
    renderQ10();
    loading.hidden = true;
  } catch (error) {
    console.error("Unable to initialize the home sales report:", error);
    loading.textContent = `The report could not load its data. ${error.message}`;
    loading.classList.add("loading-error");
    loading.setAttribute("role", "alert");
  }
}

initialize();
