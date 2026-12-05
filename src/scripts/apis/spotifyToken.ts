import { SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, TARGET_URL } from "astro:env/server";

export function spotifyRedirectUri(): string {
  const target = new URL(TARGET_URL);
  if (target.protocol !== "https:") throw new Error("Spotify requires a canonical HTTPS target");
  return new URL("/spotify-callback", target).href;
}

export class SpotifyReauthorizationRequired extends Error {
  constructor() {
    super("Spotify reauthorization required");
  }
}

export async function requestSpotifyToken(fields: URLSearchParams) {
  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    redirect: "error",
    headers: {
      Authorization: `Basic ${Buffer.from(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`).toString("base64")}`,
      Accept: "application/json",
    },
    body: fields,
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    if (response.status === 400 && error?.error === "invalid_grant" &&
        fields.get("grant_type") === "refresh_token") {
      throw new SpotifyReauthorizationRequired();
    }
    throw new Error(`Spotify token endpoint returned ${response.status}`);
  }
  const data = await response.json();
  if (typeof data?.access_token !== "string" || !data.access_token) {
    throw new Error("Spotify token response is missing the access token");
  }
  return {
    accessToken: data.access_token as string,
    refreshToken: data.refresh_token as unknown,
    expiresIn: typeof data.expires_in === "number" && Number.isFinite(data.expires_in)
      ? Math.max(0, data.expires_in) : 0,
  };
}
