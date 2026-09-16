import { districtRoutingHint, districtsForRegion } from "@shared/regions.js";

export default function DistrictField({
  id,
  regionCode,
  state,
  value,
  onChange,
  showHint = true
}: {
  id: string;
  regionCode: string | null;
  state?: string;
  value: string;
  onChange: (value: string) => void;
  showHint?: boolean;
}) {
  const options = districtsForRegion(regionCode);
  const hint = showHint ? districtRoutingHint({ regionCode, state, districtName: value || null }) : "";

  return (
    <div className="now-district-field">
      {options.length > 0 ? (
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Select a district</option>
          {value && !options.some((item) => item.label === value) && (
            <option value={value}>{value} (not on official list)</option>
          )}
          {options.map((item) => (
            <option key={item.code} value={item.label}>
              {item.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="District name"
        />
      )}
      {hint && <p className="muted now-hint">{hint}</p>}
    </div>
  );
}
