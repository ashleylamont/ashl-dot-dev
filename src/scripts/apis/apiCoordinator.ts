import { SPOTIFY_REFRESH_TOKEN } from "astro:env/server";
import { requestSpotifyToken } from "./spotifyToken.ts";

export default class ApiCoordinator {
  private spotifyTokenPromise: Promise<string> | undefined;

  public getSpotifyToken(): Promise<string> {
    this.spotifyTokenPromise ??= requestSpotifyToken(new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: SPOTIFY_REFRESH_TOKEN,
    })).then(({ accessToken }) => accessToken);
    return this.spotifyTokenPromise;
  }
}
