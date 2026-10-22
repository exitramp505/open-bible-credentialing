import { formatUsPhone } from "@shared/phone.js";

type PhoneInputProps = {
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  id?: string;
  name?: string;
  autoComplete?: string;
};

export default function PhoneInput({ value, onChange, required = false, id, name, autoComplete = "tel" }: PhoneInputProps) {
  return (
    <input
      id={id}
      name={name}
      type="tel"
      inputMode="tel"
      autoComplete={autoComplete}
      value={formatUsPhone(value)}
      placeholder="(555) 123-4567"
      maxLength={14}
      required={required}
      pattern={required ? "\\([0-9]{3}\\) [0-9]{3}-[0-9]{4}" : undefined}
      title="Enter a full 10-digit phone number."
      onChange={(event) => onChange(formatUsPhone(event.target.value))}
    />
  );
}
