// Talks to Supabase. The key here is the public one: what a person can read or do
// is decided by the rules in supabase/schema.sql, not by this file.
BD.live = cfg => {
  const sb = supabase.createClient(cfg.url, cfg.key, { auth: { flowType: 'pkce' } });
  const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const cache = new Map();
  async function all(build) { // the server hands out 1000 rows at a time
    const out = [];
    for (let i = 0; ; i += 1000) { const r = ok(await build().range(i, i + 999)); out.push(...r); if (r.length < 1000) return out; }
  }
  async function photos(paths) {
    const need = paths.filter(p => !(cache.get(p)?.until > Date.now()));
    if (need.length) for (const r of ok(await sb.storage.from('bills').createSignedUrls(need, 3600)))
      if (r.signedUrl) cache.set(r.path, { url: r.signedUrl, until: Date.now() + 3e6 });
    return Object.fromEntries(paths.map(p => [p, cache.get(p)?.url]));
  }
  return {
    org: cfg.org,
    // Offered in a phone browser only, not inside the installed app
    apk: /Android/.test(navigator.userAgent) && !matchMedia('(display-mode: standalone)').matches && !document.referrer.startsWith('android-app://') ? cfg.apk : '',
    async session() {
      const { data: { session } } = await sb.auth.getSession(); if (!session) return null;
      return { id: session.user.id, email: session.user.email, name: session.user.user_metadata?.full_name || '', ...ok(await sb.rpc('whoami')) };
    },
    signIn: async () => ok(await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } } })),
    signOut: () => sb.auth.signOut(),
    rpc: async (name, args) => ok(await sb.rpc(name, args)),
    myBills: uid => all(() => sb.from('bills').select('*').eq('member_id', uid).order('created_at', { ascending: false }).order('id')),
    async everything() {
      const [bills, vouchers, members, income] = await Promise.all([
        all(() => sb.from('bills').select('*, private:bill_private(*)').order('created_at', { ascending: false }).order('id')),
        all(() => sb.from('vouchers').select('*').order('created_at', { ascending: false }).order('id')),
        all(() => sb.from('profiles').select('*').order('created_at', { ascending: false }).order('id')),
        all(() => sb.from('income').select('*').order('received_on', { ascending: false }).order('id'))]);
      return { bills, vouchers, members, income };
    },
    history: async id => ok(await sb.from('history').select('*').eq('bill_id', id).order('id')),
    async upload(folder, blob) {
      const path = folder + '/' + crypto.randomUUID() + (blob.type === 'application/pdf' ? '.pdf' : '.jpg');
      ok(await sb.storage.from('bills').upload(path, blob, { contentType: blob.type })); return path;
    },
    photos, photo: async p => (await photos([p]).catch(() => ({})))[p],
  };
};
