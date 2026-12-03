import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};
const json = (d: unknown, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const EXACT_BASE = "https://start.exactonline.nl/api";
const MB_BASE = "https://moneybird.com/api/v2";

// Zelfde token-logica als exact-sync-invoices (refresh via exact-auth)
async function getValidToken(supabase: any, bv_id: string, supabaseUrl: string, anonKey: string) {
  const { data: row } = await supabase.from("exact_tokens").select("*").eq("bv_id", bv_id).maybeSingle();
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now() + 60_000) {
    const r = await fetch(`${supabaseUrl}/functions/v1/exact-auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${anonKey}` },
      body: JSON.stringify({ bv_id }),
    });
    if (!r.ok) return null;
    const { data: upd } = await supabase.from("exact_tokens").select("*").eq("bv_id", bv_id).maybeSingle();
    return upd;
  }
  return row;
}

async function exactAll(url: string, token: string) {
  const out: any[] = [];
  let next: string | null = url;
  while (next) {
    const r = await fetch(next, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } });
    if (r.status === 429) { await new Promise((x) => setTimeout(x, 1000)); continue; }
    if (!r.ok) throw new Error(`Exact ${r.status}: ${await r.text()}`);
    const j = await r.json();
    out.push(...(j.d?.results ?? []));
    next = j.d?.__next ?? null;
  }
  return out;
}

