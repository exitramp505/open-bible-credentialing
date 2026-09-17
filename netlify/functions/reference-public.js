import { adminClient, json } from "./_reference-server.js";

export default async (request) => {
  if (request.method !== "GET") return json(405, { error: "GET only" });
  const token = new URL(request.url).searchParams.get("token") || "";
  if (!token || token.length < 32) return json(404, { error: "This reference link is unavailable." });
  try {
    const supabase = adminClient();
    const { data, error } = await supabase.rpc("server_reference_public_context", { p_token: token });
    if (error) throw error;
    if (!data) return json(404, { error: "This reference link may have expired, been replaced, or already been completed." });
    return json(200, data);
  } catch (err) {
    return json(400, { error: err instanceof Error ? err.message : "This reference link is unavailable." });
  }
};

export const config = { path: "/api/reference-public" };
