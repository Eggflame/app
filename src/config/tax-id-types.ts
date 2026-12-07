import type Stripe from "stripe";
import { getCountry } from "@/config/countries";

export const countryTaxIdMap = new Map<
  string,
  Stripe.CustomerCreateTaxIdParams.Type[]
>([
  ["AE", ["ae_trn"]],
  ["AT", ["eu_vat"]],
  ["AU", ["au_abn", "au_arn"]],
  ["BE", ["eu_vat"]],
  ["BG", ["bg_uic"]],
  ["BR", ["br_cnpj", "br_cpf"]],
  [
    "CA",
    ["ca_bn", "ca_gst_hst", "ca_pst_bc", "ca_pst_mb", "ca_pst_sk", "ca_qst"],
  ],
  ["CH", ["ch_vat"]],
  ["CL", ["cl_tin"]],
  ["CY", ["eu_vat"]],
  ["CZ", ["eu_vat"]],
  ["DE", ["eu_vat"]],
  ["DK", ["eu_vat"]],
  ["EE", ["eu_vat"]],
  ["EG", ["eg_tin"]],
  ["ES", ["es_cif", "eu_vat"]],
  ["FI", ["eu_vat"]],
  ["FR", ["eu_vat"]],
  ["GB", ["gb_vat"]],
  ["GE", ["ge_vat"]],
  ["GR", ["eu_vat"]],
  ["HK", ["hk_br"]],
  ["HR", ["eu_vat"]],
  ["HU", ["eu_vat", "hu_tin"]],
  ["ID", ["id_npwp"]],
  ["IE", ["eu_vat"]],
  ["IL", ["il_vat"]],
  ["IN", ["in_gst"]],
  ["IS", ["is_vat"]],
  ["IT", ["eu_vat"]],
  ["JP", ["jp_cn", "jp_rn", "jp_trn"]],
  ["KE", ["ke_pin"]],
  ["KR", ["kr_brn"]],
  ["LI", ["li_uid"]],
  ["LT", ["eu_vat"]],
  ["LU", ["eu_vat"]],
  ["LV", ["eu_vat"]],
  ["MT", ["eu_vat"]],
  ["MX", ["mx_rfc"]],
  ["MY", ["my_frp", "my_itn", "my_sst"]],
  ["NL", ["eu_vat"]],
  ["NO", ["no_vat"]],
  ["NZ", ["nz_gst"]],
  ["PH", ["ph_tin"]],
  ["PL", ["eu_vat"]],
  ["PT", ["eu_vat"]],
  ["RO", ["eu_vat"]],
  ["RU", ["ru_inn", "ru_kpp"]],
  ["SA", ["sa_vat"]],
  ["SE", ["eu_vat"]],
  ["SG", ["sg_gst", "sg_uen"]],
  ["SI", ["eu_vat", "si_tin"]],
  ["SK", ["eu_vat"]],
  ["TH", ["th_vat"]],
  ["TR", ["tr_tin"]],
  ["TW", ["tw_vat"]],
  ["UA", ["ua_vat"]],
  ["US", ["us_ein"]],
  ["ZA", ["za_vat"]],
]);

export function resolveTaxIdType(country: string, taxIdType?: string | null) {
  return (taxIdType || countryTaxIdMap.get(country)?.[0]) as
    | Stripe.CustomerCreateTaxIdParams.Type
    | undefined;
}

export interface TaxIdTypeOption {
  /** Stripe tax id type code, e.g. "eu_vat", "us_ein". */
  code: string;
  /** Human label, e.g. "EU VAT". */
  label: string;
  /** ISO 3166-1 alpha-2 country codes this type is valid for. */
  countries: string[];
  /**
   * Display flag(s). For country-specific types this is the country flag;
   * for the EU-wide `eu_vat` it's the EU flag emoji.
   */
  flag: string;
}

const EU_FLAG = "🇪🇺";

function flagFor(code: string, countries: string[]): string {
  if (code === "eu_vat") return EU_FLAG;
  // Stripe tax id codes are prefixed with the ISO country code, e.g.
  // `us_ein`, `au_abn`. Fall back to the first country in the map otherwise.
  const prefix = code.split("_")[0]?.toUpperCase();
  return (
    getCountry(prefix ?? "")?.flag ?? getCountry(countries[0] ?? "")?.flag ?? ""
  );
}

const byCode = new Map<string, TaxIdTypeOption>();

for (const [country, codes] of countryTaxIdMap.entries()) {
  for (const code of codes) {
    const existing = byCode.get(code);
    if (existing) {
      if (!existing.countries.includes(country)) {
        existing.countries.push(country);
      }
      continue;
    }
    byCode.set(code, {
      code,
      label: code.replace(/_/g, " ").toUpperCase(),
      countries: [country],
      flag: "",
    });
  }
}

for (const option of byCode.values()) {
  option.flag = flagFor(option.code, option.countries);
}

export const TAX_ID_TYPES: TaxIdTypeOption[] = Array.from(byCode.values()).sort(
  (a, b) => a.code.localeCompare(b.code),
);

export function getTaxIdType(code: string): TaxIdTypeOption | undefined {
  return byCode.get(code);
}
