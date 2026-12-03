import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useUserRole } from '@/hooks/useUserRole';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const MR_BOOST_DIVISION = 4177182;
const eur = (n: number | null) => n == null ? '—' : n.toLocaleString('nl-NL', { style: 'currency', currency: 'EUR' });
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

type Opt = { id?: string; code: string; naam: string };
type Mapping = { id: string; type: string; moneybird_id: string; moneybird_naam: string | null; exact_id: string | null; exact_naam: string | null };

export default function MoneybirdExact() {
  const { isAdmin } = useUserRole();
  const [bv, setBv] = useState<any>(null);
  const [adminId, setAdminId] = useState('');
  const [startdatum, setStartdatum] = useState(today());
  const [journal, setJournal] = useState('');
  const [includeOlder, setIncludeOlder] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [mappings, setMappings] = useState<Mapping[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [opts, setOpts] = useState<{ glAccounts: Opt[]; vatCodes: Opt[]; journals: Opt[] } | null>(null);
  const [optsError, setOptsError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data: b } = await supabase.from('bv').select('*').eq('exact_division_code', MR_BOOST_DIVISION).maybeSingle();
    if (!b) return;
    setBv(b);
    setAdminId(b.moneybird_administration_id ?? '');
    setStartdatum(b.moneybird_startdatum ?? today());
    setJournal(b.moneybird_exact_journal ?? '');
    const [{ data: m }, { data: inv }] = await Promise.all([
      supabase.from('moneybird_mappings').select('*').eq('bv_id', b.id).order('moneybird_naam'),
      supabase.from('moneybird_invoices').select('*').eq('bv_id', b.id).order('factuurdatum', { ascending: false }),
    ]);
    setMappings((m ?? []) as Mapping[]);
    setInvoices(inv ?? []);
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!bv || !isAdmin) return;
    supabase.functions.invoke('moneybird-sync', { body: { action: 'exact_options', bv_id: bv.id } }).then(({ data, error }) => {
      if (error || data?.error) setOptsError(data?.error ?? error?.message ?? 'Fout'); else setOpts(data);
    });
  }, [bv, isAdmin]);

  const saveGeneral = async () => {
    const { error } = await supabase.from('bv').update({
      moneybird_administration_id: adminId.trim() || null, moneybird_startdatum: startdatum || null,
    }).eq('id', bv.id);
    if (error) toast.error(error.message); else { toast.success('Opgeslagen'); load(); }
  };

  const saveJournal = async (code: string) => {
    setJournal(code);
    const { error } = await supabase.from('bv').update({ moneybird_exact_journal: code }).eq('id', bv.id);
    if (error) toast.error(error.message); else toast.success('Verkoopdagboek opgeslagen');
  };

  const sync = async () => {
    setSyncing(true);
    const { data, error } = await supabase.functions.invoke('moneybird-sync', { body: { action: 'sync', bv_id: bv.id, include_older: includeOlder } });
    setSyncing(false);
    if (error || data?.error) return toast.error(data?.error ?? error?.message);
    toast.success(`${data.opgehaald} facturen opgehaald, ${data.bijgewerkt} bijgewerkt`);
    load();
  };

  const saveMapping = async (m: Mapping, list: Opt[], value: string) => {
    const o = list.find(x => (x.id ?? x.code) === value);
    const { error } = await supabase.from('moneybird_mappings').update({ exact_id: value, exact_naam: o ? `${o.code} ${o.naam}` : null }).eq('id', m.id);
    if (error) return toast.error(error.message);
    setMappings(ms => ms.map(x => x.id === m.id ? { ...x, exact_id: value, exact_naam: o ? `${o.code} ${o.naam}` : null } : x));
  };

  const byType = useMemo(() => (t: string) => mappings.filter(m => m.type === t), [mappings]);

  if (!bv) return <div className="p-6 text-muted-foreground">Mr. Boost BV (Exact-administratie {MR_BOOST_DIVISION}) niet gevonden.</div>;

  const MappingTable = ({ type, list, label }: { type: string; list?: Opt[]; label: string }) => (
    <Card>
      <CardHeader><CardTitle className="text-base">{label}</CardTitle></CardHeader>
      <CardContent>
        {byType(type).length === 0 ? <p className="text-sm text-muted-foreground">Nog niets opgehaald. Synchroniseer eerst Moneybird.</p> : (
          <Table>
            <TableHeader><TableRow><TableHead>Moneybird</TableHead><TableHead>Exact</TableHead></TableRow></TableHeader>
            <TableBody>
              {byType(type).map(m => (
                <TableRow key={m.id}>
                  <TableCell>{m.moneybird_naam ?? m.moneybird_id}</TableCell>
                  <TableCell className="w-[420px]">
                    {list ? (
                      <Select value={m.exact_id ?? ''} onValueChange={v => saveMapping(m, list, v)} disabled={!isAdmin}>
                        <SelectTrigger><SelectValue placeholder="Kies…" /></SelectTrigger>
                        <SelectContent>{list.map(o => <SelectItem key={o.id ?? o.code} value={o.id ?? o.code}>{o.code} — {o.naam}</SelectItem>)}</SelectContent>
                      </Select>
                    ) : <span className="text-muted-foreground">{m.exact_naam ?? 'Wordt bij boeken gekoppeld of aangemaakt'}</span>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Moneybird → Exact</h1>
        <p className="text-sm text-muted-foreground">Verkoopfacturen van {bv.naam}. Er wordt nog niets in Exact geboekt.</p>
      </div>
      <Tabs defaultValue="facturen">
        <TabsList><TabsTrigger value="facturen">Facturen</TabsTrigger><TabsTrigger value="instellingen">Instellingen</TabsTrigger></TabsList>

        <TabsContent value="facturen">
          <Card><CardContent className="pt-6">
            {invoices.length === 0 ? <p className="text-sm text-muted-foreground">Nog geen facturen opgehaald.</p> : (
              <Table>
                <TableHeader><TableRow>
                  <TableHead>Nummer</TableHead><TableHead>Datum</TableHead><TableHead>Vervaldatum</TableHead><TableHead>Klant</TableHead>
                  <TableHead className="text-right">Excl.</TableHead><TableHead className="text-right">Btw</TableHead><TableHead className="text-right">Incl.</TableHead>
                  <TableHead>Moneybird</TableHead><TableHead>Status</TableHead>
                </TableRow></TableHeader>
                <TableBody>{invoices.map(i => (
                  <TableRow key={i.id}>
                    <TableCell>{i.factuurnummer}</TableCell><TableCell>{i.factuurdatum}</TableCell><TableCell>{i.vervaldatum}</TableCell>
                    <TableCell>{i.contact_naam}</TableCell>
                    <TableCell className="text-right tabular-nums">{eur(i.totaal_excl)}</TableCell>
                    <TableCell className="text-right tabular-nums">{eur(i.totaal_btw)}</TableCell>
                    <TableCell className="text-right tabular-nums">{eur(i.totaal_incl)}</TableCell>
                    <TableCell>{i.moneybird_state}</TableCell>
                    <TableCell><Badge variant="secondary">{i.status.replace('_', ' ')}</Badge></TableCell>
                  </TableRow>
                ))}</TableBody>
              </Table>
            )}
          </CardContent></Card>
        </TabsContent>

        <TabsContent value="instellingen" className="space-y-6">
          <Card>
            <CardHeader><CardTitle className="text-base">Algemeen</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2 max-w-2xl">
                <label className="space-y-1 text-sm">Moneybird-administratie-ID
                  <Input value={adminId} onChange={e => setAdminId(e.target.value)} disabled={!isAdmin} /></label>
                <label className="space-y-1 text-sm">Startdatum
                  <Input type="date" value={startdatum} onChange={e => setStartdatum(e.target.value)} disabled={!isAdmin} /></label>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <Button variant="outline" onClick={saveGeneral} disabled={!isAdmin}>Opslaan</Button>
                <Button onClick={sync} disabled={!isAdmin || syncing || !bv.moneybird_administration_id}>
                  <RefreshCw className={`h-4 w-4 mr-2 ${syncing ? 'animate-spin' : ''}`} />Synchroniseer Moneybird
                </Button>
                <label className="flex items-center gap-2 text-sm"><Switch checked={includeOlder} onCheckedChange={setIncludeOlder} />Ook oudere openstaande facturen</label>
              </div>
            </CardContent>
          </Card>

          {optsError && <p className="text-sm text-destructive">Exact-gegevens konden niet worden geladen: {optsError}</p>}

          <Card>
            <CardHeader><CardTitle className="text-base">Verkoopdagboek</CardTitle></CardHeader>
            <CardContent className="max-w-md">
              <Select value={journal} onValueChange={saveJournal} disabled={!isAdmin || !opts}>
                <SelectTrigger><SelectValue placeholder="Kies dagboek…" /></SelectTrigger>
                <SelectContent>{(opts?.journals ?? []).map(j => <SelectItem key={j.code} value={j.code}>{j.code} — {j.naam}</SelectItem>)}</SelectContent>
              </Select>
            </CardContent>
          </Card>

          <MappingTable type="grootboek" list={opts?.glAccounts} label="Grootboek (omzetcategorieën)" />
          <MappingTable type="btw" list={opts?.vatCodes} label="Btw-tarieven" />
          <MappingTable type="relatie" label="Relaties (alleen lezen)" />
          <MappingTable type="kostenplaats" label="Kostenplaatsen (alleen lezen)" />
        </TabsContent>
      </Tabs>
    </div>
  );
}
