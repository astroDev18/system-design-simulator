import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadProblems } from "../src/problems/library.js";
import { detectProblem } from "../src/problems/detect.js";

const dir = join(import.meta.dirname, "..", "problems");
const problems = loadProblems(Object.fromEntries(readdirSync(dir).map((f) => [f, readFileSync(join(dir, f), "utf8")])));
const detect = (t: string) => detectProblem(t, problems)?.id;

describe("detectProblem", () => {
  it("matches what interviewers actually say", () => {
    expect(detect("Today I'd like you to design a URL shortener, something like bitly")).toBe("url-shortener");
    expect(detect("Let's design live odds for in-play betting during a match")).toBe("live-odds");
    expect(detect("How would you build a wallet with deposits and a ledger")).toBe("payments-ledger");
  });
  it("catches names speech-to-text splits into words (the exact transcript from a real solo mock)", () => {
    const heard = "Hello Let's design a ticket master. Ticket master is an online platform that allows users to purchase tickets for concerts, sports events, theaters and other live entertainment.";
    expect(detect(heard)).toBe("ticketmaster");
    expect(detect("Let's design you tube for uploading and watching videos")).toBe("youtube");
  });
  it("finds the new problems by their product names", () => {
    expect(detect("Design Dropbox")).toBe("dropbox");
    expect(detect("How would you build Uber?")).toBe("uber");
    expect(detect("Design an online judge like LeetCode")).toBe("leetcode");
  });
  it("stays quiet on small talk", () => {
    expect(detect("Hi, how's your day going? Great, let's get started")).toBeUndefined();
  });
});
