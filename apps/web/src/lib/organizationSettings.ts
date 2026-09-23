import { requireSupabase } from "./supabase";

export type DistrictDirectorAssignment = {
  userId: string;
  name: string;
  email: string;
  status: "active" | "invited";
};

export type MasterDistrictSetting = {
  regionId: string;
  regionCode: string;
  regionName: string;
  districtId: string;
  districtCode: string;
  districtName: string;
  active: boolean;
  directors: DistrictDirectorAssignment[];
};

export async function getMasterDistrictSettings() {
  const client = requireSupabase();
  const { data, error } = await client.rpc("current_master_district_settings");
  if (error) throw error;
  return (Array.isArray(data) ? data : []) as MasterDistrictSetting[];
}

export async function saveMasterDistrictName(districtId: string, name: string) {
  const client = requireSupabase();
  const { error } = await client.rpc("save_master_district_name", {
    p_district_id: districtId,
    p_name: name
  });
  if (error) throw error;
}
