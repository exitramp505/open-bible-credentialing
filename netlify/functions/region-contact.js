import { adminClient, json } from "./_reference-server.js";

export default async (request) => {
  if (request.method !== "GET") return json(405, { error: "Method not allowed." });
  try {
    const regionCode = new URL(request.url).searchParams.get("region") || "";
    if (!regionCode) return json(400, { error: "Region is required." });
    const supabase = adminClient();
    const { data, error } = await supabase.rpc("server_public_region_contact", { p_region_code: regionCode });
    if (error) throw error;
    if (!data) return json(404, { error: "Region contact was not found." });
    return json(200, data);
  } catch (error) {
    console.error("region-contact", error);
    return json(500, { error: "Could not load regional contact information." });
  }
};
