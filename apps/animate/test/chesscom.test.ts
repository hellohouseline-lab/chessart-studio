import { describe as group, expect, it } from "vitest";
import { classicGames } from "@chessart/render";
import { chesscomGames, chesscomUser, describe } from "../src/chesscom";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const immortal = classicGames["The Immortal Game"]!;

group("chesscomUser", () => {
  it("takes a username, @name or profile link, and refuses a game link", () => {
    expect(chesscomUser(" Hikaru ")).toBe("Hikaru");
    expect(chesscomUser("@magnus_c")).toBe("magnus_c");
    expect(chesscomUser("https://www.chess.com/member/hikaru")).toBe("hikaru");
    expect(chesscomUser("https://www.chess.com/game/live/123456789")).toBeNull();
    expect(chesscomUser("no spaces please")).toBeNull();
  });
});

group("chesscomGames", () => {
  it("lists newest games first, skips variants, and knows which side you played", async () => {
    const calls: string[] = [];
    const get = (async (url: string) => {
      calls.push(url);
      if (url.endsWith("/archives")) return json({ archives: ["m/2026/11", "m/2026/12"] });
      if (url === "m/2026/12")
        return json({
          games: [
            { pgn: immortal, url: "g1", time_class: "blitz", end_time: 1, rules: "chess", white: { username: "Anderssen" } },
            { pgn: immortal, url: "g2", rules: "chess960", white: { username: "x" } },
          ],
        });
      return json({ games: [{ pgn: immortal, url: "g0", rules: "chess", white: { username: "someone" } }] });
    }) as typeof fetch;
    const games = await chesscomGames("Anderssen", 12, get);
    expect(calls[0]).toContain("/player/anderssen/games/archives");
    expect(games.map((g) => g.url)).toEqual(["g1", "g0"]);
    expect(games[0]!.you).toBe("w");
    expect(games[0]!.speed).toBe("Blitz");
    expect(games[1]!.you).toBe("b");
  });

  it("says plainly when the player doesn't exist", async () => {
    const get = (async () => json({}, 404)) as unknown as typeof fetch;
    await expect(chesscomGames("nobody", 12, get)).rejects.toThrow(/couldn't find "nobody"/);
  });
});

group("describe", () => {
  it("reads a win from the searched player's side", () => {
    const now = new Date(2026, 11, 5, 12);
    const g = { pgn: "", white: "a", black: "b", result: "0-1", moves: 30, you: "b" as const, speed: "Rapid", date: new Date(2026, 11, 4, 20) };
    expect(describe(g, now)).toEqual({ headline: "Won · 30 moves", detail: "a v b · Rapid · yesterday" });
  });
});
