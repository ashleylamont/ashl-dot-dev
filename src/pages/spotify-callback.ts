import type { APIContext } from "astro";
import { SPOTIFY_USER_ID } from "astro:env/server";
import { requestSpotifyToken, spotifyRedirectUri } from "../scripts/apis/spotifyToken.ts";

export const prerender = false;

function reply(body: string, status: number) {
  return new Response(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "Content-Type": "text/plain; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function GET({ cookies, request }: APIContext) {
  const url = new URL(request.url);
  const state = cookies.get("spotify_auth_state")?.value;
  if (!state || state !== url.searchParams.get("state")) {
    return reply("Invalid state", 400);
  }
  cookies.delete("spotify_auth_state", { path: "/" });
  const code = url.searchParams.get("code");
  if (!code) return reply("Missing authorization code", 400);
  if (!SPOTIFY_USER_ID) return reply("Spotify owner is not configured", 503);

  try {
    const { accessToken, refreshToken } = await requestSpotifyToken(new URLSearchParams({
      code,
      redirect_uri: spotifyRedirectUri(),
      grant_type: "authorization_code",
    }));
    if (typeof refreshToken !== "string" || !refreshToken) return reply("Spotify token unavailable", 502);
    const profile = await fetch("https://api.spotify.com/v1/me", {
      headers: { Authorization: `Bearer ${accessToken}` },
      redirect: "error",
    });
    if (!profile.ok) return reply("Spotify profile unavailable", 502);
    const user = await profile.json();
    if (user?.id !== SPOTIFY_USER_ID) return reply("Invalid user. Log in as site owner.", 400);
    return reply(refreshToken, 200);
  } catch {
    return reply("Spotify authorization unavailable", 502);
  }
}
