// Acts as a stranger, two members and finance against the real rules, in the official Firestore emulator.
import { readFileSync } from 'node:fs';
import test, { after, before } from 'node:test';
import { assertFails as no, assertSucceeds as yes, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { Bytes, collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';

let env, asha, ravi, fin, open, sneaky;
const as = (uid, email, extra = {}) => env.authenticatedContext(uid, { email, email_verified: true, firebase: { sign_in_provider: 'google.com' }, ...extra }).firestore();
const profile = (email, name) => ({ full_name: name, phone: '9000055501', upi_id: null, email, status: 'pending', created_at: serverTimestamp() });
const bill = (uid, name, more = {}) => ({ member_id: uid, person_name: name, category: 'grocery', travel_kind: null, travel_from: null, travel_to: null, round_trip: false, bill_date: '2026-12-20', amount: 500, purpose: 'Rice', status: 'new',
  bill_via: null, bill_got_on: null, approved_amount: null, filed: false, give_by: 'hand', shop: null, bill_no: null, photo_path: null, message: null, paid_on: null, paid_method: null, paid_ref: null, created_at: serverTimestamp(), ...more });
const trip = { category: 'travel', travel_kind: 'bus', travel_from: 'Centre', travel_to: 'Market', purpose: 'Meeting' };
const b = (db, id) => doc(db, 'bills', id), force = fn => env.withSecurityRulesDisabled(c => fn(c.firestore()));
const paid = { bill_via: 'hand', status: 'paid', approved_amount: 480, paid_on: '2026-12-21', paid_method: 'upi' };
const voucher = (ids, more = {}) => ({ voucher_no: 'V1', category: 'grocery', voucher_date: '2026-12-22', total: 480, status: 'made', bill_ids: ids, created_at: serverTimestamp(), ...more });

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-folk', firestore: { rules: readFileSync('firebase/firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
  await env.clearFirestore();
  asha = as('asha', 'asha@example.com'); ravi = as('ravi', 'ravi@example.com'); fin = as('fin', 'Finance@example.com'); open = env.unauthenticatedContext().firestore();
  sneaky = as('x', 'finance@example.com', { email_verified: false });
});
after(() => env.cleanup());

