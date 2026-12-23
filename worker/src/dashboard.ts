import type { Env, VisitRow } from "./types";

function esc(s: string | null | undefined): string {
  if (s == null) return "";
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatLocation(row: Pick<VisitRow, "city" | "region" | "region_code" | "country">): string {
  const parts = [row.city, row.region_code || row.region, row.country].filter(
    (p): p is string => Boolean(p)
  );
  return parts.length ? parts.join(", ") : "—";
}

// Common consumer ISPs / mobile carriers / generic hosting networks so the
// dashboard can optionally focus on corporate/university networks.
const COMMON_ISP_PATTERN =
  /\b(comcast|xfinity|at&t|verizon|t-mobile|charter|spectrum|cox communications|frontier|centurylink|lumen|optimum|altice|mediacom|windstream|starlink|spacex|google fiber|bell canada|rogers|telus|shaw|virgin media|bt-central|sky uk|deutsche telekom|vodafone|orange s\.a|swisscom|sunrise|salt mobile|icloud private relay|apple private relay|cloudflare warp)\b/i;

function isCommonIsp(companyName: string | null): boolean {
  return companyName != null && COMMON_ISP_PATTERN.test(companyName);
}

export async function renderDashboard(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const showBots = url.searchParams.get("show_bots") === "1";
  const identifiedOnly = url.searchParams.get("identified_only") === "1";
  const hideIsps = url.searchParams.get("hide_isps") === "1";
  const grouped = url.searchParams.get("grouped") === "1";
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");

  const conditions: string[] = [];
  const params: unknown[] = [];
  if (!showBots) conditions.push("is_likely_bot = 0");
  if (identifiedOnly) conditions.push("company_name IS NOT NULL");
  if (from) {
    conditions.push("timestamp >= ?");
    params.push(from);
  }
  if (to) {
    conditions.push("timestamp <= ?");
    params.push(to);
  }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  const { results } = await env.DB.prepare(
    `SELECT * FROM visits ${where} ORDER BY timestamp DESC LIMIT 500`
  )
    .bind(...params)
    .all<VisitRow>();

  const rows = (results ?? []).filter((r) => !(hideIsps && isCommonIsp(r.company_name)));

  const filterBar = `
    <form method="get" class="filters">
      <label><input type="checkbox" name="show_bots" value="1" ${showBots ? "checked" : ""}> Show bots</label>
      <label><input type="checkbox" name="identified_only" value="1" ${identifiedOnly ? "checked" : ""}> Identified orgs only</label>
      <label><input type="checkbox" name="hide_isps" value="1" ${hideIsps ? "checked" : ""}> Hide common ISPs</label>
      <label><input type="checkbox" name="grouped" value="1" ${grouped ? "checked" : ""}> Group by visitor</label>
      <label>From <input type="date" name="from" value="${esc(from)}"></label>
      <label>To <input type="date" name="to" value="${esc(to)}"></label>
      <button type="submit">Apply</button>
    </form>`;

  const body = grouped ? renderGrouped(rows) : renderFlat(rows);

  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>maako.dev — visits</title>
<style>
  body { font-family: -apple-system, sans-serif; margin: 2rem; color: #111; }
  table { border-collapse: collapse; width: 100%; font-size: 13px; }
  th, td { border: 1px solid #ddd; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #f4f4f4; position: sticky; top: 0; }
  tr.bot { opacity: 0.5; }
  .filters { margin-bottom: 1rem; display: flex; gap: 1rem; align-items: center; flex-wrap: wrap; }
  .filters label { font-size: 13px; }
  code { font-size: 12px; }
</style>
</head>
<body>
  <h1>Visits (${rows.length})</h1>
  ${filterBar}
  ${body}
</body>
</html>`;

  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

function renderFlat(rows: VisitRow[]): string {
  const trs = rows
    .map((r) => {
      const orgTitle = r.asn ? ` title="AS${esc(r.asn)} (${esc(r.ip_address)})"` : ` title="${esc(r.ip_address)}"`;
      const locTitle = r.timezone ? ` title="${esc(r.timezone)}"` : "";
      return `
    <tr class="${r.is_likely_bot ? "bot" : ""}">
      <td>${esc(r.timestamp)}</td>
      <td${orgTitle}>${esc(r.company_name) || `<code>${esc(r.ip_address)}</code>`}</td>
      <td${locTitle}>${esc(formatLocation(r))}</td>
      <td>${esc(r.browser)} / ${esc(r.os)}</td>
      <td>${esc(r.device_type)}</td>
      <td>${esc(r.path)}${r.query_params ? `?${esc(r.query_params)}` : ""}</td>
      <td>${esc(r.referrer)}</td>
    </tr>`;
    })
    .join("");

  return `<table>
    <thead><tr><th>Timestamp</th><th>Company / IP</th><th>Location</th><th>Browser / OS</th><th>Device</th><th>Path</th><th>Referrer</th></tr></thead>
    <tbody>${trs}</tbody>
  </table>`;
}

function renderGrouped(rows: VisitRow[]): string {
  const groups = new Map<string, VisitRow[]>();
  for (const r of rows) {
    const list = groups.get(r.visitor_id) ?? [];
    list.push(r);
    groups.set(r.visitor_id, list);
  }

  const trs = Array.from(groups.entries())
    .sort((a, b) => b[1].length - a[1].length)
    .map(([visitorId, visits]) => {
      const sorted = [...visits].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
      const first = sorted[0];
      const last = sorted[sorted.length - 1];
      const company = visits.find((v) => v.company_name)?.company_name;
      const locRow = visits.find((v) => v.city || v.region || v.country);
      const locText = locRow ? formatLocation(locRow) : "—";
      const locTitle = locRow?.timezone ? ` title="${esc(locRow.timezone)}"` : "";
      return `
      <tr>
        <td><code>${esc(visitorId.slice(0, 8))}…</code></td>
        <td>${esc(company) || "—"}</td>
        <td${locTitle}>${esc(locText)}</td>
        <td>${visits.length}</td>
        <td>${esc(first.timestamp)} → ${esc(last.timestamp)}</td>
        <td>${esc(Array.from(new Set(visits.map((v) => v.path))).join(", "))}</td>
      </tr>`;
    })
    .join("");

  return `<table>
    <thead><tr><th>Visitor</th><th>Company</th><th>Location</th><th>Visit count</th><th>Date range</th><th>Paths seen</th></tr></thead>
    <tbody>${trs}</tbody>
  </table>`;
}
