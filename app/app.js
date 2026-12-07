"use strict";

const state = {
  dashboard: null,
  lineups: [],
  logos: {},
  season: 2026,
  startWeek: 4,
  endWeek: 12,
  scope: "regular",
  teamId: null,
  summaries: [],
};

const elements = {
  season: document.querySelector("#season-select"),
  scope: document.querySelector("#scope-select"),
  startWeek: document.querySelector("#start-week"),
  endWeek: document.querySelector("#end-week"),
  exportButton: document.querySelector("#export-button"),
  freshness: document.querySelector("#freshness"),
  kpis: document.querySelector("#kpis"),
  barTitle: document.querySelector("#bar-title"),
  barChart: document.querySelector("#bar-chart"),
  scatterChart: document.querySelector("#scatter-chart"),
  summaryBody: document.querySelector("#summary-body"),
  tableNote: document.querySelector("#table-note"),
  team: document.querySelector("#team-select"),
  trendChart: document.querySelector("#trend-chart"),
  playerList: document.querySelector("#player-list"),
  matchupList: document.querySelector("#matchup-list"),
  seasonAwards: document.querySelector("#season-awards"),
  weeklyAwards: document.querySelector("#weekly-awards"),
  error: document.querySelector("#error-message"),
};

const svgNamespace = "http://www.w3.org/2000/svg";
const number = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const percent = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function numeric(value) {
  const result = Number(value);
  return Number.isFinite(result) ? result : 0;
}

