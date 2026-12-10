import type { Design, DesignNode } from "./model.js";

// The questions an interviewer asks when they look at your diagram. Each one comes from something
// visible on the board: an unnamed product, an arrow with no label, a gateway nothing pushes to.
// Answer every one before you're asked.

export interface BoardQuestion {
  /** Stable rule id, for tests and styling. */
  rule: "name-product" | "lb-chain" | "push-path" | "consumer-output" | "queue-consumer" | "label-arrows";
  question: string;
  /** Why an interviewer asks it. */
  why: string;
  nodeId?: string;
  /** Several blocks share the question (e.g. none of them names a product). */
  nodeIds?: string[];
  edgeIds?: string[];
}

/** Blocks that hold open client connections (WebSocket / SSE / long-poll gateways). */
export const holdsConnections = (n: DesignNode) => n.kind === "service" && /web ?socket|\bwss?\b|\bsse\b|socket|long.?poll|connection gateway/i.test(`${n.label} ${n.tech ?? ""}`);

export function boardQuestions(design: Design): BoardQuestion[] {
  const byId = new Map(design.nodes.map((n) => [n.id, n]));
  const edges = design.edges.filter((e) => byId.has(e.source) && byId.has(e.target));
  const into = (id: string) => edges.filter((e) => e.target === id);
  const outOf = (id: string) => edges.filter((e) => e.source === id);
  const qs: BoardQuestion[] = [];

  for (const n of design.nodes) {
    if (n.kind === "client") continue;

    if (holdsConnections(n)) {
      // Something other than the client-facing path has to deliver updates into the socket.
      const feeds = into(n.id).filter((e) => e.carries === "push" || !["client", "load_balancer"].includes(byId.get(e.source)!.kind));
      if (!feeds.length)
        qs.push({ rule: "push-path", nodeId: n.id, question: `"${n.label}" holds the open connections, but nothing on the diagram sends it updates. When new data arrives, how does it reach the right socket?`, why: "Connection gateways only relay. The board needs the path in: a pub/sub topic the gateway subscribes to, or a worker that looks up the user's gateway and pushes to it." });
    }

    if (n.kind === "worker" && !outOf(n.id).length)
      qs.push({ rule: "consumer-output", nodeId: n.id, question: `"${n.label}" consumes work, then what? Where do its results go?`, why: "A consumer with no arrow out looks like it does nothing. Draw what it writes or calls (a cache, a store, a gateway, an external provider)." });

    if (n.kind === "queue" && !outOf(n.id).length)
      qs.push({ rule: "queue-consumer", nodeId: n.id, question: `Who consumes "${n.label}", and how many consumers per partition?`, why: "A topic nobody reads is a dead end on the board." });
  }

  // One question for every unnamed block, so it doesn't crowd out the rest.
  const unnamed = design.nodes.filter((n) => n.kind !== "client" && !n.tech?.trim());
  if (unnamed.length)
    qs.unshift({ rule: "name-product", nodeIds: unnamed.map((n) => n.id), question: `Which product is ${unnamed.length === 1 ? `"${unnamed[0]!.label}"` : `each of these: ${unnamed.map((n) => `"${n.label}"`).join(", ")}`}, and why over the obvious alternative?`, why: `A generic box invites "which one, and why?". Naming it (e.g. Envoy, Redis Cluster, Kafka) and saying why shows you've run it.` });

  for (const e of edges) {
    const a = byId.get(e.source)!;
    const b = byId.get(e.target)!;
    if (a.kind === "load_balancer" && b.kind === "load_balancer")
      qs.push({ rule: "lb-chain", nodeId: b.id, edgeIds: [e.id], question: `Why two load balancers in a row ("${a.label}" then "${b.label}")? What does each one do that the other can't?`, why: "If one is L4 (TCP, long-lived connections) and the other L7 (HTTP routing, retries), say so; otherwise one proxy can do both and the second is a hop you pay for." });
  }

  const unlabeled = edges.filter((e) => !e.label?.trim());
  if (unlabeled.length)
    qs.push({ rule: "label-arrows", edgeIds: unlabeled.map((e) => e.id), question: `${unlabeled.length} arrow${unlabeled.length > 1 ? "s have" : " has"} no label. For each, what's the protocol and what goes over it?`, why: 'Arrows are where interviewers dig: "WSS: odds deltas", "gRPC PlaceBet", "Kafka odds-updates (by market_id)" each answer a follow-up before it is asked.' });

  return qs;
}
