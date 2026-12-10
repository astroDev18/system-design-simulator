import { describe, it, expect } from "vitest";
import { boardQuestions } from "../src/sim/review.js";
import { simulate } from "../src/sim/simulate.js";
import { build } from "../src/sim/templates.js";

const rules = (d: Parameters<typeof boardQuestions>[0]) => boardQuestions(d).map((q) => q.rule);

describe("board questions", () => {
  it("asks what pushes to a WebSocket gateway when nothing does", () => {
    const d = build(
      [
        ["u", "client", 0, 0, { label: "Users" }],
        ["lb", "load_balancer", 0, 0, { label: "LB", tech: "NLB" }],
        ["ws", "service", 0, 0, { label: "WebSocket gateway", tech: "Go" }],
        ["r", "database", 0, 0, { label: "Redis", tech: "Redis" }],
      ],
      [["u", "lb", undefined, "WSS"], ["lb", "ws", undefined, "TCP"], ["ws", "r", undefined, "GET"]],
    );
    expect(rules(d)).toEqual(["push-path"]);
  });

  it("a push arrow or a pub/sub feed answers it", () => {
    const d = build(
      [
        ["lb", "load_balancer", 0, 0, { label: "LB", tech: "NLB" }],
        ["ws", "service", 0, 0, { label: "WebSocket gateway", tech: "Go" }],
        ["w", "worker", 0, 0, { label: "Delivery", tech: "Go" }],
      ],
      [["lb", "ws", undefined, "TCP"], ["w", "ws", "push", "gRPC push"]],
    );
    expect(rules(d)).toEqual([]);
  });

  it("asks why two load balancers sit in a row, and for unnamed products and unlabelled arrows", () => {
    const d = build(
      [
        ["a", "load_balancer", 0, 0, { label: "L4", tech: "NLB" }],
        ["b", "load_balancer", 0, 0, { label: "L7" }],
      ],
      [["a", "b"]],
    );
    expect(rules(d).sort()).toEqual(["label-arrows", "lb-chain", "name-product"]);
  });

  it("asks where a consumer's output goes and who reads a queue", () => {
    const d = build([["q", "queue", 0, 0, { tech: "Kafka" }], ["w", "worker", 0, 0, { tech: "Go" }]], []);
    expect(rules(d).sort()).toEqual(["consumer-output", "queue-consumer"]);
  });
});

describe("push arrows", () => {
  const design = (gatewayReplicas: number) =>
    build(
      [
        ["u", "client", 0, 0, { rps: 1000, readRatio: 0 }],
        ["gw", "service", 0, 0, { replicas: gatewayReplicas, capacity: 1000 }],
        ["q", "queue", 0, 0, {}],
        ["w", "worker", 0, 0, { replicas: 4, capacity: 1000 }],
      ],
      [["u", "gw"], ["gw", "q"], ["q", "w"], ["w", "gw", "push"]],
    );

  it("may point back up the diagram without making a loop, and adds load to the target", () => {
    const r = simulate(design(4));
    expect(r.warnings.filter((w) => /loop/.test(w.text))).toEqual([]);
    expect(r.nodes.gw!.pushIn).toBe(1000);
    expect(r.nodes.gw!.load).toBe(2000);
    expect(r.totals.successRate).toBe(1);
  });

  it("dropped pushes warn but don't count as failed client requests", () => {
    const r = simulate(design(1.5));
    expect(r.nodes.gw!.status).toBe("overloaded");
    expect(r.warnings.some((w) => /can't take its pushes/.test(w.text))).toBe(true);
    expect(r.totals.successRate).toBe(1);
  });
});
