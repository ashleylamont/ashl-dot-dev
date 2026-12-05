import {randomBytes} from "node:crypto";
import type {APIContext} from "astro";
import * as querystring from "node:querystring";
import { SPOTIFY_CLIENT_ID } from "astro:env/server";

import { spotifyRedirectUri } from "../scripts/apis/spotifyToken.ts";

export const prerender = false;

export async function GET({request}: APIContext) {
  const redirectUri = spotifyRedirectUri();
  const canonicalLogin = new URL("/spotify-login", redirectUri);
  if (request.headers.get("host") === `www.${canonicalLogin.hostname}`) {
    return Response.redirect(canonicalLogin, 302);
  }
  const state = randomBytes(16).toString("hex");
  const scope = "user-top-read user-read-private user-read-email";

  return new Response(null, {
    status: 302,
    headers: {
      Location: `https://accounts.spotify.com/authorize?${querystring.stringify({
        response_type: "code",
        client_id: SPOTIFY_CLIENT_ID,
        scope: scope,
        redirect_uri: redirectUri,
        state: state
      })}`,
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      'Set-Cookie': `spotify_auth_state=${state}; Path=/; Max-Age=600; Secure; HttpOnly; SameSite=Lax`
    }
  })
}
