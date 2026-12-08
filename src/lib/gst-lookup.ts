import {
  extractStateFromGstin,
  validateGstinFormat,
} from "./indian-states";

export interface GstinLookupResult {
  gstin: string;
  legal_name: string;
  trade_name: string;
  billing_address: string;
  city: string;
  state: string;
  state_code: string;
  pincode: string;
  status: string;
  source: "saved_client" | "live_api" | "mock_registry" | "gstin_decoded";
}

const MOCK_GST_DIRECTORY: Record<string, Omit<GstinLookupResult, "source">> = {
  "27AAACA8821B1Z2": {
    gstin: "27AAACA8821B1Z2",
    legal_name: "Apex Industrial Automation Pvt. Ltd.",
    trade_name: "Apex Automation",
    billing_address: "Plot B-14, MIDC Chakan Industrial Area, Phase II",
    city: "Pune",
    state: "Maharashtra",
    state_code: "27",
    pincode: "410501",
    status: "Active",
  },
  "29AABCH5542D1Z8": {
    gstin: "29AABCH5542D1Z8",
    legal_name: "Horizon Cloud & Infra Systems LLP",
    trade_name: "Horizon Cloud",
    billing_address: "Level 7, Prestige Meridian II, MG Road",
    city: "Bengaluru",
    state: "Karnataka",
    state_code: "29",
    pincode: "560001",
    status: "Active",
  },
  "27AAACZ3210F1Z9": {
    gstin: "27AAACZ3210F1Z9",
    legal_name: "Zenith Precision Engineering Works",
    trade_name: "Zenith Precision",
    billing_address: "Gala 12, Wagle Industrial Estate, Road No. 16",
    city: "Thane",
    state: "Maharashtra",
    state_code: "27",
    pincode: "400604",
    status: "Active",
  },
  "07AAACB9912K1Z4": {
    gstin: "07AAACB9912K1Z4",
    legal_name: "Bharat MedTech & Diagnostics Pvt. Ltd.",
    trade_name: "Bharat MedTech",
    billing_address: "45 Okhla Industrial Estate, Phase III",
    city: "New Delhi",
    state: "Delhi",
    state_code: "07",
    pincode: "110020",
    status: "Active",
  },
  "24AAACS4421E1Z7": {
    gstin: "24AAACS4421E1Z7",
    legal_name: "Surya Textiles & Exports Limited",
    trade_name: "Surya Exports",
    billing_address: "102 Ring Road Textile Market, Sahara Darwaja",
    city: "Surat",
    state: "Gujarat",
    state_code: "24",
    pincode: "395002",
    status: "Active",
  },
  "33AAACT7102Q1Z1": {
    gstin: "33AAACT7102Q1Z1",
    legal_name: "Trident Mobility & Components India Pvt. Ltd.",
    trade_name: "Trident Components",
    billing_address: "Plot 28, Guindy Industrial Estate",
    city: "Chennai",
    state: "Tamil Nadu",
    state_code: "33",
    pincode: "600032",
    status: "Active",
  },
  "36AAACK6291P1Z3": {
    gstin: "36AAACK6291P1Z3",
    legal_name: "Kaveri BioPharma Solutions LLP",
    trade_name: "Kaveri BioPharma",
    billing_address: "Tower B, Mindspace Cyberabad, Madhapur",
    city: "Hyderabad",
    state: "Telangana",
    state_code: "36",
    pincode: "500081",
    status: "Active",
  },
};

const STATE_CITY_DEFAULTS: Record<string, { city: string; pincode: string; address: string }> = {
  "07": { city: "New Delhi", pincode: "110001", address: "Connaught Place Commercial Block" },
  "09": { city: "Noida", pincode: "201301", address: "Sector 62 Institutional Area" },
  "19": { city: "Kolkata", pincode: "700091", address: "Salt Lake Sector V" },
  "24": { city: "Ahmedabad", pincode: "380015", address: "SG Highway Corporate Park" },
  "27": { city: "Mumbai", pincode: "400001", address: "Nariman Point Business District" },
  "29": { city: "Bengaluru", pincode: "560001", address: "MG Road Commercial Tower" },
  "32": { city: "Kochi", pincode: "682030", address: "Infopark Phase I" },
  "33": { city: "Chennai", pincode: "600032", address: "Guindy Industrial Estate" },
  "36": { city: "Hyderabad", pincode: "500081", address: "HITEC City, Madhapur" },
};

