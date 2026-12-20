// The odds recorder, run every few minutes by .github/workflows/record-odds.yml.
//
// It reads the league from ESPN, works out every team's playoff and
// bottom-two odds, notes each team's score and projection, and adds them to
// this week's history file when anything has changed. The page reads that
// file, so everyone sees the same score and odds trendlines for the whole
// week, whether or not they had the page open.
//
// The rest of the week, GitHub starts it every 5 minutes (in practice far
// less often: GitHub's schedule is best-effort) and it records once. On game
// day it keeps going instead, recording every 5 minutes until Sunday's games
// start and every minute through them, saving each change to the data branch
// straight away. GitHub stops a run after 6 hours, so shortly before that the
// workflow starts the next run itself, until game day is over.
//
// The odds, and when to record faster, come from the page's own code, taken
// from index.html between its "shared with the odds recorder" markers, so
// the two can never disagree.
//
// Usage: node scripts/record-odds.js <data folder, a clone of the data branch>

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { execFileSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
const START_MARKER = "// ===== Start of the code shared with the odds recorder =====";
const END_MARKER = "// ===== End of the code shared with the odds recorder =====";
const FETCH_TIMEOUT_MS = 20000;

// Game day, when one run keeps going and hands over to the next: Sunday
// 12:00 UTC, five hours before the first games, to Monday 05:00 UTC, after
// the last. A run hands over after this long, inside GitHub's 6-hour limit.
const MAX_RUN_MS = (5 * 60 + 40) * 60 * 1000;

function isGameDay(time) {
  const date = new Date(time);
  const day = date.getUTCDay();
  const hour = date.getUTCHours();
  return (day === 0 && hour >= 12) || (day === 1 && hour < 5);
}


// ---------- The page's own odds code ----------

function loadSharedCode() {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const start = html.indexOf(START_MARKER);
  const end = html.indexOf(END_MARKER);
  if (start < 0 || end < start) {
    throw new Error("index.html has lost its shared-code markers.");
  }
  const code = html.slice(start, end) +
    "\nglobalThis.shared = { DEFAULT_LEAGUE_ID, defaultSeason, espnUrl, buildLiveTable, recordingIntervalAt };";
  const context = vm.createContext({});
  vm.runInContext(code, context);
  return context.shared;
}


// ---------- ESPN ----------

async function fetchLeague(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`ESPN answered ${response.status}.`);
  let payload = await response.json();
  if (Array.isArray(payload)) payload = payload[0] || {};
  if (!payload.teams || !payload.teams.length) {
    throw new Error("ESPN returned no teams. The league may not be public.");
  }
  return payload;
}


// ---------- The history file ----------

// One file a week: the teams' names, then one sample per change, each
// [time, { teamId: [playoff odds, bottom-two odds] }], with three more values
// for a team with a game: [..., points, opponent's points, projected].
function historyPath(dataDir, league, season, week) {
  return path.join(dataDir, "history", league, `${season}-week${week}.json`);
}

function readHistory(file, league, season, week) {
  if (!fs.existsSync(file)) return { league, season, week, teams: {}, samples: [] };
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

// One sample a line, so the data branch's history reads as a list of changes.
function writeHistory(file, history) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const head = JSON.stringify({ league: history.league, season: history.season, week: history.week, teams: history.teams });
  const samples = history.samples.map(s => JSON.stringify(s)).join(",\n");
  fs.writeFileSync(file, head.slice(0, -1) + ',"samples":[\n' + samples + "\n]}\n");
}

function round(value) {
  return Math.round(value * 10000) / 10000;
}

function roundPoints(value) {
  return value === null || value === undefined ? null : Math.round(value * 100) / 100;
}


// ---------- Recording ----------

// Record the odds once. Returns a description of the change, or null when
// there is nothing new to save.
async function recordOnce(shared, dataDir) {
  const league = shared.DEFAULT_LEAGUE_ID;
  const season = String(shared.defaultSeason());
  const payload = await fetchLeague(shared.espnUrl(league, season));
  const table = shared.buildLiveTable(payload);
  const week = table.rules.currentPeriod;

  // Once the regular season is over, every place is settled.
  if (week > table.rules.regularSeasonWeeks) {
    console.log(`Week ${week} is past the regular season: nothing to record.`);
    return null;
  }

  const odds = {};
  const names = {};
  for (const row of table.standings) {
    // With a game on: the score, the opponent's score and the projection too.
    const entry = [round(row.playoffOdds), round(row.bottomOdds)];
    if (row.opponentName) {
      entry.push(roundPoints(row.livePoints), roundPoints(row.opponentPoints), roundPoints(row.liveProjected));
    }
    odds[row.teamId] = entry;
    names[row.teamId] = row.name;
  }

  const file = historyPath(dataDir, league, season, week);
  const history = readHistory(file, league, season, week);
  history.teams = names;
  const last = history.samples[history.samples.length - 1];
  if (last && JSON.stringify(last[1]) === JSON.stringify(odds)) {
    console.log(`Week ${week}: odds and scores unchanged.`);
    return null;
  }
  history.samples.push([Date.now(), odds]);
  writeHistory(file, history);
  console.log(`Week ${week}: recorded sample ${history.samples.length}.`);
  return `Record week ${week} odds and scores`;
}

// Commit and push the data folder, when it is a git clone (it is in the
// workflow; a plain folder is fine for trying this out).
function save(dataDir, message) {
  if (!fs.existsSync(path.join(dataDir, ".git"))) return;
  const git = (...args) => execFileSync("git", ["-C", dataDir, ...args], { stdio: "inherit" });
  git("add", "-A");
  git("-c", "user.name=github-actions[bot]",
      "-c", "user.email=41898282+github-actions[bot]@users.noreply.github.com",
      "commit", "--quiet", "-m", message);
  git("push", "--quiet", "origin", "data");
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Tell the workflow whether to start the next run (see record-odds.yml).
function setOutput(name, value) {
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

async function main() {
  const dataDir = process.argv[2];
  if (!dataDir) throw new Error("Usage: node scripts/record-odds.js <data folder>");
  const shared = loadSharedCode();

  // One round, or on game day a round every recording interval until game
  // day ends or the run is nearly out of time. A round that fails (ESPN
  // down, say) is skipped; the run fails only if every round does.
  const startedAt = Date.now();
  let rounds = 0;
  let failures = 0;
  for (;;) {
    const roundAt = Date.now();
    rounds += 1;
    try {
      const change = await recordOnce(shared, dataDir);
      if (change) save(dataDir, change);
    } catch (error) {
      failures += 1;
      console.error(`Round ${rounds} failed: ${error.message}`);
    }
    const next = roundAt + shared.recordingIntervalAt(roundAt);
    if (!isGameDay(next) || next - startedAt > MAX_RUN_MS) break;
    await sleep(next - Date.now());
  }

  const handOver = isGameDay(Date.now() + 60 * 1000);
  setOutput("continue", handOver ? "true" : "false");
  console.log(`${rounds} round(s), ${failures} failed.` + (handOver ? " Handing over to the next run." : ""));
  if (failures === rounds) process.exit(1);
}

main().catch(error => {
  console.error(error.message);
  process.exit(1);
});