function round(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function signed(value) {
  const rounded = round(value);
  return `${rounded >= 0 ? "+" : ""}${number.format(rounded)}`;
}

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

function svgElement(name, attributes = {}, text = "") {
  const node = document.createElementNS(svgNamespace, name);
  Object.entries(attributes).forEach(([key, value]) => {
    node.setAttribute(key, value);
  });
  if (text) node.textContent = text;
  return node;
}

function clearSvg(svg, width, height, label) {
  svg.replaceChildren();
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("aria-label", label);
  svg.style.minHeight = `${Math.max(260, Math.min(height, 760))}px`;
}

function getSeason() {
  return state.dashboard.seasons.find((season) => season.season === state.season);
}

function inScope(row) {
  return state.scope === "all" || row.phase === state.scope;
}

function getCompletedWeeks(season) {
  return [
    ...new Set(
      season.matchups
        .filter((row) => row.is_complete && inScope(row) && !row.is_bye)
        .map((row) => numeric(row.matchup_period)),
    ),
  ].sort((a, b) => a - b);
}

function getRowsInWindow(season) {
  return season.teamWeeks.filter(
    (row) =>
      row.is_complete &&
      !row.is_bye &&
      inScope(row) &&
      numeric(row.matchup_period) >= state.startWeek &&
      numeric(row.matchup_period) <= state.endWeek,
  );
}

function computeSummaries(season, rows) {
  const summaries = new Map(
    season.teams.map((team) => [
      numeric(team.team_id),
      {
        teamId: numeric(team.team_id),
        teamName: team.team_name,
        ownerName: team.owner_name || "",
        games: 0,
        wins: 0,
        losses: 0,
        ties: 0,
        pointsFor: 0,
        pointsAgainst: 0,
        expectedWins: 0,
      },
    ]),
  );
  const byWeek = new Map();
  rows.forEach((row) => {
    const summary = summaries.get(numeric(row.team_id));
    if (!summary) return;
    summary.games += 1;
    summary.pointsFor += numeric(row.points_for);
    summary.pointsAgainst += numeric(row.points_against);
    if (row.result === "W") summary.wins += 1;
    else if (row.result === "L") summary.losses += 1;
    else if (row.result === "TIE") summary.ties += 1;
    const week = numeric(row.matchup_period);
    if (!byWeek.has(week)) byWeek.set(week, []);
    byWeek.get(week).push(row);
  });

  byWeek.forEach((weekRows) => {
    const scores = weekRows.map((row) => ({
      teamId: numeric(row.team_id),
      score: numeric(row.points_for),
    }));
    scores.forEach(({ teamId, score }) => {
      const wins = scores.filter(
        (other) => other.teamId !== teamId && score > other.score,
      ).length;
      const ties = scores.filter(
        (other) => other.teamId !== teamId && score === other.score,
      ).length;
      summaries.get(teamId).expectedWins +=
        (wins + 0.5 * ties) / Math.max(scores.length - 1, 1);
    });
  });

  const output = [...summaries.values()]
    .filter((summary) => summary.games)
    .map((summary) => ({
      ...summary,
      pointsFor: round(summary.pointsFor),
      pointsAgainst: round(summary.pointsAgainst),
      pfPerGame: round(summary.pointsFor / summary.games),
      paPerGame: round(summary.pointsAgainst / summary.games),
      differential: round(summary.pointsFor - summary.pointsAgainst),
      expectedWins: round(summary.expectedWins),
      allPlayPercentage: round((summary.expectedWins / summary.games) * 100),
      luckWins: round(
        summary.wins + summary.ties * 0.5 - summary.expectedWins,
      ),
    }))
    .sort((a, b) => b.pointsFor - a.pointsFor || a.teamName.localeCompare(b.teamName));

  output.forEach((summary, index) => {
    summary.pfRank = index + 1;
  });
  [...output]
    .sort(
      (a, b) =>
        a.pointsAgainst - b.pointsAgainst || a.teamName.localeCompare(b.teamName),
    )
    .forEach((summary, index) => {
      summary.paRank = index + 1;
    });
  return output;
}

function aggregateAward(entries, teamKey, scoreKey) {
  const aggregated = new Map();
  entries.forEach((entry) => {
    const key = entry[teamKey];
    if (!aggregated.has(key)) {
      aggregated.set(key, {
        ...entry,
        count: 0,
        lossMargin: 0,
        projectionUnderperformance: 0,
        opponentOverperformance: 0,
        winMargin: 0,
        projectionOverperformance: 0,
        opponentUnderperformance: 0,
        agonyScore: 0,
        triumphScore: 0,
        projectionSwing: 0,
      });
    }
    const value = aggregated.get(key);
    value.count += 1;
    [
      "lossMargin",
      "projectionUnderperformance",
      "opponentOverperformance",
      "winMargin",
      "projectionOverperformance",
      "opponentUnderperformance",
      "agonyScore",
      "triumphScore",
      "projectionSwing",
    ].forEach((field) => {
      value[field] = round(value[field] + numeric(entry[field]));
    });
  });
  return [...aggregated.values()].sort(
    (a, b) => numeric(b[scoreKey]) - numeric(a[scoreKey]) || a.teamName.localeCompare(b.teamName),
  )[0] || null;
}

function computeAwards(rows) {
  const byKey = new Map(
    rows.map((row) => [`${row.matchup_period}-${row.team_id}`, row]),
  );
  const losers = [];
  const winners = [];
  const escapes = [];
  rows.forEach((row) => {
    const opponent = byKey.get(`${row.matchup_period}-${row.opponent_id}`);
    if (!opponent || row.result === "PENDING" || row.result === "BYE") return;
    const common = {
      week: numeric(row.matchup_period),
      teamId: numeric(row.team_id),
      teamName: row.team_name,
      opponentName: row.opponent_name,
      pointsFor: numeric(row.points_for),
      pointsAgainst: numeric(row.points_against),
      projectedPoints: numeric(row.projected_points),
    };
    const ownDelta = numeric(row.projection_difference);
    const opponentDelta = numeric(opponent.projection_difference);
    if (row.result === "L") {
      const lossMargin = Math.max(0, common.pointsAgainst - common.pointsFor);
      const projectionUnderperformance = Math.max(0, -ownDelta);
      const opponentOverperformance = Math.max(0, opponentDelta);
      losers.push({
        ...common,
        lossMargin: round(lossMargin),
        projectionUnderperformance: round(projectionUnderperformance),
        opponentOverperformance: round(opponentOverperformance),
        agonyScore: round(
          lossMargin + projectionUnderperformance + opponentOverperformance,
        ),
      });
    } else if (row.result === "W") {
      const winMargin = Math.max(0, common.pointsFor - common.pointsAgainst);
      const projectionOverperformance = Math.max(0, ownDelta);
      const opponentUnderperformance = Math.max(0, -opponentDelta);
      const projectedMargin =
        common.projectedPoints - numeric(opponent.projected_points);
      const projectionSwing = winMargin - projectedMargin;
      winners.push({
        ...common,
        winMargin: round(winMargin),
        projectionOverperformance: round(projectionOverperformance),
        opponentUnderperformance: round(opponentUnderperformance),
        triumphScore: round(
          winMargin + projectionOverperformance + opponentUnderperformance,
        ),
      });
      escapes.push({
        ...common,
        projectionSwing: round(projectionSwing),
        projectedMargin: round(projectedMargin),
      });
    }
  });

  const weekly = [...new Set(rows.map((row) => numeric(row.matchup_period)))]
    .sort((a, b) => a - b)
    .map((week) => ({
      week,
      loser: losers
        .filter((entry) => entry.week === week)
        .sort((a, b) => b.agonyScore - a.agonyScore)[0],
      winner: winners
        .filter((entry) => entry.week === week)
        .sort((a, b) => b.triumphScore - a.triumphScore)[0],
      escape: escapes
        .filter((entry) => entry.week === week)
        .sort((a, b) => b.projectionSwing - a.projectionSwing)[0],
    }));

  return {
    weekly,
    seasonLoser: aggregateAward(losers, "teamId", "agonyScore"),
    seasonWinner: aggregateAward(winners, "teamId", "triumphScore"),
    seasonEscape: aggregateAward(escapes, "teamId", "projectionSwing"),
  };
}

function logoPath(teamId) {
  return state.logos.logos?.[`${state.season}-${teamId}`] || "";
}

function initials(name) {
  return String(name || "FF")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

function avatar(teamId, teamName, small = false) {
  const path = logoPath(teamId);
  if (!path) {
    return `<span class="${small ? "award-avatar--small" : "award-avatar"} avatar-fallback">${escapeHtml(initials(teamName))}</span>`;
  }
  return `<img class="${small ? "award-avatar--small" : "award-avatar"}" src="${escapeHtml(path)}" alt="${escapeHtml(teamName)} profile image" loading="lazy">`;
}

function funnyLoserTitle(entry) {
  if (
    entry.lossMargin >= entry.projectionUnderperformance &&
    entry.lossMargin >= entry.opponentOverperformance
  ) {
    return "Brought a Juice Box to a Firehose Fight";
  }
  if (entry.projectionUnderperformance >= entry.opponentOverperformance) {
    return "Projection Fugitive: Still at Large";
  }
  return "The Opponent's Main Character Arc";
}

function funnyWinnerTitle(entry) {
  if (
    entry.winMargin >= entry.projectionOverperformance &&
    entry.winMargin >= entry.opponentUnderperformance
  ) {
    return "Left the Victory Formation in All Game";
  }
  if (entry.projectionOverperformance >= entry.opponentUnderperformance) {
    return "Projected for a Win, Delivered an Investigation";
  }
  return "Accepted the Opponent's Voluntary Surrender";
}

function renderSeasonAwards(awards, seasonSummaries) {
  const scheduleLuckiest = seasonSummaries
    .slice()
    .sort((a, b) => b.luckWins - a.luckWins || b.allPlayPercentage - a.allPlayPercentage)[0];
  const cards = [
    {
      type: "loser",
      label: "Whole-season biggest loser",
      entry: awards.seasonLoser,
      metric: awards.seasonLoser && `${number.format(awards.seasonLoser.agonyScore)}`,
      unit: "agony points",
      headline: awards.seasonLoser && funnyLoserTitle(awards.seasonLoser),
      details: awards.seasonLoser &&
        `${number.format(awards.seasonLoser.lossMargin)} margin · ${number.format(awards.seasonLoser.projectionUnderperformance)} self-inflicted · ${number.format(awards.seasonLoser.opponentOverperformance)} opponent boost`,
    },
    {
      type: "winner",
      label: "Whole-season biggest winner",
      entry: awards.seasonWinner,
      metric: awards.seasonWinner && `${number.format(awards.seasonWinner.triumphScore)}`,
      unit: "triumph points",
      headline: awards.seasonWinner && funnyWinnerTitle(awards.seasonWinner),
      details: awards.seasonWinner &&
        `${number.format(awards.seasonWinner.winMargin)} margin · ${number.format(awards.seasonWinner.projectionOverperformance)} over · ${number.format(awards.seasonWinner.opponentUnderperformance)} opponent miss`,
    },
    {
      type: "luck",
      label: "Luckiest schedule",
      entry: scheduleLuckiest && {
        teamId: scheduleLuckiest.teamId,
        teamName: scheduleLuckiest.teamName,
      },
      metric: scheduleLuckiest && signed(scheduleLuckiest.luckWins),
      unit: "wins vs. all-play",
      headline: "The Schedule Committee Sends Its Regards",
      details: scheduleLuckiest &&
        `${scheduleLuckiest.wins}-${scheduleLuckiest.losses}-${scheduleLuckiest.ties} actual · ${number.format(scheduleLuckiest.expectedWins)} expected all-play wins`,
    },
    {
      type: "escape",
      label: "Whole-season escape artist",
      entry: awards.seasonEscape,
      metric: awards.seasonEscape && signed(awards.seasonEscape.projectionSwing),
      unit: "projection swing",
      headline: "Pulled a Win From the Spreadsheet's Cold Hands",
      details: awards.seasonEscape &&
        `${awards.seasonEscape.count} wins · actual margin beat pregame projection`,
    },
  ];
  elements.seasonAwards.innerHTML = cards
    .map((card) => {
      if (!card.entry) return "";
      return `
        <article class="award-card award-card--${card.type}">
          <span class="award-card__label">${escapeHtml(card.label)}</span>
          <div class="award-card__identity">
            ${avatar(card.entry.teamId, card.entry.teamName)}
            <div class="award-card__name">
              <strong>${escapeHtml(card.entry.teamName)}</strong>
              <small>${escapeHtml(card.entry.ownerName || "")}</small>
            </div>
          </div>
          <div class="award-card__headline">${escapeHtml(card.headline)}</div>
          <span class="award-card__metric">${escapeHtml(card.metric)}</span>
          <span class="muted">${escapeHtml(card.unit)}</span>
          <p class="award-card__details">${escapeHtml(card.details)}</p>
        </article>
      `;
    })
    .join("");
}

function renderWeeklyAwards(awards) {
  elements.weeklyAwards.innerHTML = awards.weekly
    .slice()
    .reverse()
    .map(
      ({ week, loser, winner, escape }) => `
        <article class="weekly-award">
          <div class="weekly-award__week">Week ${week}</div>
          ${loser ? `
            <div class="weekly-award__row">
              ${avatar(loser.teamId, loser.teamName, true)}
              <div class="weekly-award__copy">
                <strong>${escapeHtml(loser.teamName)}</strong>
                <small>Biggest loser · ${escapeHtml(funnyLoserTitle(loser))}</small>
              </div>
              <span class="weekly-award__score negative">${number.format(loser.agonyScore)}</span>
            </div>` : ""}
          ${winner ? `
            <div class="weekly-award__row">
              ${avatar(winner.teamId, winner.teamName, true)}
              <div class="weekly-award__copy">
                <strong>${escapeHtml(winner.teamName)}</strong>
                <small>Biggest winner · ${escapeHtml(funnyWinnerTitle(winner))}</small>
              </div>
              <span class="weekly-award__score positive">${number.format(winner.triumphScore)}</span>
            </div>` : ""}
          ${escape ? `
            <div class="weekly-award__row">
              ${avatar(escape.teamId, escape.teamName, true)}
              <div class="weekly-award__copy">
                <strong>${escapeHtml(escape.teamName)}</strong>
                <small>Luckiest projection escape</small>
              </div>
              <span class="weekly-award__score">${signed(escape.projectionSwing)}</span>
            </div>` : ""}
        </article>
      `,
    )
    .join("");
}

function renderAwards(rows, seasonRows, seasonSummaries) {
  const weeklyAwards = computeAwards(rows);
  const seasonAwards = computeAwards(seasonRows);
  renderSeasonAwards(seasonAwards, seasonSummaries);
  renderWeeklyAwards(weeklyAwards);
}

function renderControls(season) {
  const seasonOptions = state.dashboard.seasons
    .slice()
    .sort((a, b) => b.season - a.season)
    .map(
      (item) =>
        `<option value="${item.season}" ${item.season === state.season ? "selected" : ""}>${item.season}</option>`,
    )
    .join("");
  elements.season.innerHTML = seasonOptions;
  elements.scope.value = state.scope;

  const completedWeeks = getCompletedWeeks(season);
  const maxWeek = completedWeeks.at(-1) || season.regularPeriodCount;
  elements.startWeek.max = String(maxWeek);
  elements.endWeek.max = String(maxWeek);
  elements.startWeek.value = String(state.startWeek);
  elements.endWeek.value = String(state.endWeek);

  elements.team.innerHTML = season.teams
    .slice()
    .sort((a, b) => a.team_name.localeCompare(b.team_name))
    .map(
      (team) =>
        `<option value="${team.team_id}" ${numeric(team.team_id) === state.teamId ? "selected" : ""}>${escapeHtml(team.team_name)}</option>`,
    )
    .join("");
}

function renderKpis(season, rows) {
  const uniqueWeeks = [
    ...new Set(rows.map((row) => numeric(row.matchup_period))),
  ].sort((a, b) => a - b);
  const games = rows.length / 2;
  const meanScore = rows.length
    ? rows.reduce((total, row) => total + numeric(row.points_for), 0) / rows.length
    : 0;
  const highest = rows.slice().sort(
    (a, b) => numeric(b.points_for) - numeric(a.points_for),
  )[0];
  const lastComplete = uniqueWeeks.at(-1) || "—";
  const cards = [
    ["League", season.leagueName, `${season.teamCount} teams`],
    ["Analysis window", `Weeks ${state.startWeek}–${state.endWeek}`, `${uniqueWeeks.length} completed weeks`],
    ["Completed matchups", String(Math.max(0, games)), `${rows.length} team performances`],
    ["Average team score", number.format(meanScore), "Per completed matchup"],
    [
      "Highest weekly score",
      highest ? number.format(numeric(highest.points_for)) : "—",
      highest ? `${highest.team_name} · Week ${highest.matchup_period}` : "No completed rows",
    ],
  ];
  elements.kpis.innerHTML = cards
    .map(
      ([label, value, detail]) => `
        <article class="kpi">
          <span class="kpi__label">${escapeHtml(label)}</span>
          <strong class="kpi__value">${escapeHtml(value)}</strong>
          <span class="kpi__detail">${escapeHtml(detail)}</span>
        </article>
      `,
    )
    .join("");
  elements.barTitle.textContent = `PF and PA · Weeks ${state.startWeek}–${state.endWeek}`;
  elements.tableNote.textContent = `Click a row to switch the team detail. Last completed selected week: ${lastComplete}.`;
}

function renderSummaryTable() {
  elements.summaryBody.innerHTML = state.summaries
    .map(
      (row) => `
        <tr data-team-id="${row.teamId}" tabindex="0">
          <td><span class="rank-pill">${row.pfRank}</span></td>
          <td>
            <span class="team-cell">
              <strong>${escapeHtml(row.teamName)}</strong>
              <small>${escapeHtml(row.ownerName || `PA rank ${row.paRank}`)}</small>
            </span>
          </td>
          <td>${row.wins}-${row.losses}-${row.ties}</td>
          <td><strong>${number.format(row.pointsFor)}</strong></td>
          <td>${number.format(row.pfPerGame)}</td>
          <td>${number.format(row.pointsAgainst)}</td>
          <td>${number.format(row.paPerGame)}</td>
          <td class="${row.differential >= 0 ? "positive" : "negative"}">${signed(row.differential)}</td>
          <td>${percent.format(row.allPlayPercentage)}%</td>
          <td class="${row.luckWins >= 0 ? "positive" : "negative"}">${signed(row.luckWins)}</td>
        </tr>
      `,
    )
    .join("");
}

function renderBarChart() {
  const rows = state.summaries;
  const width = 1180;
  const height = 70 + Math.max(rows.length, 1) * 54;
  const left = 255;
  const right = 90;
  clearSvg(
    elements.barChart,
    width,
    height,
    `Points for and points against from week ${state.startWeek} through ${state.endWeek}`,
  );
  const maxValue = Math.max(
    1,
    ...rows.flatMap((row) => [row.pointsFor, row.pointsAgainst]),
  );
  const scale = (width - left - right) / maxValue;
  elements.barChart.append(
    svgElement("rect", {
      x: 0,
      y: 0,
      width,
      height,
      fill: "transparent",
    }),
  );
  [0, 0.25, 0.5, 0.75, 1].forEach((tick) => {
    const x = left + tick * (width - left - right);
    elements.barChart.append(
      svgElement("line", {
        x1: x,
        x2: x,
        y1: 38,
        y2: height - 16,
        stroke: "rgba(147,168,193,.16)",
      }),
      svgElement(
        "text",
        {
          x,
          y: 22,
          fill: "#93a8c1",
          "font-size": 12,
          "text-anchor": tick === 0 ? "start" : tick === 1 ? "end" : "middle",
        },
        number.format(maxValue * tick),
      ),
    );
  });
  rows.forEach((row, index) => {
    const y = 42 + index * 54;
    const pfWidth = row.pointsFor * scale;
    const paWidth = row.pointsAgainst * scale;
    elements.barChart.append(
      svgElement(
        "text",
        { x: 0, y: y + 18, fill: "#edf4ff", "font-size": 14, "font-weight": 750 },
        row.teamName,
      ),
      svgElement(
        "text",
        { x: 0, y: y + 35, fill: "#93a8c1", "font-size": 11 },
        `${row.wins}-${row.losses}-${row.ties} · ${row.ownerName}`,
      ),
      svgElement("rect", {
        x: left,
        y,
        width: Math.max(1, pfWidth),
        height: 17,
        rx: 4,
        fill: "#29c48a",
      }),
      svgElement("rect", {
        x: left,
        y: y + 23,
        width: Math.max(1, paWidth),
        height: 17,
        rx: 4,
        fill: "#f26b6b",
      }),
      svgElement(
        "text",
        {
          x: left + pfWidth + 8,
          y: y + 14,
          fill: "#edf4ff",
          "font-size": 12,
          "font-weight": 750,
        },
        number.format(row.pointsFor),
      ),
      svgElement(
        "text",
        {
          x: left + paWidth + 8,
          y: y + 37,
          fill: "#edf4ff",
          "font-size": 12,
          "font-weight": 750,
        },
        number.format(row.pointsAgainst),
      ),
    );
  });
}

function renderScatterChart() {
  const rows = state.summaries;
  const width = 560;
  const height = 410;
  const margin = { top: 28, right: 22, bottom: 48, left: 58 };
  clearSvg(elements.scatterChart, width, height, "Team points for versus points against");
  if (!rows.length) return;
  const maxX = Math.max(...rows.map((row) => row.pointsFor)) * 1.08;
  const maxY = Math.max(...rows.map((row) => row.pointsAgainst)) * 1.08;
  const minX = Math.min(...rows.map((row) => row.pointsFor)) * 0.92;
  const minY = Math.min(...rows.map((row) => row.pointsAgainst)) * 0.92;
  const x = (value) =>
    margin.left + ((value - minX) / Math.max(maxX - minX, 1)) * (width - margin.left - margin.right);
  const y = (value) =>
    height - margin.bottom - ((value - minY) / Math.max(maxY - minY, 1)) * (height - margin.top - margin.bottom);
  const medianPf = median(rows.map((row) => row.pointsFor));
  const medianPa = median(rows.map((row) => row.pointsAgainst));

  [0, 0.25, 0.5, 0.75, 1].forEach((tick) => {
    const px = margin.left + tick * (width - margin.left - margin.right);
    const py = height - margin.bottom - tick * (height - margin.top - margin.bottom);
    elements.scatterChart.append(
      svgElement("line", {
        x1: px,
        x2: px,
        y1: margin.top,
        y2: height - margin.bottom,
        stroke: "rgba(147,168,193,.14)",
      }),
      svgElement("line", {
        x1: margin.left,
        x2: width - margin.right,
        y1: py,
        y2: py,
        stroke: "rgba(147,168,193,.14)",
      }),
    );
  });
  elements.scatterChart.append(
    svgElement("line", {
      x1: x(medianPf),
      x2: x(medianPf),
      y1: margin.top,
      y2: height - margin.bottom,
      stroke: "#aa8cff",
      "stroke-dasharray": "5 5",
    }),
    svgElement("line", {
      x1: margin.left,
      x2: width - margin.right,
      y1: y(medianPa),
      y2: y(medianPa),
      stroke: "#aa8cff",
      "stroke-dasharray": "5 5",
    }),
    svgElement(
      "text",
      { x: width / 2, y: height - 9, fill: "#93a8c1", "font-size": 12, "text-anchor": "middle" },
      "Points for",
    ),
    svgElement(
      "text",
      { x: 14, y: height / 2, fill: "#93a8c1", "font-size": 12, "text-anchor": "middle", transform: `rotate(-90 14 ${height / 2})` },
      "Points against",
    ),
  );

  rows.forEach((row) => {
    const circle = svgElement("circle", {
      cx: x(row.pointsFor),
      cy: y(row.pointsAgainst),
      r: row.teamId === state.teamId ? 9 : 7,
      fill:
        row.pointsFor >= medianPf && row.pointsAgainst <= medianPa
          ? "#29c48a"
          : row.teamId === state.teamId
            ? "#f6b73c"
            : "#55a7ff",
      stroke: "#edf4ff",
      "stroke-width": row.teamId === state.teamId ? 2.5 : 1,
      cursor: "pointer",
    });
    circle.append(
      svgElement(
        "title",
        {},
        `${row.teamName}: PF ${number.format(row.pointsFor)}, PA ${number.format(row.pointsAgainst)}`,
      ),
    );
    circle.addEventListener("click", () => selectTeam(row.teamId));
    elements.scatterChart.append(
      circle,
      svgElement(
        "text",
        {
          x: x(row.pointsFor),
          y: y(row.pointsAgainst) - 12,
          fill: "#dce6f5",
          "font-size": 10,
          "font-weight": row.teamId === state.teamId ? 800 : 600,
          "text-anchor": "middle",
        },
        row.teamName.split(" ").slice(0, 2).join(" "),
      ),
    );
  });
}

function renderTrendChart(season) {
  const teamRows = getRowsInWindow(season)
    .filter((row) => numeric(row.team_id) === state.teamId)
    .sort((a, b) => numeric(a.matchup_period) - numeric(b.matchup_period));
  const rows = getRowsInWindow(season);
  const width = 640;
  const height = 360;
  const margin = { top: 30, right: 20, bottom: 42, left: 48 };
  clearSvg(elements.trendChart, width, height, "Selected team weekly points for and against");
  if (!teamRows.length) return;
  const averageByWeek = new Map();
  rows.forEach((row) => {
    const week = numeric(row.matchup_period);
    if (!averageByWeek.has(week)) averageByWeek.set(week, []);
    averageByWeek.get(week).push(numeric(row.points_for));
  });
  const weeklyAverage = teamRows.map((row) => {
    const values = averageByWeek.get(numeric(row.matchup_period)) || [];
    return values.reduce((total, value) => total + value, 0) / Math.max(values.length, 1);
  });
  const maxY = Math.max(
    100,
    ...teamRows.flatMap((row) => [numeric(row.points_for), numeric(row.points_against)]),
    ...weeklyAverage,
  ) * 1.12;
  const x = (index) =>
    margin.left + (index / Math.max(teamRows.length - 1, 1)) * (width - margin.left - margin.right);
  const y = (value) =>
    height - margin.bottom - (value / maxY) * (height - margin.top - margin.bottom);
  const line = (values, color, dash = "") => {
    const path = values.map((value, index) => `${index ? "L" : "M"} ${x(index)} ${y(value)}`).join(" ");
    elements.trendChart.append(
      svgElement("path", {
        d: path,
        fill: "none",
        stroke: color,
        "stroke-width": 3,
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        "stroke-dasharray": dash,
      }),
    );
  };

  [0, 0.25, 0.5, 0.75, 1].forEach((tick) => {
    const py = height - margin.bottom - tick * (height - margin.top - margin.bottom);
    elements.trendChart.append(
      svgElement("line", {
        x1: margin.left,
        x2: width - margin.right,
        y1: py,
        y2: py,
        stroke: "rgba(147,168,193,.14)",
      }),
      svgElement(
        "text",
        { x: margin.left - 9, y: py + 4, fill: "#93a8c1", "font-size": 11, "text-anchor": "end" },
        Math.round(maxY * tick),
      ),
    );
  });
  line(teamRows.map((row) => numeric(row.points_for)), "#29c48a");
  line(teamRows.map((row) => numeric(row.points_against)), "#f26b6b");
  line(weeklyAverage, "#aa8cff", "6 5");
  teamRows.forEach((row, index) => {
    elements.trendChart.append(
      svgElement("circle", {
        cx: x(index),
        cy: y(numeric(row.points_for)),
        r: 4.5,
        fill: "#29c48a",
      }),
      svgElement("circle", {
        cx: x(index),
        cy: y(numeric(row.points_against)),
        r: 4.5,
        fill: "#f26b6b",
      }),
      svgElement(
        "text",
        {
          x: x(index),
          y: height - 16,
          fill: "#93a8c1",
          "font-size": 11,
          "text-anchor": "middle",
        },
        `W${row.matchup_period}`,
      ),
    );
  });
}

function renderPlayers() {
  const selected = state.lineups.filter(
    (row) =>
      numeric(row.season) === state.season &&
      numeric(row.team_id) === state.teamId &&
      numeric(row.matchup_period) >= state.startWeek &&
      numeric(row.matchup_period) <= state.endWeek &&
      numeric(row.is_starter) === 1,
  );
  const players = new Map();
  selected.forEach((row) => {
    if (!players.has(row.player_id)) {
      players.set(row.player_id, {
        name: row.player_name,
        position: row.position,
        appearances: 0,
        points: 0,
        projected: 0,
      });
    }
    const player = players.get(row.player_id);
    player.appearances += 1;
    player.points += numeric(row.actual_points);
    player.projected += numeric(row.projected_points);
  });
  const rows = [...players.values()]
    .map((player) => ({
      ...player,
      points: round(player.points),
      projectionError: round(player.points - player.projected),
    }))
    .sort((a, b) => b.points - a.points)
    .slice(0, 10);
  elements.playerList.innerHTML = rows.length
    ? rows
        .map(
          (row) => `
            <div class="player-row">
              <div>
                <div class="player-row__name">${escapeHtml(row.name)}</div>
                <div class="player-row__meta">
                  ${escapeHtml(row.position)} · ${row.appearances} starts ·
                  <span class="${row.projectionError >= 0 ? "positive" : "negative"}">${signed(row.projectionError)} vs. projection</span>
                </div>
              </div>
              <div class="player-row__score">${number.format(row.points)}</div>
            </div>
          `,
        )
        .join("")
    : '<p class="panel-note">No completed starter rows in this window.</p>';
}

function renderMatchups(season) {
  const matchups = season.matchups
    .filter(
      (row) =>
        row.is_complete &&
        !row.is_bye &&
        inScope(row) &&
        numeric(row.matchup_period) >= state.startWeek &&
        numeric(row.matchup_period) <= state.endWeek,
    )
    .sort(
      (a, b) =>
        numeric(b.matchup_period) - numeric(a.matchup_period) ||
        numeric(a.matchup_id) - numeric(b.matchup_id),
    );
  elements.matchupList.innerHTML = matchups
    .map(
      (row) => `
        <article class="matchup-card">
          <div class="matchup-card__week">
            Week ${row.matchup_period} · ${row.phase === "regular" ? "Regular season" : escapeHtml(row.playoff_tier)}
          </div>
          <div class="matchup-team ${row.winner === "HOME" ? "matchup-team--winner" : ""}">
            <strong>${escapeHtml(row.home_team)}</strong>
            <strong>${number.format(numeric(row.home_points))}</strong>
          </div>
          <div class="matchup-team ${row.winner === "AWAY" ? "matchup-team--winner" : ""}">
            <strong>${escapeHtml(row.away_team)}</strong>
            <strong>${number.format(numeric(row.away_points))}</strong>
          </div>
          <div class="muted">Margin ${number.format(numeric(row.margin))}</div>
        </article>
      `,
    )
    .join("");
}

function selectTeam(teamId) {
  state.teamId = numeric(teamId);
  elements.team.value = String(state.teamId);
  renderDetail();
}

function renderDetail() {
  const season = getSeason();
  renderTrendChart(season);
  renderPlayers();
  renderScatterChart();
}

function normalizeWindow() {
  const season = getSeason();
  const weeks = getCompletedWeeks(season);
  const minWeek = weeks[0] || 1;
  const maxWeek = weeks.at(-1) || season.regularPeriodCount;
  state.startWeek = Math.max(minWeek, Math.min(numeric(state.startWeek), maxWeek));
  state.endWeek = Math.max(state.startWeek, Math.min(numeric(state.endWeek), maxWeek));
}

function render() {
  const season = getSeason();
  if (!season) return;
  normalizeWindow();
  if (!state.teamId || !season.teams.some((team) => numeric(team.team_id) === state.teamId)) {
    state.teamId = numeric(season.teams[0]?.team_id);
  }
  renderControls(season);
  const rows = getRowsInWindow(season);
  const seasonRows = season.teamWeeks.filter(
    (row) => row.is_complete && !row.is_bye && inScope(row),
  );
  state.summaries = computeSummaries(season, rows);
  renderAwards(rows, seasonRows, computeSummaries(season, seasonRows));
  renderKpis(season, rows);
  renderSummaryTable();
  renderBarChart();
  renderScatterChart();
  renderTrendChart(season);
  renderPlayers();
  renderMatchups(season);
}

function exportSummary() {
  const headers = [
    "season",
    "start_week",
    "end_week",
    "pf_rank",
    "pa_rank",
    "team",
    "owner",
    "wins",
    "losses",
    "ties",
    "points_for",
    "points_for_per_game",
    "points_against",
    "points_against_per_game",
    "point_differential",
    "expected_wins",
    "all_play_percentage",
    "luck_wins",
  ];
  const rows = state.summaries.map((row) => [
    state.season,
    state.startWeek,
    state.endWeek,
    row.pfRank,
    row.paRank,
    row.teamName,
    row.ownerName,
    row.wins,
    row.losses,
    row.ties,
    row.pointsFor,
    row.pfPerGame,
    row.pointsAgainst,
    row.paPerGame,
    row.differential,
    row.expectedWins,
    row.allPlayPercentage,
    row.luckWins,
  ]);
  const csvValue = [headers, ...rows]
    .map((values) =>
      values
        .map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`)
        .join(","),
    )
    .join("\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csvValue], { type: "text/csv;charset=utf-8" }));
  link.download = `mountaineer-y4-${state.season}-weeks-${state.startWeek}-${state.endWeek}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

async function init() {
  try {
    const [dashboardResponse, lineupsResponse, logosResponse] = await Promise.all([
      fetch("../data/processed/dashboard.json"),
      fetch("../data/processed/lineups.json"),
      fetch("../data/processed/team_logos.json"),
    ]);
    if (!dashboardResponse.ok || !lineupsResponse.ok || !logosResponse.ok) {
      throw new Error(
        `Dashboard data failed to load (${dashboardResponse.status}/${lineupsResponse.status}/${logosResponse.status}). Run the data scripts and serve with serve_dashboard.py.`,
      );
    }
    state.dashboard = await dashboardResponse.json();
    const lineups = await lineupsResponse.json();
    state.lineups = lineups.playerWeeks || [];
    state.logos = await logosResponse.json();
    const latestSeason = Math.max(...state.dashboard.seasons.map((item) => item.season));
    state.season = latestSeason;
    const season = getSeason();
    state.endWeek = season.completedRegularPeriod || getCompletedWeeks(season).at(-1) || 1;
    state.startWeek = Math.min(4, state.endWeek);
    state.teamId = numeric(
      season.teams.find((team) => team.team_name === "Mountaineer Mayhem")?.team_id ??
        season.teams[0]?.team_id,
    );
    elements.freshness.textContent = `Snapshot ${new Date(
      season.capturedAt || state.dashboard.generatedAt,
    ).toLocaleString()}`;
    render();
  } catch (error) {
    elements.error.hidden = false;
    elements.error.textContent = error instanceof Error ? error.message : String(error);
    console.error(error);
  }
}

elements.season.addEventListener("change", () => {
  state.season = numeric(elements.season.value);
  const season = getSeason();
  const weeks = getCompletedWeeks(season);
  state.startWeek = Math.min(4, weeks.at(-1) || 1);
  state.endWeek = weeks.at(-1) || 1;
  state.teamId = numeric(season.teams[0]?.team_id);
  render();
});
elements.scope.addEventListener("change", () => {
  state.scope = elements.scope.value;
  const season = getSeason();
  const weeks = getCompletedWeeks(season);
  state.startWeek = weeks[0] || 1;
  state.endWeek = weeks.at(-1) || 1;
  render();
});
elements.startWeek.addEventListener("change", () => {
  state.startWeek = numeric(elements.startWeek.value);
  render();
});
elements.endWeek.addEventListener("change", () => {
  state.endWeek = numeric(elements.endWeek.value);
  render();
});
elements.team.addEventListener("change", () => selectTeam(elements.team.value));
elements.exportButton.addEventListener("click", exportSummary);
elements.summaryBody.addEventListener("click", (event) => {
  const row = event.target.closest("[data-team-id]");
  if (row) selectTeam(row.dataset.teamId);
});
elements.summaryBody.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  const row = event.target.closest("[data-team-id]");
  if (row) {
    event.preventDefault();
    selectTeam(row.dataset.teamId);
  }
});

init();
