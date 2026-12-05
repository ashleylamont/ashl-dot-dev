import { afterEach, expect, mock, spyOn, test } from "bun:test";

const owner = "fixture-owner";
mock.module("astro:env/server", () => ({
  SPOTIFY_CLIENT_ID: "fixture-client",
  SPOTIFY_CLIENT_SECRET: "fixture-secret",
  SPOTIFY_REFRESH_TOKEN: "fixture-refresh",
  SPOTIFY_USER_ID: owner,
  TARGET_URL: "https://site.example",
}));
const { GET: login } = await import("../src/pages/spotify-login.ts");
const { GET: callback } = await import("../src/pages/spotify-callback.ts");
const { default: ApiCoordinator } = await import("../src/scripts/apis/apiCoordinator.ts");
const { SpotifyShortTermApi } = await import("../src/scripts/apis/spotifyApi.ts");
afterEach(() => mock.restore());

function callbackContext(query, state = "fixture-state") {
  return {
    request: new Request(`https://site.example/spotify-callback?${query}`),
    cookies: { get: () => ({ value: state }), delete: mock() },
  };
}
const validQuery = "state=fixture-state&code=fixture-code";
const validTokens = { access_token: "fixture-access", refresh_token: "fixture-new-refresh", expires_in: 3600 };

test("login binds the redirect to a short-lived cookie that survives the Spotify navigation", async () => {
  const response = await login({ request: new Request("http://ashl-dot-dev.as-app.svc.cluster.local:4321/spotify-login") });
  const location = new URL(response.headers.get("location"));
  const cookie = response.headers.get("set-cookie");
  expect(location.origin).toBe("https://accounts.spotify.com");
  expect(location.searchParams.get("redirect_uri")).toBe("https://site.example/spotify-callback");
  expect(location.searchParams.get("state")).toMatch(/^[0-9a-f]{32}$/);
  for (const field of [location.searchParams.get("state"), "Secure", "HttpOnly", "SameSite=Lax", "Max-Age=600"]) {
    expect(cookie).toContain(field);
  }
  expect(response.headers.get("cache-control")).toContain("no-store");
});

test("owner bootstrap keeps the code in the POST body and returns an uncached token", async () => {
  const calls = spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json(validTokens))
    .mockResolvedValueOnce(Response.json({ id: owner }));
  const context = callbackContext(validQuery);
  const response = await callback(context);
  const [[endpoint, options], [profile, profileOptions]] = calls.mock.calls;
  expect(endpoint).toBe("https://accounts.spotify.com/api/token");
  const request = new Request(endpoint, options);
  expect(request.method).toBe("POST");
  expect(request.headers.get("content-type")).toContain("application/x-www-form-urlencoded");
  const form = await request.formData();
  expect(form.get("code")).toBe("fixture-code");
  expect(form.get("redirect_uri")).toBe("https://site.example/spotify-callback");
  expect(profile).toBe("https://api.spotify.com/v1/me");
  expect(profileOptions.headers.Authorization).toBe("Bearer fixture-access");
  expect(context.cookies.delete).toHaveBeenCalledWith("spotify_auth_state", { path: "/" });
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  expect(await response.text()).toBe("fixture-new-refresh");
});

test("missing or mismatched state and missing code stop before exchange", async () => {
  const calls = spyOn(globalThis, "fetch");
  for (const context of [callbackContext("code=test"), callbackContext(validQuery, ""), callbackContext("state=wrong&code=test"), callbackContext("state=fixture-state")]) {
    expect((await callback(context)).status).toBe(400);
  }
  expect(calls).not.toHaveBeenCalled();
});

test("profile, transport and malformed token errors never return upstream content", async () => {
  const calls = spyOn(globalThis, "fetch");
  for (const [token, profile, status] of [
    [new Response("sensitive upstream body", {status: 401}), null, 502],
    [Response.json({access_token: "fixture-access"}), null, 502],
    [Response.json(validTokens), Response.json({ id: owner }, {status: 403}), 502],
    [Response.json(validTokens), Response.json({ id: "someone-else" }), 400],
    [new Response("sensitive upstream body"), null, 502],
  ]) {
    calls.mockResolvedValueOnce(token);
    if (profile) calls.mockResolvedValueOnce(profile);
    const response = await callback(callbackContext(validQuery));
    expect(response.status).toBe(status);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.text()).not.toMatch(/sensitive|fixture/);
  }
});

test("widgets share one refresh request and safely fall back on upstream errors", async () => {
  const calls = spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json(validTokens));
  const coordinator = new ApiCoordinator();
  await Promise.all([coordinator.getSpotifyToken(), coordinator.getSpotifyToken()]);
  expect(calls).toHaveBeenCalledTimes(1);
  const [endpoint, options] = calls.mock.calls[0];
  expect(endpoint).toBe("https://accounts.spotify.com/api/token");
  expect(options.body.get("refresh_token")).toBe("fixture-refresh");
  const warn = spyOn(console, "warn").mockImplementation(() => {});
  const api = new SpotifyShortTermApi(coordinator);
  calls.mockResolvedValueOnce(new Response("fixture-private", { status: 401 }));
  calls.mockRejectedValueOnce(new Error("fixture-private"));
  for (let i = 0; i < 2; ++i) expect((await api.get())[0].name).toContain("failed to fetch");
  expect(warn.mock.calls.flat().join(" ")).not.toContain("fixture");
});

test("refreshes access token after expiry and retries transient failures", async () => {
  const time = spyOn(Date, "now").mockReturnValue(1000);
  const calls = spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json(validTokens))
    .mockResolvedValueOnce(new Response("", {status: 503}))
    .mockResolvedValueOnce(Response.json({...validTokens, access_token: "fixture-next"}));
  const coordinator = new ApiCoordinator();
  expect(await coordinator.getSpotifyToken()).toBe("fixture-access");
  expect(await coordinator.getSpotifyToken()).toBe("fixture-access");
  expect(calls).toHaveBeenCalledTimes(1);
  time.mockReturnValue(3601000);
  await expect(coordinator.getSpotifyToken()).rejects.toThrow("503");
  expect(await coordinator.getSpotifyToken()).toBe("fixture-next");
  expect(calls).toHaveBeenCalledTimes(3);
});

test("invalid_grant requires reauthorization without retrying or logging upstream content", async () => {
  const calls = spyOn(globalThis, "fetch").mockResolvedValueOnce(
    Response.json({error: "invalid_grant", error_description: "fixture-private"}, {status: 400}));
  const warn = spyOn(console, "warn").mockImplementation(() => {});
  const coordinator = new ApiCoordinator();
  for (let i = 0; i < 2; i++) {
    await expect(coordinator.getSpotifyToken()).rejects.toThrow("Spotify reauthorization required");
  }
  expect(calls).toHaveBeenCalledTimes(1);
  expect(warn.mock.calls.flat().join(" ")).toContain("invalid_grant");
  expect(warn.mock.calls.flat().join(" ")).not.toContain("fixture");
});

test("public www alias redirects to canonical login before setting a state cookie", async () => {
  const response = await login({ request: new Request("http://internal:4321/spotify-login", {
    headers: { host: "www.site.example" },
  }) });
  expect(response.status).toBe(302);
  expect(response.headers.get("location")).toBe("https://site.example/spotify-login");
  expect(response.headers.get("set-cookie")).toBeNull();
});
