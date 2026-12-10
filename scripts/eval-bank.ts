import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadProblems } from "../src/problems/library.js";
import { loadBank } from "../src/bank/library.js";
import { CardMatcher, strongMatch } from "../src/bank/match.js";
import { BgeEmbedder } from "../src/bank/embed.js";

// Does a question worded differently from every trigger still find the right card?
// Runs locally with bge-small (free). npm run eval:bank

const CASES: [question: string, expect: string, problem?: string][] = [
  ["We have way more people browsing than buying, so how would you keep the database from melting?", "pattern-scaling-reads"],
  ["What stops two shoppers from both grabbing the final unit?", "pattern-contention"],
  ["Ok so how do the updates actually get pushed down to the phones?", "pattern-real-time-updates"],
  ["Reserve stock, take payment, assign a courier, and the courier step fails. Now what?", "pattern-multi-step"],
  ["Users upload really big videos, walk me through that.", "pattern-large-blobs"],
  ["This export can take ten minutes, how do you structure that?", "pattern-long-running-tasks"],
  ["We're ingesting a firehose of events, too many writes for one box.", "pattern-scaling-writes"],
  ["Why did you put Redis there and not something else?", "tech-redis"],
  ["Couldn't you just use SQS for this instead of Kafka?", "tech-kafka"],
  ["Explain partition key versus clustering key.", "tech-cassandra"],
  ["How would you keep the search index up to date?", "tech-elasticsearch"],
  ["How do you count clicks per ad every minute?", "tech-flink"],
  ["How does the cluster agree on who the leader is?", "tech-zookeeper"],
  ["What's the difference between a layer four and layer seven load balancer?", "concept-load-balancers"],
  ["If I add a cache node, does every key move?", "concept-consistent-hashing"],
  ["Would you pick strong consistency or availability for the feed?", "concept-cap"],
  ["The replica is behind, the user doesn't see their own update.", "concept-replication"],
  ["Which index would make this query fast?", "concept-indexing"],
  ["How would you find the closest stores to the user?", "concept-geospatial"],
  ["Roughly how many requests per second is ten million a day?", "concept-numbers"],
  ["How do you paginate the results?", "concept-api-design"],
  ["What if the cache key expires and everyone hits the database at once?", "pattern-scaling-reads"],
  ["A store across the river is close but takes forever to drive to, how do you handle that?", "local-delivery/service-area", "local-delivery"],
  ["How does a message get to someone connected to a different server?", "chat/gateways-0", "chat"],
  ["A goal goes in and fifty thousand bets come in at the old price.", "live-odds/bet-accept", "live-odds"],
];

const read = (d: string) => Object.fromEntries(readdirSync(d).filter((f) => f.endsWith(".yaml")).map((f) => [f, readFileSync(join(d, f), "utf8")]));
const root = join(import.meta.dirname, "..");
const problems = loadProblems(read(join(root, "problems")));
const bank = loadBank(read(join(root, "bank")), problems);

const m = new CardMatcher(bank, new BgeEmbedder());
const t0 = Date.now();
await m.warm();
console.log(`embedded ${bank.length} cards in ${Date.now() - t0} ms`);
let top1 = 0, top3 = 0, strong = 0;
for (const [q, want, prefer] of CASES) {
  const t = Date.now();
  const r = await m.match(q, { prefer });
  const ids = r.map((x) => x.card.id);
  if (ids[0] === want) top1++;
  if (ids.includes(want)) top3++;
  if (ids[0] === want && strongMatch(r[0], true)) strong++;
  console.log(`${ids[0] === want ? "✓" : ids.includes(want) ? "~" : "✗"} ${r[0]!.score.toFixed(2)} ${Date.now() - t}ms  ${q}\n    → ${ids.join(", ")}`);
}
console.log(`\ntop-1 ${top1}/${CASES.length}, top-3 ${top3}/${CASES.length}, shown as strong ${strong}/${CASES.length}`);
