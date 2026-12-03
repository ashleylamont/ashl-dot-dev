import { SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET } from "astro:env/server";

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
  if (!response.ok) throw new Error(`Spotify token endpoint returned ${response.status}`);
  const data = await response.json();
  if (typeof data?.access_token !== "string" || !data.access_token) {
    throw new Error("Spotify token response is missing the access token");
  }
  return { accessToken: data.access_token as string, refreshToken: data.refresh_token as unknown };
}
