"use strict";

const state = {
  leagueCatalog: [],
  league: null,
  dashboard: null,
  lineups: [],
  management: { draftPicks: [], transactions: [], transactionItems: [] },
  logos: {},
  lifetime: null,
  lifetimeLogoTargets: new Map(),
  lifetimeOriginalToSynthetic: new Map(),
  lifetimeSyntheticToOriginal: new Map(),
  season: 2026,
  startWeek: 1,
  endWeek: 12,
  scope: "regular",
  teamId: null,
  summaries: [],
  lineupSummaries: new Map(),
  activeTab: "overview",
};

const elements = {
  league: document.querySelector("#league-select"),
  leagueEyebrow: document.querySelector("#league-eyebrow"),
  leagueName: document.querySelector("#league-name"),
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
  tradeLog: document.querySelector("#trade-log"),
  teamTradeSummary: document.querySelector("#team-trade-summary"),
  teamTradeLog: document.querySelector("#team-trade-log"),
  seasonAwards: document.querySelector("#season-awards"),
  weeklyAwards: document.querySelector("#weekly-awards"),
  error: document.querySelector("#error-message"),
  tabs: [...document.querySelectorAll("[data-tab-target]")],
  tabPanels: [...document.querySelectorAll("[data-tab-panel]")],
  teamProfile: document.querySelector("#team-profile"),
  teamMetrics: document.querySelector("#team-metrics"),
  lineupMetrics: document.querySelector("#lineup-metrics"),
  h2hHead: document.querySelector("#h2h-head"),
  h2hBody: document.querySelector("#h2h-body"),
  historyKpis: document.querySelector("#history-kpis"),
  historyBody: document.querySelector("#history-body"),
  seasonHistoryList: document.querySelector("#season-history-list"),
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
const CLOSE_LOSS_MARGIN = 10;
const BLOWOUT_LOSS_MARGIN = 25;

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

function clamp(value, min = 0, max = 100) {
  return Math.min(max, Math.max(min, value));
}

function average(values) {
  return values.length
    ? values.reduce((total, value) => total + value, 0) / values.length
    : 0;
}

function standardDeviation(values) {
  if (!values.length) return 0;
  const mean = average(values);
  return Math.sqrt(
    average(values.map((value) => (value - mean) ** 2)),
  );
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
  if (state.season === "lifetime") return state.lifetime;
  return state.dashboard.seasons.find(
    (season) => season.season === numeric(state.season),
  );
}

function buildLifetimeSeason() {
  state.lifetimeLogoTargets.clear();
  state.lifetimeSyntheticToOriginal.clear();
  const seasons = state.dashboard.seasons
    .slice()
    .sort((a, b) => a.season - b.season);
  const keyToSynthetic = new Map();
  const latestByKey = new Map();
  const syntheticTeams = [];
  const originalToSynthetic = new Map();

  seasons.forEach((season) => {
    season.teams.forEach((team) => {
      const franchiseKey =
        team.franchise_id ||
        team.owner_id ||
        `team-${team.team_id}`;
      if (!keyToSynthetic.has(franchiseKey)) {
        keyToSynthetic.set(franchiseKey, 1001 + keyToSynthetic.size);
      }
      const syntheticId = keyToSynthetic.get(franchiseKey);
      originalToSynthetic.set(
        `${season.season}-${team.team_id}`,
        syntheticId,
      );
      state.lifetimeSyntheticToOriginal.set(
        `${syntheticId}-${season.season}`,
        numeric(team.team_id),
      );
      latestByKey.set(franchiseKey, {
        team,
        season: season.season,
        syntheticId,
        originalTeamId: numeric(team.team_id),
      });
    });
  });

  [...latestByKey.entries()]
    .sort(([, a], [, b]) =>
      a.team.team_name.localeCompare(b.team.team_name),
    )
    .forEach(([franchiseKey, latest]) => {
      syntheticTeams.push({
        ...latest.team,
        team_id: latest.syntheticId,
        franchise_id: franchiseKey,
        original_team_id: latest.originalTeamId,
        latest_season: latest.season,
        season: "lifetime",
      });
      state.lifetimeLogoTargets.set(latest.syntheticId, {
        season: latest.season,
        teamId: latest.originalTeamId,
      });
    });

  const syntheticIdFor = (season, teamId) =>
    originalToSynthetic.get(`${season}-${teamId}`) || 0;
  const teamNameBySynthetic = new Map(
    syntheticTeams.map((team) => [team.team_id, team.team_name]),
  );
  const matchups = [];
  const teamWeeks = [];
  seasons.forEach((season) => {
    season.matchups.forEach((matchup) => {
      const homeId = syntheticIdFor(
        season.season,
        numeric(matchup.home_team_id),
      );
      const awayId = syntheticIdFor(
        season.season,
        numeric(matchup.away_team_id),
      );
      matchups.push({
        ...matchup,
        season: season.season,
        home_team_id: homeId,
        away_team_id: awayId,
        home_team: teamNameBySynthetic.get(homeId) || matchup.home_team,
        away_team: teamNameBySynthetic.get(awayId) || matchup.away_team,
        winner_team_id: syntheticIdFor(
          season.season,
          numeric(matchup.winner_team_id),
        ),
        original_home_team_id: numeric(matchup.home_team_id),
        original_away_team_id: numeric(matchup.away_team_id),
      });
    });
    season.teamWeeks.forEach((row) => {
      const teamId = syntheticIdFor(
        season.season,
        numeric(row.team_id),
      );
      const opponentId = syntheticIdFor(
        season.season,
        numeric(row.opponent_id),
      );
      teamWeeks.push({
        ...row,
        season: season.season,
        team_id: teamId,
        opponent_id: opponentId,
        team_name: teamNameBySynthetic.get(teamId) || row.team_name,
        opponent_name:
          teamNameBySynthetic.get(opponentId) || row.opponent_name,
        original_team_id: numeric(row.team_id),
        original_opponent_id: numeric(row.opponent_id),
      });
    });
  });

  state.lifetimeOriginalToSynthetic = originalToSynthetic;
  return {
    season: "lifetime",
    leagueName: `${state.dashboard.league.name} · Lifetime`,
    leagueId: state.dashboard.league.id,
    teamCount: syntheticTeams.length,
    regularPeriodCount: Math.max(
      ...seasons.map((season) => numeric(season.regularPeriodCount)),
    ),
    completedRegularPeriod: Math.max(
      ...seasons.map((season) => numeric(season.completedRegularPeriod)),
    ),
    latestScoringPeriod: Math.max(
      ...seasons.map((season) => numeric(season.latestScoringPeriod)),
    ),
    finalScoringPeriod: Math.max(
      ...seasons.map((season) => numeric(season.finalScoringPeriod)),
    ),
    capturedAt: seasons
      .map((season) => season.capturedAt)
      .filter(Boolean)
      .sort()
      .at(-1),
    settings: {},
    teams: syntheticTeams,
    matchups,
    teamWeeks,
  };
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
        scoreHistory: [],
        opponentScores: [],
        projectedPoints: 0,
        projectionDelta: 0,
        projectionAbsoluteError: 0,
        closeWins: 0,
        closeLosses: 0,
        closeLossMargin: 0,
        blowoutLosses: 0,
        blowoutLossMargin: 0,
      },
    ]),
  );
  const byWeek = new Map();
  rows.forEach((row) => {
    const summary = summaries.get(numeric(row.team_id));
    if (!summary) return;
    const score = numeric(row.points_for);
    const opponentScore = numeric(row.points_against);
    summary.games += 1;
    summary.pointsFor += score;
    summary.pointsAgainst += opponentScore;
    summary.scoreHistory.push(score);
    summary.opponentScores.push(opponentScore);
    summary.projectedPoints += numeric(row.projected_points);
    summary.projectionDelta += numeric(row.projection_difference);
    summary.projectionAbsoluteError += Math.abs(
      numeric(row.projection_difference),
    );
    if (row.result === "W") summary.wins += 1;
    else if (row.result === "L") summary.losses += 1;
    else if (row.result === "TIE") summary.ties += 1;
    const matchupMargin = Math.abs(score - opponentScore);
    if (matchupMargin <= CLOSE_LOSS_MARGIN) {
      if (row.result === "W") summary.closeWins += 1;
      else if (row.result === "L") {
        summary.closeLosses += 1;
        summary.closeLossMargin += matchupMargin;
      }
    }
    if (
      row.result === "L" &&
      opponentScore - score >= BLOWOUT_LOSS_MARGIN
    ) {
      summary.blowoutLosses += 1;
      summary.blowoutLossMargin += opponentScore - score;
    }
    const week = `${row.season}-${row.matchup_period}`;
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
    .map((summary) => {
      const pfPerGame = summary.pointsFor / summary.games;
      const paPerGame = summary.pointsAgainst / summary.games;
      const opponentAverage = average(summary.opponentScores);
      const volatility = standardDeviation(summary.scoreHistory);
      return {
        ...summary,
        pointsFor: round(summary.pointsFor),
        pointsAgainst: round(summary.pointsAgainst),
        pfPerGame: round(pfPerGame),
        paPerGame: round(paPerGame),
        differential: round(summary.pointsFor - summary.pointsAgainst),
        differentialPerGame: round(pfPerGame - paPerGame),
        expectedWins: round(summary.expectedWins),
        allPlayPercentage: round(
          (summary.expectedWins / summary.games) * 100,
        ),
        luckWins: round(
          summary.wins + summary.ties * 0.5 - summary.expectedWins,
        ),
        winPercentage: round(
          ((summary.wins + summary.ties * 0.5) / summary.games) * 100,
        ),
        floor: round(Math.min(...summary.scoreHistory)),
        ceiling: round(Math.max(...summary.scoreHistory)),
        volatility: round(volatility),
        consistency: round(
          clamp(100 - (pfPerGame ? (volatility / pfPerGame) * 100 : 100)),
        ),
        opponentAverage: round(opponentAverage),
        projectionDeltaPerGame: round(
          summary.projectionDelta / summary.games,
        ),
        projectionAccuracy: round(
          summary.projectedPoints
            ? clamp(
                100 -
                  (summary.projectionAbsoluteError /
                    summary.projectedPoints) *
                    100,
              )
            : 0,
        ),
        closeLossMargin: round(summary.closeLossMargin),
        blowoutLossMargin: round(summary.blowoutLossMargin),
      };
    });

  output.sort(
    (a, b) =>
      b.pointsFor - a.pointsFor || a.teamName.localeCompare(b.teamName),
  );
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
  const leagueAverage = average(output.map((row) => row.pfPerGame));
  const pfValues = output.map((row) => row.pfPerGame);
  const minPf = Math.min(...pfValues);
  const maxPf = Math.max(...pfValues);
  output.forEach((row) => {
    const relativePf =
      maxPf === minPf
        ? 50
        : ((row.pfPerGame - minPf) / (maxPf - minPf)) * 100;
    row.strengthOfSchedule = round(row.opponentAverage - leagueAverage);
    row.powerScore = round(
      row.allPlayPercentage * 0.45 +
        relativePf * 0.35 +
        row.winPercentage * 0.2,
    );
  });
  output
    .sort(
      (a, b) =>
        b.powerScore - a.powerScore || a.teamName.localeCompare(b.teamName),
    )
    .forEach((row, index) => {
      row.powerRank = index + 1;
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
    rows.map((row) => [
      `${row.season}-${row.matchup_period}-${row.team_id}`,
      row,
    ]),
  );
  const losers = [];
  const winners = [];
  const escapes = [];
  rows.forEach((row) => {
    const opponent = byKey.get(
      `${row.season}-${row.matchup_period}-${row.opponent_id}`,
    );
    if (!opponent || row.result === "PENDING" || row.result === "BYE") return;
    const common = {
      season: numeric(row.season),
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

  const weeklyPeriods = [
    ...new Map(
      rows.map((row) => [
        `${row.season}-${row.matchup_period}`,
        {
          season: numeric(row.season),
          week: numeric(row.matchup_period),
        },
      ]),
    ).values(),
  ].sort((a, b) => a.season - b.season || a.week - b.week);
  const weekly = weeklyPeriods.map(({ season, week }) => ({
      season,
      week,
      loser: losers
        .filter((entry) => entry.season === season && entry.week === week)
        .sort((a, b) => b.agonyScore - a.agonyScore)[0],
      winner: winners
        .filter((entry) => entry.season === season && entry.week === week)
        .sort((a, b) => b.triumphScore - a.triumphScore)[0],
      escape: escapes
        .filter((entry) => entry.season === season && entry.week === week)
        .sort((a, b) => b.projectionSwing - a.projectionSwing)[0],
    }));

  return {
    weekly,
    seasonLoser: aggregateAward(losers, "teamId", "agonyScore"),
    seasonWinner: aggregateAward(winners, "teamId", "triumphScore"),
    seasonEscape: aggregateAward(escapes, "teamId", "projectionSwing"),
  };
}

function managementSyntheticId(season, originalTeamId) {
  return state.season === "lifetime"
    ? state.lifetimeOriginalToSynthetic.get(
        `${season}-${numeric(originalTeamId)}`,
      ) || 0
    : numeric(originalTeamId);
}

function managementTeamName(teamId) {
  return (
    getSeason().teams.find(
      (team) => numeric(team.team_id) === numeric(teamId),
    )?.team_name || `Team ${teamId}`
  );
}

function completedTradeEvents() {
  const itemIndex = new Map();
  state.management.transactionItems.forEach((item) => {
    if (!itemIndex.has(item.transaction_id)) {
      itemIndex.set(item.transaction_id, []);
    }
    itemIndex.get(item.transaction_id).push(item);
  });
  return state.management.transactions
    .filter(
      (transaction) =>
        transaction.type === "TRADE_ACCEPT" &&
        transaction.status === "EXECUTED" &&
        (itemIndex.get(transaction.transaction_id) || []).some(
          (item) => item.type === "TRADE",
        ),
    )
    .sort(
      (a, b) =>
        Date.parse(a.processed_at || "") -
          Date.parse(b.processed_at || "") ||
        numeric(a.scoring_period) - numeric(b.scoring_period),
    )
    .map((transaction) => ({
      transaction,
      items: (itemIndex.get(transaction.transaction_id) || []).filter(
        (item) => item.type === "TRADE",
      ),
    }));
}

function postTradeProduction(event, item, allEvents) {
  const currentTime = Date.parse(event.transaction.processed_at || "");
  const nextOutgoing = allEvents
    .filter((candidate) => {
      if (
        candidate.transaction.transaction_id ===
          event.transaction.transaction_id ||
        numeric(candidate.transaction.season) !==
          numeric(event.transaction.season)
      ) {
        return false;
      }
      const candidateTime = Date.parse(
        candidate.transaction.processed_at || "",
      );
      return (
        Number.isFinite(currentTime) &&
        Number.isFinite(candidateTime) &&
        candidateTime > currentTime &&
        candidate.items.some(
          (candidateItem) =>
            numeric(candidateItem.player_id) === numeric(item.player_id) &&
            numeric(candidateItem.from_team_id) ===
              numeric(item.to_team_id),
        )
      );
    })
    .sort(
      (a, b) =>
        Date.parse(a.transaction.processed_at || "") -
        Date.parse(b.transaction.processed_at || ""),
    )[0];
  const endPeriod = nextOutgoing
    ? numeric(nextOutgoing.transaction.scoring_period)
    : Number.POSITIVE_INFINITY;
  const playerRows = new Map(
    state.lineups
      .filter(
        (playerWeek) =>
          numeric(playerWeek.season) ===
            numeric(event.transaction.season) &&
          numeric(playerWeek.team_id) ===
            numeric(item.to_team_id) &&
          numeric(playerWeek.player_id) ===
            numeric(item.player_id),
      )
      .map((playerWeek) => [
        numeric(playerWeek.scoring_period),
        playerWeek,
      ]),
  );
  const qualifying = [];
  for (
    let period = numeric(event.transaction.scoring_period);
    period < endPeriod;
    period += 1
  ) {
    const playerWeek = playerRows.get(period);
    if (!playerWeek) break;
    qualifying.push(playerWeek);
  }
  const points = round(
    qualifying.reduce(
      (total, playerWeek) =>
        total + numeric(playerWeek.actual_points),
      0,
    ),
  );
  const starterRows = qualifying.filter(
    (playerWeek) => numeric(playerWeek.is_starter) === 1,
  );
  const starterPoints = round(
    starterRows.reduce(
      (total, playerWeek) =>
        total + numeric(playerWeek.actual_points),
      0,
    ),
  );
  return {
    points,
    starterPoints,
    benchPoints: round(points - starterPoints),
    starts: starterRows.length,
    rosterWeeks: qualifying.length,
  };
}

function computeCompletedTradeRows({ respectWindow = true } = {}) {
  const allEvents = completedTradeEvents();
  const transactions = allEvents.filter(
    ({ transaction }) =>
      (!respectWindow ||
        (numeric(transaction.scoring_period) >= state.startWeek &&
          numeric(transaction.scoring_period) <= state.endWeek)) &&
      (state.season === "lifetime" ||
        numeric(transaction.season) === numeric(state.season)),
  );
  const rows = transactions
    .map((event) => {
      const { transaction, items } = event;
      if (!items.length) return null;
      const teamIds = [
        ...new Set(
          items.flatMap((item) => [
            numeric(item.from_team_id),
            numeric(item.to_team_id),
          ]),
        ),
      ];
      if (teamIds.length !== 2) return null;
      const teamPoints = new Map(
        teamIds.map((teamId) => [
          teamId,
          { receivedPoints: 0, sentPoints: 0 },
        ]),
      );
      const enrichedItems = items.map((item) => {
        const production = postTradeProduction(
          event,
          item,
          allEvents,
        );
        teamPoints.get(numeric(item.to_team_id)).receivedPoints = round(
          teamPoints.get(numeric(item.to_team_id)).receivedPoints +
            production.points,
        );
        teamPoints.get(numeric(item.from_team_id)).sentPoints = round(
          teamPoints.get(numeric(item.from_team_id)).sentPoints +
            production.points,
        );
        return {
          ...item,
          fromTeamId: numeric(item.from_team_id),
          toTeamId: numeric(item.to_team_id),
          ...production,
        };
      });
      return {
        id: transaction.transaction_id,
        season: numeric(transaction.season),
        scoringPeriod: numeric(transaction.scoring_period),
        processDate: transaction.processed_at,
        teams: teamIds.map((originalTeamId) => ({
          originalTeamId,
          syntheticTeamId: managementSyntheticId(
            transaction.season,
            originalTeamId,
          ),
          name: managementTeamName(
            managementSyntheticId(transaction.season, originalTeamId),
          ),
          receives: enrichedItems.filter(
            (item) => item.toTeamId === originalTeamId,
          ),
          sends: enrichedItems.filter(
            (item) => item.fromTeamId === originalTeamId,
          ),
          receivedPoints:
            teamPoints.get(originalTeamId).receivedPoints,
          sentPoints: teamPoints.get(originalTeamId).sentPoints,
          netPoints: round(
            teamPoints.get(originalTeamId).receivedPoints -
              teamPoints.get(originalTeamId).sentPoints,
          ),
        })),
      };
    })
    .filter(Boolean)
    .sort(
      (a, b) =>
        b.season - a.season || b.scoringPeriod - a.scoringPeriod,
    );
  return rows;
}

function computeManagementAwards(seasonRows) {
  const selectedLineupKeys = new Set(
    seasonRows.map(
      (row) =>
        `${row.season}-${row.matchup_period}-${numeric(
          row.original_team_id ?? row.team_id,
        )}`,
    ),
  );
  const draftedKeys = new Map();
  const draftGroups = new Map();
  state.management.draftPicks.forEach((pick) => {
    const season = numeric(pick.season);
    const originalTeamId = numeric(pick.team_id);
    if (
      state.season !== "lifetime" &&
      season !== numeric(state.season)
    ) {
      return;
    }
    const teamId = managementSyntheticId(season, originalTeamId);
    const key = `${season}-${originalTeamId}-${pick.player_id}`;
    draftedKeys.set(key, {
      teamId,
      teamName: managementTeamName(teamId),
      season,
      playerId: numeric(pick.player_id),
      playerName: pick.player_name,
      round: numeric(pick.round),
      overallPick: numeric(pick.overall_pick),
      points: 0,
      starts: 0,
    });
    if (!draftGroups.has(teamId)) {
      draftGroups.set(teamId, {
        teamId,
        teamName: managementTeamName(teamId),
        points: 0,
        picks: 0,
        starts: 0,
        topPlayer: "",
        topPlayerPoints: 0,
      });
    }
    draftGroups.get(teamId).picks += 1;
  });

  state.lineups.forEach((row) => {
    if (
      numeric(row.is_starter) !== 1 ||
      !selectedLineupKeys.has(
        `${row.season}-${row.matchup_period}-${row.team_id}`,
      )
    ) {
      return;
    }
    const key = `${row.season}-${row.team_id}-${row.player_id}`;
    const drafted = draftedKeys.get(key);
    if (!drafted) return;
    drafted.points += numeric(row.actual_points);
    drafted.starts += 1;
  });
  draftedKeys.forEach((player) => {
    const group = draftGroups.get(player.teamId);
    if (!group) return;
    group.points += player.points;
    group.starts += player.starts;
    if (player.points > group.topPlayerPoints) {
      group.topPlayerPoints = round(player.points);
      group.topPlayer = player.playerName;
    }
  });
  const rankedDrafters = [...draftGroups.values()]
    .map((group) => ({
      ...group,
      points: round(group.points),
      pointsPerPick: round(group.points / Math.max(group.picks, 1)),
    }))
    .filter((group) => group.picks);
  const drafting = [...rankedDrafters].sort(
    (a, b) =>
      b.pointsPerPick - a.pointsPerPick ||
      b.points - a.points ||
      a.teamName.localeCompare(b.teamName),
  )[0];
  const draftDayDelusion = [...rankedDrafters].sort(
    (a, b) =>
      a.pointsPerPick - b.pointsPerPick ||
      a.points - b.points ||
      a.teamName.localeCompare(b.teamName),
  )[0];

  const lineupRows = [...computeLineupSummaries(seasonRows).values()];
  const namedLineupRows = lineupRows.map((row) => ({
    ...row,
    teamName: managementTeamName(row.teamId),
  }));
  const lineupSavant = lineupRows
    .filter((row) => row.weekCount)
    .map((row) => ({
      ...row,
      teamName: managementTeamName(row.teamId),
    }))
    .sort(
      (a, b) =>
        b.startEfficiency - a.startEfficiency ||
        b.starterActual - a.starterActual,
    )[0];
  const benchFurniture = namedLineupRows
    .filter((row) => row.weekCount && row.benchActual > 0)
    .sort(
      (a, b) =>
        b.benchActual - a.benchActual ||
        a.startEfficiency - b.startEfficiency,
    )[0];

  const transactionKey = (row) =>
    `${numeric(row.season)}-${row.transaction_id}`;
  const acquisitionItemsByTransaction = new Map();
  state.management.transactionItems.forEach((item) => {
    const key = transactionKey(item);
    if (!acquisitionItemsByTransaction.has(key)) {
      acquisitionItemsByTransaction.set(key, []);
    }
    acquisitionItemsByTransaction.get(key).push(item);
  });
  const acquisitionTransactions = state.management.transactions
    .filter(
      (transaction) =>
        transaction.status === "EXECUTED" &&
        transaction.type !== "TRADE_ACCEPT" &&
        transaction.type !== "DRAFT" &&
        (state.season === "lifetime" ||
          numeric(transaction.season) === numeric(state.season)),
    )
    .sort(
      (a, b) =>
        Date.parse(a.processed_at || "") -
          Date.parse(b.processed_at || "") ||
        numeric(a.season) - numeric(b.season) ||
        numeric(a.scoring_period) - numeric(b.scoring_period),
    );
  const acquisitionTransactionById = new Map(
    acquisitionTransactions.map((transaction, index) => [
      transactionKey(transaction),
      { index, transaction },
    ]),
  );
  const acquired = new Map();
  state.management.transactionItems.forEach((item) => {
    if (item.type !== "ADD") return;
    const key = transactionKey(item);
    const acquisitionEvent = acquisitionTransactionById.get(key);
    if (!acquisitionEvent) return;
    const { index, transaction } = acquisitionEvent;
    const season = numeric(transaction.season);
    const scoringPeriod = numeric(transaction.scoring_period);
    const destinationTeam = numeric(item.to_team_id);
    const teamId = managementSyntheticId(season, destinationTeam);
    if (!teamId) return;
    if (
      !selectedLineupKeys.has(
        `${season}-${scoringPeriod}-${destinationTeam}`,
      )
    ) {
      return;
    }
    const nextDeparture = acquisitionTransactions
      .slice(index + 1)
      .find(
        (candidate) =>
          numeric(candidate.season) === season &&
          (
            acquisitionItemsByTransaction.get(
              transactionKey(candidate),
            ) || []
          ).some(
            (candidateItem) =>
              (candidateItem.type === "DROP" ||
                candidateItem.type === "TRADE") &&
              numeric(candidateItem.from_team_id) ===
                destinationTeam &&
              numeric(candidateItem.player_id) ===
                numeric(item.player_id),
          ),
      );
    const endPeriod = nextDeparture
      ? numeric(nextDeparture.scoring_period)
      : Number.POSITIVE_INFINITY;
    const qualifying = state.lineups.filter(
      (playerWeek) =>
        numeric(playerWeek.season) === season &&
        numeric(playerWeek.team_id) === destinationTeam &&
        numeric(playerWeek.player_id) === numeric(item.player_id) &&
        numeric(playerWeek.scoring_period) >= scoringPeriod &&
        numeric(playerWeek.scoring_period) < endPeriod &&
        selectedLineupKeys.has(
          `${season}-${numeric(
            playerWeek.scoring_period,
          )}-${destinationTeam}`,
        ) &&
        numeric(playerWeek.is_starter) === 1,
    );
    const points = qualifying.reduce(
      (total, playerWeek) =>
        total + numeric(playerWeek.actual_points),
      0,
    );
    if (!acquired.has(teamId)) {
      acquired.set(teamId, {
        teamId,
        teamName: managementTeamName(teamId),
        points: 0,
        players: 0,
        additions: 0,
        productiveAdds: 0,
        unproductiveAdds: 0,
      });
    }
    const summary = acquired.get(teamId);
    summary.points += points;
    summary.additions += 1;
    if (qualifying.length) {
      summary.players += 1;
      summary.productiveAdds += 1;
    } else {
      summary.unproductiveAdds += 1;
    }
  });
  const rankedAcquisitions = [...acquired.values()].map((row) => ({
    ...row,
    points: round(row.points),
    pointsPerAddition: round(
      row.points / Math.max(row.additions, 1),
    ),
  }));
  const waiverWizard = rankedAcquisitions
    .filter((row) => row.productiveAdds)
    .map((row) => ({
      ...row,
    }))
    .sort(
      (a, b) =>
        b.points - a.points || a.teamName.localeCompare(b.teamName),
    )[0];
  const waiverWireLandlord = rankedAcquisitions
    .filter((row) => row.unproductiveAdds)
    .sort(
      (a, b) =>
        b.unproductiveAdds - a.unproductiveAdds ||
        a.pointsPerAddition - b.pointsPerAddition ||
        b.additions - a.additions ||
        a.teamName.localeCompare(b.teamName),
    )[0];

  return {
    bestDrafter: drafting,
    draftDayDelusion,
    lineupSavant,
    benchFurniture,
    waiverWizard,
    waiverWireLandlord,
  };
}

function computeRoastAwards(seasonSummaries, managementAwards) {
  const projectionCatfish = seasonSummaries
    .filter(
      (summary) =>
        summary.projectedPoints > 0 &&
        summary.projectionDeltaPerGame < 0,
    )
    .sort(
      (a, b) =>
        a.projectionDeltaPerGame - b.projectionDeltaPerGame ||
        a.projectionAccuracy - b.projectionAccuracy,
    )[0];
  const communityDoormat = seasonSummaries
    .filter((summary) => summary.blowoutLosses > 0)
    .sort(
      (a, b) =>
        b.blowoutLosses - a.blowoutLosses ||
        b.blowoutLossMargin - a.blowoutLossMargin ||
        a.winPercentage - b.winPercentage,
    )[0];
  const almostFamous = seasonSummaries
    .filter((summary) => summary.closeLosses > 0)
    .sort(
      (a, b) =>
        b.closeLosses - a.closeLosses ||
        a.closeLossMargin - b.closeLossMargin ||
        a.winPercentage - b.winPercentage,
    )[0];
  const topHalfPfRank = Math.ceil(seasonSummaries.length / 2);
  const allHypeNoHardware = seasonSummaries
    .filter(
      (summary) =>
        summary.winPercentage < 50 &&
        summary.pfRank <= topHalfPfRank,
    )
    .sort(
      (a, b) =>
        b.pfPerGame - a.pfPerGame ||
        b.allPlayPercentage - a.allPlayPercentage ||
        a.winPercentage - b.winPercentage,
    )[0];
  return {
    benchFurniture: managementAwards.benchFurniture,
    projectionCatfish,
    communityDoormat,
    almostFamous,
    allHypeNoHardware,
    draftDayDelusion: managementAwards.draftDayDelusion,
    waiverWireLandlord: managementAwards.waiverWireLandlord,
  };
}

function tradeCardMarkup(trade, focusTeamId = null) {
  const renderSide = (side) => {
    const focused = numeric(side.syntheticTeamId) === numeric(focusTeamId);
    const listItems = (items, outgoing) =>
      items
        .map(
          (item) => `
            <li>
              ${escapeHtml(item.player_name)}
              <span class="${item.points > 0 ? (outgoing ? "negative" : "positive") : "muted"}">
                · ${number.format(item.points)} roster PF
                <span class="muted">(${number.format(item.starterPoints)} starter + ${number.format(item.benchPoints)} bench)</span>
              </span>
            </li>
          `,
        )
        .join("") || '<li class="muted">None</li>';
    return `
      <div class="trade-side ${focused ? "trade-side--focus" : ""}">
        ${avatar(
          side.originalTeamId,
          side.name,
          true,
          trade.season,
        )}
        <strong>${escapeHtml(side.name)}</strong>
        <ul>
          <li><strong>Received</strong></li>
          ${listItems(side.receives, false)}
          <li><strong>Sent away</strong></li>
          ${listItems(side.sends, true)}
        </ul>
        <span class="trade-side__points">
          ${number.format(side.receivedPoints)} received PF
          − ${number.format(side.sentPoints)} sent PF
        </span>
        <span class="trade-side__net ${
          side.netPoints >= 0
            ? "trade-side__net--positive"
            : "trade-side__net--negative"
        }">${signed(side.netPoints)} net</span>
      </div>
    `;
  };
  const [left, right] = trade.teams;
  const date = trade.processDate
    ? new Date(trade.processDate).toLocaleDateString()
    : "Processed date unavailable";
  return `
    <article class="trade-card">
      <div class="trade-card__meta">
        <span>${trade.season} · Week ${trade.scoringPeriod}</span>
        <span>${escapeHtml(date)}</span>
      </div>
      <div class="trade-card__sides">
        ${renderSide(left)}
        <span class="trade-arrow" aria-label="traded with">⇄</span>
        ${renderSide(right)}
      </div>
    </article>
  `;
}

function selectedTeamTrades() {
  return computeCompletedTradeRows()
    .map((trade) => ({
      trade,
      side: trade.teams.find(
        (side) =>
          numeric(side.syntheticTeamId) === numeric(state.teamId),
      ),
    }))
    .filter((entry) => entry.side);
}

function summarizeSelectedTeamTrades() {
  const trades = selectedTeamTrades();
  const summary = {
    trades: trades.length,
    wins: 0,
    losses: 0,
    neutral: 0,
    receivedPoints: 0,
    sentPoints: 0,
    netPoints: 0,
    playersReceived: 0,
    playersSent: 0,
  };
  trades.forEach(({ side }) => {
    summary.receivedPoints = round(
      summary.receivedPoints + side.receivedPoints,
    );
    summary.sentPoints = round(summary.sentPoints + side.sentPoints);
    summary.netPoints = round(summary.netPoints + side.netPoints);
    summary.playersReceived += side.receives.length;
    summary.playersSent += side.sends.length;
    if (side.netPoints > 0) summary.wins += 1;
    else if (side.netPoints < 0) summary.losses += 1;
    else summary.neutral += 1;
  });
  return { ...summary, rows: trades.map((entry) => entry.trade) };
}

function renderTradeLog() {
  const rows = computeCompletedTradeRows();
  elements.tradeLog.innerHTML = rows.length
    ? rows.map((trade) => tradeCardMarkup(trade)).join("")
    : '<p class="panel-note">No processor-confirmed completed trades are present for this window.</p>';
}

function renderTeamTradeAnalytics() {
  const summary = summarizeSelectedTeamTrades();
  const stats = [
    ["Trade net PF", signed(summary.netPoints)],
    ["Received PF", `+${number.format(summary.receivedPoints)}`],
    ["Sent PF", `-${number.format(summary.sentPoints)}`],
    [
      "Trade record",
      `${summary.wins}-${summary.losses}-${summary.neutral}`,
    ],
    [
      "Deals / players",
      `${summary.trades} / ${summary.playersReceived} in`,
    ],
  ];
  elements.teamTradeSummary.innerHTML = stats
    .map(
      ([label, value]) => `
        <article class="team-trade-stat">
          <span>${escapeHtml(label)}</span>
          <strong class="${
            label === "Trade net PF" && summary.netPoints >= 0
              ? "positive"
              : label === "Trade net PF"
                ? "negative"
                : ""
          }">${escapeHtml(value)}</strong>
        </article>
      `,
    )
    .join("");
  elements.teamTradeLog.innerHTML = summary.rows.length
    ? summary.rows
        .map((trade) => tradeCardMarkup(trade, state.teamId))
        .join("")
    : '<p class="panel-note">No completed trades for this team in the selected window.</p>';
  return summary;
}

function computeLineupSummaries(rows) {
  const selectedTeams = new Map(
    rows.map(
      (row) => [
        `${row.season}-${row.matchup_period}-${numeric(
          row.original_team_id ?? row.team_id,
        )}`,
        numeric(row.team_id),
      ],
    ),
  );
  const summaries = new Map();
  state.lineups.forEach((row) => {
    const key = `${row.season}-${row.matchup_period}-${row.team_id}`;
    if (!selectedTeams.has(key)) return;
    const teamId = selectedTeams.get(key);
    if (!summaries.has(teamId)) {
      summaries.set(teamId, {
        teamId,
        weeks: new Set(),
        starterActual: 0,
        starterProjected: 0,
        benchActual: 0,
        benchProjected: 0,
        starterEntries: 0,
        benchEntries: 0,
      });
    }
    const summary = summaries.get(teamId);
    summary.weeks.add(`${row.season}-${row.matchup_period}`);
    if (numeric(row.is_starter) === 1) {
      summary.starterActual += numeric(row.actual_points);
      summary.starterProjected += numeric(row.projected_points);
      summary.starterEntries += 1;
    } else if (numeric(row.lineup_slot_id) !== 21) {
      summary.benchActual += numeric(row.actual_points);
      summary.benchProjected += numeric(row.projected_points);
      summary.benchEntries += 1;
    }
  });
  summaries.forEach((summary) => {
    const weekCount = Math.max(summary.weeks.size, 1);
    const totalAvailable = summary.starterActual + summary.benchActual;
    summary.weekCount = weekCount;
    summary.starterActual = round(summary.starterActual);
    summary.starterProjected = round(summary.starterProjected);
    summary.benchActual = round(summary.benchActual);
    summary.benchProjected = round(summary.benchProjected);
    summary.totalAvailable = round(totalAvailable);
    summary.startEfficiency = round(
      totalAvailable ? (summary.starterActual / totalAvailable) * 100 : 0,
    );
    summary.projectionAccuracy = round(
      summary.starterProjected
        ? clamp(
            100 -
              (Math.abs(
                summary.starterActual - summary.starterProjected,
              ) /
                summary.starterProjected) *
                100,
          )
        : 0,
    );
    summary.benchPointsPerWeek = round(summary.benchActual / weekCount);
    summary.starterPointsPerWeek = round(summary.starterActual / weekCount);
  });
  return summaries;
}

function computeHistory() {
  const franchises = new Map();
  const seasonCards = [];
  let totalTeamWeeks = 0;
  let totalPoints = 0;
  let highestScore = null;

  state.dashboard.seasons.forEach((season) => {
    const completedRows = season.teamWeeks.filter(
      (row) => row.is_complete && !row.is_bye,
    );
    const regularRows = completedRows.filter(
      (row) => row.phase === "regular",
    );
    const scoringRows = regularRows.length ? regularRows : completedRows;
    const summaries = computeSummaries(season, scoringRows);
    const pfLeader = summaries
      .slice()
      .sort((a, b) => b.pointsFor - a.pointsFor)[0];
    const seasonHigh = scoringRows
      .slice()
      .sort((a, b) => numeric(b.points_for) - numeric(a.points_for))[0];
    const playoffRows = season.matchups
      .filter(
        (matchup) =>
          matchup.is_complete &&
          matchup.playoff_tier === "WINNERS_BRACKET",
      )
      .sort(
        (a, b) =>
          numeric(b.matchup_period) - numeric(a.matchup_period),
      );
    const champion = playoffRows[0]
      ? season.teams.find(
          (team) =>
            numeric(team.team_id) ===
            numeric(playoffRows[0].winner_team_id),
        )
      : null;

    seasonCards.push({
      season: season.season,
      leagueName: season.leagueName,
      completedPeriods: getCompletedWeeksForSeason(season, "regular").length,
      pfLeader: pfLeader?.teamName || "—",
      pfTotal: pfLeader?.pointsFor || 0,
      highScoreTeam: seasonHigh?.team_name || "—",
      highScore: numeric(seasonHigh?.points_for),
      champion: champion?.team_name || "In progress",
      averageScore: average(
        scoringRows.map((row) => numeric(row.points_for)),
      ),
    });

    completedRows.forEach((row) => {
      totalTeamWeeks += 1;
      totalPoints += numeric(row.points_for);
      if (
        !highestScore ||
        numeric(row.points_for) > numeric(highestScore.points_for)
      ) {
        highestScore = row;
      }
      const originalTeamId = numeric(row.team_id);
      const seasonTeam = season.teams.find(
        (team) => numeric(team.team_id) === originalTeamId,
      );
      const franchiseKey =
        row.franchise_id ||
        seasonTeam?.franchise_id ||
        seasonTeam?.owner_id ||
        `team-${originalTeamId}`;
      if (!franchises.has(franchiseKey)) {
        franchises.set(franchiseKey, {
          franchiseKey,
          teamId:
            state.lifetimeOriginalToSynthetic.get(
              `${season.season}-${originalTeamId}`,
            ) || 0,
          teamName: "",
          latestSeason: 0,
          seasons: new Set(),
          games: 0,
          wins: 0,
          losses: 0,
          ties: 0,
          pointsFor: 0,
          pointsAgainst: 0,
          bestWeek: 0,
          bestWeekSeason: 0,
          bestWeekNumber: 0,
        });
      }
      const franchise = franchises.get(franchiseKey);
      franchise.teamId =
        state.lifetimeOriginalToSynthetic.get(
          `${season.season}-${originalTeamId}`,
        ) || franchise.teamId;
      franchise.teamName = row.team_name || franchise.teamName;
      franchise.latestSeason = Math.max(
        franchise.latestSeason,
        season.season,
      );
      franchise.seasons.add(season.season);
      franchise.games += 1;
      franchise.pointsFor += numeric(row.points_for);
      franchise.pointsAgainst += numeric(row.points_against);
      if (row.result === "W") franchise.wins += 1;
      else if (row.result === "L") franchise.losses += 1;
      else if (row.result === "TIE") franchise.ties += 1;
      if (numeric(row.points_for) > franchise.bestWeek) {
        franchise.bestWeek = numeric(row.points_for);
        franchise.bestWeekSeason = season.season;
        franchise.bestWeekNumber = numeric(row.matchup_period);
      }
    });
  });

  const franchiseRows = [...franchises.values()]
    .map((row) => ({
      ...row,
      seasons: row.seasons.size,
      pointsFor: round(row.pointsFor),
      pointsAgainst: round(row.pointsAgainst),
      pfPerGame: round(row.pointsFor / Math.max(row.games, 1)),
      winPercentage: round(
        ((row.wins + row.ties * 0.5) / Math.max(row.games, 1)) * 100,
      ),
      bestWeek: round(row.bestWeek),
    }))
    .sort(
      (a, b) =>
        b.pointsFor - a.pointsFor || a.teamName.localeCompare(b.teamName),
    );
  return {
    franchiseRows,
    seasonCards: seasonCards.sort((a, b) => b.season - a.season),
    highestScore,
    totalTeamWeeks,
    averageScore: totalTeamWeeks ? round(totalPoints / totalTeamWeeks) : 0,
    totalMatchups: Math.round(totalTeamWeeks / 2),
  };
}

function getCompletedWeeksForSeason(season, scope = "all") {
  return [
    ...new Set(
      season.matchups
        .filter(
          (row) =>
            row.is_complete &&
            !row.is_bye &&
            (scope === "all" || row.phase === scope),
        )
        .map((row) => numeric(row.matchup_period)),
    ),
  ];
}

function getTeamName(season, teamId) {
  return (
    season.teams.find((team) => numeric(team.team_id) === numeric(teamId))
      ?.team_name || `Team ${teamId}`
  );
}

function logoPath(teamId, season = state.season) {
  const lifetimeTarget =
    season === "lifetime"
      ? state.lifetimeLogoTargets.get(numeric(teamId))
      : null;
  if (lifetimeTarget) {
    return (
      state.logos.logos?.[
        `${lifetimeTarget.season}-${lifetimeTarget.teamId}`
      ] || ""
    );
  }
  if (state.logos.logos?.[`${season}-${teamId}`]) {
    return state.logos.logos[`${season}-${teamId}`];
  }
  return (
    state.dashboard.seasons
      .map((item) => item.season)
      .sort((a, b) => b - a)
      .map((year) => state.logos.logos?.[`${year}-${teamId}`])
      .find(Boolean) || ""
  );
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

function avatar(teamId, teamName, small = false, season = state.season) {
  const path = logoPath(teamId, season);
  if (!path) {
    return `<span class="${small ? "award-avatar--small" : "award-avatar"} avatar-fallback">${escapeHtml(initials(teamName))}</span>`;
  }
  return `<img class="${small ? "award-avatar--small" : "award-avatar"}" src="${escapeHtml(path)}" alt="${escapeHtml(teamName)} profile image" loading="lazy">`;
}

function stableJokeIndex(entry, length, salt = 0) {
  const seed = [
    entry.season || state.season,
    entry.week || entry.matchup_period || "season",
    entry.teamId || entry.team_id,
    round(entry.agonyScore || 0),
    round(entry.lossMargin || 0),
    round(entry.projectionUnderperformance || 0),
    round(entry.opponentOverperformance || 0),
    salt,
  ].join("|");
  let hash = 2166136261;
  for (const character of seed) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % length;
}

function funnyLoserTitle(entry) {
  const team = String(entry.teamName || "This lineup");
  const marginJokes = [
    () => `The scoreboard kicked ${team}'s ass and charged it a bag fee`,
    () => `${team} talked big-game shit, then scored like a broken toaster`,
    () => `${team} brought a lawn chair to an ass-kicking`,
    () => `${team} got curb-stomped by the math and still asked for analytics`,
    () => `${team} ordered a beatdown and forgot to request a fucking receipt`,
    () => `${team} showed up, talked trash, and got its teeth kicked in by the box score`,
  ];
  const projectionJokes = [
    () => `${team}'s projection was bullshit; the actual lineup was worse`,
    () => `${team} got catfished by its own roster and still paid for dinner`,
    () => `ESPN promised a banger; ${team} delivered a limp-dick box score`,
    () => `${team} read the forecast, ignored the storm, and drowned in dumbass decisions`,
    () => `Projection: points. Reality: ${team} took a shit on the spreadsheet`,
    () => `The model bought tickets; ${team} pissed itself before kickoff`,
  ];
  const opponentJokes = [
    () => `The opponent beat ${team} so badly the box score needs a fucking warning label`,
    () => `${team} spent all week talking shit; the opponent arrived with receipts and a shovel`,
    () => `The other roster brought a flamethrower; ${team} brought its ass and a lawn chair`,
    () => `${team} was the opponent's favorite chew toy and somehow paid for the privilege`,
    () => `The matchup treated ${team} like a doormat, then pissed on the shoes`,
    () => `The opponent chose violence; ${team} chose to fuck around and find out`,
  ];
  const seasonalJokes = [
    () => `${team} turned a whole season into a slow-motion shitshow`,
    () => `${team} kept trusting the process while the process called it a dumbass`,
    () => `${team} didn't have a season; it hosted a public fucking disaster`,
    () =>
      `An entire year of ${team}, and the league still asks, "what the fuck happened?"`,
    () => `${team} is the reason every fantasy season needs a mop and an apology`,
  ];
  const isSeasonal = numeric(entry.count) > 1;
  if (isSeasonal) {
    return seasonalJokes[
      stableJokeIndex(entry, seasonalJokes.length, "season")
    ]();
  }
  const dominant = {
    value: numeric(entry.lossMargin),
    pool: marginJokes,
    salt: "margin",
  };
  if (numeric(entry.projectionUnderperformance) > dominant.value) {
    dominant.value = numeric(entry.projectionUnderperformance);
    dominant.pool = projectionJokes;
    dominant.salt = "projection";
  }
  if (numeric(entry.opponentOverperformance) > dominant.value) {
    dominant.value = numeric(entry.opponentOverperformance);
    dominant.pool = opponentJokes;
    dominant.salt = "opponent";
  }
  return dominant.pool[
    stableJokeIndex(entry, dominant.pool.length, dominant.salt)
  ]();
}

function funnyWinnerTitle(entry) {
  const team = String(entry.teamName || "This team");
  const opponent = String(entry.opponentName || "the opponent");
  if (numeric(entry.count) > 1) {
    const seasonalJokes = [
      `${team} made the standings its bitch, then asked why everyone looked tired`,
      `${team} won so damn much the group chat started filing complaints`,
      `Every week, ${team} showed up with receipts, swagger, and zero fucks`,
      `${team} turned the league into roadkill and called it a resume booster`,
    ];
    return seasonalJokes[
      stableJokeIndex(entry, seasonalJokes.length, "season-winner")
    ];
  }
  if (
    entry.winMargin >= entry.projectionOverperformance &&
    entry.winMargin >= entry.opponentUnderperformance
  ) {
    return `${team} beat the brakes off ${opponent} and talked all the shit`;
  }
  if (entry.projectionOverperformance >= entry.opponentUnderperformance) {
    return `${team} told the projection model to fuck off and made it true`;
  }
  return `${opponent} shit the bed; ${team} collected the receipt and the win`;
}

function renderSeasonAwards(
  awards,
  seasonSummaries,
  managementAwards,
) {
  const scheduleLuckiest = seasonSummaries
    .slice()
    .sort((a, b) => b.luckWins - a.luckWins || b.allPlayPercentage - a.allPlayPercentage)[0];
  const awardScope =
    state.season === "lifetime" ? "Lifetime" : "Whole-season";
  const roastAwards = computeRoastAwards(
    seasonSummaries,
    managementAwards,
  );
  const cards = [
    {
      type: "loser",
      label: `${awardScope} biggest loser`,
      entry: awards.seasonLoser,
      metric: awards.seasonLoser && `${number.format(awards.seasonLoser.agonyScore)}`,
      unit: "agony points",
      headline: awards.seasonLoser && funnyLoserTitle(awards.seasonLoser),
      details: awards.seasonLoser &&
        `${number.format(awards.seasonLoser.lossMargin)} margin · ${number.format(awards.seasonLoser.projectionUnderperformance)} self-inflicted · ${number.format(awards.seasonLoser.opponentOverperformance)} opponent boost`,
    },
    {
      type: "winner",
      label: `${awardScope} biggest winner`,
      entry: awards.seasonWinner,
      metric: awards.seasonWinner && `${number.format(awards.seasonWinner.triumphScore)}`,
      unit: "triumph points",
      headline: awards.seasonWinner && funnyWinnerTitle(awards.seasonWinner),
      details: awards.seasonWinner &&
        `${number.format(awards.seasonWinner.winMargin)} margin · ${number.format(awards.seasonWinner.projectionOverperformance)} over · ${number.format(awards.seasonWinner.opponentUnderperformance)} opponent miss`,
    },
    {
      type: "luck",
      label: `${awardScope} luckiest schedule`,
      entry: scheduleLuckiest && {
        teamId: scheduleLuckiest.teamId,
        teamName: scheduleLuckiest.teamName,
      },
      metric: scheduleLuckiest && signed(scheduleLuckiest.luckWins),
      unit: "wins vs. all-play",
      headline: "Luck Wiped This Team's Ass All Season",
      details: scheduleLuckiest &&
        `${scheduleLuckiest.wins}-${scheduleLuckiest.losses}-${scheduleLuckiest.ties} actual · ${number.format(scheduleLuckiest.expectedWins)} expected all-play wins`,
    },
    {
      type: "escape",
      label: `${awardScope} escape artist`,
      entry: awards.seasonEscape,
      metric: awards.seasonEscape && signed(awards.seasonEscape.projectionSwing),
      unit: "projection swing",
      headline: "Pulled a Fucking Win Out of Its Ass",
      details: awards.seasonEscape &&
        `${awards.seasonEscape.count} wins · actual margin beat pregame projection`,
    },
    {
      type: "draft",
      label: `${awardScope} best drafter`,
      entry: managementAwards.bestDrafter,
      metric:
        managementAwards.bestDrafter &&
        number.format(managementAwards.bestDrafter.pointsPerPick),
      unit: "drafted starter PF / pick",
      headline: "Turned Draft Day Into a Fucking Crime Scene",
      details:
        managementAwards.bestDrafter &&
        `${number.format(managementAwards.bestDrafter.points)} PF · ${managementAwards.bestDrafter.picks} picks · top: ${managementAwards.bestDrafter.topPlayer || "—"}`,
      unavailable: "No draft-player scoring joins are available.",
    },
    {
      type: "manager",
      label: `${awardScope} lineup savant`,
      entry: managementAwards.lineupSavant,
      metric:
        managementAwards.lineupSavant &&
        `${percent.format(managementAwards.lineupSavant.startEfficiency)}%`,
      unit: "available roster points started",
      headline: "Start/Sit Decisions: Zero Dumbassery Detected",
      details:
        managementAwards.lineupSavant &&
        `${number.format(managementAwards.lineupSavant.starterActual)} starter PF · ${number.format(managementAwards.lineupSavant.benchActual)} bench PF`,
      unavailable: "No lineup snapshots are available.",
    },
    {
      type: "waiver",
      label:
        state.season === "lifetime"
          ? "Available-history waiver wizard · 2026"
          : `${awardScope} waiver wizard`,
      entry: managementAwards.waiverWizard,
      metric:
        managementAwards.waiverWizard &&
        number.format(managementAwards.waiverWizard.points),
      unit: "starter PF from additions",
      headline: "Turned the Waiver Wire Into a Fucking ATM",
      details:
        managementAwards.waiverWizard &&
        `${managementAwards.waiverWizard.players} productive additions with completed starts${state.season === "lifetime" ? " · ESPN returned 2026 acquisition history only" : ""}`,
      unavailable:
        "ESPN did not return executed acquisition history for this window.",
    },
    {
      type: "bench",
      label: `${awardScope} bench furniture`,
      entry: roastAwards.benchFurniture,
      metric:
        roastAwards.benchFurniture &&
        number.format(roastAwards.benchFurniture.benchActual),
      unit: "PF rotting on the bench",
      headline: "The Bench Had Bigger Balls Than the Starting Lineup",
      details:
        roastAwards.benchFurniture &&
        `${number.format(roastAwards.benchFurniture.benchPointsPerWeek)} bench PF/week · ${number.format(100 - roastAwards.benchFurniture.startEfficiency)}% of available PF ignored`,
      unavailable: "No bench production is available for this window.",
    },
    {
      type: "projection",
      label: `${awardScope} projection catfish`,
      entry: roastAwards.projectionCatfish,
      metric:
        roastAwards.projectionCatfish &&
        signed(
          roastAwards.projectionCatfish.projectionDeltaPerGame,
        ),
      unit: "PF/game vs. projection",
      headline: "Catfished the League With Fake-Ass Projections",
      details:
        roastAwards.projectionCatfish &&
        `${signed(roastAwards.projectionCatfish.projectionDelta)} total · ${percent.format(roastAwards.projectionCatfish.projectionAccuracy)}% projection accuracy`,
      unavailable:
        "Every team met its starter projections in this window.",
    },
    {
      type: "blowout",
      label: `${awardScope} community doormat`,
      entry: roastAwards.communityDoormat,
      metric:
        roastAwards.communityDoormat &&
        String(roastAwards.communityDoormat.blowoutLosses),
      unit: `losses by ${BLOWOUT_LOSS_MARGIN}+ points`,
      headline: "Got Its Ass Beat Often Enough to Become League Furniture",
      details:
        roastAwards.communityDoormat &&
        `${number.format(roastAwards.communityDoormat.blowoutLossMargin)} combined loss margin · ${roastAwards.communityDoormat.losses} losses overall`,
      unavailable:
        `No loss reached the ${BLOWOUT_LOSS_MARGIN}-point blowout line.`,
    },
    {
      type: "close",
      label: `${awardScope} almost famous`,
      entry: roastAwards.almostFamous,
      metric:
        roastAwards.almostFamous &&
        String(roastAwards.almostFamous.closeLosses),
      unit: `losses by ${CLOSE_LOSS_MARGIN} points or less`,
      headline: 'Built a Whole Season Out of "Fuck, We Were Close"',
      details:
        roastAwards.almostFamous &&
        `${number.format(roastAwards.almostFamous.closeLossMargin)} total points short · ${roastAwards.almostFamous.losses} losses overall`,
      unavailable:
        `No loss landed inside the ${CLOSE_LOSS_MARGIN}-point close-game line.`,
    },
    {
      type: "hype",
      label: `${awardScope} all hype, no hardware`,
      entry: roastAwards.allHypeNoHardware,
      metric:
        roastAwards.allHypeNoHardware &&
        number.format(roastAwards.allHypeNoHardware.pfPerGame),
      unit: "PF/G with a losing record",
      headline: "Big PF, Shit Record—Premium-Grade Bullshit",
      details:
        roastAwards.allHypeNoHardware &&
        `PF rank #${roastAwards.allHypeNoHardware.pfRank} · ${roastAwards.allHypeNoHardware.wins}-${roastAwards.allHypeNoHardware.losses}-${roastAwards.allHypeNoHardware.ties} actual · ${number.format(roastAwards.allHypeNoHardware.allPlayPercentage)}% all-play`,
      unavailable:
        "No top-half scoring team finished with a losing record.",
    },
    {
      type: "draft-bad",
      label: `${awardScope} draft day delusion`,
      entry: roastAwards.draftDayDelusion,
      metric:
        roastAwards.draftDayDelusion &&
        number.format(roastAwards.draftDayDelusion.pointsPerPick),
      unit: "drafted starter PF / pick",
      headline: "Drafted Like a Genius. Produced Like a Fucking Dumbass.",
      details:
        roastAwards.draftDayDelusion &&
        `${number.format(roastAwards.draftDayDelusion.points)} PF · ${roastAwards.draftDayDelusion.picks} picks · ${roastAwards.draftDayDelusion.starts} completed starts`,
      unavailable: "No draft-player scoring joins are available.",
    },
    {
      type: "waiver-bad",
      label:
        state.season === "lifetime"
          ? "Available-history waiver wire landlord · 2026"
          : `${awardScope} waiver wire landlord`,
      entry: roastAwards.waiverWireLandlord,
      metric:
        roastAwards.waiverWireLandlord &&
        String(roastAwards.waiverWireLandlord.unproductiveAdds),
      unit: "adds with zero starter PF",
      headline: "Hoarded Players and Got Fuck-All in Return",
      details:
        roastAwards.waiverWireLandlord &&
        `${number.format(roastAwards.waiverWireLandlord.points)} starter PF across ${roastAwards.waiverWireLandlord.additions} additions · ${roastAwards.waiverWireLandlord.productiveAdds} productive`,
      unavailable:
        "ESPN did not return executed acquisition history for this window.",
    },
  ];
  elements.seasonAwards.innerHTML = cards
    .map((card) => {
      if (!card.entry) {
        return `
          <article class="award-card award-card--${card.type} award-card--unavailable">
            <span class="award-card__label">${escapeHtml(card.label)}</span>
            <div class="award-card__headline">${escapeHtml(card.headline)}</div>
            <span class="award-card__metric">N/A</span>
            <span class="muted">verification required</span>
            <p class="award-card__details">${escapeHtml(card.unavailable || "Not enough verified data.")}</p>
          </article>
        `;
      }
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
      ({ season, week, loser, winner, escape }) => `
        <article class="weekly-award">
          <div class="weekly-award__week">${state.season === "lifetime" ? `${season} · ` : ""}Week ${week}</div>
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
  renderSeasonAwards(
    seasonAwards,
    seasonSummaries,
    computeManagementAwards(seasonRows),
  );
  renderWeeklyAwards(weeklyAwards);
}

function renderControls(season) {
  const availableSeasons = state.dashboard.seasons.map((item) =>
    numeric(item.season),
  );
  const firstSeason = Math.min(...availableSeasons);
  const latestSeason = Math.max(...availableSeasons);
  const lifetimeRange =
    firstSeason === latestSeason
      ? String(latestSeason)
      : `${firstSeason}–${latestSeason}`;
  const historicalOptions = state.dashboard.seasons
    .slice()
    .sort((a, b) => b.season - a.season)
    .map(
      (item) =>
        `<option value="${item.season}" ${item.season === state.season ? "selected" : ""}>${item.season}</option>`,
    )
    .join("");
  const seasonOptions = `
    <option value="lifetime" ${state.season === "lifetime" ? "selected" : ""}>Lifetime · ${lifetimeRange}</option>
    ${historicalOptions}
  `;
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
  const completedContexts = [
    ...new Set(
      rows.map((row) => `${row.season}-${row.matchup_period}`),
    ),
  ];
  const games = rows.length / 2;
  const meanScore = rows.length
    ? rows.reduce((total, row) => total + numeric(row.points_for), 0) / rows.length
    : 0;
  const highest = rows.slice().sort(
    (a, b) => numeric(b.points_for) - numeric(a.points_for),
  )[0];
  const lastComplete = uniqueWeeks.at(-1) || "—";
  const windowLabel =
    state.season === "lifetime"
      ? `All seasons · Weeks ${state.startWeek}–${state.endWeek}`
      : `Weeks ${state.startWeek}–${state.endWeek}`;
  const cards = [
    ["League", season.leagueName, `${season.teamCount} teams`],
    ["Analysis window", windowLabel, `${completedContexts.length} completed season-weeks`],
    ["Completed matchups", String(Math.max(0, games)), `${rows.length} team performances`],
    ["Average team score", number.format(meanScore), "Per completed matchup"],
    [
      "Highest weekly score",
      highest ? number.format(numeric(highest.points_for)) : "—",
      highest
        ? `${highest.team_name} · ${state.season === "lifetime" ? `${highest.season} ` : ""}Week ${highest.matchup_period}`
        : "No completed rows",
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
  elements.barTitle.textContent =
    state.season === "lifetime"
      ? `Lifetime PF and PA · Weeks ${state.startWeek}–${state.endWeek}`
      : `PF and PA · Weeks ${state.startWeek}–${state.endWeek}`;
  elements.tableNote.textContent = `Click a row to open Team Lab. Last completed selected week: ${lastComplete}.`;
}

function renderSummaryTable() {
  elements.summaryBody.innerHTML = state.summaries
    .map(
      (row) => `
        <tr data-team-id="${row.teamId}" tabindex="0">
          <td><span class="rank-pill">${row.powerRank}</span></td>
          <td>
            <span class="team-cell">
              <strong>${escapeHtml(row.teamName)}</strong>
              <small>${escapeHtml(row.ownerName || `PF #${row.pfRank} · PA #${row.paRank}`)}</small>
            </span>
          </td>
          <td>${row.wins}-${row.losses}-${row.ties}</td>
          <td><strong>${number.format(row.pfPerGame)}</strong></td>
          <td>${number.format(row.paPerGame)}</td>
          <td class="${row.differentialPerGame >= 0 ? "positive" : "negative"}">${signed(row.differentialPerGame)}</td>
          <td>${percent.format(row.allPlayPercentage)}%</td>
          <td class="${row.luckWins >= 0 ? "positive" : "negative"}">${signed(row.luckWins)}</td>
          <td>${percent.format(row.consistency)}%</td>
          <td class="${row.strengthOfSchedule > 0 ? "negative" : "positive"}">${signed(row.strengthOfSchedule)}</td>
          <td class="${row.projectionDeltaPerGame >= 0 ? "positive" : "negative"}">${signed(row.projectionDeltaPerGame)}</td>
          <td><strong>${number.format(row.powerScore)}</strong></td>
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
    circle.addEventListener("click", () => selectTeam(row.teamId, true));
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
    .sort(
      (a, b) =>
        numeric(a.season) - numeric(b.season) ||
        numeric(a.matchup_period) - numeric(b.matchup_period),
    );
  const rows = getRowsInWindow(season);
  const width = 640;
  const height = 360;
  const margin = { top: 30, right: 20, bottom: 42, left: 48 };
  clearSvg(elements.trendChart, width, height, "Selected team weekly points for and against");
  if (!teamRows.length) return;
  const averageByWeek = new Map();
  rows.forEach((row) => {
    const week = `${row.season}-${row.matchup_period}`;
    if (!averageByWeek.has(week)) averageByWeek.set(week, []);
    averageByWeek.get(week).push(numeric(row.points_for));
  });
  const weeklyAverage = teamRows.map((row) => {
    const values =
      averageByWeek.get(`${row.season}-${row.matchup_period}`) || [];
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
        state.season === "lifetime"
          ? `${String(row.season).slice(-2)}W${row.matchup_period}`
          : `W${row.matchup_period}`,
      ),
    );
  });
}

function renderPlayers() {
  const selectedTeamKeys =
    state.season === "lifetime"
      ? new Set(
          getRowsInWindow(getSeason())
            .filter((row) => numeric(row.team_id) === state.teamId)
            .map(
              (row) =>
                `${row.season}-${row.matchup_period}-${row.original_team_id}`,
            ),
        )
      : null;
  const selected = state.lineups.filter(
    (row) =>
      numeric(row.matchup_period) >= state.startWeek &&
      numeric(row.matchup_period) <= state.endWeek &&
      numeric(row.is_starter) === 1 &&
      (state.season === "lifetime"
        ? selectedTeamKeys.has(
            `${row.season}-${row.matchup_period}-${row.team_id}`,
          )
        : numeric(row.season) === state.season &&
          numeric(row.team_id) === state.teamId),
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

function renderTeamAnalytics(season) {
  const summary = state.summaries.find(
    (row) => row.teamId === state.teamId,
  );
  if (!summary) {
    elements.teamProfile.innerHTML = "";
    elements.teamMetrics.innerHTML = "";
    elements.lineupMetrics.innerHTML = "";
    elements.teamTradeSummary.innerHTML = "";
    elements.teamTradeLog.innerHTML =
      '<p class="panel-note">No team selected.</p>';
    return;
  }
  elements.teamProfile.innerHTML = `
    ${avatar(summary.teamId, summary.teamName, false, state.season)}
    <div class="team-toolbar__copy">
      <p class="eyebrow">POWER #${summary.powerRank} · PF #${summary.pfRank} · PA #${summary.paRank}</p>
      <h2>${escapeHtml(summary.teamName)}</h2>
      <p>${summary.wins}-${summary.losses}-${summary.ties} · ${percent.format(summary.winPercentage)}% actual wins · ${number.format(summary.powerScore)} power score</p>
    </div>
  `;
  const tradeSummary = renderTeamTradeAnalytics();
  const metrics = [
    {
      label: "Points for / game",
      value: number.format(summary.pfPerGame),
      detail: `${number.format(summary.pointsFor)} total`,
    },
    {
      label: "Floor → ceiling",
      value: `${number.format(summary.floor)} → ${number.format(summary.ceiling)}`,
      detail: `${number.format(summary.volatility)} weekly standard deviation`,
    },
    {
      label: "Consistency",
      value: `${percent.format(summary.consistency)}%`,
      detail: summary.consistency >= 80 ? "Steady weekly output" : "High-volatility profile",
    },
    {
      label: "Strength of schedule",
      value: signed(summary.strengthOfSchedule),
      detail:
        summary.strengthOfSchedule >= 0
          ? "Harder than league average"
          : "Easier than league average",
    },
    {
      label: "Projection accuracy",
      value: `${percent.format(summary.projectionAccuracy)}%`,
      detail: `${signed(summary.projectionDeltaPerGame)} PF/G vs. projection`,
    },
    {
      label: "Close games",
      value: `${summary.closeWins}-${summary.closeLosses}`,
      detail: "Wins-losses within 10 points",
    },
    {
      label: "Trade net PF",
      value: signed(tradeSummary.netPoints),
      detail: `${tradeSummary.wins}-${tradeSummary.losses}-${tradeSummary.neutral} · ${tradeSummary.trades} completed`,
    },
  ];
  elements.teamMetrics.innerHTML = metrics
    .map(
      (metric) => `
        <article class="team-metric">
          <span class="team-metric__label">${escapeHtml(metric.label)}</span>
          <strong class="team-metric__value">${escapeHtml(metric.value)}</strong>
          <span class="team-metric__detail">${escapeHtml(metric.detail)}</span>
        </article>
      `,
    )
    .join("");

  const lineup = state.lineupSummaries.get(state.teamId);
  if (!lineup) {
    elements.lineupMetrics.innerHTML =
      '<p class="panel-note">No roster rows are available in this window.</p>';
    return;
  }
  const lineupMetrics = [
    ["Starter points", number.format(lineup.starterActual), `${number.format(lineup.starterPointsPerWeek)} per week`],
    ["Starter projection", number.format(lineup.starterProjected), signed(lineup.starterActual - lineup.starterProjected)],
    ["Bench points", number.format(lineup.benchActual), `${number.format(lineup.benchPointsPerWeek)} per week`],
    ["Start efficiency", `${percent.format(lineup.startEfficiency)}%`, "Starter share of roster points"],
    ["Lineup projection accuracy", `${percent.format(lineup.projectionAccuracy)}%`, `${lineup.weekCount} completed matchups`],
  ];
  elements.lineupMetrics.innerHTML = lineupMetrics
    .map(
      ([label, value, detail]) => `
        <article class="lineup-metric">
          <span>${escapeHtml(label)}</span>
          <strong>${escapeHtml(value)}</strong>
          <span>${escapeHtml(detail)}</span>
        </article>
      `,
    )
    .join("");
}

function renderHeadToHead() {
  const season = getSeason();
  const selectedRows = getRowsInWindow(season).filter(
    (row) => numeric(row.team_id) === state.teamId,
  );
  const opponents = new Map();
  selectedRows.forEach((row) => {
    const opponentId = numeric(row.opponent_id);
    if (!opponentId) return;
    if (!opponents.has(opponentId)) {
      opponents.set(opponentId, {
        teamId: opponentId,
        teamName: row.opponent_name,
        wins: 0,
        losses: 0,
        ties: 0,
        pointsFor: 0,
        pointsAgainst: 0,
        margin: 0,
        closeWins: 0,
        closeLosses: 0,
      });
    }
    const record = opponents.get(opponentId);
    const pointsFor = numeric(row.points_for);
    const pointsAgainst = numeric(row.points_against);
    const margin = pointsFor - pointsAgainst;
    record.pointsFor += pointsFor;
    record.pointsAgainst += pointsAgainst;
    record.margin += margin;
    if (row.result === "W") record.wins += 1;
    else if (row.result === "L") record.losses += 1;
    else if (row.result === "TIE") record.ties += 1;
    if (Math.abs(margin) <= 10) {
      if (row.result === "W") record.closeWins += 1;
      else if (row.result === "L") record.closeLosses += 1;
    }
  });
  elements.h2hHead.innerHTML = `
    <tr>
      <th>Opponent</th>
      <th>Games</th>
      <th>Record</th>
      <th>PF</th>
      <th>PA</th>
      <th>Total diff</th>
      <th>Close games</th>
    </tr>
  `;
  elements.h2hBody.innerHTML = [...opponents.values()]
    .sort(
      (a, b) =>
        b.wins - b.losses - (a.wins - a.losses) ||
        b.margin - a.margin ||
        a.teamName.localeCompare(b.teamName),
    )
    .map((record) => {
      const games = record.wins + record.losses + record.ties;
      return `
        <tr>
          <td>
            <span class="h2h-opponent">
              ${avatar(record.teamId, record.teamName, true)}
              ${escapeHtml(record.teamName)}
            </span>
          </td>
          <td>${games}</td>
          <td><span class="h2h-score">${record.wins}-${record.losses}-${record.ties}</span></td>
          <td>${number.format(record.pointsFor)}</td>
          <td>${number.format(record.pointsAgainst)}</td>
          <td class="${record.margin >= 0 ? "positive" : "negative"}">${signed(record.margin)}</td>
          <td>${record.closeWins}-${record.closeLosses}</td>
        </tr>
      `;
    })
    .join("");
  if (!opponents.size) {
    elements.h2hBody.innerHTML =
      '<tr><td colspan="7">No completed head-to-head matchups in this window.</td></tr>';
  }
}

function renderHistory() {
  const history = computeHistory();
  const cards = [
    ["Seasons", String(state.dashboard.seasons.length), "Available league history"],
    ["Completed matchups", String(history.totalMatchups), "Regular season and playoffs"],
    ["All-time average", number.format(history.averageScore), "Per team performance"],
    [
      "Highest weekly score",
      history.highestScore
        ? number.format(numeric(history.highestScore.points_for))
        : "—",
      history.highestScore
        ? `${history.highestScore.team_name} · ${history.highestScore.season} W${history.highestScore.matchup_period}`
        : "No completed games",
    ],
  ];
  elements.historyKpis.innerHTML = cards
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
  elements.historyBody.innerHTML = history.franchiseRows
    .map(
      (row, index) => `
        <tr data-team-id="${row.teamId}">
          <td><span class="rank-pill">${index + 1}</span></td>
          <td>
            <span class="team-cell">
              <strong>${escapeHtml(row.teamName)}</strong>
              <small>${escapeHtml(`Latest: ${row.latestSeason}`)}</small>
            </span>
          </td>
          <td>${row.seasons}</td>
          <td>${row.wins}-${row.losses}-${row.ties}</td>
          <td>${number.format(row.pointsFor)}</td>
          <td>${number.format(row.pointsAgainst)}</td>
          <td><strong>${number.format(row.pfPerGame)}</strong></td>
          <td>${percent.format(row.winPercentage)}%</td>
          <td>${number.format(row.bestWeek)} <small class="muted">(${row.bestWeekSeason} W${row.bestWeekNumber})</small></td>
        </tr>
      `,
    )
    .join("");
  elements.seasonHistoryList.innerHTML = history.seasonCards
    .map(
      (season) => `
        <article class="season-card">
          <div class="season-card__year">${season.season}</div>
          <div class="season-card__name">${escapeHtml(season.leagueName)}</div>
          <div class="season-card__stat"><span>Champion</span><strong>${escapeHtml(season.champion)}</strong></div>
          <div class="season-card__stat"><span>PF leader</span><strong>${escapeHtml(season.pfLeader)} · ${number.format(season.pfTotal)}</strong></div>
          <div class="season-card__stat"><span>Top week</span><strong>${escapeHtml(season.highScoreTeam)} · ${number.format(season.highScore)}</strong></div>
          <div class="season-card__stat"><span>League average</span><strong>${number.format(season.averageScore)}</strong></div>
          <div class="season-card__stat"><span>Completed regular weeks</span><strong>${season.completedPeriods}</strong></div>
        </article>
      `,
    )
    .join("");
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
        numeric(b.season) - numeric(a.season) ||
        numeric(b.matchup_period) - numeric(a.matchup_period) ||
        numeric(a.matchup_id) - numeric(b.matchup_id),
    );
  elements.matchupList.innerHTML = matchups
    .map(
      (row) => `
        <article class="matchup-card">
          <div class="matchup-card__week">
            ${state.season === "lifetime" ? `${row.season} · ` : ""}Week ${row.matchup_period} · ${row.phase === "regular" ? "Regular season" : escapeHtml(row.playoff_tier)}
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

function selectTeam(teamId, openTeamTab = false) {
  state.teamId = numeric(teamId);
  elements.team.value = String(state.teamId);
  renderDetail();
  if (openTeamTab) setActiveTab("teams");
}

function renderDetail() {
  const season = getSeason();
  renderTrendChart(season);
  renderPlayers();
  renderTeamAnalytics(season);
  renderHeadToHead();
  renderScatterChart();
}

function setActiveTab(tab, updateHash = true) {
  const target = elements.tabs.some(
    (button) => button.dataset.tabTarget === tab,
  )
    ? tab
    : "overview";
  state.activeTab = target;
  elements.tabs.forEach((button) => {
    button.setAttribute(
      "aria-selected",
      String(button.dataset.tabTarget === target),
    );
    button.tabIndex = button.dataset.tabTarget === target ? 0 : -1;
  });
  elements.tabPanels.forEach((panel) => {
    panel.hidden = panel.dataset.tabPanel !== target;
  });
  if (updateHash) {
    const url = new URL(window.location.href);
    url.hash = target;
    window.history.replaceState(null, "", url);
  }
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
  state.lineupSummaries = computeLineupSummaries(rows);
  renderAwards(rows, seasonRows, computeSummaries(season, seasonRows));
  renderKpis(season, rows);
  renderSummaryTable();
  renderBarChart();
  renderScatterChart();
  renderTrendChart(season);
  renderPlayers();
  renderTeamAnalytics(season);
  renderHeadToHead();
  renderMatchups(season);
  renderTradeLog();
  renderHistory();
}

function exportSummary() {
  const headers = [
    "season",
    "start_week",
    "end_week",
    "power_rank",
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
    "consistency",
    "strength_of_schedule",
    "projection_delta_per_game",
    "projection_accuracy",
    "power_score",
  ];
  const rows = state.summaries.map((row) => [
    state.season,
    state.startWeek,
    state.endWeek,
    row.powerRank,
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
    row.consistency,
    row.strengthOfSchedule,
    row.projectionDeltaPerGame,
    row.projectionAccuracy,
    row.powerScore,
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
  link.download = `${state.league?.slug || "fantasy-league"}-${state.season}-weeks-${state.startWeek}-${state.endWeek}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

function leagueDataUrl(league, filename) {
  const relative = String(league.dataPath || ".").trim();
  const directory =
    relative === "." ? "../data/processed/" : `../data/processed/${relative}/`;
  return `${directory}${filename}`;
}

async function loadLeague(slug, updateUrl = true) {
  const league = state.leagueCatalog.find(
    (entry) => String(entry.slug) === String(slug),
  );
  if (!league) {
    throw new Error(`Fantasy league ${slug} is not configured.`);
  }
  elements.league.disabled = true;
  elements.freshness.textContent = `Loading ${league.name}…`;
  elements.error.hidden = true;
  const responses = await Promise.all(
    ["dashboard.json", "lineups.json", "team_logos.json", "management.json"].map(
      (filename) => fetch(leagueDataUrl(league, filename)),
    ),
  );
  if (responses.some((response) => !response.ok)) {
    throw new Error(
      `Dashboard data failed for ${league.name} (${responses
        .map((response) => response.status)
        .join("/")}). Run the data scripts and serve with serve_dashboard.py.`,
    );
  }
  const [dashboard, lineups, logos, management] = await Promise.all(
    responses.map((response) => response.json()),
  );
  state.league = league;
  state.dashboard = dashboard;
  state.lineups = lineups.playerWeeks || [];
  state.logos = logos;
  state.management = management;
  state.lifetime = buildLifetimeSeason();
  state.scope = "regular";
  state.season = Math.max(
    ...state.dashboard.seasons.map((item) => numeric(item.season)),
  );
  const season = getSeason();
  state.endWeek =
    season.completedRegularPeriod || getCompletedWeeks(season).at(-1) || 1;
  state.startWeek = 1;
  const preferredTeamId = numeric(league.defaultTeamId);
  state.teamId = season.teams.some(
    (team) => numeric(team.team_id) === preferredTeamId,
  )
    ? preferredTeamId
    : numeric(season.teams[0]?.team_id);
  elements.league.value = league.slug;
  elements.scope.value = state.scope;
  elements.leagueEyebrow.textContent =
    `ESPN FANTASY FOOTBALL · LEAGUE ${state.dashboard.league.id}`;
  elements.leagueName.textContent = state.dashboard.league.name;
  document.title = `${state.dashboard.league.name} Fantasy Insights`;
  elements.freshness.textContent = `Snapshot ${new Date(
    season.capturedAt || state.dashboard.generatedAt,
  ).toLocaleString()}`;
  if (updateUrl) {
    const url = new URL(window.location.href);
    url.searchParams.set("league", league.slug);
    window.history.replaceState(null, "", url);
  }
  render();
  setActiveTab(window.location.hash.slice(1) || "overview", false);
  elements.league.disabled = false;
}

async function init() {
  try {
    const catalogResponse = await fetch("../data/leagues.json");
    if (!catalogResponse.ok) {
      throw new Error(
        `League catalog failed to load (${catalogResponse.status}).`,
      );
    }
    const catalog = await catalogResponse.json();
    state.leagueCatalog = catalog.leagues || [];
    if (!state.leagueCatalog.length) {
      throw new Error("No fantasy leagues are configured.");
    }
    elements.league.innerHTML = state.leagueCatalog
      .map(
        (league) =>
          `<option value="${escapeHtml(league.slug)}">${escapeHtml(league.name)}</option>`,
      )
      .join("");
    const requested = new URLSearchParams(window.location.search).get(
      "league",
    );
    const selected =
      state.leagueCatalog.find(
        (league) =>
          league.slug === requested || String(league.id) === requested,
      ) || state.leagueCatalog[0];
    await loadLeague(selected.slug, false);
  } catch (error) {
    elements.league.disabled = false;
    elements.error.hidden = false;
    elements.error.textContent =
      error instanceof Error ? error.message : String(error);
    console.error(error);
  }
}

elements.league.addEventListener("change", async () => {
  try {
    await loadLeague(elements.league.value);
  } catch (error) {
    elements.league.disabled = false;
    elements.error.hidden = false;
    elements.error.textContent =
      error instanceof Error ? error.message : String(error);
    console.error(error);
  }
});

elements.season.addEventListener("change", () => {
  const previousSeason = state.season;
  const previousTeamId = state.teamId;
  state.season =
    elements.season.value === "lifetime"
      ? "lifetime"
      : numeric(elements.season.value);
  const season = getSeason();
  const weeks = getCompletedWeeks(season);
  state.startWeek = weeks[0] || 1;
  state.endWeek = weeks.at(-1) || 1;
  if (state.season === "lifetime") {
    state.teamId =
      state.lifetimeOriginalToSynthetic.get(
        `${previousSeason}-${previousTeamId}`,
      ) || numeric(season.teams[0]?.team_id);
  } else if (previousSeason === "lifetime") {
    state.teamId =
      state.lifetimeSyntheticToOriginal.get(
        `${previousTeamId}-${state.season}`,
      ) || numeric(season.teams[0]?.team_id);
  } else {
    state.teamId = numeric(season.teams[0]?.team_id);
  }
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
  if (row) selectTeam(row.dataset.teamId, true);
});
elements.summaryBody.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  const row = event.target.closest("[data-team-id]");
  if (row) {
    event.preventDefault();
    selectTeam(row.dataset.teamId, true);
  }
});
elements.tabs.forEach((button) => {
  button.addEventListener("click", () => {
    setActiveTab(button.dataset.tabTarget);
  });
});
window.addEventListener("hashchange", () => {
  setActiveTab(window.location.hash.slice(1), false);
});

init();
