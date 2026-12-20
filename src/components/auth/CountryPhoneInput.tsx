import { useMemo } from 'react';
import {
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  type CountryCode,
} from 'libphonenumber-js';
import { Phone } from 'lucide-react';
import { Input, Label } from '@/components/ui/input';

const POPULAR_COUNTRIES: CountryCode[] = ['IN', 'AE', 'US', 'GB', 'SG', 'SA', 'AU', 'CA'];

type CountryOption = {
  code: CountryCode;
  name: string;
  callingCode: string;
};

let cachedCountryOptions: CountryOption[] | null = null;

function getCountryOptions(): CountryOption[] {
  if (cachedCountryOptions) return cachedCountryOptions;

  let displayNames: Intl.DisplayNames | null = null;
  try {
    displayNames = new Intl.DisplayNames(['en'], { type: 'region' });
  } catch {
    displayNames = null;
  }

  const all = getCountries().map((code) => ({
    code,
    name: displayNames?.of(code) || code,
    callingCode: getCountryCallingCode(code),
  }));

  all.sort((a, b) => {
    const aPop = POPULAR_COUNTRIES.indexOf(a.code);
    const bPop = POPULAR_COUNTRIES.indexOf(b.code);
    if (aPop !== -1 && bPop !== -1) return aPop - bPop;
    if (aPop !== -1) return -1;
    if (bPop !== -1) return 1;
    return a.name.localeCompare(b.name);
  });

  cachedCountryOptions = all;
  return all;
}

export function validatePhoneInput(
  countryCode: CountryCode,
  localPhone: string
): { valid: boolean; e164: string | null; formattedNational: string | null } {
  const trimmed = localPhone.trim();
  if (!trimmed) {
    return { valid: false, e164: null, formattedNational: null };
  }
  const parsed = parsePhoneNumberFromString(trimmed, countryCode);
  if (!parsed || !parsed.isValid()) {
    return { valid: false, e164: null, formattedNational: null };
  }
  return {
    valid: true,
    e164: parsed.number,
    formattedNational: parsed.formatInternational(),
  };
}

interface CountryPhoneInputProps {
  countryCode: CountryCode;
  onCountryChange: (code: CountryCode) => void;
  phoneNumber: string;
  onPhoneChange: (value: string) => void;
  disabled?: boolean;
  id?: string;
}

export function CountryPhoneInput({
  countryCode,
  onCountryChange,
  phoneNumber,
  onPhoneChange,
  disabled = false,
  id = 'auth-whatsapp-phone',
}: CountryPhoneInputProps) {
  const options = useMemo(() => getCountryOptions(), []);
  const validation = useMemo(
    () => validatePhoneInput(countryCode, phoneNumber),
    [countryCode, phoneNumber]
  );

  return (
    <div>
      <Label htmlFor={id}>WhatsApp Mobile Number</Label>
      <div className="flex gap-2">
        <select
          aria-label="Country code"
          value={countryCode}
          disabled={disabled}
          onChange={(e) => onCountryChange(e.target.value as CountryCode)}
          className="h-12 max-w-[132px] shrink-0 rounded-2xl border border-[var(--border)] bg-[var(--input-background)] px-2.5 text-xs font-semibold text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)] disabled:opacity-60"
        >
          {options.map((c) => (
            <option key={c.code} value={c.code}>
              {c.code} +{c.callingCode} — {c.name}
            </option>
          ))}
        </select>

        <div className="relative flex-1 min-w-0">
          <Phone className="absolute left-3.5 top-3.5 h-4 w-4 text-[var(--muted-foreground)]" />
          <Input
            id={id}
            type="tel"
            inputMode="tel"
            placeholder="Mobile number"
            value={phoneNumber}
            disabled={disabled}
            onChange={(e) => onPhoneChange(e.target.value)}
            className="pl-10 text-sm"
            autoComplete="tel-national"
          />
        </div>
      </div>

      {phoneNumber.trim().length > 0 && (
        <p
          className={`mt-1.5 text-xs font-medium ${
            validation.valid
              ? 'text-[var(--muted-foreground)]'
              : 'text-red-600 dark:text-red-400'
          }`}
        >
          {validation.valid
            ? `Normalized E.164: ${validation.e164}`
            : 'Enter a valid mobile number for the selected country.'}
        </p>
      )}
    </div>
  );
}
