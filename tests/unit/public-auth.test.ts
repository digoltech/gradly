import { describe, expect, it } from "vitest";
import { passwordScore } from "@/modules/auth/password-strength";
import { stackList, weeks } from "@/modules/admissions/program-card";

describe("F01 password strength hint", () => {
  it("never rates a password below the server's 12-character minimum as acceptable", () => {
    expect(passwordScore("")).toBe(0);
    expect(passwordScore("Sh0rt!pass")).toBe(1);
    expect(passwordScore("abcdefghijkl")).toBe(2);
    expect(passwordScore("Abcdefghijk1")).toBe(3);
    expect(passwordScore("Correct-Horse-Battery-9")).toBe(4);
  });
});

describe("public program cards", () => {
  it("splits the free-text stack into chips and pluralises duration", () => {
    expect(stackList("Python, Django\nSQL;  | Git")).toEqual([
      "Python",
      "Django",
      "SQL",
      "Git",
    ]);
    expect(stackList("")).toEqual([]);
    expect(weeks(1)).toBe("1 week");
    expect(weeks(12)).toBe("12 weeks");
  });
});
