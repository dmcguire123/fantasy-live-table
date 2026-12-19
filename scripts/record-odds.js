// The odds recorder, run every few minutes by .github/workflows/record-odds.yml.
//
// It reads the league from ESPN, works out every team's playoff and
// bottom-two odds, and adds them to this week's history file when they have
// changed. The page reads that file, so everyone sees the same odds
// trendlines for the whole week, whether or not they had the page open.
//
// GitHub starts it at most every 5 minutes. During Sunday's games it keeps
// going for the 5 minutes, recording every minute and saving each change to
// the data branch straight away; the rest of the week it records once.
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

// GitHub starts this job every 5 minutes at most.
const RUN_SLOT_MS = 5 * 60 * 1000;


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
// [time, { teamId: [playoff odds, bottom-two odds] }].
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
    odds[row.teamId] = [round(row.playoffOdds), round(row.bottomOdds)];
    names[row.teamId] = row.name;
  }

  const file = historyPath(dataDir, league, season, week);
  const history = readHistory(file, league, season, week);
  history.teams = names;
  const last = history.samples[history.samples.length - 1];
  if (last && JSON.stringify(last[1]) === JSON.stringify(odds)) {
    console.log(`Week ${week}: odds unchanged.`);
    return null;
  }
  history.samples.push([Date.now(), odds]);
  writeHistory(file, history);
  console.log(`Week ${week}: recorded sample ${history.samples.length}.`);
  return `Record week ${week} odds`;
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

async function main() {
  const dataDir = process.argv[2];
  if (!dataDir) throw new Error("Usage: node scripts/record-odds.js <data folder>");
  const shared = loadSharedCode();

  // One round normally; during Sunday's games, one a minute for the 5
  // minutes until GitHub starts the next run. A round that fails (ESPN
  // down, say) is skipped; the run fails only if every round does.
  const startedAt = Date.now();
  const every = shared.recordingIntervalAt(startedAt);
  const rounds = Math.max(1, Math.floor(RUN_SLOT_MS / every));
  let failures = 0;
  for (let round = 0; round < rounds; round++) {
    if (round > 0) await sleep(startedAt + round * every - Date.now());
    try {
      const change = await recordOnce(shared, dataDir);
      if (change) save(dataDir, change);
    } catch (error) {
      failures += 1;
      console.error(`Round ${round + 1} of ${rounds} failed: ${error.message}`);
    }
  }
  if (failures === rounds) process.exit(1);
}

main().catch(error => {
  console.error(error.message);
  process.exit(1);
});
