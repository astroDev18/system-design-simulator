import { loadBank } from "../../src/bank/library";
import { PROBLEMS } from "./problems";

// The answer bank ships as YAML in /bank, like the problems.
const files = import.meta.glob("../../bank/*.yaml", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
export const BANK = loadBank(Object.fromEntries(Object.entries(files).map(([k, v]) => [k.split("/").pop()!, v])), PROBLEMS);
export const cardById = (id: string) => BANK.find((c) => c.id === id);