/**
 * Modular GSTIN Verification Hook:
 * 1) Checks optional live GST Verification endpoint configured via env (`GST_API_URL` & `GST_API_KEY`).
 * 2) Falls back cleanly to a realistic mock GST registry + deterministic GSTIN state-code decoder.
 */
export async function lookupGstinDetails(rawGstin: string): Promise<{
  valid: boolean;
  error?: string;
  data?: GstinLookupResult;
}> {
  const gstin = rawGstin.trim().toUpperCase();

  if (!validateGstinFormat(gstin)) {
    return {
      valid: false,
      error: "Invalid 15-character GSTIN format (e.g. 27AAACA8821B1Z2)",
    };
  }

  // 1. Optional live API integration hook
  const liveUrl = process.env.GST_API_URL;
  const liveKey = process.env.GST_API_KEY;
  if (liveUrl) {
    try {
      const endpoint = liveUrl.replace("{gstin}", encodeURIComponent(gstin));
      const res = await fetch(endpoint, {
        headers: liveKey
          ? { Authorization: `Bearer ${liveKey}`, "x-api-key": liveKey }
          : undefined,
        cache: "no-store",
      });
      if (res.ok) {
        const json = await res.json();
        const taxpayer = json?.data ?? json;
        if (taxpayer && (taxpayer.lgnm || taxpayer.legal_name)) {
          const stateInfo = extractStateFromGstin(gstin);
          return {
            valid: true,
            data: {
              gstin,
              legal_name: taxpayer.lgnm || taxpayer.legal_name,
              trade_name: taxpayer.tradeNam || taxpayer.trade_name || taxpayer.lgnm,
              billing_address: taxpayer.pradr?.adr || taxpayer.billing_address || "",
              city: taxpayer.pradr?.addr?.loc || taxpayer.city || "",
              state: taxpayer.pradr?.addr?.stcd || stateInfo?.name || "",
              state_code: stateInfo?.code || gstin.slice(0, 2),
              pincode: taxpayer.pradr?.addr?.pncd || taxpayer.pincode || "",
              status: taxpayer.sts || "Active",
              source: "live_api",
            },
          };
        }
      }
    } catch {
      // Gracefully fall back to mock directory / GSTIN decoder
    }
  }

  // 2. Mock Registry lookup
  if (MOCK_GST_DIRECTORY[gstin]) {
    return {
      valid: true,
      data: {
        ...MOCK_GST_DIRECTORY[gstin],
        source: "mock_registry",
      },
    };
  }

  // 3. Deterministic GSTIN State + PAN decoder fallback for any valid 15-digit GSTIN
  const stateInfo = extractStateFromGstin(gstin);
  if (!stateInfo) {
    return {
      valid: false,
      error: `Unrecognized GST state code "${gstin.slice(0, 2)}"`,
    };
  }

  const pan = gstin.slice(2, 12);
  const entityTypeChar = pan[3];
  const suffix =
    entityTypeChar === "C"
      ? "Pvt. Ltd."
      : entityTypeChar === "F"
      ? "LLP"
      : "Enterprises";
  const cityMeta = STATE_CITY_DEFAULTS[stateInfo.code] ?? {
    city: stateInfo.name,
    pincode: `${stateInfo.code}0001`,
    address: `Commercial Complex, ${stateInfo.name}`,
  };

  return {
    valid: true,
    data: {
      gstin,
      legal_name: `${pan.slice(0, 5)} ${stateInfo.name.split(" ")[0]} Trading ${suffix}`,
      trade_name: `${pan.slice(0, 5)} Traders`,
      billing_address: `Plot 18, ${cityMeta.address}`,
      city: cityMeta.city,
      state: stateInfo.name,
      state_code: stateInfo.code,
      pincode: cityMeta.pincode,
      status: "Active (Mock Autofill)",
      source: "gstin_decoded",
    },
  };
}
