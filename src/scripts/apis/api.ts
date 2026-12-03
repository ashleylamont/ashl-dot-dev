import type ApiCoordinator from "./apiCoordinator.ts";

export abstract class Api<T, R = T[]> {
  protected abstract getRequestUrl(maxItemCount: number): string;
  protected abstract getRequestHeaders(token: string | null): HeadersInit;
  protected requestMethod: "GET" | "POST" = "GET";
  protected needsToken: "spotify" | "none" = "none";

  protected abstract parseResponse(responseData: R): T[];

  protected abstract fallbackItem(): T;

  public constructor(protected readonly apiCoordinator: ApiCoordinator) {}

  public async get(maxItemCount: number = 3): Promise<T[]> {
    try {
      let token: string | null = null;
      if (this.needsToken === "spotify") {
        token = await this.apiCoordinator.getSpotifyToken();
      }
      const requestUrl = this.getRequestUrl(maxItemCount);
      const requestHeaders = this.getRequestHeaders(token);

      const requestResponse: Response = await fetch(requestUrl, {
        headers: {
          Accept: "application/json",
          ...requestHeaders,
        },
        method: this.requestMethod,
      });

      if (!requestResponse.ok) {
        console.warn(`[API:${this.constructor.name}] HTTP ${requestResponse.status}`);
        return [this.fallbackItem()];
      }

      const responseData = await requestResponse.json() as R;

      return this.parseResponse(responseData).slice(0, maxItemCount);
    } catch {
      console.warn(`[API:${this.constructor.name}] Request or response processing failed`);
      return [this.fallbackItem()];
    }
  }
}
