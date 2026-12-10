import { KINDS, type Design, type Kind } from "../sim/model.js";
import { simulate, type SimResult } from "../sim/simulate.js";
import { chaosTest } from "../sim/chaos.js";
import { build, type Spec } from "../sim/templates.js";

// Labs: one idea each. You start from a design that breaks, fix it on the canvas, and the
// simulator checks the goals live. Each lab ends with why the fix works and how to say it.

export interface LabContext {
  design: Design;
  sim: SimResult;
}

export interface Goal {
  text: string;
  check: (c: LabContext) => boolean;
}

export interface Lab {
  id: string;
  title: string;
  /** The idea this lab teaches, in a few words. */
  concept: string;
  /** One or two words for the lab bar. */
  short: string;
  minutes: number;
  /** The teaching, shown before you start. */
  intro: string[];
  start: () => Design;
  goals: Goal[];
  /** Revealed one at a time. */
  hints: string[];
  solution: () => Design;
  /** Shown when every goal passes. */
  why: string[];
  /** How to say it in an interview. */
  say: string;
}

// ---- goal helpers ----
const pct = (x: number) => `${Math.round(x * 100)}%`;
const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
const ofKind = (c: LabContext, kinds: Kind[]) => c.design.nodes.filter((n) => kinds.includes(n.kind));
const util = (c: LabContext, id: string) => c.sim.nodes[id]?.utilization ?? 0;

export const goals = {
  allSucceed: (min = 1): Goal => ({ text: min >= 1 ? "Every request succeeds" : `At least ${(min * 100).toFixed(1)}% of requests succeed`, check: (c) => c.sim.totals.successRate >= min - 1e-9 }),
  kindUnder: (kinds: Kind[], max: number, label?: string): Goal => ({
    text: `${label ?? kinds.map((k) => KINDS[k].title).join(" / ")} under ${pct(max)} busy`,
    check: (c) => ofKind(c, kinds).length > 0 && ofKind(c, kinds).every((n) => util(c, n.id) < max),
  }),
  everyBlockUnder: (max: number): Goal => ({
    text: `No block over ${pct(max)} busy (headroom for spikes)`,
    check: (c) => c.design.nodes.filter((n) => n.kind !== "client").every((n) => util(c, n.id) < max),
  }),
  costAtMost: (usdMax: number): Goal => ({ text: `Costs at most ${usd(usdMax)} a month`, check: (c) => c.sim.totals.costPerMonth <= usdMax }),
  noKind: (kinds: Kind[], why: string): Goal => ({ text: `No ${kinds.map((k) => KINDS[k].title).join(" or ")} (${why})`, check: (c) => ofKind(c, kinds).length === 0 }),
  writeLatencyUnder: (ms: number): Goal => ({ text: `Users wait under ${ms} ms for a write`, check: (c) => c.sim.totals.writeLatencyMs < ms }),
  readLatencyUnder: (ms: number): Goal => ({ text: `Reads take under ${ms} ms`, check: (c) => c.sim.totals.readLatencyMs < ms }),
  noBacklog: (): Goal => ({ text: "Workers keep up: no growing backlog", check: (c) => Object.values(c.sim.nodes).every((r) => r.backlogGrowth === 0) }),
  survivesAnyLoss: (min = 0.999): Goal => ({ text: "Survives losing any one machine (chaos test)", check: (c) => chaosTest(c.design).worst >= min }),
};

/** Labs keep the traffic you were given: you fix the system, not the users. */
export function trafficGoal(start: Design): Goal {
  const sig = (d: Design) => d.nodes.filter((n) => n.kind === "client").map((n) => `${n.rps}:${n.readRatio}`).sort().join("|");
  const want = sig(start);
  return { text: "Traffic stays as given", check: (c) => sig(c.design) === want };
}

export function checkLab(lab: Lab, design: Design): { passed: boolean[]; all: boolean; sim: SimResult } {
  const sim = simulate(design);
  const ctx = { design, sim };
  const list = [trafficGoal(lab.start()), ...lab.goals];
  const passed = list.map((g) => g.check(ctx));
  return { passed, all: passed.every(Boolean), sim };
}

