// A player's recent Chess.com games, from Chess.com's public API (it allows browser requests).
// Single game links can't be opened from the browser (Chess.com blocks that), so we go by username.
import { parseGame } from "@chessart/render";

export interface FoundGame {
  pgn: string;
  white: string;
  black: string;
  result: string; // "1-0" | "0-1" | "1/2-1/2" | "*"
  moves: number; // full moves
  speed?: string; // "Blitz", "Rapid"…
  date?: Date;
  url?: string;
  you: "w" | "b"; // which side the searched player had
}

interface ApiGame {
  pgn?: string;
  url?: string;
  time_class?: string;
  end_time?: number;
  rules?: string;
  white?: { username?: string };
}

const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// Accepts a username, "@name", or a profile link (chess.com/member/name).
export function chesscomUser(text: string): string | null {
  const value = text.trim();
  const profile = /chess\.com\/(?:member|players?)\/([A-Za-z0-9_-]+)/i.exec(value);
  if (profile) return profile[1]!;
  if (/chess\.com\//i.test(value)) return null; // a game link: can't be opened by username
  const name = value.replace(/^@/, "");
  return /^[A-Za-z0-9_-]{3,25}$/.test(name) ? name : null;
}

export async function chesscomGames(user: string, max = 12, get: typeof fetch = fetch): Promise<FoundGame[]> {
  const res = await get(`https://api.chess.com/pub/player/${encodeURIComponent(user.toLowerCase())}/games/archives`);
  if (res.status === 404) throw new Error(`We couldn't find "${user}" on Chess.com.`);
  if (!res.ok) throw new Error("Chess.com didn't answer. Try again, or paste the game's PGN instead.");
  const { archives = [] } = (await res.json()) as { archives?: string[] };
  const found: FoundGame[] = [];
  // Newest months first; three months is plenty for "a game I played recently".
  for (const month of archives.slice(-3).reverse()) {
    if (found.length >= max) break;
    const r = await get(month);
    if (!r.ok) continue;
    const { games = [] } = (await r.json()) as { games?: ApiGame[] };
    for (const g of games.slice().reverse()) {
      if (found.length >= max) break;
      if (!g.pgn || (g.rules && g.rules !== "chess")) continue;
      try {
        const game = parseGame(g.pgn);
        if (!game.moves.length) continue;
        found.push({
          pgn: g.pgn,
          white: game.tags.White ?? "White",
          black: game.tags.Black ?? "Black",
          result: game.result,
          moves: Math.ceil(game.moves.length / 2),
          speed: g.time_class ? title(g.time_class) : undefined,
          date: g.end_time ? new Date(g.end_time * 1000) : undefined,
          url: g.url,
          you: (g.white?.username ?? "").toLowerCase() === user.toLowerCase() ? "w" : "b",
        });
      } catch {
        // skip games the parser can't read
      }
    }
  }
  if (!found.length) throw new Error(`No recent games found for "${user}" on Chess.com.`);
  return found;
}

// "Won · 34 moves" and "hikaru v magnus · Blitz · yesterday" for a game card.
export function describe(g: FoundGame, now = new Date()): { headline: string; detail: string } {
  let outcome = g.result === "1/2-1/2" ? "Draw" : g.result === "*" ? "Unfinished" : "";
  if (!outcome) outcome = (g.result === "1-0") === (g.you === "w") ? "Won" : "Lost";
  const when = g.date ? relative(g.date, now) : "";
  return {
    headline: `${outcome} · ${g.moves} moves`,
    detail: [`${g.white} v ${g.black}`, g.speed, when].filter(Boolean).join(" · "),
  };
}

function relative(d: Date, now: Date): string {
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(now) - day(d)) / 86400000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: d.getFullYear() === now.getFullYear() ? undefined : "numeric" });
}
