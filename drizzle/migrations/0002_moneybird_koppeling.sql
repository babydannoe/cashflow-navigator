ALTER TABLE public.bv ADD COLUMN IF NOT EXISTS moneybird_administration_id text, ADD COLUMN IF NOT EXISTS moneybird_startdatum date, ADD COLUMN IF NOT EXISTS moneybird_exact_journal text;

CREATE TABLE public.moneybird_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bv_id uuid NOT NULL REFERENCES public.bv(id),
  moneybird_id text NOT NULL UNIQUE,
  factuurnummer text, factuurdatum date, vervaldatum date,
  contact_id text, contact_naam text, contact_kvk text,
  totaal_excl numeric, totaal_btw numeric, totaal_incl numeric,
  prijzen_incl_btw boolean NOT NULL DEFAULT false,
  regels jsonb NOT NULL DEFAULT '[]'::jsonb,
  moneybird_state text,
  status text NOT NULL DEFAULT 'te_boeken' CHECK (status IN ('te_boeken','geboekt','overgeslagen','fout')),
  exact_entry_id text, exact_entry_number text, foutmelding text,
  geboekt_op timestamptz, laatste_sync timestamptz DEFAULT now()
);
CREATE INDEX moneybird_invoices_bv_idx ON public.moneybird_invoices (bv_id, factuurdatum DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.moneybird_invoices TO authenticated;
GRANT ALL ON public.moneybird_invoices TO service_role;
ALTER TABLE public.moneybird_invoices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "mb_inv select" ON public.moneybird_invoices FOR SELECT TO authenticated USING (true);
CREATE POLICY "mb_inv insert" ON public.moneybird_invoices FOR INSERT TO authenticated WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY "mb_inv update" ON public.moneybird_invoices FOR UPDATE TO authenticated USING ((select public.is_admin((select auth.uid()))));
CREATE POLICY "mb_inv delete" ON public.moneybird_invoices FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))));

CREATE TABLE public.moneybird_mappings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bv_id uuid NOT NULL REFERENCES public.bv(id),
  type text NOT NULL CHECK (type IN ('grootboek','btw','relatie','kostenplaats')),
  moneybird_id text NOT NULL, moneybird_naam text,
  exact_id text, exact_naam text,
  UNIQUE (bv_id, type, moneybird_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.moneybird_mappings TO authenticated;
GRANT ALL ON public.moneybird_mappings TO service_role;
ALTER TABLE public.moneybird_mappings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "mb_map select" ON public.moneybird_mappings FOR SELECT TO authenticated USING (true);
CREATE POLICY "mb_map insert" ON public.moneybird_mappings FOR INSERT TO authenticated WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY "mb_map update" ON public.moneybird_mappings FOR UPDATE TO authenticated USING ((select public.is_admin((select auth.uid()))));
CREATE POLICY "mb_map delete" ON public.moneybird_mappings FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))));