async function mbAll(path: string, token: string, params: Record<string, string> = {}, paginate = true) {
  const out: any[] = [];
  let page = 1;
  while (true) {
    const qs = new URLSearchParams({ ...params, ...(paginate ? { page: String(page), per_page: "100" } : {}) });
    const r = await fetch(`${MB_BASE}/${path}?${qs}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } });
    if (r.status === 429) { await new Promise((x) => setTimeout(x, 2000)); continue; }
    if (!r.ok) throw new Error(`Moneybird ${r.status}: ${await r.text()}`);
    const items = await r.json();
    out.push(...items);
    if (!paginate || items.length < 100) break;
    page++;
  }
  return out;
}

const ymd = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, "");
const num = (v: any) => (v == null || v === "" ? null : Number(v));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
    const supabase = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    // Auth: alleen ingelogde admins
    const auth = req.headers.get("Authorization")?.replace("Bearer ", "") ?? "";
    const { data: u } = await supabase.auth.getUser(auth);
    if (!u?.user) return json({ error: "Niet ingelogd" }, 401);
    const { data: prof } = await supabase.from("user_profiles").select("role").eq("id", u.user.id).maybeSingle();
    if (prof?.role !== "admin") return json({ error: "Alleen admins" }, 403);

    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? "sync");
    const bv_id = String(body.bv_id ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(bv_id)) return json({ error: "bv_id ongeldig" }, 400);

    const { data: bv } = await supabase.from("bv").select("*").eq("id", bv_id).maybeSingle();
    if (!bv) return json({ error: "BV niet gevonden" }, 404);

    // ── Exact-opties voor de mappingschermen ──
    if (action === "exact_options") {
      const tok = await getValidToken(supabase, bv_id, SUPABASE_URL, ANON);
      if (!tok) return json({ error: "Geen geldige Exact-koppeling voor deze BV" }, 400);
      const div = bv.exact_division_code ?? tok.division;
      const [gl, vat, jr] = await Promise.all([
        exactAll(`${EXACT_BASE}/v1/${div}/financial/GLAccounts?$select=ID,Code,Description&$orderby=Code`, tok.access_token),
        exactAll(`${EXACT_BASE}/v1/${div}/vat/VATCodes?$select=ID,Code,Description,Percentage`, tok.access_token),
        exactAll(`${EXACT_BASE}/v1/${div}/financial/Journals?$select=Code,Description,Type`, tok.access_token),
      ]);
      return json({
        glAccounts: gl.map((g) => ({ id: g.ID, code: String(g.Code).trim(), naam: g.Description })),
        vatCodes: vat.map((v) => ({ id: v.ID, code: String(v.Code).trim(), naam: v.Description, percentage: v.Percentage })),
        journals: jr.map((j) => ({ code: String(j.Code).trim(), naam: j.Description, type: j.Type })),
      });
    }

    if (action !== "sync") return json({ error: "Onbekende actie" }, 400);

    const MB = Deno.env.get("MONEYBIRD_TOKEN");
    if (!MB) return json({ error: "MONEYBIRD_TOKEN ontbreekt" }, 500);
    const admin = bv.moneybird_administration_id;
    if (!admin) return json({ error: "Geen Moneybird-administratie-ID ingesteld" }, 400);
    const today = new Date();
    const startRaw = bv.moneybird_startdatum ? new Date(bv.moneybird_startdatum) : new Date();
    const start = Number.isNaN(startRaw.getTime()) ? new Date() : startRaw;
    const includeOlder = body.include_older === true;

    // Moneybird staat maximaal 10 jaar per periode toe
    const MAX_PERIOD_MS = 10 * 365 * 864e5;
    const periodEnd = new Date(today.getTime() + 365 * 864e5);
    const period = (from: Date) => {
      const earliest = new Date(periodEnd.getTime() - MAX_PERIOD_MS);
      const safe = from.getTime() < earliest.getTime() ? earliest : from;
      return `period:${ymd(safe)}..${ymd(periodEnd)}`;
    };
    const twoYearsAgo = new Date(today.getFullYear() - 2, today.getMonth(), today.getDate());

    // Facturen ophalen: vanaf startdatum tot over een jaar, incl. betaalde
    const invoices = await mbAll(`${admin}/sales_invoices.json`, MB, {
      filter: `state:open|late|paid,${period(start)}`,
    });
    if (includeOlder) {
      // Ook oudere open/late facturen, over de laatste twee jaar
      const older = await mbAll(`${admin}/sales_invoices.json`, MB, {
        filter: `state:open|late,${period(twoYearsAgo)}`,
      });
      const seen = new Set(invoices.map((i: any) => String(i.id)));
      invoices.push(...older.filter((i: any) => !seen.has(String(i.id))));
    }

    // Ledger accounts & tax rates → mappings (alleen Moneybird-namen, exact_id blijft staan)
    const [ledgers, taxes] = await Promise.all([
      mbAll(`${admin}/ledger_accounts.json`, MB, {}, false),
      mbAll(`${admin}/tax_rates.json`, MB, {}, true),
    ]);
    const revenue = ledgers.filter((l: any) => l.account_type === "revenue");
    const salesTax = taxes.filter((t: any) => t.tax_rate_type === "sales_invoice");
    const mapRows = [
      ...revenue.map((l: any) => ({ bv_id, type: "grootboek", moneybird_id: String(l.id), moneybird_naam: l.name })),
      ...salesTax.map((t: any) => ({ bv_id, type: "btw", moneybird_id: String(t.id), moneybird_naam: `${t.name} (${t.percentage}%)` })),
    ];

    // Bestaande geboekte/overgeslagen facturen niet overschrijven
    const ids = invoices.map((i: any) => String(i.id));
    const locked = new Set<string>();
    for (let i = 0; i < ids.length; i += 200) {
      const { data } = await supabase.from("moneybird_invoices").select("moneybird_id")
        .in("moneybird_id", ids.slice(i, i + 200)).in("status", ["geboekt", "overgeslagen"]);
      (data ?? []).forEach((r: any) => locked.add(r.moneybird_id));
    }

    const contacts = new Map<string, string>();
    const rows = invoices.filter((i: any) => !locked.has(String(i.id))).map((i: any) => {
      const c = i.contact ?? {};
      const naam = c.company_name || [c.firstname, c.lastname].filter(Boolean).join(" ") || null;
      if (i.contact_id) contacts.set(String(i.contact_id), naam ?? String(i.contact_id));
      const excl = num(i.total_price_excl_tax), incl = num(i.total_price_incl_tax);
      return {
        bv_id,
        moneybird_id: String(i.id),
        factuurnummer: i.invoice_id,
        factuurdatum: i.invoice_date,
        vervaldatum: i.due_date,
        contact_id: i.contact_id ? String(i.contact_id) : null,
        contact_naam: naam,
        contact_kvk: c.chamber_of_commerce || null,
        totaal_excl: excl,
        totaal_btw: excl != null && incl != null ? Math.round((incl - excl) * 100) / 100 : null,
        totaal_incl: incl,
        prijzen_incl_btw: !!i.prices_are_incl_tax,
        moneybird_state: i.state,
        regels: (i.details ?? []).map((d: any) => ({
          omschrijving: d.description,
          aantal: d.amount,
          bedrag_excl: num(d.total_price_excl_tax_with_discount),
          ledger_account_id: d.ledger_account_id ? String(d.ledger_account_id) : null,
          tax_rate_id: d.tax_rate_id ? String(d.tax_rate_id) : null,
        })),
        laatste_sync: new Date().toISOString(),
      };
    });
    contacts.forEach((naam, id) => mapRows.push({ bv_id, type: "relatie", moneybird_id: id, moneybird_naam: naam }));

    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await supabase.from("moneybird_invoices").upsert(rows.slice(i, i + 200), { onConflict: "moneybird_id" });
      if (error) throw error;
    }
    if (mapRows.length) {
      const { error } = await supabase.from("moneybird_mappings").upsert(mapRows, { onConflict: "bv_id,type,moneybird_id" });
      if (error) throw error;
    }

    return json({ success: true, opgehaald: invoices.length, bijgewerkt: rows.length, overgeslagen: locked.size,
      grootboeken: revenue.length, btwTarieven: salesTax.length });
  } catch (e) {
    console.error(e);
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