export const allGoals = (lab: Lab): Goal[] => [trafficGoal(lab.start()), ...lab.goals];

// ---- the labs ----

/** Users → load balancer → API: the front of most lab designs. */
const entry = (rps: number, readRatio: number, apiReplicas: number): Spec[] => [
  ["users", "client", 0, 140, { label: "Users", rps, readRatio }],
  ["lb", "load_balancer", 240, 140, { label: "Load balancer" }],
  ["api", "service", 480, 140, { label: "API", replicas: apiReplicas }],
];

export const LABS: Lab[] = [
  {
    id: "scale-out",
    short: "Scale out",
    title: "Scale out before it falls over",
    concept: "Horizontal scaling and headroom",
    minutes: 3,
    intro: [
      "A stateless service (no data kept between requests) scales by adding copies behind a load balancer. Each copy here handles about 1,000 requests a second.",
      "Busy isn't the same as full. As a block gets close to capacity, requests queue and latency climbs fast, and any spike tips it over. Teams aim to run around 60–70% busy so there's room for a spike or a lost machine.",
      "Your API is past 100%. Fix it, and leave headroom.",
    ],
    start: () => build([...entry(3000, 0.9, 2), ["db", "database", 740, 140, { label: "Postgres", replicas: 2 }]], [["users", "lb"], ["lb", "api"], ["api", "db"]]),
    goals: [goals.allSucceed(), goals.kindUnder(["service"], 0.7, "API")],
    hints: ["Select the API block and look at its replicas and capacity.", "3,000 requests a second at 70% busy needs at least 3,000 ÷ 0.7 ≈ 4,300 of capacity."],
    solution: () => build([...entry(3000, 0.9, 5), ["db", "database", 740, 140, { label: "Postgres", replicas: 2 }]], [["users", "lb"], ["lb", "api"], ["api", "db"]]),
    why: [
      "Five copies give 5,000 requests a second of capacity for 3,000 of traffic: 60% busy.",
      "Watch the latency number as you go from 2 to 5 copies. Waiting time falls sharply once the block is no longer near full; that curve is why headroom matters.",
    ],
    say: "The API is stateless, so I'd scale it horizontally behind the load balancer and size it for about 60% utilization, which leaves room for spikes and for losing a node.",
  },
  {
    id: "cache",
    short: "Cache",
    title: "Take reads off the database",
    concept: "Cache-aside",
    minutes: 4,
    intro: [
      "This app is 98% reads, and the database is drowning in them. You could buy more databases, but data stores are the most expensive blocks.",
      "Cache-aside: the service checks Redis first. A hit returns in about a millisecond; a miss reads the database and stores the result in the cache. Popular data is read far more than the rest, so hit rates of 90% or more are normal.",
      "The catch is staleness: after a write, the cache can serve old data until you delete or update that key.",
      "Fix the overload within the budget.",
    ],
    start: () => build([...entry(20000, 0.98, 30), ["db", "database", 740, 220, { label: "Postgres" }]], [["users", "lb"], ["lb", "api"], ["api", "db"]]),
    goals: [goals.allSucceed(), goals.kindUnder(["database"], 0.7), goals.costAtMost(3500)],
    hints: ["Adding database replicas works but blows the budget. Check the cost number.", "Drag in a Cache and draw an arrow from the API to it. A cache with no arrow out is cache-aside: misses go to the database.", "Set the cache's hit rate to 90%."],
    solution: () =>
      build([...entry(20000, 0.98, 30), ["cache", "cache", 740, 40, { label: "Redis", replicas: 2, hitRate: 0.9 }], ["db", "database", 740, 220, { label: "Postgres" }]], [["users", "lb"], ["lb", "api"], ["api", "cache"], ["api", "db"]]),
    why: [
      "With a 90% hit rate, only 1 in 10 reads reaches Postgres: about 2,000 a second instead of 19,600.",
      "Two Redis nodes cost less than one more database, and reads get faster too.",
      "Writes still go to the database (that's the 400 writes × the cost of a write you see on Postgres). A cache helps reads, never writes.",
    ],
    say: "It's 98% reads, so I'd put Redis in front as a cache-aside: read the cache, on a miss read Postgres and populate it, and invalidate the key on writes. At a 90% hit rate the database sees a tenth of the reads.",
  },
  {
    id: "read-replicas",
    short: "Replicas",
    title: "Reads that must be fresh",
    concept: "Read replicas and replication lag",
    minutes: 4,
    intro: [
      "These are account balances. Product says a cached balance is not acceptable, so no cache this time.",
      "Read replicas are copies of the database that follow the primary. They take reads, the primary takes writes. They lag a little, usually milliseconds, so a user who just deposited might read their old balance from a replica.",
      "The usual fix for that is read-your-writes: send a user's own reads to the primary for a few seconds after they write.",
      "Get the primary under 70% without a cache.",
    ],
    start: () => build([...entry(12000, 0.92, 16), ["db", "database", 740, 140, { label: "Postgres primary" }]], [["users", "lb"], ["lb", "api"], ["api", "db"]]),
    goals: [goals.allSucceed(), goals.noKind(["cache", "cdn"], "balances must be fresh"), goals.kindUnder(["database"], 0.7, "Primary"), goals.kindUnder(["read_replica"], 0.8, "Read replicas")],
    hints: ["Add a Read replica block and draw an arrow from the API to it. Reads go to replicas when there are any.", "About 11,000 reads a second, 5,000 per replica, under 80% busy: how many replicas?"],
    solution: () =>
      build([...entry(12000, 0.92, 16), ["db", "database", 740, 60, { label: "Postgres primary" }], ["rep", "read_replica", 740, 220, { label: "Read replicas", replicas: 3 }]], [["users", "lb"], ["lb", "api"], ["api", "db"], ["api", "rep"]]),
    why: [
      "Three replicas share about 11,000 reads a second (74% busy), and the primary only handles writes now.",
      "This scales reads, not writes: every write still lands on the one primary, and every replica has to replay it.",
    ],
    say: "Balances can't come from a cache, so I'd add read replicas for reads and keep writes on the primary. To avoid showing a stale balance right after a deposit, that user's reads go to the primary for a few seconds.",
  },
  {
    id: "sharding",
    short: "Sharding",
    title: "When writes are the bottleneck",
    concept: "Sharding",
    minutes: 4,
    intro: [
      "Half of this traffic is writes (orders). A write costs the database several times a read: indexes, the write-ahead log, flushing to disk.",
      "Caches and read replicas don't help: every write still has to land on one primary. To scale writes you split the data across several primaries, each owning a slice of users. That's sharding.",
      "In this simulator, replicas on a Database block stand for shards: each one is an independent primary.",
      "The cost of sharding: choose a key that spreads load (user id, not country), and queries that span shards get expensive.",
    ],
    start: () => build([...entry(6000, 0.5, 10), ["db", "database", 740, 140, { label: "Orders DB" }]], [["users", "lb"], ["lb", "api"], ["api", "db"]]),
    goals: [goals.allSucceed(), goals.kindUnder(["database"], 0.7, "Orders DB"), goals.noKind(["cache", "read_replica"], "they don't help writes")],
    hints: ["3,000 writes a second at 3× cost is 9,000 units of work on top of 3,000 reads.", "Set the Orders DB's replicas (shards) so 12,000 units of work sit under 70% busy."],
    solution: () => build([...entry(6000, 0.5, 10), ["db", "database", 740, 140, { label: "Orders DB (4 shards by user id)", replicas: 4 }]], [["users", "lb"], ["lb", "api"], ["api", "db"]]),
    why: [
      "Four shards give 20,000 units of capacity for 12,000 of work: 60% busy, and each shard holds a quarter of the users.",
      "Sharding by user id keeps a user's orders on one shard, so the common query (my orders) never crosses shards.",
    ],
    say: "This is write-heavy, so replicas and caching won't help. I'd shard the orders table by user id with consistent hashing, so writes spread evenly and a user's own queries stay on one shard.",
  },
  {
    id: "async",
    short: "Queues",
    title: "Don't make users wait for slow work",
    concept: "Queues and async processing",
    minutes: 5,
    intro: [
      "Users upload videos, and the API calls the transcoder directly. Each job takes about 2 seconds, so every user waits 2 seconds or more, and the transcoder's backlog makes it far worse.",
      "Put a queue in between. The API drops the job on the queue and returns right away (\"we're processing it\"). Workers take jobs off the queue at their own pace. A spike just makes the queue longer for a while instead of failing requests.",
      "You still have to keep up on average: if work arrives faster than the workers finish it, the backlog grows forever.",
    ],
    start: () =>
      build([...entry(2000, 0, 4), ["transcoder", "service", 740, 140, { label: "Transcoder", replicas: 50, capacity: 50, latencyMs: 2000 }]], [["users", "lb"], ["lb", "api"], ["api", "transcoder"]]),
    goals: [goals.allSucceed(), goals.writeLatencyUnder(100), goals.noBacklog()],
    hints: ["Delete the arrow from the API to the Transcoder.", "Add a Queue and a Workers block: API → Queue → Workers.", "Each worker finishes 50 jobs a second. 2,000 jobs a second needs how many?"],
    solution: () =>
      build(
        [...entry(2000, 0, 4), ["q", "queue", 740, 140, { label: "Jobs (Kafka)" }], ["workers", "worker", 1000, 140, { label: "Transcode workers", replicas: 45, capacity: 50, latencyMs: 2000 }]],
        [["users", "lb"], ["lb", "api"], ["api", "q"], ["q", "workers"]],
      ),
    why: [
      "The user now waits only for the API and the queue write: a few tens of milliseconds.",
      "45 workers × 50 jobs a second = 2,250 a second of capacity for 2,000 arriving, so the backlog drains instead of growing.",
      "The trade: the result isn't ready when the request returns, so the client polls or gets notified when the job finishes.",
    ],
    say: "Transcoding is slow, so I wouldn't do it in the request. The API writes a job to a queue and returns, workers consume it, and the client is notified when it's done. I'd scale workers on queue depth.",
  },
  {
    id: "no-spof",
    short: "No SPOF",
    title: "Survive losing any machine",
    concept: "Redundancy and single points of failure",
    minutes: 5,
    intro: [
      "Interviewers always ask: what happens if this box dies? A single point of failure is any block whose loss takes the system down.",
      "Run the chaos test in the results panel. It removes one machine at a time, and shows you every block that's a single point of failure and every pool that's too small to absorb a loss.",
      "Two copies isn't always enough: if two copies run at 90% and one dies, the other gets 180%. Size pools for N+1.",
      "Also watch the cache: when Redis dies, every read falls through to the database at once.",
    ],
    start: () =>
      build(
        [
          ["users", "client", 0, 140, { label: "Users", rps: 2000, readRatio: 0.9 }],
          ["lb", "load_balancer", 240, 140, { label: "Load balancer", replicas: 1 }],
          ["api", "service", 480, 140, { label: "API", replicas: 2 }],
          ["cache", "cache", 740, 40, { label: "Redis", replicas: 1, hitRate: 0.9 }],
          ["db", "database", 740, 220, { label: "Postgres" }],
        ],
        [["users", "lb"], ["lb", "api"], ["api", "cache"], ["api", "db"]],
      ),
    goals: [goals.allSucceed(), goals.survivesAnyLoss()],
    hints: ["Run the chaos test and fix the worst line first.", "A second database copy here stands for a standby that takes over when the primary dies.", "After losing one API copy, can the rest carry 2,000 requests a second?"],
    solution: () =>
      build(
        [
          ["users", "client", 0, 140, { label: "Users", rps: 2000, readRatio: 0.9 }],
          ["lb", "load_balancer", 240, 140, { label: "Load balancer", replicas: 2 }],
          ["api", "service", 480, 140, { label: "API", replicas: 4 }],
          ["cache", "cache", 740, 40, { label: "Redis", replicas: 2, hitRate: 0.9 }],
          ["db", "database", 740, 220, { label: "Postgres (primary + standby)", replicas: 2 }],
        ],
        [["users", "lb"], ["lb", "api"], ["api", "cache"], ["api", "db"]],
      ),
    why: [
      "Every block now has a spare, and every pool can lose a member and still carry the load (4 API copies → 3 still give 3,000 a second for 2,000 of traffic).",
      "Losing Redis is survivable because the database has the headroom to take every read while the cache comes back. Take Redis down yourself and watch the database's load jump.",
    ],
    say: "Everything runs at least two-wide across availability zones and is sized N+1. Postgres has a synchronous standby with automatic failover, and if Redis is lost the database can absorb the misses while it warms up.",
  },
  {
    id: "game-day",
    short: "Game day",
    title: "Game day: 10× traffic",
    concept: "Putting it together on a budget",
    minutes: 8,
    intro: [
      "Super Bowl Sunday: traffic is 10 times normal and 95% of it is people reading the same odds pages. The system was sized for a normal day.",
      "You could scale every tier by 10, but the budget won't allow it. Stop the work before it reaches expensive blocks instead: a CDN at the edge answers repeated reads before they reach your servers, and the cache shields the database.",
      "Hit every goal, including headroom, under budget.",
    ],
    start: () =>
      build(
        [
          ["users", "client", 0, 140, { label: "Fans", rps: 20000, readRatio: 0.95 }],
          ["lb", "load_balancer", 480, 140, { label: "Load balancer" }],
          ["api", "service", 720, 140, { label: "API", replicas: 4 }],
          ["cache", "cache", 980, 40, { label: "Redis", hitRate: 0.8 }],
          ["db", "database", 980, 220, { label: "Postgres" }],
        ],
        [["users", "lb"], ["lb", "api"], ["api", "cache"], ["api", "db"]],
      ),
    goals: [goals.allSucceed(0.999), goals.everyBlockUnder(0.8), goals.costAtMost(3000)],
    hints: ["Put a CDN between Fans and the load balancer (Fans → CDN → Load balancer).", "Raise the Redis hit rate: odds pages are very cacheable.", "Then size the API and the database for what's left, under 80% busy."],
    solution: () =>
      build(
        [
          ["users", "client", 0, 140, { label: "Fans", rps: 20000, readRatio: 0.95 }],
          ["cdn", "cdn", 240, 140, { label: "CDN", hitRate: 0.6 }],
          ["lb", "load_balancer", 480, 140, { label: "Load balancer" }],
          ["api", "service", 720, 140, { label: "API", replicas: 12 }],
          ["cache", "cache", 980, 40, { label: "Redis", hitRate: 0.9 }],
          ["db", "database", 980, 220, { label: "Postgres", replicas: 2 }],
        ],
        [["users", "cdn"], ["cdn", "lb"], ["lb", "api"], ["api", "cache"], ["api", "db"]],
      ),
    why: [
      "The CDN answers 60% of reads at the edge, so the API sees about 8,600 requests a second instead of 20,000: 12 copies instead of about 28.",
      "Redis at 90% keeps reads off Postgres; what's left on the database is mostly the 1,000 writes a second, which is why it still needs two.",
      "Each layer that answers early makes everything behind it cheaper. That's the shape of most high-read systems.",
    ],
    say: "For the spike I'd stop reads as early as possible: CDN for the cacheable odds pages with a short TTL, Redis behind the API, then size the API and database for what's left with headroom. Writes are the part I can't cache, so I'd make sure the database is sized for those.",
  },
];