test('joining: ask only as yourself, only as pending', async () => {
  await no(setDoc(doc(asha, 'members/asha'), { ...profile('asha@example.com', 'Asha Rao'), status: 'approved' }));
  await no(setDoc(doc(asha, 'members/asha'), profile('someone@example.com', 'Asha Rao')));
  await no(setDoc(doc(asha, 'members/ravi'), profile('asha@example.com', 'Asha Rao')));
  await no(setDoc(doc(open, 'members/z'), profile('z@example.com', 'Zed')));
  await yes(setDoc(doc(asha, 'members/asha'), profile('asha@example.com', 'Asha Rao')));
  await yes(setDoc(doc(ravi, 'members/ravi'), profile('ravi@example.com', 'Ravi Patel')));
  await no(updateDoc(doc(asha, 'members/asha'), { status: 'approved' }));
  await yes(updateDoc(doc(asha, 'members/asha'), { upi_id: 'asha@upi' }));
  await no(setDoc(b(asha, 'early'), bill('asha', 'Asha Rao')));
});
test('finance is recognised by a verified Google address only', async () => {
  await yes(getDoc(doc(fin, 'meta/finance'))); await no(getDoc(doc(asha, 'meta/finance'))); await no(getDoc(doc(sneaky, 'meta/finance'))); await no(getDoc(doc(open, 'meta/finance')));
  await no(getDoc(doc(as('y', 'finance@example.com', { firebase: { sign_in_provider: 'password' } }), 'meta/finance')));
  await yes(updateDoc(doc(fin, 'members/asha'), { status: 'approved' })); await yes(updateDoc(doc(fin, 'members/ravi'), { status: 'approved' }));
  await no(updateDoc(doc(fin, 'members/asha'), { full_name: 'Changed' }));
});
test('a member reports only for themselves, and only a fresh report', async () => {
  await yes(setDoc(b(asha, 'b1'), bill('asha', 'Asha Rao'))); await yes(setDoc(b(asha, 'b2'), bill('asha', 'Asha Rao', trip)));
  await no(setDoc(b(asha, 'n1'), bill('ravi', 'Ravi Patel'))); await no(setDoc(b(asha, 'n1'), bill('asha', 'Somebody Else')));
  await no(setDoc(b(asha, 'n1'), bill('asha', 'Asha Rao', { ...paid }))); await no(setDoc(b(asha, 'n1'), bill('asha', 'Asha Rao', { bill_via: 'hand' })));
  await no(setDoc(b(asha, 'n1'), bill('asha', 'Asha Rao', { amount: -5 }))); await no(setDoc(b(asha, 'n1'), bill('asha', 'Asha Rao', { purpose: '' }))); await no(setDoc(b(asha, 'n1'), bill('asha', 'Asha Rao', { extra: 1 })));
  await no(setDoc(b(asha, 'n1'), bill('asha', 'Asha Rao', { ...trip, travel_to: null }))); await no(setDoc(b(asha, 'n1'), bill('asha', 'Asha Rao', { ...trip, travel_kind: null }))); await no(setDoc(b(asha, 'n1'), bill('asha', 'Asha Rao', { travel_from: 'Centre' })));
  await yes(updateDoc(b(asha, 'b1'), { amount: 520 })); await no(updateDoc(b(asha, 'b1'), { status: 'verified', approved_amount: 520, bill_via: 'hand' })); await no(updateDoc(b(asha, 'b1'), { created_at: serverTimestamp() }));
  await yes(updateDoc(b(asha, 'b1'), { amount: 500 }));
});
test('members see their own bills and nothing of finance', async () => {
  await yes(getDocs(query(collection(asha, 'bills'), where('member_id', '==', 'asha')))); await no(getDocs(collection(asha, 'bills'))); await no(getDocs(query(collection(asha, 'bills'), where('member_id', '==', 'ravi'))));
  await no(getDoc(b(ravi, 'b1'))); await no(updateDoc(b(ravi, 'b1'), { amount: 1 })); await no(deleteDoc(b(ravi, 'b1'))); await no(getDoc(doc(ravi, 'members/asha'))); await no(getDoc(b(open, 'b1')));
  for (const c of ['vouchers', 'income', 'notes', 'history', 'members']) { await no(getDocs(collection(asha, c))); await yes(getDocs(collection(fin, c))); await no(setDoc(doc(asha, c, 'mine'), { note: 'x', what: 'x' })); }
  await yes(getDocs(collection(fin, 'bills')));
});
test('steps happen in order', async () => {
  await no(updateDoc(b(fin, 'b1'), { status: 'verified', approved_amount: 480 }));                       // no bill yet
  await no(updateDoc(b(fin, 'b1'), { bill_via: 'whatsapp', bill_got_on: '2026-12-21' }));                // WhatsApp without the photo
  await yes(updateDoc(b(fin, 'b1'), { bill_via: 'whatsapp', bill_got_on: '2026-12-21', photo_path: 'b1_x.jpg', shop: 'Kirana' })); await yes(updateDoc(b(fin, 'b2'), { bill_via: 'hand', bill_got_on: '2026-12-21' }));
  await no(updateDoc(b(asha, 'b1'), { amount: 900 })); await no(deleteDoc(b(asha, 'b1')));               // finance has the bill now
  await no(updateDoc(b(fin, 'b1'), { status: 'paid', approved_amount: 480, paid_on: '2026-12-21', paid_method: 'upi' })); await no(updateDoc(b(fin, 'b1'), { status: 'verified', approved_amount: 501 }));
  await yes(updateDoc(b(fin, 'b1'), { status: 'verified', approved_amount: 480 })); await yes(updateDoc(b(fin, 'b2'), { status: 'verified', approved_amount: 500 }));
  await no(updateDoc(b(fin, 'b1'), { amount: 490 })); await no(updateDoc(b(fin, 'b1'), { filed: true }));
  await no(updateDoc(b(fin, 'b1'), { status: 'paid', paid_on: 'soon', paid_method: 'upi', paid_ref: null })); await yes(updateDoc(b(fin, 'b1'), { status: 'paid', paid_on: '2026-12-21', paid_method: 'upi', paid_ref: 'UTR1' })); await yes(updateDoc(b(fin, 'b2'), { status: 'paid', paid_on: '2026-12-21', paid_method: 'cash', paid_ref: null }));
  await no(updateDoc(b(fin, 'b1'), { status: 'new', approved_amount: null }));                           // two steps at once
  await no(deleteDoc(b(fin, 'b1'))); await no(updateDoc(b(asha, 'b1'), { status: 'new' }));
});
test('a bill goes on one voucher, and the voucher moves in order', async () => {
  const w = writeBatch(fin); w.set(doc(fin, 'vouchers/v1'), voucher(['b1'])); w.update(b(fin, 'b1'), { filed: true }); await yes(w.commit());
  await no(updateDoc(b(fin, 'b1'), { status: 'verified', paid_on: null, paid_method: null, paid_ref: null })); await no(updateDoc(b(fin, 'b1'), { shop: 'Other' })); await no(setDoc(doc(fin, 'vouchers/v1'), voucher(['b2'])));
  await no(updateDoc(doc(fin, 'vouchers/v1'), { status: 'received', received_on: '2026-12-23', received_amount: 480, received_ref: null })); await no(updateDoc(doc(fin, 'vouchers/v1'), { total: 9999 }));
  await yes(updateDoc(doc(fin, 'vouchers/v1'), { status: 'claimed', claimed_on: '2026-12-23' })); await no(deleteDoc(doc(fin, 'vouchers/v1')));
  await no(updateDoc(doc(fin, 'vouchers/v1'), { status: 'received', received_on: '2026-12-24', received_amount: 481, received_ref: null })); await yes(updateDoc(doc(fin, 'vouchers/v1'), { status: 'received', received_on: '2026-12-24', received_amount: 480, received_ref: 'X' }));
});
test('a voucher with 60 bills is within the limits', async () => {
  const ids = Array.from({ length: 60 }, (_, i) => 'big' + i); await force(async db => { for (const id of ids) await setDoc(b(db, id), bill('asha', 'Asha Rao', { bill_via: 'hand', status: 'verified', approved_amount: 480 })); });
  const p = writeBatch(fin); for (const id of ids) p.update(b(fin, id), { status: 'paid', paid_on: '2026-12-21', paid_method: 'upi', paid_ref: null }); await yes(p.commit());
  const w = writeBatch(fin); w.set(doc(fin, 'vouchers/big'), voucher(ids, { voucher_no: 'BIG' })); for (const id of ids) w.update(b(fin, id), { filed: true }); await yes(w.commit());
});
test('photos: finance adds them, a member opens only their own', async () => {
  const pic = { bytes: Bytes.fromUint8Array(new Uint8Array(900)), type: 'image/jpeg', at: serverTimestamp() };
  await no(setDoc(doc(asha, 'photos/b1_x.jpg'), pic)); await yes(setDoc(doc(fin, 'photos/b1_x.jpg'), pic)); await yes(setDoc(doc(fin, 'photos/b1_old.jpg'), pic));
  await yes(getDoc(doc(asha, 'photos/b1_x.jpg'))); await no(getDoc(doc(asha, 'photos/b1_old.jpg'))); await no(getDoc(doc(ravi, 'photos/b1_x.jpg'))); await no(getDocs(collection(asha, 'photos'))); await no(getDoc(doc(open, 'photos/b1_x.jpg')));
});
test('money collected and the history', async () => {
  const x = { source: 'trip', amount: 2000, received_on: '2026-12-20', method: 'upi', label: 'Weekend trip', giver: null, ref: null, added_by: 'Finance', created_at: serverTimestamp() }, log = { bill_ids: ['b1'], who: 'Finance', uid: 'fin', what: 'Checked', at: serverTimestamp() };
  await yes(setDoc(doc(fin, 'income/i1'), x)); await yes(updateDoc(doc(fin, 'income/i1'), { amount: 2500 })); await no(setDoc(doc(fin, 'income/i2'), { ...x, label: null })); await no(setDoc(doc(fin, 'income/i2'), { ...x, source: 'loan' })); await no(updateDoc(doc(asha, 'income/i1'), { amount: 1 })); await yes(deleteDoc(doc(fin, 'income/i1')));
  await yes(setDoc(doc(fin, 'history/h1'), log)); await no(setDoc(doc(fin, 'history/h2'), { ...log, uid: 'other' })); await no(updateDoc(doc(fin, 'history/h1'), { what: 'Nothing' })); await no(deleteDoc(doc(fin, 'history/h1')));
});
test('a blocked member can do nothing new', async () => { await yes(updateDoc(doc(fin, 'members/ravi'), { status: 'blocked' })); await no(setDoc(b(ravi, 'r1'), bill('ravi', 'Ravi Patel'))); });
