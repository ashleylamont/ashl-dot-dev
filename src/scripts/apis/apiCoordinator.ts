import { SPOTIFY_REFRESH_TOKEN } from "astro:env/server";
import { requestSpotifyToken, SpotifyReauthorizationRequired } from "./spotifyToken.ts";

export default class ApiCoordinator {
  private spotifyTokenPromise: Promise<string> | undefined;
  private accessToken: string | undefined;
  private expiresAt = 0;
  private reauthorizationRequired = false;

  public getSpotifyToken(): Promise<string> {
    if (this.reauthorizationRequired) return Promise.reject(new SpotifyReauthorizationRequired());
    if (this.accessToken && Date.now() < this.expiresAt) return Promise.resolve(this.accessToken);
    this.spotifyTokenPromise ??= requestSpotifyToken(new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: SPOTIFY_REFRESH_TOKEN,
    })).then(({ accessToken, expiresIn }) => {
      this.accessToken = accessToken;
      this.expiresAt = Date.now() + Math.max(0, expiresIn - 60) * 1000;
      return accessToken;
    }).catch((error: unknown) => {
      if (error instanceof SpotifyReauthorizationRequired) {
        this.reauthorizationRequired = true;
        console.warn("Spotify reauthorization required (invalid_grant)");
      }
      throw error;
    }).finally(() => {
      this.spotifyTokenPromise = undefined;
    });
    return this.spotifyTokenPromise;
  }
}

export const apiCoordinator = new ApiCoordinator();
