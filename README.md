# System Design Simulator

[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Practice system design interviews against a simulator that actually runs your diagram.** Draw a design, push traffic through it, take machines down and watch what breaks. A tutor walks through 33 reference answers step by step, and an AI interviewer runs mock rounds and grades each phase.

**[Try it in your browser](https://isaali.codes/system-design-simulator/)**, no install. The hosted copy has everything except the AI interviewer, AI grading and voice answers, which need the local server below.

![The tutor walking through the URL shortener, one step at a time](docs/tutor.png)

Most system design practice is reading answers. This is closer to the real thing. Your boxes and arrows carry load, so a missing cache or a single database shows up as a bottleneck instead of a vague feeling. The reference designs are held to the same standard, and the tests fail if any of them has an idle block or falls over under its own traffic.

## What's in it

| Tab | What it does |
| --- | --- |
| **Today** | An 8-week study plan as a daily track sheet. Each day lists what to do, ticks tasks off as you do them in the other tabs, and logs notes, minutes and confidence. A calendar shows what's done, partly done and missed. |
| **Learn** | Nine modules from fundamentals to production, each with diagrams, lessons and a short test, plus the ten designs worth knowing cold. |
| **Tutor** | Step through a problem the way a strong round goes: requirements, estimates, API, data model, high-level design, deep dives and trade-offs. The reference diagram builds up as you go, and every block and arrow explains why it's there. It can read each step aloud. |
| **Mock interview** | A guided round, one question at a time. Answer by voice or typing, then reveal the strong answer, the points you should have hit and what to draw next. A clock and beat track keep you on pace. |
| **Practice** | A 45-minute round with an AI interviewer that responds when you pause. When you finish, Claude scores every phase against the rubric and compares your diagram with the reference. |
| **Sandbox** | Drag in blocks, connect them, set replicas, capacity and cache hit rate, multiply the traffic and knock blocks over. Each block shows load, utilization and latency, and the panel names the bottleneck. |
| **Labs** | Seven short challenges, one idea each: scale-out, cache-aside, read replicas, sharding, queues, no single point of failure, and a game day on a budget. Each starts from a broken design. |
| **Drills** | Back-of-envelope estimation questions with worked steps, and deep-dive flashcards on spaced repetition. |
| **Answers** | A searchable bank of patterns, technologies and concepts. Each card opens with a one-line answer, then the detail, likely follow-ups and things not to say. |
| **Progress** | Your grades by phase, labs done, cards mastered, estimation accuracy, and one suggested next step aimed at your weakest phase. |

## Quickstart

You need Node 22 or newer.

```bash
git clone https://github.com/astroDev18/system-design-simulator && cd system-design-simulator
npm install
npm run dev        # http://localhost:5273
```

The Tutor, Sandbox, Labs, estimation drills and Answers work with no setup. The AI interviewer, grading and flashcard checking use Claude:

```bash
ant auth login                                  # or:
echo "ANTHROPIC_API_KEY=sk-ant-..." > .env
```

The key stays in the local server and never reaches the browser. Voice answers are transcribed on your machine with Moonshine, and the model downloads once on first use.

## The simulator

It's a steady-state flow model ([`src/sim/simulate.ts`](src/sim/simulate.ts)). Requests per second flow from clients along the arrows. Each block serves up to `replicas × capacity` and drops the rest, while queues hold a growing backlog instead. Latency rises as a block fills, roughly `1 / (1 − utilization)`. Caches answer their hit rate, reads go to read replicas when there are any, and a write costs the primary database three reads.

Every block has a rough monthly cost, so a design has a price. The chaos test removes one machine at a time and reports the worst outcome. Under the results, "Questions you'll get on this board" lists what an interviewer would point at, like an unnamed product, an unlabelled arrow or a consumer that writes nowhere.

It's for reasoning about trade-offs and what breaks first, not for benchmarks.

## Problems

33 problems, from a URL shortener to Ticketmaster, Uber, Google Docs, a web crawler and a payments ledger. Each is one YAML file in [`problems/`](problems) with requirements, estimates, the API, the data model, a reference design, deep dives with ranked options, and a rubric for each phase.

To add one, copy [`problems/url-shortener.yaml`](problems/url-shortener.yaml). `npm test` checks every problem has a valid shape and a rubric for every phase, and that its reference design runs healthy in the simulator with no idle blocks.

## Development

```bash
npm test            # 273 tests: the simulator, every problem and the answer bank
npm run typecheck
npm run app         # build the web app and serve it from the local server
npm run ipad        # serve over https on your Wi-Fi so a tablet can use its mic
```

React 19 and React Flow for the canvas, Vite, a small Node server for Claude and speech-to-text, Zod for the problem schema, and Vitest.

## License

[MIT](LICENSE)
